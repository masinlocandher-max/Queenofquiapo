// Video features: linked from an HTTPS host, never packed into the site; nothing shows until an address is set.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, rm, readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {validateVideos, renderVideos, videoSections} from '../scripts/videos.mjs';

const edition = JSON.parse(await readFile(new URL('../config/edition.json', import.meta.url), 'utf8'));
const base = JSON.parse(await readFile(new URL('../config/videos.json', import.meta.url), 'utf8'));
const jpeg = Buffer.from([255, 216, 255, 224, ...Array(40).fill(7), 255, 217]);
async function site(t, files = {}) {
  const root = await mkdtemp(join(tmpdir(), 'qoq-videos-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  await mkdir(join(root, 'public/assets/video'), {recursive: true});
  for (const [name, bytes] of Object.entries(files)) await writeFile(join(root, 'public/assets/video', name), bytes);
  return root;
}
const withVideo = (name, video, extra = {}) => ({...base, ...extra, videos: {...base.videos, [name]: {...base.videos[name], ...video}}});
const hosted = {src: 'https://media.example.org/qoq-2027-screening.mp4', poster: 'screening-poster.jpg'};

test('the committed configuration publishes no video and no social link yet', async () => {
  assert.equal(base.instagram, null);
  for (const video of Object.values(base.videos)) assert.equal(video.src, null);
  assert.deepEqual(renderVideos(await validateVideos(base, '/nonexistent'), edition), {});
});

test('the screening announcement renders from the edition record, with venue and captions handled', async t => {
  const root = await site(t, {'screening-poster.jpg': jpeg, 'screening.vtt': Buffer.from('WEBVTT\n')});
  const config = withVideo('screening', {...hosted, captions: 'screening.vtt', duration: '0:45'});
  const html = renderVideos(await validateVideos(config, join(root, 'public')), edition).screening;
  assert.match(html, /<video class="qoq-video__player" src="https:\/\/media\.example\.org\/qoq-2027-screening\.mp4" poster="\/assets\/video\/screening-poster\.jpg" preload="none" playsinline controls/);
  assert.match(html, /<track kind="captions" src="\/assets\/video\/screening\.vtt"/);
  assert.match(html, /Official Screening<\/strong> · January 4, 2027 · 3:00–9:00 PM/);          // from config/edition.json, not typed by hand
  assert.match(html, /<span data-screening-venue>Venue to be announced<\/span>/);
  assert.match(html, /0:45/);
  assert.ok(!html.includes('instagram'));
});

test('the lyric video renders on brand, escapes every text, and links Instagram only once confirmed', async t => {
  const root = await site(t, {'anthem-poster.jpg': jpeg});
  const config = withVideo('anthem', {src: 'https://media.example.org/queen-of-quiapo-lyric-video.mp4', poster: 'anthem-poster.jpg', subtitle: 'Featuring <b>the queens</b> of Quiapo.'},
    {instagram: 'https://www.instagram.com/queenofquiapo'});
  const html = renderVideos(await validateVideos(config, join(root, 'public')), edition).anthem;
  assert.match(html, /<h2 id="anthem-title">Queen of Quiapo<\/h2>/);
  assert.match(html, /<em>Written by<\/em> FMB/); assert.match(html, /One night\. One crown\./);
  assert.match(html, /Featuring &lt;b&gt;the queens&lt;\/b&gt;/);
  assert.match(html, /href="https:\/\/www\.instagram\.com\/queenofquiapo" target="_blank" rel="noopener">Follow @queenofquiapo/);
  assert.ok(!/fonts\.googleapis|<script|<style/.test(html));                                          // no third-party fonts, no inline code
});

test('unsafe or incomplete video settings are refused', async t => {
  const root = await site(t, {'big.jpg': Buffer.alloc(500 * 1024, 1), 'screening-poster.jpg': jpeg});
  const refuse = (config, pattern) => assert.rejects(validateVideos(config, join(root, 'public')), pattern);
  await refuse(withVideo('screening', {...hosted, src: 'qoq-2027-screening.mp4'}), /not packed into the site/);
  await refuse(withVideo('screening', {...hosted, src: 'http://media.example.org/a.mp4'}), /https/);
  await refuse(withVideo('screening', {...hosted, src: 'javascript:alert(1)'}), /https/);
  await refuse(withVideo('screening', {...hosted, poster: null}), /poster/);
  await refuse(withVideo('screening', {...hosted, poster: 'missing.jpg'}), /was not found/);
  await refuse(withVideo('screening', {...hosted, poster: '../secret.jpg'}), /file name/);
  await refuse(withVideo('screening', {...hosted, poster: 'big.jpg'}), /under 400 KB/);
  await refuse(withVideo('screening', {...hosted, captions: 'notes.txt'}), /captions/);
  await refuse(withVideo('screening', {...hosted, duration: '90 seconds'}), /duration/);
  await refuse(withVideo('anthem', {src: hosted.src, poster: 'screening-poster.jpg', title: ''}), /title is required/);
  await refuse({...base, instagram: 'https://evil.example/queenofquiapo'}, /instagram/);
  await refuse({...base, videos: {...base.videos, promo: {src: hosted.src}}}, /unknown video/);
  // Local http addresses are accepted only for rehearsals that ask for it.
  await assert.doesNotReject(validateVideos(withVideo('screening', {...hosted, src: 'http://localhost:4320/a.mp4'}), join(root, 'public'), {allowLocal: true}));
  await refuse(withVideo('screening', {...hosted, src: 'http://localhost:4320/a.mp4'}), /https/);
});

test('a video file placed in the site is refused by the build with a clear instruction', async t => {
  const root = await site(t);
  const config = join(root, 'videos.json');
  await writeFile(config, JSON.stringify(withVideo('screening', {...hosted, src: 'qoq-2027-screening.mp4'})));
  assert.throws(() => execFileSync('node', [new URL('../scripts/build.mjs', import.meta.url).pathname], {env: {...process.env, QOQ_VIDEOS_CONFIG: config}, stdio: 'pipe'}), /not packed into the site/);
  assert.deepEqual(await videoSections(root, join(root, 'absent.json')), {});
});
