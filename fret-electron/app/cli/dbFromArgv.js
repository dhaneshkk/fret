// Copyright © 2025, United States Government, as represented by the Administrator of the National Aeronautics and Space Administration. All rights reserved.
// 
// The “FRET : Formal Requirements Elicitation Tool - Version 3.0” software is licensed under the Apache License, Version 2.0 (the "License"); you may not use this file except in compliance with the License. You may obtain a copy of the License at http://www.apache.org/licenses/LICENSE-2.0. 
// 
// Unless required by applicable law or agreed to in writing, software distributed under the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied. See the License for the specific language governing permissions and limitations under the License.

// `fretcli --db <dir>`: imported first in fretCLI.js, because model/fretDB.js opens the
// databases as soon as it is loaded, before commander parses the arguments. Only the
// global options before the command are read, so a command's own arguments are never
// taken for it.
const path = require('path');

function dbDirFromArgv(argv) {
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--db') return argv[i + 1];
    if (a.startsWith('--db=')) return a.slice('--db='.length);
    if (!a.startsWith('-')) return undefined;   // the command: global options end here
  }
  return undefined;
}

const dir = dbDirFromArgv(process.argv.slice(2));
if (dir) {
  process.env.FRET_LEVEL_DB = path.join(path.resolve(dir), 'fret-db');
  process.env.FRET_MODEL_DB = path.join(path.resolve(dir), 'model-db');
  process.env.FRET_ANALYSIS_DIR = path.join(path.resolve(dir), 'fret-analysis');
}

module.exports = { dbDirFromArgv };
