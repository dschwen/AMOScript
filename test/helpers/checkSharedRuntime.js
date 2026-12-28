/* jshint esversion: 6 */
'use strict';
const assert = require('assert'), path = require('path'), { pathToFileURL } = require('url');
const demo = mode => pathToFileURL(path.join(__dirname, '../../demos', mode + '-runtime.html')).href;

module.exports = async function checkRuntimePackaging(browser) {
  const page = await browser.newPage(), errors = [], requests = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => requests.push(request.url()));
  try {
    for (const mode of ['minimal', 'shared']) {
      requests.length = 0;
      await page.goto(demo(mode));
      await page.evaluate(() => {
        window.programs = [];
        const make = AMOS_BROWSER.createCanvasHost;
        AMOS_BROWSER.createCanvasHost = (...args) => {
          const host = make(...args);
          window.gpu = args[1].renderer;
          return { ...host, attach(p) { programs.push(p); return host.attach(p); } };
        };
      });
      await page.click('#play-game');
      await page.waitForFunction(() => document.querySelector('#game-viewport').dataset.phase === 'ended');
      assert.strictEqual(await page.locator('#game-viewport').getAttribute('data-backend'), 'webgl');
      const available = await page.evaluate(() => programs.map(p => typeof p.threeDSnapshot === 'function'));
      assert.deepStrictEqual(available, mode === 'minimal' ? [false, false] : [true, true]);
      assert(await page.evaluate(() => {
        const p = programs[1];
        gpu.render(p.display.snapshotDisplay());
        const a = gpu.readPixels(), b = p.display.renderDisplay();
        return programs[0].state !== p.state && a.length === b.length && a.every((v, i) => v === b[i]);
      }));
      assert.strictEqual(requests.filter(url => url.endsWith('/libamoscript.js')).length, mode === 'shared' ? 1 : 0);
      assert.deepStrictEqual(errors, []);
      await page.evaluate(() => AMOS_GAME_PAGE.dispose());
    }
    await page.addInitScript(() => Object.defineProperty(globalThis, 'AMOS_PAGE', {
      configurable: true, get: () => ({ id: 'incompatible-test-library' }), set() {}
    }));
    await page.goto(demo('shared'));
    await page.waitForFunction(() => document.querySelector('#game-status').textContent.includes('incompatible libamoscript.js'));
    assert.strictEqual(errors.length, 1);
    assert.match(errors[0], /Missing or incompatible libamoscript.js/);
    console.log('Shared and minimal runtimes passed: linked Run, expected library requests, 3D availability, independent VMs and WebGL pixel parity.');
  } finally { await page.close(); }
};
