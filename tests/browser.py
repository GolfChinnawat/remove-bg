"""Launch the actual ASGI application and a local Playwright client."""
import os
import socket
import subprocess
import sys
import threading
import time
from pathlib import Path
import uvicorn
from backend.main import app

if __name__ == "__main__":
    def offline(event, args):
        if event == "socket.connect" and args[1][0] not in ("127.0.0.1", "::1"):
            raise RuntimeError("unexpected outbound connection")
    sys.addaudithook(offline)
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
        server = uvicorn.Server(uvicorn.Config(app, access_log=False))
        thread = threading.Thread(target=server.run, kwargs={"sockets":[sock]}, daemon=True)
        thread.start()
        while not server.started:
            if not thread.is_alive():
                sys.exit(1)
            time.sleep(.05)
        try:
            if "--real" in sys.argv:
                from importlib.util import find_spec
                spec = find_spec("skimage")
                if spec:
                    os.environ["LOCAL_SAMPLE"] = str(Path(spec.origin).parent / "data" / "astronaut.png")
            subprocess.run(["node", "tests/browser.cjs", str(port), *sys.argv[1:]], check=True)
            from PIL import Image
            if "--real" in sys.argv:
                with Image.open("tests/output/real.png") as im:
                    assert im.size == ((512, 512) if "LOCAL_SAMPLE" in os.environ else (320, 240))
                    assert im.mode == "RGBA" and im.getextrema()[3] == (0, 255)
                    assert im.getpixel((0, 0)) == (0, 0, 0, 0)
                    for mode in ["high", "fast"]:
                        with Image.open(f"tests/output/real-{mode}.png") as result:
                            assert result.size == im.size and result.mode == "RGBA"
                            if mode == "fast":
                                assert result.tobytes() == im.tobytes()
            else:
                from zipfile import ZipFile
                with Image.open("tests/output/manual.png") as im:
                    assert im.size == (320,240)
                    assert im.getpixel((23,24)) == (255,255,255,255)
                    assert im.getpixel((160,120))[3] == 0
                for name in ("transparent.png", "solid.jpg", "gradient.png", "photo.png"):
                    with Image.open(Path("tests/output") / name) as im:
                        assert im.size == (320, 240)
                        if name == "solid.jpg":
                            assert im.format == "JPEG" and im.getpixel((0, 0)) == (255, 204, 0)
                        else:
                            assert im.format == "PNG" and im.mode == "RGBA"
                            assert im.getextrema()[3] == ((0, 255) if name == "transparent.png" else (255, 255))
                for path in Path("tests/output").glob("*.zip"):
                    with ZipFile(path) as z:
                        assert len(z.namelist()) == len(set(z.namelist())) == 2
                        assert z.testzip() is None
                        for name in z.namelist():
                            with z.open(name) as f:
                                im = Image.open(f)
                                im.load()
                                assert im.size == (320,240)
                                if path.name == "batch.zip":
                                    # First item was erased at the center, second was not.
                                    expected = (255,255,255) if name=="test-edited.png" else (0,0,128)
                                    assert im.getpixel((160,120))[:3] == expected
                        print("ZIP PASS", z.namelist())
        finally:
            server.should_exit = True
            thread.join(10)
