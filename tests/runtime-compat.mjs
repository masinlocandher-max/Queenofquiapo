// The bundled Worker must keep the Resend request on its configured origin.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('the Worker bundle keeps automatic redirects disabled for Resend', () => {
  const bundle = readFileSync(new URL('../dist/server/index.js', import.meta.url), 'utf8');
  assert.match(bundle, /api\.resend\.com\/emails',\{method:'POST',redirect:'manual'/);
});
