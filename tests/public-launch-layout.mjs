import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../dist/server/index.js';

const from = (path) => worker.fetch(new Request('https://www.queenofquiapo.com'+path),{});

test('public pages use the shared layout without promoting online applications or status lookup', async () => {
  for (const path of ['/','/apply/','/apply/status/','/schedule/','/privacy/','/terms/']) {
    const response = await from(path);
    assert.equal(response.status,200,path);
    const html = await response.text();
    assert.match(html, /<header class="site-header"/);
    assert.match(html, /<footer class="site-footer"/);
    assert.doesNotMatch(html, /<a\b[^>]+href="\/(?:about|vote|candidates|results|voting-rules|contact)(?:\/|[?#])/i, path);
    assert.doesNotMatch(html, /ml-tucay-reigning-queen/);
    assert.doesNotMatch(html, /<!-- site:/);
    if (path === '/' || path === '/schedule/') assert.doesNotMatch(html, /href="\/apply\/|data-intake-label-open|data-intake-note|\/site\.js/);
    for (const nav of html.matchAll(/<nav\b[^>]*>[\s\S]*?<\/nav>/g)) {
      assert.doesNotMatch(nav[0], /href="\/apply(?:\/|")/);
    }
    if (path === '/apply/') assert.match(html, /id="photo-samples"/);
  }
});

test('existing receipt and privacy links still reach the private lookup and withdrawal forms', async () => {
  const html = await (await from('/apply/status/')).text();
  assert.match(html, /id="status-form"/);
  assert.match(html, /id="withdraw-form"/);
  assert.match(await (await from('/privacy/')).text(), /href="\/apply\/status\/#withdraw-panel"/);
});
