begin;

create table public.surveys (
  id uuid primary key default gen_random_uuid(),
  title text not null default '',
  description text,
  status text not null default 'draft' check (status in ('draft','active','closed','archived')),
  public_slug text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'active' or (public_slug is not null and title ~ '[^[:space:]]'))
);
create unique index only_one_active_survey on public.surveys (status) where status = 'active';
create index surveys_status_idx on public.surveys (status);

create table public.questions (
  id uuid primary key default gen_random_uuid(),
  survey_id uuid not null references public.surveys on delete cascade,
  question_text text not null default '',
  question_type text not null check (question_type in ('multiple_choice','true_false')),
  position integer not null,
  created_at timestamptz not null default now()
);
create index questions_survey_id_idx on public.questions (survey_id);

create table public.choices (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.questions on delete cascade,
  choice_text text not null default '',
  position integer not null,
  created_at timestamptz not null default now()
);
create index choices_question_id_idx on public.choices (question_id);

create table public.responses (
  id uuid primary key default gen_random_uuid(),
  survey_id uuid not null references public.surveys on delete cascade,
  anonymous_token text not null check (anonymous_token ~ '[^[:space:]]'),
  submitted_at timestamptz not null default now(),
  unique (survey_id, anonymous_token)
);
-- The unique index also supports lookups by survey_id.
create index responses_submitted_at_idx on public.responses (submitted_at);

create table public.answers (
  id uuid primary key default gen_random_uuid(),
  response_id uuid not null references public.responses on delete cascade,
  question_id uuid not null references public.questions on delete cascade,
  choice_id uuid references public.choices on delete set null,
  text_answer text,
  created_at timestamptz not null default now(),
  unique (response_id, question_id)
);
-- The unique index also supports lookups by response_id.
create index answers_question_id_idx on public.answers (question_id);
create index answers_choice_id_idx on public.answers (choice_id);

create function public.touch_survey() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end $$;
create trigger surveys_updated_at before update on public.surveys
for each row execute function public.touch_survey();

create function public.guard_survey_content() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  parent_id uuid;
  parent_status text;
begin
  if tg_table_name = 'questions' then
    if tg_op = 'UPDATE' and old.survey_id <> new.survey_id then
      raise exception 'QUESTION_PARENT_IMMUTABLE';
    end if;
    parent_id := case when tg_op = 'DELETE' then old.survey_id else new.survey_id end;
  else
    if tg_op = 'UPDATE' and old.question_id <> new.question_id then
      raise exception 'CHOICE_PARENT_IMMUTABLE';
    end if;
    select survey_id into parent_id from public.questions
    where id = case when tg_op = 'DELETE' then old.question_id else new.question_id end;
  end if;

  -- The editor cannot change parent IDs. Lock this survey against activation.
  -- During a cascade the deleted parent is already absent.
  select status into parent_status from public.surveys where id = parent_id for update;
  if found then
    if exists (select from public.responses where survey_id = parent_id) then
      raise exception 'SURVEY_HAS_RESPONSES';
    end if;
    if parent_status = 'active' then raise exception 'SURVEY_ACTIVE'; end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create trigger guard_questions before insert or update or delete on public.questions
for each row execute function public.guard_survey_content();
create trigger guard_choices before insert or update or delete on public.choices
for each row execute function public.guard_survey_content();

alter table public.surveys enable row level security;
alter table public.questions enable row level security;
alter table public.choices enable row level security;
alter table public.responses enable row level security;
alter table public.answers enable row level security;

revoke all on public.surveys, public.questions, public.choices, public.responses, public.answers
from public, anon, authenticated;
grant select on public.surveys, public.questions, public.choices to anon, authenticated;
grant select on public.responses, public.answers to authenticated;
grant delete on public.surveys, public.questions, public.choices to authenticated;
grant insert (title, description), update (title, description) on public.surveys to authenticated;
grant insert (survey_id, question_text, question_type, position),
      update (question_text, question_type, position) on public.questions to authenticated;
grant insert (question_id, choice_text, position), update (choice_text, position)
on public.choices to authenticated;

create policy instructor_surveys on public.surveys for all to authenticated using (true) with check (true);
create policy instructor_questions on public.questions for all to authenticated using (true) with check (true);
create policy instructor_choices on public.choices for all to authenticated using (true) with check (true);
create policy instructor_responses on public.responses for select to authenticated using (true);
create policy instructor_answers on public.answers for select to authenticated using (true);

create policy student_surveys on public.surveys for select to anon using (status = 'active');
create policy student_questions on public.questions for select to anon using
  (exists (select from public.surveys s where s.id = survey_id and s.status = 'active'));
create policy student_choices on public.choices for select to anon using
  (exists (select from public.questions q where q.id = question_id));

revoke all on function public.touch_survey(), public.guard_survey_content() from public, anon, authenticated;
commit;
