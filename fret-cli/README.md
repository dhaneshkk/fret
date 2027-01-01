# fretcli without Electron

FRET's command line interface (`list`, `import`, `formalize`, `realizability`) as a small
Node package. It runs FRET's own CLI sources in `fret-electron/app/cli`, so it needs no
webpack build and no GUI install: no Electron, and about 250 packages instead of about 3,100.

```sh
cd fret-cli
npm install
npm link            # optional: puts `fretcli` on PATH
```

Node 18 or newer. `realizability` also needs a solver on PATH, as in the GUI: Kind2 or
JKind (with `jrealizability`), plus Z3. See the
[realizability manual](../fret-electron/docs/_media/exports/realizabilityManual.md#dependencies).

## From a script, without the GUI

```sh
# check a file of FRETish requirements, writing nothing
fretcli import --dry-run --project Safety requirements.fretish

# import into a database of its own, then check realizability
fretcli --db ./fret-run import --project Safety camera-guard.json
fretcli --db ./fret-run realizability --solver kind2 --diagnose --json Safety camera_guard
```

- `--db <dir>` (before the command) keeps everything in `<dir>`: `fret-db`, `model-db` and
  the analysis files in `fret-analysis`. Without it FRET uses `~/Documents`, as the GUI does.
- `import` reads FRET's own JSON export, the same JSON written by hand, or plain FRETish
  text, one `ID: sentence` per line. Nothing is written unless the whole file is valid:
  every parse error, duplicate and bad variable type is reported at once, with exit code 1.
  Requirements already in the database (same project and `reqid`) are refused.
- A hand-written JSON file can type the variables FRET derives from the requirements, so
  a component is ready for `realizability` without the variable editor:

  ```json
  {
    "requirements": [
      { "reqid": "CG-1", "fulltext": "when in_red_zone & !helmet the camera_guard shall immediately satisfy alarm" }
    ],
    "variables": [
      { "component_name": "camera_guard", "variable_name": "in_red_zone", "idType": "Input", "dataType": "boolean" },
      { "component_name": "camera_guard", "variable_name": "helmet", "idType": "Input", "dataType": "boolean" },
      { "component_name": "camera_guard", "variable_name": "alarm", "idType": "Output", "dataType": "boolean" }
    ]
  }
  ```

  `idType` is `Input`, `Output` or `Function`; Input and Output need a `dataType`
  (`boolean`, `integer`, `unsigned integer`, `single`, `double`). Mode and Internal
  variables need a mode requirement or a Lustre assignment, so set those in FRET.
- `import --json` and `realizability --json` print machine-readable results.
- FRET's diagnosis names requirements without `-` (`CG-1` is reported as `CG1`), as in its
  case studies.

## Tests

```sh
npm test
```

The two realizability tests run when `kind2` and `z3` are on PATH, and are skipped otherwise.
