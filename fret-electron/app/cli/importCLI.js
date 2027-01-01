// Copyright © 2025, United States Government, as represented by the Administrator of the National Aeronautics and Space Administration. All rights reserved.
//
// The “FRET : Formal Requirements Elicitation Tool - Version 3.0” software is licensed under the Apache License, Version 2.0 (the "License"); you may not use this file except in compliance with the License. You may obtain a copy of the License at http://www.apache.org/licenses/LICENSE-2.0.
//
// Unless required by applicable law or agreed to in writing, software distributed under the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied. See the License for the specific language governing permissions and limitations under the License.

// `fretcli import <file>`: load requirements (and variable types) into FRET's database
// without the GUI, so `list` and `realizability` can run on them from a script.
// Nothing is written unless the whole file is valid.

const fs = require('fs');
import { printProgramError, printToConsole } from './cliUtils';
const { readRequirementsFile } = require('../../model/requirementsImport/readRequirementsFile');

// Opened only for a real import: --dry-run touches no database.
let leveldbDB, modelDB, importRequirements, importVariables;
function openDatabases() {
  ({ leveldbDB, modelDB } = require('../../model/fretDB'));
  ({ importRequirements, importVariables } = require('../../model/requirementsImport/convertAndImportRequirements_main'));
}

export { importCLI };

// fretDB.js creates FRET_PROJECTS when it loads, without waiting; on a fresh database
// a fast import could read it before it exists.
async function projectsDoc() {
  for (let i = 0; i < 50; i++) {
    try {
      return await leveldbDB.get('FRET_PROJECTS');
    } catch (err) {
      if (err.status !== 404) throw err;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
  }
  try {
    await leveldbDB.put({ _id: 'FRET_PROJECTS', names: [] });
  } catch (err) {
    if (err.status !== 409) throw err;
  }
  return leveldbDB.get('FRET_PROJECTS');
}

async function existingRequirements() {
  const all = await leveldbDB.allDocs({ include_docs: true });
  return all.rows.map(r => r.doc).filter(d => d && d.reqid !== undefined);
}

// Per component: how many variables it has, and which are not yet mapped (realizability
// needs every one of them mapped).
async function componentSummary(projects) {
  const all = await modelDB.allDocs({ include_docs: true });
  const byComponent = {};
  all.rows.map(r => r.doc).filter(v => v && v.modeldoc === false && projects.includes(v.project)).forEach(v => {
    const key = v.project + ':' + v.component_name;
    byComponent[key] = byComponent[key] || { project: v.project, component: v.component_name, variables: 0, incomplete: [] };
    byComponent[key].variables += 1;
    if (!v.completed) byComponent[key].incomplete.push(v.variable_name);
  });
  return Object.values(byComponent).sort((a, b) => (a.project + a.component).localeCompare(b.project + b.component));
}

async function importCLI(file, options) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (err) {
    printProgramError(new Error('cannot read ' + file + ': ' + err.message));
    return;
  }
  const parsed = readRequirementsFile(text, file, options.project);
  if (parsed.errors.length) {
    printProgramError(new Error('nothing imported; fix these first:\n  ' + parsed.errors.join('\n  ')));
    return;
  }

  if (options.dryRun) {
    const out = parsed.requirements.map(r => ({ reqid: r.reqid, project: r.project, component: r.semantics.component_name, ft: r.semantics.ftInfAUExpanded }));
    if (options.json) {
      console.log(JSON.stringify({ valid: true, requirements: out, variableTypes: parsed.types.length }, undefined, 2));
    } else {
      out.forEach(r => console.log(r.reqid + ' (' + r.project + ':' + r.component + '): ' + r.ft));
      console.log('\n' + out.length + ' requirement(s) are valid FRETish; nothing was written (--dry-run).');
    }
    return;
  }

  openDatabases();
  const projDoc = await projectsDoc();
  const existing = await existingRequirements();
  const clash = parsed.requirements.filter(r => existing.some(e => e._id === r._id || (e.project === r.project && e.reqid === r.reqid)));
  if (clash.length) {
    printProgramError(new Error('nothing imported; already in the database: ' + clash.map(r => r.project + ':' + r.reqid).join(', ')));
    return;
  }

  const results = await importRequirements(parsed.requirements, [...(projDoc.names || [])]);
  const failed = (results || []).filter(r => r && r.error);
  if (failed.length || (results || []).length !== parsed.requirements.length) {
    printProgramError(new Error('the database refused ' + (failed.length || 'some') + ' requirement(s): ' + failed.map(r => r.id + ' ' + r.message).join(', ')));
    return;
  }
  if (parsed.variables.length) {
    await importVariables(parsed.variables);
  }

  // Set the types a hand-written file gave, on the variables FRET derived from the requirements.
  const unused = [];
  for (const t of parsed.types) {
    let doc;
    try {
      doc = await modelDB.get(t._id);
    } catch (err) {
      if (err.status === 404) { unused.push(t.component_name + '.' + t.variable_name); continue; }
      throw err;
    }
    await modelDB.put({ ...doc, ...t, _rev: doc._rev });
  }

  const projects = [...new Set(parsed.requirements.map(r => r.project))];
  const components = await componentSummary(projects);
  if (options.json) {
    console.log(JSON.stringify({ imported: parsed.requirements.length, projects, components, unusedVariableTypes: unused }, undefined, 2));
  } else {
    printToConsole(null, 'Imported ' + parsed.requirements.length + ' requirement(s) into ' + projects.join(', ') + '.');
    components.forEach(c => {
      const state = c.incomplete.length ? c.incomplete.length + ' not mapped yet: ' + c.incomplete.join(', ') : 'all mapped, ready for realizability';
      printToConsole(null, '  ' + c.project + ':' + c.component + ': ' + c.variables + ' variable(s), ' + state);
    });
    if (unused.length) {
      printToConsole(null, '  ignored types for variables no requirement uses: ' + unused.join(', '));
    }
  }
}
