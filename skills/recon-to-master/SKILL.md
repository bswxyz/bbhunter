---
name: recon-to-master
description: ONE-CALL complete bug bounty recon pipeline. Runs all 13 phases. Use when the user says "recon <target>", "scan <target>", "run recon on <target>", "full recon", or any variation.
---

# RECON-TO-MASTER — One-Call Full Pipeline

## PRIMARY INTERFACE: `bbhunter`

The `bbhunter` CLI is the unified entry point. All recon + hunting is one command:

```bash
# Quick scan (5 phases, ~8 min)
bbhunter recon target.com --fast

# Standard scan (all 13 phases, ~20 min)
bbhunter recon target.com

# Deep scan (all 13 phases, aggressive brute force)
bbhunter recon target.com --deep

# With program name for organized output
bbhunter recon target.com --program hackerone

# After recon: start hunting
bbhunter hunt target.com

# View findings summary
bbhunter report target.com

# Check system status
bbhunter status
```

If `bbhunter` is not on your PATH, use the full path:
```bash
~/.bugbounty/bbhunter recon target.com --fast
```

Or run the pipeline directly:
```bash
~/.bugbounty/scripts/recon-to-master.sh target.com --fast
```

## Phases (13 Total)

1. **Passive Subdomain Enum** — subfinder, assetfinder, crt.sh, amass
2. **Active Bruteforce** — puredns, gotator permutations
3. **Infrastructure Mapping** — ASN, CIDR, reverse DNS
4. **WAF Detection & Origin IP** — wafw00f, favicon hash
5. **DNS Resolution & Live Hosts** — dnsx, httpx with tech-detect
6. **Virtual Host Enumeration** — ffuf Host header fuzzing
7. **URL & Endpoint Discovery** — waybackurls, gau, katana, gospider, hakrawler
8. **JavaScript Analysis** — JS download, regex secret extraction, trufflehog
9. **Directory & Sensitive Files** — ffuf, sensitive path probe
10. **GitHub Intelligence** — code search, dork generation
11. **Port Scanning** — naabu, nmap service fingerprint
12. **Nuclei Vulnerability Scan** — critical/high/medium/CVE
13. **Subdomain Takeover** — CNAME check, subzy, S3 bucket

## Output: targets/<program>/recon/<timestamp>/

Key files: live-hosts.txt, urls/all-urls.txt, js/secrets.txt, scans/nuclei-*.txt, takeover/subzy-results.txt, fingerprints/tech-stacks.txt, state.json

## Agent Steps

1. Verify target is in scope
2. Choose mode (fast/standard/deep)
3. Run: `bbhunter recon <target>` (or `~/.bugbounty/bbhunter recon <target>`)
4. Monitor output — critical nuclei findings will surface during the run
5. Summarize findings to the user
6. Route to hunt skills based on findings
