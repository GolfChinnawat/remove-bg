"""Local image checks with scikit-image fixtures. No remote data loader."""
import logging
import os
from pathlib import Path
from importlib.util import find_spec
from io import BytesIO
from time import perf_counter, process_time
from PIL import Image, ImageDraw
from benchmarks.benchmark import memory
from backend.image_service import ImageService

def samples():
    root = Path(find_spec('skimage').origin).parent / 'data'
    for name in ('chelsea', 'coffee', 'motorcycle_left', 'astronaut'):
        with Image.open(root / (name + '.png')) as im:
            yield name, im.convert('RGB')
    im = Image.new('RGBA', (3840,2160), (255,255,255,0))
    draw = ImageDraw.Draw(im)
    draw.ellipse((960,120,2880,2040),fill='navy')
    draw.ellipse((1700,860,2140,1300),fill=(255,255,255,0))
    yield 'transparent4k', im


if __name__ == '__main__':
    logging.basicConfig(level=logging.INFO)
    out = Path('tests/output')
    out.mkdir(parents=True,exist_ok=True)
    engine = ImageService()
    for name, im in samples():
        data = BytesIO()
        im.save(data, 'PNG')
        start,cpu = perf_counter(),process_time()
        result = engine.process(data.getvalue(), 'image/png')
        t = perf_counter()-start
        percent = (process_time()-cpu)/t/os.cpu_count()*100
        rgba = Image.open(BytesIO(result))
        assert rgba.size == im.size and rgba.mode == 'RGBA'
        if name == 'transparent4k':
            assert rgba.getpixel((1920,1080))[3] == 0
        mask = rgba.getchannel('A')
        hist = mask.histogram()
        print(name,im.size,round(t,2),round(percent,2),memory(),mask.getextrema(),
              'partial alpha %',round(100*sum(hist[1:255])/sum(hist),2),flush=True)
        (out / (name + '.png')).write_bytes(result)
