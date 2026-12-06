// Run with: node scripts/build.mjs && node --test tests/worker-access.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import worker from '../dist/server/index.js';

const main = 'https://queenofquiapo.com';
const org = 'https://org.queenofquiapo.com';
const judge = 'https://judge.queenofquiapo.com';
const vote = 'https://vote.queenofquiapo.com';
const preview = 'https://queen-of-quiapo.fbautisat23.chatgpt.site';
const owner = { 'oai-authenticated-user-id':'owner-id', 'oai-authenticated-user-email':'OWNER@example.invalid' };
const member = { 'oai-authenticated-user-id':'member-id', 'oai-authenticated-user-email':'member@example.invalid' };
const baseEnv = { REVIEWER_EMAIL:'owner@example.invalid', QOQ_SUPABASE_URL:'https://synthetic.supabase.co', QOQ_PUBLISHABLE_KEY:'public-test-key',QOQ_SERVER_SECRET:'test-server-secret' };
function call(host, path, {headers={},method='GET',data}={},env=baseEnv) {
  return worker.fetch(new Request(host+path, {method,headers:{origin:host,'content-type':'application/json',...headers},body:data===undefined?undefined:JSON.stringify(data)}),env);
}
const action = (host, name, headers, data={},env) => call(host,'/api/competition/'+name,{method:'POST',headers,data},env);

test('application-only deployment hides the wider public site and voting endpoints without changing staff access', async t=>{
  const upstream=t.mock.method(globalThis,'fetch',async()=>Response.json({unexpected:true}));
  for(const [host,path] of [[main,'/vote'],[main,'/vote/?candidate=old'],[main,'/vote/?package=diamond#checkout'],[main,'/candidates/'],[main,'/results/index.html'],[main,'/about'],[main,'/about/'],[main,'/about/index.html'],[preview,'/about/'],[preview,'/voting-rules/'],[vote,'/'],[vote,'/vote/']]){
    const response=await call(host,path);
    assert.equal(response.status,302,host+path);
    assert.equal(response.headers.get('location'),'https://www.queenofquiapo.com/apply/');
    assert.match(response.headers.get('cache-control'),/no-store/);
  }
  const head=await call(main,'/about',{method:'HEAD'});
  assert.equal(head.status,302);assert.equal(await head.text(),'');
  for(const host of [main,preview,vote,org,judge])for(const path of ['/contact','/contact/','/contact/index.html']){
    assert.equal((await call(host,path)).status,404,host+path);
    assert.equal((await call(host,path,{},{...baseEnv,QOQ_PUBLIC_VOTING_ENABLED:'yes'})).status,404,host+path);
  }
  assert.equal(upstream.mock.callCount(),0,'hidden pages must not make upstream requests');
  for(const path of ['/','/apply/','/apply/status/','/schedule/','/privacy/','/terms/']){
    const response=await call(main,path);
    assert.equal(response.status,200,path);
    const html=await response.text();
    assert.doesNotMatch(html,/href="\/(?:about|contact|vote|candidates|results|voting-rules|packages|checkout)(?:\/|")/);
  }
  for(const host of [main,vote,preview,org,judge])for(const actionName of ['order.create','order.status','public.catalog','public.results','public.peoplesChoice']){
    assert.equal((await action(host,actionName,{})).status,404,host+' '+actionName);
  }
  assert.deepEqual(upstream.mock.calls.map(({arguments:[url,options]})=>[url,JSON.parse(options.body).p_action]),
    Array(2).fill([baseEnv.QOQ_SUPABASE_URL+'/rest/v1/rpc/qoq_operations','public.event']),
    'only Homepage and Event Schedule may read the public edition; hidden APIs must not make requests');
  assert.equal((await call(org,'/')).status,401);
  assert.equal((await call(org,'/',{headers:owner})).status,200);
  assert.equal((await call(judge,'/')).status,401);
  const voting={...baseEnv,QOQ_PUBLIC_VOTING_ENABLED:'yes'};
  assert.equal((await call(main,'/about/',{},voting)).status,200);
  const votePage=await call(main,'/vote/',{},voting);
  assert.equal(votePage.status,200);
  const voteMarkup=await votePage.text();
  assert.match(voteMarkup,/<dialog\b[^>]+id="vote-quantity-dialog"/);
  assert.match(voteMarkup,/id="vote-amount-choices"/);
  assert.match(voteMarkup,/href="\/package-store\.css\?v=voteamounts1"/);
  for(const asset of ['/script.js','/package-store.js?v=voteamounts1','/voting.js']){
    assert.ok(voteMarkup.includes('src="'+asset+'"'),asset);
    assert.equal((await call(main,asset,{},voting)).status,200,asset);
  }
});

test('the historical archive is on the homepage and old winners links still resolve', async () => {
  const expected = [
    [2011, 'Boom Reyes Penaflor'], [2012, 'Ivy Mei'], [2013, 'Matrica Mae Centino'],
    [2014, 'Aya Garcia'], [2015, 'Francine Garcia'], [2016, 'Alexis Romualdez'],
    [2017, 'Mari Jean Legaspi'], [2018, 'Ayesha Tolentino Lopez'], [2019, 'Queen Bolong'],
    [2020, 'Cassey Paculan'], [2024, 'Yeng Lavitoria'], [2025, 'RB Jean Buhain'], [2026, 'ML Tucay']
  ];
  const home = await (await call(main, '/', {}, {})).text();
  assert.match(home, /href="\/#past-winners">Past Winners<\/a>/);
  assert.match(home, /<nav class="site-nav" aria-label="Main">[^\n]*href="\/#past-winners">Past Winners<\/a>/);
  for (const host of [main, preview]) {
    for (const alias of ['/winners','/winners/','/winners/index.html']) {
      const redirect = await call(host, alias);
      assert.equal(redirect.status, 308);
      assert.equal(redirect.headers.get('location'), '/#past-winners');
    }
    const response = await call(host, '/', {}, {});
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.match(html, /<section id="past-winners" class="winners-archive"/);
    assert.match(html, /<ol class="past-queen-grid wrap" id="winners-track"/);
    assert.doesNotMatch(html, /data-winners-prev|data-winners-next/);
    assert.match(html, /id="winners-track-help">Swipe to browse/);
    assert.match(html, /data-winners-playback aria-controls="winners-track">Pause slideshow/);
    assert.match(html, /class="past-queen-media"><img src="\/assets\/winners\/2026-ml-tucay\.webp"/);
    assert.match(html, /src="\/winners\/gallery\.js"/);
    assert.equal([...html.matchAll(/data-winners-year="/g)].length, 13);
    assert.deepEqual([...html.matchAll(/<time datetime="(\d{4})">\d{4}<\/time> · (?:Miss Gay Quiapo|Queen of Quiapo)<\/span><strong>([^<]+)<\/strong>/g)]
      .map(([, year, name]) => [Number(year), name]), expected);
    assert.match(html, /2017-mari-jean-legaspi\.webp" alt="[^"]+beige/);
    assert.match(html, /2018-ayesha-tolentino-lopez\.webp" alt="[^"]+black beaded gown and the 2018 sash/);
    assert.doesNotMatch(html, /publication approval confirmed in chat/);
  }
  const html = home;
  const assets = [...html.matchAll(/<img src="(\/assets\/winners\/[^"]+)" alt="[^"]+"/g)].map(([, asset]) => asset);
  assert.equal(new Set(assets).size, expected.length);
  for (const asset of assets) {
    const portrait = await call(main, asset);
    assert.equal(portrait.status, 200, asset);
    assert.equal(portrait.headers.get('content-type'), 'image/webp', asset);
    const bytes = Buffer.from(await portrait.arrayBuffer());
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP', asset);
    if (asset.endsWith('2026-ml-tucay-transparent.webp')) {
      assert.equal(bytes.toString('ascii', 12, 16), 'VP8X');
      assert.equal(bytes[20] & 0x10, 0x10, 'ML Tucay’s WebP must carry an alpha channel');
    }
  }
  const style = await call(main, '/winners/gallery.css');
  assert.equal(style.status, 200);
  assert.match(await style.text(), /\/assets\/quiapo-church\.webp/);
  assert.equal((await call(main, '/winners/gallery.js')).status, 200);
  for (const host of [org, judge, vote]) assert.equal((await call(host, '/winners/')).status, 404);
});
function limitStore(){
  const db=new DatabaseSync(':memory:');db.exec(readFileSync(new URL('../drizzle/0001_throttle.sql',import.meta.url),'utf8'));
  return {prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args),run:async()=>db.prepare(sql).run(...args)};}};},close:()=>db.close()};
}

test('private pages and applicant records are isolated by host and verified organizer identity',async()=>{
  for (const host of [main,vote]) for (const path of ['/organizer/','/organizer/index.html','/judge/','/api/reviewer/applications']) {
    assert.equal((await call(host,path,{headers:owner})).status,404,host+path);
  }
  for (const host of [org,preview]){
    assert.equal((await call(host,'/organizer/')).status,401);
    assert.equal((await call(host,'/organizer/',{headers:member})).status,403);
    const r=await call(host,'/organizer/',{headers:owner});
    assert.equal(r.status,200);assert.match(r.headers.get('x-robots-tag'),/noindex/);assert.match(r.headers.get('cache-control'),/no-store/);
  }
  assert.equal((await call(org,'/api/applications',{method:'POST',headers:owner,data:{}})).status,404);
  assert.equal((await call(judge,'/organizer/',{headers:owner})).status,404);
});

test('operation names, identity and server secret cannot be overridden by request data',async t=>{
  const calls=[];
  t.mock.method(globalThis,'fetch',async(url,options)=>{calls.push({url,body:JSON.parse(options.body)});return Response.json({ok:true});});
  const attack={p_actor:'attacker',p_email:'owner@example.invalid',p_secret:'bad',p_organizer:true,p_action:'organizer.dashboard'};
  assert.equal((await action(main,'organizer.dashboard',owner)).status,404);
  assert.equal((await action(vote,'judge.ballot',member)).status,404);
  assert.equal((await action(org,'organizer.dashboard',member,attack)).status,403);
  assert.equal((await action(org,'organizer.judge',{...owner,origin:'https://outside.invalid'},attack)).status,403);
  assert.equal((await action(judge,'public.photo',member,{photoKey:'not-an-id'})).status,404);
  assert.equal((await action(judge,'judge.ballot',{},attack)).status,401);
  assert.equal(calls.length,0);
  assert.equal((await action(judge,'judge.ballot',member,attack)).status,200);
  const body=calls[0].body;
  assert.equal(body.p_actor,'member-id');assert.equal(body.p_email,'member@example.invalid');
  assert.equal(body.p_organizer,false);assert.equal(body.p_action,'judge.ballot');assert.equal(body.p_secret,baseEnv.QOQ_SERVER_SECRET);assert.deepEqual(body.p_data,attack);
});

test('judge pages require assignment and refusals never expose the score workspace',async t=>{
  t.mock.method(globalThis,'fetch',async()=>Response.json({code:'42501',message:'Judge assignment required'},{status:403}));
  for (const host of [judge,preview]){
    const path=host===judge?'/':'/judge/';
    assert.equal((await call(host,path)).status,401);
    const denied=await call(host,path,{headers:member});assert.equal(denied.status,403);
    assert.doesNotMatch(await denied.text(),/criteria-list|scorecard-form/);
  }
});

test('checkout is refused before any storage while payments are off, and attempts are rate limited',async t=>{
  const db=limitStore(),env={...baseEnv,DB:db,QOQ_RATE_SALT:'rate-test-salt',QOQ_PUBLIC_VOTING_ENABLED:'yes'};t.after(()=>db.close());
  const upstream=t.mock.method(globalThis,'fetch',async()=>Response.json({ok:true}));t.mock.method(Date,'now',()=>1800000000000);
  const visitor={'cf-connecting-ip':'203.0.113.9'};
  const purchase={candidateId:'9800a230-90d4-4fb0-82b5-83b855757eae',packageId:'9800a230-90d4-4fb0-82b5-83b855757eaf',requestId:'9800a230-90d4-4fb0-82b5-83b855757eb0',email:'fan@example.invalid'};
  assert.equal((await action(org,'order.create',visitor,purchase,env)).status,404);
  assert.equal((await action(vote,'voter.cast',member,{candidateId:'x'},env)).status,404);
  // Each of these alone is not enough to open checkout on a production hostname.
  for(const extra of [{},{QOQ_PAYMENTS_ENABLED:'yes'},{QOQ_PAYMENTS_ENABLED:'yes',QOQ_PAYMENT_PROVIDER:'sandbox',QOQ_PAYMENT_WEBHOOK_SECRET:'s'.repeat(40),QOQ_ALLOW_SANDBOX_PAYMENTS:'yes'},{QOQ_PAYMENTS_ENABLED:'yes',QOQ_PAYMENT_PROVIDER:'unknown',QOQ_PAYMENT_WEBHOOK_SECRET:'s'.repeat(40)}]){
    const r=await action(vote,'order.create',visitor,purchase,{...env,...extra});assert.equal(r.status,409);assert.match((await r.json()).error,/coming soon/i);
  }
  // 120 per 10 minutes per address: Philippine mobile carriers and venue Wi-Fi put many supporters behind one address.
  for(let i=0;i<116;i++)assert.equal((await action(main,'order.create',visitor,purchase,env)).status,409);
  assert.equal((await action(main,'order.create',visitor,purchase,env)).status,429);
  assert.equal((await call(vote,'/api/payments/webhook/sandbox',{method:'POST',data:{}},env)).status,404);
  assert.equal(upstream.mock.callCount(),0);
});

test('requests without an edge address use a shared rate limit',async t=>{
  const db=limitStore(),env={...baseEnv,DB:db,QOQ_RATE_SALT:'rate-test-salt'};
  t.after(()=>db.close());
  t.mock.method(Date,'now',()=>1800000000000);
  const request=()=>call(main,'/api/applications',{method:'POST',data:{}},env);
  for(let i=0;i<60;i++) assert.equal((await request()).status,415);
  assert.equal((await request()).status,429);
});

test('judge final lock conflict stays a conflict; no score data or secret can leak through database errors',async t=>{
  const db=limitStore(),env={...baseEnv,DB:db,QOQ_RATE_SALT:'rate-test-salt'};t.after(()=>db.close());
  let internal=false;
  t.mock.method(globalThis,'fetch',async()=>Response.json(internal?{code:'99999',message:'secret or database internal text'}:{code:'55000',message:'This ballot is locked'},{status:400}));
  const r=await action(judge,'judge.lock',member,{},env);assert.equal(r.status,409);assert.equal((await r.json()).error,'This ballot is locked');
  internal=true;
  const failed=await action(judge,'judge.save',member,{scores:[]},env);assert.equal(failed.status,503);assert.doesNotMatch(await failed.text(),/internal text|test-server-secret/);
});

test('an unknown alias fails closed and a non-default port never becomes the privileged preview area',async t=>{
  const upstream=t.mock.method(globalThis,'fetch',async()=>Response.json({ok:true}));
  const alias='https://unassigned.queenofquiapo.com';
  assert.equal((await call(alias,'/organizer/',{headers:owner})).status,404);
  assert.equal((await action(alias,'organizer.dashboard',owner)).status,404);
  assert.equal((await call(alias,'/judge/',{headers:member})).status,404);
  assert.equal((await call(main+':8443','/organizer/',{headers:owner})).status,404);
  assert.equal((await action(main+':8443','organizer.dashboard',owner)).status,404);
  assert.equal(upstream.mock.callCount(),0);
});


test('secrets only go directly to the configured HTTPS Supabase origin for RPC and media',async t=>{
  const photoKey='9800a230-90d4-4fb0-82b5-83b855757eae';
  const calls=[];
  t.mock.method(globalThis,'fetch',async(url,init)=>{calls.push({url,init});return url.includes('/rpc/')?Response.json({ok:true}):new Response('photo',{headers:{'Content-Type':'image/webp'}});});
  for(const url of ['http://synthetic.supabase.co','https://synthetic.supabase.co.evil.invalid','https://user:pass@synthetic.supabase.co','https://synthetic.supabase.co:8443','https://synthetic.supabase.co/proxy','https://synthetic.supabase.co/?x']) {
    const env={...baseEnv,QOQ_SUPABASE_URL:url};
    assert.equal((await action(org,'organizer.dashboard',owner,{},env)).status,503,url);
    assert.equal((await call(org,'/api/competition/photo/'+photoKey,{headers:owner},env)).status,503,url);
  }
  assert.equal(calls.length,0);
  assert.equal((await action(org,'organizer.dashboard',owner)).status,200);
  assert.equal((await call(org,'/api/competition/photo/'+photoKey,{headers:owner})).status,200);
  assert.equal(calls.length,2);
  for(const {url,init} of calls){assert.equal(new URL(url).origin,baseEnv.QOQ_SUPABASE_URL);assert.equal(init.redirect,'manual');}
});

test('public homepage carries the pageant share preview and staff entrance preserves branded access', async () => {
  const home = await call(main,'/',{},{});
  assert.equal(home.status,200);
  const html = await home.text();
  assert.match(html, /property="og:site_name" content="Queen of Quiapo"/);
  assert.match(html, /property="og:url" content="https:\/\/queenofquiapo\.com\/"/);
  assert.match(html, /property="og:image" content="https:\/\/queenofquiapo\.com\/assets\/brand\.webp"/);
  const image = await call(main,'/assets/brand.webp');
  assert.equal(image.status,200);
  assert.match(image.headers.get('content-type'), /^image\/webp/);
  for (const host of [org,judge]) {
    const entry = await call(host,'/');
    assert.equal(entry.status,401);
    const page = await entry.text();
    assert.match(page, /href="\/access\//);
    assert.doesNotMatch(page, /ChatGPT/);
  }
});
