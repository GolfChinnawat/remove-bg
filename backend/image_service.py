import hashlib
import logging
from io import BytesIO
from threading import Lock
from time import perf_counter

from PIL import ImageChops
from .mask_refinement import guided, flat_gaps
from .model_manager import ROOT, create_session, model_path
from .validation import decode

log = logging.getLogger("uvicorn.error")
MODES = ("fast", "balanced", "high")


class ImageService:
    def __init__(self):
        self.session = None
        self.lock = Lock()
        self.last_key = self.last_mask = None

    def process(self, data, mime, quality="balanced", flat=False):
        if quality not in MODES:
            raise ValueError("Unsupported quality")
        with self.lock:
            start = perf_counter()
            image = decode(data, mime)
            decoded = perf_counter()
            if self.session is None:
                self.session = create_session()
            ready = perf_counter()
            # Keep just one 8-bit prediction in RAM, never the source RGB.
            key = hashlib.sha256(data).digest()
            cached = key == self.last_key
            if cached:
                mask = self.last_mask
            else:
                mask, = self.session.predict(image)
                self.last_key, self.last_mask = key, mask
            if quality == "high":
                mask = guided(image, mask)
                if flat:
                    mask = flat_gaps(image, mask)
            alpha = ImageChops.multiply(image.getchannel("A"), mask)
            image.putalpha(alpha)
            # Do not retain the original scene in RGB channels of invisible pixels.
            image.paste((0, 0, 0, 0), (0, 0, *image.size), alpha.point([255] + [0] * 255))
            inferred = perf_counter()
            buf = BytesIO()
            image.save(buf, "PNG", compress_level=1 if quality == "fast" else 3)
            log.info("quality=%s mask_cache=%s", quality, cached)
            log.info("decode %.3fs init %.3fs inference %.3fs encode %.3fs",
                     decoded-start, ready-decoded, inferred-ready, perf_counter()-inferred)
            return buf.getvalue()
