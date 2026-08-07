#!/usr/bin/env node
/**
 * Hunt loop state advance helper.
 * Usage: node loop/advance.js [skip|fail|found]
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';

const STATE_PATH = join(homedir(), '.bugbounty', 'loop', 'state.json');

const state = JSON.parse(await readFile(STATE_PATH, 'utf-8'));
const action = process.argv[2] || 'fail';

if (action === 'fail') {
  const surface = state.surfaces.find(s => s.name === state.currentSurface);
  if (surface) {
    surface.approaches = surface.approaches || [];
    if (state.currentApproach) surface.approaches.push(state.currentApproach);
    surface.lastAttempt = new Date().toISOString();
  }
  state.failures.push({
    surface: state.currentSurface,
    approach: state.currentApproach,
    reason: process.argv[3] || 'No finding',
    timestamp: new Date().toISOString(),
  });
  state.consecutiveFailures = (state.consecutiveFailures || 0) + 1;
}

if (action === 'found') {
  state.findings.push({
    surface: state.currentSurface,
    approach: state.currentApproach,
    title: process.argv[3] || 'Untitled finding',
    severity: process.argv[4] || 'MEDIUM',
    timestamp: new Date().toISOString(),
  });
  state.consecutiveFailures = 0;
}

// Reset for next surface
state.currentSurface = null;
state.currentApproach = null;
state.phase = 'surface-select';
state._updated = new Date().toISOString();

await writeFile(STATE_PATH, JSON.stringify(state, null, 2));
console.log(`State: phase=${state.phase}, failures=${state.failures.length}, findings=${state.findings.length}`);
console.log('Run: node loop/hunt-loop.js next');
