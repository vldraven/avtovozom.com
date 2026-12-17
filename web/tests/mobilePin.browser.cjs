// Run against the local Next.js server (default API URL, no backend needed):
// npm install --prefix /tmp/pin-browser playwright
// /tmp/pin-browser/node_modules/.bin/playwright install chromium webkit
// NODE_PATH=/tmp/pin-browser/node_modules node --test web/tests/mobilePin.browser.cjs
const assert = require("node:assert/strict");
const test = require("node:test");
const { chromium, webkit } = require("playwright");

const baseUrl = `http://localhost:${process.env.PORT || 3000}`;

for (const engine of [chromium, webkit]) {
  test(`${engine.name()}: mobile PIN stays in place through confirmation and unlock`, async (t) => {
    const browser = await engine.launch();
    t.after(() => browser.close());
    const page = await browser.newPage({ isMobile: true, hasTouch: true, serviceWorkers: "block" });
    await page.addInitScript(() => localStorage.setItem("avtovozom_cookie_consent_v1", "declined"));
    await page.route("http://localhost:8000/**", (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/auth/login" || path === "/auth/refresh") {
        const payload = Buffer.from(JSON.stringify({ exp: Date.now() / 1000 + 3600 })).toString("base64url");
        return route.fulfill({ json: { access_token: `test.${payload}.test`, refresh_token: "test" } });
      }
      if (path === "/auth/me") return route.fulfill({ json: { id: 1, role: "client" } });
      return route.fulfill({ json: [] });
    });

    const panel = page.locator(".pin-mobile");
    const key = (name) => panel.getByRole("button", { name, exact: true });
    const enter = async (digits) => {
      for (const digit of digits) await key(digit).tap();
    };
    const grid = () => panel.locator(".pin-keypad").boundingBox();
    const filled = () => panel.locator(".pin-dots__dot--filled").count();

    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(`${baseUrl}/auth?next=/profile`);
    await page.locator("[name=username]").fill("pin@example.test");
    await page.locator("[name=password]").fill("test");
    await page.locator(".auth-panel [type=submit]").tap();
    await panel.waitFor();
    await page.evaluate(() => document.fonts.ready);

    for (const [width, height] of [[320, 568], [375, 667], [430, 932], [390, 700]]) {
      await page.setViewportSize({ width, height });
      const before = await grid();
      const remove = await key("Удалить цифру").boundingBox();
      const zero = await key("0").boundingBox();
      assert.ok(remove.height >= 48 && Math.abs(remove.width - zero.width) < 1 && remove.height === zero.height);
      await enter("1234");
      await panel.getByText("Повторите PIN-код").waitFor();
      assert.deepEqual(await grid(), before);
      assert.equal(await filled(), 0);
      assert.ok(await key("Сохранить").isDisabled());
      const skip = await key("Позже").boundingBox();
      assert.ok(skip.y + skip.height <= height);
      await key("Назад").tap();
      assert.equal(await filled(), 0);
    }

    const before = await grid();
    await enter("10");
    await key("Удалить цифру").tap();
    assert.equal(await filled(), 1);
    await enter("2341235");
    await key("Сохранить").tap();
    await panel.getByText("PIN-коды не совпадают.").waitFor();
    assert.equal(await filled(), 0);
    assert.deepEqual(await grid(), before);
    await enter("1234");
    await key("Сохранить").tap();

    const lock = page.getByRole("button", { name: "Заблокировать сейчас" });
    await lock.tap();
    await panel.getByText("Введите PIN-код").waitFor();
    assert.deepEqual(await grid(), before);
    await enter("1235");
    await panel.locator(".pin-header__error").waitFor();
    assert.equal(await filled(), 0);
    await enter("1234");
    await lock.waitFor();
  });
}
