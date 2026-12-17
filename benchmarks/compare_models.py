"""Deterministic opaque composites. Never pass the reference alpha to the predictor."""
import argparse
import json
import os
from pathlib import Path
from time import perf_counter, process_time
from PIL import Image, ImageDraw
from benchmarks.benchmark import memory
from backend.model_manager import create_session, MODEL, CANDIDATES

OUT = Path("benchmarks/results")


def fixtures():
    for name, bg in [("board", "#e1e6ef"), ("lowcontrast", "#447c73"), ("vertical", "#e9dfcf")]:
        target = Image.new("RGBA", (2400, 1600))
        draw = ImageDraw.Draw(target)
        for i, color in enumerate(["#bf3836", "#202131", "#e59c27"]):
            draw.line([(1350, 680+i*95), (1850, 680+i*95), (2070, 300+i*95),
                       (2230, 300+i*95)], color, width=4+4*i, joint="curve")
        for x in range(480, 1320, 56):
            draw.rectangle((x, 1190, x+13, 1360), "#b69041")
        draw.rounded_rectangle((300, 260, 1600, 1220), 70, "#247866", "#155144", 15)
        for x in [415, 1485]:
            for y in [375, 1100]:
                draw.ellipse((x-56, y-56, x+56, y+56), "#dfb652")
                draw.ellipse((x-37, y-37, x+37, y+37), (0, 0, 0, 0))
        for y in range(500, 990, 55):
            draw.rectangle((538, y, 1290, y+18), "#cccac0")
        draw.rectangle((662, 444, 1170, 1030), "#242939")
        draw.ellipse((717, 500, 770, 553), "#91959a")
        target = target.resize((1200, 800), Image.Resampling.LANCZOS)
        if name == "vertical":
            target = target.transpose(Image.Transpose.ROTATE_90)
        image = Image.new("RGB", target.size, bg)
        image.paste(target, mask=target.getchannel("A"))
        yield name, image, target.getchannel("A")

    # Separate geometry for checking that board-specific gains transfer.
    target = Image.new("RGBA", (2048, 2048))
    draw = ImageDraw.Draw(target)
    for i in range(5):
        draw.arc((210+35*i,180+35*i,1890-35*i,1840-35*i), 98, 442,
                 fill=["#b2403f","#2c3847","#5d4c99","#2e7780","#5e605d"][i], width=4+4*i)
    draw.rounded_rectangle((850,1560,1250,1880),65,"#20232d")
    for i in range(7):
        draw.rectangle((890+i*50,1880,903+i*50,1952), "#dcaa55")
    target = target.resize((1024,1024), Image.Resampling.LANCZOS)
    image = Image.new("RGB",target.size,"#efebe6")
    image.paste(target,mask=target.getchannel("A"))
    yield "cable",image,target.getchannel("A")


def run(model, threads, sha256=None, gpu=False, limit=4, sample=None):
    dest = OUT / (f"{model}-{threads}" + ("-gpu" if gpu else ""))
    dest.mkdir(parents=True, exist_ok=True)
    start = perf_counter()
    session = create_session(model, threads, sha256, gpu)
    init = perf_counter()-start
    print("init", init, memory(), flush=True)
    for index, (name, image, truth) in enumerate(fixtures()):
        if index >= limit:
            break
        if sample and sample != name:
            continue
        image.save(dest / f"{name}-input.png")
        truth.save(dest / f"{name}-gt.png")
        t, cpu = perf_counter(), process_time()
        mask, = session.predict(image)
        elapsed = perf_counter()-t
        stats = dict(model=model, threads=threads, sample=name, init_s=init, predict_s=elapsed,
                     cpu_percent=100*(process_time()-cpu)/os.cpu_count()/elapsed,
                     working_and_peak_MiB=memory(), providers=session.inner_session.get_providers())
        mask.save(dest / f"{name}-mask.png")
        (dest / f"{name}.json").write_text(json.dumps(stats, indent=2))
        print(stats, flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", default=MODEL, choices=[MODEL, *CANDIDATES])
    parser.add_argument("--sha256")
    parser.add_argument("--gpu", action="store_true")
    parser.add_argument("--limit", type=int, default=4)
    parser.add_argument("--sample", choices=["board","vertical","lowcontrast","cable"])
    parser.add_argument("--threads", type=int, default=2)
    args = parser.parse_args()
    run(**vars(args))
