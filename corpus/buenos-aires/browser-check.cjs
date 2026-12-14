// Optional integration test. Run after build.py with Playwright and Chrome.
const { chromium } = require('playwright');
const { strict: assert } = require('node:assert');
const { pathToFileURL } = require('node:url');
const { resolve } = require('node:path');

async function check(browser) {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  await page.addInitScript(() => {
    if (!globalThis.GPUQueue) return;
    const submit = GPUQueue.prototype.submit;
    window.completions = [];
    GPUQueue.prototype.submit = function (...args) {
      const value = submit.apply(this, args);
      this.onSubmittedWorkDone().then(() => window.completions.push(performance.now()));
      return value;
    };
  });
  const file = pathToFileURL(resolve(__dirname, 'dist/Buenos-Aires.html'));
  await page.goto(file.href + '?t=20');
  await page.waitForFunction(() => window.completions?.length || document.querySelector('#status').textContent.includes('could not'));
  assert.equal(await page.textContent('#status'), '');
  assert.equal(await page.textContent('#place'), 'Puente de la Mujer');
  assert.deepEqual(await page.evaluate(() => [canvas.width, canvas.height]), [1920, 1080]);
  if (process.env.FULL_FLIGHT === '1') {
    await page.evaluate(() => {
      window.completions.length = 0;
      seek(0);
      play(true);
    });
    await page.waitForFunction(() => canvas.dataset.frame === '80', null, { timeout: 180000 });
    await page.waitForTimeout(300);
    const stamps = await page.evaluate(() => window.completions);
    const gaps = stamps.slice(1).map((v, i) => v - stamps[i]).sort((a, b) => a - b);
    assert.ok(gaps.length > 0);
    console.log({
      frames: stamps.length,
      completedPerSecond: 1000 * gaps.length / (stamps.at(-1) - stamps[0]),
      p95GapMs: gaps[Math.floor(gaps.length * 0.95)]
    });
  }
  await page.selectOption('#chapters', '60');
  await page.waitForFunction(() => canvas.dataset.frame === '60');
  assert.equal(await page.textContent('#place'), 'Obelisco');
  for (const label of ['Golden hour', 'Blue hour', 'Auto light']) {
    await page.click('#light');
    assert.equal(await page.textContent('#light'), label);
  }
  await page.click('#hide');
  await page.mouse.click(300, 220);
  assert.equal(await page.getAttribute('.chrome', 'inert'), null);
  await page.setViewportSize({width: 390, height: 844});
  await page.waitForFunction(() => canvas.width === 390 && canvas.height === 844);
  await page.mouse.move(210, 230);
  await page.mouse.down();
  await page.mouse.move(318, 236);
  await page.mouse.up();
  await page.mouse.wheel(0, -80);
  await page.waitForFunction(() => yaw !== 0 && zoom > 1);
  await page.locator('#seek').evaluate(input => {
    input.value = 79.9;
    input.dispatchEvent(new Event('input'));
  });
  await page.click('#play');
  await page.waitForFunction(() => canvas.dataset.frame === '80');
  await page.click('#play');
  await page.waitForFunction(() => Number(canvas.dataset.frame) < 1);
  assert.deepEqual(errors, []);
  console.log('WebGPU flight and controls passed');
}

(async () => {
  const browser = await chromium.launch({channel: 'chrome', headless: true});
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => {console.error(error); process.exitCode = 1;});
