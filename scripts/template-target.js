/**
 * Target-Specific Account Creation Script — TEMPLATE
 *
 * Copy this file and customize it for each bug bounty target.
 * Example: cp template-target.js create-account-acme.js
 *
 * The only thing you need to customize is the fillForm function —
 * it tells Playwright how to fill the target's signup form.
 *
 * Usage:
 *   node scripts/create-account-acme.js
 */

import { createAccount } from './create-account.js';

// ─── TARGET CONFIGURATION ─────────────────────────────────────────────────────

const CONFIG = {
  target: 'acme-corp',                    // program identifier
  profile: 'user1-acme',                  // browser profile name
  signupUrl: 'https://app.acme.com/signup',
  otpSender: 'noreply@acme.com',         // who sends the verification email
  headless: false,                        // set to true for headless
};

// ─── FORM FILLER — CUSTOMIZE THIS ────────────────────────────────────────────
//
// Use Playwright selectors to find and fill form fields.
// userData = { username, email, password, firstName, lastName }
//
// Tips:
//   - Use page.locator('selector').fill(value) for text inputs
//   - Use page.locator('selector').click() for buttons/checkboxes
//   - Use browser DevTools to find selectors: right-click → Copy → Copy selector
//   - Prefer data-testid, name, id, or aria-label over CSS classes
//   - Click the submit/signup button as the last action

async function fillForm(page, userData) {
  // === EXAMPLE — replace with actual selectors ===

  // Name fields
  await page.locator('input[name="firstName"]').fill(userData.firstName);
  await page.locator('input[name="lastName"]').fill(userData.lastName);

  // Email
  await page.locator('input[name="email"]').fill(userData.email);

  // Username (if separate from email)
  // await page.locator('input[name="username"]').fill(userData.username);

  // Password
  await page.locator('input[name="password"]').fill(userData.password);
  // Confirm password if present
  // await page.locator('input[name="confirmPassword"]').fill(userData.password);

  // Check "I agree to terms" if present
  // const terms = page.locator('input[type="checkbox"]').first();
  // if (await terms.isVisible()) await terms.check();

  // Submit
  await page.locator('button[type="submit"]').click();
}

// ─── OTP VERIFICATION — CUSTOMIZE IF NEEDED ──────────────────────────────────

async function afterOTP(page, otpCode) {
  // Default: auto-detect verification input (works for most sites)
  // Customize if the target has an unusual verification UI.
  //
  // Example: if the target uses 6 separate single-digit inputs:
  //   const digits = otpCode.split('');
  //   for (let i = 0; i < digits.length; i++) {
  //     await page.locator(`input[data-index="${i}"]`).fill(digits[i]);
  //   }
}

// ─── POST-SIGNUP — OPTIONAL ──────────────────────────────────────────────────

async function afterSignup(page) {
  // Things you might want to do after signup:
  // - Screenshot the dashboard
  //   await page.screenshot({ path: 'post-signup.png' });
  // - Extract session tokens
  //   const cookies = await page.context().cookies();
  // - Navigate to specific pages
  //   await page.goto('https://app.acme.com/settings');
}

// ─── RUN ──────────────────────────────────────────────────────────────────────

(async () => {
  try {
    const result = await createAccount({
      ...CONFIG,
      fillForm,
      afterOTP,
      afterSignup,
    });
    console.log('\n✅ Done! Account ready for testing.');
    console.log(`   Profile: ${result.account.profile}`);
    console.log(`   Email:   ${result.account.email}`);
  } catch (err) {
    console.error('\n❌ Failed:', err.message);
    process.exit(1);
  }
})();
