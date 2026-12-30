#!/usr/bin/env node
// Runs the cases against one implementation, one process per case file.
//
//   node conformance/run.mjs --adapter <module> [--only 4.4,8.3] [--files 04-author] [--out results.json]
//        [--all] (every failure of a rule, not the first four) [--timeout 300] (seconds for one case file)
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
  await import(`./cases/${file}`);
  const adapter = await (await import(pathToFileURL(resolve(args.adapter)).href)).default();
  const chosen = cases.filter((c) => !only || only.has(c.id));
  const say = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);
  say({ plan: chosen.map(({ id, title }) => ({ id, title, file })) });
  for (const c of chosen) {
    const lacks = c.needs.filter((n) => typeof adapter[n] !== 'function' && !adapter[n]);
    const out = { id: c.id, title: c.title, file, result: 'n/a', lacks, failures: [] };
    if (!lacks.length) {
      const t = new T(adapter), started = Date.now();
      try { await c.run(t); } catch (e) { t.failures.push(`threw ${e?.name ?? 'an error'}: ${e?.message ?? e}`); out.stack = String(e?.stack ?? '').split('\n').slice(1, 5).map((l) => l.trim()); }
      Object.assign(out, { result: t.failures.length ? 'fail' : t.lacks.size ? 'part' : 'pass', lacks: [...t.lacks], checks: t.checks, failures: t.failures, reports: t.reports, ms: Date.now() - started });
    }
    say(out);
  }
  await adapter.close?.();
}

/** The suite's own hash steps, tried on the first example the specification prints (3.7). */
async function example() {
  const { clone, fingerprint } = await import('./lib/make.mjs');
  const { proof, ...e } = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(readFileSync(join(HERE, '../spec/originals.md'), 'utf8'))[1]), { scid } = e.parameters;
  const draft = JSON.parse(JSON.stringify({ ...clone(e), versionId: '{SCID}' }).replaceAll(scid, '{SCID}'));
  if (fingerprint(draft) !== scid || `1-${fingerprint({ ...e, versionId: scid })}` !== e.versionId || proof.length !== 2) throw new Error('the suite does not work out the hashes of the example in the specification: do not trust its results');
}

const LIMIT = Number(args.timeout ?? 300);
/** One worker. A case with no answer by the time limit fails: a reader that never answers has not conformed. */
const start = (file) => new Promise((done) => {
  const p = spawn(process.execPath, [fileURLToPath(import.meta.url), ...process.argv.slice(2), '--worker', file], { stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', err = '', late = false;
  p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { err += d; });
  const timer = setTimeout(() => { late = true; p.kill('SIGKILL'); }, LIMIT * 1000);
  p.on('close', (code) => {
    clearTimeout(timer);
    const lines = out.split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l));
    const plan = lines.find((l) => l.plan)?.plan ?? [], ran = lines.filter((l) => !l.plan);
    for (const c of plan.slice(ran.length)) ran.push({ ...c, result: 'fail', lacks: [], failures: [late ? `no answer within ${LIMIT} seconds` : 'the run stopped before this case ended'], reports: 0 });
    done({ lines: ran, error: code && !late ? `${file} stopped with code ${code}: ${err.slice(-2000)}` : null });
  });
});

const WORDS = { pass: 'pass', part: 'pass as far as the adapter reports', fail: 'fail', 'n/a': 'not offered by the adapter' };
if (args.worker) await worker(args.worker);
else {
  if (!args.adapter) { console.error('name an adapter: --adapter conformance/adapters/command.mjs'); process.exit(2); }
  await example();
  const files = args.files?.split(',').map((f) => `${f}.mjs`) ?? readdirSync(join(HERE, 'cases')).filter((f) => /^\d.*\.mjs$/.test(f)).sort();
  const todo = [...files], got = [];
  await Promise.all(Array.from({ length: Math.min(files.length, Math.max(2, availableParallelism())) }, async () => { while (todo.length) got.push(await start(todo.shift())); }));
  const order = (id) => id.split('.').map(Number), sort = (a, b) => order(a)[0] - order(b)[0] || (order(a)[1] ?? 0) - (order(b)[1] ?? 0);
  const cases = got.flatMap((g) => g.lines).sort((a, b) => sort(a.id, b.id)), errors = got.map((g) => g.error).filter(Boolean);
  const count = (r) => cases.filter((c) => c.result === r).length;
  for (const id of [...new Set(cases.filter((c) => c.result === 'fail').map((c) => c.id))]) {
    const bad = cases.filter((c) => c.id === id && c.result === 'fail').flatMap((c) => c.failures.map((f) => `     ${c.title}: ${f}`));
    console.log(`FAIL ${id}\n${bad.slice(0, args.all ? Infinity : 4).join('\n')}`);
  }
  for (const e of errors) console.error(e);
  console.log(`${cases.length} cases: ${Object.entries(WORDS).map(([k, w]) => `${count(k)} ${w}`).join(', ')}`);
  let gaps = [];
  if (!only && !args.files) {
    // Every numbered rule and every part with tests of its own is in a case or in not-covered.json, or in both when only some of it has a case.
    const rules = [...readFileSync(join(HERE, '../spec/originals.md'), 'utf8').matchAll(/^\*\*(\d+\.\d+) /gm)].map((m) => m[1]);
    const listed = new Set(JSON.parse(readFileSync(join(HERE, 'not-covered.json'), 'utf8')).map((x) => x.rule)), tested = new Set(cases.map((c) => c.id));
    const has = (s) => rules.filter((r) => s.has(r)).length;
    gaps = rules.filter((r) => !tested.has(r) && !listed.has(r));
    console.log(`The spec has ${rules.length} numbered rules: ${has(tested)} have cases, ${rules.filter((r) => tested.has(r) && listed.has(r)).length} of them for a part of the rule only, and ${rules.filter((r) => !tested.has(r) && listed.has(r)).length} have none (not-covered.json)${gaps.length ? `; ${gaps.join(' ')} are in neither place` : ''}`);
  }
  if (args.out) writeFileSync(args.out, `${JSON.stringify({ cases, errors }, null, 1)}\n`);
  process.exitCode = count('fail') || errors.length || gaps.length ? 1 : 0;
}
