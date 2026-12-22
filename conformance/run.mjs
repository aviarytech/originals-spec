#!/usr/bin/env node
// Runs the cases against one implementation, one process per case file.
//
//   node conformance/run.mjs --adapter <module> [--only T14-025,T7-062] [--files 08-fetch] [--out results.json]
//        [--all] (every failure of a row, not the first four) [--timeout 300] (seconds for one case file)
//
// It runs under node or bun; the adapter decides which one it needs.
import { spawn } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(process.argv.slice(2).flatMap((a, i, all) => (a.startsWith('--') ? [[a.slice(2), all[i + 1]?.startsWith('--') ? true : all[i + 1] ?? true]] : [])));
const only = args.only ? new Set(args.only.split(',')) : null;

/** One case file in this process: a line of JSON for each case. */
async function worker(file) {
  const { cases, T } = await import('./lib/harness.mjs');
  const adapter = await (await import(pathToFileURL(resolve(args.adapter)).href)).default();
  await import(`./cases/${file}`);
  const chosen = cases.filter((c) => !only || only.has(c.id));
  process.stdout.write(`${JSON.stringify({ plan: chosen.map((c) => ({ id: c.id, also: c.also, title: c.title, file })) })}\n`);
  for (const c of chosen) {
    const lacks = c.needs.filter((n) => typeof adapter[n] !== 'function');
    const out = { id: c.id, also: c.also, title: c.title, file, result: 'n/a', lacks };
    if (!lacks.length) {
      const t = new T(adapter); const started = Date.now();
      try { await c.run(t); } catch (e) { t.failures.push(`threw ${e?.name ?? 'an error'}: ${e?.message ?? e}`); out.stack = String(e?.stack ?? '').split('\n').slice(1, 5).map((l) => l.trim()); }
      Object.assign(out, { result: t.failures.length ? 'fail' : 'pass', checks: t.checks, failures: t.failures, form: [...new Set(t.form)], wrongRules: t.wrongRules, reports: t.reports ?? 0, ms: Date.now() - started });
    }
    process.stdout.write(`${JSON.stringify(out)}\n`);
  }
}

const LIMIT = Number(args.timeout ?? 300);
/** One worker. A case it had not finished by the time limit fails its row: a reader that never answers has not conformed. */
const start = (file) => new Promise((done) => {
  const p = spawn(process.execPath, [fileURLToPath(import.meta.url), ...process.argv.slice(2), '--worker', file], { stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', err = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { err += d; });
  let late = false; const timer = setTimeout(() => { late = true; p.kill('SIGKILL'); }, LIMIT * 1000);
  p.on('close', (code) => {
    clearTimeout(timer);
    const lines = out.split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l));
    const plan = lines.find((l) => l.plan)?.plan ?? [], ran = lines.filter((l) => !l.plan);
    if (late) for (const c of plan.slice(ran.length)) ran.push({ ...c, result: 'fail', lacks: [], failures: [`no answer within ${LIMIT} seconds`], form: [], wrongRules: [], reports: 0 });
    done({ file, lines: ran, error: code ? `${file} stopped with code ${code}: ${err.slice(-2000)}` : null });
  });
});

/** Every case, from every case file. */
export async function runAll({ files = args.files?.split(',').map((f) => `${f}.mjs`) } = {}) {
  const queue = files ?? readdirSync(join(HERE, 'cases')).filter((f) => /^\d.*\.mjs$/.test(f)).sort();
  const todo = [...queue], got = [];
  await Promise.all(Array.from({ length: Math.min(queue.length, Math.max(2, availableParallelism())) }, async () => { while (todo.length) got.push(await start(todo.shift())); }));
  return { cases: got.flatMap((g) => g.lines).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)), errors: got.map((g) => g.error).filter(Boolean) };
}

/** Rows about the form of every report, decided from all the reports the run saw. */
const FORM = { 'T7-048': ['P7.18', 'P7.23'], 'T14-094': ['P14.25', 'P7.17', 'P7.19', 'P7.21'] };
const CODES_ROW = 'T14-101'; // every diagnostic carries the rule P14.25 fixes for its code
export function rowsOf(cases) { // a case that serves a second row counts for both
  const rows = {};
  for (const c of cases) for (const id of [c.id, ...(c.also ?? [])]) {
    const r = (rows[id] ??= { result: 'n/a', failures: [], notes: [], lacks: [] });
    r.lacks.push(...c.lacks);
    if (c.result === 'n/a') continue;
    if (c.result === 'fail') r.result = 'fail'; else if (r.result === 'n/a') r.result = 'pass';
    r.failures.push(...c.failures.map((f) => `${c.title}: ${f}`)); r.notes.push(...c.wrongRules);
  }
  const reports = cases.reduce((n, c) => n + (c.reports ?? 0), 0);
  const carries = (f) => f.includes(' carries rule ');
  for (const [id, match] of [...Object.entries(FORM).map(([id, rules]) => [id, (f) => !carries(f) && rules.some((x) => f.startsWith(`${x}:`))]), [CODES_ROW, carries]]) {
    const bad = cases.flatMap((c) => (c.form ?? []).filter(match).map((f) => `${c.id}: ${f}`));
    rows[id] = { result: !reports ? 'n/a' : bad.length ? 'fail' : 'pass', failures: bad, notes: [], lacks: [] };
  }
  return rows;
}

if (args.worker) await worker(args.worker);
else if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!args.adapter) { console.error('name an adapter: --adapter conformance/adapters/originals-sdk.mjs'); process.exit(2); }
  const { cases, errors } = await runAll(); const rows = rowsOf(cases);
  const matrix = [...readFileSync(join(HERE, '../spec/12-conformance.md'), 'utf8').matchAll(/^\| (T\d+-\d+) \|/gm)].map((m) => m[1]);
  const listed = Object.values(JSON.parse(readFileSync(join(HERE, 'not-covered.json'), 'utf8'))).flatMap((g) => Object.keys(g.rows));
  const count = (r) => Object.values(rows).filter((x) => x.result === r).length;
  for (const [id, r] of Object.entries(rows)) if (r.result === 'fail') console.log(`FAIL ${id}\n${[...new Set(r.failures)].slice(0, args.all ? Infinity : 4).map((f) => `     ${f}`).join('\n')}`);
  for (const e of errors) console.error(e);
  console.log(`${cases.length} cases, ${Object.keys(rows).length} rows: ${count('pass')} pass, ${count('fail')} fail, ${count('n/a')} the adapter does not offer`);
  if (!args.only && !args.files) {
    const unknown = matrix.filter((id) => !(id in rows) && !listed.includes(id)), gone = Object.keys(rows).filter((id) => !matrix.includes(id));
    console.log(`The matrix has ${matrix.length} rows: ${matrix.filter((id) => id in rows).length} have a case, ${listed.length} are listed in not-covered.json${unknown.length ? `, ${unknown.join(' ')} are neither` : ''}${gone.length ? `; cases for rows it does not have: ${gone.join(' ')}` : ''}`);
  }
  if (args.out) writeFileSync(args.out, `${JSON.stringify({ rows, cases, errors }, null, 1)}\n`);
  process.exitCode = count('fail') || errors.length ? 1 : 0;
}
