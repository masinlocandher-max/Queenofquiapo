import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../dist/server/index.js';

const page = '/alexis-custodio/';
const get = (path, host = 'www.queenofquiapo.com') => worker.fetch(new Request(`https://${host}${path}`), {QOQ_CSP: 'enforce'});

test('the supplied profile is public even while voting is hidden', async () => {
  const response = await get(page);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /^text\/html/);
  const html = await response.text();
  assert.match(html, /<title>Alexis Custodio, the Man Behind Queen of Quiapo<\/title>/);
  assert.match(html, /href="https:\/\/queenofquiapo\.com\/alexis-custodio\/"/);
  assert.match(html, /<article aria-labelledby="profile-title">/);
  assert.match(html, /A crown is easy to photograph\./);
  assert.match(html, /<time datetime="1984-09-05">September 5, 1984<\/time>/);
  assert.match(html, /Every contestant gets to introduce herself to Quiapo in her own words\./);
  assert.match(html, /It’s the part worth knowing\./);
  assert.match(html, /href="\/alexis-custodio\/" aria-current="page">Alexis Custodio<\/a>/);
  assert.equal((await get('/alexis-custodio')).headers.get('location'), 'https://www.queenofquiapo.com/alexis-custodio/');
  assert.equal((await get(page, 'org.queenofquiapo.com')).status, 404);
});

test('the homepage links to the feature and both supplied portraits are delivered locally', async () => {
  const home = await (await get('/')).text();
  assert.match(home, /href="\/alexis-custodio\/">Meet Alexis Custodio<\/a>/);
  const html = await (await get(page)).text();
  const portraits = [...html.matchAll(/<img src="(\/assets\/alexis-custodio\/[^" ]+)"[^>]+alt="[^"]+"/g)].map(([, src]) => src);
  assert.deepEqual(portraits, ['/assets/alexis-custodio/portrait.webp', '/assets/alexis-custodio/full-length.webp']);
  for (const path of portraits) {
    const response = await get(path);
    assert.equal(response.status, 200, path);
    assert.equal(response.headers.get('content-type'), 'image/webp');
    assert.equal(Buffer.from(await response.arrayBuffer()).subarray(8, 12).toString(), 'WEBP');
  }
  assert.equal((await get('/alexis-custodio/profile.css')).status, 200);
});
