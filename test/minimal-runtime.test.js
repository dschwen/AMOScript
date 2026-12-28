/* jshint esversion: 6 */
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');
const Transpiler = require('../lib/Transpiler');
const { buildGameBundle } = require('../tools/build_game_page');
const { binary, token: t, word: w, integer: n, identifier, text } = require('./helpers/tokens');
const { createFakeTimers } = require('./helpers/fakeTimers');
const td = offset => [w(0x4e), 4, 0, w(offset)];
const end = binary([[t('End')]]);

function load(source) {
  const module = { exports: {} };
  // An omitted runtime must stay omitted even in an existing script host.
  vm.runInNewContext(source, { module, AMOS_THREE_D() { throw Error('Unexpected global 3D fallback'); } });
  return module.exports;
}

test('Minimal runtime: explicit omissions, host-only calls in full/shared, no external dependencies', () => {
  const compiler = new Transpiler(end), full = compiler.toModule(), minimal = compiler.toModule({ runtime: 'minimal' });
  const factory = require('../lib/amos/threeD').toString();
  assert(full.includes(factory));
  assert(!minimal.includes(factory));
  assert(minimal.length < full.length - 14000);
  const p = load(minimal)(createFakeTimers());
  assert(Object.isFrozen(p.compilation.omittedFeatures));
  assert.deepEqual([...p.compilation.omittedFeatures], compiler.runtimeReport().minimalOmissions);
  assert(p.compilation.omittedFeatures.includes('amos-3d'));
  assert(!('threeDSnapshot' in p));
  for (const { method } of Object.values(require('../lib/ExtensionTable')[4])) assert(!(method in p));
  p.tick(10);
  assert(p.state.halted);
  const shared = { module: { exports: {} }, AMOS_RUNTIME: load(Transpiler.runtimeSource()) };
  vm.runInNewContext(compiler.toModule({ runtime: 'shared' }), shared);
  for (const create of [load(full), shared.module.exports]) {
    const host = create(createFakeTimers());
    assert.equal(host.threeDSnapshot().height, 200);
    host.tdScreenHeight(120);
    assert.equal(host.threeDSnapshot().height, 120);
  }
  assert.equal(compiler.toModule(), full);
});

test('Minimal runtime: dormant calls and calls in only one linked program retain one isolated 3D factory', () => {
  const dormant = binary([[t('End')], [t('Procedure'), w(0), w(0), w(0), w(0), identifier('unused')],
    [td(0x0024)], [t('End Proc')]]);
  const create = load(new Transpiler(dormant).toModule({ runtime: 'minimal' }));
  assert.equal(create(createFakeTimers()).threeDSnapshot().height, 200);
  const target = binary([[td(0x0054), n(140)], [t('End')]]);
  const targets = new Map([['one', end], ['two', target]]);
  const compiler = new Transpiler(end);
  for (const minify of [false, true]) {
    const source = compiler.toLinkedModule(targets, { runtime: 'minimal', debug: false, optimize: true, minify });
    if (!minify) assert.equal(source.match(/function createThreeD\(/g).length, 1);
    const bundle = load(source);
    const a = bundle.create(createFakeTimers()), b = bundle.linked.two(createFakeTimers());
    assert.deepEqual([...a.compilation.omittedFeatures], compiler.runtimeReport(targets).minimalOmissions);
    assert.equal(b.compilation.omittedFeatures, a.compilation.omittedFeatures);
    assert(!b.compilation.omittedFeatures.includes('amos-3d'));
    b.tick(10);
    assert.equal(b.threeDSnapshot().height, 140);
    assert.equal(a.threeDSnapshot().height, 200);
  }
  assert(!compiler.toModule({ runtime: 'minimal' }).includes('function createThreeD('));
});

test('Minimal runtime: slots use resolved profiles, with full-equivalent waits, Stop/Resume, errors and output', () => {
  const source = binary([[t('Print'), w(0x4e), 4, 0, w(0x02f0), t('('), text('dir/file'), t(')')],
    [t('Wait Key')], [t('Return')]]);
  const compiler = new Transpiler(source, { extensions: { 4: 'amcaf-1.50beta4' } });
  function run(runtime) {
    const clock = createFakeTimers(), logs = [];
    const p = load(compiler.toModule({ runtime }))({ ...clock, print: value => logs.push(value) });
    assert.equal(typeof p.threeDSnapshot, runtime === 'minimal' ? 'undefined' : 'function');
    p.tick(100);
    assert.equal(p.state.waiting, 'key');
    p.stop();
    assert.equal(clock.pending(), 0);
    p.resume();
    p.sendKey('a');
    assert.throws(() => clock.tick(0), /Return/);
    assert.deepEqual(logs, ['file']);
    return [p.state.ticks, p.state.halted, p.state.location.line, clock.pending()];
  }
  assert.deepEqual(run('minimal'), run('full'));
});

test('Minimal runtime: CLI stdout and single-file pages work without a runtime library', () => {
  const input = path.resolve(__dirname, '../examples/Test21.AMOS');
  const result = spawnSync(process.execPath, [path.resolve(__dirname, '../bin/amoscript'), '--runtime', 'minimal', input], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  const values = [], p = load(result.stdout)({ ...createFakeTimers(), print: value => values.push(value) });
  p.tick(1000);
  assert.deepEqual(values, ['Start', 'One', 'Two', 'Three', 'End']);
  const bundle = buildGameBundle(fs.readFileSync(input), { runtime: 'minimal' });
  assert.deepEqual(bundle.files, {});
  assert.doesNotMatch(bundle.html, /function createThreeD\(|<script src=/);
});
