import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../dist/server/index.js';

const publicUrl = 'https://www.queenofquiapo.com';
const get = path => worker.fetch(new Request(publicUrl + path), {});
const portrait = '/assets/ml-tucay-hero-alpha';

test('the homepage includes the credited transparent portrait without changing the application action', async () => {
  const response = await get('/');
  assert.equal(response.status,200);
  const html = await response.text();
  const hero = html.split('<section class="date-strip"')[0];
  assert.match(hero, /ML Tucay/);
  assert.match(hero, /Queen of Quiapo Universe 2026/);
  assert.match(hero, /ml-tucay-hero-alpha-540\.webp\s+540w/);
  assert.match(hero, /ml-tucay-hero-alpha\.webp\s+900w/);
  assert.match(hero, /href="\/apply\/"[^>]*data-intake-label-open="Start an application"/);
  assert.match(hero, /href="\/apply\/status\/"/);
  assert.equal((await get('/vote/')).status,302);
});

test('both responsive portrait files have actual WebP alpha and bounded weights', async () => {
  for (const [suffix,w,h,maxBytes] of [['-540.webp',540,675,85000],['.webp',900,1125,180000]]) {
    const response = await get(portrait + suffix);
    assert.equal(response.status,200);
    assert.equal(response.headers.get('content-type'),'image/webp');
    const webp = Buffer.from(await response.arrayBuffer());
    assert.ok(webp.length <= maxBytes);
    assert.equal(webp.subarray(8,16).toString(),'WEBPVP8X');
    assert.equal(webp[20] & 0x10,0x10,'alpha channel');
    assert.equal(webp.readUIntLE(24,3) + 1,w);
    assert.equal(webp.readUIntLE(27,3) + 1,h);
  }
});

test('one lightweight satin image spans the entire hero rather than repeating per column', async () => {
  const response = await get('/assets/maroon-satin-stage.webp');
  assert.equal(response.status,200);
  assert.equal(response.headers.get('content-type'),'image/webp');
  const webp = Buffer.from(await response.arrayBuffer());
  assert.equal(webp.subarray(8,12).toString(),'WEBP');
  assert.ok(webp.length < 60000);
  const css = await (await get('/home-hero.css')).text();
  const layer = css.match(/\.home-hero--reigning::before\s*\{([^}]+)\}/)?.[1];
  assert.match(layer,/inset:\s*0/);
  assert.match(layer,/pointer-events:\s*none/);
  assert.match(layer,/background-repeat:\s*no-repeat/);
  assert.match(layer,/url\(['"]?\/assets\/maroon-satin-stage\.webp/);
  assert.doesNotMatch(css,/url\(['"]?\/assets\/maroon-hero-drape\.webp/);
});

test('the portrait has a lightweight decorative gold arch below the cutout', async () => {
  const response = await get('/assets/portrait-gold-arch.svg');
  assert.equal(response.status,200);
  assert.equal(response.headers.get('content-type'),'image/svg+xml');
  const svg = await response.text();
  assert.match(svg, /<svg\b[^>]*viewBox="0 0 500 650"/);
  assert.doesNotMatch(svg, /<(?:script|image|foreignObject)\b/i);
  assert.ok(Buffer.byteLength(svg) < 12000);
  const css = await (await get('/home-hero.css')).text();
  const layer = css.match(/\.home-reign-portrait::before\s*\{([^}]+)\}/)?.[1];
  assert.match(layer, /z-index:\s*-1/);
  assert.match(layer, /pointer-events:\s*none/);
  assert.match(layer, /portrait-gold-arch\.svg/);
});
