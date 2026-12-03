import assert from 'node:assert/strict';
import test from 'node:test';
import {setupApplicationAvailability} from '../public/site.js';
import worker from '../dist/server/index.js';

const from = (path) => worker.fetch(new Request('https://www.queenofquiapo.com'+path),{});

test('application-phase pages use the shared layout and link to visible photo samples', async () => {
  for (const path of ['/','/apply/','/apply/status/','/schedule/','/privacy/','/terms/']) {
    const response = await from(path);
    assert.equal(response.status,200,path);
    const html = await response.text();
    assert.match(html, /<header class="site-header"/);
    assert.match(html, /<footer class="site-footer"/);
    assert.doesNotMatch(html, /<a\b[^>]+href="\/(?:about|vote|candidates|results|voting-rules|contact)(?:\/|[?#])/i, path);
    assert.doesNotMatch(html, /ml-tucay-reigning-queen/);
    assert.doesNotMatch(html, /<!-- site:/);
    if (path === '/' || path === '/schedule/') assert.match(html, /href="\/apply\/#photo-samples"/);
    if (path === '/apply/') assert.match(html, /id="photo-samples"/);
  }
});

function availabilityFixture(fetcher, onState) {
  const ownerDocument = {activeElement: null};
  const element = (props = {}) => {
    const attributes = new Map(Object.entries(props.attributes || {}));
    return {hidden: true, dataset: {}, ownerDocument,
      focus() { ownerDocument.activeElement = this; },
      setAttribute(k, v) { attributes.set(k, v); },
      removeAttribute(k) { attributes.delete(k); },
      getAttribute(k) { return attributes.get(k); },
      addEventListener(_, fn) { this.click = fn; },
      ...props
    };
  };
  const heading = element(), info = element(), retry = element();
  const link = element({textContent:'View requirements', attributes:{href:'/apply/#requirements'},
    dataset:{intakeLabelOpen:'Start an application', intakeHrefOpen:'/apply/'}});
  const items = {'[data-intake-heading]': heading, '[data-intake-info]': info, '[data-intake-retry]': retry};
  const root = {dataset:{}, querySelector:selector => items[selector], querySelectorAll:() => [link]};
  const availability = setupApplicationAvailability(root, onState, {fetcher});
  return {root, heading, info, retry, link, availability, ownerDocument};
}

test('shared availability distinguishes pending, open, paused, and service/invalid/network failures', async () => {
  const cases = [[{open:true},200,'open'], [{open:false, closesAt:'2026-11-30T23:12:30Z'},200,'closed'],
    [null,200,'unavailable'], [{open:'true'},200,'unavailable'], [{open:true},503,'unavailable'], ['network',0,'unavailable']];
  for (const [body,status,expected] of cases) {
    const changes = [];
    const page = availabilityFixture(async (url, options) => {
      assert.equal(url,'/api/applications/availability');
      assert.equal(options.cache,'no-store');
      assert.equal(options.credentials,'same-origin');
      if (!status) throw TypeError('Connection failed');
      return Response.json(body,{status});
    }, (state, data) => changes.push([state, data?.open]));
    const done = page.availability.check();
    assert.equal(page.root.dataset.state,'checking');
    assert.equal(page.link.getAttribute('href'),'/apply/#requirements');
    assert.equal(page.link.textContent,'View requirements');
    await done;
    assert.equal(page.root.dataset.state,expected);
    assert.equal(page.link.getAttribute('href'),expected === 'open'?'/apply/':'/apply/#requirements');
    assert.equal(page.link.textContent,expected === 'open'?'Start an application':'View requirements');
    assert.equal(page.retry.hidden,expected !== 'unavailable');
    assert.equal(changes.length,2);
    assert.doesNotMatch(page.info.textContent,/November|deadline/i, 'a runtime timestamp is not a public deadline');
  }
});

test('availability retry clears the failure and returns keyboard focus to the updated heading', async () => {
  let tries = 0;
  const page = availabilityFixture(async () => ++tries === 1
    ? new Response('Unavailable',{status:503})
    : Response.json({open:false}));
  await page.availability.check();
  page.retry.focus();
  await page.retry.click();
  assert.match(page.heading.textContent,/currently paused/);
  assert.equal(page.ownerDocument.activeElement,page.heading);
  assert.equal(page.retry.hidden,true);
});

test('Apply places authoritative availability and the policy placeholders before consent and photos', async () => {
  const response = await from('/apply/');
  const html = await response.text();
  const i = id => html.indexOf('id="'+id+'"');
  assert.ok(i('application-state') < i('requirements') && i('requirements') < i('photo-samples') && i('photo-samples') < i('candidate-form'));
  assert.doesNotMatch(html,/the form opens once you agree/i);
  assert.match(html,/<dt>Eligibility<\/dt><dd>To be announced/);
  assert.match(html,/<dt>Opening date<\/dt><dd>To be announced/);
  assert.match(html,/<dt>Application deadline<\/dt><dd>To be announced/);
  assert.match(html,/HEIC and HEIF aren’t accepted/);
  assert.match(html,/up to 40 MB[\s\S]*up to 5 MB per photo/);
  assert.match(html,/<button[^>]*id="application-start"[^>]* hidden>/);
});
