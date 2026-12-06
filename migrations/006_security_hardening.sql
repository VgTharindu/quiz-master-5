-- Security hardening after the security assessment (docs/SECURITY.md).
-- Run once in the Supabase SQL Editor after 005_students.sql. Safe to run again.
--
-- What it does:
--   1. Student sessions: logging in with an access code gives a random token (stored hashed,
--      expires after 30 days without use, can be revoked). Other student calls need the token.
--   2. Login rate limiting per network address and per code.
--   3. Answers are checked and cleaned on the server; malformed answers can no longer break
--      results or coin totals for everyone.
--   4. One attempt per child per test (duplicates from double taps are backed up, then removed).
--   5. A finished attempt can only be opened from its own phone while the test is still running.
--   6. Question image bucket: images only, 2 MB max.
--   7. Data checks on tests and questions (new and edited rows).
--   8. Teacher two-step verification (MFA) is enforced once the teacher turns it on.
--   9. purge_old_attempts() for data retention.

do $$
begin
  if to_regclass('public.students') is null then
    raise exception 'Run 005_students.sql first.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 0. Teacher check: also requires the second factor once the teacher has set one up.
create or replace function is_teacher() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from teachers where user_id = auth.uid())
     and (coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
          or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified'))
$$;

-- ---------------------------------------------------------------------------
-- 1. Safe answer reading. A stored answer that is not a small number counts as "no answer"
--    instead of stopping the whole query.
create or replace function answer_index(answers jsonb, qid uuid) returns int
language sql immutable as $$
  select case when (answers -> (qid::text) ->> 'a') ~ '^[0-9]{1,2}$'
              then (answers -> (qid::text) ->> 'a')::int end
$$;

create or replace function score_of(a attempts) returns int
language sql stable set search_path = public as $$
  select coalesce(sum(q.marks), 0)::int from questions q
  where q.test_id = a.test_id and answer_index(a.answers, q.id) = q.correct
$$;

create or replace function correct_count(a attempts) returns int
language sql stable set search_path = public as $$
  select count(*)::int from questions q
  where q.test_id = a.test_id and answer_index(a.answers, q.id) = q.correct
$$;

-- Keeps only answers to this test's questions, with a valid option index and a sane time.
-- Anything else is dropped silently, so a normal app never sees an error from it.
create or replace function save_answers(aid uuid, ans jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  t_id uuid;
  clean jsonb := '{}'::jsonb;
  entry jsonb;
  k text;
  v jsonb;
  n int;
begin
  if ans is null or jsonb_typeof(ans) <> 'object' or octet_length(ans::text) > 20000 then return; end if;
  select a.test_id into t_id
  from attempts a join tests t on t.id = a.test_id
  where a.id = aid and not a.finished and now() < t.end_at;
  if t_id is null then return; end if;

  for k, v in select key, value from jsonb_each(ans) loop
    select cardinality(q.options) into n from questions q where q.test_id = t_id and q.id::text = k;
    continue when n is null or jsonb_typeof(v) <> 'object';
    entry := '{}'::jsonb;
    if jsonb_typeof(v -> 'a') = 'number' and (v ->> 'a') ~ '^[0-9]{1,2}$' and (v ->> 'a')::int < n then
      entry := entry || jsonb_build_object('a', (v ->> 'a')::int);
    end if;
    if jsonb_typeof(v -> 's') = 'number' and (v ->> 's')::numeric between 0 and 86400 then
      entry := entry || jsonb_build_object('s', round((v ->> 's')::numeric, 1));
    end if;
    if entry <> '{}'::jsonb then clean := clean || jsonb_build_object(k, entry); end if;
  end loop;

  update attempts set answers = clean where id = aid and not finished;
end $$;

-- ---------------------------------------------------------------------------
-- 2. One attempt per child per test. Extra copies (from two taps at the same moment) are
--    kept in attempts_duplicates_backup before they are removed; the one kept is the
--    finished one with the most answers.
create table if not exists attempts_duplicates_backup (like attempts including defaults);
alter table attempts_duplicates_backup add column if not exists backed_up_at timestamptz default now();
alter table attempts_duplicates_backup enable row level security;
drop policy if exists teacher_all on attempts_duplicates_backup;
create policy teacher_all on attempts_duplicates_backup for select to authenticated using (is_teacher());

with ranked as (
  select id,
         row_number() over (
           partition by test_id, student_id
           order by finished desc, (select count(*) from jsonb_object_keys(answers)) desc, started_at
         ) as rn
  from attempts
  where student_id is not null
),
extra as (select id from ranked where rn > 1),
saved as (
  insert into attempts_duplicates_backup
  select a.*, now() from attempts a join extra e on e.id = a.id
  returning id
)
delete from attempts where id in (select id from saved);

create unique index if not exists attempts_one_per_student on attempts (test_id, student_id) where student_id is not null;

-- ---------------------------------------------------------------------------
-- 3. Student sessions.
create table if not exists student_sessions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references students (id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz
);
create index if not exists student_sessions_student on student_sessions (student_id);
alter table student_sessions enable row level security;
drop policy if exists teacher_all on student_sessions;
create policy teacher_all on student_sessions for all to authenticated using (is_teacher()) with check (is_teacher());

create or replace function token_hash(token text) returns text
language sql immutable as $$ select encode(sha256(convert_to(coalesce(token, ''), 'UTF8')), 'hex') $$;

-- The child behind a token, or an error 'session'. Using a session keeps it alive for
-- another 30 days (updated at most once an hour).
create or replace function session_student(token text) returns students
language plpgsql security definer set search_path = public as $$
declare s students; ss student_sessions;
begin
  select * into ss from student_sessions
  where token_hash = token_hash(token) and revoked_at is null and expires_at > now();
  if ss.id is null then raise exception 'session'; end if;
  if ss.last_seen < now() - interval '1 hour' then
    update student_sessions set last_seen = now(), expires_at = now() + interval '30 days' where id = ss.id;
  end if;
  select * into s from students where id = ss.student_id;
  if s.id is null then raise exception 'session'; end if;
  return s;
end $$;

-- ---------------------------------------------------------------------------
-- 4. Login rate limiting (15-minute windows), per network address and per code.
create table if not exists login_attempts (
  bucket text primary key,
  window_start timestamptz not null,
  fails int not null default 0,
  total int not null default 0
);
alter table login_attempts enable row level security; -- no policies: only the functions below use it

create or replace function client_ip() returns text
language sql stable as $$
  select nullif(trim(split_part(coalesce(
    current_setting('request.headers', true)::json ->> 'cf-connecting-ip',
    current_setting('request.headers', true)::json ->> 'x-real-ip',
    current_setting('request.headers', true)::json ->> 'x-forwarded-for',
    ''), ',', 1)), '')
$$;

-- Adds one try (and one failure if failed) to a bucket and returns the updated row.
create or replace function note_login(b text, failed boolean) returns login_attempts
language sql security definer set search_path = public as $$
  insert into login_attempts as l (bucket, window_start, fails, total)
  values (b, now(), failed::int, 1)
  on conflict (bucket) do update set
    window_start = case when l.window_start < now() - interval '15 minutes' then now() else l.window_start end,
    fails = case when l.window_start < now() - interval '15 minutes' then excluded.fails else l.fails + excluded.fails end,
    total = case when l.window_start < now() - interval '15 minutes' then 1 else l.total + 1 end
  returning *
$$;

create or replace function login_blocked(b text, max_fails int, max_total int) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from login_attempts
    where bucket = b and window_start >= now() - interval '15 minutes'
      and (fails >= max_fails or total >= max_total)
  )
$$;

-- Student login. Never raises for a wrong code, so the failed try is recorded:
-- returns { error: 'no student' | 'too many' } or the child's details with a session token.
-- A classroom on one Wi-Fi shares an address, so the per-address limit is generous.
create or replace function student_login(code text) returns json
language plpgsql security definer set search_path = public as $$
declare
  c text := clean_code(code);
  ip_bucket text := 'ip:' || coalesce(client_ip(), 'unknown');
  code_bucket text := 'code:' || c;
  s students;
  token text;
begin
  if length(c) > 10 then c := left(c, 10); end if;
  if login_blocked(ip_bucket, 20, 120) or login_blocked(code_bucket, 10, 30) then
    return json_build_object('error', 'too many');
  end if;

  select * into s from students where access_code = c;
  perform note_login(ip_bucket, s.id is null);
  perform note_login(code_bucket, s.id is null);
  if s.id is null then return json_build_object('error', 'no student'); end if;

  token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into student_sessions (student_id, token_hash, expires_at)
  values (s.id, token_hash(token), now() + interval '30 days');

  -- Housekeeping: old rate-limit rows, expired sessions, and at most 10 sessions per child.
  delete from login_attempts where window_start < now() - interval '1 day';
  delete from student_sessions where expires_at < now() - interval '7 days' or revoked_at < now() - interval '7 days';
  delete from student_sessions where id in (
    select id from student_sessions where student_id = s.id order by created_at desc offset 10
  );

  return json_build_object('code', s.access_code, 'name', s.name, 'grade', s.grade, 'gender', s.gender, 'token', token);
end $$;

-- ---------------------------------------------------------------------------
-- 5. Student calls that use the session token.
create or replace function session_me(token text) returns json
language plpgsql security definer set search_path = public as $$
declare s students := session_student(token);
begin
  return json_build_object('code', s.access_code, 'name', s.name, 'grade', s.grade, 'gender', s.gender);
end $$;

create or replace function session_logout(token text) returns void
language sql security definer set search_path = public as $$
  update student_sessions set revoked_at = now() where token_hash = token_hash(token) and revoked_at is null
$$;

create or replace function session_coins(token text) returns int
language plpgsql security definer set search_path = public as $$
declare s students := session_student(token);
begin
  return (
    select coalesce(sum(correct_count(a)), 0)::int
    from attempts a join tests t on t.id = a.test_id
    where a.student_id = s.id and (a.finished or now() >= t.end_at)
  );
end $$;

create or replace function session_history(token text) returns json
language plpgsql security definer set search_path = public as $$
declare s students := session_student(token);
begin
  return coalesce((
    select json_agg(row_to_json(h) order by h.end_at desc)
    from (
      select t.id, t.name, t.start_at, t.end_at,
             a.id is not null as attended,
             case when a.id is not null then score_of(a) end as score,
             (select coalesce(sum(marks), 0) from questions q where q.test_id = t.id) as total
      from tests t
      left join attempts a on a.test_id = t.id and a.student_id = s.id
      where t.grade = s.grade
        and t.end_at <= now()
        and (a.id is not null or t.end_at >= s.created_at)
      order by t.end_at desc
      limit 200
    ) h), '[]'::json);
end $$;

-- Start or continue a test. The phone that started an attempt keeps it; while the test is
-- running nobody else can open it, finished or not (so answers cannot be read early).
create or replace function session_start_attempt(tid uuid, token text, dk text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  s students := session_student(token);
  t tests;
  a attempts;
  aid uuid;
  claimed uuid;
begin
  if dk is null or length(dk) < 8 or length(dk) > 64 then raise exception 'bad key'; end if;
  select * into t from tests where id = tid and grade = s.grade;
  if t.id is null then raise exception 'no test'; end if;

  for attempt_round in 1..2 loop
    select * into a from attempts where test_id = tid and student_id = s.id;
    if a.id is not null then
      if now() >= t.end_at then return a.id; end if;
      if a.device_key = dk then return a.id; end if;
      if a.device_key is null then
        -- Atomic claim: only one phone can take an attempt that has no owner yet.
        update attempts set device_key = dk where id = a.id and device_key is null returning id into claimed;
        if claimed is not null then return claimed; end if;
        continue; -- another phone claimed it a moment ago; look again
      end if;
      raise exception 'taken';
    end if;

    if now() < t.start_at or now() >= t.end_at then raise exception 'closed'; end if;
    insert into attempts (test_id, student, grade, device_key, student_id, student_code)
    values (tid, s.name, s.grade, dk, s.id, s.access_code)
    on conflict (test_id, student_id) where student_id is not null do nothing
    returning id into aid;
    if aid is not null then return aid; end if;
    -- A second request created it at the same moment; the loop reads it again.
  end loop;
  raise exception 'taken';
end $$;

-- The teacher's monthly report still reads one child's coins by code; children use session_coins.
create or replace function student_coins(code text) returns int
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_teacher() then raise exception 'not allowed'; end if;
  return (
    select coalesce(sum(correct_count(a)), 0)::int
    from attempts a join tests t on t.id = a.test_id join students s on s.id = a.student_id
    where s.access_code = clean_code(code) and (a.finished or now() >= t.end_at)
  );
end $$;

-- ---------------------------------------------------------------------------
-- 6. Question images: images only, at most 2 MB (the app uploads ~100 KB JPEGs).
update storage.buckets
set file_size_limit = 2097152, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
where id = 'qimg';

-- ---------------------------------------------------------------------------
-- 7. Data checks. NOT VALID: old rows are left alone, new and edited rows are checked.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'questions_correct_in_range') then
    alter table questions add constraint questions_correct_in_range check (correct >= 0 and correct < cardinality(options)) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'questions_option_count') then
    alter table questions add constraint questions_option_count check (cardinality(options) between 2 and 6) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'questions_marks_range') then
    alter table questions add constraint questions_marks_range check (marks between 1 and 100) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'questions_seconds_range') then
    alter table questions add constraint questions_seconds_range check (seconds is null or seconds between 5 and 3600) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'questions_body_length') then
    alter table questions add constraint questions_body_length check (length(body) between 1 and 3000) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'tests_time_order') then
    alter table tests add constraint tests_time_order check (end_at > start_at) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'tests_name_length') then
    alter table tests add constraint tests_name_length check (length(trim(name)) between 1 and 120) not valid;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 8. Data retention: the teacher (or the SQL Editor) can delete answers of tests that ended before a date
--    (at least 30 days ago). Tests, questions and children stay. Returns rows deleted.
create or replace function purge_old_attempts(before timestamptz) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  -- session_user is 'postgres' in the Supabase SQL Editor and 'authenticator' for app calls.
  if not (is_teacher() or session_user = 'postgres') then raise exception 'not allowed'; end if;
  if before > now() - interval '30 days' then raise exception 'cutoff must be at least 30 days ago'; end if;
  delete from attempts a using tests t where t.id = a.test_id and t.end_at < before;
  get diagnostics n = row_count;
  return n;
end $$;

-- ---------------------------------------------------------------------------
-- 9. Who may call what. Code-only student calls are switched off: they now need a session.
grant execute on function student_login(text) to anon, authenticated;
grant execute on function session_me(text) to anon, authenticated;
grant execute on function session_logout(text) to anon, authenticated;
grant execute on function session_coins(text) to anon, authenticated;
grant execute on function session_history(text) to anon, authenticated;
grant execute on function session_start_attempt(uuid, text, text) to anon, authenticated;
grant execute on function save_answers(uuid, jsonb) to anon, authenticated;
grant execute on function purge_old_attempts(timestamptz) to authenticated;
revoke execute on function purge_old_attempts(timestamptz) from public, anon;
revoke execute on function start_attempt_code(uuid, text, text) from public, anon, authenticated;
revoke execute on function my_history(text) from public, anon, authenticated;
revoke execute on function student_coins(text) from public, anon;
grant execute on function student_coins(text) to authenticated;
revoke execute on function session_student(text) from public, anon, authenticated;
revoke execute on function note_login(text, boolean) from public, anon, authenticated;
revoke execute on function login_blocked(text, int, int) from public, anon, authenticated;
