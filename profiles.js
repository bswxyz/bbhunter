#!/usr/bin/env node
/**
 * Browser Profile Manager for Bug Bounty Hunting
 *
 * Manages isolated Chrome profiles using Playwright persistent contexts.
 * Each profile = separate user data directory with own cookies, localStorage, sessions.
 *
 * Commands:
 *   node profiles.js create <name> [--target <target>] [--role <role>]
 *   node profiles.js launch <name> [--headless]
 *   node profiles.js list
 *   node profiles.js delete <name>
 *   node profiles.js which <name>     # print profile directory path
 */

import { chromium } from 'playwright';
import { readFile, writeFile, mkdir, rm, access } from 'node:fs/promises';
import { constants } from 'node:fs';
import { join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { createInterface } from 'node:readline';

const BUGBOUNTY_DIR = join(homedir(), '.bugbounty');
const PROFILES_DIR = join(BUGBOUNTY_DIR, 'profiles');
const REGISTRY_PATH = join(BUGBOUNTY_DIR, 'profiles.json');

// ─── Registry ────────────────────────────────────────────────────────────────

async function loadRegistry() {
  try {
    const raw = await readFile(REGISTRY_PATH, 'utf-8');
    return JSON.parse(raw);
  } catch {
    return { profiles: {}, updated: null };
  }
}

async function saveRegistry(reg) {
  reg.updated = new Date().toISOString();
  await writeFile(REGISTRY_PATH, JSON.stringify(reg, null, 2));
}

// ─── Commands ─────────────────────────────────────────────────────────────────

async function cmdCreate(name, opts = {}) {
  const { target = 'unknown', role = 'default' } = opts;
  const reg = await loadRegistry();

  if (reg.profiles[name]) {
    console.error(`❌ Profile "${name}" already exists. Use a different name or delete it first.`);
    process.exit(1);
  }

  const profileDir = join(PROFILES_DIR, name);
  await mkdir(profileDir, { recursive: true });

  // Launch once to initialize the user data directory, then close
  console.log(`🔧 Initializing profile "${name}"...`);
  const context = await chromium.launchPersistentContext(profileDir, {
    headless: true,
    args: ['--no-first-run', '--no-default-browser-check'],
  });
  await context.close();

  reg.profiles[name] = {
    target,
    role,
    dir: profileDir,
    created: new Date().toISOString(),
    lastUsed: new Date().toISOString(),
  };

  await saveRegistry(reg);
  console.log(`✅ Profile "${name}" created (target: ${target}, role: ${role})`);
  console.log(`   Directory: ${profileDir}`);
}

async function cmdLaunch(name, opts = {}) {
  const { headless = false } = opts;
  const reg = await loadRegistry();

  if (!reg.profiles[name]) {
    console.error(`❌ Profile "${name}" not found. Use "list" to see available profiles.`);
    process.exit(1);
  }

  const { dir } = reg.profiles[name];

  try {
    await access(dir, constants.R_OK);
  } catch {
    console.error(`❌ Profile directory "${dir}" not found. It may have been deleted manually.`);
    console.error('   Recreate it with: node profiles.js delete ' + name + ' && node profiles.js create ' + name);
    process.exit(1);
  }

  console.log(`🚀 Launching profile "${name}"...`);
  console.log(`   Target: ${reg.profiles[name].target} | Role: ${reg.profiles[name].role}`);
  console.log(`   Headless: ${headless}`);

  const context = await chromium.launchPersistentContext(dir, {
    headless,
    args: [
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-blink-features=AutomationControlled',
    ],
    // Don't use the default viewport — use the actual window size
    viewport: null,
  });

  reg.profiles[name].lastUsed = new Date().toISOString();
  await saveRegistry(reg);

  // Open a blank page so the user sees a browser window
  const page = await context.newPage();
  await page.goto('about:blank');

  console.log('   ✅ Browser launched. Press Ctrl+C to close.');

  // Keep alive until user interrupts
  await new Promise(() => {}); // never resolves — user Ctrl+C to kill
}

async function cmdList() {
  const reg = await loadRegistry();
  const names = Object.keys(reg.profiles);

  if (names.length === 0) {
    console.log('No profiles yet. Create one with: node profiles.js create <name> --target <target>');
    return;
  }

  console.log('');
  console.log('┌──────────────────────────────────────────────────────────────────────────────┐');
  console.log('│                            Browser Profiles                                   │');
  console.log('├──────────────┬──────────────────┬──────────────┬──────────────────────────────┤');
  console.log('│ Name         │ Target           │ Role         │ Last Used                    │');
  console.log('├──────────────┼──────────────────┼──────────────┼──────────────────────────────┤');

  for (const [name, info] of Object.entries(reg.profiles).sort()) {
    const lastUsed = info.lastUsed
      ? new Date(info.lastUsed).toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
      : 'never';
    const n = name.padEnd(12);
    const t = (info.target || '?').padEnd(16);
    const r = (info.role || '?').padEnd(12);
    console.log(`│ ${n} │ ${t} │ ${r} │ ${lastUsed.padEnd(28)} │`);
  }

  console.log('└──────────────┴──────────────────┴──────────────┴──────────────────────────────┘');
  console.log('');
}

async function cmdDelete(name) {
  const reg = await loadRegistry();

  if (!reg.profiles[name]) {
    console.error(`❌ Profile "${name}" not found.`);
    process.exit(1);
  }

  const { dir } = reg.profiles[name];

  // Confirm
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await new Promise(resolve => {
    rl.question(`⚠️  Delete profile "${name}" and all its data at "${dir}"? [y/N] `, resolve);
  });
  rl.close();

  if (answer.trim().toLowerCase() !== 'y') {
    console.log('Cancelled.');
    return;
  }

  // Remove the profile directory
  try {
    await rm(dir, { recursive: true, force: true });
    console.log(`🗑️  Deleted profile directory: ${dir}`);
  } catch (e) {
    console.error(`⚠️  Could not delete directory: ${e.message}`);
  }

  delete reg.profiles[name];
  await saveRegistry(reg);
  console.log(`✅ Profile "${name}" removed from registry.`);
}

async function cmdWhich(name) {
  const reg = await loadRegistry();
  if (!reg.profiles[name]) {
    console.error(`❌ Profile "${name}" not found.`);
    process.exit(1);
  }
  console.log(reg.profiles[name].dir);
}

// ─── CLI Router ───────────────────────────────────────────────────────────────

const USAGE = `
Browser Profile Manager — Bug Bounty Toolkit

Usage:
  node profiles.js create <name> [--target <target>] [--role <role>]
  node profiles.js launch <name> [--headless]
  node profiles.js list
  node profiles.js delete <name>
  node profiles.js which <name>

Examples:
  node profiles.js create admin-targetx --target acme-corp --role admin
  node profiles.js launch admin-targetx
  node profiles.js list
`;

async function main() {
  const args = process.argv.slice(2);
  const cmd = args[0];

  // Parse --flags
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
      if (!positional[1]) {
        console.error('Usage: node profiles.js create <name> [--target <target>] [--role <role>]');
        process.exit(1);
      }
      await cmdCreate(positional[1], { target: flags.target, role: flags.role });
      break;
    case 'launch':
      if (!positional[1]) {
        console.error('Usage: node profiles.js launch <name> [--headless]');
        process.exit(1);
      }
      await cmdLaunch(positional[1], { headless: !!flags.headless });
      break;
    case 'list':
      await cmdList();
      break;
    case 'delete':
    case 'rm':
      if (!positional[1]) {
        console.error('Usage: node profiles.js delete <name>');
        process.exit(1);
      }
      await cmdDelete(positional[1]);
      break;
    case 'which':
      if (!positional[1]) {
        console.error('Usage: node profiles.js which <name>');
        process.exit(1);
      }
      await cmdWhich(positional[1]);
      break;
    default:
      console.log(USAGE);
      process.exit(0);
  }
}

main().catch(err => {
  console.error('Fatal error:', err.message);
  process.exit(1);
});
