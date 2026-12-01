import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import worker from '../dist/server/index.js';
import {available,createDb,dropDb,exec,points,ok,migrate,migrationFiles,fakeSupabase,secret} from './helpers/db.mjs';

test('the public layout and route gates survive the feature merge', async () => {
  const main='https://queenofquiapo.com', org='https://org.queenofquiapo.com', judge='https://judge.queenofquiapo.com';
  const read=(host,p='/')=>worker.fetch(new Request(host+p),{});
  const home=await read(main); assert.equal(home.status,200); assert.equal(home.headers.get('strict-transport-security'),'max-age=31536000');
  const homeMarkup=await home.text();
  assert.match(homeMarkup, /quiapo-church\.webp[\s\S]+How voting works[\s\S]+Find your candidate[\s\S]+Tap Vote/);
  assert.doesNotMatch(homeMarkup, /id="store-packages"/);
  assert.equal((await read(main,'/assets/voting-gems.webp')).status,404);
  const rules=await (await read(main,'/voting-rules/')).text();
  assert.doesNotMatch(rules,/\b(?:quartz|amethyst|sapphire|emerald|ruby|diamond|gemstone)\b/i);
  const vote=await (await read(main,'/vote/')).text();
  assert.match(vote,/package-store\.js/); assert.match(vote,/Payment coming soon/); assert.match(vote,/id="checkout" hidden/);
  assert.match(await (await read(main,'/apply/')).text(), /id="candidate-form"[\s\S]+application-review/);
  assert.equal((await read(main,'/apply/status/')).status,200);
  assert.equal((await read(main,'/organizer/')).status,404);
  for(const h of [org,judge]){
    const gate=await read(h); assert.equal(gate.status,401); assert.match(await gate.text(),/Sign in/);
    assert.equal((await read(h,'/access/')).status,200);
  }
});
test('three remaining migrations preserve existing gemstone prices and IDs and leave payments off on the v21 schema', {skip: !available()}, async t => {
  const files=migrationFiles(), i=files.findIndex(f=>f.includes('qoq_review_hardening'));
  assert.equal(i,7);
  const db=createDb('upgrade_v21',{count:i}); t.after(()=>dropDb(db));
  const catalog=async()=>ok(await points(db,null,'public.catalog'));
  const before=await catalog();
  assert.deepEqual(before.packages.map(p=>p.name),['Quartz','Amethyst','Sapphire','Emerald','Ruby','Diamond']);
  migrate(db,files.slice(i));
  const after=await catalog();
  assert.deepEqual(after.packages.map(p=>[p.id,p.name,p.points,p.priceCentavos]),before.packages.map(p=>[p.id,p.name,p.points,p.priceCentavos]));
  assert.equal(after.paymentsEnabled,false);
  assert.equal(exec(db,"select to_regclass('qoq_private.credentials') is not null"),'t');
});
test('rollback: the actual v21 Worker still serves the catalog, accepts a synthetic application and isolates staff hosts after SQL upgrade', {skip: !available() || !process.env.QOQ_ROLLBACK_WORKER}, async t => {
  const {default:old}=await import(pathToFileURL(process.env.QOQ_ROLLBACK_WORKER));
  const files=migrationFiles();
  const db=createDb('rollback_v21',{count:7}); t.after(()=>dropDb(db));
  migrate(db,files.slice(7));
  t.mock.method(globalThis,'fetch',fakeSupabase(db));
  const main='https://queenofquiapo.com', org='https://org.queenofquiapo.com', judge='https://judge.queenofquiapo.com';
  const env={REVIEWER_EMAIL:'owner@example.invalid',QOQ_SUPABASE_URL:'https://synthetic.supabase.co',QOQ_PUBLISHABLE_KEY:'local-test-key',QOQ_SERVER_SECRET:secret,QOQ_RATE_SALT:'test-only'};
  const dbShim={prepare:()=>({bind:()=>({first:async()=>({n:1,hits:1,count:1}),run:async()=>({})})})};
  const req=(base,path,method='GET',body)=>old.fetch(new Request(base+path,{method,body,headers:{origin:base,...(typeof body==='string'?{'content-type':'application/json'}:{})}}),{...env,DB:dbShim});
  const api=await req(main,'/api/competition/public.catalog','POST','{}'); assert.equal(api.status,200);
  const catalog=await api.json();
  assert.equal(catalog.paymentsEnabled,false);
  assert.deepEqual(catalog.packages.map(p=>[p.name,p.points,p.priceCentavos]),[['Quartz',1000,10000],['Amethyst',5000,50000],['Sapphire',10000,100000],['Emerald',25000,250000],['Ruby',50000,500000],['Diamond',100000,1000000]]);
  assert.equal((await req(main,'/api/competition/order.create','POST','{}')).status,409);
  const vote=await (await req(main,'/vote/')).text(); assert.match(vote,/Payment coming soon/); assert.match(vote,/id="checkout" hidden/);
  assert.equal((await req(main,'/organizer/')).status,404);
  assert.equal((await req(org,'/')).status,401); assert.equal((await req(judge,'/')).status,401);
  const body=new FormData();
  for(const [k,v] of Object.entries({submissionId:randomUUID(),legalName:'Synthetic Applicant',femaleName:'Test Queen',email:'test@example.invalid',mobile:'09170000001',locality:'Quiapo',heightCm:'170',bustIn:'34',waistIn:'27',hipsIn:'36',consent:'yes'}))body.set(k,v);
  const image=new Blob([new Uint8Array([255,216,255,224,0,16,74,70,73,70,0,1,0,0,0,255,217])],{type:'image/jpeg'});
  body.set('portrait',image,'portrait.jpg');body.set('swimsuit',image,'screening.jpg');
  const response=await req(main,'/api/applications','POST',body);
  assert.equal(response.status,201,JSON.stringify(await response.json()));
  assert.equal(exec(db,'select count(*) from qoq_private.applications'),'1');
});
