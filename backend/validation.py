from io import BytesIO
from PIL import Image, ImageOps
from fastapi import HTTPException

MAX_BYTES = 20 * 1024**2
MAX_PIXELS = 24_000_000
MIME = {"image/jpeg": "JPEG", "image/jpg": "JPEG", "image/png": "PNG"}


def decode(data, mime):
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "ไฟล์ใหญ่เกิน 20 MiB")
    if mime not in MIME:
        raise HTTPException(400, "รองรับเฉพาะ JPG และ PNG")
    try:
        with Image.open(BytesIO(data), formats=("JPEG", "PNG")) as im:
            if im.format != MIME[mime]:
                raise HTTPException(400, "ชนิดไฟล์ไม่ตรงกับข้อมูลภาพ")
            if max(im.size) > 8192 or im.width * im.height > MAX_PIXELS:
                raise HTTPException(413, "รูปต้องไม่เกิน 24 ล้านพิกเซล และด้านละ 8192 px")
            if getattr(im, "is_animated", False):
                raise HTTPException(400, "รองรับเฉพาะภาพนิ่ง")
            im.verify()
        with Image.open(BytesIO(data), formats=("JPEG", "PNG")) as im:
            im.load()
            ImageOps.exif_transpose(im, in_place=True)
            result = im.convert("RGBA")
            result.info.clear()
            return result
    except Image.DecompressionBombError:
        raise HTTPException(413, "ขนาดภาพเกินกำหนด") from None
    except (OSError, ValueError, SyntaxError, IndexError, OverflowError):
        raise HTTPException(400, "ไฟล์เสียหรืออ่านภาพไม่ได้") from None
