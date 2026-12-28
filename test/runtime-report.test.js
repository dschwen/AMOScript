/* jshint esversion: 6 */
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const Transpiler = require('../lib/Transpiler');
const report = require('../tools/report_runtime');
const { binary, token: t, word: w, integer: n, text, identifier } = require('./helpers/tokens');
const ext = (slot, offset) => [w(0x4e), slot, 0, w(offset)];
const entry = binary([[t('Print'), text('program.tdClearAll()')], [t('End')]]);

test('runtime report includes dormant and linked extension calls without matching string literals', () => {
  const compiler = new Transpiler(entry);
  const linked = binary([
    [t('End')],
    [t('Procedure'), w(0), w(0), w(0), w(0), identifier('unused')],
    [ext(4, 0x0024)], [ext(4, 0x0024)], [ext(4, 0x0318)],
    [ext(1, 0x00de), n(1), t(','), n(2)],
    [t('End Proc')]
  ]);
  const targets = new Map([['bonus', linked]]);
  const result = compiler.runtimeReport(targets);
  assert.deepEqual(result, {
    version: 2, scope: 'direct-runtime-calls', features: ['amos-3d', 'amos-music'],
    minimalOmissions: ['array-references', 'interface', 'interface-run', 'resource-screen', 'menus',
      'noise-effects', 'bell', 'music-playback', 'tracker-playback', 'mod-reader'],
    programs: [{ name: null, features: [] }, { name: 'bonus', features: [
      { id: 'amos-3d', methods: ['tdClearAll', 'tdRedraw'] },
      { id: 'amos-music', methods: ['samPlayVoices'] }
    ] }]
  });
  assert.deepEqual(compiler.runtimeReport().features, []);
  const unused = compiler.runtimeReport().minimalOmissions;
  assert(unused.includes('sample-playback') && unused.includes('amos-3d'));
  assert.deepEqual(unused.filter(id => !['sample-playback', 'amos-3d'].includes(id)), result.minimalOmissions);
  assert.throws(() => compiler.runtimeReport(new Map([[1, linked]])), /name must be a string/);
});

test('runtime report resolves configured statements and expressions even in a default library slot', () => {
  const source = binary([
    [ext(4, 0x05d6)],
    [t('Print'), ext(4, 0x02f0), t('('), text('dir/file'), t(')')],
    [t('Print'), ext(12, 0x044c), t('('), n(0), t(','), n(1), t(')')], [t('End')]
  ]);
  const compiler = new Transpiler(source, { extensions: { 4: 'amcaf-1.50beta4', 12: 'turbo-plus-2.15' } });
  const before = compiler.toModule();
  const result = compiler.runtimeReport();
  assert.deepEqual(result.programs[0].features, [
    { id: 'amcaf-1.50beta4', methods: ['extensionFilename', 'extensionFlushLibs'] },
    { id: 'turbo-plus-2.15', methods: ['extensionFastPoint'] }
  ]);
  result.programs[0].features[0].methods.length = 0;
  assert.equal(compiler.runtimeReport().programs[0].features[0].methods.length, 2);
  assert.equal(compiler.toModule(), before);
  assert.throws(() => new Transpiler(source), /extension/i);
});

test('runtime report tool shares manifest checks, slot mappings and linked names with the page builder', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'amoscript-report-'));
  try {
    const main = path.join(dir, 'entry.AMOS'), manifest = path.join(dir, 'programs.json');
    fs.writeFileSync(main, entry);
    fs.writeFileSync(path.join(dir, 'linked.AMOS'), binary([[ext(8, 0x05d6)], [t('End')]]));
    const args = [main, '--programs', manifest, '--extension', '8=amcaf-1.50beta4'];
    const files = { 'Disk\\Bonus': 'linked.AMOS' };
    fs.writeFileSync(manifest, JSON.stringify({ files }));
    const result = report(args);
    assert.deepEqual(result.features, ['amcaf-1.50beta4']);
    assert.equal(result.programs[1].name, 'disk/bonus');
    assert.throws(() => report([...args, '--extension', '8=turbo-plus-2.15']), /Duplicate extension slot/);
    fs.writeFileSync(manifest, JSON.stringify({ ...files, 'disk/bonus': 'linked.AMOS' }));
    assert.throws(() => report(args), /Duplicate AMOS asset/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
