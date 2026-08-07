/**
 * IMAP OTP Retriever for Bug Bounty Account Creation
 *
 * Connects to an IMAP inbox (Gmail, Outlook, etc.), polls for new verification
 * emails, extracts OTP/verification codes, and returns them for automated
 * account creation flows.
 *
 * Prerequisites:
 *   - Gmail: Enable IMAP + create an App Password (https://myaccount.google.com/apppasswords)
 *   - Outlook: Enable IMAP + use app password if 2FA is on
 *
 * Usage:
 *   import { waitForOTP, pollInbox } from './otp/imap-client.js';
 *
 *   const code = await waitForOTP({
 *     sender: 'noreply@target.com',
 *     timeout: 120000,
 *   });
 */

import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';

// ─── Configuration ────────────────────────────────────────────────────────────

const DEFAULT_CONFIG = {
  // IMAP server settings (override via ~/.bugbounty/otp/config.json)
  host: 'imap.gmail.com',
  port: 993,
  secure: true,

  // Auth — set these in ~/.bugbounty/otp/config.json
  auth: {
    user: '',       // e.g. 'mytestemail@gmail.com'
    pass: '',       // App Password (NOT your real password)
  },

  // Logging
  debug: false,
};

let cachedConfig = null;

async function loadConfig() {
  if (cachedConfig) return cachedConfig;
  try {
    const { readFile } = await import('node:fs/promises');
    const { homedir } = await import('node:os');
    const { join } = await import('node:path');
    const raw = await readFile(join(homedir(), '.bugbounty', 'otp', 'config.json'), 'utf-8');
    const fileConfig = JSON.parse(raw);
    cachedConfig = { ...DEFAULT_CONFIG, ...fileConfig, auth: { ...DEFAULT_CONFIG.auth, ...fileConfig.auth } };
    return cachedConfig;
  } catch {
    // No config file — user must provide config programmatically
    cachedConfig = { ...DEFAULT_CONFIG };
    return cachedConfig;
  }
}

// ─── OTP Extraction ───────────────────────────────────────────────────────────

/**
 * Common OTP/verification code patterns found in emails.
 * Covers: "123456", "123-456", "ABC-123", "Your code is 123456"
 */
const OTP_PATTERNS = [
  // Standalone 4-8 digit codes (most common)
  /\b(\d{4,8})\b/,
  // Codes with dashes: 123-456
  /\b(\d{3}[-]\d{3})\b/,
  // Alphanumeric codes: ABC123, XYZ-789
  /\b([A-Z0-9]{6,8})\b/,
  // "code is 123456" / "code: 123456" / "OTP: 123456"
  /(?:code|otp|pin|token|verification)[:\s]+(\d{4,8})\b/i,
  // "verification code 123456"
  /verification\s+(?:code|number)[:\s]+(\d{4,8})\b/i,
  // Links like /verify?code=abc123
  /[?&](?:code|token|otp|verify)=([A-Za-z0-9_-]{5,64})/i,
];

/**
 * Extract the most likely OTP/verification code from email text.
 * Returns { code, method } or null.
 */
function extractOTP(text, html) {
  const searchText = [text, html].filter(Boolean).join(' ');

  for (const pattern of OTP_PATTERNS) {
    const match = searchText.match(pattern);
    if (match) {
      // Skip common false positives: years (2023-2026), file sizes
      const code = match[1];
      if (/^(19|20)\d{2}$/.test(code)) continue;  // skip years
      if (/^\d{1,3}$/.test(code)) continue;        // skip 1-3 digit numbers (too short for OTP)

      return {
        code: code.replace(/[-]/g, ''),  // normalize: remove dashes
        raw: match[1],
        source: pattern.source,
      };
    }
  }
  return null;
}

// ─── IMAP Client ──────────────────────────────────────────────────────────────

let client = null;
let connectionPromise = null;

/**
 * Get or create an IMAP connection. Reuses existing connection.
 */
async function getClient(userConfig = {}) {
  if (client && client.usable) return client;

  // If a connection is in progress, wait for it
  if (connectionPromise) return connectionPromise;

  connectionPromise = (async () => {
    const config = { ...(await loadConfig()), ...userConfig };

    if (!config.auth.user || !config.auth.pass) {
      throw new Error(
        'IMAP credentials not configured.\n' +
        'Create ~/.bugbounty/otp/config.json with:\n' +
        '  { "host": "imap.gmail.com", "port": 993, "secure": true,\n' +
        '    "auth": { "user": "you@gmail.com", "pass": "your-app-password" } }'
      );
    }

    client = new ImapFlow({
      host: config.host,
      port: config.port,
      secure: config.secure,
      auth: config.auth,
      logger: config.debug ? console.log : false,
    });

    await client.connect();
    return client;
  })();

  await connectionPromise;
  connectionPromise = null;
  return client;
}

/**
 * Close the IMAP connection.
 */
async function closeClient() {
  if (client) {
    try { await client.logout(); } catch {}
    client = null;
    connectionPromise = null;
  }
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Poll the INBOX for emails matching the given criteria.
 *
 * @param {Object} options
 * @param {string} [options.sender]    - Filter by From address (partial match)
 * @param {string} [options.subject]   - Filter by Subject (partial match)
 * @param {number} [options.sinceMs]   - Only look at emails since this timestamp
 * @param {number} [options.maxResults] - Max emails to return (default: 10)
 * @param {Object} [options.imapConfig] - Override IMAP config
 * @returns {Promise<Array<{uid, subject, from, date, text, html, otp}>>}
 */
export async function pollInbox(options = {}) {
  const {
    sender = null,
    subject = null,
    sinceMs,
    maxResults = 10,
    imapConfig = {},
  } = options;
  // Default to last 5 minutes, but allow null to mean "no filter"
  const effectiveSince = sinceMs !== undefined ? sinceMs : Date.now() - 300000;

  const imap = await getClient(imapConfig);
  const mbox = await imap.mailboxOpen('INBOX');

  // Fetch recent messages by sequence range (2-arg API — reliably returns source)
  const fetchCount = Math.min(maxResults * 5, 100);
  const startSeq = Math.max(1, mbox.exists - fetchCount + 1);
  const range = `${startSeq}:*`;

  const messages = [];
  const generator = imap.fetch(range, { envelope: true, source: true });

  for await (const msg of generator) {
    if (messages.length >= maxResults) break;

    try {
      const parsed = await simpleParser(msg.source);
      const text = parsed.text || '';
      const html = parsed.html || '';
      const fromAddr = parsed.from?.value?.[0]?.address || '';
      const fromName = parsed.from?.value?.[0]?.name || '';
      const subj = parsed.subject || '';
      const date = parsed.date || null;

      // Apply filters
      if (sender && !fromAddr.toLowerCase().includes(sender.toLowerCase()) &&
          !fromName.toLowerCase().includes(sender.toLowerCase())) {
        continue;
      }
      if (subject && !subj.toLowerCase().includes(subject.toLowerCase())) {
        continue;
      }
      // Client-side date filter (replaces IMAP SINCE)
      if (effectiveSince && date) {
        const msgDate = new Date(date);
        if (msgDate < new Date(effectiveSince)) {
          continue;
        }
      }

      const otp = extractOTP(text, html);

      messages.push({
        uid: msg.uid,
        subject: subj,
        from: `${fromName} <${fromAddr}>`,
        date: date ? new Date(date) : null,
        text: text.substring(0, 1000),  // truncated for context
        otp,
      });
    } catch (err) {
      // Skip unparseable messages
      if (imapConfig.debug) console.error('Parse error:', err.message);
    }
  }

  return messages;
}

/**
 * Wait for an OTP code to arrive in the inbox.
 * Polls every `interval` ms until `timeout` ms.
 *
 * @param {Object} options
 * @param {string} options.sender     - Filter by sender (e.g. 'noreply@target.com')
 * @param {string} [options.subject]  - Filter by subject
 * @param {number} [options.timeout]  - Max wait time in ms (default: 120000 = 2 min)
 * @param {number} [options.interval] - Poll interval in ms (default: 5000 = 5 sec)
 * @param {Object} [options.imapConfig]
 * @returns {Promise<{code: string, email: Object}>}
 */
export async function waitForOTP(options = {}) {
  const {
    sender,
    subject = null,
    timeout = 120000,
    interval = 5000,
    imapConfig = {},
  } = options;

  if (!sender) {
    throw new Error('waitForOTP requires a `sender` filter (e.g. "noreply@target.com")');
  }

  console.log(`📧 Waiting for OTP from "${sender}" (timeout: ${timeout / 1000}s)...`);

  const startTime = Date.now();
  const startWindow = new Date(startTime - 60000); // check emails from 1 min before call

  while (Date.now() - startTime < timeout) {
    const messages = await pollInbox({
      sender,
      subject,
      sinceMs: startWindow.getTime(),
      maxResults: 5,
      imapConfig,
    });

    for (const msg of messages) {
      if (msg.otp) {
        console.log(`✅ OTP found: ${msg.otp.code} (from "${msg.subject}")`);
        return { code: msg.otp.code, email: msg };
      }
    }

    // Wait before polling again
    await new Promise(resolve => setTimeout(resolve, interval));

    // Progress indicator
    const elapsed = Math.round((Date.now() - startTime) / 1000);
    if (elapsed % 15 === 0) {
      console.log(`   Still waiting... (${elapsed}s elapsed)`);
    }
  }

  throw new Error(`OTP not received from "${sender}" within ${timeout / 1000}s`);
}

/**
 * Mark messages as read by UID.
 */
export async function markRead(uids, imapConfig = {}) {
  const imap = await getClient(imapConfig);
  await imap.messageFlagsAdd(uids, ['\\Seen'], { uid: true });
}

/**
 * Clean up — close IMAP connection.
 */
export async function disconnect() {
  await closeClient();
}
