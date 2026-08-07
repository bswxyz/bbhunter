# Private Memory Index

_Last updated: 2026-08-07T17:00:39.114Z_

---

## Findings

### google-cloud-vrp

- **[CRITICAL]** Vertex AI Custom Job → Project Takeover via CC SA impersonation (wont-fix, 8/6/2026)
- **[HIGH]** Cloud Build Steps Expose Compute Engine SA Token via Metadata Server (rejected-p10, 8/6/2026)

## Patterns

### anti-pattern
- **actAs kills privilege delta**: Any Cloud Build/App Engine/Cloud Function chain that requires iam.serviceAccounts.actAs is a dead end — actAs on a SA is documented as granting that SA's permissions, so the delta is always zero.
- **Editor 2026 != Editor pre-2024**: roles/editor in 2026 has been stripped of storage.objects.*, secretmanager.versions.access, and setIamPolicy. Always verify role permissions live before claiming impact.

### gadget
- **GCP service agent email encodes project number**: Google service agent emails follow the pattern service-{PROJECT_NUMBER}@gcp-sa-*.iam.gserviceaccount.com. Extract the project number to discover target service accounts.

### technique
- **metadata server token theft from managed VMs**: Any GCP product that runs customer code on a VM exposes the VM's SA token via metadata.google.internal. Check what SA is attached and what permissions it has.

## Recent Sessions

- **8/7/2026** — google-cloud-vrp (1.0h, 0 found, 3 killed)
- **8/7/2026** — test-target (0.1h, 0 found, 1 killed)
- **8/6/2026** — google-cloud-vrp (8.0h, 1 found, 4 killed)
