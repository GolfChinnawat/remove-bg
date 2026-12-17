"""Full-size edge guidance with bounded, overlapping tiles."""
import numpy as np
from PIL import Image


def guided(image, mask, radius=4):
    import cv2
    cv2.setNumThreads(1)
    # Context for both box passes, independent of the output tile size.
    pad = radius * 2 + 1
    out = Image.new("L", mask.size)
    for top in range(0, image.height, 768):
        for left in range(0, image.width, 768):
            right = min(left+768, image.width)
            bottom = min(top+768, image.height)
            region = (max(0, left-pad), max(0, top-pad),
                      min(image.width, right+pad), min(image.height, bottom+pad))
            m = np.asarray(mask.crop(region))
            if m.min() != m.max():
                rgb = np.asarray(image.crop(region).convert("RGB"))
                # Preserve confident regions. Limit changes in the transition band.
                g = cv2.ximgproc.guidedFilter(rgb, m, radius, 64.0)
                delta = np.clip(g.astype(np.int16)-m, -32, 32)
                m = np.where((m > 0) & (m < 255), m+delta, m).astype(np.uint8)
            x, y = left-region[0], top-region[1]
            out.paste(Image.fromarray(m[y:y+bottom-top, x:x+right-left]), (left, top))
    return out


def endpoints(mask):
    """Treat only near-opaque mask predictions as opaque before applying source alpha."""
    return mask.point([i if i < 250 else 255 for i in range(256)])


def flat_gaps(image, mask):
    """Opt-in for flat studio backgrounds only. No assumption of white or black."""
    step = max(1, max(image.size)//192)
    coords = [(x,y) for y in range(0,image.height,step) for x in range(0,image.width,step)]
    samples = [image.getpixel(p)[:3] for p in coords if mask.getpixel(p)<8]
    if len(samples)<len(coords)*.2:
        return mask
    colors = np.asarray(samples, dtype=np.int16)
    bg = np.median(colors, axis=0).astype(np.int16)
    deviations = np.max(np.abs(colors-bg),axis=1)
    if np.percentile(deviations, 98)>2:
        return mask
    # Limit correction to nearly identical colors. Feather the cutoff over 6 levels.
    out = Image.new("L", image.size)
    for y in range(0,image.height,128):
        box = (0,y,image.width,min(y+128,image.height))
        rgb = np.asarray(image.crop(box).convert("RGB"),dtype=np.int16)
        distance = np.max(np.abs(rgb-bg),axis=2)
        alpha = np.asarray(mask.crop(box),dtype=np.int16)
        corrected = alpha*np.clip(distance-1,0,6)//6
        out.paste(Image.fromarray(corrected.astype(np.uint8)), (0,y))
    return out

