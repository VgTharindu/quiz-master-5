-- Pre-006 state with problem data: duplicate attempts, a junk answer, a huge number.
insert into tests(id,grade,name,start_at,end_at) values
 ('aaaaaaaa-0000-0000-0000-000000000001',5,'Live',now()-interval '10 min',now()+interval '1 hour'),
 ('aaaaaaaa-0000-0000-0000-000000000002',5,'Old',now()-interval '3 day',now()-interval '2 day');
insert into questions(id,test_id,pos,body,options,correct,marks) values
 ('bbbbbbbb-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000001',1,'Q1','{a,b,c,d}',1,1),
 ('bbbbbbbb-0000-0000-0000-000000000002','aaaaaaaa-0000-0000-0000-000000000001',2,'Q2','{a,b,c,d}',2,1),
 ('bbbbbbbb-0000-0000-0000-000000000003','aaaaaaaa-0000-0000-0000-000000000002',1,'Q3','{a,b}',0,1);
insert into classes(code,name) values ('TC','Testing');
insert into students(class_code,number,name,grade,gender) select 'TC',g,'Child '||g,5,case when g%2=0 then 'F' else 'M' end from generate_series(1,40) g;
update students set created_at = now()-interval '10 day';
-- TC1 has two attempts on the old test (race), one with junk answer
insert into attempts(test_id,student,grade,student_id,student_code,finished,answers)
 select 'aaaaaaaa-0000-0000-0000-000000000002',name,5,id,access_code,true,'{"bbbbbbbb-0000-0000-0000-000000000003":{"a":0}}' from students where access_code='TC1';
insert into attempts(test_id,student,grade,student_id,student_code,finished,answers)
 select 'aaaaaaaa-0000-0000-0000-000000000002',name,5,id,access_code,false,'{"bbbbbbbb-0000-0000-0000-000000000003":{"a":"x"}}' from students where access_code='TC1';
insert into attempts(test_id,student,grade,student_id,student_code,finished,answers)
 select 'aaaaaaaa-0000-0000-0000-000000000002',name,5,id,access_code,true,'{"bbbbbbbb-0000-0000-0000-000000000003":{"a":99999999999}}' from students where access_code='TC2';
