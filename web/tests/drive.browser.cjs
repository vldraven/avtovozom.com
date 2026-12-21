// Run with Playwright on NODE_PATH. Set DRIVE_BROWSER=chrome to use installed Chrome.
const { chromium } = require('playwright');
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

test('Drive keeps the quote consistent and pauses the countdown on mobile', async t => {
  const browser = await chromium.launch({ channel: process.env.DRIVE_BROWSER });
  t.after(() => browser.close());
  const page = await browser.newPage({
    isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2,
  });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const root = path.resolve(__dirname, '../public/drive');
  const origin = 'https://avtovozom.com';
  let release;
  const blocked = new Promise(resolve => { release = resolve; });
  t.after(() => release());
  await page.route('**/*', async route => {
    const { origin: host, pathname } = new URL(route.request().url());
    if (host !== origin || !/^\/drive(\/|$)/.test(pathname)) return route.abort();
    const file = path.resolve(root, decodeURIComponent(pathname.slice(7)) || 'index.html');
    if (!file.startsWith(root + path.sep)) return route.abort();
    if (file.endsWith('su7.bin')) await blocked;
    return route.fulfill({ path: file, contentType: file.endsWith('.mjs') ? 'text/javascript' : undefined });
  });
  await page.addInitScript(() => {
    localStorage.setItem('drive-received', 'yes');
    localStorage.setItem('drive-sound', 'off');
  });
  const waitState = state => page.locator('body[data-state="' + state + '"]').waitFor({ state: 'attached' });
  await page.goto(origin + '/drive?car=g20&light=sunset', { waitUntil: 'domcontentloaded' });
  await waitState('home');
  const pending = page.waitForRequest(r => new URL(r.url()).pathname.endsWith('/su7.bin'));
  await page.locator('[data-car="su7"]').evaluate(b => b.click());
  await pending;
  await page.locator('#offer').tap();
  await page.locator('#city').fill('Москва');
  release();
  assert.equal(await page.locator('#go').isEnabled(), true);
  assert.match(await page.innerText('#choice'), /BMW 3 Series/);
  assert.match(await page.innerText('#draft'), /BMW 3 Series/);
  await page.locator('#quote [aria-label="Закрыть"]').tap();
  await page.locator('.modes [data-mode="city"]').tap();
  await page.locator('#go').tap();
  await waitState('count');
  await page.evaluate(() => {
    window.dispatchEvent(new Event('blur'));
    window.dispatchEvent(new Event('blur'));
  });
  await waitState('pause');
  await page.setViewportSize({ width: 844, height: 390 });
  await page.locator('#resume').tap();
  await waitState('count');
  await waitState('run');
  await page.waitForFunction(() => Number(document.querySelector('#speed').textContent) > 20);
  await page.locator('#pause').tap();
  await waitState('pause');
  await page.locator('.back:visible').tap();
  await waitState('home');
  assert.deepEqual(errors, []);
});
