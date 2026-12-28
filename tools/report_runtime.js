/* jshint esversion: 6 */
'use strict';

const fs = require('node:fs');
const Transpiler = require('../lib/Transpiler');
const { parseMappings } = require('../lib/ExtensionProfiles');
const { loadAssets, linkedTargets } = require('./build_game_page');

function report(args) {
  const mappings = [];
  let input, programs;
  const usage = 'Usage: node tools/report_runtime.js input.AMOS [--extension SLOT=LIBRARY] [--programs programs.json]';
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--extension' || arg === '--programs') {
      const value = args[++i];
      if (!value || value.startsWith('--')) throw Error(usage);
      if (arg === '--extension') mappings.push(value);
      else programs = value;
    } else if (input || arg.startsWith('-')) throw Error(usage);
    else input = arg;
  }
  if (!input) throw Error(usage);
  const compiler = new Transpiler(fs.readFileSync(input), { extensions: parseMappings(mappings) });
  return compiler.runtimeReport(linkedTargets(loadAssets(programs)));
}

if (require.main === module) {
  try { console.log(JSON.stringify(report(process.argv.slice(2)), null, 2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
module.exports = report;
