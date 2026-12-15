#!/usr/bin/env python3
"""Verify pinned OCGCore/Lua sources used by the MetaDuel native bridge."""
from __future__ import annotations
import json
import pathlib
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent
CORE = ROOT / "vendor/ygopro-core"
EXPECTED_CORE = "46779fbe40e6a9bd8967f5dc6a03f4eaa6550d57"
EXPECTED_LUA = "6e22fedb74cf0c9b6656e9fce8b7331db847c605"


def fail(message: str) -> None:
    print(f"ERRO: {message}", file=sys.stderr)
    raise SystemExit(1)


def git(path: pathlib.Path, *args: str) -> str:
    try:
        return subprocess.check_output(["git", "-C", str(path), *args], text=True).strip()
    except (OSError, subprocess.CalledProcessError) as exc:
        fail(f"git falhou em {path}: {exc}")


def main() -> None:
    if not (CORE / "ocgapi.h").is_file() or not (CORE / "ocgapi_types.h").is_file():
        fail(f"fontes OCGCore não encontrados em {CORE}; execute npm run engine:fetch")
    if (CORE / ".git").exists():
        actual_core = git(CORE, "rev-parse", "HEAD")
        actual_lua = git(CORE / "lua/src", "rev-parse", "HEAD")
    else:
        marker = CORE / ".metaduel-source.json"
        if not marker.is_file():
            fail("fonte OCGCore sem marcador de origem/commit")
        data = json.loads(marker.read_text())
        actual_core = data.get("commit", "")
        actual_lua = data.get("lua_commit", "")
    if actual_core != EXPECTED_CORE:
        fail(f"commit OCGCore divergente: {actual_core}")
    if actual_lua != EXPECTED_LUA:
        fail(f"commit Lua divergente: {actual_lua}")
    header = (CORE / "ocgapi_types.h").read_text()
    if "#define OCG_VERSION_MAJOR 11" not in header or "#define OCG_VERSION_MINOR 0" not in header:
        fail("headers não declaram a API OCGCore 11.0")
    lua_header = CORE / "lua/src/lua.h"
    if not lua_header.is_file():
        fail("submódulo Lua sem lua.h")
    lua_text = lua_header.read_text(errors="replace")
    if '#define LUA_VERSION_RELEASE\t"8"' not in lua_text or '#define LUA_VERSION_MINOR\t"4"' not in lua_text:
        fail("o submódulo Lua não corresponde à versão esperada 5.4.8")
    print(f"OCGCore commit: {actual_core}")
    print(f"API: 11.0; Lua commit: {actual_lua}; Lua 5.4.8")
    print("CORE SOURCE VALIDATION APROVADA")


if __name__ == "__main__":
    main()
