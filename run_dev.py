#!/usr/bin/env python3
"""Run the synthetic authenticated milestone on loopback only."""

import os

import uvicorn

from app.main import configured_password_hash


def main():
    # Accepts HEARTH_PASSWORD_HASH, the hash Hearth.command saves in <data dir>/auth.json, or HEARTH_DEV_PASSWORD.
    try:
        configured_password_hash()
    except RuntimeError:
        raise SystemExit(
            "No password set. Run Hearth.command and choose a password, or set HEARTH_PASSWORD_HASH "
            "(HEARTH_DEV_PASSWORD only for synthetic development)."
        )
    port = int(os.environ.get("HEARTH_PORT", "4173"))
    uvicorn.run("app.main:create_app", host="127.0.0.1", port=port, factory=True, log_level="info")


if __name__ == "__main__":
    main()

