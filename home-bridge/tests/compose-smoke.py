"""Test the local Compose service with an isolated project and disposable token."""

import json
import os
from pathlib import Path
import subprocess
import tempfile
from time import monotonic, sleep
from urllib.error import URLError
from urllib.request import ProxyHandler, build_opener
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[1]
STARTUP_SECONDS = 15
COMMAND_SECONDS = 60
HTTP_SECONDS = 2
OPENER = build_opener(ProxyHandler({}))


def run(*args: str) -> str:
    """Use cached sudo authorization and never wait for an interactive prompt."""
    return subprocess.run(
        ["sudo", "-n", "docker", *args], cwd=ROOT, check=True,
        stdout=subprocess.PIPE, text=True, timeout=COMMAND_SECONDS,
    ).stdout.strip()


def check_receiver(address: str) -> None:
    """Wait for startup on the temporary port, then send a synthetic crossing."""
    assert address.startswith("127.0.0.1:") and not address.endswith(":8080")
    base = f"http://{address}/unifi/"
    deadline = monotonic() + STARTUP_SECONDS
    while True:
        try:
            with OPENER.open(base + "line-crossing", timeout=HTTP_SECONDS) as response:
                assert response.status == 200 and response.read() == b"OK"
            break
        except (URLError, ConnectionError):
            if monotonic() >= deadline:
                raise
            sleep(0.25)
    event = {"camera": "test", "type": "smartDetectLine", "smartDetectTypes": ["person"]}
    trigger = {"key": "line_crossed", "sourceEvent": event}
    body = json.dumps({"alarm": {"triggers": [trigger]}}).encode()
    with OPENER.open(base + "events", data=body, timeout=HTTP_SECONDS) as response:
        assert response.status == 200 and response.read() == b"OK"


def main() -> None:
    """Check startup, token replacement, clean stop and persistence after recreation."""
    if not __debug__:
        raise SystemExit("Run without Python optimization so safety checks execute.")
    if os.getuid() == 0:
        raise SystemExit("Run as the directory owner after sudo -v.")
    with tempfile.TemporaryDirectory() as temp:
        state = Path(temp, "state")
        state.mkdir(mode=0o700)
        settings = Path(temp, "settings")
        settings.write_text(
            f"BRIDGE_UID={os.getuid()}\nBRIDGE_GID={os.getgid()}\n"
            f"BRIDGE_CONFIG_DIR={state}\nLIVE_CHIME=0\n"
        )
        project = "bridge-test-" + uuid4().hex

        def compose(*args: str) -> str:
            return run("compose", "-p", project, "--env-file", str(settings),
                       "-f", "compose.yaml", *args)

        def start() -> str:
            compose("up", "-d", "--no-build", "--pull", "never", "--force-recreate")
            check_receiver(compose("port", "bridge", "8080"))
            return compose("ps", "-q", "bridge")

        def token_command(source: str) -> None:
            compose("exec", "-T", "bridge", "node", "--input-type=module", "-e",
                    'import * as store from "./dist/integrations/ring/credentials.js";' + source)

        service = json.loads(compose("config", "--format", "json"))["services"]["bridge"]
        assert service["volumes"][0]["source"] == str(state)
        assert service["ports"][0]["host_ip"] == "127.0.0.1"
        assert service["environment"]["LIVE_CHIME"] == "0"
        assert service["user"] == f"{os.getuid()}:{os.getgid()}"
        assert service["restart"] == "unless-stopped"
        assert service["environment"].get("CHIME_CAMERA_IDS") is None
        settings.write_text(settings.read_text() + "CHIME_CAMERA_IDS=test,other\n")
        try:
            original = start()
            token_command('if (process.env.CHIME_CAMERA_IDS !== "test,other") process.exit(1);')
            token_command('await store.saveRefreshToken("first"); await store.saveRefreshToken("second");')
            token = state / "ring-refresh-token"
            assert token.read_text() == "second"
            assert token.stat().st_mode & 0o777 == 0o600
            assert state.stat().st_mode & 0o777 == 0o700
            logs = compose("logs", "--no-color", "bridge")
            assert "HTTP 200" in logs and "Chime simulation: would ring" in logs
            assert "/unifi/" not in logs
            compose("stop")
            assert run("inspect", "-f", "{{.State.ExitCode}}", original) == "0"
            assert "HTTP 200" in compose("logs", "--no-color", "bridge")
            replacement = start()
            assert original and replacement and original != replacement
            token_command('if (await store.loadRefreshToken() !== "second") process.exit(1);')
        finally:
            compose("down", "--timeout", "10")
    print("PASS Compose HTTP, private storage, token rotation, shutdown and recreation")


if __name__ == "__main__":
    main()
