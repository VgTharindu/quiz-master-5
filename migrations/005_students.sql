-- Student registration and login with an access number (class code + number, e.g. TC25).
-- Run once in the Supabase SQL Editor after 004_security.sql. Safe to run again.

do $$
begin
  if to_regprocedure('public.is_teacher()') is null then
    raise exception 'Run 004_security.sql (quiz_master_full_setup.sql) first.';
  end if;
end $$;

-- 1. Classes: every tuition class has a two-letter code, e.g. TC = Testing class.
create table if not exists classes (
  code text primary key check (code ~ '^[A-Z]{2}$'),
  name text not null check (length(trim(name)) between 1 and 60),
  created_at timestamptz not null default now()
);

-- 2. Students. access_code is built by the database (class code + number) and is unique.
create table if not exists students (
  id uuid primary key default gen_random_uuid(),
  class_code text not null references classes (code) on update cascade,
  number int not null check (number between 1 and 9999),
  access_code text generated always as (class_code || number::text) stored unique,
  name text not null check (length(trim(name)) between 2 and 60),
  grade int not null check (grade between 1 and 13),
  gender text not null check (gender in ('M', 'F')),
  created_at timestamptz not null default now(),
  unique (class_code, number)
);

alter table classes enable row level security;
alter table students enable row level security;
drop policy if exists teacher_all on classes;
drop policy if exists teacher_all on students;
create policy teacher_all on classes for all to authenticated using (is_teacher()) with check (is_teacher());
create policy teacher_all on students for all to authenticated using (is_teacher()) with check (is_teacher());

-- 3. Attempts remember which registered student made them.
alter table attempts add column if not exists student_id uuid references students (id) on delete set null;
alter table attempts add column if not exists student_code text;
create index if not exists attempts_student_id on attempts (student_id);

-- Tests a child took by name before registration are linked to them when they are registered,
-- so their history and coins carry over.
create or replace function link_old_attempts() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update attempts
  set student_id = new.id, student_code = new.access_code
  where student_id is null
    and grade = new.grade
    and lower(regexp_replace(trim(student), '\s+', ' ', 'g')) = lower(regexp_replace(trim(new.name), '\s+', ' ', 'g'));
  return new;
end $$;
drop trigger if exists students_link_old on students;
create trigger students_link_old after insert on students for each row execute function link_old_attempts();

-- Keeps the code shown on attempts in step if the teacher changes a student's class or number.
create or replace function sync_attempt_codes() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.access_code is distinct from old.access_code or new.name is distinct from old.name then
    update attempts set student_code = new.access_code, student = new.name where student_id = new.id;
  end if;
  return new;
end $$;
drop trigger if exists students_sync_codes on students;
create trigger students_sync_codes after update on students for each row execute function sync_attempt_codes();

-- 4. Access codes are typed by children: ignore case and spaces ("tc 25" = "TC25").
create or replace function clean_code(code text) returns text
language sql immutable as $$ select upper(regexp_replace(coalesce(code, ''), '\s+', '', 'g')) $$;

-- 5. Student login: returns the child's details, or an error 'no student'.
create or replace function student_login(code text) returns json
language plpgsql stable security definer set search_path = public as $$
declare s students;
begin
  select * into s from students where access_code = clean_code(code);
  if s.id is null then raise exception 'no student'; end if;
  return json_build_object('code', s.access_code, 'name', s.name, 'grade', s.grade, 'gender', s.gender);
end $$;

-- 6. Start (or continue) a test with an access code. Same device rule as start_attempt in 004.
create or replace function start_attempt_code(tid uuid, code text, dk text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  s students;
  t tests;
  a attempts;
  aid uuid;
begin
  if dk is not null and length(dk) > 64 then raise exception 'bad key'; end if;
  select * into s from students where access_code = clean_code(code);
  if s.id is null then raise exception 'no student'; end if;
  select * into t from tests where id = tid and grade = s.grade;
  if t.id is null then raise exception 'no test'; end if;

  select * into a from attempts where test_id = tid and student_id = s.id;
  if a.id is not null then
    if a.finished or now() >= t.end_at then return a.id; end if;
    if a.device_key is null then
      update attempts set device_key = dk where id = a.id;
      return a.id;
    end if;
    if a.device_key = dk then return a.id; end if;
    raise exception 'taken';
  end if;

  if now() < t.start_at or now() >= t.end_at then raise exception 'closed'; end if;
  insert into attempts (test_id, student, grade, device_key, student_id, student_code)
  values (tid, s.name, s.grade, dk, s.id, s.access_code)
  returning id into aid;
  return aid;
end $$;

-- 7. A child's own history: every finished test of their grade since they joined, plus any
--    test they took before. Score and total are included so the list can show marks.
create or replace function my_history(code text) returns json
language plpgsql stable security definer set search_path = public as $$
declare s students;
begin
  select * into s from students where access_code = clean_code(code);
  if s.id is null then raise exception 'no student'; end if;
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

-- 8. Coins for a registered child.
create or replace function student_coins(code text) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(sum(correct_count(a)), 0)::int
  from attempts a
  join tests t on t.id = a.test_id
  join students s on s.id = a.student_id
  where s.access_code = clean_code(code)
    and (a.finished or now() >= t.end_at)
$$;

-- 9. Teacher coin board, now keyed by student (falls back to the name for old attempts).
drop function if exists coin_board(int);
create function coin_board(g int) returns table(student text, code text, skey text, coins int)
language sql stable security definer set search_path = public as $$
  select min(a.student), min(a.student_code),
         coalesce(a.student_id::text, lower(trim(a.student))),
         coalesce(sum(correct_count(a)), 0)::int
  from attempts a
  join tests t on t.id = a.test_id
  where is_teacher()
    and a.grade = g
    and (a.finished or now() >= t.end_at)
  group by coalesce(a.student_id::text, lower(trim(a.student)))
$$;

-- 10. Who may call what. Name-only login is switched off: children now use their access number.
grant execute on function student_login(text) to anon, authenticated;
grant execute on function start_attempt_code(uuid, text, text) to anon, authenticated;
grant execute on function my_history(text) to anon, authenticated;
grant execute on function student_coins(text) to anon, authenticated;
revoke execute on function coin_board(int) from public, anon;
grant execute on function coin_board(int) to authenticated;
revoke execute on function start_attempt(uuid, text, int, text) from public, anon, authenticated;
revoke execute on function get_coins(text, int) from public, anon, authenticated;
revoke execute on function link_old_attempts() from public, anon, authenticated;
revoke execute on function sync_attempt_codes() from public, anon, authenticated;
