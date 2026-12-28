/* jshint esversion: 6 */
'use strict';

// Resolve core methods at lowering time. Interface scripts can arrive at run
// time and use AR/AS even when no Array expression occurs in the AMOS source.
const core = [
  { id: 'array-references', methods: ['arrayReference'] },
  { id: 'interface', methods: ['dialogOpen', 'dialogClose', 'dialogVariable', 'setDialogVariable', 'dialogErrorPosition'] },
  { id: 'interface-run', methods: ['dialogRun'], requires: ['interface', 'array-references'] },
  { id: 'resource-screen', methods: ['resourceScreenOpen'] },
  { id: 'menus', methods: ['menuCommand', 'menuToBank', 'bankToMenu', 'menuBase', 'menuChoice', 'setMenuHandlers'] },
  // Default prepares and resets the same generator as Boom and Shoot.
  { id: 'noise-effects', methods: ['resetDefault'], musicMethods: ['boom', 'shoot'] },
  { id: 'bell', musicMethods: ['bell'] },
  { id: 'sample-playback', musicMethods: ['samPlay', 'samPlayVoices'] },
  { id: 'music-playback', musicMethods: ['musicPlay'] },
  { id: 'tracker-playback', musicMethods: ['trackPlay'], requires: ['mod-reader'] },
  { id: 'mod-reader' }
];
const coreMethods = new Map(core.flatMap(unit => (unit.methods || []).map(method => [method, unit.id])));
const coreFeature = method => coreMethods.get(method);

// Each selectable AMCAF unit owns the factories needed for all its methods.
// Calls implemented entirely by core operations do not require a unit.
const profile = 'amcaf-1.50beta4';
const units = [
  // Pt Sam Play can start the stream via Pt Raw Play without a module.
  { id: 'amcaf-playback', requires: ['mod-reader'], factories: ['Pitch', 'Sequencer', 'Pcm', 'Stream', 'Playback'],
    methods: ['PtPlay', 'PtStop', 'PtVoice', 'PtVolume', 'PtCiaSpeed', 'PtRawPlay',
      'PtSamBank', 'PtSamPlay', 'PtSamStop', 'PtCpattern', 'PtCpos', 'PtCinstr', 'PtCnote', 'PtVu', 'PtSignal'] },
  { id: 'amcaf-math', factories: ['Math'], methods: ['Qsin', 'Qcos', 'Qsqr', 'Qarc'] },
  { id: 'amcaf-imploder', factories: ['Imploder'], methods: ['ImploderLoad', 'ImploderUnpack'] },
  { id: 'amcaf-bank-font', factories: ['BankFont'], methods: ['ChangeBankFont', 'MakeBankFont'] },
  { id: 'amcaf-dos', factories: ['Pattern', 'Dos'],
    methods: ['PatternMatch', 'ExamineDir', 'ExamineNext', 'ExamineStop', 'ExamineObject',
      'ObjectSize', 'ObjectSizeNamed', 'ObjectType', 'ObjectName', 'ObjectDate', 'ObjectTime',
      'ObjectProtection', 'ObjectComment', 'DateString', 'TimeString', 'ProtectionString',
      'IoError', 'IoErrorString', 'DiskType'] }
];

const dependencies = new Map([...core, ...units].map(unit => [unit.id, unit.requires || []]));

function amcafEnabled(extensions) {
  return Object.values(extensions).includes(profile);
}

function amcafDefinitions(omitted) {
  return units.flatMap(unit => omitted.includes(unit.id) ? [] : unit.factories.map(name => {
    const factory = require('./amos/amcaf' + name);
    return `  const amcaf${name}Factory = ${factory.toString()};`;
  }));
}

// Accumulate resolved methods while emitting each factory. Linked programs
// share one selection without keeping their ASTs or compiling them twice.
function inventory(extensions) {
  const used = new Map();
  function add(features) {
    for (const [id, methods] of features) {
      if (!used.has(id)) used.set(id, new Set());
      for (const method of methods) used.get(id).add(method);
    }
  }
  function minimalOmissions() {
    const omitted = [];
    const needed = new Set(used.keys());
    if (!needed.has('amos-3d')) omitted.push('amos-3d');
    if (amcafEnabled(extensions)) {
      const calls = used.get(profile);
      for (const unit of units) {
        if (unit.methods.some(name => calls?.has('extension' + name))) needed.add(unit.id);
        else omitted.push(unit.id);
      }
    }
    const music = used.get('amos-music');
    for (const unit of core) {
      if (unit.musicMethods?.some(method => music?.has(method))) needed.add(unit.id);
    }
    // Set iteration visits dependencies added during traversal, once each.
    for (const id of needed) {
      for (const dependency of dependencies.get(id) || []) needed.add(dependency);
    }
    for (const unit of core) if (!needed.has(unit.id)) omitted.push(unit.id);
    return omitted;
  }
  return { add, minimalOmissions, features: () => [...used.keys()].sort() };
}

module.exports = { coreFeature, amcafEnabled, amcafDefinitions, inventory };
