"""Run with python -m benchmarks.benchmark [count]."""
import ctypes
import logging
import os
import sys
import time
from io import BytesIO
from PIL import Image, ImageDraw
from backend.image_service import ImageService


def memory():
    if os.name == "nt":
        counters = (ctypes.c_size_t * 12)()
        if ctypes.windll.psapi.GetProcessMemoryInfo(ctypes.c_void_p(-1), ctypes.byref(counters), ctypes.sizeof(counters)):
            return tuple(round(counters[i] / 1048576, 1) for i in (2, 1))


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    engine = ImageService()
    im = Image.new("RGB", (640, 480), "white")
    ImageDraw.Draw(im).ellipse((150, 70, 490, 410), "navy")
    buf = BytesIO()
    im.save(buf, "PNG")
    for n in range(int(sys.argv[1]) if len(sys.argv) > 1 else 2):
        start, cpu = time.perf_counter(), time.process_time()
        output = engine.process(buf.getvalue(), "image/png")
        seconds = time.perf_counter() - start
        usage = (time.process_time() - cpu) / seconds / os.cpu_count() * 100
        result = Image.open(BytesIO(output))
        assert result.size == im.size and result.mode == "RGBA"
        print(n + 1, round(seconds, 2), "s", round(usage, 2), "% CPU, current/peak MiB",
              memory(), "alpha", result.getextrema()[3], flush=True)
