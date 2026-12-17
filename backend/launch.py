"""Open the local studio only after verifying the running frontend."""
from http.client import HTTPConnection, HTTPException
from pathlib import Path
import os
import sys
import time

from .preflight import check

HOST = "127.0.0.1"
PORT = 8000
URL = f"http://{HOST}:{PORT}"


def running_studio(path):
    conn = HTTPConnection(HOST, PORT, timeout=3)
    index = (Path(__file__).resolve().parents[1] / "frontend/index.html").read_bytes()
    try:
        conn.request("GET", path, headers={"Cache-Control": "no-cache"})
        response = conn.getresponse()
        same_page = response.status == 200 and response.read(len(index) + 1) == index
        if same_page and response.getheader("X-Remove-BG-Studio") != "quality1":
            sys.exit("Older backend running. Save your work, stop the old server with Ctrl+C, then start again.")
        return same_page
    except (OSError, HTTPException):
        return False
    finally:
        conn.close()


def open_studio(path):
    print(f"Remove BG Studio ready at {URL}{path}", flush=True)
    try:
        os.startfile(URL + path)
        return True
    except OSError:
        print("Open the URL above in your browser.")
        return False


def main():
    path = f"/?studio={time.time_ns()}"
    if running_studio(path):
        print("Remove BG Studio is already running.")
        if "--check" not in sys.argv and not open_studio(path):
            # Keep the fallback URL visible when launching by double-click.
            if sys.stdin.isatty():
                input("Press Enter to close this window.")
        return
    check(PORT)
    if "--check" in sys.argv:
        return

    import uvicorn

    class StudioServer(uvicorn.Server):
        async def startup(self, sockets=None):
            await super().startup(sockets)
            if self.started:
                open_studio(path)

    config = uvicorn.Config("backend.main:app", host=HOST, port=PORT,
                            workers=1, proxy_headers=False)
    print("Keep this window open. Press Ctrl+C to stop.")
    StudioServer(config).run()


if __name__ == "__main__":
    main()
