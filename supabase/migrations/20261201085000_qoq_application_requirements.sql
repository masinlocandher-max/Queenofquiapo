-- Add edition-specific screening evidence without touching prior profiles or public endpoints.
-- All these fields live in qoq_private.applications.profile, behind the existing access boundary.
create function qoq_private.screening_requirements_2027() returns trigger
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare
  dob text; birth_day date; screening_day date;
  nationality text;
begin
  if jsonb_typeof(new.profile) is distinct from 'object' then
    raise exception 'Invalid application profile' using errcode='22023';
  end if;
  if new.profile->>'consentVersion' is distinct from 'screening-2027-v2' then
    -- Keep the previous Worker and existing records compatible during a rollback.
    if new.profile ?| array['birthDate','nationality','passportStatus','termsVersion','termsAcceptedAt','ageAtScreening'] then
      raise exception 'Current screening terms required' using errcode='22023';
    end if;
    return new;
  end if;

  if (new.profile - array['legalName','femaleName','email','mobile','locality','heightCm','bustIn','waistIn','hipsIn',
    'talent','experience','motivation','consentVersion','birthDate','nationality','passportStatus']) <> '{}'::jsonb then
    raise exception 'Unsupported screening field' using errcode='22023';
  end if;
  if jsonb_typeof(new.profile->'legalName') is distinct from 'string'
    or length(btrim(new.profile->>'legalName')) not between 1 and 120 then
    raise exception 'Enter your full legal name' using errcode='22023';
  end if;

  dob:=new.profile->>'birthDate';
  if jsonb_typeof(new.profile->'birthDate') is distinct from 'string' or dob !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    raise exception 'Enter a valid date of birth' using errcode='22023';
  end if;
  begin
    birth_day:=make_date(substring(dob,1,4)::integer,substring(dob,6,2)::integer,substring(dob,9,2)::integer);
  exception when datetime_field_overflow then
    raise exception 'Enter a valid date of birth' using errcode='22023';
  end;
  select (e.screening_starts_at at time zone 'Asia/Manila')::date
    into screening_day from qoq_private.editions e where e.id='qoq-2027' and e.is_current;
  if screening_day is null or birth_day < date '1900-01-01' or birth_day > screening_day
    or birth_day > (clock_timestamp() at time zone 'Asia/Manila')::date then
    raise exception 'Enter a valid date of birth' using errcode='22023';
  end if;

  nationality:=new.profile->>'nationality';
  if jsonb_typeof(new.profile->'nationality') is distinct from 'string'
    or length(btrim(nationality)) not between 1 and 100 or nationality ~ '[[:cntrl:]]' then
    raise exception 'Enter your nationality, using 100 characters or fewer' using errcode='22023';
  end if;
  if new.profile ? 'passportStatus' and (jsonb_typeof(new.profile->'passportStatus') is distinct from 'string'
    or new.profile->>'passportStatus' not in ('yes','no')) then
    raise exception 'Choose Yes or No for passport status, or leave it blank' using errcode='22023';
  end if;

  new.profile:=new.profile || jsonb_build_object(
    'nationality',btrim(nationality),'termsVersion','screening-2027-v2','termsAcceptedAt',clock_timestamp()
  );
  return new;
end $$;

revoke all on function qoq_private.screening_requirements_2027() from public,anon,authenticated;
create trigger qoq_screening_requirements_2027 before insert on qoq_private.applications
for each row execute function qoq_private.screening_requirements_2027();

-- The Worker uses this endpoint for current intake. A Worker running ahead of the database migration
-- cannot accept a record without its consent evidence. Prior versions still use the original RPC.
create function public.qoq_intake_2027(p_secret text,p_action text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare result jsonb;
begin
  if not public.qoq_media_authorized(p_secret) then raise exception 'Access denied' using errcode='42501'; end if;
  if p_action='availability' then
    return public.qoq_edition(p_secret,'','',false,'public.applications','{}'::jsonb);
  end if;
  if p_action='status' then
    -- Check the applicant's proof here so no private profile travels on a public status request.
    select jsonb_build_object('reference',a.reference,'submittedAt',a.submitted_at,'status',a.status)
      into result from qoq_private.applications a
      where a.reference=p_data->>'reference' and lower(a.profile->>'email')=p_data->>'email';
    return coalesce(result,'{}'::jsonb);
  end if;
  if p_action='create' then
    if p_data#>>'{profile,consentVersion}' is distinct from 'screening-2027-v2' then
      raise exception 'Current screening terms required' using errcode='22023';
    end if;
    return public.qoq_intake(p_secret,'create',p_data);
  end if;
  raise exception 'Unknown action' using errcode='22023';
end $$;

revoke all on function public.qoq_intake_2027(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.qoq_intake_2027(text,text,jsonb) to anon,service_role;
