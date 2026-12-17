begin;

-- Return one JSON value per request so PostgREST's row limit does not trim
-- response totals, question lists, or export rows. Each query has one snapshot.
create function public.survey_results(p_survey_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with total as (
    select count(*) as n from public.responses where survey_id = p_survey_id
  ), tallies as (
    select a.question_id, a.choice_id, count(*) as n
    from public.responses r join public.answers a on a.response_id = r.id
    where r.survey_id = p_survey_id and (a.choice_id is not null or a.text_answer is not null)
    group by a.question_id, a.choice_id
  )
  select jsonb_build_object('title',s.title,'status',s.status,'response_count',total.n,
    'questions',coalesce((select jsonb_agg(jsonb_build_object(
      'id',q.id,'text',q.question_text,
      'unanswered',total.n-coalesce((select sum(t.n) from tallies t where t.question_id=q.id),0),
      'choices',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'text',c.choice_text,
        'count',coalesce(t.n,0),'percentage',coalesce(round(100.0*t.n/nullif(total.n,0),1),0))
        order by c.position,c.id)
        from public.choices c left join tallies t on t.question_id=q.id and t.choice_id=c.id
        where c.question_id=q.id),'[]'::jsonb))
      order by q.position,q.id) from public.questions q where q.survey_id=s.id),'[]'::jsonb))
  from public.surveys s cross join total where s.id=p_survey_id
$$;

create function public.survey_export(p_survey_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'survey',jsonb_build_object('id',s.id,'title',s.title,'description',s.description,
      'status',s.status,'created_at',s.created_at),
    'questions',coalesce((select jsonb_agg(jsonb_build_object('id',q.id,'text',q.question_text)
      order by q.position,q.id) from public.questions q where q.survey_id=s.id),'[]'::jsonb),
    'responses',coalesce((select jsonb_agg(jsonb_build_object(
      'id',r.id,'submitted_at',r.submitted_at,'answers',coalesce((
        select jsonb_object_agg(a.question_id,coalesce(c.choice_text,a.text_answer))
        from public.answers a left join public.choices c on c.id=a.choice_id
        where a.response_id=r.id),'{}'::jsonb)) order by r.submitted_at,r.id)
      from public.responses r where r.survey_id=s.id),'[]'::jsonb))
  from public.surveys s where s.id=p_survey_id
$$;

revoke all on function public.survey_results(uuid), public.survey_export(uuid) from public, anon, authenticated;
grant execute on function public.survey_results(uuid), public.survey_export(uuid) to authenticated;
commit;
