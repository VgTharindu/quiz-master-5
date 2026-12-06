-- Follow-up to the security check after 006 (docs/SECURITY.md). Run once after 006. Safe to run again.
--   F1. The network address used for rate limiting can be faked through x-forwarded-for, so
--       on top of the per-address and per-code limits there is now a limit for the whole site.
--   F3. Fixed search_path on the small helper functions (Supabase Security Advisor warning).

do $$
begin
  if to_regprocedure('public.session_start_attempt(uuid,text,text)') is null then
    raise exception 'Run 006_security_hardening.sql first.';
  end if;
end $$;

-- F3
alter function answer_index(jsonb, uuid) set search_path = public;
alter function token_hash(text) set search_path = public;
alter function client_ip() set search_path = public;
alter function clean_code(text) set search_path = public;

-- Same as 006, plus a site-wide limit: 200 wrong codes in 15 minutes from all addresses together.
-- Guessing many codes then stops even with a faked address. A whole class mistyping does not
-- come near 200, and children already logged in are not affected (their sessions keep working).
create or replace function student_login(code text) returns json
language plpgsql security definer set search_path = public as $$
declare
  c text := left(clean_code(code), 10);
  ip_bucket text := 'ip:' || coalesce(client_ip(), 'unknown');
  code_bucket text := 'code:' || c;
  s students;
  token text;
begin
  if login_blocked('all', 200, 1000000) or login_blocked(ip_bucket, 20, 120) or login_blocked(code_bucket, 10, 30) then
    return json_build_object('error', 'too many');
  end if;

  select * into s from students where access_code = c;
  perform note_login('all', s.id is null);
  perform note_login(ip_bucket, s.id is null);
  perform note_login(code_bucket, s.id is null);
  if s.id is null then return json_build_object('error', 'no student'); end if;

  token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into student_sessions (student_id, token_hash, expires_at)
  values (s.id, token_hash(token), now() + interval '30 days');

  delete from login_attempts where window_start < now() - interval '1 day';
  delete from student_sessions where expires_at < now() - interval '7 days' or revoked_at < now() - interval '7 days';
  delete from student_sessions where id in (
    select id from student_sessions where student_id = s.id order by created_at desc offset 10
  );

  return json_build_object('code', s.access_code, 'name', s.name, 'grade', s.grade, 'gender', s.gender, 'token', token);
end $$;

grant execute on function student_login(text) to anon, authenticated;
revoke execute on function client_ip() from public, anon, authenticated;
revoke execute on function token_hash(text) from public, anon, authenticated;
revoke execute on function answer_index(jsonb, uuid) from public, anon, authenticated;
