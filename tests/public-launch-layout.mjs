import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import worker from '../dist/server/index.js';

const from = (path) => worker.fetch(new Request('https://www.queenofquiapo.com'+path),{});

test('application-phase pages use the shared layout and link to visible photo samples', async () => {
  for (const path of ['/','/apply/','/apply/status/','/schedule/','/privacy/','/terms/']) {
    const response = await from(path);
    assert.equal(response.status,200,path);
    const html = await response.text();
    assert.match(html, /<header class="site-header"/);
    assert.match(html, /<footer class="site-footer"/);
    assert.doesNotMatch(html, /<a\b[^>]+href="\/(?:about|vote|candidates|results|voting-rules|contact)(?:\/|[?#])/i, path);
    assert.doesNotMatch(html, /ml-tucay-reigning-queen/);
    assert.doesNotMatch(html, /<!-- site:/);
    if (path === '/' || path === '/schedule/') assert.match(html, /href="\/apply\/#photo-samples"/);
    if (path === '/apply/') assert.match(html, /id="photo-samples"/);
  }
});

test('homepage keeps its application link on outages and labels it Start only when open', async () => {
  const script = readFileSync(new URL('../public/site.js',import.meta.url),'utf8');
  for (const [body,status,expected] of [[{open:true},200,'open'],[{open:false},200,'closed'],[null,200,'error'],[{},503,'error']]) {
    const link = {textContent:'Application information',href:'/apply/',dataset:{intakeLabelOpen:'Start an application'}};
    const note = {dataset:{}};
    let finish;
    const done = new Promise(resolve => { finish=resolve; });
    runInNewContext(script,{
      document:{querySelectorAll: selector => selector === '[data-intake-label-open]' ? [link] : [note]},
      AbortController,setTimeout:()=>1,clearTimeout:()=>finish(),
      fetch: async (url, options) => {
        assert.equal(url,'/api/applications/availability');
        assert.equal(options.cache,'no-store');
        return Response.json(body,{status});
      }
    });
    assert.equal(note.dataset.state,'checking');
    await done;
    assert.equal(note.dataset.state,expected);
    assert.equal(link.href,'/apply/');
    assert.equal(link.textContent,expected === 'open'?'Start an application':'Application information');
  }
});
