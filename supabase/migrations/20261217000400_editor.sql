begin;

-- A single snapshot also avoids truncating an embedded questions or choices list.
create function public.load_survey_editor(p_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'title',s.title,'description',coalesce(s.description,''),'status',s.status,
    'updated_at',s.updated_at,'answered',exists(select from public.responses where survey_id=s.id),
    'questions',coalesce((
      select jsonb_agg(jsonb_build_object('id',q.id,'text',q.question_text,'type',q.question_type,
        'choices',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'text',c.choice_text)
          order by c.position,c.id) from public.choices c where c.question_id=q.id),'[]'::jsonb))
        order by q.position,q.id) from public.questions q where q.survey_id=s.id
    ),'[]'::jsonb)
  ) from public.surveys s where s.id=p_id
$$;

create function public.save_survey_editor(
  p_id uuid, p_version timestamptz, p_title text, p_description text,
  p_questions jsonb, p_activate boolean
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  survey public.surveys;
  question record;
  choice record;
  answered boolean;
begin
  if p_activate then perform pg_advisory_xact_lock(4095,1); end if;
  -- A new editor generates its ID once. Retrying creation cannot create two surveys.
  if p_version is null then
    insert into public.surveys(id) values(p_id) on conflict do nothing;
    if not found then raise exception 'SURVEY_CHANGED'; end if;
  end if;
  select * into survey from public.surveys where id=p_id for update;
  if not found then raise exception 'SURVEY_NOT_FOUND'; end if;
  if survey.status in ('active','archived') then raise exception 'SURVEY_READ_ONLY'; end if;
  if p_version is not null and p_version <> survey.updated_at then raise exception 'SURVEY_CHANGED'; end if;
  select exists(select from public.responses where survey_id=p_id) into answered;
  -- A null questions argument explicitly requests a metadata-only save.
  if answered and p_questions is not null then raise exception 'SURVEY_HAS_RESPONSES'; end if;
  if p_questions is not null then
    if jsonb_typeof(p_questions) <> 'array' then raise exception 'INVALID_QUESTIONS'; end if;
    delete from public.questions where survey_id=p_id;
    for question in select * from jsonb_array_elements(p_questions) with ordinality as q(item,pos) loop
      if jsonb_typeof(question.item->'choices') is distinct from 'array' then raise exception 'INVALID_CHOICES'; end if;
      insert into public.questions(id,survey_id,question_text,question_type,position)
        values ((question.item->>'id')::uuid,p_id,question.item->>'text',question.item->>'type',question.pos);
      for choice in select * from jsonb_array_elements(question.item->'choices') with ordinality as c(item,pos) loop
        insert into public.choices(id,question_id,choice_text,position)
          values ((choice.item->>'id')::uuid,(question.item->>'id')::uuid,choice.item->>'text',choice.pos);
      end loop;
    end loop;
  end if;
  update public.surveys set title=p_title,description=nullif(p_description,''),
    status=case when answered then status else 'draft' end where id=p_id returning * into survey;
  if p_activate then select * into survey from public.activate_survey(p_id); end if;
  return jsonb_build_object('id',survey.id,'status',survey.status,'updated_at',survey.updated_at);
end $$;

-- Apply the active metadata lock to direct instructor edits as well.
create function public.guard_active_metadata() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.status='active' then raise exception 'SURVEY_READ_ONLY'; end if;
  return new;
end $$;
create trigger guard_active_metadata before update of title,description on public.surveys
for each row execute function public.guard_active_metadata();

revoke all on function public.guard_active_metadata(), public.load_survey_editor(uuid),
  public.save_survey_editor(uuid,timestamptz,text,text,jsonb,boolean) from public, anon, authenticated;
grant execute on function public.load_survey_editor(uuid),
  public.save_survey_editor(uuid,timestamptz,text,text,jsonb,boolean) to authenticated;
commit;
