/* jshint esversion: 6 */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), zlib = require('zlib');
const { performance } = require('perf_hooks');
const Transpiler = require('../lib/Transpiler');
const { buildGamePage, loadAssets, linkedTargets } = require('./build_game_page');

const root = path.resolve(__dirname, '..');
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const size = value => ({ bytes: Buffer.byteLength(value), gzipBytes: zlib.gzipSync(value, { level: 9 }).length });

function wonderlandAssets() {
  const directory = path.join(root, 'examples/Wonderland');
  const { files } = require('../examples/Wonderland/manifest.json');
  const result = {};
  for (const [name, entry] of Object.entries(files)) {
    if (name.toLowerCase().endsWith('.amos')) continue;
    const bytes = fs.readFileSync(path.join(directory, name));
    if (bytes.length !== entry.byteLength || hash(bytes) !== entry.sha256) throw Error('Benchmark asset mismatch: ' + name);
    result[name.toLowerCase()] = bytes.toString('base64');
  }
  return result;
}

function extraRuntimeSamples() {
  const { binary, token: t } = require('../test/helpers/tokens');
  const dialog = require('../test/helpers/interfaceRunFixture');
  const linked = require('../test/helpers/sharedRuntimeFixture')();
  const assets = {};
  for (const entry of require('../examples/Amos3D/manifest.json').assets) {
    const bytes = fs.readFileSync(path.join(root, 'examples/Amos3D', entry.name));
    if (bytes.length !== entry.byteLength || hash(bytes) !== entry.sha256) throw Error('Benchmark asset mismatch: ' + entry.name);
    assets['gru1:intr/' + entry.name.toLowerCase()] = bytes.toString('base64');
  }
  const amcaf = require('./build_amcaf_examples').buildAmcafExamples();
  const font = require('../examples/AMCAF/fonts/topaz-16.json');
  return [
    { name: 'Linked Run', bytes: linked.source, programs: linked.programs },
    { name: 'Linked AMOS 3D', bytes: linked.source, assets,
      programs: { 'next.amos': require('../test/helpers/amos3DProgram')().toString('base64') } },
    { name: 'Dynamic Load', bytes: binary([[t('Load'), t('Inkey$')], [t('End')]]) },
    { name: 'Menus 7', source: 'examples/Tutorial/Tutorials/Menus/Menus_7.AMOS' },
    { name: 'Dialog Run', bytes: dialog.arrays(),
      assets: { 'amospro_tutorial:tutorials/interface/example_resource.abk': dialog.resource().toString('base64') } },
    ...amcaf.programs.filter(program => program.compiled).map(({ source, extensions }) => ({
      name: source.slice(0, -5), source: 'examples/AMCAF/AMCAF_Examples/' + source,
      assets: amcaf.assets, extensions,
      pageOptions: {
        gamePorts: source === 'GamePorts.AMOS',
        systemInfo: source === 'FileRequester.AMOS' ? { execVersion: 39 } : null,
        diskFonts: source === 'Fonts.AMOS' ? [{ ...font, data: Buffer.from(font.data, 'base64') }] : []
      }
    }))
  ];
}

function benchmark({ runtimeComparison = false } = {}) {
  const samples = [
    { name: 'Test21', source: 'examples/Test21.AMOS' },
    { name: 'Graphics', source: 'examples/Graphics.AMOS' },
    { name: 'Wonderland', source: 'examples/Wonderland/Wonderland.AMOS', assets: wonderlandAssets() },
    { name: 'Roller II', source: 'examples/Roller2/current/Roller II.AMOS',
      assets: loadAssets(path.join(root, 'examples/Roller2/current/manifest.json'), 'RII:') }
  ];
  if (runtimeComparison) samples.push(...extraRuntimeSamples());
  const configurations = runtimeComparison ? [
    ['full', false, false, 'full'], ['minimal', false, false, 'minimal'],
    ['full-minified', false, true, 'full'], ['minimal-minified', false, true, 'minimal']
  ] : [
    ['debug', true, false], ['regular', false, false],
    ['debug-minified', true, true], ['regular-minified', false, true]
  ];
  const results = samples.map(sample => {
    const source = sample.bytes || fs.readFileSync(path.join(root, sample.source));
    const assets = sample.assets || {}, targets = linkedTargets(sample.programs || {});
    const { extensions } = sample;
    const transpiler = new Transpiler(source, { extensions }), variants = [];
    for (const [name, debug, minify, runtime = 'full'] of configurations) {
      const options = { debug, minify, runtime };
      const start = performance.now();
      const code = targets.size ? transpiler.toLinkedModule(targets, options) : transpiler.toModule(options);
      const moduleMs = performance.now() - start;
      const pageStart = performance.now();
      const html = buildGamePage(source, { assets, extensions, ...sample.pageOptions, ...options,
        title: sample.name, programs: sample.programs });
      const htmlMs = performance.now() - pageStart;
      variants.push({ name, module: { ...size(code), buildMs: Math.round(moduleMs) },
        html: { ...size(html), buildMs: Math.round(htmlMs) } });
    }
    return { name: sample.name, source: sample.source, sha256: hash(source), extensions,
      ...(runtimeComparison ? { report: transpiler.runtimeReport(targets),
        linkedSha256: Object.fromEntries([...targets].map(([name, bytes]) => [name, hash(bytes)])) } : {}),
      assetFiles: Object.keys(assets).length,
      assetBytes: Object.values(assets).reduce((sum, b64) => sum + Buffer.from(b64, 'base64').length, 0), variants };
  });
  return { node: process.version, terser: require('terser/package.json').version, optimize: false, gzipLevel: 9,
    note: 'Every variant uses identical source and declared assets. Modules exclude browser harness and assets. HTML includes both. Build timings are single-run observations.',
    results };
}
if (require.main === module) {
  const args = process.argv.slice(2), runtimeComparison = args[0] === '--runtime-comparison';
  if (runtimeComparison) args.shift();
  if (args.length && !(args.length === 2 && args[0] === '--output')) {
    throw Error('Usage: node tools/benchmark_size.js [--runtime-comparison] [--output report.json]');
  }
  const report = JSON.stringify(benchmark({ runtimeComparison }), null, 2) + '\n';
  if (args.length) fs.writeFileSync(args[1], report);
  else process.stdout.write(report);
}
module.exports = { benchmark };
