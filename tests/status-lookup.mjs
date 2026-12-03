import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const script = read('../public/apply/status.js');
const reference = 'QOQ-0123456789ABCDEF';
const email = 'applicant@example.invalid';

function setup(fetch) {
  let focused;
  const nodes = Object.fromEntries([
    'status-form','status-submit','status-error','status-progress','status-result','result-ref','result-title',
    'result-body','result-time','withdraw-form','withdraw-panel','withdraw-submit'
  ].map(id => [id, {
    hidden: id === 'status-error' || id === 'status-result',
    attributes: new Map(),
    addEventListener(name, listener) { this[name] = listener; },
    setAttribute(name, value) { this.attributes.set(name, value); },
    removeAttribute(name) { this.attributes.delete(name); },
    focus() { focused = id; }
  }]));
  const field = value => ({value, validationMessage: '', setCustomValidity(message) { this.validationMessage = message; }});
  const statusForm = nodes['status-form'];
  const referenceField = field('');
  const emailField = field('');
  statusForm.elements = {reference: referenceField, email: emailField};
  statusForm.reportValidity = () => {
    if (!referenceField.value || referenceField.validationMessage) { focused = 'reference'; return false; }
    if (!emailField.value.includes('@')) { focused = 'email'; return false; }
    return true;
  };
  runInNewContext(script, {
    document: {getElementById: id => nodes[id]},
    window: {location: {hash: ''}},
    sessionStorage: {getItem: () => null},
    AbortController, setTimeout, clearTimeout, fetch,
  });
  return {nodes, referenceField, emailField, focused: () => focused, edit: () => statusForm.input(),
    submit: () => statusForm.submit({preventDefault() {}})};
}

test('status fields use distinct explicit labels, a separate prefix hint and matching full-width targets', () => {
  const html = read('../public/apply/status/index.html');
  const css = read('../public/application-status.css');
  assert.match(html, /<label for="status-reference">Reference number<\/label>\s*<input id="status-reference" name="reference" type="text" required[^>]+aria-describedby="status-reference-help">/);
  assert.match(html, /id="status-reference-help">[^<]*QOQ-/);
  assert.match(html, /<label for="status-email">Email address you applied with<\/label>\s*<input id="status-email" name="email" type="email" required/);
  assert.match(css, /#status-form input\s*\{\s*min-height: 50px;\s*width: 100%;/);
  assert.match(css, /#status-form\s*\{\s*grid-template-columns: minmax\(0, 1fr\)/);
  assert.match(html, /<\/form>[\s\S]*?<details class="withdrawal" id="withdraw-panel">\s*<summary>Withdraw my application<\/summary>\s*<form id="withdraw-form"/);
});

test('status lookup trims pasted outer whitespace, accepts lowercase ASCII and does not rewrite an invalid receipt', async () => {
  const attempts = [];
  const ui = setup(async (url, {body, method}) => {
    attempts.push({url, body: JSON.parse(body), method});
    return Response.json({reference, stage: 'review', submittedAt: '2026-11-01T00:00:00Z'});
  });
  await ui.submit();
  assert.equal(ui.focused(), 'reference');
  ui.emailField.value = email;
  for (const invalid of ['QOQ-01234567 89ABCDEF', 'QOQ–0123456789ABCDEF', 'QOQ-0123456789ABCDﬀ', '   ']) {
    ui.referenceField.value = invalid;
    ui.edit();
    await ui.submit();
    assert.equal(ui.focused(), 'reference');
    assert.match(ui.referenceField.validationMessage, /full reference/);
    assert.equal(ui.referenceField.value, invalid);
  }
  assert.deepEqual(attempts, []);
  ui.referenceField.value = '\t ' + reference.toLowerCase() + '  ';
  ui.emailField.value = ' ' + email + ' ';
  ui.edit();
  await ui.submit();
  assert.deepEqual(attempts, [{url:'/api/applications/status', body:{reference, email}, method:'POST'}]);
  assert.equal(ui.nodes['result-title'].textContent, 'In review');
  assert.equal(ui.focused(), 'result-title');
});

test('status lookup shows safe, actionable messages, keeps focus and discards stale results', async () => {
  const attempts = [];
  const ui = setup((url, options) => new Promise(resolve => attempts.push({url, options, resolve})));
  ui.referenceField.value = reference;
  ui.emailField.value = email;
  const first = ui.submit();
  assert.equal(ui.nodes['status-submit'].attributes.get('aria-disabled'), 'true');
  await ui.submit();
  assert.equal(attempts.length, 1);
  await ui.edit();
  assert.equal(attempts[0].options.signal.aborted, true);
  attempts[0].resolve(Response.json({reference, stage:'review'}));
  await first;
  assert.equal(ui.nodes['status-result'].hidden, true);

  const second = ui.submit();
  attempts[1].resolve(Response.json({error:'Do not show upstream details'}, {status:404}));
  await second;
  assert.match(ui.nodes['status-error'].textContent, /Check both and try again/);
  assert.equal(ui.focused(), 'status-error');
  assert.equal(ui.nodes['status-submit'].attributes.has('aria-disabled'), false);

  const third = ui.submit();
  attempts[2].resolve(Response.json({reference, stage:'received', submittedAt:'not a timestamp'}));
  await third;
  assert.equal(ui.nodes['status-error'].hidden, true);
  assert.equal(ui.nodes['status-result'].hidden, false);
  assert.equal(ui.nodes['result-time'].textContent, '');
  assert.equal(ui.focused(), 'result-title');
});
