"""Evaluate rembg matting on existing masks without reloading the AI."""
from pathlib import Path
from time import perf_counter
from benchmarks.benchmark import memory
from benchmarks.quality import samples
from rembg.bg import alpha_matting_cutout
from PIL import Image

if __name__ == "__main__":
    folder = Path("tests/output")
    for name, im in samples():
        if name not in ("chelsea", "astronaut"):
            continue
        with Image.open(folder / (name + ".png")) as result:
            alpha = result.getchannel("A")
        start = perf_counter()
        matte = alpha_matting_cutout(im, alpha, 240, 10, 10)
        elapsed = perf_counter() - start
        hist = matte.getchannel("A").histogram()
        print(name, round(elapsed, 3), memory(), "partial alpha %",
              round(100 * sum(hist[1:255]) / sum(hist), 2))
        matte.save(folder / (name + "-matte.png"))
