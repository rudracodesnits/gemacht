// Optional loopback browser test. No project secrets or live recognition.
const assert = require('node:assert/strict');
const { mkdtempSync, rmSync } = require('node:fs');
const { execFileSync } = require('node:child_process');
const dir = mkdtempSync(require('node:os').tmpdir() + '/gemacht-');
process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
execFileSync('ffmpeg', [
  '-loglevel',
  'error',
  '-f',
  'lavfi',
  '-i',
  'sine=frequency=500:duration=16',
  dir + '/test.wav',
]);
execFileSync('ffmpeg', [
  '-loglevel',
  'error',
  '-f',
  'lavfi',
  '-i',
  'color=size=160x120:duration=16',
  '-i',
  dir + '/test.wav',
  '-af',
  'volume=0:enable=lt(t\\,5)',
  '-c:v',
  'libvpx',
  '-c:a',
  'libopus',
  dir + '/media.webm',
]);
delete process.env.NODE_ENV;
const { chromium } = require('playwright'),
  { createRequire } = require('module');
const cwd = process.cwd(),
  load = createRequire(cwd + '/server/package.json');
process.env.CLIENT_ORIGIN = 'http://127.0.0.1:4176';
delete process.env.MUSICBRAINZ_CONTACT;
const app = load('./dist/index').createApp(
  new (load('./dist/providers/mock').MockProvider)(),
);
app.use(load('express').static(cwd + '/client/dist'));
const server = app.listen(4176, '127.0.0.1');
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      '--use-file-for-fake-audio-capture=' + dir + '/test.wav',
      '--disable-background-networking',
    ],
  });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(18000);
    page.on('pageerror', (e) => {
      console.log('error', e.message);
      process.exitCode = 1;
    });
    page.on('console', (m) => {
      if (m.type() === 'error') console.log(m.text());
    });
    page.on('response', (r) => {
      if (r.url().includes('recognize')) console.log(r.status());
    });
    await page.goto(process.env.CLIENT_ORIGIN);
    await page.waitForSelector('.tag');
    for (const width of [360, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: width < 400 ? 800 : 900 });
      assert.equal(await page.evaluate(() => document.body.scrollWidth), width);
      console.log(
        width,
        await page.evaluate(() => [
          document.body.scrollWidth,
          document.body.scrollHeight,
        ]),
      );
      if (process.env.SCREENSHOTS)
        await page.screenshot({
          path: process.env.SCREENSHOTS + '/home' + width + '.png',
        });
    }
    await page.setViewportSize({ width: 390, height: 844 });
    try {
      await page.click('.orb');
      await page.waitForSelector('.live .orb:enabled');
      if (process.env.SCREENSHOTS)
        await page.screenshot({ path: process.env.SCREENSHOTS + '/live.png' });
      await page.click('.orb');
      await page.waitForSelector('.result');
      if (process.env.SCREENSHOTS)
        await page.screenshot({ path: process.env.SCREENSHOTS + '/song.png' });
      await page.click('[aria-label=Favorite]');
      await page.click('text=Identify another');
      for (const f of ['media.webm', 'test.wav']) {
        await page.setInputFiles('input[type=file]', dir + '/' + f);
        await page.fill('input[type=range]', '5');
        await page.click('text=Identify section');
        await page.waitForSelector('.live .orb:enabled');
        if (f === 'test.wav') await page.click('.orb');
        await page.waitForSelector('.result');
        console.log(f, await page.locator('main').innerText());
        await page
          .locator('button')
          .filter({ hasText: /Back|Identify another/ })
          .first()
          .click();
      }
      await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
      await page.context().setOffline(true);
      await page.reload();
      await page.click('text=History');
      assert.ok(await page.locator('dialog [aria-pressed=true]').count());
      console.log('offline', await page.locator('dialog').innerText());
      await page.click('[aria-label="Close history"]');
      await page.click('.orb');
      await page.waitForSelector('.live .orb:enabled');
      await page.click('.orb');
      await page.click('text=Save sample for later');
      await page.click('text=Save on this device');
      await page.waitForSelector('text=Saved on this device');
      await page.context().setOffline(false);
      await page.reload();
      await page.click('nav button:first-child');
      await page.click('text=Retry');
      await page.waitForSelector('text=Session timing');
      console.log('retry', await page.locator('main').innerText());
      await page.click('nav button:first-child');
      await page.click('text=Delete');
      await page.waitForSelector('text=Saved samples · 0');
      console.log('delete ok');
      await page.click('text=Done');
      // Synthetic stream exercises audio-only routing without automating native consent.
      await page.evaluate(() => {
        navigator.mediaDevices.getDisplayMedia = async () =>
          (window.shared = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: true,
          }));
      });
      await page.click('text=Identify from tab');
      await page.waitForSelector('.live .orb:enabled');
      assert.equal(
        await page.evaluate(() => window.shared.getVideoTracks()[0].enabled),
        false,
      );
      await page.click('.orb');
      await page.waitForSelector('.result');
      assert.ok(
        await page.evaluate(() =>
          window.shared.getTracks().every((t) => t.readyState === 'ended'),
        ),
      );
      console.log('synthetic tab cleanup ok');
    } catch (e) {
      console.log(
        e.message,
        await page.evaluate(() => document.body.innerText.slice(0, 500)),
      );
      process.exitCode = 1;
    }
  } finally {
    await browser.close();
  }
})()
  .catch((e) => {
    console.log(e);
    process.exitCode = 1;
  })
  .finally(() => server.close());
