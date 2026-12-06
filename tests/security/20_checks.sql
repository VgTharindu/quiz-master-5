\set ON_ERROR_STOP 0
\pset tuples_only on
\echo A1) duplicates moved to backup (expect backup 1, TC1 attempts 1, kept one finished):
select count(*) from attempts_duplicates_backup;
select count(*), bool_and(finished) from attempts where student_code='TC1';
\echo B/H) junk answers no longer break coin_board / scores (expect rows, no error):
set role authenticated; select set_config('request.uid','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select count(*) from coin_board(5);
reset role;
set role anon;
\echo L1) login TC5 returns token:
select student_login(' tc5 ')::jsonb ->> 'token' as tok \gset
select length(:'tok');
\echo L2) unknown code -> error json (not exception):
select student_login('TC99');
\echo L3) old code-only functions revoked for anon (expect permission denied x3):
select my_history('TC5');
select student_coins('TC5');
select start_attempt_code('aaaaaaaa-0000-0000-0000-000000000001','TC5','phoneA1234');
\echo S1) bad token -> session error:
select session_history('nope');
\echo S2) session_me / history with token:
select session_me(:'tok');
select json_array_length(session_history(:'tok'));
\echo G) start attempt phone A, same phone same id, phone B taken:
select session_start_attempt('aaaaaaaa-0000-0000-0000-000000000001',:'tok','phoneA1234') as a1 \gset
select session_start_attempt('aaaaaaaa-0000-0000-0000-000000000001',:'tok','phoneA1234') = :'a1';
select session_start_attempt('aaaaaaaa-0000-0000-0000-000000000001',:'tok','phoneB1234');
\echo V) save_answers strips junk: valid Q1, bad index, string, unknown question, other test question:
select save_answers(:'a1', '{"bbbbbbbb-0000-0000-0000-000000000001":{"a":1,"s":4.27},"bbbbbbbb-0000-0000-0000-000000000002":{"a":9},"zzz":{"a":0},"bbbbbbbb-0000-0000-0000-000000000003":{"a":0},"x":"y"}');
reset role;
select answers from attempts where id=:'a1';
set role anon;
select save_answers(:'a1', '{"bbbbbbbb-0000-0000-0000-000000000002":{"a":"x","s":3}}');
reset role; select answers from attempts where id=:'a1'; set role anon;
select save_answers(:'a1', '[1,2]'); select save_answers(:'a1', null);
\echo TC3) finish, then phone B (another device) cannot open while live (expect taken):
select save_answers(:'a1', '{"bbbbbbbb-0000-0000-0000-000000000001":{"a":1},"bbbbbbbb-0000-0000-0000-000000000002":{"a":2}}') \g /dev/null
select finish_attempt(:'a1') \g /dev/null
select session_start_attempt('aaaaaaaa-0000-0000-0000-000000000001',:'tok','phoneB1234');
select session_coins(:'tok') as coins_live_finished;
\echo R) rate limit: 25 wrong codes from one address -> too many, then even a right code blocked:
select count(*) filter (where (student_login('ZZ'||g)::jsonb->>'error')='too many') from generate_series(1,25) g;
select student_login('TC6');
\echo R2) another address still works:
select set_config('request.headers','{"x-forwarded-for":"9.9.9.9, 10.0.0.1"}',false) \g /dev/null
select student_login('TC6')::jsonb ? 'token';
\echo R3) per-code: 12 wrong guesses at one code from many addresses blocked after 10:
select count(*) filter (where (r::jsonb->>'error')='too many') from (select set_config('request.headers', json_build_object('x-real-ip','5.5.5.'||g)::text,false), student_login('QQ7') r from generate_series(1,12) g) s;
\echo X) logout kills token:
select session_logout(:'tok');
select session_me(:'tok');
\echo C) concurrent create: unique index blocks a second row (expect unique violation):
reset role;
insert into attempts(test_id,student,grade,student_id,student_code) select 'aaaaaaaa-0000-0000-0000-000000000001',name,5,id,access_code from students where access_code='TC5';
\echo M) MFA: teacher with verified factor at aal1 is not teacher; at aal2 is:
insert into auth.mfa_factors(user_id,status) values ('11111111-1111-1111-1111-111111111111','verified');
set role authenticated; select set_config('request.uid','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select set_config('request.jwt.claims','{"aal":"aal1"}',false) \g /dev/null
select is_teacher(), count(*) from students;
select set_config('request.jwt.claims','{"aal":"aal2"}',false) \g /dev/null
select is_teacher(), count(*) from students;
\echo P) purge: too recent cutoff rejected, old cutoff ok:
select purge_old_attempts(now()-interval '1 day');
select purge_old_attempts(now()+interval '0 day' - interval '31 day');
\echo P2) anon cannot purge:
reset role; set role anon;
select purge_old_attempts(now()-interval '60 day');
reset role;
\echo K) bad question data rejected:
insert into questions(test_id,pos,body,options,correct) values ('aaaaaaaa-0000-0000-0000-000000000001',3,'Q','{a,b}',5);
\echo BKT) bucket limits:
select file_size_limit, allowed_mime_types from storage.buckets where id='qimg';
\echo T) tokens stored hashed only (expect 0 rows matching raw token):
select count(*) from student_sessions where token_hash = :'tok';
\echo TS) student_coins: anon denied, teacher (aal2) ok:
set role anon; select student_coins('TC1'); reset role;
set role authenticated; select set_config('request.uid','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select set_config('request.jwt.claims','{"aal":"aal2"}',false) \g /dev/null
select student_coins('tc1');
\echo TL) teacher logs out all phones of one child:
delete from student_sessions where student_id=(select id from students where access_code='TC6');
reset role; select count(*) from student_sessions s join students t on t.id=s.student_id where t.access_code='TC6';
