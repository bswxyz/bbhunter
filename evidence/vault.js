#!/usr/bin/env node
/**
 * Evidence Vault — Level 4 Structured PoC Storage
 *
 * Every finding needs proof. The vault stores:
 *   - Raw HTTP request/response pairs
 *   - Screenshots
 *   - Exploit scripts
 *   - Validation logs (P8/P9/P10 output)
 *   - Timestamps and metadata
 *
 * Structure:
 *   ~/.bugbounty/evidence/
 *   ├── <target>/
 *   │   └── <finding-id>/
 *   │       ├── metadata.json     — finding metadata
 *   │       ├── poc.sh            — reproducible proof-of-concept
 *   │       ├── request.txt       — raw HTTP request
 *   │       ├── response.txt      — raw HTTP response
 *   │       ├── screenshot.png    — visual evidence
 *   │       └── validation/       — P8/P9/P10 reports
 */

import { readFile, writeFile, mkdir, readdir, stat } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { homedir } from 'node:os';

const BUGBOUNTY_DIR = join(homedir(), '.bugbounty');
const EVIDENCE_DIR = join(BUGBOUNTY_DIR, 'evidence');

await mkdir(EVIDENCE_DIR, { recursive: true });

// ─── Create Vault Entry ───────────────────────────────────────────────────────

async function createEntry(opts = {}) {
  const {
    target,          // program name
    findingId,       // short ID (e.g. "gcp-001")
    title,           // finding title
    severity,        // Critical/High/Medium/Low
    vulnClass,       // vulnerability class
    endpoint,        // affected endpoint
    method = 'GET',  // HTTP method
    request,         // raw HTTP request text
    response,        // raw HTTP response text
    impact,          // impact statement
    cvss = null,     // CVSS score if applicable
    pocScript = null, // PoC script content
    tags = [],       // searchable tags
  } = opts;

  if (!target || !findingId || !title) {
    console.error('createEntry requires: target, findingId, title');
    return;
  }

  const entryDir = join(EVIDENCE_DIR, target, findingId);
  await mkdir(entryDir, { recursive: true });

  // Write metadata
  const metadata = {
    findingId,
    title,
    severity: severity?.toUpperCase(),
    vulnClass: vulnClass || 'unknown',
    endpoint: endpoint || '',
    method,
    impact: impact || '',
    cvss,
    tags,
    created: new Date().toISOString(),
    updated: new Date().toISOString(),
  };
  await writeFile(join(entryDir, 'metadata.json'), JSON.stringify(metadata, null, 2));

  // Write request/response
  if (request) {
    await writeFile(join(entryDir, 'request.txt'), request);
  }
  if (response) {
    await writeFile(join(entryDir, 'response.txt'), response);
  }

  // Write PoC script
  if (pocScript) {
    const ext = pocScript.startsWith('#!/') ? '.sh' : '.py';
    await writeFile(join(entryDir, `poc${ext}`), pocScript);
  }

  console.log(`🔒 Evidence vaulted: ${target}/${findingId}`);
  console.log(`   ${entryDir}`);
  return entryDir;
}

// ─── Add Evidence ─────────────────────────────────────────────────────────────

async function addEvidence(target, findingId, filename, content) {
  const entryDir = join(EVIDENCE_DIR, target, findingId);
  try {
    await stat(entryDir);
  } catch {
    console.error(`Entry ${target}/${findingId} not found. Create it first.`);
    return;
  }

  const filePath = join(entryDir, filename);
  await writeFile(filePath, content);

  // Update metadata timestamp
  const metaPath = join(entryDir, 'metadata.json');
  const meta = JSON.parse(await readFile(metaPath, 'utf-8'));
  meta.updated = new Date().toISOString();
  await writeFile(metaPath, JSON.stringify(meta, null, 2));

  console.log(`📎 Added ${filename} to ${target}/${findingId}`);
}

// ─── Add Validation Report ────────────────────────────────────────────────────

async function addValidation(target, findingId, stage, content) {
  // stage = 'p8' | 'p9' | 'p10'
  const validationDir = join(EVIDENCE_DIR, target, findingId, 'validation');
  await mkdir(validationDir, { recursive: true });

  const filename = `${stage}-report.md`;
  await writeFile(join(validationDir, filename), content);
  console.log(`🔬 ${stage.toUpperCase()} validation added to ${target}/${findingId}`);
}

// ─── List Evidence ────────────────────────────────────────────────────────────

async function listEvidence(target = null) {
  const targets = target ? [target] : await readdir(EVIDENCE_DIR);

  console.log('\n📦 Evidence Vault\n');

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
          const created = new Date(meta.created).toLocaleDateString();
          console.log(`    ├── ${entry}  [${meta.severity}] ${meta.title}`);
          console.log(`    │   ${created} | ${meta.endpoint}`);
        } catch {
          console.log(`    ├── ${entry} (no metadata)`);
        }
      }
    } catch {}
  }
  console.log('');
}

// ─── Export for Report ────────────────────────────────────────────────────────

async function exportForReport(target, findingId) {
  const entryDir = join(EVIDENCE_DIR, target, findingId);
  const metaPath = join(entryDir, 'metadata.json');

  try {
    const meta = JSON.parse(await readFile(metaPath, 'utf-8'));
    const requestPath = join(entryDir, 'request.txt');
    const responsePath = join(entryDir, 'response.txt');

    let request = '', response = '';
    try { request = await readFile(requestPath, 'utf-8'); } catch {}
    try { response = await readFile(responsePath, 'utf-8'); } catch {}

    return {
      ...meta,
      request,
      response,
    };
  } catch {
    console.error(`Evidence ${target}/${findingId} not found.`);
    return null;
  }
}

// ─── CLI ──────────────────────────────────────────────────────────────────────

async function main() {
  const args = process.argv.slice(2);
  const cmd = args[0];

  const flags = {};
  const positional = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith('--')) {
      const key = args[i].replace(/^--/, '');
      const val = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : true;
      flags[key] = val;
    } else {
      positional.push(args[i]);
    }
  }

  switch (positional[0]) {
    case 'create':
      await createEntry({
        target: flags.target,
        findingId: flags.id,
        title: flags.title,
        severity: flags.severity,
        vulnClass: flags['vuln-class'],
        endpoint: flags.endpoint,
        method: flags.method,
        request: flags.request,
        response: flags.response,
        impact: flags.impact,
        cvss: flags.cvss ? parseFloat(flags.cvss) : null,
        pocScript: flags['poc-script'],
        tags: flags.tags ? flags.tags.split(',') : [],
      });
      break;

    case 'add-validation':
      await addValidation(flags.target, flags.id, flags.stage, flags.content || '');
      console.log(`Validation ${flags.stage} added.`);
      break;

    case 'list':
      await listEvidence(flags.target || null);
      break;

    case 'export':
      const data = await exportForReport(flags.target, flags.id);
      if (data) console.log(JSON.stringify(data, null, 2));
      break;

    default:
      console.log(`
Evidence Vault — Level 4

Commands:
  node evidence/vault.js create --target <t> --id <id> --title <t> --severity <s> [--endpoint <url>] [--method GET]
  node evidence/vault.js add-validation --target <t> --id <id> --stage p8|p9|p10
  node evidence/vault.js list [--target <t>]
  node evidence/vault.js export --target <t> --id <id>
`);
      break;
  }
}

main().catch(err => {
  console.error('Fatal:', err.message);
  process.exit(1);
});

export { createEntry, addEvidence, addValidation, listEvidence, exportForReport };
