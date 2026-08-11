"""Differential authorization analysis.

Core detection logic. For the SAME request (method + path + query + body) issued as
multiple identities, compare responses. A likely authorization flaw looks like:

  attacker_a (owner)      -> 200, sensitive data
  attacker_b (unrelated)  -> 200, SAME sensitive data   <-- horizontal IDOR
  unauth                  -> 200, SAME sensitive data   <-- missing auth entirely

We flag when a lower-privilege identity gets a 2xx whose body materially matches (or is a
superset of interesting fields) a higher-privilege identity's 2xx. Existence-enumeration
(different status only, no data) is explicitly NOT flagged — that was the biggest source
of noise in the writeup.
"""
from __future__ import annotations

from dataclasses import dataclass

from store import Operation

# Privilege ordering: lower index = lower privilege. Anything that should NOT see A's
# data but does = finding. Configurable per target.
DEFAULT_PRIV_ORDER = ["unauth", "attacker_b", "attacker_a"]

# Response fields that suggest real data (not just an echo of your own request).
INTERESTING_KEYS = {
    "email", "emailaddress", "phone", "phonenumber", "gaiaid", "userid", "name",
    "displayname", "address", "token", "secret", "key", "ssn", "dob", "creator",
    "owner", "contactemails", "members", "users",
}


@dataclass
class Finding:
    method_id: str
    lower_identity: str
    higher_identity: str
    lower_op: str
    higher_op: str
    severity: str
    reason: str


def _flatten_keys(obj, acc: set[str]) -> None:
    if isinstance(obj, dict):
        for k, v in obj.items():
            acc.add(k.lower().replace("_", ""))
            _flatten_keys(v, acc)
    elif isinstance(obj, list):
        for v in obj[:50]:
            _flatten_keys(v, acc)


def _interesting_hit(body) -> set[str]:
    keys: set[str] = set()
    _flatten_keys(body, keys)
    return keys & INTERESTING_KEYS


def _priv(identity: str, order: list[str]) -> int:
    return order.index(identity) if identity in order else len(order)


def analyze(ops: list[Operation], priv_order: list[str] | None = None) -> list[Finding]:
    order = priv_order or DEFAULT_PRIV_ORDER
    findings: list[Finding] = []

    # group ops by the logical request (same method + same request url+body)
    groups: dict[tuple, list[Operation]] = {}
    for op in ops:
        key = (op.method_id, op.request.get("url"), str(op.request.get("body")))
        groups.setdefault(key, []).append(op)

    for _, group in groups.items():
        ok = [o for o in group if 200 <= o.status < 300]
        if len(ok) < 2:
            continue
        for hi in ok:
            for lo in ok:
                if lo is hi:
                    continue
                if _priv(lo.identity, order) >= _priv(hi.identity, order):
                    continue  # lo is not actually lower privilege
                hits = _interesting_hit(lo.response_body)
                if not hits:
                    continue  # 200 but no sensitive data -> not a finding (kills noise)
                same = lo.response_hash == hi.response_hash
                shared = hits & _interesting_hit(hi.response_body)
                if same or shared:
                    sev = "HIGH" if lo.identity == "unauth" else "MEDIUM"
                    if {"email", "phone", "token", "secret", "ssn"} & hits:
                        sev = "CRITICAL" if lo.identity == "unauth" else "HIGH"
                    findings.append(Finding(
                        method_id=lo.method_id,
                        lower_identity=lo.identity,
                        higher_identity=hi.identity,
                        lower_op=lo.op_id,
                        higher_op=hi.op_id,
                        severity=sev,
                        reason=(f"{lo.identity} received 2xx exposing "
                                f"{sorted(hits)} that only {hi.identity} should see"
                                + (" (identical body)" if same else " (shared sensitive fields)")),
                    ))
    return findings
