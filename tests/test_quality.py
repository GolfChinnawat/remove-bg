from io import BytesIO
from unittest import TestCase
from unittest.mock import patch
from fastapi.testclient import TestClient
from PIL import Image
import numpy as np

from backend.main import app
from backend.image_service import ImageService
from backend.model_manager import providers, model_path
from backend.mask_refinement import guided
from benchmarks.mask_metrics import metrics
from tests.test_api import picture


class QualityTests(TestCase):
    def test_quality_modes_and_mask_reuse(self):
        with patch("backend.image_service.create_session") as new, TestClient(app, base_url="http://localhost") as client:
            predict = new.return_value.predict
            predict.side_effect = lambda im: [Image.new("L", im.size, 180)]
            def send(mode, image):
                return client.post("/remove-bg", data={"quality":mode},
                                   files={"file":("test.png",image,"image/png")})
            data = picture()
            self.assertEqual(send("unknown", data).status_code, 400)
            new.assert_not_called()
            for mode in ("fast", "balanced", "high"):
                response = send(mode, data)
                self.assertEqual(response.status_code, 200)
                result = Image.open(BytesIO(response.content))
                self.assertEqual(result.size, (80,60))
                self.assertEqual(result.getchannel("A").getextrema(), (0,180))
            predict.assert_called_once()
            self.assertEqual(send("high", picture(size=(81,60))).status_code,200)
            self.assertEqual(predict.call_count,2)
            new.assert_called_once()

    def test_source_alpha_is_an_upper_bound(self):
        im = Image.new("RGBA",(300, 20), (22, 70, 100, 111))
        buf = BytesIO()
        im.save(buf,"PNG")
        engine = ImageService()
        with patch("backend.image_service.create_session") as new:
            new.return_value.predict.return_value = [Image.new("L", im.size, 255)]
            result = Image.open(BytesIO(engine.process(buf.getvalue(),"image/png","high")))
            self.assertEqual(result.getchannel("A").getextrema(), (111,111))

    def test_refinement_bounds_and_tiles(self):
        rgb = Image.new("RGB",(810,775),"white")
        m = np.tile(np.arange(810,dtype=np.uint8),(775,1))
        out = np.asarray(guided(rgb, Image.fromarray(m)))
        self.assertEqual(out.shape,m.shape)
        self.assertLessEqual(abs(out.astype(int)-m).max(),32)
        self.assertTrue((out[m==0]==0).all())
        self.assertTrue((out[m==255]==255).all())

    def test_model_allowlist(self):
        for model in ("../../xxx", "birefnet-general-lite", "birefnet-general"):
            with self.assertRaises(ValueError):
                model_path(model)
        with patch("backend.model_manager.Path.is_file",return_value=False):
            from fastapi import HTTPException
            with self.assertRaises(HTTPException):
                model_path("birefnet-general", "a"*64)

    def test_checksum_rejects_wrong_model(self):
        from fastapi import HTTPException
        with patch("backend.model_manager.DIGEST", "0"*64), patch("backend.model_manager.Path.open",
                side_effect=lambda *args:BytesIO(b"wrong file")), patch("backend.model_manager.Path.is_file", return_value=True):
            with self.assertRaises(HTTPException):
                model_path()

    def test_provider_fallback(self):
        self.assertEqual(providers(["CPUExecutionProvider"],True),["CPUExecutionProvider"])
        self.assertEqual(providers(["CUDAExecutionProvider"],False),["CPUExecutionProvider"])
        self.assertEqual(providers(["CUDAExecutionProvider"],True)[0],"CUDAExecutionProvider")

    def test_flat_option_is_explicit_and_keeps_colored_wire(self):
        sample = Image.new("RGB", (80,80), "white")
        sample.paste("red",(25,10,28,70))
        data=BytesIO()
        sample.save(data,"PNG")
        mask=Image.new("L",sample.size)
        mask.paste(255,(15,5,65,75))
        with patch("backend.image_service.create_session") as new, TestClient(app, base_url="http://localhost") as client:
            new.return_value.predict.return_value=[mask]
            def send(quality, flat):
                return client.post("/remove-bg", data={"quality":quality,"flat":flat},
                                   files={"file":("board.png",data.getvalue(),"image/png")})
            self.assertEqual(send("fast","1").status_code,400)
            for flag,expected in (("0",255),("1",0),("0",255)):
                response=send("high",flag)
                self.assertEqual(response.status_code,200)
                alpha=Image.open(BytesIO(response.content)).getchannel("A")
                self.assertEqual(alpha.getpixel((40,40)),expected)
                self.assertEqual(alpha.getpixel((26,40)),255)
            new.return_value.predict.assert_called_once()

    def test_reference_metrics(self):
        a = Image.new("L",(20,20))
        a.paste(255,(5,5,15,15))
        score = metrics(a,a)
        for key in ("iou","dice","boundary_f"):
            self.assertEqual(score[key],1)
        for key in ("lost","residue","mse","sad","gradient"):
            self.assertEqual(score[key],0)

