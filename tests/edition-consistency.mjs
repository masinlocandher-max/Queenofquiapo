// The organizer edition is authoritative. Every public schedule surface also shares one confirmed fallback.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import worker from '../dist/server/index.js';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const edition = JSON.parse(read('config/edition.json'));
const compact = date => date.replaceAll('-', '');
const hour12 = time => { const [h, m] = time.split(':').map(Number); return (h % 12 || 12) + ':' + String(m).padStart(2, '0'); };
const site = (path, env = {}, method = 'GET') => worker.fetch(new Request('https://www.queenofquiapo.com'+path,{method}),env);
const cleanIcs = body => body.replace(/\r\n[ \t]/g, '');

test('calendar downloads use Manila time for screening and a single transparent date hold for unconfirmed coronation', async () => {
  const [screeningResponse, coronationResponse] = await Promise.all([site('/screening.ics'), site('/coronation.ics')]);
  assert.equal(screeningResponse.status,200); assert.equal(coronationResponse.status,200);
  assert.equal(screeningResponse.headers.get('Content-Type'),'text/calendar; charset=utf-8');
  assert.equal(coronationResponse.headers.get('Content-Disposition'),'attachment; filename="coronation.ics"');
  const screeningRaw=await screeningResponse.text(), coronation=await coronationResponse.text();
  const screening=cleanIcs(screeningRaw);
  assert.ok(screening.includes(`DTSTART;TZID=${edition.timezone}:${compact(edition.screening.date)}T${edition.screening.start.replace(':', '')}00`));
  assert.ok(screening.includes(`DTEND;TZID=${edition.timezone}:${compact(edition.screening.date)}T${edition.screening.end.replace(':', '')}00`));
  assert.match(screening,/3:00–4:00 PM Registration/);
  assert.match(screening,/TZID:Asia\/Manila\r\n/);
  assert.doesNotMatch(screening,/\r\nLOCATION:/);
  assert.match(screening,/Venue: To be announced/);
  assert.ok(coronation.includes('DTSTART;VALUE=DATE:' + compact(edition.coronation.date)));
  assert.match(coronation,/DTEND;VALUE=DATE:20270107\r\n/);
  assert.match(coronation,/TRANSP:TRANSPARENT\r\n/);
  assert.doesNotMatch(coronation,/DTSTART;TZID|\r\nLOCATION:/);
  for(const raw of [screeningRaw,coronation]){
    assert.ok(raw.endsWith('END:VCALENDAR\r\n'));
    assert.ok(raw.split('\r\n').every(line=>Buffer.byteLength(line)<=75));
  }
  const head=await site('/coronation.ics',{},'HEAD');
  assert.equal(head.status,200); assert.equal(await head.text(),'');
});

test('homepage, schedule, guide and application hints match the confirmed fallback with JavaScript disabled', async () => {
  const [home,schedule,apply]=await Promise.all(['/','/schedule/','/apply/'].map(path=>site(path).then(response=>response.text())));
  assert.match(home,/datetime="2027-01-04"/);
  assert.match(home,/datetime="2027-01-06"/);
  assert.match(home,/3:00–9:00 PM · Venue <span class="tbc">To be announced/);
  assert.match(home,/Time and venue <span class="tbc">To be announced/);
  assert.match(home,/href="\/schedule\/">Event Schedule/);
  assert.match(schedule,/<h1>Event Schedule<\/h1>/);
  assert.match(schedule,/3:00–9:00 PM/);
  assert.match(schedule,/Footwear:<\/strong> <span class="tbc">To be announced/);
  assert.doesNotMatch(schedule,/and shoes|barefoot|Open venue map pin/);
  assert.match(schedule,/href="\/coronation.ics" download>Save the date/);
  assert.match(apply,/max="2027-01-04"/);
  assert.match(apply,/Screening Day is January 4, 2027, 3:00–9:00 PM/);
  for(const html of [home,schedule,apply])assert.doesNotMatch(html,/<!-- event:/);
});

test('organizer edition updates reach both pages and calendars even while intake is paused', async t => {
  const env={QOQ_SUPABASE_URL:'https://qoq-test.supabase.co',QOQ_PUBLISHABLE_KEY:'test',QOQ_SERVER_SECRET:'test',QOQ_INTAKE_PAUSED:'yes'};
  const row={id:edition.id,timezone:edition.timezone,screeningStartsAt:'2027-01-04T07:00:00Z',screeningEndsAt:'2027-01-04T13:00:00Z',
    screeningVenue:'Example Screening Hall & Annex, Manila',coronationDate:edition.coronation.date,
    coronationStartsAt:'2027-01-06T12:00:00Z',coronationVenue:'Example Coronation Hall; North Gate'};
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    assert.equal(url,'https://qoq-test.supabase.co/rest/v1/rpc/qoq_operations');
    assert.equal(JSON.parse(options.body).p_action,'public.event');
    return Response.json(row);
  });
  const [home,schedule,screening,coronation]=await Promise.all(['/','/schedule/','/screening.ics','/coronation.ics'].map(path=>site(path,env).then(response=>response.text())));
  for(const html of [home,schedule]){
    assert.match(html,/Example Screening Hall &amp; Annex, Manila/);
    assert.match(html,/8:00 PM/);
    assert.match(html,/Example Coronation Hall; North Gate/);
  }
  assert.match(schedule,/href="\/coronation.ics" download>Add Coronation Night to your calendar/);
  assert.match(cleanIcs(screening),/LOCATION:Example Screening Hall & Annex\\, Manila\r\n/);
  assert.match(coronation,/DTSTART;TZID=Asia\/Manila:20270106T200000\r\n/);
  assert.match(coronation,/LOCATION:Example Coronation Hall\\; North Gate\r\n/);
  assert.doesNotMatch(coronation,/VALUE=DATE|TRANSP:TRANSPARENT/);
  assert.doesNotMatch(schedule,/Open venue map pin/, 'do not invent a pin for a venue without approved arrival details');
});

test('approved venue directions use the matching pin and are not carried over to a different venue', () => {
  const {renderEventDetails,eventCalendar} = runInNewContext(read('server/event-schedule.mjs')+'\n({renderEventDetails,eventCalendar})',
    {URL,encode:new TextEncoder()});
  const template='<!-- event:screening-arrival -->';
  const screening={...edition.screening,venue:'Example Hall',arrival:{venue:'Example Hall',
    mapUrl:'https://maps.example.test/pin?id=1&entrance=north',directions:'Use the north gate and check in at registration.'}};
  const approved={...edition,screening};
  assert.match(renderEventDetails(template,approved),/href="https:\/\/maps.example.test\/pin\?id=1&amp;entrance=north">Open venue map pin/);
  assert.match(renderEventDetails(template,approved),/Use the north gate and check in at registration/);
  assert.match(cleanIcs(eventCalendar(approved,'screening')),/Map: https:\/\/maps.example.test\/pin\?id=1&entrance=north\\nUse the north gate/);
  assert.doesNotMatch(renderEventDetails(template,{...edition,screening:{...screening,venue:'Different Hall'}}),/north gate|example.test/);
});

test('the database seed matches the edition', () => {
  const sql = read('supabase/migrations/20261114183420_20261114100000_qoq_editions_lifecycle.sql');
  for (const text of [`'${edition.id}'`, `'${edition.name}'`, `'${edition.theme}'`, `'${edition.timezone}'`, `'${edition.organizer}'`,
    `'${edition.screening.date} ${edition.screening.start}:00+08'`, `'${edition.screening.date} ${edition.screening.end}:00+08'`, `'${edition.coronation.date}'`]) assert.ok(sql.includes(text), text);
  const points = read('supabase/migrations/20261114183422_20261114101000_qoq_points_ledger.sql');
  assert.ok(points.includes('price_centavos = points::bigint * ' + edition.pointsRate.pesos * 100 / edition.pointsRate.points));
});

test('public templates contain no conflicting dates or payment claims', async () => {
  const pages = readdirSync(new URL('../public/', import.meta.url), {recursive: true}).filter(name => name.endsWith('.html') && !/organizer|judge/.test(name)).map(name => [name, read('public/' + name)]);
  const all = pages.map(([, html]) => html).join('\n') + '\n' + await site('/schedule/').then(response=>response.text());
  const window = hour12(edition.screening.start) + '–' + hour12(edition.screening.end) + ' PM';
  assert.ok(all.includes(window), window);
  // Any January date for this edition must be one of the two official dates. Dated citations of other years are history, not schedule.
  for (const [name, html] of pages) for (const match of html.matchAll(/(?:January|JANUARY) (\d{1,2})(?!\d)(, \d{4})?|(\d{2}) (?:January|JANUARY)/g)) {
    if (match[2] && match[2] !== ', 2027') continue;
    const day = Number(match[1] || match[3]);
    assert.ok([Number(edition.screening.date.slice(8)), Number(edition.coronation.date.slice(8))].includes(day), name + ' mentions January ' + day);
  }
  if (edition.coronation.venue === null && edition.screening.venue === null) assert.match(all,/<dt>Venue<\/dt><dd><span class="tbc">To be announced/);
  const rate = `₱${edition.pointsRate.pesos} = ${edition.pointsRate.points.toLocaleString('en-US')}`;
  for (const name of ['vote/index.html', 'voting-rules/index.html']) assert.ok(read('public/' + name).includes(rate), name + ' must state ' + rate);
  // While payment is off, no page may offer a working purchase control outside the server-gated checkout form.
  assert.ok(read('public/vote/index.html').includes('id="checkout" hidden'));
  assert.ok(read('public/vote/index.html').includes('Payment coming soon'));
  assert.ok(!/gcash|maya|paymaya|bank transfer|account number/i.test(all), 'no payment method or account may be advertised before a provider is approved');
});
