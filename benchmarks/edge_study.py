"""Compare small, controlled interventions using cached predictions, without inference."""
import csv
import time
from pathlib import Path
import cv2
import numpy as np
from PIL import Image
from pymatting import estimate_alpha_cf, estimate_foreground_ml
from benchmarks.mask_metrics import metrics
from benchmarks.quality import samples
from backend.mask_refinement import guided, flat_gaps

ROOT = Path("benchmarks/results/bria-rmbg-2")
DOC = Path("docs/quality")


def sheet(name, panels, crop):
    sheet = Image.new("RGB", (3*364, 2*258), "#f0f3f8")
    for j, image in enumerate(panels):
        tile = image.copy()
        tile.thumbnail((360,254))
        sheet.paste(tile,(j*364+(364-tile.width)//2,(258-tile.height)//2))
        detail = image.crop(crop).resize((360,254), Image.Resampling.NEAREST)
        sheet.paste(detail, (j*364+2,260))
    sheet.save(DOC / f"{name}.png")


def flattened(im, matte):
    base = Image.new("RGB",im.size,"#27384c")
    base.paste(im,mask=matte)
    return base


def study(name):
    rgb = Image.open(ROOT / f"{name}-input.png").convert("RGB")
    original = Image.open(ROOT / f"{name}-mask.png").convert("L")
    gt = Image.open(ROOT / f"{name}-gt.png").convert("L")
    adjusted = guided(rgb,original)
    box = {"board":(680,572), "vertical":(320,115), "lowcontrast":(774,285), "cable":(418,840)}[name]
    x,y=box
    sheet(name,[rgb,flattened(rgb,original),flattened(rgb,adjusted)],(x,y,x+180,y+127))
    sheet(name+"-flat",[rgb,flattened(rgb,original),flattened(rgb,flat_gaps(rgb,adjusted))],(x,y,x+180,y+127))
    # Cap the closed-form solve at a thumbnail size. All variants use identical inputs.
    small = rgb.copy()
    small.thumbnail((480,480))
    a = np.asarray(original.resize(small.size),dtype=np.float64)/255
    im = np.asarray(small,dtype=np.float64)/255
    truth = gt.resize(small.size)
    for method in ("baseline","adaptive","matting","decontam","upsample"):
        start = time.perf_counter()
        colors = im
        out = a
        if method=="adaptive":
            # Adaptive transition width controlled by local alpha variance.
            var = np.maximum(0,cv2.blur(a*a,(5,5))-cv2.blur(a,(5,5))**2)
            margin = np.clip(.07-np.sqrt(var)*.2,.005,.07)
            out = np.clip((a-margin)/(1-2*margin),0,1)
        elif method=="matting":
            # Reserve high-contrast regions for the solver.
            unknown = ((a>.04)&(a<.96)) | (np.abs(cv2.blur(a,(3,3))-a)>.12)
            tri = np.where(unknown,.5,(a>.5).astype(float))
            out=estimate_alpha_cf(im,tri)
        elif method=="decontam":
            colors=estimate_foreground_ml(im,a)
        elif method=="upsample":
            half=cv2.resize(a,None,fx=.5,fy=.5,interpolation=cv2.INTER_AREA)
            up=cv2.resize(half,small.size,interpolation=cv2.INTER_LINEAR)
            out=cv2.ximgproc.guidedFilter(im.astype("float32"),up.astype("float32"),3,.001).clip(0,1)
        elapsed=time.perf_counter()-start
        pred=Image.fromarray(np.rint(out*255).astype("uint8"))
        # On these binary fixtures the opaque core should retain its input color.
        core=np.asarray(truth)==255
        drift=float(np.abs(colors[core]-im[core]).mean())
        yield dict(name=name,method=method,width=small.width,height=small.height,
                   seconds=elapsed,core_rgb_drift=drift,**metrics(pred,truth))


if __name__=="__main__":
    cv2.setNumThreads(1)
    DOC.mkdir(exist_ok=True)
    rows=[]
    for path in sorted(ROOT.glob("*-mask.png")):
        rows.extend(study(path.stem.removesuffix("-mask")))
    with (ROOT / "edge-study.csv").open("w",newline="") as f:
        writer=csv.DictWriter(f,fieldnames=rows[0])
        writer.writeheader()
        writer.writerows(rows)
    for name,rgb in samples():
        if name=="transparent4k":
            continue
        mask=Image.open(f"tests/output/{name}.png").getchannel("A")
        x,y={"astronaut":(132,0),"chelsea":(260,158),"coffee":(359,20),"motorcycle_left":(360,1)}[name]
        sheet(name,[rgb,flattened(rgb,mask),flattened(rgb,guided(rgb,mask))],(x,y,x+180,y+127))

