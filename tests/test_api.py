import threading
import unittest
from io import BytesIO
from unittest.mock import patch
from fastapi.testclient import TestClient
from PIL import Image
from backend.main import app
from backend.validation import MAX_BYTES


def picture(fmt="PNG", size=(80, 60)):
    buf = BytesIO()
    im = Image.new("RGBA", size, (10, 40, 70, 255))
    im.putpixel((0, 0), (100, 50, 20, 0))
    (im.convert("RGB") if fmt == "JPEG" else im).save(buf, fmt)
    return buf.getvalue()


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.client = self.enterContext(TestClient(app, base_url="http://127.0.0.1"))
        self.factory = self.enterContext(patch("backend.image_service.create_session"))
        self.factory.return_value.predict.side_effect = lambda im: [Image.new("L", im.size, 128)]

    def post(self, data, mime="image/png", **kw):
        return self.client.post("/remove-bg", files={"file": ("../x.png", data, mime)}, **kw)

    def test_session_alpha(self):
        for fmt, mime in [("PNG", "image/png"), ("JPEG", "image/jpeg")]:
            r = self.post(picture(fmt), mime)
            self.assertEqual(r.status_code, 200)
            im = Image.open(BytesIO(r.content))
            self.assertEqual(im.size, (80, 60))
            self.assertEqual(im.mode, "RGBA")
            if fmt == "PNG":
                self.assertEqual(im.getpixel((0, 0)), (0, 0, 0, 0))
            self.assertEqual(im.getextrema()[3], (0 if fmt == "PNG" else 128, 128))
        self.factory.assert_called_once()

    def test_invalid(self):
        for data, mime in [(b"bad","image/png"), (picture()[:42],"image/png"),
                           (picture(),"image/jpeg"), (picture(),"text/plain")]:
            with self.subTest(mime=mime):
                self.assertEqual(self.post(data, mime).status_code, 400)
        self.assertEqual(self.client.post("/remove-bg").status_code, 422)
        self.factory.assert_not_called()

    def test_limits(self):
        self.assertEqual(self.post(picture(size=(8193, 1))).status_code, 413)
        self.assertEqual(self.post(b"x" * (MAX_BYTES + 1)).status_code, 413)
        self.factory.assert_not_called()

    def test_origin(self):
        self.assertEqual(self.post(picture(),headers={"Origin":"https://example.org"}).status_code,403)

    def test_malformed_request(self):
        r = self.client.post("/remove-bg", content=b"invalid",
                             headers={"content-type":"multipart/form-data; boundary=abc"})
        self.assertEqual(r.status_code, 400)

    def test_bomb(self):
        with patch.object(Image, "MAX_IMAGE_PIXELS", 100):
            self.assertEqual(self.post(picture()).status_code, 413)
        self.factory.assert_not_called()

    def test_orientation(self):
        data = BytesIO()
        exif = Image.Exif()
        exif[274] = 6
        Image.new("RGB", (80, 60)).save(data, "JPEG", exif=exif)
        r = self.post(data.getvalue(), "image/jpeg")
        self.assertEqual(Image.open(BytesIO(r.content)).size, (60, 80))

    def test_missing_model(self):
        from backend.image_service import model_path
        self.factory.side_effect = model_path
        with patch("pathlib.Path.is_file", return_value=False):
            self.assertEqual(self.post(picture()).status_code, 503)

    def test_internal_error(self):
        self.factory.side_effect = RuntimeError("private path")
        r = self.post(picture())
        self.assertEqual(r.status_code, 500)
        self.assertNotIn("private path", r.text)

    def test_busy(self):
        started, finish = threading.Event(), threading.Event()
        def slow(im):
            started.set()
            finish.wait(10)
            return [Image.new("L", im.size)]
        self.factory.return_value.predict.side_effect = slow
        result = []
        worker = threading.Thread(target=lambda: result.append(self.post(picture())))
        worker.start()
        try:
            self.assertTrue(started.wait(5))
            self.assertEqual(self.client.get("/").status_code, 200)
            self.assertEqual(self.post(picture()).status_code, 429)
        finally:
            finish.set()
            worker.join()
        self.assertEqual(result[0].status_code, 200)
