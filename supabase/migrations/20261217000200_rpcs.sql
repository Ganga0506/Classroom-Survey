begin;

create function public.activate_survey(p_survey_id uuid) returns public.surveys
language plpgsql security definer set search_path = '' as $$
declare
  target public.surveys;
begin
  -- Serialize competing activations across different survey IDs.
  perform pg_advisory_xact_lock(4095, 1);
  select * into target from public.surveys where id = p_survey_id for update;
  if not found then raise exception 'SURVEY_NOT_FOUND'; end if;
  if target.status = 'archived' then raise exception 'SURVEY_ARCHIVED'; end if;
  if target.title !~ '[^[:space:]]' then raise exception 'TITLE_REQUIRED'; end if;
  if not exists (select from public.questions where survey_id = target.id) then
    raise exception 'QUESTION_REQUIRED';
  end if;
  if exists (
    select q.id from public.questions q left join public.choices c on c.question_id = q.id
    where q.survey_id = target.id group by q.id
    having count(c.id) < 2 or bool_or(c.choice_text !~ '[^[:space:]]')
       or (q.question_type = 'true_false' and count(c.id) <> 2)
  ) then raise exception 'INVALID_CHOICES'; end if;

  update public.surveys set status = 'closed' where status = 'active' and id <> target.id;
  update public.surveys set status = 'active',
    public_slug = coalesce(public_slug, replace(gen_random_uuid()::text, '-', ''))
    where id = target.id returning * into target;
  return target;
end $$;

create function public.close_survey(p_survey_id uuid) returns public.surveys
language plpgsql security definer set search_path = '' as $$
declare
  target public.surveys;
begin
  update public.surveys set status = 'closed' where id = p_survey_id and status = 'active'
    returning * into target;
  if not found then raise exception 'SURVEY_NOT_ACTIVE'; end if;
  return target;
end $$;

create function public.lookup_survey(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case when s.status in ('closed','archived') then '{"status":"closed"}'::jsonb
      else jsonb_build_object('status','active',
        'survey',jsonb_build_object('id',s.id,'title',s.title,'description',s.description),
        'questions',(select jsonb_agg(jsonb_build_object(
          'id',q.id,'question_text',q.question_text,'question_type',q.question_type,'position',q.position,
          'choices',(select jsonb_agg(jsonb_build_object(
            'id',c.id,'choice_text',c.choice_text,'position',c.position) order by c.position,c.id)
            from public.choices c where c.question_id = q.id)
        ) order by q.position,q.id) from public.questions q where q.survey_id = s.id))
      end
    from public.surveys s where s.public_slug = p_slug and s.status <> 'draft'
  ), '{"status":"not_found"}'::jsonb)
$$;

create function public.submit_survey_response(p_survey_id uuid, p_anonymous_token text, p_answers jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  response_id uuid;
  item record;
  question_ids uuid[] := '{}';
begin
  -- Concurrent submissions share this lock. Closing, deleting and editing wait.
  perform from public.surveys where id = p_survey_id and status = 'active' for share;
  if not found then raise exception 'SURVEY_NOT_ACTIVE'; end if;
  if p_anonymous_token is null or p_anonymous_token !~ '[^[:space:]]' then
    raise exception 'TOKEN_REQUIRED';
  end if;
  if jsonb_typeof(p_answers) is distinct from 'array' then raise exception 'INVALID_ANSWERS'; end if;
  if exists (select from jsonb_array_elements(p_answers) a where jsonb_typeof(a) <> 'object') then
    raise exception 'INVALID_ANSWERS';
  end if;

  insert into public.responses (survey_id, anonymous_token) values (p_survey_id, p_anonymous_token)
    on conflict (survey_id, anonymous_token) do nothing returning id into response_id;
  if not found then raise exception 'DUPLICATE_RESPONSE'; end if;
  for item in select * from jsonb_to_recordset(p_answers) as a(question_id uuid, choice_id uuid)
  loop
    if item.question_id = any(question_ids) or not exists
      (select from public.questions where id = item.question_id and survey_id = p_survey_id)
    then raise exception 'INVALID_QUESTION'; end if;
    if not exists (select from public.choices where id = item.choice_id and question_id = item.question_id)
    then raise exception 'INVALID_CHOICE'; end if;
    insert into public.answers (response_id, question_id, choice_id)
      values (response_id, item.question_id, item.choice_id);
    question_ids := array_append(question_ids, item.question_id);
  end loop;
  if cardinality(question_ids) <> (select count(*) from public.questions where survey_id = p_survey_id)
  then raise exception 'MISSING_REQUIRED_ANSWER'; end if;
  return jsonb_build_object('success',true,'response_id',response_id);
exception when invalid_text_representation then raise exception 'INVALID_ANSWERS';
end $$;

revoke all on function public.activate_survey(uuid), public.close_survey(uuid),
  public.lookup_survey(text), public.submit_survey_response(uuid,text,jsonb)
  from public, anon, authenticated;
grant execute on function public.activate_survey(uuid), public.close_survey(uuid) to authenticated;
grant execute on function public.lookup_survey(text), public.submit_survey_response(uuid,text,jsonb)
  to anon, authenticated;
commit;
