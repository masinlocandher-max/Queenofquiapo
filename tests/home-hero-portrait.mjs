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
  const hero = html.match(/<section class="home-hero home-hero--reigning"[\s\S]+?<\/section>/)?.[0];
  assert.match(hero, /ML Tucay/);
  assert.match(hero, /Queen of Quiapo Universe 2026/);
  assert.match(hero, /ml-tucay-hero-alpha-540\.webp\s+540w/);
  assert.match(hero, /ml-tucay-hero-alpha\.webp\s+900w/);
  assert.match(hero, /href="\/apply\/"[^>]*data-intake-label-open="Start an application"/);
  assert.match(hero, /href="\/apply\/status\/"/);
  assert.equal((await get('/vote/')).status,302);
});

test('the branded winners gallery is the next chapter and keeps the photos intact in clear frames', async () => {
  const html = await (await get('/')).text();
  assert.match(html, /<section class="home-hero home-hero--reigning"[\s\S]+?<\/section>\s*<section id="past-winners"/);
  for (const placement of ['header', 'archive', 'footer']) {
    assert.match(html, new RegExp('prismatic-emblem--' + placement + '[^>]+viewBox="0 111 1536 773"'));
  }
  assert.match(html, /<span class="brand__name">Queen of Quiapo<small>Formerly Miss Gay Quiapo<\/small>/);
  assert.match(html, /class="past-queen-media"><img src="\/assets\/winners\/2012-ivy-mei\.webp"/);
  assert.match(html, /class="past-queen-media"><img src="\/assets\/winners\/2026-ml-tucay\.webp"/);
  assert.doesNotMatch(html, /data-winners-watermark|data-winner-cutout|data-winner-crop/);
  const css = await (await get('/winners/gallery.css')).text();
  const frame = css.match(/\.past-queen-media\s*\{[^}]+\}/)[0];
  const photo = css.match(/\.past-queen img\s*\{[^}]+\}/)[0];
  assert.match(frame, /aspect-ratio: 4 \/ 5/);
  assert.match(frame, /border: 1px solid rgb\([^)]*\/ 29%\)/);
  assert.match(photo, /object-fit: contain/);
  assert.doesNotMatch(frame + photo, /mask|filter|transform/);
  const mark = await get('/assets/quiapo-prismatic-emblem.webp');
  assert.equal(mark.headers.get('content-type'), 'image/webp');
  assert.ok((await mark.arrayBuffer()).byteLength < 18000);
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

test('the Beaded Terno artwork is lightweight, served locally and stays behind the portrait', async () => {
  let bytes = 0;
  for (const [name, viewBox] of [
    ['stage','1440 850'],['beaded-seam','1440 850'],['inlay','660 680'],['embroidery','660 680']
  ]) {
    const response = await get('/assets/terno-' + name + '.svg');
    assert.equal(response.status,200);
    assert.equal(response.headers.get('content-type'),'image/svg+xml');
    const svg = await response.text();
    assert.ok(svg.includes('viewBox="0 0 ' + viewBox + '"'));
    assert.doesNotMatch(svg, /<(?:script|image|foreignObject)\b|\bon\w+\s*=/i);
    assert.doesNotMatch(svg, /\bhref=["'](?!#)/i);
    bytes += Buffer.byteLength(svg);
  }
  assert.ok(bytes < 22000);
  const css = await (await get('/home-hero.css')).text();
  const layer = css.match(/\.home-reign-portrait::before\s*\{([^}]+)\}/)?.[1];
  assert.match(layer, /z-index:\s*-1/);
  assert.match(layer, /pointer-events:\s*none/);
  assert.match(layer, /terno-embroidery\.svg[\s\S]+terno-inlay\.svg/);
  assert.match(css, /terno-beaded-seam\.svg[\s\S]+terno-stage\.svg/);
  assert.doesNotMatch(css, /\/review\//);
  const applyCss = await (await get('/application-samples.css')).text();
  assert.match(applyCss, /\/assets\/terno-inlay\.svg/);
  assert.doesNotMatch(applyCss, /\/review\/|terno-embroidery/);
});

test('the shared satin treatment appears at homepage and archive column seams', async () => {
  const html = await (await get('/')).text();
  assert.match(html, /href="\/home-fabric\.css"/);
  assert.match(html, /home-fabric-columns--dates/);
  assert.match(html, /home-fabric-chapter--screening/);
  assert.match(html, /home-fabric-chapter--story/);
  const css = await (await get('/home-fabric.css')).text();
  assert.match(css, /home-reign-grid::after/);
  assert.match(css, /\.winners-archive::after/);
  assert.match(css, /\[data-winner-slide\]::after/);
  assert.match(css, /prefers-reduced-motion: no-preference/);
  const asset = await get('/assets/winners-satin-stage.webp');
  assert.equal(asset.status, 200);
  assert.equal(asset.headers.get('content-type'), 'image/webp');
  const bytes = Buffer.from(await asset.arrayBuffer());
  assert.equal(bytes.subarray(8, 12).toString(), 'WEBP');
  assert.ok(bytes.length < 60000);
});
