/* jshint esversion: 6 */
'use strict';

// Measure CPU stages separately. No VM execution, browser scheduling, GPU
// upload or draw calls. Run both versions in alternating order when comparing.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');
const { performance } = require('node:perf_hooks');

function fixture(root, width, colours, mode) {
  const display = require(path.join(root, 'lib/amos/display'))();
  const screen = display.open(0, width, 256, colours, mode);
  display.screenDisplay(0, 128, 42, width, 256);
  let seed = 1;
  for (let i = 0; i < screen.pixels.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    screen.pixels[i] = (seed >>> 24) % screen.colours;
  }
  return stages(root, display);
}

// Follow the start of roller2CurrentReplay with input and a fixed clock.
// Leave the clock stationary on the first playable frame during measurement.
function roller2(root) {
  const assets = require('../test/helpers/roller2CurrentAssets')();
  const files = require('../test/helpers/roller2GameFiles')(assets);
  const clock = require('../test/helpers/fakeTimers').createFakeTimers(4);
  const Transpiler = require(path.join(root, 'lib/Transpiler'));
  const compiler = new Transpiler(Buffer.from(assets['rii:Roller II.AMOS'], 'latin1'));
  const module = { exports: {} };
  new Function('module', compiler.toModule())(module);
  const program = module.exports({ files, now: clock.now, setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout, print() {} });
  program.tick(1000); clock.tick(1000);
  program.sendKey('a'); clock.tick(1840);
  program.setJoystick(1, 16); clock.tick(1300);
  program.setJoystick(1, 0); clock.tick(1000);
  program.setJoystick(1, 16); clock.tick(800);
  program.setJoystick(1, 0);
  const v = program.state.variables;
  assert.deepEqual([v.int_lv, v.int_bx, v.int_by, v.int_noi], [1, 5, 9, 6]);
  return { ...stages(root, program.display), stop: () => program.stop() };
}

function stages(root, display) {
  const reference = require(path.join(root, 'lib/display/reference/render'));
  const { chip, frame } = display.snapshotDisplay();
  return {
    playfield: () => display.snapshotPlayfield(),
    snapshot: () => display.snapshotDisplay(),
    reference: () => reference.render(chip, frame),
    canvasFrame: () => display.canvasFrame()
  };
}

function digest(result) {
  const hash = crypto.createHash('sha256');
  if (result.frame) {
    const { header, chip, tables } = require('../lib/display/model/frameState').serializeSnapshot(result);
    hash.update(JSON.stringify(header)).update(chip).update(tables);
  } else if (result.rgba) {
    hash.update(JSON.stringify([result.width, result.height])).update(result.rgba);
  } else hash.update(result);
  return hash.digest('hex');
}

const warmups = 2, batches = 7, frames = 8;
function measure(variants, stage) {
  const order = Object.keys(variants);
  const times = Object.fromEntries(order.map(name => [name, []]));
  const results = {};
  for (let i = 0; i < warmups + batches; i++) {
    for (const name of order) {
      const run = variants[name][stage];
      let result;
      const start = performance.now();
      for (let j = 0; j < frames; j++) result = run();
      const ms = (performance.now() - start) / frames;
      if (i >= warmups) times[name].push(ms);
      results[name] = result;
    }
    order.reverse();
  }
  const sha256 = digest(results.current);
  if (results.baseline) assert.equal(sha256, digest(results.baseline), stage + ' output differs');
  const median = values => +values.sort((a, b) => a - b)[Math.floor(batches / 2)].toFixed(3);
  return { currentMs: median(times.current), ...(times.baseline ? { baselineMs: median(times.baseline) } : {}), sha256 };
}

function benchmark(baseline, withGame) {
  const report = { node: process.version, cpu: require('node:os').cpus()[0].model, warmups, batches, frames };
  const scenes = {
    lowres: root => fixture(root, 320, 32, 0),
    hires: root => fixture(root, 640, 16, 0x8000),
    ham6: root => fixture(root, 320, 4096, 0)
  };
  if (withGame) scenes.roller2 = roller2;
  for (const [name, setup] of Object.entries(scenes)) {
    const variants = { current: setup(path.resolve(__dirname, '..')) };
    try {
      if (baseline) variants.baseline = setup(path.resolve(baseline));
      report[name] = {};
      for (const stage of ['playfield', 'snapshot', 'reference', 'canvasFrame']) {
        report[name][stage] = measure(variants, stage);
      }
    } finally {
      for (const variant of Object.values(variants)) variant.stop?.();
    }
  }
  return report;
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const game = args.indexOf('--roller2');
  if (game >= 0) args.splice(game, 1);
  if (args.length && (args.length !== 2 || args[0] !== '--baseline')) {
    throw Error('Usage: node tools/benchmark_display.js [--baseline checkout-directory] [--roller2]');
  }
  console.log(JSON.stringify(benchmark(args[1], game >= 0), null, 2));
}
