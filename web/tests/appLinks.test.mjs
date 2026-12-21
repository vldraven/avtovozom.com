import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import config from '../next.config.js';

test('Only the password recovery page opens the signed Avtovozom iOS app', async () => {
  const path = '/.well-known/apple-app-site-association';
  const file = new URL('../public' + path, import.meta.url);
  const { applinks } = JSON.parse(await readFile(file, 'utf8'));
  assert.deepEqual(applinks.details, [{
    appIDs: ['RQ8WGC785X.com.avtovozom.app'], components: [{ '/': '/reset-password' }],
  }]);
  const rule = (await config.headers()).find(item => item.source === path);
  assert.ok(rule.headers.some(h => h.key === 'Content-Type' && h.value === 'application/json'));
  assert.equal((await config.redirects()).some(item => item.source === path), false);
});
