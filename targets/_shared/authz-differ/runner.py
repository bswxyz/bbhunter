"""Group-based orchestration + forced-completion coverage.

Mirrors the writeup's two anti-laziness mechanisms:
  1. Endpoints are tested in logical GROUPS, not all at once.
  2. A "forced completion" check: every in-scope method must get >= 1 probe from every
     configured identity before the run is allowed to report "done". This is the
     Ralph-Wiggum loop that stopped the AI from quitting early.

This runner is deterministic scaffolding. In real use an AI would choose the variable
values (IDs, bodies) per method; here we accept a `variable_provider` callback so you can
plug in an AI or a static table. Nothing sends unless identities have real auth + base_url.
"""
from __future__ import annotations

from collections import defaultdict
from typing import Callable

from differ import Finding, analyze
from discovery import Method
from probe import Prober

# variable_provider(method) -> list of probe specs:
#   {"path_values": {...}, "query": {...}, "body": {...}, "note": "..."}
VariableProvider = Callable[[Method], list[dict]]


def default_variables(method: Method) -> list[dict]:
    """Cheap default: fill unknowns with common probe values (from the blog's prompt)."""
    fillers = ["1", "2", "me", "test", "default", "00000000-0000-0000-0000-000000000000"]
    specs = []
    for val in fillers[:3]:
        pv = {p: val for p in method.path_params}
        specs.append({"path_values": pv, "query": {}, "body": None,
                      "note": f"filler={val}"})
    return specs


class GroupRunner:
    def __init__(self, prober: Prober, identities: list[str],
                 variable_provider: VariableProvider = default_variables):
        self.prober = prober
        self.identities = identities
        self.vp = variable_provider
        self.coverage: dict[str, set[str]] = defaultdict(set)  # method_id -> identities probed

    def run_group(self, group_name: str, methods: list[Method]) -> None:
        print(f"[group] {group_name}: {len(methods)} methods x {len(self.identities)} identities")
        for m in methods:
            for spec in self.vp(m):
                for ident in self.identities:
                    self.prober.probe(m, ident,
                                      path_values=spec.get("path_values"),
                                      query=spec.get("query"),
                                      body=spec.get("body"),
                                      note=f"{group_name}:{spec.get('note','')}")
                    self.coverage[m.id].add(ident)

    def assert_complete(self, methods: list[Method]) -> list[str]:
        """Return list of coverage gaps. Empty list == fully covered (may report done)."""
        gaps = []
        for m in methods:
            missing = set(self.identities) - self.coverage.get(m.id, set())
            if missing:
                gaps.append(f"{m.id}: not probed as {sorted(missing)}")
        return gaps

    def findings(self, priv_order: list[str] | None = None) -> list[Finding]:
        return analyze(self.prober.store.all(), priv_order)
