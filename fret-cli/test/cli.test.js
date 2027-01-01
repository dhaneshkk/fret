// Tests for fretcli without Electron: `node --test test/` (npm test) in fret-cli.
// The realizability tests run only when kind2 (with z3) is on PATH.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const { src } = require('../lib/setup');
const { readRequirementsFile, variableCompletion } = require(path.join(src, 'model/requirementsImport/readRequirementsFile.js'));
const { dbDirFromArgv } = require(path.join(src, 'app/cli/dbFromArgv.js'));

const BIN = path.join(__dirname, '..', 'bin', 'fretcli.js');
const FIX = path.join(__dirname, 'fixtures');
const LIQUID = path.join(__dirname, '..', '..', 'caseStudies', 'LiquidMixer', 'LM_reqts_and_vars.json');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'fretcli-'));

// Each call gets its own HOME, so a test can check nothing is written outside --db.
function fretcli(args, home = tmp()) {
  const r = spawnSync(process.execPath, [BIN, ...args], { encoding: 'utf8', env: { ...process.env, HOME: home }, timeout: 600000 });
  return { code: r.status, out: r.stdout, err: r.stderr, home };
}
const hasKind2 = spawnSync('kind2', ['--version']).status === 0 && spawnSync('z3', ['-version']).status === 0;

test('--db is read from the global options only', () => {
  assert.strictEqual(dbDirFromArgv(['--db', 'x', 'list']), 'x');
  assert.strictEqual(dbDirFromArgv(['--debug', '--db=y', 'import', 'f']), 'y');
  assert.strictEqual(dbDirFromArgv(['import', '--db', 'z']), undefined, 'a command argument is not the global option');
  assert.strictEqual(dbDirFromArgv([]), undefined);
});

test('variables count as mapped by the same rule as the FRET editor', () => {
  assert.deepStrictEqual(variableCompletion('Input', 'boolean'), { completed: true, smvCompleted: true, r2u2Completed: true });
  assert.deepStrictEqual(variableCompletion('Output', 'double'), { completed: true, smvCompleted: false, r2u2Completed: true });
  assert.deepStrictEqual(variableCompletion('Output', ''), { completed: false, smvCompleted: false, r2u2Completed: false });
  assert.deepStrictEqual(variableCompletion('Function', ''), { completed: true, smvCompleted: true, r2u2Completed: false });
});

test('a file is read whole: plain FRETish, hand-written JSON and FRET export', () => {
  const text = readRequirementsFile(fs.readFileSync(path.join(FIX, 'camera-guard.fretish'), 'utf8'), 'camera-guard.fretish', 'Safety');
  assert.deepStrictEqual(text.errors, []);
  assert.deepStrictEqual(text.requirements.map(r => r.reqid), ['CG-1', 'CG-3', 'R3'], 'IDs as written, else numbered');
  assert.ok(text.requirements.every(r => r.project === 'Safety' && r.semantics.ftInfAUExpanded && r._id));
  const json = readRequirementsFile(fs.readFileSync(path.join(FIX, 'camera-guard.json'), 'utf8'), 'camera-guard.json', 'Safety');
  assert.deepStrictEqual(json.errors, []);
  assert.strictEqual(json.types.length, 6);
  assert.deepStrictEqual(json.types.find(t => t.variable_name === 'alarm'),
    { _id: 'Safetycamera_guardalarm', project: 'Safety', component_name: 'camera_guard', variable_name: 'alarm', idType: 'Output', dataType: 'boolean', description: '', moduleName: '', completed: true, smvCompleted: true, r2u2Completed: true });
  const exported = readRequirementsFile(fs.readFileSync(LIQUID, 'utf8'), 'LM.json');
  assert.strictEqual(exported.requirements.length, 12);
  assert.ok(exported.variables.length > 0 && exported.types.length === 0, 'exported variables are kept as they are');
  const original = JSON.parse(fs.readFileSync(LIQUID, 'utf8')).requirements[0];
  assert.deepStrictEqual(exported.requirements[0].semantics, original.semantics, 'exported semantics are not recompiled');
});

test('every problem in a file is reported at once', () => {
  const bad = readRequirementsFile(JSON.stringify({ requirements: [
    { reqid: 'A', fulltext: 'the sw shall always satisfy x' },
    { reqid: 'A', fulltext: 'the sw shall always satisfy y' },
    { reqid: 'B', fulltext: 'the camera guard must alarm' },
    { fulltext: 'the sw shall always satisfy z' },
  ], variables: [
    { component_name: 'sw', variable_name: 'x', idType: 'Input' },
    { component_name: 'sw', variable_name: 'm', idType: 'Mode' },
  ] }), 'f.json', 'P');
  assert.strictEqual(bad.errors.length, 5, bad.errors.join('\n'));
  assert.match(bad.errors.join('\n'), /A: appears twice/);
  assert.match(bad.errors.join('\n'), /B: not valid FRETish/);
  assert.match(bad.errors.join('\n'), /no reqid/);
  assert.match(bad.errors.join('\n'), /x: dataType must be one of/);
  assert.match(bad.errors.join('\n'), /m: idType must be one of Input, Output, Function/);
  assert.match(readRequirementsFile('{"requirements": [{"reqid": "A", "fulltext": "sw shall always satisfy x"}]}', 'f.json').errors[0], /no project/);
  assert.match(readRequirementsFile('{not json', 'f.json', 'P').errors[0], /cannot read f.json/);
});

test('formalize and import --dry-run write nothing anywhere', () => {
  const f = fretcli(['formalize', 'sw shall within 5 ticks satisfy x']);
  assert.strictEqual(f.code, 0);
  assert.strictEqual(f.out.trim(), '(F[0,5] x)');
  const d = fretcli(['import', '--dry-run', '--json', '--project', 'Safety', path.join(FIX, 'camera-guard.fretish')], f.home);
  assert.strictEqual(d.code, 0, d.err);
  const j = JSON.parse(d.out);
  assert.strictEqual(j.valid, true);
  assert.deepStrictEqual(j.requirements.map(r => r.reqid), ['CG-1', 'CG-3', 'R3']);
  assert.deepStrictEqual(fs.readdirSync(f.home), [], 'no database or analysis folder in HOME');
});

test('an invalid file imports nothing and exits 1', () => {
  const db = tmp();
  const r = fretcli(['--db', db, 'import', '--project', 'Safety', path.join(FIX, 'invalid.fretish')]);
  assert.strictEqual(r.code, 1);
  assert.match(r.err, /nothing imported; fix these first:\s+BAD-1: not valid FRETish/);
  const l = fretcli(['--db', db, 'list']);
  assert.match(l.out, /List of projects \(0\)/);
});

test('FRET\'s own export imports with its variable types, once', () => {
  const db = tmp();
  const r = fretcli(['--db', db, 'import', '--json', LIQUID]);
  assert.strictEqual(r.code, 0, r.err);
  assert.deepStrictEqual(JSON.parse(r.out).components, [{ project: 'Liquid_mixer', component: 'liquid_mixer', variables: 12, incomplete: [] }]);
  assert.match(fretcli(['--db', db, 'list', 'Liquid_mixer']).out, /\|-- liquid_mixer/);
  const again = fretcli(['--db', db, 'import', LIQUID]);
  assert.strictEqual(again.code, 1);
  assert.match(again.err, /already in the database: Liquid_mixer:LM-0/);
  assert.deepStrictEqual(fs.readdirSync(r.home), [], 'nothing outside --db');
});

test('hand-written types make a component ready for realizability', () => {
  const db = tmp();
  const r = fretcli(['--db', db, 'import', '--project', 'Safety', '--json', path.join(FIX, 'camera-guard.json')]);
  assert.strictEqual(r.code, 0, r.err);
  assert.deepStrictEqual(JSON.parse(r.out), { imported: 3, projects: ['Safety'], components: [{ project: 'Safety', component: 'camera_guard', variables: 6, incomplete: [] }], unusedVariableTypes: [] });
});

test('realizability: the case study\'s documented conflict, LM001 and LM009', { skip: !hasKind2 && 'kind2 and z3 are not on PATH' }, () => {
  const db = tmp();
  assert.strictEqual(fretcli(['--db', db, 'import', LIQUID]).code, 0);
  const r = fretcli(['--db', db, 'realizability', '--solver', 'kind2', '--diagnose', '--timeout', '120', 'Liquid_mixer', 'liquid_mixer']);
  assert.strictEqual(r.code, 0, r.err);
  assert.match(r.out, /Result: UNREALIZABLE/);
  assert.match(r.out, /Conflict 1 │ \[ 'LM001', 'LM009' \]/);
  assert.deepStrictEqual(fs.readdirSync(db).sort(), ['fret-analysis', 'fret-db', 'model-db'], 'analysis files inside --db');
});

test('realizability: a hand-written spec\'s conflict is found, and its realizable part is not blamed', { skip: !hasKind2 && 'kind2 and z3 are not on PATH' }, () => {
  const db = tmp();
  assert.strictEqual(fretcli(['--db', db, 'import', '--project', 'Safety', path.join(FIX, 'camera-guard.json')]).code, 0);
  const r = fretcli(['--db', db, 'realizability', '--solver', 'kind2', '--diagnose', '--json', '--timeout', '60', 'Safety', 'camera_guard']);
  assert.strictEqual(r.code, 0, r.err);
  const c = JSON.parse(r.out).systemComponents[0].compositional;
  assert.strictEqual(c.result, 'UNREALIZABLE');
  const byResult = Object.fromEntries(c.connectedComponents.map(cc => [cc.result, cc]));
  // FRET's diagnosis names requirements without '-' (CG-1 -> CG1), as in its case studies
  assert.deepStrictEqual(byResult.UNREALIZABLE.diagnosisReport.Conflicts, [{ Conflict: ['CG1', 'CG2'] }]);
  assert.ok(byResult.REALIZABLE, 'CG-3 (the offline notice) stands alone and is realizable');
});
