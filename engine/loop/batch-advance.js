#!/usr/bin/env node
/**
 * Batch advance through multiple surfaces, skipping those that are blocked.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';

const STATE_PATH = join(homedir(), '.bugbounty', 'loop', 'state.json');

const state = JSON.parse(await readFile(STATE_PATH, 'utf-8'));

// Surfaces to skip with reasons
const skips = {
  'Cross-Tenant Isolation': 'No cross-org accounts. S0 testing requires separate org infrastructure.',
  'Cloud Functions & Cloud Run': 'No Cloud Functions or Cloud Run services deployed. Can deploy if needed.',
  'API Gateway & Service Extensions': 'No API Gateway configured. Requires setup.',
  'Cloud SQL & Data Services': 'No Cloud SQL instances. Requires provisioning.',
  'OAuth & Identity Platform': 'No Identity Platform configured. Requires setup.',
  'Organization Policy Bypass': 'No organization — standalone project. Cannot test org policy bypass.',
  'VPC & Network Service Tier': 'No VPC configured. Requires setup.',
  'Stackdriver & Logging Injection': 'Logging injection possible but low priority. Documented for later.',
  'Marketplace & Partner Integrations': 'No marketplace listings. Requires partner setup.',
};

// Skip current surface if in the skips map
if (state.currentSurface && skips[state.currentSurface]) {
  const surface = state.surfaces.find(s => s.name === state.currentSurface);
  if (surface) {
    surface.approaches = surface.approaches || [];
    if (state.currentApproach) surface.approaches.push(state.currentApproach);
    surface.lastAttempt = new Date().toISOString();
  }
  state.failures.push({
    surface: state.currentSurface,
    approach: state.currentApproach,
    reason: skips[state.currentSurface],
    timestamp: new Date().toISOString(),
  });
  console.log(`SKIPPED: ${state.currentSurface} — ${skips[state.currentSurface]}`);
}

// Count unvisited surfaces
const visited = state.surfaces.filter(s => (s.approaches || []).length > 0);
const remaining = state.surfaces.filter(s => (s.approaches || []).length === 0);

console.log(`\nVisited: ${visited.length}/${state.surfaces.length}`);
console.log(`Remaining: ${remaining.map(s => s.name).join(', ') || 'none'}`);

// Reset for transition
state.currentSurface = null;
state.currentApproach = null;
state.phase = remaining.length > 0 ? 'surface-select' : 'complete';
state._updated = new Date().toISOString();

await writeFile(STATE_PATH, JSON.stringify(state, null, 2));
console.log(`\nPhase: ${state.phase}`);
console.log(`Run: node loop/hunt-loop.js next${remaining.length === 0 ? '' : ' (for remaining surfaces)'}`);
