# Phase 0 · 17 ธันวาคม 2026

เครื่อง Windows มี 12 logical CPUs และ RAM 7.73 GiB โปรเจกต์เดิมใช้ Python 3.12.1 จาก python.org แต่ python บน PATH เป็น MSYS2 และ py launcher พบ Python 3.11 ยังไม่มี .venv ไม่พบ Git repository และไม่มี test suite

ตรวจ Get-FileHash แล้วพบ BRIA RMBG 2.0 ใน %USERPROFILE%/.rembg/models/bria-rmbg ค่าตรงกับ rembg 2.0.81 โฟลเดอร์ .u2net ในโปรเจกต์มี Numba cache และโฟลเดอร์โมเดลว่าง

| การตรวจ | ผลเดิม |
|---|---|
| GET หน้าเว็บ, CSS, JS | PASS 200 |
| ไม่ส่งไฟล์ / text/plain | PASS 422 / 400 |
| ข้อมูลเสียที่อ้าง PNG | FAIL 500 พร้อมรายละเอียดภายใน |
| ไฟล์ PNG 640 × 480 | FAIL คำขอแรก timeout 180 s รอบจำกัด OMP หมดเวลา 240 s |
| เปิดหน้าเว็บระหว่าง AI | FAIL Chromium timeout 30 s ระหว่างทดสอบ |
| Browser จำลอง API | PASS เลือกไฟล์ ลากวาง ดาวน์โหลดภาพเดี่ยว |
| Keyboard | FAIL upload area tabIndex -1 |
| คุณภาพ AI ต้นฉบับ | BLOCKED ไม่มีผลสำเร็จในเวลาทดสอบ |
| pip check | FAIL grpcio-status 1.71.2 ต้องการ protobuf >=5.26.1,<6 แต่พบ 4.25.9 |

ตรวจด้วย git status --short --branch, py -0p, pip list, pip check, node --check frontend/script.js, Python HTTPX + Uvicorn และ Playwright Chromium ในหน่วยความจำ ระบบเดิมอ่านไฟล์ทั้งก้อน ตรวจแค่ MIME สร้าง session ทุกครั้งและทำงาน CPU ใน event loop กรณีภาพหลายรูปอ่านเฉพาะไฟล์แรก ไม่มีการคืน Blob URL

รายงานนี้บันทึกจากการวัดก่อนแก้ไข ไม่มีการเก็บสำเนาโค้ดต้นฉบับหรือสร้าง Git commit
