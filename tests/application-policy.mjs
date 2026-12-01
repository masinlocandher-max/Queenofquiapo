import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('application requirements are available before the form and match the privacy notice', () => {
  const form = read('public/apply/index.html');
  const terms = read('public/terms/index.html');
  const notice = read('public/privacy/index.html');
  assert.match(form, /<dialog\b[^>]*(?:requirement|terms)/i);
  assert.match(form, /href="\/terms\/#application-terms"/);
  assert.match(terms, /id="application-terms"/);
  for (const document of [form, terms, notice]) {
    assert.match(document, /white.{0,4}background/i);
    assert.match(document, /headshot/i);
    assert.match(document, /full.body swimsuit/i);
  }
  for (const field of ['legalName', 'birthDate', 'nationality', 'passportStatus']) {
    assert.ok(form.includes('name="' + field + '"'), 'missing ' + field);
  }
  assert.doesNotMatch(form, /name="(?:age|passportNumber|passportExpiry|passportFile)"/);
  assert.equal((form.match(/type="file"/g) || []).length, 2);
  assert.match(read('public/apply.js'), /screening-2027-v2/);
});

test('both photo samples are bundled and described inside the requirements dialog', () => {
  const form = read('public/apply/index.html');
  const dialog = form.match(/<dialog id="application-requirements"[\s\S]*?<\/dialog>/)?.[0];
  assert.ok(dialog);
  for (const photo of ['headshot', 'swimsuit']) {
    const asset = `assets/screening-sample-${photo}.webp`;
    assert.match(dialog, new RegExp(`<img[^>]*src="/${asset}"[^>]*alt="[^"]+"`));
    const image = readFileSync(new URL(`../public/${asset}`, import.meta.url));
    assert.equal(image.subarray(8, 12).toString(), 'WEBP');
  }
  assert.match(dialog, /don’t need to copy the pose or styling/);
});
