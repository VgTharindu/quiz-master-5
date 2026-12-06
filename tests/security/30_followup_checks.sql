\pset tuples_only on
\echo F3) helpers without fixed search_path (expect none):
select p.oid::regprocedure from pg_proc p where p.proname in ('answer_index','token_hash','client_ip','clean_code') and not exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%');
delete from login_attempts;
set role anon;
\echo F1) 250 wrong codes, each from a different faked address, each a different code:
select count(*) filter (where (r::jsonb->>'error')='too many') as blocked from (
  select set_config('request.headers', json_build_object('x-forwarded-for','7.7.'||(g/250)||'.'||(g%250))::text, false), student_login('ZZ'||g) r
  from generate_series(1,250) g) s;
\echo F1b) site-wide block also blocks a correct code (expect too many):
select student_login('TC7');
reset role;
\echo F1c) after the window, logins work again:
update login_attempts set window_start = now() - interval '16 minutes';
set role anon;
select student_login('TC7')::jsonb ? 'token';
\echo anon cannot call helpers (expect permission denied):
select client_ip();
reset role;
\echo scores still work (teacher coin board):
set role authenticated; select set_config('request.uid','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select set_config('request.jwt.claims','{"aal":"aal2"}',false) \g /dev/null
select count(*) from coin_board(5);
