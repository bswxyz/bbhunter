/**
 * runner.js — Harness-agnostic agent runner.
 *
 * The coordination bus is the filesystem. runAgent() writes a task spec + prompt
 * to a per-agent work dir, invokes the CLI for that spec's `model`, waits, then
 * reads result.json back. Claude Code, Codex, and DeepSeek are interchangeable
 * lanes behind one registry — swapping a stage's model is a one-field change.
 *
 * The default invocations below are best-guess. Override any of them without
 * touching code by creating conductor/harnesses.json, e.g.:
 *   {
 *     "codex":   { "command": "codex", "args": ["exec", "--full-auto"], "promptVia": "stdin" },
 *     "deepseek":{ "command": "/Users/you/.bugbounty/conductor/runners/deepseek.sh", "promptVia": "stdin" }
 *   }
 * Fields: command (string), args (string[]; the token "{PROMPT}" is replaced by
 * the prompt if present), promptVia ("stdin" | "arg"), cwd (string, optional).
 */

import { writeFile, readFile, mkdir } from 'node:fs/promises';
import { existsSync, createWriteStream } from 'node:fs';
import { join, dirname } from 'node:path';
import { homedir } from 'node:os';
import { spawn } from 'node:child_process';
import { renderPrompt, parseResult } from './contract.js';

const BB_DIR = process.env.BB_DIR || join(homedir(), '.bugbounty');

// ── Default registry (override via conductor/harnesses.json) ─────────────────
export const HARNESS_DEFAULTS = {
  // Claude Code, headless print mode. Prompt on stdin.
  claude:   { command: 'claude', args: ['-p'], promptVia: 'stdin' },
  // Codex CLI, non-interactive. Prompt on stdin.
  codex:    { command: 'codex', args: ['exec'], promptVia: 'stdin' },
  // DeepSeek has no standard CLI — expects a user wrapper that reads the prompt
  // on stdin and writes the agent's result.json. Falls back to claude if absent.
  deepseek: { command: join(BB_DIR, 'conductor', 'runners', 'deepseek.sh'), args: [], promptVia: 'stdin' },
  // Deterministic no-op lane for pipeline testing. Never spawns a process.
  mock:     { command: '__mock__', args: [], promptVia: 'stdin' },
};

export async function loadRegistry() {
  const overridePath = join(BB_DIR, 'conductor', 'harnesses.json');
  let registry = { ...HARNESS_DEFAULTS };
  if (existsSync(overridePath)) {
    try {
      const o = JSON.parse(await readFile(overridePath, 'utf-8'));
      for (const [k, v] of Object.entries(o)) registry[k] = { ...registry[k], ...v };
    } catch (e) {
      console.error(`[runner] ignoring malformed harnesses.json: ${e.message}`);
    }
  }
  return registry;
}

/**
 * Resolve which harness to actually use. If the configured command is missing
 * (e.g. deepseek wrapper not created yet), fall back to claude so a run never
 * dies on a missing binary — and say so.
 */
function resolveHarness(registry, model) {
  const entry = registry[model] || registry.claude;
  if (model === 'mock') return { model, entry };
  // A bare command name (no slash) is assumed to be on PATH; an absolute path
  // must exist. If an absolute path is missing, fall back.
  if (entry.command.includes('/') && !existsSync(entry.command)) {
    console.error(`[runner] ${model} command not found at ${entry.command} — falling back to claude`);
    return { model: 'claude', entry: registry.claude };
  }
  return { model, entry };
}

/**
 * Run one agent from a task spec. Writes prompt.txt + task-spec.json into a work
 * dir, invokes the harness, waits (with timeout), reads result.json, returns the
 * normalized result. Never throws — a failed agent returns a "blocked" result so
 * the wave survives.
 *
 * @param {object} spec  from buildTaskSpec()
 * @param {object} [opts] { timeoutMs, dryRun }
 * @returns {Promise<{result, model, error}>}
 */
export async function runAgent(spec, opts = {}) {
  const timeoutMs = opts.timeoutMs ?? 25 * 60 * 1000; // 25 min default per agent
  const registry = await loadRegistry();
  const { model, entry } = resolveHarness(registry, spec.model);

  const workDir = dirname(spec.io.resultFile);
  await mkdir(workDir, { recursive: true });
  await mkdir(spec.io.outputDir, { recursive: true });

  // Hunt agents use the contract prompt; validator agents pass their own via
  // opts.prompt. The runner stays generic — it only moves a prompt to a harness.
  const prompt = opts.prompt || renderPrompt(spec);
  await writeFile(join(workDir, 'prompt.txt'), prompt);
  await writeFile(join(workDir, 'task-spec.json'), JSON.stringify(spec, null, 2));

  // ── mock lane: deterministic, no process ──────────────────────────────────
  if (model === 'mock') {
    const isValidation = /7-QUESTION GATE|adversarial validation agent/.test(prompt);
    let canned;
    if (isValidation) {
      // Deterministic gate: LOW-severity leads get killed, others pass. Lets both
      // validator paths be exercised without a real model.
      const kill = /Claimed severity:\s*LOW/i.test(prompt);
      const claimed = (prompt.match(/Claimed severity:\s*(CRITICAL|HIGH|MEDIUM|LOW)/i) || [])[1] || 'HIGH';
      canned = kill
        ? { verdict: 'KILL', severity: 'LOW', failedQuestion: 'Q7', reasons: ['[mock] on never-submit list, no chain'], chainable: false, reproFromCleanState: false }
        : { verdict: 'PASS', severity: claimed.toUpperCase(), failedQuestion: null, reasons: ['[mock] validator auto-pass'], chainable: false, reproFromCleanState: true };
    } else if (process.env.BB_MOCK_FIND && spec.surface.includes(process.env.BB_MOCK_FIND)) {
      // Test-only: emit one deterministic finding (with a real lead file) so the
      // finding → validate → promote → report path can be exercised end-to-end.
      const leadFile = join(spec.io.outputDir, `mock-${spec.surface.replace(/[^\w]+/g, '-')}.md`);
      await writeFile(leadFile, `# [mock] IDOR on ${spec.surface}\nAuth as user A, request user B's object id → other user's PII returned.\n`);
      canned = {
        surface: spec.surface, status: 'finding',
        findings: [{ title: `IDOR on ${spec.surface}`, severity: (process.env.BB_MOCK_SEV || 'HIGH').toUpperCase(), leadFile, summary: 'Cross-user object access exposes PII.' }],
        anomalies: [], failureReason: null, requestsSent: 3,
      };
    } else {
      canned = {
        surface: spec.surface, status: 'no-finding', findings: [],
        anomalies: [`[mock] ${spec.approach} produced no anomalies`],
        failureReason: 'mock runner — no real hunting performed', requestsSent: 0,
      };
    }
    await writeFile(spec.io.resultFile, JSON.stringify(canned, null, 2));
    return { result: parseResult(canned), model, error: null };
  }

  // ── dryRun: show what WOULD run, write a blocked result ───────────────────
  if (opts.dryRun) {
    const args = entry.args.map(a => a === '{PROMPT}' ? '<prompt>' : a);
    console.log(`[runner] DRY RUN → ${entry.command} ${args.join(' ')} (prompt via ${entry.promptVia}, ${prompt.length} chars)`);
    const blocked = { surface: spec.surface, status: 'blocked', findings: [], anomalies: [], failureReason: 'dry run', requestsSent: 0 };
    await writeFile(spec.io.resultFile, JSON.stringify(blocked, null, 2));
    return { result: parseResult(blocked), model, error: null };
  }

  // ── real invocation ───────────────────────────────────────────────────────
  const args = entry.args.map(a => a === '{PROMPT}' ? prompt : a);
  const useStdin = entry.promptVia !== 'arg';

  // Per-agent log — parallel agents must not interleave into the conductor's
  // own output. cwd is the single working root so every write the agent makes
  // (leads/, findings/, .conductor/) sits under one grantable path.
  const logStream = createWriteStream(join(workDir, 'agent.log'));
  const runErr = await new Promise((resolve) => {
    let settled = false;
    const child = spawn(entry.command, args, {
      cwd: entry.cwd || spec.io.workRoot || spec.io.outputDir,
      stdio: [useStdin ? 'pipe' : 'ignore', 'pipe', 'pipe'],
      env: { ...process.env, BB_TASK_SPEC: spec.io.resultFile.replace(/result\.json$/, 'task-spec.json') },
    });
    child.stdout.pipe(logStream); child.stderr.pipe(logStream);
    const timer = setTimeout(() => {
      if (!settled) { settled = true; child.kill('SIGKILL'); resolve(`timeout after ${Math.round(timeoutMs/60000)}min`); }
    }, timeoutMs);
    child.on('error', (e) => { if (!settled) { settled = true; clearTimeout(timer); resolve(`spawn error: ${e.message}`); } });
    child.on('close', () => { if (!settled) { settled = true; clearTimeout(timer); resolve(null); } });
    if (useStdin && child.stdin) { child.stdin.write(prompt); child.stdin.end(); }
  });
  logStream.end();

  // Read whatever the agent left behind.
  let result;
  try {
    result = parseResult(await readFile(spec.io.resultFile, 'utf-8'));
  } catch {
    result = parseResult({ surface: spec.surface, status: 'blocked', findings: [], anomalies: [],
      failureReason: runErr || 'agent wrote no result.json', requestsSent: 0 });
  }
  return { result, model, error: runErr };
}
