"""Operation store + replay.

The single most important idea in the writeup: every probe gets an op_id, the exact
request/response is persisted, and any finding references op_ids so it can be REPLAYED
and verified rather than trusted. "Without one-click confirm, AI output is unusable noise."

Operations are appended to a JSONL file. Replay re-sends the stored request verbatim.
"""
from __future__ import annotations

import hashlib
import json
import os
from dataclasses import asdict, dataclass, field
from typing import Any


@dataclass
class Operation:
    op_id: str
    identity: str                 # which identity made the call ("attacker_a", "unauth", ...)
    method_id: str
    request: dict                 # {url, method, headers, body}
    status: int
    response_body: Any
    response_hash: str = ""
    note: str = ""

    def __post_init__(self):
        if not self.response_hash:
            self.response_hash = self.body_hash(self.response_body)

    @staticmethod
    def body_hash(body: Any) -> str:
        raw = json.dumps(body, sort_keys=True, default=str).encode()
        return hashlib.sha256(raw).hexdigest()[:16]


class Store:
    def __init__(self, path: str):
        self.path = path
        self._counter = 0
        self._ops: dict[str, Operation] = {}
        if os.path.exists(path):
            self._load()

    def _load(self) -> None:
        with open(self.path) as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                d = json.loads(line)
                op = Operation(**d)
                self._ops[op.op_id] = op
                self._counter = max(self._counter, int(op.op_id.split("_")[-1]))

    def next_id(self) -> str:
        self._counter += 1
        return f"op_{self._counter:04d}"

    def add(self, op: Operation) -> Operation:
        self._ops[op.op_id] = op
        with open(self.path, "a") as f:
            f.write(json.dumps(asdict(op), default=str) + "\n")
        return op

    def get(self, op_id: str) -> Operation | None:
        return self._ops[op_id] if op_id in self._ops else None

    def all(self) -> list[Operation]:
        return list(self._ops.values())
