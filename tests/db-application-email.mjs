// Real PostgreSQL integration tests for the applicant email outbox. No provider or production is contacted.
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {available,createDb,dropDb,exec,intake,migrate,migrationFiles,ok,owner,rpc,secret} from './helpers/db.mjs';

const skip=!available() && 'PostgreSQL test server is not available';
const queue=(db,action,data={},key=secret)=>rpc(db,'qoq_application_email',{p_secret:key,p_action:action,p_data:data});
const table='qoq_private.application_email_outbox';
const quota='qoq_private.application_receipt_quota';
const input=(overrides={})=>({
  reference:'QOQ-'+randomBytes(8).toString('hex').toUpperCase(),requestKey:randomBytes(32).toString('hex'),
  fingerprint:randomBytes(32).toString('hex'),storageKey:randomUUID(),
  profile:{legalName:'Legal Name',femaleName:'Pageant Name',email:'Applicant@example.invalid',locality:'Quiapo',
    heightCm:170,bustIn:34,waistIn:26,hipsIn:35,consentVersion:'screening-v1'},
  portraitType:'image/jpeg',swimsuitType:'image/jpeg',...overrides
});
const add=async (db,data=input())=>{assert.equal(ok(await intake(db,'create',data)).reference,data.reference);return data;};
const move=async (db,reference,...statuses)=>{
  for (const status of statuses) assert.equal(ok(await intake(db,'setStatus',{reference,status,actor:owner.email})).status,status);
};
const state=(db,reference)=>queue(db,'summary',{reference});
const claim=(db,reference,kind)=>queue(db,'claim',{...(reference && {reference}),...(kind && {kind})});
const settle=(db,job,outcome,providerId)=>queue(db,'settle',{id:job.id,lease:job.lease,outcome,...(providerId && {providerId})});
const database=(t,options)=>{
  const db=createDb('appmail',options);t.after(()=>dropDb(db));return db;
};

test('migration is non-backfilling; only new intake and actual approval queue emails', {skip}, async t=>{
  const migrations=migrationFiles(), next=migrations.findIndex(name=>name.endsWith('_qoq_application_email_outbox.sql'));
  assert.ok(next>0);
  const db=database(t,{count:next});
  const prior=await add(db);
  await move(db,prior.reference,'under_review','qualified','screened','approved');
  migrate(db,migrations.slice(next));
  assert.deepEqual(await state(db,prior.reference),{});
  assert.equal(exec(db,"select has_table_privilege('anon','"+table+"','SELECT')"),'f');
  assert.equal(exec(db,"select has_table_privilege('anon','"+quota+"','SELECT')"),'f');
  assert.equal(exec(db,"select has_function_privilege('authenticated','public.qoq_application_email(text,text,jsonb)','EXECUTE')"),'f');
  assert.equal((await queue(db,'claim',{},'bad-secret')).error.code,'42501');
  assert.equal((await queue(db,'summary',{reference:prior.reference},'bad-secret')).error.code,'42501');
  assert.equal((await queue(db,'summary',{reference:'not-a-reference'})).error.code,'22023');
  assert.deepEqual(await state(db,'QOQ-0123456789ABCDEF'),{});

  const current=await add(db), sameKey=input({requestKey:current.requestKey});
  assert.deepEqual(await intake(db,'create',sameKey),{});
  assert.deepEqual(await state(db,current.reference),{receipt:'queued'});
  await move(db,current.reference,'under_review','qualified');
  assert.deepEqual(await state(db,current.reference),{receipt:'queued'});
  await move(db,current.reference,'screened');
  assert.deepEqual(await state(db,current.reference),{receipt:'queued'});
  await move(db,current.reference,'approved');
  assert.deepEqual(await state(db,current.reference),{receipt:'queued',screening_passed:'queued'});
  assert.equal(exec(db,'select count(*) from '+table),'2');
});

test('exclusive leases expose only the minimal delivery data and reject stale settlement', {skip}, async t=>{
  const db=database(t);
  const {reference}=await add(db);
  const contenders=await Promise.all(Array.from({length:6},()=>claim(db,reference,'receipt')));
  const jobs=contenders.filter(x=>x.id);
  assert.equal(jobs.length,1);
  const first=jobs[0];
  assert.deepEqual(Object.keys(first).sort(),['email','id','kind','lease','reference']);
  assert.equal(first.email,'applicant@example.invalid');
  assert.equal(first.reference,reference);
  assert.deepEqual(await state(db,reference),{receipt:'queued'});
  assert.deepEqual(await settle(db,{...first,lease:randomUUID()},'sent','mail-unauthorized'),{});
  exec(db,"update "+table+" set lease_expires_at=clock_timestamp()-interval '1 second'");
  assert.deepEqual(await settle(db,first,'sent','mail-expired'),{});
  const recovered=await claim(db); // global drain returns the same durable message with a new lease.
  assert.equal(recovered.id,first.id);
  assert.notEqual(recovered.lease,first.lease);
  assert.deepEqual(await settle(db,recovered,'sent','mail-provider-accepted'),{ok:true});
  assert.deepEqual(await state(db,reference),{receipt:'sent'});
  assert.deepEqual(await settle(db,recovered,'sent','mail-provider-accepted'),{});
  assert.deepEqual(await claim(db),{});
});

test('retry backoff, attempt bounds and stale notices never extend transport idempotency', {skip}, async t=>{
  const db=database(t);
  const {reference}=await add(db);
  const makeDue=()=>exec(db,"update "+table+" set available_at=clock_timestamp()-interval '1 second'");
  const first=await claim(db,reference);
  assert.deepEqual(await settle(db,first,'retry'),{ok:true});
  assert.deepEqual(await claim(db),{});
  assert.equal(exec(db,"select available_at > clock_timestamp()+interval '45 seconds' from "+table),'t');
  for (let attempt=2;attempt<=8;attempt++){
    makeDue();
    const job=await claim(db,reference);
    assert.equal(job.id,first.id);
    assert.deepEqual(await settle(db,job,'retry'),{ok:true});
  }
  assert.deepEqual(await state(db,reference),{receipt:'failed'});
  const late=await add(db);
  exec(db,"update "+table+" set created_at=clock_timestamp()-interval '24 hours' where state='queued'");
  assert.deepEqual(await claim(db,late.reference),{});
  assert.deepEqual(await state(db,late.reference),{receipt:'failed'});
});

test('withdrawal and deletion cancel or erase unsent notices, including claimed work', {skip}, async t=>{
  const db=database(t);
  const app=await add(db);
  await move(db,app.reference,'under_review','qualified','screened','approved');
  const assigned=await claim(db,app.reference,'screening_passed');
  assert.ok(assigned.lease);
  await move(db,app.reference,'withdrawn');
  assert.deepEqual(await claim(db,app.reference),{});
  assert.deepEqual(await settle(db,assigned,'sent','already-cancelled'),{});
  assert.deepEqual(await state(db,app.reference),{receipt:'cancelled',screening_passed:'cancelled'});
  assert.deepEqual(await intake(db,'remove',{reference:app.reference,storageKey:app.storageKey,actor:'applicant'}),{ok:true});
  assert.deepEqual(await state(db,app.reference),{});
  assert.equal(exec(db,'select count(*) from '+table),'0');
});

test('receipt abuse cap is serialized, rolling, private and independent of approval mail', {skip}, async t=>{
  const db=database(t);
  const apps=[];
  for (let i=0;i<6;i++) apps.push(await add(db));
  const firstWave=await Promise.all(apps.map(app=>claim(db,app.reference,'receipt')));
  const sent=firstWave.filter(job=>job.id);
  assert.ok(sent.length>=1&&sent.length<=3);
  assert.equal(exec(db,'select count(*) from '+quota),String(sent.length));
  assert.equal(exec(db,'select count(distinct recipient_key) from '+quota),'1');
  for (const job of sent) assert.deepEqual(await settle(db,job,'sent','mail-ok'),{ok:true});
  // Retry the short lock contention deferrals and finish examining all due jobs.
  exec(db,"update "+table+" set available_at=clock_timestamp()-interval '1 second' where state='queued' and lease_id is null");
  for (let i=0;i<6;i++) {
    const job=await claim(db,undefined,'receipt');
    if (!job.id) break;
    sent.push(job);
    assert.deepEqual(await settle(db,job,'sent','mail-ok'),{ok:true});
  }
  assert.equal(sent.length,3);
  const summaries=await Promise.all(apps.map(app=>state(db,app.reference)));
  assert.equal(summaries.filter(o=>o.receipt==='suppressed').length,3);
  assert.equal(exec(db,'select count(*) from '+quota),'3');

  const deleted=apps.find(app=>app.reference===sent[0].reference);
  await intake(db,'remove',{reference:deleted.reference,storageKey:deleted.storageKey,actor:'applicant'});
  const next=await add(db);
  assert.deepEqual(await claim(db,next.reference,'receipt'),{});
  assert.deepEqual(await state(db,next.reference),{receipt:'suppressed'});
  await move(db,next.reference,'under_review','qualified','screened','approved');
  const passed=await claim(db,next.reference,'screening_passed');
  assert.equal(passed.kind,'screening_passed');
  assert.equal(exec(db,'select count(*) from '+quota),'3');

  exec(db,"update "+quota+" set attempted_at=clock_timestamp()-interval '25 hours'");
  const afterWindow=await add(db);
  assert.equal((await claim(db,afterWindow.reference,'receipt')).kind,'receipt');
  assert.equal(exec(db,'select count(*) from '+quota),'1');
});
