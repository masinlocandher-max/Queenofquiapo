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

test('the requirements show framing guides, not photos of a person, and imply no styling or body type', () => {
  const form = read('public/apply/index.html');
  const dialog = form.match(/<dialog id="application-requirements"[\s\S]*?<\/dialog>/)?.[0];
  assert.ok(dialog);
  assert.doesNotMatch(form, /screening-sample/);
  for (const guide of ['headshot', 'fullbody']) {
    assert.match(dialog, new RegExp(`<img[^>]*src="/assets/photo-guide-${guide}\\.svg"[^>]*alt="Photo guide, not a candidate:`));
    const svg = read(`public/assets/photo-guide-${guide}.svg`);
    assert.match(svg, /PHOTO GUIDE · NOT A CANDIDATE/);
    assert.doesNotMatch(svg, /<script|href=|<image/i);
  }
  assert.equal((dialog.match(/Photo guide · not a candidate/g) || []).length, 2);
  assert.match(dialog, /no particular styling, shoes or body type is expected/);
  assert.match(dialog, /<input id="requirements-agreement" type="checkbox" required>/);   // unchecked until the applicant agrees
  assert.doesNotMatch(form, /ml-tucay/);                                                     // the reigning queen's portrait is never an example
});
