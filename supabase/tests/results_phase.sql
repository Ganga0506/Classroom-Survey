-- Run the entire file after the results migration. Fixtures are rolled back.
begin;
do $$
declare
  sid uuid; qid uuid; first_choice uuid; other_choice uuid; copy_id uuid;
  snapshot jsonb; report jsonb; exported jsonb;
begin
  insert into public.surveys(title,description) values('Results fixture','Copy this description') returning id into sid;
  insert into public.questions(survey_id,question_text,question_type,position)
    values(sid,'Pick one','multiple_choice',1) returning id into qid;
  insert into public.choices(question_id,choice_text,position) values(qid,'First',1) returning id into first_choice;
  insert into public.choices(question_id,choice_text,position) values(qid,'Other',2) returning id into other_choice;
  set local role authenticated;
  if public.survey_results(sid)->>'response_count' <> '0' then raise exception 'Empty total'; end if;
  if public.survey_results(gen_random_uuid()) is not null then raise exception 'Unknown survey'; end if;
  reset role;
  insert into public.responses(survey_id,anonymous_token)
    select sid,n::text from generate_series(1,1201) n;
  -- Include a historical response with a missing answer.
  insert into public.answers(response_id,question_id,choice_id)
    select id,qid,case when anonymous_token::int<=900 then first_choice else other_choice end
    from public.responses where survey_id=sid and anonymous_token <> '1201';
  update public.surveys set status='closed' where id=sid;
  set local role authenticated;
  report := public.survey_results(sid);
  if report->>'response_count' <> '1201' or report#>>'{questions,0,unanswered}' <> '1'
    or report#>>'{questions,0,choices,0,count}' <> '900'
    or report#>>'{questions,0,choices,1,count}' <> '300'
    or (report#>>'{questions,0,choices,0,percentage}')::numeric <> 74.9
    then raise exception 'Incorrect totals'; end if;
  snapshot := public.survey_export(sid);
  if jsonb_array_length(snapshot->'responses') <> 1201
    or (select count(distinct r->>'id') from jsonb_array_elements(snapshot->'responses') r) <> 1201
    or (select count(*) from jsonb_array_elements(snapshot->'responses') r
          where r->'answers'->>qid::text='Other') <> 300
    or (select count(*) from jsonb_array_elements(snapshot->'responses') r
          where r->'answers'='{}'::jsonb) <> 1 then raise exception 'Incomplete export'; end if;
  perform public.archive_survey(sid);
  exported := public.survey_export(sid);
  if exported->'responses' is distinct from snapshot->'responses'
    or public.survey_results(sid)->'questions' is distinct from report->'questions'
    then raise exception 'Archive changed results'; end if;
  copy_id := public.duplicate_survey(sid);
  if not exists(select from public.surveys where id=copy_id and status='draft'
      and title='Copy of Results fixture' and description='Copy this description')
    or public.survey_results(copy_id)->>'response_count'<>'0'
    or not exists(select from public.questions q join public.choices c on c.question_id=q.id
      where q.survey_id=copy_id and q.id<>qid and q.question_text='Pick one' and c.choice_text='Other' and c.position=2)
    then raise exception 'Incomplete draft copy'; end if;
  set local role anon;
  begin perform public.survey_results(sid); raise exception 'Anonymous results access'; exception when insufficient_privilege then null; end;
  begin perform public.survey_export(sid); raise exception 'Anonymous export access'; exception when insufficient_privilege then null; end;
  reset role;
end $$;
rollback;
select 'PASS — results, export and duplication checks rolled back' as result;
