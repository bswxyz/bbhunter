#!/usr/bin/env node
/**
 * Evidence Vault MCP Server — Level 5
 *
 * MCP server that wraps the evidence vault for direct Claude access.
 * Claude can store evidence, add validation reports, and export findings
 * without touching the CLI.
 *
 * Tools exposed:
 *   - vault_create     — Create a new evidence entry with metadata
 *   - vault_add        — Add a file to an existing entry (screenshot, log, PoC)
 *   - vault_list       — List all evidence entries by target
 *   - vault_export     — Export full evidence for report writing
 *   - vault_validate   — Store P8/P9/P10 adversarial validation report
 *
 * Run:
 *   node mcp-servers/evidence-vault/server.js [--port 3100]
 *
 * Connect in Claude Code settings:
 *   {
 *     "mcpServers": {
 *       "evidence-vault": {
 *         "type": "http",
 *         "url": "http://127.0.0.1:3100/mcp"
 *       }
 *     }
 *   }
 */

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createMcpExpressApp } from '@modelcontextprotocol/sdk/server/express.js';
import { z } from 'zod';
import { readFile, writeFile, mkdir, readdir, stat } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { homedir } from 'node:os';

const BUGBOUNTY_DIR = join(homedir(), '.bugbounty');
const EVIDENCE_DIR = join(BUGBOUNTY_DIR, 'evidence');

// ─── Helpers ──────────────────────────────────────────────────────────────────

async function ensureDir(dir) {
  await mkdir(dir, { recursive: true });
}

async function readVaultEntry(target, findingId) {
  const entryDir = join(EVIDENCE_DIR, target, findingId);
  const metaPath = join(entryDir, 'metadata.json');
  try {
    const meta = JSON.parse(await readFile(metaPath, 'utf-8'));
    return { entryDir, meta, error: null };
  } catch {
    return { entryDir, meta: null, error: `Evidence ${target}/${findingId} not found.` };
  }
}

async function listVaultFiles(entryDir) {
  const files = [];
  try {
    const entries = await readdir(entryDir);
    for (const name of entries) {
      if (name === 'validation') continue;
      const fstat = await stat(join(entryDir, name));
      files.push({ name, size: fstat.size });
    }
  } catch {}
  return files;
}

// ─── MCP Server Setup ─────────────────────────────────────────────────────────

const server = new McpServer({
  name: 'evidence-vault',
  version: '1.0.0',
  description: 'Structured PoC evidence storage for bug bounty findings. Stores HTTP request/response pairs, screenshots, exploit scripts, and adversarial validation (P8/P9/P10) reports.',
});

// ─── Tool: vault_create ───────────────────────────────────────────────────────

server.registerTool(
  'vault_create',
  {
    title: 'Create Evidence Entry',
    description: 'Create a new evidence vault entry for a bug bounty finding. Stores the raw HTTP request/response, metadata, and optional PoC script. Use this IMMEDIATELY when you find a potential vulnerability — do not wait until you write the report.',
    inputSchema: {
      target: z.string().describe('Bug bounty program identifier (e.g. "google-cloud-vrp")'),
      findingId: z.string().describe('Short unique ID (e.g. "gcp-003")'),
      title: z.string().describe('Finding title — concise, technical, one line'),
      severity: z.enum(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW']).describe('CVSS-aligned severity'),
      vulnClass: z.string().describe('Vulnerability class (e.g. privilege-escalation, sql-injection, ssrf)'),
      endpoint: z.string().describe('Affected endpoint URL'),
      method: z.string().default('GET').describe('HTTP method (GET, POST, PUT, DELETE, etc.)'),
      request: z.string().optional().describe('Raw HTTP request text'),
      response: z.string().optional().describe('Raw HTTP response text'),
      impact: z.string().optional().describe('1-2 sentence impact statement'),
      pocScript: z.string().optional().describe('Proof-of-concept script content'),
      tags: z.array(z.string()).default([]).describe('Searchable tags'),
    },
    outputSchema: {
      success: z.boolean(),
      path: z.string().optional(),
      message: z.string(),
    },
  },
  async ({ target, findingId, title, severity, vulnClass, endpoint, method, request, response, impact, pocScript, tags }) => {
    const entryDir = join(EVIDENCE_DIR, target, findingId);
    await ensureDir(entryDir);

    const metadata = {
      findingId,
      title,
      severity: severity?.toUpperCase(),
      vulnClass: vulnClass || 'unknown',
      endpoint: endpoint || '',
      method: method || 'GET',
      impact: impact || '',
      tags: tags || [],
      created: new Date().toISOString(),
      updated: new Date().toISOString(),
    };

    await writeFile(join(entryDir, 'metadata.json'), JSON.stringify(metadata, null, 2));

    if (request) await writeFile(join(entryDir, 'request.txt'), request);
    if (response) await writeFile(join(entryDir, 'response.txt'), response);
    if (pocScript) {
      const ext = pocScript.trimStart().startsWith('#!/') ? '.sh' : '.py';
      await writeFile(join(entryDir, `poc${ext}`), pocScript);
    }

    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          success: true,
          path: entryDir,
          message: `Evidence vaulted: ${target}/${findingId} [${severity}] ${title}`
        }, null, 2)
      }]
    };
  }
);

// ─── Tool: vault_add ──────────────────────────────────────────────────────────

server.registerTool(
  'vault_add',
  {
    title: 'Add Evidence File',
    description: 'Add a file to an existing evidence entry. Use this for screenshots, additional request/response pairs, decoded tokens, or any supporting evidence.',
    inputSchema: {
      target: z.string().describe('Program identifier'),
      findingId: z.string().describe('Finding ID to add evidence to'),
      filename: z.string().describe('File name (e.g. "screenshot.png", "admin-response.json", "poc.py")'),
      content: z.string().describe('File content as text (base64 encode binary files)'),
    },
    outputSchema: {
      success: z.boolean(),
      path: z.string().optional(),
      message: z.string(),
    },
  },
  async ({ target, findingId, filename, content }) => {
    const { entryDir, meta, error } = await readVaultEntry(target, findingId);
    if (error) {
      return { content: [{ type: 'text', text: JSON.stringify({ success: false, message: error }) }] };
    }

    const filePath = join(entryDir, filename);
    await writeFile(filePath, content);

    // Update metadata timestamp
    meta.updated = new Date().toISOString();
    await writeFile(join(entryDir, 'metadata.json'), JSON.stringify(meta, null, 2));

    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          success: true,
          path: filePath,
          message: `Added ${filename} to ${target}/${findingId}`
        }, null, 2)
      }]
    };
  }
);

// ─── Tool: vault_list ─────────────────────────────────────────────────────────

server.registerTool(
  'vault_list',
  {
    title: 'List Evidence Entries',
    description: 'List all evidence vault entries, optionally filtered by target. Use this to see what findings you have evidence for.',
    inputSchema: {
      target: z.string().optional().describe('Filter by program (omit to list all)'),
    },
    outputSchema: {
      entries: z.array(z.object({
        id: z.string(),
        target: z.string(),
        title: z.string(),
        severity: z.string(),
        created: z.string(),
        files: z.number(),
      })),
    },
  },
  async ({ target }) => {
    const entries = [];
    const targets = target ? [target] : (await readdir(EVIDENCE_DIR).catch(() => []));

    for (const t of targets) {
      const targetDir = join(EVIDENCE_DIR, t);
      let findingDirs;
      try { findingDirs = await readdir(targetDir); } catch { continue; }

      for (const findingId of findingDirs) {
        const metaPath = join(targetDir, findingId, 'metadata.json');
        try {
          const meta = JSON.parse(await readFile(metaPath, 'utf-8'));
          const files = await listVaultFiles(join(targetDir, findingId));
          entries.push({
            id: findingId,
            target: t,
            title: meta.title,
            severity: meta.severity,
            created: meta.created,
            files: files.length,
            hasValidation: (await stat(join(targetDir, findingId, 'validation')).catch(() => null)) !== null,
          });
        } catch {}
      }
    }

    return {
      content: [{
        type: 'text',
        text: JSON.stringify({ entries }, null, 2)
      }]
    };
  }
);

// ─── Tool: vault_export ───────────────────────────────────────────────────────

server.registerTool(
  'vault_export',
  {
    title: 'Export Evidence for Report',
    description: 'Export all evidence for a finding — metadata, HTTP request/response, validation reports. Use this when writing a report. The output is ready to paste into a bug bounty submission.',
    inputSchema: {
      target: z.string().describe('Program identifier'),
      findingId: z.string().describe('Finding ID to export'),
    },
    outputSchema: {
      finding: z.object({}).passthrough().optional(),
      error: z.string().optional(),
    },
  },
  async ({ target, findingId }) => {
    const { entryDir, meta, error } = await readVaultEntry(target, findingId);
    if (error) {
      return { content: [{ type: 'text', text: JSON.stringify({ error }) }] };
    }

    const exportData = { ...meta };
    try { exportData.request = await readFile(join(entryDir, 'request.txt'), 'utf-8'); } catch {}
    try { exportData.response = await readFile(join(entryDir, 'response.txt'), 'utf-8'); } catch {}

    // Load P8/P9/P10 validation reports
    const valDir = join(entryDir, 'validation');
    try {
      for (const stage of ['p8', 'p9', 'p10']) {
        const reportPath = join(valDir, `${stage}-report.md`);
        try { exportData[`${stage}_report`] = await readFile(reportPath, 'utf-8'); } catch {}
      }
    } catch {}

    return {
      content: [{
        type: 'text',
        text: JSON.stringify({ finding: exportData }, null, 2)
      }]
    };
  }
);

// ─── Tool: vault_validate ─────────────────────────────────────────────────────

server.registerTool(
  'vault_validate',
  {
    title: 'Store Validation Report',
    description: 'Store an adversarial validation report (P8/P9/P10) for a finding. Run this after each validation stage. Only findings that survive all three gates should be submitted.',
    inputSchema: {
      target: z.string().describe('Program identifier'),
      findingId: z.string().describe('Finding ID'),
      stage: z.enum(['p8', 'p9', 'p10']).describe('Validation stage: p8 (validate+escalate), p9 (independent reproduction), p10 (hostile triage)'),
      verdict: z.enum(['pass', 'downgrade', 'block', 'reject']).describe('Gate verdict'),
      report: z.string().describe('Full validation report text (markdown)'),
    },
    outputSchema: {
      success: z.boolean(),
      message: z.string(),
    },
  },
  async ({ target, findingId, stage, verdict, report }) => {
    const { entryDir, meta, error } = await readVaultEntry(target, findingId);
    if (error) {
      return { content: [{ type: 'text', text: JSON.stringify({ success: false, message: error }) }] };
    }

    const valDir = join(entryDir, 'validation');
    await ensureDir(valDir);

    const content = `# ${stage.toUpperCase()} Validation Report\n\n` +
      `**Verdict:** ${verdict.toUpperCase()}\n` +
      `**Date:** ${new Date().toISOString()}\n` +
      `**Finding:** ${meta.title}\n\n` +
      `---\n\n${report}`;

    await writeFile(join(valDir, `${stage}-report.md`), content);

    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          success: true,
          message: `${stage.toUpperCase()} validation (${verdict}) stored for ${target}/${findingId}`
        }, null, 2)
      }]
    };
  }
);

// ─── Start HTTP Server ────────────────────────────────────────────────────────

const PORT = parseInt(process.env.PORT || '3100', 10);
const HOST = process.env.HOST || '127.0.0.1';

const app = createMcpExpressApp({ host: HOST });
const transport = new StreamableHTTPServerTransport({
  sessionIdGenerator: () => crypto.randomUUID(),
});

// Wire MCP server to transport
await server.connect(transport);

// MCP endpoint
app.post('/mcp', async (req, res) => {
  try {
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error('MCP request error:', err.message);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Internal MCP error' });
    }
  }
});

// Health check
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', server: 'evidence-vault', version: '1.0.0' });
});

// Also support GET for SSE
app.get('/mcp', async (req, res) => {
  try {
    await transport.handleRequest(req, res, undefined);
  } catch (err) {
    console.error('MCP SSE error:', err.message);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Internal MCP error' });
    }
  }
});

// DELETE for session cleanup
app.delete('/mcp', async (req, res) => {
  try {
    await transport.handleRequest(req, res, undefined);
  } catch (err) {
    console.error('MCP DELETE error:', err.message);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Internal MCP error' });
    }
  }
});

app.listen(PORT, HOST, () => {
  console.log(`🔒 Evidence Vault MCP Server running on http://${HOST}:${PORT}`);
  console.log(`   Endpoint: http://${HOST}:${PORT}/mcp`);
  console.log(`   Health:   http://${HOST}:${PORT}/health`);
  console.log(`   Tools:    vault_create, vault_add, vault_list, vault_export, vault_validate`);
});

// Graceful shutdown
process.on('SIGINT', async () => {
  console.log('\nShutting down...');
  await server.close();
  process.exit(0);
});
