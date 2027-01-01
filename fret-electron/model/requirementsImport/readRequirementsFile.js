// Copyright © 2025, United States Government, as represented by the Administrator of the National Aeronautics and Space Administration. All rights reserved.
// 
// The “FRET : Formal Requirements Elicitation Tool - Version 3.0” software is licensed under the Apache License, Version 2.0 (the "License"); you may not use this file except in compliance with the License. You may obtain a copy of the License at http://www.apache.org/licenses/LICENSE-2.0. 
// 
// Unless required by applicable law or agreed to in writing, software distributed under the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied. See the License for the specific language governing permissions and limitations under the License.

// Reads a requirements file for `fretcli import` and turns it into the documents FRET
// stores. No database access here, so it can be tested on its own.
//
// Accepted files:
//  * FRET's own export (.json): an array of requirements, an array of variables, or
//    {requirements, variables}. Exported semantics are kept as they are.
//  * The same shapes written by hand: a requirement needs only `reqid` and `fulltext`
//    (FRETish); its semantics are compiled here, as the FRET editor does. A variable needs
//    `component_name`, `variable_name`, `idType` and, for Input and Output, `dataType`.
//  * Plain FRETish text (any other extension): one requirement per line, written
//    `ID: sentence` or just `sentence` (numbered R1, R2, ...). Empty lines and lines
//    starting with # are skipped.

const FretSemantics = require('../../app/parser/FretSemantics');
const { v1: uuidv1 } = require('uuid');

// Variable types a file may set. Mode and Internal need a mode requirement or a Lustre
// assignment that FRET's variable editor parses, so they are set in FRET itself.
const SETTABLE_TYPES = ['Input', 'Output', 'Function'];
const DATA_TYPES = ['boolean', 'integer', 'unsigned integer', 'single', 'double'];

// When FRET counts a variable as fully mapped, as updateVariable_noNewVariables in
// FretModel.js decides it for the types a file may set.
function variableCompletion(idType, dataType) {
  let completed = false, smvCompleted = false, r2u2Completed = false;
  if (idType === 'Input' || idType === 'Output') {
    if (dataType) {
      completed = true;
      if (dataType === 'boolean') {
        smvCompleted = true;
        r2u2Completed = true;
      } else if (dataType === 'integer' || dataType === 'double') {
        r2u2Completed = true;
      }
    }
  } else if (idType === 'Function') {
    completed = true;
    smvCompleted = true;
  }
  return { completed, smvCompleted, r2u2Completed };
}

function compileFretish(text) {
  try {
    const result = FretSemantics.compile(text);
    if (result.parseErrors) {
      return { error: String(result.parseErrors).trim() };
    }
    if (!result.collectedSemantics) {
      return { error: 'no semantics produced' };
    }
    return { semantics: result.collectedSemantics };
  } catch (err) {
    return { error: String(err && err.message ? err.message : err) };
  }
}

function parseText(text) {
  const reqs = [];
  let n = 0;
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    n += 1;
    const m = line.match(/^([A-Za-z0-9_.\-]+)\s*:\s+(.+)$/);
    reqs.push(m ? { reqid: m[1], fulltext: m[2], line: i + 1 } : { reqid: 'R' + n, fulltext: line, line: i + 1 });
  });
  return { requirements: reqs, variables: [] };
}

function parseJson(text) {
  const data = JSON.parse(text);
  if (Array.isArray(data)) {
    // FRET's export: requirements carry `reqid`; anything else is a variable
    return {
      requirements: data.filter(d => d && Object.prototype.hasOwnProperty.call(d, 'reqid')),
      variables: data.filter(d => d && !Object.prototype.hasOwnProperty.call(d, 'reqid')),
    };
  }
  if (data && typeof data === 'object') {
    return { requirements: data.requirements || [], variables: data.variables || [] };
  }
  throw new Error('expected an array, or an object with "requirements" and "variables"');
}

// -> { requirements: [docs], variables: [exported docs], types: [settings], errors: [strings] }
function readRequirementsFile(text, fileName, defaultProject) {
  const errors = [];
  let parsed;
  try {
    parsed = /\.json$/i.test(fileName || '') ? parseJson(text) : parseText(text);
  } catch (err) {
    return { requirements: [], variables: [], types: [], errors: ['cannot read ' + fileName + ': ' + err.message] };
  }

  const requirements = [];
  const seen = new Set();
  parsed.requirements.forEach((r, i) => {
    const where = r.line ? 'line ' + r.line : 'requirement ' + (i + 1);
    const reqid = String(r.reqid || '').trim();
    const project = r.project || defaultProject;
    const fulltext = String(r.fulltext || '').trim();
    if (!reqid) { errors.push(where + ': no reqid'); return; }
    if (!project) { errors.push(reqid + ': no project (give --project, or "project" in the file)'); return; }
    if (!fulltext) { errors.push(reqid + ': no FRETish text (fulltext)'); return; }
    const key = project + '\u0000' + reqid;
    if (seen.has(key)) { errors.push(reqid + ': appears twice in project ' + project); return; }
    seen.add(key);
    let semantics = r.semantics;
    if (!semantics) {
      const c = compileFretish(fulltext);
      if (c.error) { errors.push(reqid + ': not valid FRETish: ' + c.error); return; }
      semantics = c.semantics;
    }
    requirements.push({
      _id: r._id || uuidv1(),
      reqid,
      parent_reqid: r.parent_reqid || '',
      project,
      rationale: r.rationale || '',
      comments: r.comments || '',
      status: r.status || '',
      fulltext,
      semantics,
      ...(r.template ? { template: r.template } : {}),
      ...(r.input ? { input: r.input } : {}),
    });
  });

  // Exported variable documents (they carry FRET's _id) are stored as they are; a
  // hand-written variable only sets the type of one FRET derives from the requirements.
  const variables = [];
  const types = [];
  parsed.variables.forEach((v, i) => {
    if (v && v._id) { variables.push(v); return; }
    const name = (v && v.variable_name) || '';
    const where = name ? 'variable ' + name : 'variable ' + (i + 1);
    const project = (v && v.project) || defaultProject;
    if (!project || !v.component_name || !name) { errors.push(where + ': needs project, component_name and variable_name'); return; }
    if (!SETTABLE_TYPES.includes(v.idType)) {
      errors.push(where + ': idType must be one of ' + SETTABLE_TYPES.join(', ') + ' (Mode and Internal are set in FRET)');
      return;
    }
    if ((v.idType === 'Input' || v.idType === 'Output') && !DATA_TYPES.includes(v.dataType)) {
      errors.push(where + ': dataType must be one of ' + DATA_TYPES.join(', '));
      return;
    }
    types.push({
      _id: project + v.component_name + name,
      project,
      component_name: v.component_name,
      variable_name: name,
      idType: v.idType,
      dataType: v.dataType || '',
      description: v.description || '',
      moduleName: v.moduleName || '',
      ...variableCompletion(v.idType, v.dataType),
    });
  });

  return { requirements, variables, types, errors };
}

module.exports = { readRequirementsFile, variableCompletion, compileFretish };
