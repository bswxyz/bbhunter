"""Prober: send one request as a given identity, record it as an Operation.

Auth is NEVER hardcoded. Each identity is a dict loaded from the user's config file:

    {
      "attacker_a": {"headers": {"Authorization": "...", "Cookie": "..."}},
      "attacker_b": {"headers": {"Authorization": "...", "Cookie": "..."}},
      "unauth":     {"headers": {}}
    }

The user fills this with credentials from TEST ACCOUNTS THEY OWN, for a target they are
authorized to test. This module has no default target and no default credentials — it
does nothing until pointed at a base_url with a config the user supplied.
"""
from __future__ import annotations

import json
import urllib.error
import urllib.request
from typing import Any

from discovery import Method
from store import Operation, Store


class Prober:
    def __init__(self, store: Store, identities: dict[str, dict], timeout: float = 15.0,
                 dry_run: bool = False):
        self.store = store
        self.identities = identities
        self.timeout = timeout
        self.dry_run = dry_run   # if True, build request but do not send (safety)

    def _build_request(self, method: Method, path_values: dict, query: dict,
                       body: Any, identity_headers: dict) -> dict:
        url = method.url_template
        for p in method.path_params:
            url = url.replace("{" + p + "}", str(path_values.get(p, "")))
            url = url.replace("{+" + p + "}", str(path_values.get(p, "")))
        if query:
            from urllib.parse import urlencode
            url += ("&" if "?" in url else "?") + urlencode(query)
        headers = {"Content-Type": "application/json", **identity_headers}
        return {
            "url": url,
            "method": method.http_method,
            "headers": headers,
            "body": body,
        }

    def probe(self, method: Method, identity: str, *, path_values: dict | None = None,
              query: dict | None = None, body: Any = None, note: str = "") -> Operation:
        ident_cfg = self.identities.get(identity, {})
        req = self._build_request(method, path_values or {}, query or {}, body,
                                  ident_cfg.get("headers", {}))
        op_id = self.store.next_id()

        if self.dry_run:
            return self.store.add(Operation(
                op_id=op_id, identity=identity, method_id=method.id, request=req,
                status=0, response_body={"_dry_run": True}, note=note or "dry-run"))

        status, body_out = self._send(req)
        return self.store.add(Operation(
            op_id=op_id, identity=identity, method_id=method.id, request=req,
            status=status, response_body=body_out, note=note))

    def replay(self, op_id: str) -> Operation:
        """Re-send a stored request verbatim and record the fresh result."""
        old = self.store.get(op_id)
        if old is None:
            raise KeyError(op_id)
        status, body_out = self._send(old.request)
        new_id = self.store.next_id()
        return self.store.add(Operation(
            op_id=new_id, identity=old.identity, method_id=old.method_id,
            request=old.request, status=status, response_body=body_out,
            note=f"replay of {op_id}"))

    def _send(self, req: dict) -> tuple[int, Any]:
        data = None
        if req["body"] is not None:
            data = json.dumps(req["body"]).encode()
        r = urllib.request.Request(req["url"], data=data, method=req["method"],
                                   headers=req["headers"])
        try:
            with urllib.request.urlopen(r, timeout=self.timeout) as resp:
                raw = resp.read().decode(errors="replace")
                return resp.status, self._parse(raw)
        except urllib.error.HTTPError as e:
            raw = e.read().decode(errors="replace")
            return e.code, self._parse(raw)
        except Exception as e:  # noqa: BLE001
            return -1, {"_error": str(e)}

    @staticmethod
    def _parse(raw: str) -> Any:
        try:
            return json.loads(raw)
        except json.JSONDecodeError:
            return raw[:2000]
