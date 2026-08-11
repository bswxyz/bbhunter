"""Parse Google-style discovery documents into a flat list of Method objects.

The blog's whole edge was spec-driven fuzzing: the AI never guessed request shapes,
it read them from a machine-readable contract. This module turns a discovery doc
(the still-live PUBLIC ones, or any doc you archive for a target you own) into
Method objects the prober can drive.

Also handles OpenAPI/Swagger as a fallback so this isn't Google-only.
"""
from __future__ import annotations

import json
from dataclasses import dataclass, field
from typing import Any


@dataclass
class Method:
    id: str                       # e.g. "youtube.videos.list"
    http_method: str              # GET/POST/...
    path: str                     # "/youtube/v3/videos"  (may contain {placeholders})
    base_url: str                 # "https://youtube.googleapis.com/"
    query_params: dict[str, dict] = field(default_factory=dict)   # name -> param schema
    path_params: list[str] = field(default_factory=list)
    request_ref: str | None = None   # schema name for request body, if any

    @property
    def url_template(self) -> str:
        return self.base_url.rstrip("/") + "/" + self.path.lstrip("/")


def _walk_resources(node: dict, base_url: str, out: list[Method]) -> None:
    for m in (node.get("methods") or {}).values():
        path = m.get("flatPath") or m.get("path") or ""
        params = m.get("parameters") or {}
        path_params = [k for k, v in params.items() if v.get("location") == "path"]
        query_params = {k: v for k, v in params.items() if v.get("location") == "query"}
        out.append(Method(
            id=m.get("id", "?"),
            http_method=(m.get("httpMethod") or "GET").upper(),
            path=path,
            base_url=base_url,
            query_params=query_params,
            path_params=path_params,
            request_ref=(m.get("request") or {}).get("$ref"),
        ))
    for sub in (node.get("resources") or {}).values():
        _walk_resources(sub, base_url, out)


def parse_discovery(doc: dict) -> list[Method]:
    """Parse a Google discovery#restDescription document."""
    base_url = doc.get("baseUrl") or (doc.get("rootUrl", "") + doc.get("servicePath", ""))
    if not base_url:
        base_url = doc.get("rootUrl", "")
    methods: list[Method] = []
    _walk_resources(doc, base_url, methods)
    return methods


def parse_openapi(doc: dict) -> list[Method]:
    """Fallback parser for OpenAPI/Swagger specs (non-Google targets)."""
    servers = doc.get("servers") or [{"url": doc.get("host", "")}]
    base_url = (servers[0].get("url") if servers else "") or ""
    out: list[Method] = []
    for path, item in (doc.get("paths") or {}).items():
        for verb, op in item.items():
            if verb.lower() not in ("get", "post", "put", "patch", "delete"):
                continue
            params = op.get("parameters") or []
            out.append(Method(
                id=op.get("operationId") or f"{verb} {path}",
                http_method=verb.upper(),
                path=path,
                base_url=base_url,
                query_params={p["name"]: p for p in params if p.get("in") == "query"},
                path_params=[p["name"] for p in params if p.get("in") == "path"],
                request_ref="body" if op.get("requestBody") else None,
            ))
    return out


def load(path: str) -> list[Method]:
    with open(path) as f:
        doc = json.load(f)
    if doc.get("kind") == "discovery#restDescription" or "baseUrl" in doc:
        return parse_discovery(doc)
    if "openapi" in doc or "swagger" in doc:
        return parse_openapi(doc)
    # last resort: try discovery
    return parse_discovery(doc)
