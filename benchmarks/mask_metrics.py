"""Run after compare_models. Report foreground and boundary accuracy separately."""
import csv
import sys
from pathlib import Path
from time import perf_counter
import cv2
import numpy as np
from PIL import Image
from backend.mask_refinement import guided, endpoints, flat_gaps


def metrics(prediction, reference):
    a, b = np.asarray(prediction), np.asarray(reference)
    p, q = a >= 128, b >= 128
    def boundary(binary):
        u = binary.astype(np.uint8)
        return u - cv2.erode(u, np.ones((3, 3), np.uint8))

    def match(edge, target):
        distance = cv2.distanceTransform(1-target, cv2.DIST_L2, 5)
        return np.count_nonzero(edge & (distance <= 2)) / max(1, int(edge.sum()))

    pe, qe = boundary(p), boundary(q)
    precision, recall = match(pe, qe), match(qe, pe)
    intersection = int((p & q).sum())
    error = (a.astype(np.float32) - b) / 255
    return dict(iou=intersection/max(1,int((p|q).sum())),
                dice=2*intersection/max(1,int(p.sum()+q.sum())),
                boundary_f=2*precision*recall/max(1e-12,precision+recall),
                lost=int((q & ~p).sum()), residue=int((p & ~q).sum()),
                sad=float(np.abs(error).sum()/1000), mse=float(np.mean(error**2)),
                gradient=float(np.mean(np.hypot(*np.gradient(error)))))


def evaluate(folder):
    cv2.setNumThreads(1)
    rows = []
    for path in sorted(folder.glob("*-mask.png")):
        name = path.stem.removesuffix("-mask")
        rgb = Image.open(folder / f"{name}-input.png").convert("RGB")
        truth = Image.open(folder / f"{name}-gt.png").convert("L")
        mask = Image.open(path).convert("L")
        for method, fn in [("raw", lambda: mask), ("opaque", lambda: endpoints(mask)),
                           ("guided", lambda: guided(rgb, mask)),
                           ("flat", lambda: flat_gaps(rgb, guided(rgb,mask))),
                           ("combined", lambda: endpoints(guided(rgb, mask)))]:
            start = perf_counter()
            candidate = fn()
            row = dict(name=name, method=method, seconds=perf_counter()-start,
                       **metrics(candidate, truth))
            rows.append(row)
            candidate.save(folder / f"{name}-{method}.png")
            print(name, method, *(round(row[k], 6) for k in ("iou","boundary_f","lost","residue","sad","mse")))
    if not rows:
        raise ValueError("Run benchmarks.compare_models first")
    with (folder / "scores.csv").open("w", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=rows[0])
        writer.writeheader()
        writer.writerows(rows)


if __name__ == "__main__":
    evaluate(Path(sys.argv[1] if len(sys.argv)>1 else "benchmarks/results/bria-rmbg-2"))

