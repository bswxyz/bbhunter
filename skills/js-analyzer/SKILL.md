---
name: js-analyzer
description: Use this skill when analyzing JavaScript bundles for hidden endpoints, API routes, secrets, admin paths, GraphQL schemas, feature flags, and attack surface. Invoke whenever starting recon on a target, when you have JS files to mine, or when looking for hidden functionality not exposed in the UI. JS bundle mining is the single highest-ROI bug bounty activity.
---

# JavaScript Analyzer Skill

JS bundles are where the money is hidden. The UI shows you what the developer wants you to
see. The JS shows you everything they BUILT — including admin endpoints they forgot about,
internal APIs, deprecated routes, hardcoded keys, and feature flags for unreleased features.

## What to Extract (In Priority Order)

### 1. API Endpoints (Highest Value)
Look for ALL of these patterns:
- Hardcoded URLs: `https://api.target.com/v1/...`
- Path strings: `"/api/v1/users"`, `"/admin/dashboard"`
- Template literals: `` `${apiBase}/internal/...` ``
- axios/fetch/$.ajax calls — find ALL endpoint references
- WebSocket URLs: `wss://`, `ws://`
- GraphQL endpoints: `/graphql`, `/api/graphql`, `/graphiql`

Capture method, path, and any default headers/params.

### 2. Source Maps (Goldmine)
Always check for these. They give you the original source code:
- `app.js.map`, `main.js.map`, `bundle.js.map`
- Webpack: `webpack://` references
- Vite: `__VITE__` chunks
- React DevTools internal references

If a `.map` file exists, you essentially get the source code. This is HUGE.
Tools: `sourcemapper -url ... -output ./src`

### 3. Feature Flags
Often reveal unreleased features in production:
- `isFeatureEnabled("admin_panel_v2")`
- `featureFlags.adminBilling = true`
- `enabledFeatures: ["beta_user_export", "internal_billing"]`
- LaunchDarkly/Optimizely/Split.io flag names

These flags often gate experimental functionality with weaker auth.

### 4. Hardcoded Secrets / Keys
Common patterns to grep for:
- AWS: `AKIA[A-Z0-9]{16}`, `aws_access_key_id`
- Google API: `AIza[0-9A-Za-z_-]{35}`
- Stripe: `sk_live_`, `sk_test_`, `pk_live_`
- GitHub: `ghp_`, `gho_`, `ghs_`
- Slack: `xoxp-`, `xoxb-`, `xoxa-`
- Bearer/JWT tokens hardcoded
- Firebase config (publicly OK, but check for anon DB rules)
- Sentry DSN (org info)
- Mapbox tokens
- Algolia keys (often expose search admin)

### 5. Admin / Internal Paths
- `/admin`, `/admin/v2`, `/_admin`, `/internal`, `/staff`
- `/debug`, `/health`, `/metrics`, `/_status`
- `/internal-api/`, `/svc/`
- Backdoor routes: `/dev`, `/test`, `/deploy`

### 6. Hidden Parameters
Look for parameter names referenced in JS but not in normal UI flow:
- `isAdmin`, `is_admin`, `admin=true`
- `bypass`, `debug`, `force`
- `internal`, `staff_override`
- `userId` parameters that aren't normally exposed

### 7. GraphQL Schema Information
Even without introspection enabled, JS often contains:
- Query/mutation names
- Type definitions in TS interfaces
- Apollo cache keys revealing data shape
- Variable names showing what fields exist

### 8. Routes / Page Paths
Extract all client-side routes (React Router, Vue Router, Next.js):
- `<Route path="/admin/users" />`
- `pages: ['/dashboard', '/admin', '/billing']`
- These reveal pages even non-admins can sometimes access

## Methodology

### Step 1 — Gather All JS
```bash
# From a running app, get all loaded JS:
# 1. View page source, extract all <script src="..."> URLs
# 2. Check Network tab for all .js files loaded
# 3. Use waybackurls/gau to find historical JS URLs
waybackurls target.com | grep -E "\.js(\?|$)" | sort -u

# Also check:
katana -u target.com -d 5 -jc | grep -E "\.js$"
```

### Step 2 — Beautify & Source-Map
```bash
# Beautify all JS for human reading
for f in *.js; do prettier "$f" > "${f%.js}.pretty.js"; done

# Try to find source maps
for f in *.js; do
  curl -s "${f}.map" -o "${f}.map" && echo "FOUND: ${f}.map"
done

# If found, extract original source
sourcemapper -url ./bundle.js.map -output ./extracted-source/
```

### Step 3 — Mine Systematically
```bash
# Endpoints
grep -rEho '"/api/[a-zA-Z0-9/_-]+"' . | sort -u
grep -rEho 'https?://[a-zA-Z0-9.-]+/[a-zA-Z0-9/_-]+' . | sort -u

# Routes
grep -rEh 'path:\s*"[^"]+"' . | sort -u

# Feature flags
grep -rEh 'feature[A-Z][a-zA-Z]*|isEnabled\(' . | sort -u

# Possible secrets (high false positive — verify each)
grep -rEh '(api[_-]?key|secret|token|password)\s*[:=]\s*"[^"]{20,}"' . | sort -u

# AWS keys specifically
grep -rEho 'AKIA[A-Z0-9]{16}' .

# Internal paths
grep -rEho '"/(admin|internal|debug|_[a-z]+|staff)[^"]*"' . | sort -u
```

### Step 4 — Cross-Reference
For each interesting endpoint found:
1. Test it without auth → does it require auth?
2. Test it with low-priv user → can low-priv access admin functions?
3. Try OPTIONS → what methods are allowed?
4. Try parameter pollution / mass assignment
5. Compare with documented public APIs — gaps are interesting

## High-Value Patterns to Investigate

### "graphql" + "introspection"
If you find references to introspection in JS, the prod endpoint may have it disabled
but staging/internal may not. Try variations.

### Admin SDK references
`firebase.initializeApp` with admin config, AWS SDK calls in client → keys to investigate.

### Internal tooling embedded
Search for: Datadog, Sentry, FullStory, Pendo, Segment — sometimes their config reveals
internal endpoints.

### Webpack chunk listings
Webpack often has a chunk manifest like `__webpack_require__.f.j` that lists all dynamically
loaded chunks by ID. Each chunk may contain admin functionality lazy-loaded only for admins.

### Service Worker paths
Service workers can intercept requests, sometimes revealing API patterns:
- Check `/sw.js`, `/service-worker.js`, `/serviceWorker.js`

## Output

After mining, write to `notes/js-analysis.md`:

```markdown
# JS Bundle Analysis — [target]

## Bundles Analyzed
- main.abc123.js (2.1MB, beautified)
- vendor.xyz789.js (5.3MB)
- chunk-15.js (admin-related)

## API Endpoints Discovered
| Method | Endpoint | Auth | Notes |
|--------|----------|------|-------|
| GET | /api/v1/users | required | standard |
| POST | /api/internal/users/{id}/impersonate | ? UNTESTED | INTERESTING |
| GET | /api/admin/billing/export | ? UNTESTED | HIGH PRIORITY |

## Source Maps
- app.js.map: FOUND, extracted to ./source/
- vendor.js.map: not present

## Hardcoded Tokens / Keys
- Mapbox public token: pk.eyJ... (low risk, public key)
- Firebase config: present, default DB rules to verify
- NO live AWS/Stripe/etc found

## Feature Flags Found
- admin_v2_enabled
- billing_export_beta
- internal_user_impersonation
- staff_override_mode

## Internal / Admin Paths
- /api/internal/* (12 endpoints found)
- /api/admin/* (7 endpoints found)
- /staff (route exists in client)

## Routes (Client-Side)
[full list]

## Priority Investigations
1. POST /api/internal/users/{id}/impersonate — sounds like staff impersonation, check auth
2. GET /api/admin/billing/export — sounds like data export, check IDOR
3. Feature flag "internal_user_impersonation" — explore what enables this
```

Then add each interesting endpoint to `leads/` for follow-up.
