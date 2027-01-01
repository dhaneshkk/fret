// Copyright © 2025, United States Government, as represented by the Administrator of the National Aeronautics and Space Administration. All rights reserved.
// 
// The “FRET : Formal Requirements Elicitation Tool - Version 3.0” software is licensed under the Apache License, Version 2.0 (the "License"); you may not use this file except in compliance with the License. You may obtain a copy of the License at http://www.apache.org/licenses/LICENSE-2.0. 
// 
// Unless required by applicable law or agreed to in writing, software distributed under the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied. See the License for the specific language governing permissions and limitations under the License.

// Lets FRET's own sources (fret-electron) run in plain Node: Babel compiles them as they
// load, their packages come from fret-cli/node_modules, and their webpack-style template
// requires are handled here. Used by bin/fretcli.js and the tests.
const path = require('path');
const Module = require('module');

const here = path.resolve(__dirname, '..');   // fret-cli
const src = path.resolve(here, '..', 'fret-electron');

// FRET's sources resolve their packages from here, whether or not fret-electron has its
// own node_modules (the GUI install, which takes precedence when present).
process.env.NODE_PATH = [path.join(here, 'node_modules'), process.env.NODE_PATH].filter(Boolean).join(path.delimiter);
Module._initPaths();

// FRET's templates are required the webpack way, `require('ejs-compiled-loader!./T.ejs')`.
// Do what that loader does: resolve the template, and compile it to a render function.
const fs = require('fs');
const LOADER = 'ejs-compiled-loader!';
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  if (typeof request === 'string' && request.startsWith(LOADER)) {
    return path.resolve(path.dirname(parent.filename), request.slice(LOADER.length));
  }
  return resolve.call(this, request, parent, ...rest);
};
// The templates use the old EJS directive `<%- include ./path %>`, with paths relative to
// fret-electron, which the loader inlined at build time; inline them the same way.
function inlineIncludes(source, seen) {
  return source.replace(/<%-\s*include\s+([^\s%]+)\s*%>/g, (_, rel) => {
    const file = path.resolve(src, rel);
    if (seen.includes(file)) throw new Error('template includes itself: ' + file);
    return inlineIncludes(fs.readFileSync(file, 'utf8'), [...seen, file]);
  });
}
Module._extensions['.ejs'] = (module, filename) => {
  const ejs = require('ejs');
  module.exports = ejs.compile(inlineIncludes(fs.readFileSync(filename, 'utf8'), [filename]));
};

require('@babel/register')({
  babelrc: false,
  configFile: false,
  presets: [[require.resolve('@babel/preset-env'), { targets: { node: 'current' } }]],
  only: [file => file.startsWith(src + path.sep) && !file.includes(path.sep + 'node_modules' + path.sep)],
  cache: true,
});


module.exports = { src };
