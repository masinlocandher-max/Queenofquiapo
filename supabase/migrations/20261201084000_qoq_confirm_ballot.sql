-- Only lock from the desk after the judge confirms the complete saved scorecard.
-- Verification and the existing irreversible lock share the database transaction.
create function public.qoq_confirm_ballot(p_secret text,p_actor text,p_email text,p_organizer boolean,p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare
  j qoq_private.judges%rowtype;
  submitted jsonb;
begin
  if not public.qoq_media_authorized(p_secret) then raise exception 'Access denied' using errcode='42501'; end if;
  if p_action is distinct from 'judge.lock' then raise exception 'Unknown action' using errcode='22023'; end if;
  if trim(coalesce(p_actor,''))='' or trim(coalesce(p_email,''))='' then raise exception 'Judge sign-in required' using errcode='42501'; end if;
  if jsonb_typeof(p_data->'scores') is distinct from 'array' then raise exception 'Reload your scorecard before locking' using errcode='55000'; end if;
  if jsonb_array_length(p_data->'scores') not between 1 and 4000 then raise exception 'Review the complete scorecard before locking' using errcode='55000'; end if;
  -- Follow the score-save lock order: settings first, then the specific judge.
  perform 1 from qoq_private.settings where singleton for share;
  select * into j from qoq_private.judges
  where email=lower(trim(p_email)) and (actor is null or actor=p_actor) for update;
  if not found then raise exception 'Judge assignment required' using errcode='42501'; end if;
  if exists(select 1 from jsonb_array_elements(p_data->'scores') e
    where jsonb_typeof(e->'score') is distinct from 'number' or e->>'candidateId' is null or e->>'criterionId' is null) then
    raise exception 'Invalid score list' using errcode='22023';
  end if;
  select jsonb_agg(jsonb_build_object('candidateId',r."candidateId",'criterionId',r."criterionId",'score',r.score)
    order by r."candidateId",r."criterionId") into submitted
    from jsonb_to_recordset(p_data->'scores') as r("candidateId" uuid,"criterionId" uuid,score numeric);
  if submitted is distinct from qoq_private.score_list(j.id) then
    raise exception 'The saved scorecard no longer matches this screen. Review your saved scores before locking.' using errcode='55000';
  end if;
  if j.locked_at is not null then return jsonb_build_object('ok',true); end if;
  return public.qoq_operations(p_secret,p_actor,p_email,false,'judge.lock','{}'::jsonb);
end $$;
revoke all on function public.qoq_confirm_ballot(text,text,text,boolean,text,jsonb) from public,anon,authenticated;
grant execute on function public.qoq_confirm_ballot(text,text,text,boolean,text,jsonb) to anon;
