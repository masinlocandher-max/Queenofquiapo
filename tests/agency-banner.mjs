import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../dist/server/index.js';
import {AGENCY} from '../scripts/layout.mjs';

const get = path => worker.fetch(new Request('https://queenofquiapo.com' + path), {});

test('every shared-layout public page credits the managing agency in a pausable banner', async () => {
  for (const path of ['/', '/schedule/', '/apply/', '/apply/status/', '/alexis-custodio/', '/privacy/', '/terms/']) {
    const html = await (await get(path)).text();
    assert.match(html, /<aside class="agency-banner" aria-label="About this website"/, path);
    assert.match(html, /This website is managed by <strong>FMB&amp;CO Senz Strategic Communication and Digital Solutions<\/strong>/, path);
    assert.match(html, /data-agency-pause aria-label="Pause the moving banner"/, path);
    assert.match(html, /<div class="agency-banner__run" aria-hidden="true">/, path + ': the looping copy is hidden from screen readers');
    assert.ok(html.indexOf('class="skip"') < html.indexOf('<aside class="agency-banner"'), path + ': skip link stays first');
  }
});

test('the banner never invents a contact: no link until the agency address is configured', async () => {
  const html = await (await get('/')).text();
  if (AGENCY.url === null) assert.doesNotMatch(html, /agency-banner__cta/);
  else assert.match(html, /class="agency-banner__cta" href="/);
});

test('the banner moves only for visitors who allow motion and pauses on hover and focus', async () => {
  const css = await (await get('/agency-banner.css')).text();
  assert.match(css, /@media \(prefers-reduced-motion: no-preference\) \{\s*\.agency-banner__track \{ animation/);
  assert.match(css, /:is\(:hover, :focus-within\) \.agency-banner__track/);
});
