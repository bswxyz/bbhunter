"""Offline end-to-end proof (PC or GTFO for the harness itself).

Spins up a LOCAL mock API on 127.0.0.1 with two endpoints:
  /v1/users/{id}/profile  -> BROKEN: returns PII regardless of who calls (the bug)
  /v1/users/{id}/settings -> SAFE:   returns 403 unless the caller owns the row

Then it builds a discovery doc for those endpoints, runs the harness as three identities
(attacker_a = owner, attacker_b = other user, unauth), and shows the differ catching the
broken endpoint and NOT flagging the safe one. Proves the full loop with zero live traffic.

Run:  python3 demo.py
"""
from __future__ import annotations

import json
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

from discovery import parse_discovery
from probe import Prober
from runner import GroupRunner
from store import Store

PORT = 8799

# who owns what, and which token maps to which user
TOKENS = {"tok_a": "user_a", "tok_b": "user_b"}   # attacker_a owns user_a, etc.
PII = {
    "user_a": {"name": "Alice", "email": "alice@example.com", "phone": "+15550001"},
    "user_b": {"name": "Bob", "email": "bob@example.com", "phone": "+15550002"},
}


class MockAPI(BaseHTTPRequestHandler):
    def log_message(self, *a):  # silence
        pass

    def _who(self):
        auth = self.headers.get("Authorization", "")
        tok = auth.replace("Bearer ", "").strip()
        return TOKENS.get(tok)

    def _json(self, code, body):
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps(body).encode())

    def do_GET(self):
        parts = self.path.strip("/").split("/")
        # /v1/users/{id}/profile|settings
        if len(parts) == 4 and parts[0] == "v1" and parts[1] == "users":
            target_id, kind = parts[2], parts[3]
            caller = self._who()
            if kind == "profile":
                # BROKEN: no ownership check at all — returns PII to anyone
                if target_id in PII:
                    return self._json(200, PII[target_id])
                return self._json(404, {"error": "not found"})
            if kind == "settings":
                # SAFE: only the owner sees it
                if caller == target_id:
                    return self._json(200, {"theme": "dark", "notifications": True})
                return self._json(403, {"error": "forbidden"})
        self._json(404, {"error": "no route"})


def build_discovery() -> dict:
    return {
        "kind": "discovery#restDescription",
        "baseUrl": f"http://127.0.0.1:{PORT}/",
        "resources": {
            "users": {
                "methods": {
                    "getProfile": {
                        "id": "mock.users.getProfile", "httpMethod": "GET",
                        "flatPath": "v1/users/{id}/profile",
                        "parameters": {"id": {"location": "path"}},
                    },
                    "getSettings": {
                        "id": "mock.users.getSettings", "httpMethod": "GET",
                        "flatPath": "v1/users/{id}/settings",
                        "parameters": {"id": {"location": "path"}},
                    },
                }
            }
        },
    }


def main():
    server = HTTPServer(("127.0.0.1", PORT), MockAPI)
    t = threading.Thread(target=server.serve_forever, daemon=True)
    t.start()
    try:
        methods = parse_discovery(build_discovery())
        store = Store("/tmp/authz_demo_ops.jsonl")
        # fresh run each time
        import os
        if os.path.exists(store.path):
            os.remove(store.path)
            store = Store(store.path)

        identities = {
            "attacker_a": {"headers": {"Authorization": "Bearer tok_a"}},  # owns user_a
            "attacker_b": {"headers": {"Authorization": "Bearer tok_b"}},  # owns user_b
            "unauth": {"headers": {}},
        }
        prober = Prober(store, identities, dry_run=False)

        # Each identity probes user_a's resources. Only attacker_a should legitimately
        # see user_a's data. If B or unauth also sees it -> finding.
        def vp(method):
            return [{"path_values": {"id": "user_a"}, "note": "target=user_a"}]

        runner = GroupRunner(prober, list(identities.keys()), variable_provider=vp)
        runner.run_group("user-data", methods)

        gaps = runner.assert_complete(methods)
        print(f"[coverage] gaps: {gaps if gaps else 'none — all methods probed by all identities'}")

        findings = runner.findings(priv_order=["unauth", "attacker_b", "attacker_a"])
        print(f"\n[differ] {len(findings)} finding(s):")
        for f in findings:
            print(f"  - {f.severity}  {f.method_id}")
            print(f"      {f.reason}")
            print(f"      evidence: lower={f.lower_op} higher={f.higher_op} "
                  f"(replay with Prober.replay)")

        # sanity: prove replay works (re-verify the first finding's op)
        if findings:
            rep = prober.replay(findings[0].lower_op)
            print(f"\n[replay] re-ran {findings[0].lower_op} -> "
                  f"status {rep.status}, still exposes data: "
                  f"{'yes' if rep.status==200 else 'no'} (new op {rep.op_id})")

        # expected: getProfile flagged (HIGH/CRITICAL), getSettings NOT flagged
        flagged = {f.method_id for f in findings}
        ok = "mock.users.getProfile" in flagged and "mock.users.getSettings" not in flagged
        print(f"\n[result] harness correct: {ok} "
              f"(expected getProfile flagged, getSettings clean)")
    finally:
        server.shutdown()


if __name__ == "__main__":
    main()
