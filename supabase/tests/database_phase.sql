-- Run this entire file in one SQL Editor query, as postgres.
begin;

create function pg_temp.check_true(ok boolean, label text) returns void
language plpgsql as $$
begin
  if ok is distinct from true then raise exception 'FAILED: %',label; end if;
end $$;

-- Security invoker: the statement executes with the current test role's grants.
create function pg_temp.expect_error(statement text, expected text) returns void
language plpgsql as $$
begin
  begin
    execute statement;
  exception when others then
    if sqlstate = expected or sqlerrm = expected then return; end if;
    raise exception 'Expected %, got % (%) for %', expected, sqlerrm, sqlstate, statement;
  end;
  raise exception 'Expected %, statement succeeded: %', expected, statement;
end $$;

do $test$
declare
  s uuid; copy_id uuid; q uuid; q2 uuid; c uuid; c2 uuid; spare uuid;
  prior_time timestamptz; slug text; payload jsonb;
  arg jsonb; result jsonb; tbl text; statement text;
begin
  foreach tbl in array array['surveys','questions','choices','responses','answers'] loop
    perform pg_temp.check_true((select relrowsecurity from pg_class
      where oid = format('public.%I',tbl)::regclass),'RLS enabled on '||tbl);
  end loop;
  set local role authenticated;
  insert into public.surveys (title) values ('  ') returning id,updated_at into s,prior_time;
  perform pg_temp.expect_error(format('select public.activate_survey(%L)',s),'TITLE_REQUIRED');
  update public.surveys set title = 'Database test' where id = s;
  perform pg_temp.check_true((select updated_at > prior_time from public.surveys where id=s),'updated_at');
  perform pg_temp.expect_error(format('select public.activate_survey(%L)',s),'QUESTION_REQUIRED');
  perform pg_temp.expect_error(format('update public.surveys set status=''active'' where id=%L',s),'42501');

  insert into public.questions (survey_id,question_type,position) values (s,'true_false',1) returning id into q;
  insert into public.choices (question_id,choice_text,position) values (q,'True',1) returning id into c;
  perform pg_temp.expect_error(format('select public.activate_survey(%L)',s),'INVALID_CHOICES');
  insert into public.choices (question_id,choice_text,position) values (q,E'\t',2) returning id into spare;
  perform pg_temp.expect_error(format('select public.activate_survey(%L)',s),'INVALID_CHOICES');
  update public.choices set choice_text='False' where id=spare;
  insert into public.choices (question_id,choice_text,position) values (q,'Third',3) returning id into spare;
  perform pg_temp.expect_error(format('select public.activate_survey(%L)',s),'INVALID_CHOICES');
  delete from public.choices where id=spare;

  insert into public.questions (survey_id,question_type,position) values (s,'multiple_choice',2) returning id into q2;
  insert into public.choices (question_id,choice_text,position) values (q2,'A',1) returning id into c2;
  insert into public.choices (question_id,choice_text,position) values (q2,'B',2);
  select a.public_slug into slug from public.activate_survey(s) a;
  perform pg_temp.check_true(slug is not null,'generated slug');
  perform pg_temp.expect_error(format('delete from public.questions where id=%L',q),'SURVEY_ACTIVE');
  payload := jsonb_build_array(jsonb_build_object('question_id',q,'choice_id',c),
                               jsonb_build_object('question_id',q2,'choice_id',c2));

  set local role anon;
  foreach tbl in array array['surveys','questions','choices','responses','answers'] loop
    perform pg_temp.expect_error(format('insert into public.%I default values',tbl),'42501');
    perform pg_temp.check_true(not has_table_privilege(current_user,'public.'||tbl,'TRUNCATE'),'no truncate '||tbl);
  end loop;
  perform pg_temp.expect_error('select * from public.responses','42501');
  perform pg_temp.expect_error('select * from public.answers','42501');
  perform pg_temp.expect_error(format('select public.activate_survey(%L)',s),'42501');
  perform pg_temp.expect_error(format('select public.close_survey(%L)',s),'42501');
  perform pg_temp.check_true((select count(*)=1 from public.surveys),'exactly one visible survey');
  perform pg_temp.check_true((select count(*)=2 from public.questions where survey_id=s),'active questions');
  perform pg_temp.check_true((select count(*)=2 from public.choices where question_id=q),'active choices');
  result := public.lookup_survey(slug);
  perform pg_temp.check_true(result->>'status'='active' and result->'survey'->>'id'=s::text
    and jsonb_array_length(result->'questions')=2
    and result - array['status','survey','questions']='{}'::jsonb,'active public lookup');
  perform pg_temp.check_true(public.lookup_survey(gen_random_uuid()::text)='{"status":"not_found"}','missing slug');

  perform pg_temp.expect_error(format('select public.submit_survey_response(%L,NULL,%L)',s,payload),'TOKEN_REQUIRED');
  perform pg_temp.expect_error(format('select public.submit_survey_response(%L,%L,%L)',s,E' \t',payload),'TOKEN_REQUIRED');
  foreach arg in array array['null'::jsonb,'{}'::jsonb,'[1]'::jsonb,'[{"question_id":"bad"}]'::jsonb] loop
    perform pg_temp.expect_error(format('select public.submit_survey_response(%L,''test'',%L)',s,arg),'INVALID_ANSWERS');
  end loop;
  perform pg_temp.expect_error(format('select public.submit_survey_response(%L,''test'',%L)',s,payload-1),'MISSING_REQUIRED_ANSWER');
  perform pg_temp.expect_error(format('select public.submit_survey_response(%L,''test'',%L)',s,payload||payload),'INVALID_QUESTION');
  arg := jsonb_set(payload,'{1,question_id}',to_jsonb(gen_random_uuid()));
  perform pg_temp.expect_error(format('select public.submit_survey_response(%L,''test'',%L)',s,arg),'INVALID_QUESTION');
  arg := jsonb_set(payload,'{1,choice_id}',to_jsonb(c));
  perform pg_temp.expect_error(format('select public.submit_survey_response(%L,''test'',%L)',s,arg),'INVALID_CHOICE');
  result := public.submit_survey_response(s,'test',payload);
  perform pg_temp.check_true(result->>'success'='true' and result->>'response_id' is not null,'submission receipt');
  perform pg_temp.expect_error(format('select public.submit_survey_response(%L,''test'',%L)',s,payload),'DUPLICATE_RESPONSE');

  set local role authenticated;
  perform pg_temp.check_true((select count(*)=1 from public.responses where survey_id=s),'atomic response');
  perform pg_temp.check_true((select count(*)=2 from public.answers where question_id in (q,q2)),'atomic answers');
  perform public.close_survey(s);
  set local role anon;
  perform pg_temp.check_true(public.lookup_survey(slug)='{"status":"closed"}','closed status only');
  perform pg_temp.check_true(not exists (select from public.surveys where id=s)
    and not exists (select from public.questions where survey_id=s)
    and not exists (select from public.choices where question_id=q),'closed rows hidden');
  perform pg_temp.expect_error(format('select public.submit_survey_response(%L,''other'',%L)',s,payload),'SURVEY_NOT_ACTIVE');

  set local role authenticated;
  foreach statement in array array[
    format('insert into public.questions (survey_id,question_type,position) values (%L,''multiple_choice'',3)',s),
    format('update public.questions set question_text=''changed'' where id=%L',q),
    format('update public.questions set position=9 where id=%L',q),
    format('delete from public.questions where id=%L',q),
    format('insert into public.choices (question_id,position) values (%L,3)',q),
    format('update public.choices set choice_text=''changed'' where id=%L',c),
    format('update public.choices set position=9 where id=%L',c),
    format('delete from public.choices where id=%L',c)
  ] loop perform pg_temp.expect_error(statement,'SURVEY_HAS_RESPONSES'); end loop;
  perform pg_temp.expect_error('delete from public.responses where false','42501');
  perform pg_temp.expect_error('delete from public.answers where false','42501');

  copy_id := public.duplicate_survey(s);
  perform pg_temp.check_true((select title='Copy of Database test' and status='draft' and public_slug is null
    from public.surveys where id=copy_id),'fresh draft copy');
  perform pg_temp.check_true((select count(*)=2 from public.questions where survey_id=copy_id),'questions copied');
  perform pg_temp.check_true((select count(*)=4 from public.choices c join public.questions q on q.id=c.question_id
    where q.survey_id=copy_id),'choices copied');
  select id into spare from public.questions where survey_id=copy_id order by position limit 1;
  update public.questions set question_text='Editable copy' where survey_id=copy_id;
  update public.choices set choice_text='Edited' where question_id=spare;
  perform pg_temp.check_true(not exists (select from public.responses where survey_id=copy_id),'copy has no responses');
  perform public.activate_survey(s);
  perform public.activate_survey(copy_id);
  perform pg_temp.check_true((select status='closed' from public.surveys where id=s),'activation closes prior survey');
  select jsonb_agg(jsonb_build_object('question_id',id,'choice_id',
    (select id from public.choices where question_id=question.id order by position limit 1)))
    into payload from public.questions question where survey_id=copy_id;
  perform public.submit_survey_response(copy_id,'test',payload);
  perform pg_temp.expect_error(format('delete from public.surveys where id=%L',s),'42501');
  perform pg_temp.expect_error(format('select public.delete_survey(%L,0)',s),'RESPONSE_COUNT_CHANGED');
  perform public.delete_survey(s,1);
  perform pg_temp.check_true(not exists (select from public.questions where survey_id=s)
    and not exists (select from public.choices where question_id in (q,q2))
    and not exists (select from public.responses where survey_id=s)
    and not exists (select from public.answers where question_id in (q,q2)),'whole survey cascade');
  perform public.archive_survey(copy_id);
  select public_slug into slug from public.surveys where id=copy_id;
  set local role anon;
  perform pg_temp.expect_error(format('select public.duplicate_survey(%L)',copy_id),'42501');
  perform pg_temp.expect_error(format('select public.archive_survey(%L)',copy_id),'42501');
  perform pg_temp.expect_error(format('select public.delete_survey(%L,1)',copy_id),'42501');
  perform pg_temp.check_true(public.lookup_survey(slug)='{"status":"closed"}','archived status only');
  reset role;
end $test$;
rollback;
select 'PASS — database checks completed and fixtures rolled back' as result;
