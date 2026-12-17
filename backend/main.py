import asyncio
from contextlib import asynccontextmanager
from logging import getLogger

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import Response
from fastapi.staticfiles import StaticFiles
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import UploadFile
from starlette.exceptions import HTTPException as StarletteError
from python_multipart.exceptions import MultipartParseError
from starlette.middleware.trustedhost import TrustedHostMiddleware

from backend.image_service import ImageService, MODES, ROOT
from backend.validation import MAX_BYTES

log = getLogger("uvicorn.error")


@asynccontextmanager
async def lifespan(app):
    app.state.service = ImageService()
    app.state.gate = asyncio.Lock()
    yield
    app.state.service = None


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost", "[::1]"])


@app.post("/remove-bg")
async def remove_background(request: Request):
    origin = request.headers.get("origin")
    if origin and origin != f"{request.url.scheme}://{request.headers['host']}":
        raise HTTPException(403, "คำขอไม่ได้มาจากหน้าเว็บนี้")
    length = request.headers.get("content-length", "")
    if not length.isdecimal() or len(length) > 15:
        raise HTTPException(411, "ต้องระบุขนาดคำขอ")
    if int(length) > MAX_BYTES + 65536:
        raise HTTPException(413, "ไฟล์ใหญ่เกินกำหนด")
    # Admit only one multipart upload at a time. The worker lock also covers cancellation.
    gate = request.app.state.gate
    if gate.locked():
        raise HTTPException(429, "มีรูปกำลังประมวลผล โปรดลองอีกครั้ง")
    async with gate:
        try:
            async with request.form(max_files=1, max_fields=2, max_part_size=64) as form:
                quality = form.get("quality", "balanced")
                flat = form.get("flat", "0")
                if (quality not in MODES or flat not in ("0","1")
                        or (flat == "1" and quality != "high")):
                    raise HTTPException(400, "ระดับคุณภาพไม่ถูกต้อง")
                file = form.get("file")
                if not isinstance(file, UploadFile):
                    raise HTTPException(422, "กรุณาเลือกไฟล์ภาพ")
                data = await file.read(MAX_BYTES + 1)
                mime = file.content_type
            png = await run_in_threadpool(request.app.state.service.process, data, mime, quality, flat=="1")
            return Response(png, media_type="image/png", headers={"Cache-Control": "no-store"})
        except HTTPException:
            raise
        except (StarletteError, MultipartParseError):
            raise HTTPException(400, "ข้อมูลอัปโหลดไม่ถูกต้อง") from None
        except Exception as exc:
            log.error("Image processing failed (%s)", type(exc).__name__)
            raise HTTPException(500, "ประมวลผลไม่สำเร็จ โปรดลองอีกครั้ง") from None


class StudioFiles(StaticFiles):
    async def get_response(self, path, scope):
        response = await super().get_response(path, scope)
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Remove-BG-Studio"] = "quality1"
        return response


app.mount("/", StudioFiles(directory=ROOT / "frontend", html=True), name="frontend")
