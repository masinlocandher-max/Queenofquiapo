-- Rotate the credential generation on every reset/reissue and enforce it atomically at sign-in.
-- Existing staff cookies require one fresh sign-in after deploying this migration with the Worker.
alter table qoq_private.credentials add column generation uuid not null default gen_random_uuid();
delete from qoq_private.credentials c where role='judge' and not exists(
  select 1 from qoq_private.judges j where j.email=c.email
);

create function qoq_private.rotate_staff_generation() returns trigger
language plpgsql set search_path=pg_catalog,pg_temp as $$
begin
  new.generation:=gen_random_uuid();
  return new;
end $$;
create trigger qoq_staff_generation before update of secret_hash on qoq_private.credentials
for each row execute function qoq_private.rotate_staff_generation();

create function qoq_private.remove_old_judge_code() returns trigger
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
begin
  if tg_op='DELETE' then
    delete from qoq_private.credentials where role='judge' and email=old.email;
  elsif old.email is distinct from new.email then
    delete from qoq_private.credentials where role='judge' and email=old.email;
  end if;
  return null;
end $$;
create trigger qoq_old_judge_code after delete or update of email on qoq_private.judges
for each row execute function qoq_private.remove_old_judge_code();

create table qoq_private.revoked_staff_sessions (
  session_id uuid primary key,
  expires_at timestamptz not null
);
create index qoq_revoked_staff_expiry on qoq_private.revoked_staff_sessions(expires_at);
alter table qoq_private.revoked_staff_sessions enable row level security;
revoke all on qoq_private.revoked_staff_sessions from public,anon,authenticated;

-- Keep original role management private. The wrapper binds credential verification and rotation.
alter function public.qoq_access(text,text,text,boolean,text,jsonb) set schema qoq_private;
alter function qoq_private.qoq_access(text,text,text,boolean,text,jsonb) rename to qoq_access_legacy;
revoke all on function qoq_private.qoq_access_legacy(text,text,text,boolean,text,jsonb) from public,anon,authenticated;

create function public.qoq_access(p_secret text,p_actor text,p_email text,p_organizer boolean,p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare
  c qoq_private.credentials%rowtype;
  mail text:=lower(trim(coalesce(p_data->>'email','')));
  kind text:=p_data->>'role';
  gen uuid;
  sid uuid;
  expires timestamptz;
begin
  if not public.qoq_media_authorized(p_secret) then raise exception 'Access denied' using errcode='42501'; end if;
  if jsonb_typeof(p_data) is distinct from 'object' or pg_column_size(p_data)>4000 then raise exception 'Invalid request data' using errcode='22023'; end if;
  gen:=(p_data->>'generation')::uuid;
  sid:=(p_data->>'sessionId')::uuid;
  case p_action
  when 'credential' then
    if kind not in ('organizer','judge') then raise exception 'Invalid role' using errcode='22023'; end if;
    if kind='judge' and not exists(select 1 from qoq_private.judges where email=mail) then return '{}'; end if;
    select * into c from qoq_private.credentials where email=mail and role=kind;
    if not found then return '{}'; end if;
    return jsonb_build_object('hash',c.secret_hash,'generation',c.generation,'locked',coalesce(c.locked_until>clock_timestamp(),false));
  when 'attempt' then
    -- Stop a verification of the old hash from minting a session for the replacement hash.
    select * into c from qoq_private.credentials where email=mail and role=kind and generation=gen for update;
    if not found or (kind='judge' and not exists(select 1 from qoq_private.judges where email=mail)) then return '{}'; end if;
    if c.locked_until>clock_timestamp() then return jsonb_build_object('locked',true); end if;
    if (p_data->>'ok')::boolean then
      update qoq_private.credentials set failed=0,locked_until=null,last_login_at=clock_timestamp() where email=mail and role=kind;
      perform qoq_private.log(kind||':'||mail,'access.signin',null,jsonb_build_object('role',kind));
      return jsonb_build_object('generation',c.generation);
    end if;
    if c.failed+1>=10 then
      update qoq_private.credentials set failed=0,locked_until=clock_timestamp()+interval '15 minutes' where email=mail and role=kind;
      perform qoq_private.log(kind||':'||mail,'access.locked',null,jsonb_build_object('role',kind));
      return jsonb_build_object('locked',true);
    end if;
    update qoq_private.credentials set failed=failed+1 where email=mail and role=kind;
    return jsonb_build_object('locked',false);
  when 'verify' then
    return jsonb_build_object('valid',sid is not null and exists(
      select 1 from qoq_private.credentials cr where cr.email=mail and cr.role=kind and cr.generation=gen
      and (kind<>'judge' or exists(select 1 from qoq_private.judges where email=mail))
      and not exists(select 1 from qoq_private.revoked_staff_sessions r where r.session_id=sid)
    ));
  when 'logout' then
    expires:=to_timestamp((p_data->>'expires')::double precision);
    if sid is not null and expires between clock_timestamp() and clock_timestamp()+interval '17 hours' then
      insert into qoq_private.revoked_staff_sessions(session_id,expires_at) values(sid,expires) on conflict do nothing;
    end if;
    delete from qoq_private.revoked_staff_sessions where expires_at<clock_timestamp();
    return jsonb_build_object('ok',true);
  when 'organizer.setPassword' then
    if p_organizer is not true or trim(coalesce(p_actor,''))='' or trim(coalesce(p_email,''))='' then raise exception 'Organizer access required' using errcode='42501'; end if;
    mail:=lower(trim(p_email));
    perform pg_advisory_xact_lock(hashtextextended('qoq-organizer-password:'||mail,0));
    select * into c from qoq_private.credentials where email=mail and role='organizer' for update;
    if found and c.generation is distinct from gen then raise exception 'The password changed. Sign in again.' using errcode='55000'; end if;
    if not found then
      insert into qoq_private.credentials(email,role,secret_hash) values(mail,'organizer',p_data->>'hash')
      on conflict do nothing returning * into c;
      if not found then raise exception 'The password changed. Sign in again.' using errcode='55000'; end if;
    else
      update qoq_private.credentials set secret_hash=p_data->>'hash',version=version+1,failed=0,locked_until=null,updated_at=clock_timestamp()
      where email=mail and role='organizer' returning * into c;
    end if;
    perform qoq_private.log(p_actor,p_action,null,null);
    return jsonb_build_object('generation',c.generation);
  when 'organizer.setJudgeCode', 'organizer.revokeJudgeCode' then
    if p_organizer is not true or trim(coalesce(p_actor,''))='' or trim(coalesce(p_email,''))='' then raise exception 'Organizer access required' using errcode='42501'; end if;
    perform 1 from qoq_private.judges where id=(p_data->>'judgeId')::uuid for update;
    if not found then raise exception 'Unknown judge' using errcode='22023'; end if;
  else null;
  end case;
  if p_action not in ('organizer.accessStatus','organizer.setJudgeCode','organizer.revokeJudgeCode') then raise exception 'Unknown action' using errcode='22023'; end if;
  return qoq_private.qoq_access_legacy(p_secret,p_actor,p_email,p_organizer,p_action,p_data);
exception when check_violation then raise exception 'The credential could not be stored' using errcode='22023';
end $$;

revoke all on function qoq_private.rotate_staff_generation() from public,anon,authenticated;
revoke all on function qoq_private.remove_old_judge_code() from public,anon,authenticated;
revoke all on function public.qoq_access(text,text,text,boolean,text,jsonb) from public,anon,authenticated;
grant execute on function public.qoq_access(text,text,text,boolean,text,jsonb) to anon;
