/* jshint esversion: 6 */
'use strict';

const assert = require('node:assert/strict');
const vm = require('node:vm');
const Transpiler = require('../lib/Transpiler');
const { inventory } = require('../lib/runtimeFeatures');
const { buildGameBundle } = require('../tools/build_game_page');
const { binary, token: t, word: w, integer: n, text } = require('./helpers/tokens');
const { createFakeTimers } = require('./helpers/fakeTimers');

const profile = 'amcaf-1.50beta4', extensions = { 19: profile };
const ext = offset => [w(0x4e), 19, 0, w(offset)];
const compile = lines => new Transpiler(binary(lines), { extensions });
const empty = compile([[t('End')]]);
const math = [[t('Print'), ext(0x1366), t('('), n(81), t(')')], [t('End')]];
const raw = [
  [t('Reserve As Chip Work'), n(5), t(','), n(4)],
  [w(0x21ca), t('Start'), t('('), n(5), t(')'), t(','), n(128)],
  [ext(0x1412), n(8), t(','), t('Start'), t('('), n(5), t(')'), t(','), n(4), t(','), n(8000)],
  [t('Wait Key')]
];
function load(source) {
  const module = { exports: {} };
  vm.runInNewContext(source, { module });
  return module.exports;
}

test('Minimal AMCAF: every resolved method retains its host API, full builds retain all helpers', () => {
  const entries = Object.values(require('../lib/ExtensionProfiles').libraries[profile]);
  const full = load(empty.toModule())(createFakeTimers());
  const without = load(empty.toModule({ runtime: 'minimal' }))(createFakeTimers());
  const all = inventory(extensions);
  const methods = new Set(entries.map(entry => entry.method));
  all.add(new Map([[profile, methods]]));
  assert.deepEqual(all.minimalOmissions().filter(id => id.startsWith('amcaf-')), []);
  for (const method of methods) {
    assert.equal(typeof full[method], 'function', method);
    const used = inventory(extensions);
    used.add(new Map([[profile, [method]]]));
    const retained = without.compilation.omittedFeatures.filter(id => !used.minimalOmissions().includes(id));
    assert.equal(retained.filter(id => id.startsWith('amcaf-')).length, method in without ? 0 : 1, method);
    assert.equal(retained.includes('mod-reader'), retained.includes('amcaf-playback'), method);
  }
  assert.equal(typeof without.extensionChangePrintFont, 'function');
  assert.equal(typeof without.extensionXfire, 'function');
  assert.equal(typeof without.extensionFilename, 'function');
  assert.equal(typeof without.extensionPtPlay, 'undefined');
  assert.equal(typeof without.extensionChangeBankFont, 'undefined');
});

test('Minimal AMCAF: remapped math calls keep only math, strings do not retain playback', () => {
  const compiler = compile([[t('Print'), text('extensionPtPlay')], ...math]);
  const code = compiler.toModule({ runtime: 'minimal' });
  assert(code.includes(require('../lib/amos/amcafMath').toString()));
  for (const name of ['Pitch', 'Sequencer', 'Pcm', 'Stream', 'Playback', 'Pattern', 'Dos', 'BankFont', 'Imploder']) {
    assert(!code.includes(require('../lib/amos/amcaf' + name).toString()), name);
  }
  const output = [];
  const p = load(code)({ ...createFakeTimers(), print: value => output.push(value) });
  p.tick(100);
  assert.deepEqual(output, ['extensionPtPlay', 9]);
  assert.deepEqual([...p.compilation.omittedFeatures], compiler.runtimeReport().minimalOmissions);
  const page = buildGameBundle(binary(math), { runtime: 'minimal', extensions });
  assert(!page.html.includes('function createWebAudioStreamHost('));
  assert(page.html.includes('"amcafInput":true,"amcafAudio":false'));
});

test('Minimal AMCAF: linked raw playback keeps PCM and the page adapter, with full-equivalent audio and cleanup', () => {
  const compiler = compile(math), targets = new Map([['fx', binary(raw)]]);
  const report = compiler.runtimeReport(targets);
  assert.deepEqual(report.minimalOmissions.filter(id => id.startsWith('amcaf-')), ['amcaf-imploder', 'amcaf-bank-font', 'amcaf-dos']);
  const page = buildGameBundle(binary(math), { runtime: 'minimal', extensions,
    programs: { fx: binary(raw).toString('base64') } });
  assert(page.html.includes('function createWebAudioStreamHost('));
  assert(page.html.includes('"amcafInput":true,"amcafAudio":true'));
  function run(runtime) {
    const result = compiler.buildLinkedModule(targets, { runtime, minify: runtime === 'minimal' });
    assert.equal(result.amcafAudio, true);
    const { create, linked } = load(result.source);
    const main = create(createFakeTimers());
    const clock = createFakeTimers(), events = [];
    const p = linked.fx({ ...clock, audio: { command: e => events.push(e) } });
    if (runtime === 'minimal') {
      assert.deepEqual([...main.compilation.omittedFeatures], report.minimalOmissions);
      assert.equal(p.compilation.omittedFeatures, main.compilation.omittedFeatures);
    }
    assert.equal(p.extensionQsqr(81), 9);
    p.tick(100);
    assert.equal(p.state.waiting, 'key');
    clock.tick(20);
    assert.equal(events.find(e => e.type === 'pcm').channels[3][0], -0.5);
    p.extensionPtRawPlay(8, p.bankStart(5), 4, 8000);
    p.stop();
    assert.equal(clock.pending(), 0);
    clock.tick(200);
    p.resume();
    clock.tick(20);
    p.extensionPtStop();
    p.stop();
    assert.equal(clock.pending(), 0);
    return JSON.stringify(events);
  }
  assert.equal(run('minimal'), run('full'));
  assert(compiler.runtimeReport().minimalOmissions.includes('amcaf-playback'));
});
