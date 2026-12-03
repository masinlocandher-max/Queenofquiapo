// The applicant's own journey after submitting: status lookup, a friendly answer to a changed retry, the application window,
// and withdrawal later with the private key. Real HTTP into the built Worker, real SQL in a disposable database.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash, randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker from '../dist/server/index.js';
import {available, createDb, dropDb, exec, fakeSupabase, secret, intake, rpc, owner, migrationFiles} from './helpers/db.mjs';

const skip = !available() && 'PostgreSQL test server is not available';
const main = 'https://queenofquiapo.com';
const org = 'https://org.queenofquiapo.com';
const judge = 'https://judge.queenofquiapo.com';
const identity = {'oai-authenticated-user-id':owner.id,'oai-authenticated-user-email':owner.email};
const policyVersion = 'screening-2027-v2';
const jpeg = seed => Uint8Array.from([255, 216, 255, 224, ...Array.from({length: 40}, (_, i) => (seed * 31 + i) % 251), 255, 217]);

function platform(t, count) {
  const db = createDb('applicant',{count}), media = new Map(), throttle = new DatabaseSync(':memory:');
  throttle.exec(readFileSync(new URL('../drizzle/0001_throttle.sql', import.meta.url), 'utf8'));
  t.after(() => { dropDb(db); throttle.close(); });
  t.mock.method(globalThis, 'fetch', fakeSupabase(db, media));
  const env = {REVIEWER_EMAIL: 'owner@example.invalid', QOQ_SUPABASE_URL: 'https://synthetic.supabase.co', QOQ_PUBLISHABLE_KEY: 'k', QOQ_SERVER_SECRET: secret, QOQ_RATE_SALT: 'salt',
    DB: {prepare: sql => ({bind: (...a) => ({first: async () => throttle.prepare(sql).get(...a), run: async () => throttle.prepare(sql).run(...a)})})}};
  const send = (path, {method = 'GET', headers = {}, json, body, ip = '198.51.100.20', host = main} = {}) => worker.fetch(new Request(host + path, {method,
    headers: {origin: host, 'cf-connecting-ip': ip, ...(json !== undefined ? {'content-type': 'application/json'} : {}), ...headers}, body: json !== undefined ? JSON.stringify(json) : body}), env);
  const apply = async (fields = {}, headers = {}) => {
    const form = new FormData(), id = fields.submissionId || randomUUID();
    for (const [name, value] of Object.entries({submissionId: id, legalName: 'Juana Dela Cruz', femaleName: 'Reyna Juana', email: 'Juana@Example.invalid', mobile: '', locality: 'Quiapo',
      birthDate:'1998-01-05',nationality:'Filipino',termsVersion:policyVersion,
      heightCm: '170', bustIn: '34', waistIn: '26', hipsIn: '35', consent: 'yes', ...fields})) if (value!==undefined) form.set(name, value);
    form.set('portrait', new Blob([jpeg(fields.seed ?? 1)], {type: 'image/jpeg'}), 'portrait.jpg');
    form.set('swimsuit', new Blob([jpeg(2)], {type: 'image/jpeg'}), 'swimsuit.jpg');
    form.delete('seed');
    const r = await send('/api/applications', {method: 'POST', body: form, headers});
    return {status: r.status, body: await r.json(), id};
  };
  const status = async (reference, email, ip) => { const r = await send('/api/applications/status', {method: 'POST', json: {reference, email}, ip}); return {status: r.status, body: await r.json()}; };
  return {db, send, apply, status, media, env};
}

test('an applicant can check that her application arrived, and learns nothing she should not', {skip}, async t => {
  const {db, apply, status} = platform(t);
  const {body: receipt} = await apply();
  const ok = await status('  ' + receipt.reference.toLowerCase() + '\t', '  JUANA@example.invalid ', '198.51.100.21'); // pasted from a second device
  assert.equal(ok.status, 200);
  assert.deepEqual(Object.keys(ok.body).sort(), ['reference', 'stage', 'submittedAt']);           // nothing else: no name, no photos, no notes
  assert.equal(ok.body.stage, 'received');
  for (const [reference, email] of [[receipt.reference, 'someone@example.invalid'], ['QOQ-0000000000000000', 'juana@example.invalid'],
    [receipt.reference.replace('-', '- '), 'juana@example.invalid'], [receipt.reference.replace('-', '–'), 'juana@example.invalid'],
    ['nonsense', 'juana@example.invalid'], [receipt.reference, '']]) {
    const r = await status(reference, email);
    assert.equal(r.status, 404); assert.equal(r.body.error, 'No application matches that reference number and email address. Check both and try again.');   // one message for every miss
  }
  const stageAfter = async (...moves) => { for (const move of moves) await intake(db, 'setStatus', {reference: receipt.reference, status: move, actor: 'owner@example.invalid'}); return (await status(receipt.reference, 'juana@example.invalid')).body.stage; };
  assert.equal(await stageAfter('under_review'), 'review');
  assert.equal(await stageAfter('correction_requested'), 'correction');
  assert.equal(await stageAfter('under_review', 'qualified'), 'reviewed');                         // decisions are not disclosed here
  assert.equal(await stageAfter('screened', 'approved'), 'reviewed');
  const declined = await apply({email: 'other@example.invalid'});
  for (const move of ['under_review', 'not_selected']) await intake(db, 'setStatus', {reference: declined.body.reference, status: move, actor: 'owner@example.invalid'});
  assert.equal((await status(declined.body.reference, 'other@example.invalid')).body.stage, 'reviewed');   // "not selected" looks the same as "approved"
});

test('status checks are rate limited per address', {skip}, async t => {
  const {status} = platform(t);
  for (let i = 0; i < 60; i++) assert.equal((await status('QOQ-0000000000000000', 'x@example.invalid', '203.0.113.77')).status, 404);
  assert.equal((await status('QOQ-0000000000000000', 'x@example.invalid', '203.0.113.77')).status, 429);
});

test('a retry with changed content after the first attempt arrived shows that receipt, not a dead end', {skip}, async t => {
  const {db, apply} = platform(t);
  const first = await apply();
  const changed = await apply({submissionId: first.id, legalName: 'Juana M. Dela Cruz'});
  assert.equal(changed.status, 409);
  assert.equal(changed.body.alreadyReceived, true); assert.equal(changed.body.reference, first.body.reference);
  assert.match(changed.body.error, /already arrived/);
  assert.equal(exec(db, 'select count(*) from qoq_private.applications'), '1');
  assert.equal(exec(db, "select profile->>'legalName' from qoq_private.applications"), 'Juana Dela Cruz');         // the first version stands
});

test('the application window is visible before anyone fills the form, and enforced on submission', {skip}, async t => {
  const {db, send, apply} = platform(t);
  const read = async () => (await send('/api/competition/public.applications', {method: 'POST', json: {}})).json();
  assert.equal((await read()).open, true);
  await rpc(db, 'qoq_edition', {p_secret: secret, p_actor: owner.id, p_email: owner.email, p_organizer: true, p_action: 'organizer.edition',
    p_data: {applicationsCloseAt: '2026-12-31T23:59:00+08:00', screeningVenue: 'Barangay 306 Hall'}});
  const open = await read();
  assert.equal(open.open, true); assert.equal(new Date(open.closesAt).toISOString(), '2026-12-31T15:59:00.000Z'); assert.equal(open.screeningVenue, 'Barangay 306 Hall');
  const window = await send('/api/applications/availability');
  assert.equal(window.status,200); assert.deepEqual(await window.json(),open);
  exec(db, "update qoq_private.editions set applications_close_at=now()-interval '1 minute'");
  assert.equal((await read()).open, false);
  assert.equal((await (await send('/api/applications/availability')).json()).open,false);
  const late = await apply();
  assert.equal(late.status, 409); assert.match(late.body.error, /not open/);
  for (const field of ['legalName', 'email', 'heightCm']) assert.ok(!JSON.stringify(await read()).includes(field));   // nothing private in the public read
});

test('the private form token recovers an existing receipt without sending applicant data or photos again', {skip}, async t => {
  const {apply, db, send, env, media} = platform(t);
  const first = await apply();
  const recover = (token, headers = {}) => send('/api/applications/receipt', {method:'POST',headers:{'x-application-token':token,...headers}});
  assert.equal((await recover(randomUUID())).status,404);
  assert.equal((await recover(first.id,{origin:'https://different.invalid'})).status,403);
  env.QOQ_INTAKE_PAUSED = 'yes';
  const response = await recover(first.id);
  assert.equal(response.status,200);
  assert.deepEqual(Object.keys(await response.clone().json()).sort(), ['edition','reference','submittedAt']);
  assert.equal((await response.json()).reference,first.body.reference);
  assert.match(response.headers.get('cache-control'),/no-store/);
  assert.equal((await apply({submissionId:first.id},{'oai-authenticated-user-id':'different-session'})).status,200);
  assert.equal((await apply()).status,409);
  assert.equal((await (await send('/api/applications/availability')).json()).open,false);
  assert.equal(exec(db,'select count(*) from qoq_private.applications'),'1');
  assert.equal(media.size,2);
});

test('current intake records only approved fields and typed consent evidence behind organizer access', {skip}, async t => {
  const {apply, db, send, status, media} = platform(t);
  for (const fields of [
    {birthDate:undefined}, {birthDate:'2026-02-29'}, {birthDate:'2026-13-20'}, {birthDate:'1900-02-29'}, {birthDate:'1899-12-31'},
    {birthDate:'2999-01-01'}, {birthDate:'1998-1-04'}, {nationality:'   '}, {nationality:'A'.repeat(101)},
    {passportStatus:'maybe'}, {passportNumber:'not-collected'}, {ageAtScreening:'22'}, {consent:undefined},
    {termsVersion:undefined}, {termsVersion:'screening-v1'}, {termsVersion:'screening-2027-v3'}
  ]) assert.equal((await apply(fields)).status,422,JSON.stringify(fields));
  assert.equal(media.size,0);
  assert.equal(exec(db,'select count(*) from qoq_private.applications'),'0');

  const accepted = await apply({birthDate:'1998-01-04', nationality:'  Filipino  ', passportStatus:'no'});
  assert.equal(accepted.status,201);
  assert.deepEqual(Object.keys(accepted.body).sort(),['edition','reference','submittedAt']);
  const path='/api/reviewer/applications/'+accepted.body.reference;
  assert.equal((await send(path,{headers:identity})).status,404);
  assert.equal((await send(path,{host:judge,headers:identity})).status,404);
  assert.equal((await send(path,{host:org})).status,401);
  const record = await (await send(path,{host:org,headers:identity})).json();
  assert.equal(record.application.birthDate,'1998-01-04');
  assert.equal(record.application.nationality,'Filipino');
  assert.equal(record.application.passportStatus,'no');
  assert.equal(record.application.ageAtScreening,29);
  assert.equal(record.application.termsVersion,policyVersion);
  assert.ok(Number.isFinite(Date.parse(record.application.termsAcceptedAt)));
  assert.match(exec(db,"select profile->>'termsVersion' from qoq_private.applications"), /^screening-2027-v2$/);

  const optional=await apply({passportStatus:''});
  const {application}=await (await send('/api/reviewer/applications/'+optional.body.reference,{host:org,headers:identity})).json();
  assert.equal(application.ageAtScreening,28);
  assert.ok(!Object.hasOwn(application,'passportStatus'));
  assert.deepEqual(Object.keys((await status(accepted.body.reference,'juana@example.invalid')).body).sort(),['reference','stage','submittedAt']);
  const lookup = await rpc(db,'qoq_intake_2027',{p_secret:secret,p_action:'status',p_data:{reference:accepted.body.reference,email:'juana@example.invalid'}});
  assert.deepEqual(Object.keys(lookup).sort(),['reference','status','submittedAt']);
  const csv=await (await send('/api/reviewer/export.csv',{host:org,headers:identity})).text();
  for (const value of ['1998-01-04','Filipino','passportStatus','termsVersion','Date of birth']) assert.ok(!csv.includes(value));
});

test('the v2 RPC requires valid evidence while preexisting applications and rollback intake stay compatible', {skip}, async t => {
  const {apply, db, send} = platform(t);
  const id=randomUUID();
  const hash=value=>createHash('sha256').update(value).digest('hex');
  const profile={legalName:'Prior Name',femaleName:'Prior Stage',email:'prior@example.invalid',locality:'Quiapo',
    heightCm:170,bustIn:34,waistIn:26,hipsIn:35,consentVersion:'screening-v1'};
  const prior={reference:'QOQ-0123456789ABCDEF',requestKey:hash(id),fingerprint:hash('prior'),storageKey:randomUUID(),
    profile,portraitType:'image/jpeg',swimsuitType:'image/jpeg'};
  const versioned = (data,key=secret)=>rpc(db,'qoq_intake_2027',{p_secret:key,p_action:'create',p_data:data});
  assert.equal((await versioned(prior)).error.code,'22023');
  for (const inputs of [{birthDate:'2026-02-29'},{nationality:2},{passportStatus:null},{termsAcceptedAt:'1998-01-01'}, {legalName:null}]) {
    const invalid={...prior,profile:{...profile,consentVersion:policyVersion,birthDate:'1998-01-05',nationality:'Filipino',...inputs}};
    assert.equal((await versioned(invalid)).error.code,'22023');
  }
  assert.equal((await versioned(prior,'invalid')).error.code,'42501');
  assert.equal((await intake(db,'create',prior)).reference,prior.reference);
  const retry=await apply({submissionId:id,termsVersion:undefined,birthDate:undefined,nationality:undefined});
  assert.equal(retry.status,200);
  assert.equal(retry.body.reference,prior.reference);
  const {application}=await (await send('/api/reviewer/applications/'+prior.reference,{host:org,headers:identity})).json();
  for (const field of ['birthDate','nationality','passportStatus','ageAtScreening','termsVersion','termsAcceptedAt']) assert.ok(!Object.hasOwn(application,field));
});

test('a Worker deployed before the DB migration cannot offer or save current intake', {skip}, async t => {
  const count = migrationFiles().findIndex(file=>file.endsWith('_qoq_application_requirements.sql'));
  assert.ok(count>0);
  const {apply, db, send, media}=platform(t,count);
  assert.equal((await send('/api/applications/availability')).status,503);
  assert.equal((await apply()).status,503);
  assert.equal(exec(db,'select count(*) from qoq_private.applications'),'0');
  assert.equal(media.size,0);
});

test('withdrawal works later, from any device, with the private key and only with it', {skip}, async t => {
  const {db, send, apply, status} = platform(t);
  const {body: receipt, id: key} = await apply();
  const withdraw = token => send('/api/applications/' + receipt.reference, {method: 'DELETE', headers: {'x-application-token': token}});
  assert.equal((await withdraw(randomUUID())).status, 404);
  assert.equal((await status(receipt.reference, 'juana@example.invalid')).status, 200);
  assert.equal((await withdraw(key)).status, 200);
  assert.equal(exec(db, 'select count(*) from qoq_private.applications'), '0');
  assert.equal((await status(receipt.reference, 'juana@example.invalid')).status, 404);
  assert.match(exec(db, "select actor||' '||action from qoq_private.audit where action='application.removed'"), /^applicant application\.removed$/);
});
