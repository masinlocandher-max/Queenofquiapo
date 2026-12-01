-- Queue notice events in the same database transaction as intake and the actual screening decision.
-- Only the live private application holds the address. Do not backfill or queue mail to withdrawn applicants.
create table qoq_private.application_email_outbox (
  id uuid primary key default gen_random_uuid(),
  application_id bigint not null references qoq_private.applications(id) on delete cascade,
  kind text not null check (kind in ('receipt','screening_passed')),
  state text not null default 'queued' check (state in ('queued','sent','failed','cancelled','suppressed')),
  created_at timestamptz not null default clock_timestamp(),
  available_at timestamptz not null default clock_timestamp(),
  attempts integer not null default 0 check (attempts between 0 and 8),
  first_attempt_at timestamptz,
  lease_id uuid,
  lease_expires_at timestamptz,
  provider_id text check (provider_id is null or provider_id ~ '^[A-Za-z0-9_.:-]{1,200}$'),
  settled_at timestamptz,
  unique(application_id,kind),
  check ((lease_id is null)=(lease_expires_at is null)),
  check (state='queued' or lease_id is null)
);
create index qoq_application_email_due on qoq_private.application_email_outbox(available_at,created_at,id)
  where state='queued';
alter table qoq_private.application_email_outbox enable row level security;
revoke all on qoq_private.application_email_outbox from public,anon,authenticated;

-- Three distinct public receipts per normalized address per day. Keep no second copy of the
-- address, and preserve the small rolling cap if an applicant withdraws the original record.
create table qoq_private.application_receipt_quota (
  event_id uuid primary key,
  recipient_key bytea not null check (octet_length(recipient_key)=32),
  attempted_at timestamptz not null
);
create index qoq_application_receipt_quota_lookup on qoq_private.application_receipt_quota(recipient_key,attempted_at desc);
create index qoq_application_receipt_quota_expiry on qoq_private.application_receipt_quota(attempted_at);
alter table qoq_private.application_receipt_quota enable row level security;
revoke all on qoq_private.application_receipt_quota from public,anon,authenticated;

create function qoq_private.enqueue_application_email() returns trigger
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
begin
  if tg_op='INSERT' then
    if new.status<>'withdrawn' then
      insert into qoq_private.application_email_outbox(application_id,kind)
      values (new.id,'receipt') on conflict(application_id,kind) do nothing;
    end if;
    return null;
  end if;

  if new.status='withdrawn' then
    update qoq_private.application_email_outbox
      set state='cancelled',lease_id=null,lease_expires_at=null,settled_at=clock_timestamp()
      where application_id=new.id and state='queued';
  elsif new.status<>'approved' then
    update qoq_private.application_email_outbox
      set state='cancelled',lease_id=null,lease_expires_at=null,settled_at=clock_timestamp()
      where application_id=new.id and kind='screening_passed' and state='queued';
  elsif old.status='screened' then
    insert into qoq_private.application_email_outbox(application_id,kind)
    values (new.id,'screening_passed') on conflict(application_id,kind) do nothing;
  end if;
  return null;
end $$;
revoke all on function qoq_private.enqueue_application_email() from public,anon,authenticated;
create trigger qoq_enqueue_application_receipt after insert on qoq_private.applications
for each row execute function qoq_private.enqueue_application_email();
create trigger qoq_enqueue_application_screening after update of status on qoq_private.applications
for each row when (old.status is distinct from new.status) execute function qoq_private.enqueue_application_email();

create function public.qoq_application_email(p_secret text,p_action text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare
  at_time timestamptz:=clock_timestamp();
  reference_filter text;
  kind_filter text;
  outbox_id uuid;
  lease uuid;
  outcome text;
  provider_id_value text;
  job record;
  result jsonb;
  attempts_left boolean;
  retry_at timestamptz;
  changed integer;
  recipient_digest bytea;
begin
  if not public.qoq_media_authorized(p_secret) then raise exception 'Access denied' using errcode='42501'; end if;
  if jsonb_typeof(p_data) is distinct from 'object' or pg_column_size(p_data)>2048 then
    raise exception 'Invalid email request' using errcode='22023';
  end if;

  if p_action in ('claim','summary') then
    reference_filter:=p_data->>'reference';
    kind_filter:=p_data->>'kind';
    if (p_data ? 'reference' and (jsonb_typeof(p_data->'reference') is distinct from 'string' or reference_filter !~ '^QOQ-[A-F0-9]{16}$'))
       or (p_data ? 'kind' and (jsonb_typeof(p_data->'kind') is distinct from 'string' or kind_filter not in ('receipt','screening_passed')))
       or (p_action='summary' and reference_filter is null) then
      raise exception 'Invalid email request' using errcode='22023';
    end if;
  end if;

  if p_action='summary' then
    select coalesce(jsonb_object_agg(o.kind,o.state),'{}'::jsonb)
      into result from qoq_private.application_email_outbox o
      join qoq_private.applications a on a.id=o.application_id where a.reference=reference_filter;
    return result;
  end if;

  if p_action='claim' then
    -- Bound scan/cleanup even if a disabled mail worker accumulated a stale queue.
    delete from qoq_private.application_receipt_quota where event_id in (
      select event_id from qoq_private.application_receipt_quota
        where attempted_at<=at_time-interval '24 hours' order by attempted_at limit 64 for update skip locked
    );
    for scan in 1..8 loop
      select o.id,o.attempts,o.created_at,o.first_attempt_at,o.kind,a.reference,a.status,
          lower(btrim(a.profile->>'email')) as recipient
        into job from qoq_private.application_email_outbox o
        join qoq_private.applications a on a.id=o.application_id
        where o.state='queued' and o.available_at<=at_time and (o.lease_expires_at is null or o.lease_expires_at<=at_time)
          and (reference_filter is null or a.reference=reference_filter)
          and (kind_filter is null or o.kind=kind_filter)
        order by o.available_at,o.created_at,o.id limit 1 for update of o skip locked;
      if not found then return '{}'::jsonb; end if;

      if job.status='withdrawn' or (job.kind='screening_passed' and job.status<>'approved') then
        update qoq_private.application_email_outbox
          set state='cancelled',lease_id=null,lease_expires_at=null,settled_at=at_time where id=job.id;
        continue;
      end if;
      if job.attempts>=8 or job.created_at<=at_time-interval '23 hours'
        or (job.first_attempt_at is not null and job.first_attempt_at<=at_time-interval '23 hours')
        or job.recipient is null or length(job.recipient)>254 or job.recipient !~ '^[^[:space:][:cntrl:]@]+@[^[:space:][:cntrl:]@]+\.[^[:space:][:cntrl:]@]+$' then
        update qoq_private.application_email_outbox
          set state='failed',lease_id=null,lease_expires_at=null,settled_at=at_time where id=job.id;
        continue;
      end if;

      if job.kind='receipt' and job.first_attempt_at is null then
        recipient_digest:=sha256(convert_to('qoq-receipt-quota-v1:'||p_secret||':'||job.recipient,'utf8'));
        -- Never wait holding an outbox row: another drain may have a separate same-recipient job.
        -- Briefly defer this one and continue to other due jobs if the quota is being updated.
        if not pg_try_advisory_xact_lock(hashtextextended(encode(recipient_digest,'hex'),0)) then
          update qoq_private.application_email_outbox set available_at=at_time+interval '1 second' where id=job.id;
          continue;
        end if;
        if (select count(*) from qoq_private.application_receipt_quota
              where recipient_key=recipient_digest and attempted_at>at_time-interval '24 hours')>=3 then
          update qoq_private.application_email_outbox set state='suppressed',settled_at=at_time where id=job.id;
          continue;
        end if;
        insert into qoq_private.application_receipt_quota(event_id,recipient_key,attempted_at)
          values(job.id,recipient_digest,at_time);
      end if;

      lease:=gen_random_uuid();
      update qoq_private.application_email_outbox
        set attempts=attempts+1,first_attempt_at=coalesce(first_attempt_at,at_time),
          lease_id=lease,lease_expires_at=at_time+interval '60 seconds' where id=job.id;
      return jsonb_build_object('id',job.id,'lease',lease,'kind',job.kind,'reference',job.reference,'email',job.recipient);
    end loop;
    return '{}'::jsonb;
  end if;

  if p_action='settle' then
    if jsonb_typeof(p_data->'id') is distinct from 'string' or jsonb_typeof(p_data->'lease') is distinct from 'string'
       or jsonb_typeof(p_data->'outcome') is distinct from 'string' then
      raise exception 'Invalid email settlement' using errcode='22023';
    end if;
    begin
      outbox_id:=(p_data->>'id')::uuid; lease:=(p_data->>'lease')::uuid;
    exception when invalid_text_representation then
      raise exception 'Invalid email settlement' using errcode='22023';
    end;
    outcome:=p_data->>'outcome';
    provider_id_value:=p_data->>'providerId';
    if outcome not in ('sent','retry','failed') or (provider_id_value is not null
      and (outcome<>'sent' or jsonb_typeof(p_data->'providerId') is distinct from 'string' or provider_id_value !~ '^[A-Za-z0-9_.:-]{1,200}$')) then
      raise exception 'Invalid email settlement' using errcode='22023';
    end if;

    select o.id,o.attempts,o.created_at,o.first_attempt_at into job
      from qoq_private.application_email_outbox o
      where o.id=outbox_id and o.state='queued' and o.lease_id=lease and o.lease_expires_at>at_time for update;
    if not found then return '{}'::jsonb; end if;

    if outcome='retry' then
      retry_at:=at_time+make_interval(secs=>least(3600,(60*(1<<least(job.attempts-1,6)))::integer));
      attempts_left:=job.attempts<8 and retry_at<job.created_at+interval '23 hours'
        and retry_at<job.first_attempt_at+interval '23 hours';
      if attempts_left then
        update qoq_private.application_email_outbox
          set available_at=retry_at,lease_id=null,lease_expires_at=null where id=job.id;
        return jsonb_build_object('ok',true);
      end if;
      outcome:='failed';
    end if;

    update qoq_private.application_email_outbox
      set state=outcome,provider_id=case when outcome='sent' then provider_id_value else null end,
        lease_id=null,lease_expires_at=null,settled_at=at_time where id=job.id;
    get diagnostics changed=row_count;
    return case when changed=1 then jsonb_build_object('ok',true) else '{}'::jsonb end;
  end if;

  raise exception 'Unknown email action' using errcode='22023';
end $$;
revoke all on function public.qoq_application_email(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.qoq_application_email(text,text,jsonb) to anon,service_role;
