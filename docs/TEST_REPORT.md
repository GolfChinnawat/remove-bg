# รายงานการพัฒนาและ QA · 17 ธันวาคม 2026

สถานะรวม PARTIAL PASS ฟังก์ชันหลักใช้งานผ่าน localhost ได้แล้ว ยังมีข้อจำกัดด้าน RAM เวลา inference และการติดตั้งออฟไลน์บนเครื่องใหม่

## สรุปราย Phase

| Phase | สถานะและหลักฐาน | Skills และไฟล์ | งานต่อเนื่อง |
|---|---|---|---|
| 0 | PASS การตรวจสภาพเดิม ทดสอบ AI เดิม FAIL timeout | project-planner, smart-debugging, code-review, safe-git · docs/BASELINE.md | แยกเวลา init และ inference |
| 1 | PASS ใช้ session ร่วม ตรวจเนื้อหา MIME ขนาดและข้อมูลเสีย จัดงาน CPU นอก event loop ตอบ 429 เมื่องานซ้อน | backend-engineering, api-design, performance, resource-monitoring · backend/main.py, image_service.py, validation.py, requirements*.txt, benchmarks/benchmark.py | ทดสอบกับ UI |
| 2 | PASS Chromium 320/360/768/1366 ไม่มี document overflow ในสภาพที่ทดสอบ มีปุ่มรับ focus และสถานะภาษาไทย | frontend-design, responsive-design, accessibility, ux-audit · frontend/index.html, style.css, script.js | ตรวจ slider |
| 3 | PASS เมาส์ สัมผัส ArrowRight ภาพ 3 สัดส่วน ค่าเริ่มต้น 50 และไม่เรียก AI ขณะเลื่อน | accessibility, frontend-design · frontend/comparison.js | ตรวจส่งออก |
| 4 | PASS สี HEX, Linear, Radial, Cover, Contain, reset, PNG, JPEG, apply all | simple-code, frontend-design · frontend/editor.js, export.js | ผูกการตั้งค่ากับคิว |
| 5 | PASS จำลอง API สำหรับ batch 1/5/10/20 รายการ เพิ่มรูป ลากวาง พัก ยกเลิก ลองอีกครั้ง ดาวน์โหลดหลายไฟล์ ZIP ชื่อซ้ำ CRC ผ่าน | clean-architecture, integration-testing · frontend/queue.js, script.js, export.js | ตรวจคุณภาพผลจริง |
| 6 | PASS การประเมินภาพจริงและภาพสังเคราะห์รวม 5 รายการ รวมการเปรียบเทียบ matting 2 ภาพ | ai-engineering, ml-engineering · benchmarks/quality.py, matting.py, docs/AI_QUALITY.md | คงโมเดลเดิม |
| 7 | PARTIAL PASS ตรวจการอัปโหลด Origin, Host, CSP, URL, race และชื่อไฟล์ ตรวจ Advisory เฉพาะรายการ | security-audit, dependency-audit, secret-protection, safe-refactoring · .gitignore, backend, frontend | สแกน dependency เต็มชุดเมื่อมีเครื่องมือ |
| 8 | PARTIAL PASS unittest 10 ผ่าน Chromium จำลอง API และ E2E โมเดลจริงผ่าน pytest BLOCKED | test-engineering, integration-testing, regression-check · tests/test_api.py, browser.py, browser.cjs | ทวนผลก่อนเปิดใช้ |
| 9 | PASS เปิด start.bat ได้จริง GET / 200 และตรวจพอร์ตซ้ำได้ จัดทำคู่มือและภาพหน้าจอ | release-check, technical-writing, project-report · README.md, start.bat, backend/preflight.py, docs | ตรวจข้อจำกัดก่อนเผยแพร่ |

เปรียบเทียบเวลาก่อนและหลังที่ [PERFORMANCE.md](PERFORMANCE.md) และผลประเมินโมเดลที่ [AI_QUALITY.md](AI_QUALITY.md) ไม่มีการเปลี่ยนโมเดลหรือดาวน์โหลดโมเดลเพิ่ม ไม่มีการ commit, push หรือ deploy

## คำสั่งและผลจริง

รันจากโฟลเดอร์โปรเจกต์ด้วย .venv บน Python 3.12.1 และ Node.js 24 เดิม ใช้ playwright-core ที่มีอยู่ในเครื่องผ่าน PLAYWRIGHT_CORE เฉพาะการทดสอบ ไม่มีการแก้แพ็กเกจของโปรเจกต์อื่น

| คำสั่ง | ผล |
|---|---|
| python -m unittest discover -s tests -v | PASS 10/10 รวม PNG alpha, JPG, EXIF, session reuse, corrupt, mime, oversized, decompression bomb, multipart เสีย, cross-origin, missing model, internal error, busy และ GET ระหว่างทำงาน ใช้ตัวจำลอง mask แทน ONNX |
| node --check สำหรับทุกไฟล์ใน frontend | PASS |
| python -m tests.browser | PASS Chromium ผ่าน Uvicorn จำลองเฉพาะ POST ประมวลผล ตรวจคิวไม่ส่งซ้อน สลับภาพ ขนาดตำแหน่งภาพซ้อน XSS ชื่อไฟล์ ไฟล์ซ้ำ ภาพพื้นหลังเสีย ปรับมุม ส่งออกและตรวจไฟล์ด้วย Pillow และ zipfile |
| python -m tests.browser --real | PASS Chromium → Uvicorn → BRIA → PNG 512 × 512 ตรวจ alpha 0–255 และพิกเซลโปร่งใสมี RGB 0 รอบตรวจซ้ำใช้ decode 0.023, init 13.985, inference 48.472 และ encode 0.024 s ตัวทดสอบปิดกั้น socket.connect ที่ไม่ใช่ loopback ใน Python และปฏิเสธคำขอเว็บนอก origin ใน Playwright |
| python -m benchmarks.benchmark 2 | PASS ได้ 2 PNG ขนาดเดิม session ถูกใช้ซ้ำ |
| python -m benchmarks.quality | PASS ภาพในเครื่อง 5 รายการต่อเนื่อง |
| python -m benchmarks.matting | PASS เปรียบเทียบเพิ่มเติม 2 รายการ |
| start.bat --check และ start.bat | PASS ผ่าน checksum และพอร์ต เปิด 127.0.0.1:8000 ได้จริง การตรวจซ้ำเมื่อพอร์ตไม่ว่างคืน exit 1 ตามคาด |
| python -m pip check | FAIL พบ grpcio-status และ protobuf ขัดกันในแพ็กเกจที่อ่านจาก Python เดิม |
| python -m pytest และ python -m pip_audit | BLOCKED ไม่ได้ติดตั้ง pip ติดต่อ PyPI ไม่ได้ WinError 10013 |

FastAPI TestClient ส่งคำเตือน StarletteDeprecationWarning เกี่ยวกับ HTTPX ในชุดทดสอบ เก็บไว้โดยไม่ปิดคำเตือน

## ความปลอดภัยและสิ่งที่ยังไม่ยืนยัน

- ตรวจเทียบ [Advisory ของ python-multipart](https://github.com/advisories/GHSA-pp6c-gr5w-3c5g) ซึ่งกระทบรุ่นก่อน 0.0.27 กับรุ่น 0.0.32 และ [Advisory ของ Pillow](https://github.com/advisories/GHSA-62p4-gmf7-7g93) ซึ่งกระทบรุ่นก่อน 12.3.0 กับ 12.3.0 ไม่อยู่ในช่วงที่ระบุทั้งสองรายการ การตรวจนี้ไม่ครอบคลุมช่องโหว่อื่นหรือ dependencies ทางอ้อม
- ข้อมูลภาพอยู่ในเครื่อง ไม่มีการเขียนลงระบบจัดเก็บของแอป ไฟล์ใน tests/output มาจากชุดทดสอบเท่านั้น ชื่ออัปโหลดไม่ถูกนำไปเปิดเป็น path ใน backend และใช้ textContent ที่ frontend
- NOT TESTED การถอดสายเครือข่ายจริง, ติดตั้งจากเครื่อง Windows เปล่า, Browser อื่น, โทรศัพท์จริง, โปรแกรมอ่านหน้าจอ, การทดสอบ memory leak ระยะยาว และการเทียบ WCAG เต็มชุด
- NOT TESTED คิว Browser ที่ใช้โมเดลจริง 5/10/20 ภาพ การทดสอบคิวหลายขนาดใช้ API จำลอง การทดสอบจริง 5 ภาพใช้ service ต่อเนื่อง นอกจากนี้ยังไม่ได้ทดสอบไฟล์ผลลัพธ์สะสมจนเต็ม 256 MiB
- ทดสอบการสั่งยกเลิกเฉพาะงานที่รอ ไม่มีการบังคับหยุด ONNX การกดเริ่มใหม่ระหว่างทำงานจะเก็บงานนั้นไว้ ขนาดไฟล์แบบบีบอัดไม่สามารถระบุ RAM ที่ต้องใช้ทั้งหมด
- ใช้ไลบรารีเดิมผ่าน system-site-packages เพื่อไม่ปรับ Global Python พฤติกรรม offline resolver ผูกกับ rembg 2.0.81 ให้ทดสอบซ้ำก่อนเปลี่ยนเวอร์ชัน

## คุณภาพก่อนและหลัง

| ด้าน | ก่อน | หลัง |
|---|---|---|
| Functionality | เลือกภาพเดียวและหมดเวลาใน AI | E2E สำเร็จและมี Editor, Queue, ZIP |
| AI Quality | ไม่มีภาพสำเร็จให้เปรียบเทียบ | ประเมินภาพ 5 ตัวอย่าง มีความคลาดเคลื่อนที่ขอบเล็ก |
| UI/UX | ช่องอัปโหลดเข้าไม่ถึงด้วย Tab | ใช้ปุ่มจริงและ range พร้อม keyboard และ touch |
| Performance | เกินเวลาทดสอบ | มีตัวเลข cold และ warm ยังใช้เวลาหลักนาทีและ RAM สูง |
| Security | คืนข้อความ exception และเชื่อ MIME | ตรวจรูป จำกัดโหลดและแยกข้อความผิดพลาด ยังต้อง audit เต็ม |
| Maintainability | UI และ backend รวมในไฟล์หลัก | แยกหน้าที่เป็นโมดูลและระบุเวอร์ชัน runtime |
| Testing | ไม่มีชุดทดสอบ | มี API, Chromium, Benchmark, ตรวจ export และภาพจริง |
