// The token radar's entry point: one sealed snapshot in, one ranked board out.
//
// The program reads the snapshot from /input/snapshot.json (or --input
// <file|dir>), fits the valuation model in lib/model.ts to the snapshot's own
// trading comparables, scores every pre-token protocol the board ranks, and
// writes the result to /output (or --output / MAKEFUN_OUTPUT_DIR):
//
//   board.json      the ranked board, one row per scored protocol
//   data.js         the same board, compact, for the dashboard to read
//   dashboard/      the static page that renders the board
//   screenshots/    three views of the dashboard
//   dossier.json    the summary the judge reads, built by the vendored library
//
// The run is deterministic: the same snapshot always produces the same bytes.
// No network, no clock, no randomness anywhere in the program.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, fitValuation, launchOddsTable, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

/** The scorer's own caps (reference/gate.json): the text cap shapes the bytes, the rest refuse. */
const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

/** --name <value> out of the arguments, or the fallback. */
function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const withEquals = process.argv.find((a) => a.startsWith(`--${name}=`));
  return withEquals === undefined ? fallback : withEquals.slice(name.length + 3);
}

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`token radar: no snapshot at ${inputFile}: pass --input <snapshot.json|directory> or mount the sealed /input\n`);
  process.exit(2);
}
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));

// The model fits itself to this snapshot: the coefficients, the two held-out
// tests and the launch odds are all computed here, from these protocols only.
const { beta, report } = fitValuation(snapshot);
const odds = launchOddsTable(snapshot);
const { board, radar } = buildRadar(snapshot, beta, report, odds);
const issue = boardIssue(board, snapshot);
if (issue !== null) {
  process.stderr.write(`token radar: the model wrote a board the gate refuses: ${issue}\n`);
  process.exit(1);
}

const top5 = board
  .slice(0, 5)
  .map((r) => `#${r.rank} ${r.slug} $${r.implied_value_usd.toLocaleString('en-US')}`)
  .join(', ');

// --check: print the validation numbers and the board's shape, then stop
// without writing anything. A fast pass for judging the model before a run.
if (process.argv.includes('--check')) {
  process.stdout.write(
    `token radar check: ${snapshot.protocols.length} protocols, ${snapshot.watchlist.length} on the watchlist, ${board.length} rows\n` +
      `token radar check: fit on ${report.n_comps} comparables, beta [${report.beta.map((b) => b.toFixed(4)).join(', ')}]\n` +
      `token radar check: walk-forward R2 ${report.walk_forward.r2.toFixed(3)} (median APE ${(report.walk_forward.median_ape * 100).toFixed(1)}%, n=${report.walk_forward.n_test}), leave-one-out R2 ${report.leave_one_out.r2.toFixed(3)} (median APE ${(report.leave_one_out.median_ape * 100).toFixed(1)}%)\n` +
      `token radar check: starter flat 0.25 — walk-forward R2 ${report.starter_walk_forward_r2.toFixed(3)}, leave-one-out R2 ${report.starter_leave_one_out_r2.toFixed(3)}\n` +
      `token radar check: dropped terms: ${report.dropped_terms.join(', ')}\n` +
      `token radar check: board ${board.length} rows (${radar.early_size} early), ${radar.live_size} live, ${radar.excluded_size} excluded, ${radar.total_accounted} of ${snapshot.protocols.length} accounted\n` +
      `token radar check: top 5: ${top5}\n`,
  );
  process.exit(0);
}

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
writeFileSync(join(out, 'data.js'), dataScript(radar));

/** Copy one directory's regular files into `to`, skipping names that start with a dot. */
function copyFiles(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    if (!statSync(path).isFile()) continue;
    copyFileSync(path, join(to, name));
    copied.push(name);
  }
  return copied;
}

const dashboardFiles = copyFiles(join(here, 'dashboard'), join(out, 'dashboard'));
const shots = copyFiles(join(here, 'screenshots'), join(out, 'screenshots'));
if (shots.length < 3) {
  process.stderr.write(`token radar: screenshots/ holds ${shots.length} image${shots.length === 1 ? '' : 's'}: hand in 3, the board, a detail view and a filtered view\n`);
  process.exit(1);
}
for (const name of shots) {
  if (!IMAGE_NAME.test(name)) {
    process.stderr.write(`token radar: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters\n`);
    process.exit(1);
  }
}

// The dossier is written last: the scorer rebuilds it from this /output and compares bytes.
writeFileSync(join(out, 'dossier.json'), buildDossier(out, { text_max_bytes: TEXT_MAX_BYTES, screenshots: SCREENSHOT_CAPS, dashboard: { max_files: 400, max_bytes: 4_194_304 } }));

process.stdout.write(
  `token radar: ${snapshot.protocols.length} protocols, ${snapshot.watchlist.length} on the watchlist, ${board.length} rows scored (${radar.early_size} early, ${radar.live_size} live set aside, ${radar.excluded_size} excluded)\n` +
    `token radar: fit on ${report.n_comps} comparables, beta [${report.beta.map((b) => b.toFixed(4)).join(', ')}], walk-forward R2 ${report.walk_forward.r2.toFixed(3)} (median APE ${(report.walk_forward.median_ape * 100).toFixed(1)}%), leave-one-out R2 ${report.leave_one_out.r2.toFixed(3)} (median APE ${(report.leave_one_out.median_ape * 100).toFixed(1)}%)\n` +
    `token radar: top 5: ${top5}\n` +
    `token radar: wrote ${join(out, 'board.json')}, ${join(out, 'data.js')}, ${join(out, 'dashboard')} (${dashboardFiles.length} files), ${join(out, 'screenshots')} (${shots.length} images) and ${join(out, 'dossier.json')}\n`,
);
