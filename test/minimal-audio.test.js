/* jshint esversion: 6 */
'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Transpiler = require('../lib/Transpiler');
const { binary, token: t, word: w, integer: n, text } = require('./helpers/tokens');
const { createFakeTimers } = require('./helpers/fakeTimers');
const audio = require('../lib/amos/audio');

const ext = offset => [w(0x4e), 1, 0, w(offset)];
const wait = [t('Wait Key')];
const minimal = { runtime: 'minimal' };
const helpers = {
  'noise-effects': [require('../lib/amos/boom')],
  bell: [audio.prepareBell],
  'sample-playback': [audio.createSamplePlayer],
  'music-playback': [require('../lib/amos/musicBank'), require('../lib/amos/music')],
  'tracker-playback': [require('../lib/amos/tracker')],
  'mod-reader': [require('../lib/amos/mod')]
};

function load(source, globals = {}) {
  const module = { exports: {} };
  vm.runInNewContext(source, { module, ...globals });
  return module.exports;
}

function checkSelection(compiler, keep) {
  const code = compiler.toModule(minimal);
  const { minimalOmissions } = compiler.runtimeReport();
  for (const [unit, factories] of Object.entries(helpers)) {
    assert.equal(!minimalOmissions.includes(unit), keep.includes(unit), unit);
    for (const factory of factories) assert.equal(code.includes(factory.toString()), keep.includes(unit), factory.name);
  }
  return load(code);
}

test('Minimal audio: raw loading, loop and stop commands need no players or effects', () => {
  const compiler = new Transpiler(binary([
    [ext(0x2ba), text('raw'), t(','), n(3)], [ext(0x26e)], [ext(0x25e)],
    [ext(0x196), n(20)], [ext(0x2c)], [ext(0x8a), n(7)], [ext(0x9a)], [ext(0x246)], wait
  ]));
  const create = checkSelection(compiler, []), events = [];
  const p = create({ ...createFakeTimers(), files: { read: () => 'raw' }, audio: { command: e => events.push(e.type) } });
  p.tick(50);
  assert.equal(p.banks.get(3).data.length, 35);
  assert.equal(p.state.tracker.loop, true);
  assert.equal(p.state.music.volume, 20);
  assert.equal(p.state.audio.bank, 7);
  assert.equal(p.state.audio.loopMask, 15);
  assert.deepEqual(events, ['stop', 'loop', 'stop']);
  p.stop();
  const full = load(compiler.toModule());
  const shared = load(compiler.toModule({ runtime: 'shared' }), { AMOS_RUNTIME: load(Transpiler.runtimeSource()) });
  for (const build of [full, shared]) {
    const host = build(createFakeTimers());
    for (const method of ['trackPlay', 'musicPlay', 'samPlay', 'samPlayVoices', 'resetDefault', 'boom', 'shoot', 'bell']) {
      assert.equal(typeof host[method], 'function', method);
      assert(!(method in p), method);
    }
    for (const method of ['sample', 'play', 'prepareDefault', 'resetDefault', 'noiseState', 'boom', 'shoot', 'bell']) {
      assert.equal(typeof host.audio[method], 'function', method);
      assert(!(method in p.audio), method);
    }
    host.stop();
  }
});

test('Minimal audio: Default keeps noise preflight even without an effect token', () => {
  const create = checkSelection(new Transpiler(binary([[t('Default')], wait])), ['noise-effects']);
  const bad = create({ ...createFakeTimers(), audioNoiseBeam: -1 }), screen = bad.display.screen();
  assert.throws(() => bad.tick(10), /Invalid Boom noise.*line 1/);
  assert.equal(bad.display.screen(), screen);
  const p = create(createFakeTimers());
  p.tick(10);
  assert.equal(p.audio.noiseState().seed, require('./fixtures/defaults.json').noiseFirst.seed);
  p.stop();
});

// Compare every command and sample byte across realms without retaining PCM.
function exercise(create, files, kind) {
  const clock = createFakeTimers(4), events = [];
  const p = create({ ...clock, files, audio: { command(event) {
    events.push(JSON.stringify(event, (_, value) => ArrayBuffer.isView(value)
      ? crypto.createHash('sha256').update(value).digest('hex') : value));
  } } });
  try {
    p.tick(1000);
    assert.equal(p.state.waiting, 'key');
    clock.tick(240);
    assert(events.some(event => JSON.parse(event).type === kind), kind);
    p.stop();
    assert.equal(clock.pending(), 0);
    const paused = events.length;
    clock.tick(200);
    assert.equal(events.length, paused);
    p.resume();
    clock.tick(160);
    if (p.state.tracker.playing || p.state.music.playing) {
      assert(events.length > paused);
      const bank = p.state.music.playing ? 3 : p.state.tracker.bank;
      assert.throws(() => p.poke(p.bankStart(bank), 0), /active/);
      p.eraseBank(bank);
      assert(!p.state.tracker.playing && !p.state.music.playing);
    }
  } finally {
    p.stop();
    assert.equal(clock.pending(), 0);
  }
  return events;
}

test('Minimal audio: isolated players, sample data and effect waveforms match full builds', () => {
  const read = file => fs.readFileSync(path.join(__dirname, '../examples/Roller2/music', file), 'latin1');
  const samples = fs.readFileSync(path.join(__dirname, '../examples/Wonderland/Wonderland_Samples.Abk'), 'latin1');
  const cases = [
    [require('./helpers/roller2Music')(), ['mod-reader', 'tracker-playback'],
      name => read(/samples/i.test(name) ? 'Roller_II_Samples.Abk' : 'mod.Roller_II_mus')],
    [require('./helpers/roller2EndMusic')(), ['music-playback'], () => read('Over.mus')],
    [binary([[t('Load'), text('samples')], [ext(0xde), n(1)], wait]), ['sample-playback'], () => samples],
    [binary([[ext(0x124), n(60)], wait]), ['bell']],
    [binary([[ext(0x7e)], wait]), ['noise-effects']],
    [binary([[ext(0x74)], wait]), ['noise-effects']]
  ];
  for (const [bytes, keep, read] of cases) {
    const compiler = new Transpiler(bytes), files = { read };
    const create = checkSelection(compiler, keep);
    assert.deepEqual(exercise(create, files, 'play'), exercise(load(compiler.toModule()), files, 'play'));
  }
});

test('Minimal audio: linked AMCAF playback shares MOD decoding without the standard player', () => {
  const main = new Transpiler(binary([wait]), { extensions: { 19: 'amcaf-1.50beta4' } });
  const target = binary([[ext(0x2ba), text('raw'), t(','), n(3)], [w(0x4e), 19, 0, w(0x108e), n(3)], wait]);
  const linked = new Map([['music', target]]);
  const files = { read: () => require('./helpers/amcafPreviewBytes')().toString('latin1') };
  const bundle = load(main.toLinkedModule(linked, { ...minimal, minify: true }));
  const p = bundle.create(createFakeTimers());
  assert.equal(p.trackPlay, undefined);
  assert.equal(typeof p.extensionPtPlay, 'function');
  assert(!p.compilation.omittedFeatures.includes('mod-reader'));
  p.stop();
  assert.deepEqual(exercise(bundle.linked.music, files, 'pcm'),
    exercise(load(main.toLinkedModule(linked)).linked.music, files, 'pcm'));
  checkSelection(main, []);
});
