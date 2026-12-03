import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../dist/server/index.js';

const canonical = 'https://queenofquiapo.com';
const www = 'https://www.queenofquiapo.com';
const vote = 'https://vote.queenofquiapo.com';
const pathList = ['/', '/apply/', '/schedule/', '/privacy/', '/terms/'];
const get = (url, opts) => worker.fetch(new Request(url, opts), {});

test('the historical name is discoverable while the current brand and share image stay canonical', async () => {
  for (const host of [canonical, www]) {
    const response = await get(host + '/');
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.match(html, /<title>Queen of Quiapo 2027 · /);
    assert.match(html, /name="description" content="Queen of Quiapo 2027, formerly known as Miss Gay Quiapo\./);
    assert.match(html, /property="og:title" content="Queen of Quiapo 2027"/);
    assert.match(html, /property="og:url" content="https:\/\/queenofquiapo\.com\/"/);
    const image = html.match(/property="og:image" content="([^"]+)"/)?.[1];
    assert.equal(image, canonical + '/assets/brand.webp');
    const asset = await get(image, {method:'HEAD'});
    assert.equal(asset.status, 200);
    assert.equal(asset.headers.get('content-type'), 'image/webp');
  }
});

test('published information pages point to the existing canonical host without adding crawl routes', async () => {
  for (const host of [canonical, www]) {
    assert.equal((await get(host + '/robots.txt')).status, 404);
    assert.equal((await get(host + '/sitemap.xml')).status, 404);
    for (const path of pathList) {
      const page = await get(host + path);
      assert.equal(page.status, 200, path);
      const html = await page.text();
      assert.deepEqual([...html.matchAll(/<link rel="canonical" href="([^"]+)">/g)].map(([, url]) => url), [canonical + path]);
    }
  }
});

test('discoverability does not change public redirects, retired routes or the staff gate', async () => {
  for (const host of [canonical, www]) {
    const apply = await get(host + '/apply');
    assert.equal(apply.status, 308);
    assert.equal(apply.headers.get('location'), host + '/apply/');
    const archive = await get(host + '/winners/');
    assert.equal(archive.status, 308);
    assert.equal(archive.headers.get('location'), '/#past-winners');
  }
  const voting = await get(vote + '/');
  assert.equal(voting.status, 302);
  assert.equal(voting.headers.get('location'), www + '/apply/');
  for (const subdomain of ['org', 'judge']) {
    const origin = `https://${subdomain}.queenofquiapo.com`;
    assert.equal((await get(origin + '/')).status, 401);
    assert.equal((await get(origin + '/sitemap.xml')).status, 404);
  }
});
