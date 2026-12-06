import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../dist/server/index.js';
import {offerApplicationWhenOpen} from '../public/home-intake.js';

// A minimal document: one actions row holding the archive link.
function page() {
  const make = (tag) => {
    const el = {tag, dataset: {}, children: [], attrs: {}, textContent: '', className: '',
      classList: {replace(a, b) { el.className = el.className.split(' ').map(c => c === a ? b : c).join(' '); }},
      prepend(child) { el.children.unshift(child); },
      querySelector(sel) { return sel === '[data-home-apply]' ? el.children.find(c => 'homeApply' in c.dataset) || null : null; },
      querySelectorAll(sel) { return sel === '.btn--light' ? el.children.filter(c => c.className.split(' ').includes('btn--light')) : []; }
    };
    return el;
  };
  const actions = make('div');
  const archive = make('a');
  archive.className = 'btn btn--light';
  archive.textContent = 'Explore Past Winners';
  actions.children.push(archive);
  const doc = {querySelector: sel => sel === '.home-reign-actions' ? actions : null, createElement: make};
  return {doc, actions, archive};
}

test('the homepage offers the application only when the server confirms it is open', async () => {
  const cases = [
    [async () => Response.json({open: true}), true],
    [async () => Response.json({open: false}), false],
    [async () => Response.json({open: false, paused: true}), false],
    [async () => Response.json({open: 'true'}), false],
    [async () => Response.json(null), false],
    [async () => Response.json({open: true}, {status: 503}), false],
    [async () => { throw TypeError('offline'); }, false]
  ];
  for (const [fetcher, offered] of cases) {
    const {doc, actions, archive} = page();
    assert.equal(await offerApplicationWhenOpen(doc, {fetcher}), offered);
    const apply = actions.children.find(c => 'homeApply' in c.dataset);
    if (offered) {
      assert.equal(actions.children[0], apply, 'the application leads');
      assert.equal(apply.href, '/apply/');
      assert.equal(apply.textContent, 'Start an application');
      assert.match(archive.className, /btn--outline-light/);
    } else {
      assert.equal(apply, undefined);
      assert.match(archive.className, /btn--light/, 'a paused or uncertain intake leaves the showcase untouched');
    }
  }
});

test('the paused production homepage still carries no static application link', async () => {
  const html = await (await worker.fetch(new Request('https://queenofquiapo.com/'), {})).text();
  assert.match(html, /<script type="module" src="\/home-intake\.js"><\/script>/);
  assert.doesNotMatch(html, /href="\/apply\//);
  const paused = await worker.fetch(new Request('https://queenofquiapo.com/api/applications/availability'), {QOQ_INTAKE_PAUSED: 'yes'});
  assert.equal((await paused.json()).open, false);
});
