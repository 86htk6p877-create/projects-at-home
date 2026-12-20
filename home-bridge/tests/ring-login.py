"""Exercise the hidden prompts in a private pseudo-terminal with synthetic credentials."""
import io
import os
from pathlib import Path
from stat import S_IMODE
from tempfile import TemporaryDirectory

import pexpect


def invoke(home, mode, expected_status, fail=False):
    """Run a fresh CLI process and check that sensitive inputs stay hidden."""
    env = dict(os.environ, HOME=home, REJECT="1" if fail else "", NODE_OPTIONS="")
    child = pexpect.spawn(
        "node", ["--require", "./tests/fixtures/auth.cjs", "dist/cli/ring-auth.js", mode],
        encoding="utf8", env=env, timeout=14
    )
    output = io.StringIO()
    child.logfile_read = output
    try:
        if mode == "login":
            for value in ["fake@example.invalid", " secretDummy ", "345678"]:
                child.expect_exact("(hidden): ")
                child.sendline(value)
        child.expect(pexpect.EOF)
    finally:
        child.close()
    for marker in ["DUMMY_PRIVATE", "secretDummy", "345678", "fake@example", "tokenDummy"]:
        assert marker not in output.getvalue()
    assert child.exitstatus == expected_status


with TemporaryDirectory() as home:
    path = Path(home) / ".config/home-bridge/ring-refresh-token"
    invoke(home, "verify", 1)
    invoke(home, "login", 0)
    old = path.read_bytes()
    invoke(home, "verify", 0)
    new = path.read_bytes()
    assert new != old and S_IMODE(path.stat().st_mode) == 0o600
    invoke(home, "verify", 1, fail=True)
    assert path.read_bytes() == new
    print("PASS hidden prompts, rotation, permissions and preservation after rejection")
