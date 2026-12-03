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

test('the approved samples are available on the Apply page and inside the requirements dialog', () => {
  const form = read('public/apply/index.html');
  const dialog = form.match(/<dialog id="application-requirements"[\s\S]*?<\/dialog>/)?.[0];
  const publicSamples=form.match(/<section\b[^>]*\bid="photo-samples"[\s\S]*?<\/section>/)?.[0];
  assert.ok(dialog && publicSamples);
  assert.ok(form.indexOf(publicSamples)<form.indexOf('id="candidate-form"'));
  for (const sample of ['headshot','swimsuit']) {
    const asset='assets/screening-sample-'+sample+'.webp';
    const bytes=readFileSync(new URL('../public/'+asset,import.meta.url));
    assert.equal(bytes.subarray(8,12).toString(),'WEBP');
    for (const location of [publicSamples,dialog]) {
      assert.ok(location.includes('src="/'+asset+'"'));
      assert.equal((location.match(/Sample photo · Not a candidate/g)||[]).length,2);
      assert.match(location,/plain white background/i);
      assert.match(location,/light makeup/i);
      assert.match(location,/head to toe/i);
    }
  }
  assert.match(dialog,/background and framing only/i);
  assert.match(read('public/application-samples.css'),/\.application-sample-image img\s*\{[^}]*object-fit:\s*contain/);
  assert.match(dialog, /<input id="requirements-agreement" type="checkbox" required>/);
  assert.doesNotMatch(form, /ml-tucay/);
});

test('Apply leads with the pause and keeps the form gated until availability and consent', () => {
  const html = read('public/apply/index.html');
  const script = read('public/apply.js');
  const notice = html.match(/<section\b[^>]*id="application-state"[\s\S]*?<\/section>/)?.[0];
  assert.ok(notice && html.indexOf(notice) < html.indexOf('id="photo-samples"'));
  assert.match(notice, /Online applications are currently paused/);
  assert.match(notice, /approved retention period for screening records/);
  assert.match(notice, /href="\/privacy\/#s6"/);
  assert.match(read('public/privacy/index.html'), /paused until the organizers publish the approved screening-record retention period/);
  assert.doesNotMatch(html, /the form opens once you agree/i);
  assert.match(html, /<form id="candidate-form"[^>]*\bhidden>/);
  assert.match(html, /<button[^>]*id="application-start"[^>]*\bhidden>/);
  assert.match(script, /!available \|\| !agreementMode \|\| !agreement\.checked[\s\S]*?form\.hidden = formIndex\.hidden = false/);
  const availability = script.match(/async function checkAvailability\(\) \{[\s\S]+?(?=\n  \})/)?.[0];
  assert.ok(availability);
  assert.doesNotMatch(availability, /data\.opensAt|setAvailability\('(closed|scheduled)'/);
  assert.match(availability, /if \(available\)[\s\S]*?else \{[\s\S]*?setAvailability\('paused',pauseTitle,pauseMessage\)/);
  assert.match(read('public/index.html'), /data-intake-label-open="Start an application">Review screening requirements<\/a>/);
  assert.match(html, /photo is HEIC, export a JPEG copy/);
});

test('the status reference uses the same text control as the companion email field', () => {
  const html = read('public/apply/status/index.html');
  assert.match(html, /<label for="status-reference">Reference number<\/label>/);
  assert.match(html, /<input id="status-reference"[^>]*type="text"[^>]*aria-describedby="status-reference-hint"/);
  assert.match(html, /id="status-reference-hint">[^<]*including QOQ-/);
});

test('withdrawal is available on another device and the private key is excluded from public receipt copies',()=>{
  const form=read('public/apply/index.html');
  const status=read('public/apply/status/index.html');
  const script=read('public/apply.js');
  const statusScript=read('public/apply/status.js');
  const styles=read('public/application-samples.css');
  assert.match(form,/<details[^>]*receipt-private-controls[^>]*id="withdraw-options">[\s\S]*?id="receipt-key"[\s\S]*?id="withdraw-key-copy"/);
  assert.doesNotMatch(form,/<details[^>]*id="withdraw-options"[^>]*\bopen(?=\s|>)/);
  assert.match(status,/<details[^>]*id="withdraw-panel">[\s\S]*?id="withdraw-form"[\s\S]*?name="key" type="password"/);
  assert.match(statusScript,/method:'DELETE'[\s\S]*?'X-Application-Token':key/);
  const download=script.match(/const text = \[[^\n]*Check status \(reference \+ email\)[^\n]*/)?.[0];
  assert.ok(download);
  assert.doesNotMatch(download, /receipt-key|submissionToken|withdraw/i);
  assert.match(styles,/@media print\s*\{[\s\S]*?\.receipt-private-controls[\s\S]*?#receipt-key[\s\S]*?display:\s*none\s*!important/);
});
