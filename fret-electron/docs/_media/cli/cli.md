# FRET Command Line Interface (CLI)

The FRET CLI was created to provide means of access to FRET features using a command-line application. The following features are available:

1. See list of projects in the database and system components in a specified project.
1. Import requirements, and the types of their variables, from a file (FRET's JSON export, the same JSON written by hand, or plain FRETish), without the GUI.
2. Perform realizability checking of a system component and diagnosis of unrealizable components. All of the configuration options that are available in FRET area also available for use here (e.g. compositional realizability checking, engine options, saving reports).
3. Output the metric temporal logic formula of choice, for a valid FRETish input.

> [!NOTE]
> In order to use the realizability checking feature, additional installation of dependencies is required. See the [realizability checking manual](../exports/realizabilityManual.md#dependencies) for further details.

## Usage

Users have full access to the CLI using the following command under `fret/fret-electron`:

```
npm run start-cli
```

Some commands provide additional options (for example `-l` in `formalize` command). To pass these options to the the CLI app, instead of node, the command above must be slightly adjusted to

```
npm run start-cli --
```

> [!TIP]
> To run the CLI without installing the GUI (no Electron), use the package in [`fret-cli`](../../../../fret-cli/README.md).

> [!TIP]
> In order to minimize the required command's length, we recommend using the provided `sh` script under `fret/tools/Scripts/cli/fretcli`. Further modification of the script is required before it can be used. See the [script content](../../../../tools/Scripts/cli/fretcli) for further details.


The main list of commands are shown below.

```
fret/fret-electron$ npm run start-cli

Usage: fretcli [options] [command]

FRET Command Line Interface

Options:
  --debug                                        enable debugging output
  --db <dir>                                     use the FRET databases in <dir> (created if missing) instead of ~/Documents/fret-db and model-db; must come before the command
  -h, --help                                     display help for command

Commands:
  list [project]                                 show list of projects, or system components of [project]
  import [options] <file>                        import requirements (and variable types) from a file
  realizability [options] <project> <component>  check realizability of a system component in the given project
  formalize [options] <fretish>                  returns specified formalization for valid FRETish sentences
  help [command]                                 display help for command
```


## Separate databases

`--db <dir>`, given before the command, keeps everything a run writes in `<dir>`: the requirements (`fret-db`), the variables (`model-db`) and the analysis files (`fret-analysis`). Without it, the CLI uses the same databases as the GUI, under `~/Documents`. The environment variables `FRET_LEVEL_DB`, `FRET_MODEL_DB` and `FRET_ANALYSIS_DIR` set the three paths one by one; a path that does not exist yet is created.

## Importing requirements

```
fret/fret-electron$ npm run --silent start-cli -- --db ./run import --project Safety camera-guard.json
Imported 3 requirement(s) into Safety.
  Safety:camera_guard: 6 variable(s), all mapped, ready for realizability
```

- `import` reads FRET's own JSON export (the GUI's export of requirements and variables), the same JSON written by hand, or a text file of FRETish requirements, one `ID: sentence` per line (`#` starts a comment).
- Nothing is written unless the whole file is valid: every parse error, duplicate and bad variable type is reported at once, with exit code 1. Requirements already in the database (same project and requirement ID) are refused.
- Hand-written variables set the `idType` (`Input`, `Output` or `Function`) and, for Input and Output, the `dataType` of the variables FRET derives from the requirements, by the same rule as the variable editor.
- `--project <name>` is the project for requirements and variables that do not name one; `--dry-run` only checks the file and prints each formula; `--json` prints the result as JSON.

## Realizability checking
A detailed list of commands and options for the `realizability` command are shown below.

```
fret/fret-electron$ npm run start-cli help realizability

Usage: fretcli realizability [options] <project> <component>

check realizability of a system component in the given project

Arguments:
  project              target project
  component            target system component

Options:
  --solver [solver]    specify solver engine (kind2 or jkind). If unspecified, the first detected solver will be used
  --timeout [integer]  specify timeout (seconds) (default: 900)
  --diagnose           diagnose unrealizable requirements
  --json [file]        print results in JSON format in console or [file]
  -h, --help           display help for command
```

An example run of the `realizability` command is shown below (the `--silent` option is used to supress output related to NodeJS).

```
fret/fret-electron$ npm run --silent start-cli -- realizability --solver jkind --diagnose --timeout 200 Liquid_mixer liquid_mixer
Checking realizability for Liquid_mixer:liquid_mixer...

Specification is unrealizable.
Diagnosing unrealizable connected component: cc2 ...
Result: UNREALIZABLE
Number of connected components (cc): 6
┌─────────┬────────────────┬──────────┐
│ (index) │     Result     │   Time   │
├─────────┼────────────────┼──────────┤
│   cc0   │  'REALIZABLE'  │ '0.659s' │
│   cc1   │  'REALIZABLE'  │ '0.81s'  │
│   cc2   │ 'UNREALIZABLE' │ '0.609s' │
│   cc3   │  'REALIZABLE'  │ '0.998s' │
│   cc4   │  'REALIZABLE'  │ '0.904s' │
│   cc5   │  'REALIZABLE'  │ '1.058s' │
└─────────┴────────────────┴──────────┘

Diagnosis results for connected component cc2:
┌────────────┬──────────────────────┐
│  (index)   │     Requirements     │
├────────────┼──────────────────────┤
│ Conflict 1 │ [ 'LM001', 'LM009' ] │
└────────────┴──────────────────────┘
```

## Generating formalizations
A detailed list of commands and options for the `formalize` command are shown below. The available `-l, --logic` values have the following meaning:

- `ft-inf`: Pure Future-time Metric Temporal Logic (Infinite Trace)
- `ft-fin`: Pure Future-time Metric Temporal Logic (Finite Trace)
- `pt`: Pure Past-time Metric Temporal Logic

```
fret/fret-electron$ npm run start-cli help formalize

Usage: fretcli formalize [options] <fretish>

returns specified formalization for valid FRETish sentences

Arguments:
  fretish                    FRETish sentence in single quotes (example: 'sw shall satisfy x')

Options:
  -l, --logic <value>        Formula logic (choices: "ft-inf", "ft-fin", "pt")
  -lang, --language <value>  Language for past-time (choices: "smv", "lustre")
  -h, --help                 display help for command
```

An example run using the `formalize` command can be seen below.

```
fret/fret-electron$ npm run --silent start-cli -- formalize -l ft-fin 'sw shall within 500 ticks satisfy x'

((F[0,500] x) | (F[0,499] LAST))

```

[Back to FRET home page](../userManual.md)

[Back to the FRET README](../../../../README.md)
