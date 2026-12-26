#!/usr/bin/env python3

import json
import os
import socket
import struct
import sys
import time
from contextlib import ExitStack
from hmac import compare_digest
from http.client import HTTPConnection, HTTPException
from pathlib import Path

HOST = "leetnotion_browser_sync"


def install():
    directory = Path.home() / ".mozilla" / "native-messaging-hosts"
    directory.mkdir(parents=True, exist_ok=True)
    manifest = directory / f"{HOST}.json"
    manifest.write_text(
        json.dumps(
            {
                "name": HOST,
                "description": "Leetcode browser sync",
                "path": str(Path(__file__).resolve()),
                "type": "stdio",
                "allowed_extensions": ["browser-sync@leetnotion.local"],
            },
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )
    print(f"Registered {manifest}")


def linux_receivers(stack):
    runtime_dir = Path("/run/user") / str(os.getuid())
    for path in runtime_dir.glob("leetnotion-browser-*.sock"):
        connection = stack.enter_context(socket.socket(socket.AF_UNIX))
        connection.settimeout(5)
        try:
            connection.connect(str(path))
        except (FileNotFoundError, ConnectionRefusedError):
            connection.close()
            continue
        client = HTTPConnection("localhost")
        client.sock = connection
        yield client, {}


def windows_receivers(stack):
    runtime_dir = Path(os.environ["LOCALAPPDATA"]) / "Leetnotion" / "browser-sync"
    for path in runtime_dir.glob("*.json"):
        try:
            endpoint = json.loads(path.read_text(encoding="utf-8"))
            if endpoint["expires"] <= time.time() * 1000:
                path.unlink()
                continue
            headers = {"Authorization": endpoint["authorization"]}
            port = endpoint["port"]
            if type(port) is not int or not 0 < port <= 65535:
                continue
            client = HTTPConnection("127.0.0.1", port, timeout=2)
            stack.callback(client.close)
            client.connect()
            connection = client.sock
            # Verify the listener before sending a cookie, even if its port was reused.
            client.request("GET", "/ready", headers=headers)
            with client.getresponse() as response:
                proof = response.getheader("X-Leetnotion-Sync-Proof", "")
                if response.status != 204 or not compare_digest(
                    proof, endpoint["proof"]
                ):
                    client.close()
                    continue
            if client.sock is connection:
                yield client, headers
        except (HTTPException, OSError, ValueError, KeyError, TypeError):
            continue


def sync(cookie):
    with ExitStack() as stack:
        receivers = (
            windows_receivers(stack) if os.name == "nt" else linux_receivers(stack)
        )
        receiver = next(receivers, None)
        if receiver is None:
            return "Start Sync from Browser in VS Code and try again."
        if next(receivers, None) is not None:
            return "Leave only one VS Code window waiting for browser sync, then try again."

        client, headers = receiver
        client.request("POST", "/sync", body=cookie, headers=headers)
        with client.getresponse() as response:
            if response.status == 204:
                return "Session sent. Return to VS Code to finish signing in."
        return "VS Code could not accept the session. Start sign-in again."


def main():
    if sys.argv[1:] == ["--install"]:
        install()
        return

    if os.name == "nt":
        import msvcrt

        msvcrt.setmode(sys.stdin.fileno(), os.O_BINARY)
        msvcrt.setmode(sys.stdout.fileno(), os.O_BINARY)

    stream = sys.stdin.buffer
    try:
        (size,) = struct.unpack("=I", stream.read(4))
        if size > 16_384:
            raise ValueError
        cookie = json.loads(stream.read(size))["cookie"]
        if (
            not isinstance(cookie, str)
            or not cookie.isascii()
            or not 0 < len(cookie) <= 8192
        ):
            raise ValueError
        message = sync(cookie)
    except (HTTPException, OSError, ValueError, KeyError, TypeError, struct.error):
        message = "Could not send the session to VS Code. Start sign-in again."

    reply = json.dumps({"message": message}).encode("utf-8")
    sys.stdout.buffer.write(struct.pack("=I", len(reply)) + reply)


if __name__ == "__main__":
    main()
