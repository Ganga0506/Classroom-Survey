-- Run after the editor migration. All changes below are rolled back.
begin;
set local role authenticated;
do $$
declare
  sid uuid := gen_random_uuid();
  qid uuid := gen_random_uuid();
  cid uuid := gen_random_uuid();
  questions jsonb := jsonb_build_array(jsonb_build_object('id',qid,'text','Ready?',
    'type','true_false','choices',jsonb_build_array(jsonb_build_object('id',cid,'text','True'),
    jsonb_build_object('id',gen_random_uuid(),'text','False'))));
  saved jsonb;
  original jsonb;
  version_ts timestamptz;
begin
  saved := public.save_survey_editor(sid,null,'','', '[]',false);
  version_ts := (saved->>'updated_at')::timestamptz;
  saved := public.save_survey_editor(sid,version_ts,'Quiz','Details',questions,false);
  original := public.load_survey_editor(sid);
  if original->'questions' is distinct from questions then raise exception 'Round trip failed'; end if;
  begin
    perform public.save_survey_editor(sid,version_ts,'Stale','', '[]',false);
    raise exception 'Accepted stale write';
  exception when raise_exception then if sqlerrm <> 'SURVEY_CHANGED' then raise; end if; end;
  version_ts := (saved->>'updated_at')::timestamptz;
  -- Repeated question ID fails after the replacement has already inserted one question.
  begin
    perform public.save_survey_editor(sid,version_ts,'Partial','',questions || questions,false);
    raise exception 'Accepted duplicate question IDs';
  exception when unique_violation then null; end;
  begin
    perform public.save_survey_editor(sid,version_ts,'Partial','', '[]',true);
    raise exception 'Activated empty survey';
  exception when raise_exception then if sqlerrm <> 'QUESTION_REQUIRED' then raise; end if; end;
  if public.load_survey_editor(sid) is distinct from original then raise exception 'Partial save'; end if;
  saved := public.save_survey_editor(sid,version_ts,'Quiz','',questions,true);
  begin
    perform public.save_survey_editor(sid,(saved->>'updated_at')::timestamptz,'Changed','','[]',false);
    raise exception 'Edited active survey';
  exception when raise_exception then if sqlerrm <> 'SURVEY_READ_ONLY' then raise; end if; end;
  perform public.submit_survey_response(sid,'editor-test',jsonb_build_array(jsonb_build_object('question_id',qid,'choice_id',cid)));
  perform public.close_survey(sid);
  version_ts := (public.load_survey_editor(sid)->>'updated_at')::timestamptz;
  begin
    perform public.save_survey_editor(sid,version_ts,'Changed','','[]',false);
    raise exception 'Modified answered content';
  exception when raise_exception then if sqlerrm <> 'SURVEY_HAS_RESPONSES' then raise; end if; end;
  saved := public.save_survey_editor(sid,version_ts,'Renamed','',null,false);
  if saved->>'status' <> 'closed' or public.load_survey_editor(sid)->'questions' is distinct from questions
    then raise exception 'Metadata-only save changed history'; end if;
  if has_function_privilege('anon','public.save_survey_editor(uuid,timestamptz,text,text,jsonb,boolean)','EXECUTE')
    or has_function_privilege('anon','public.load_survey_editor(uuid)','EXECUTE')
    then raise exception 'Anonymous editor access'; end if;
end $$;
rollback;
select 'PASS — editor checks completed and fixtures rolled back' as result;
