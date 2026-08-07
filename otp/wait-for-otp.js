#!/usr/bin/env node
/**
 * CLI: Wait for an OTP code from a specific sender.
 *
 * Usage:
 *   node otp/wait-for-otp.js --sender "noreply@target.com" [--timeout 120] [--subject "verify"]
 *
 * Prints the extracted code to stdout on success.
 */

import { waitForOTP, disconnect } from './imap-client.js';

const args = process.argv.slice(2);
const flags = {};
for (let i = 0; i < args.length; i++) {
  if (args[i].startsWith('--')) {
    const key = args[i].replace(/^--/, '');
    const val = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : true;
    flags[key] = val;
  }
}

if (!flags.sender) {
  console.error('Usage: node otp/wait-for-otp.js --sender "noreply@target.com" [--timeout 120] [--subject "verify"]');
  process.exit(1);
}

const timeout = parseInt(flags.timeout || '120') * 1000;

try {
  const result = await waitForOTP({
    sender: flags.sender,
    subject: flags.subject || null,
    timeout,
    interval: 5000,
  });
  // Output just the code for piping into other scripts
  console.log(result.code);
} catch (err) {
  console.error('ERROR:', err.message);
  process.exit(1);
} finally {
  await disconnect();
}
