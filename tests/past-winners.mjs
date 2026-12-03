// The past-queens gallery publishes only real photos with a credit and a permission record, and shows nothing otherwise.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {validateWinners, renderWinners, pastWinnersSection} from '../scripts/past-winners.mjs';

const jpeg = Buffer.from([255, 216, 255, 224, ...Array(40).fill(7), 255, 217]);
async function site(t, photos = {}) {
  const root = await mkdtemp(join(tmpdir(), 'qoq-winners-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  await mkdir(join(root, 'public/assets/winners'), {recursive: true});
  await mkdir(join(root, 'config'), {recursive: true});
  for (const [name, bytes] of Object.entries(photos)) await writeFile(join(root, 'public/assets/winners', name), bytes);
  return root;
}
const entry = extra => ({year: 2016, title: 'Miss Gay Quiapo', name: 'Alexis Romualdez-Centino', photo: '2016-alexis.jpg', alt: 'Alexis Romualdez-Centino wearing the crown',
  credit: 'Photo by the organizers', permission: {by: 'The winner, in writing', date: '2026-12-01'}, ...extra});

test('with no entries, or no list at all, there is no gallery', async t => {
  const root = await site(t);
  assert.equal(await pastWinnersSection(root), '');
  await writeFile(join(root, 'config/past-winners.json'), '[]');
  assert.equal(await pastWinnersSection(root), '');
});

test('complete entries are published in chronological order, with every text escaped', async t => {
  const root = await site(t, {'2016-alexis.jpg': jpeg, '2019-queen.jpg': jpeg});
  const list = await validateWinners([entry({year: 2019, name: 'Queen <script>alert(1)</script>', photo: '2019-queen.jpg', focus: 'top', framing: 'closer', alt: 'A "crowned" queen'}), entry()], join(root, 'public'));
  const html = renderWinners(list);
  assert.deepEqual([...html.matchAll(/<time datetime="(\d{4})">/g)].map(match => match[1]), ['2016', '2019']);
  assert.match(html, /<img src="\/assets\/winners\/2016-alexis\.jpg" alt="Alexis Romualdez-Centino wearing the crown" width="600" height="800" loading="lazy"/);
  assert.match(html, /Portrait · Photo by the organizers/);
  assert.ok(!html.includes('<script>')); assert.match(html, /Queen &lt;script&gt;/); assert.match(html, /alt="A &quot;crowned&quot; queen"/);
  assert.match(html, /object-position:center top/);
  assert.match(html, /data-winner-framing="closer"/);
  assert.match(html, /From Miss Gay Quiapo to Queen of Quiapo, meet some of the women/);
  assert.ok(!html.includes('2026-12-01') && !html.includes('in writing'));          // the permission record is kept private
});

test('nothing is published without the photo, a credit, a permission record and a sensible size', async t => {
  const root = await site(t, {'2016-alexis.jpg': jpeg, 'huge.jpg': Buffer.alloc(700 * 1024, 1)});
  const refuse = async (bad, pattern) => assert.rejects(validateWinners([bad], join(root, 'public')), pattern);
  await refuse(entry({permission: undefined}), /permission must record/);
  await refuse(entry({permission: {by: 'Someone'}}), /permission must record/);
  await refuse(entry({credit: ''}), /credit/);
  await refuse(entry({alt: ''}), /alt/);
  await refuse(entry({photo: 'missing.jpg'}), /was not found/);
  await refuse(entry({photo: '../../secret.jpg'}), /photo must be a file name/);
  await refuse(entry({photo: 'https://example.com/a.jpg'}), /photo must be a file name/);
  await refuse(entry({photo: 'huge.jpg'}), /600 KB or less/);
  await refuse(entry({year: '2016'}), /year/);
  await refuse(entry({year: new Date().getFullYear() + 1}), /year/);
  await refuse(entry({focus: 'left'}), /focus/);
  await refuse(entry({framing: 'invented'}), /framing/);
  await assert.rejects(validateWinners([entry(), entry()], join(root, 'public')), /already has this year and title/);
  await writeFile(join(root, 'config/past-winners.json'), '{not json');
  await assert.rejects(pastWinnersSection(root), /not valid JSON/);
});

test('the real build fails loudly rather than publish an incomplete entry', async t => {
  const root = await site(t);
  const config = join(root, 'config/past-winners.json');
  await writeFile(config, JSON.stringify([entry({photo: 'not-there.jpg'})]));
  assert.throws(() => execFileSync('node', [new URL('../scripts/build.mjs', import.meta.url).pathname], {env: {...process.env, QOQ_PAST_WINNERS_CONFIG: config}, stdio: 'pipe'}), /was not found/);
  // A refused build writes nothing, so the existing build used by the other suites is untouched.
});
