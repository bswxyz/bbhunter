#!/usr/bin/env node
/**
 * Evidence Vault — Structured PoC Storage
 *
 * Every finding needs proof. The vault stores:
 *   - Raw HTTP request/response pairs
 *   - Screenshots, Exploit scripts
 *   - Validation logs (P8/P9/P10 output)
 *   - Timestamps and metadata
 *
 * Structure:
 *   ~/.bugbounty/evidence/<target>/<finding-id>/
 *   ├── metadata.json, request.txt, response.txt
 *   ├── poc.sh / poc.py
 *   └── validation/p8-report.md, p9-report.md, p10-report.md
 */

import { readFile, writeFile, mkdir, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';

const BUGBOUNTY_DIR = join(homedir(), '.bugbounty');
const EVIDENCE_DIR = join(BUGBOUNTY_DIR, 'evidence');

await mkdir(EVIDENCE_DIR, { recursive: true });

async function createEntry(opts = {}) {
  const { target, findingId, title, severity, vulnClass, endpoint, method = 'GET',
    request, response, impact, cvss = null, pocScript = null, tags = [] } = opts;
  if (!target || !findingId || !title) { console.error('createEntry requires: target, findingId, title'); return; }
  const entryDir = join(EVIDENCE_DIR, target, findingId);
  await mkdir(entryDir, { recursive: true });
  const metadata = { findingId, title, severity: severity?.toUpperCase(), vulnClass: vulnClass || 'unknown',
    endpoint: endpoint || '', method, impact: impact || '', cvss, tags, created: new Date().toISOString(), updated: new Date().toISOString() };
  await writeFile(join(entryDir, 'metadata.json'), JSON.stringify(metadata, null, 2));
  if (request) await writeFile(join(entryDir, 'request.txt'), request);
  if (response) await writeFile(join(entryDir, 'response.txt'), response);
  if (pocScript) { const ext = pocScript.startsWith('#!/') ? '.sh' : '.py'; await writeFile(join(entryDir, `poc${ext}`), pocScript); }
  console.log(`Evidence vaulted: ${target}/${findingId}`);
  return entryDir;
}

async function addEvidence(target, findingId, filename, content) {
  const entryDir = join(EVIDENCE_DIR, target, findingId);
  try { await stat(entryDir); } catch { console.error(`Entry ${target}/${findingId} not found.`); return; }
  await writeFile(join(entryDir, filename), content);
  const metaPath = join(entryDir, 'metadata.json');
  const meta = JSON.parse(await readFile(metaPath, 'utf-8'));
  meta.updated = new Date().toISOString();
  await writeFile(metaPath, JSON.stringify(meta, null, 2));
  console.log(`Added ${filename} to ${target}/${findingId}`);
}

async function addValidation(target, findingId, stage, content) {
  const validationDir = join(EVIDENCE_DIR, target, findingId, 'validation');
  await mkdir(validationDir, { recursive: true });
  await writeFile(join(validationDir, `${stage}-report.md`), content);
  console.log(`${stage.toUpperCase()} validation added to ${target}/${findingId}`);
}

async function listEvidence(target = null) {
  const targets = target ? [target] : await readdir(EVIDENCE_DIR);
  console.log('\nEvidence Vault\n');
  for (const t of targets) {
    const targetDir = join(EVIDENCE_DIR, t);
    try {
      const entries = await readdir(targetDir);
      if (entries.length === 0) continue;
      console.log(`  ${t}/`);
      for (const entry of entries) {
        const metaPath = join(targetDir, entry, 'metadata.json');
        try {
          const meta = JSON.parse(await readFile(metaPath, 'utf-8'));
          console.log(`    ├── ${entry}  [${meta.severity}] ${meta.title}`);
        } catch { console.log(`    ├── ${entry} (no metadata)`); }
      }
    } catch {}
  }
  console.log('');
}

async function exportForReport(target, findingId) {
  const entryDir = join(EVIDENCE_DIR, target, findingId);
  try {
    const meta = JSON.parse(await readFile(join(entryDir, 'metadata.json'), 'utf-8'));
    let request = '', response = '';
    try { request = await readFile(join(entryDir, 'request.txt'), 'utf-8'); } catch {}
    try { response = await readFile(join(entryDir, 'response.txt'), 'utf-8'); } catch {}
    return { ...meta, request, response };
  } catch { console.error(`Evidence ${target}/${findingId} not found.`); return null; }
}

async function main() {
  const args = process.argv.slice(2);
  const flags = {};
  const positional = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith('--')) { const key = args[i].replace(/^--/, ''); const val = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : true; flags[key] = val; }
    else { positional.push(args[i]); }
  }
  switch (positional[0]) {
    case 'create': await createEntry({ target: flags.target, findingId: flags.id, title: flags.title, severity: flags.severity, vulnClass: flags['vuln-class'], endpoint: flags.endpoint, method: flags.method, request: flags.request, response: flags.response, impact: flags.impact, cvss: flags.cvss ? parseFloat(flags.cvss) : null, pocScript: flags['poc-script'], tags: flags.tags ? flags.tags.split(',') : [] }); break;
    case 'add-validation': await addValidation(flags.target, flags.id, flags.stage, flags.content || ''); break;
    case 'list': await listEvidence(flags.target || null); break;
    case 'export': const data = await exportForReport(flags.target, flags.id); if (data) console.log(JSON.stringify(data, null, 2)); break;
    default: console.log('Evidence Vault — Commands: create, add-validation, list, export'); break;
  }
}

main().catch(err => { console.error('Fatal:', err.message); process.exit(1); });

export { createEntry, addEvidence, addValidation, listEvidence, exportForReport };
