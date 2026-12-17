begin;

create function public.duplicate_survey(p_survey_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  original public.surveys;
  copy_id uuid;
  copy_question_id uuid;
  question public.questions;
begin
  -- Content edits acquire an exclusive lock on this same survey row.
  select * into original from public.surveys where id = p_survey_id for share;
  if not found then raise exception 'SURVEY_NOT_FOUND'; end if;
  insert into public.surveys(title, description)
    values ('Copy of ' || coalesce(nullif(trim(original.title), ''), 'Untitled survey'), original.description)
    returning id into copy_id;
  for question in select * from public.questions where survey_id = original.id loop
    insert into public.questions(survey_id, question_text, question_type, position)
      values (copy_id, question.question_text, question.question_type, question.position)
      returning id into copy_question_id;
    insert into public.choices(question_id, choice_text, position)
      select copy_question_id, choice_text, position from public.choices where question_id = question.id;
  end loop;
  return copy_id;
end $$;

create function public.archive_survey(p_survey_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.surveys set status = 'archived' where id = p_survey_id;
  if not found then raise exception 'SURVEY_NOT_FOUND'; end if;
end $$;

create function public.delete_survey(p_survey_id uuid, p_confirmed_count bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- Submissions take a shared lock. Recheck after obtaining the exclusive lock.
  perform from public.surveys where id = p_survey_id for update;
  if not found then raise exception 'SURVEY_NOT_FOUND'; end if;
  if p_confirmed_count is distinct from
      (select count(*) from public.responses where survey_id = p_survey_id) then
    raise exception 'RESPONSE_COUNT_CHANGED';
  end if;
  delete from public.surveys where id = p_survey_id;
end $$;

revoke delete on public.surveys from authenticated;
revoke all on function public.duplicate_survey(uuid), public.archive_survey(uuid),
  public.delete_survey(uuid,bigint) from public, anon, authenticated;
grant execute on function public.duplicate_survey(uuid), public.archive_survey(uuid),
  public.delete_survey(uuid,bigint) to authenticated;
commit;
