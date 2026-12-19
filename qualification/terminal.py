# SPDX-License-Identifier: AGPL-3.0-or-later
"""Run the offline gateway in a real pseudo-terminal."""
import fcntl
import os
import pty
import select
import struct
import termios
import time


def exercise(cancel):
    os.environ.update(TERM="xterm-256color", HSCLI_API_HOST="example.invalid")
    pid, fd = pty.fork()
    if pid == 0:
        os.execv("./mock", ["./mock", "--hull-d", "test.db", "--send-snapshot", "local",
                            "--interactive", "--new", "abort" if cancel else "test", "--tools", "none"])
    fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack("HHHH", 24, 90, 0, 0))
    output = bytearray()

    def until(marker):
        deadline = time.monotonic() + 8
        while marker not in output:
            if time.monotonic() >= deadline:
                raise AssertionError((marker, bytes(output[-500:])))
            if select.select([fd], [], [], 0.1)[0]:
                try:
                    data = os.read(fd, 8192)
                except OSError:
                    data = b""
                if not data:
                    raise AssertionError((marker, bytes(output[-500:])))
                output.extend(data)

    try:
        until(b"Gateway key> ")
        time.sleep(0.05)
        os.write(fd, b'test-only\n')
        until(b"Snapshot JSON> ")
        os.write(fd, b'{"files":[],"prompt":"initial"}\n')
        until(b"Enter: steer")
        until(b"Working")
        if cancel:
            os.write(fd, b"\x03")
        else:
            os.write(fd, b"/approve\r")
            until(b"Only /follow")
            os.write(fd, b"\x1b")
            time.sleep(0.15)
            os.write(fd, b"/follow later\rnow\r")
            until(b'Assistant "received later"')
            assert output.index(b'Assistant "received now"') < output.index(b'Assistant "received later"')
            os.write(fd, b"/quit\n")
        until(b'"patch":[]')
        assert b"test-only" not in output
        assert os.waitstatus_to_exitcode(os.waitpid(pid, 0)[1]) == (130 if cancel else 0)
    finally:
        os.close(fd)


exercise(False)
exercise(True)
print("PASS terminal steering, queued follow-up, cancellation and return to line mode")
