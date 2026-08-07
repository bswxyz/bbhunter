#!/usr/bin/env node
/**
 * Account Creation Template for Bug Bounty Targets
 *
 * Combines browser profile management + OTP retrieval into a reusable
 * account creation flow. Each target gets its own script that customizes
 * the signup form interaction, but the core loop (launch profile → fill form →
 * wait for OTP → verify → save credentials) is standardized here.
 *
 * Usage as a module:
 *   import { createAccount } from './scripts/create-account.js';
 *   const creds = await createAccount({
 *     target: 'acme-corp',
 *     profile: 'user3-acme',
 *     signupUrl: 'https://acme.com/signup',
 *     fillForm: async (page, userData) => { ... },
 *     otpSender: 'noreply@acme.com',
 *   });
 *
 * Usage as CLI:
 *   node scripts/create-account.js --target acme-corp --profile user3-acme
 */

import { chromium } from 'playwright';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';

const BUGBOUNTY_DIR = join(homedir(), '.bugbounty');
const PROFILES_DIR = join(BUGBOUNTY_DIR, 'profiles');
const CREDENTIALS_PATH = join(BUGBOUNTY_DIR, 'credentials', 'vault.json');
const REGISTRY_PATH = join(BUGBOUNTY_DIR, 'profiles.json');

// Dynamic import for OTP module (relative to this file)
let waitForOTP, disconnectIMAP;

async function loadOTPModule() {
  if (waitForOTP) return;
  const mod = await import(join(BUGBOUNTY_DIR, 'otp', 'imap-client.js'));
  waitForOTP = mod.waitForOTP;
  disconnectIMAP = mod.disconnect;
}

// ─── Credential Vault ─────────────────────────────────────────────────────────

async function loadVault() {
  try {
    const raw = await readFile(CREDENTIALS_PATH, 'utf-8');
    return JSON.parse(raw);
  } catch {
    return { accounts: {}, updated: null };
  }
}

async function saveCredentials(target, account) {
  await mkdir(join(BUGBOUNTY_DIR, 'credentials'), { recursive: true });
  const vault = await loadVault();

  if (!vault.accounts[target]) {
    vault.accounts[target] = [];
  }

  vault.accounts[target].push({
    ...account,
    created: new Date().toISOString(),
  });
  vault.updated = new Date().toISOString();

  await writeFile(CREDENTIALS_PATH, JSON.stringify(vault, null, 2));
  console.log(`🔐 Credentials saved for ${target}`);
}

// ─── User Data Generation ─────────────────────────────────────────────────────

function generateUserData(overrides = {}) {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substring(2, 8);

  return {
    username: `testuser_${timestamp}`,
    email: overrides.email || null,  // null = use catch-all or generated
    password: `Test${random}!${timestamp.slice(-4)}`,
    firstName: 'Test',
    lastName: `User${timestamp.slice(-3)}`,
    ...overrides,
  };
}

// ─── Core Account Creation Flow ───────────────────────────────────────────────

/**
 * Create an account on a target application.
 *
 * @param {Object} options
 * @param {string} options.target      - Target identifier (e.g. 'acme-corp')
 * @param {string} options.profile     - Browser profile name to use
 * @param {string} options.signupUrl   - Signup page URL
 * @param {Function} options.fillForm  - async (page, userData) => void
 *        Fills the signup form. Called after navigating to signupUrl.
 *        The page is already at signupUrl. userData has {username, email, password, ...}
 * @param {string} options.otpSender   - Email address that sends the OTP
 * @param {Object} [options.userDataOverrides] - Override generated user data
 * @param {number} [options.otpTimeout] - Max wait for OTP (ms, default 120000)
 * @param {boolean} [options.headless]  - Run headless (default: false)
 * @param {Function} [options.afterOTP] - async (page, otpCode) => void
 *        Called after OTP is extracted. Use this to fill the verification form.
 * @param {Function} [options.afterSignup] - async (page) => void
 *        Called after signup is complete. Use for post-signup actions.
 * @returns {Promise<{userData, credentials, profile}>}
 */
export async function createAccount(options) {
  const {
    target,
    profile,
    signupUrl,
    fillForm,
    otpSender,
    userDataOverrides = {},
    otpTimeout = 120000,
    headless = false,
    afterOTP = null,
    afterSignup = null,
  } = options;

  if (!target || !profile || !signupUrl || !fillForm || !otpSender) {
    throw new Error('createAccount requires: target, profile, signupUrl, fillForm, otpSender');
  }

  await loadOTPModule();

  const userData = generateUserData(userDataOverrides);
  const profileDir = join(PROFILES_DIR, profile);

  console.log('');
  console.log('══════════════════════════════════════════════════════════════════');
  console.log(`  Creating account on: ${target}`);
  console.log(`  Profile: ${profile}`);
  console.log(`  Username: ${userData.username}`);
  console.log('══════════════════════════════════════════════════════════════════');
  console.log('');

  // Ensure profile directory exists
  await mkdir(profileDir, { recursive: true });

  // Launch persistent browser context
  console.log('🚀 Launching browser...');
  const context = await chromium.launchPersistentContext(profileDir, {
    headless,
    args: [
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-blink-features=AutomationControlled',
    ],
    viewport: { width: 1440, height: 900 },
  });

  const page = await context.newPage();

  try {
    // Step 1: Navigate to signup
    console.log(`📄 Navigating to ${signupUrl}...`);
    await page.goto(signupUrl, { waitUntil: 'networkidle' });

    // Step 2: Fill the signup form (target-specific)
    console.log('✍️  Filling signup form...');
    await fillForm(page, userData);
    console.log('   Form filled.');

    // Step 3: Submit the form
    console.log('📤 Submitting...');
    // The fillForm callback should click the submit button as the last action

    // Step 4: Wait for OTP
    console.log(`📧 Waiting for OTP from ${otpSender}...`);
    const { code: otpCode } = await waitForOTP({
      sender: otpSender,
      timeout: otpTimeout,
    });
    console.log(`   ✅ OTP received: ${otpCode}`);

    // Step 5: Handle OTP verification
    if (afterOTP) {
      console.log('🔐 Filling verification form...');
      await afterOTP(page, otpCode);
    } else {
      // Default: try to find and fill common verification input
      console.log('🔐 Attempting auto-fill of verification code...');
      const inputSelectors = [
        'input[type="text"][inputmode="numeric"]',
        'input[inputmode="numeric"]',
        'input[name*="code" i]',
        'input[name*="otp" i]',
        'input[name*="token" i]',
        'input[name*="verif" i]',
        'input[id*="code" i]',
        'input[id*="otp" i]',
        'input[id*="verif" i]',
        'input[placeholder*="code" i]',
        'input[placeholder*="otp" i]',
        'input[placeholder*="verif" i]',
      ];
      let filled = false;
      for (const sel of inputSelectors) {
        const input = page.locator(sel).first();
        if (await input.isVisible({ timeout: 1000 }).catch(() => false)) {
          await input.fill(otpCode);
          filled = true;
          console.log(`   Filled verification code into "${sel}"`);
          break;
        }
      }
      if (!filled) {
        console.log('   ⚠️  Could not auto-detect verification input. Using afterOTP callback is recommended.');
      }
    }

    // Step 6: Click verify/submit button if visible
    const verifyBtn = page.locator('button, input[type="submit"]').filter({
      hasText: /verify|confirm|submit|continue|next|activate/i
    }).first();
    if (await verifyBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
      await verifyBtn.click();
      console.log('   Clicked verify button.');
    }

    // Wait for redirect/success
    await page.waitForLoadState('networkidle').catch(() => {});
    await new Promise(r => setTimeout(r, 2000));

    // Step 7: Post-signup actions
    if (afterSignup) {
      await afterSignup(page);
    }

    // Step 8: Save credentials
    const account = {
      profile,
      username: userData.username,
      email: userData.email,
      password: userData.password,
      signupUrl,
      url: page.url(), // final URL after signup
    };
    await saveCredentials(target, account);

    console.log('');
    console.log('✅ Account created successfully!');
    console.log(`   Username: ${userData.username}`);
    console.log(`   Password: ${userData.password}`);
    console.log(`   Profile:  ${profile}`);
    console.log(`   Vault:    ${CREDENTIALS_PATH}`);

    return { account, profileDir };

  } catch (err) {
    console.error('❌ Account creation failed:', err.message);
    // Take a screenshot for debugging
    await page.screenshot({ path: join(BUGBOUNTY_DIR, 'cache', `error-${profile}.png`) });
    console.log(`   Screenshot saved to ~/.bugbounty/cache/error-${profile}.png`);
    throw err;
  } finally {
    await context.close();
    await disconnectIMAP();
  }
}

// ─── CLI ──────────────────────────────────────────────────────────────────────

async function main() {
  const args = process.argv.slice(2);
  const flags = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith('--')) {
      const key = args[i].replace(/^--/, '');
      const val = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : true;
      flags[key] = val;
    }
  }

  if (!flags.target || !flags.profile) {
    console.error('Usage: node scripts/create-account.js --target <target> --profile <profile>');
    console.error('');
    console.error('This is a template. Create a target-specific script like:');
    console.error('  scripts/create-account-acme.js');
    console.error('');
    console.error('See scripts/template-target.js for an example.');
    process.exit(1);
  }

  console.log('To use account creation, write a target-specific script.');
  console.log('See: ~/.bugbounty/scripts/template-target.js');
}

main().catch(err => {
  console.error('Fatal:', err.message);
  process.exit(1);
});
