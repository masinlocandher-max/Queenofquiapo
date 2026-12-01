// The Worker runs on Cloudflare, whose fetch accepts only redirect 'follow' or 'manual'. 'error' throws before any request
// is sent; it once stopped every database call and would stop every application email.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('the Worker bundle never asks fetch for redirect "error"', () => {
  const bundle = readFileSync(new URL('../dist/server/index.js', import.meta.url), 'utf8');
  assert.doesNotMatch(bundle, /redirect\s*:\s*['"]error['"]/);
  assert.match(bundle, /api\.resend\.com\/emails',\{method:'POST',redirect:'manual'/);
});
