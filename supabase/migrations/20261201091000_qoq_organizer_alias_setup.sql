-- One-time setup from the original organizer desk. No existing access is changed.
create function public.qoq_add_organizer_password(
  p_secret text, p_actor text, p_owner_email text, p_alias_email text, p_password_hash text
) returns jsonb
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare
  owner_email text:=lower(trim(coalesce(p_owner_email,'')));
  alias_email text:=lower(trim(coalesce(p_alias_email,'')));
begin
  if not public.qoq_media_authorized(p_secret) then raise exception 'Access denied' using errcode='42501'; end if;
  -- The Worker checks the legacy owner and configured alias. The database checks the record shape.
  if nullif(trim(p_actor),'') is null or owner_email='' or alias_email='' or owner_email=alias_email then
    raise exception 'Organizer access required' using errcode='42501';
  end if;
  insert into qoq_private.credentials(email,role,secret_hash)
    values(alias_email,'organizer',p_password_hash)
    on conflict (email,role) do nothing;
  if not found then return jsonb_build_object('created',false); end if;
  perform qoq_private.log(p_actor,'access.organizerAliasCreated',null,jsonb_build_object('email',alias_email));
  return jsonb_build_object('created',true);
exception when check_violation or not_null_violation then
  raise exception 'The event account password could not be saved' using errcode='22023';
end $$;
revoke all on function public.qoq_add_organizer_password(text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.qoq_add_organizer_password(text,text,text,text,text) to anon;

-- The desk can show setup status without retrieving a password hash.
create function public.qoq_has_organizer_password(p_secret text, p_email text) returns jsonb
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
begin
  if not public.qoq_media_authorized(p_secret) then raise exception 'Access denied' using errcode='42501'; end if;
  return jsonb_build_object('passwordSet',exists(
    select 1 from qoq_private.credentials where email=lower(trim(p_email)) and role='organizer'
  ));
end $$;
revoke all on function public.qoq_has_organizer_password(text,text) from public,anon,authenticated;
grant execute on function public.qoq_has_organizer_password(text,text) to anon;
