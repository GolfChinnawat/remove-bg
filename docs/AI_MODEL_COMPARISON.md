# Phase 2 และ 6 · โมเดลและประสิทธิภาพ

เครื่อง i5-11400H, 12 logical CPUs, RAM 7914 MiB ว่างตอนตรวจ 1584 MiB, NVIDIA RTX 3050 Laptop 4096 MiB ว่าง 3962 MiB driver 610.91 ทดสอบด้วย Python 3.12.1, rembg 2.0.81, ONNX Runtime 1.29.0 และ CPUExecutionProvider

## รุ่นที่ตรวจ

| รุ่น | ขนาดไฟล์โดยประมาณ | ผล |
|---|---:|---|
| [BRIA RMBG 2.0](https://huggingface.co/briaai/RMBG-2.0) | 1,024,331,469 bytes | PASS ยืนยัน SHA-256 และประมวลผลบน CPU สิทธิ์ฟรีสำหรับงานไม่เชิงพาณิชย์ |
| [BiRefNet General Lite](https://huggingface.co/ZhengPeng7/BiRefNet_lite) | 214 MB | BLOCKED ไม่ได้ดาวน์โหลด |
| [BiRefNet General](https://huggingface.co/ZhengPeng7/BiRefNet) | 928 MB | BLOCKED ไม่ได้ดาวน์โหลด |
| Portrait, HRSOD, HR, IS-Net, U2Net | ดูรายการต้นทาง | NOT TESTED ไม่อยู่ในชุดดาวน์โหลดที่อนุมัติ |

Model Card ของ BiRefNet ทั้งสองระบุ MIT ต้องยืนยัน checkpoint, สิทธิ์ของน้ำหนักที่แปลงเป็น ONNX และค่า SHA-256 ที่เชื่อถือได้ก่อนนำมาใช้ [รายการไฟล์ rembg](https://github.com/danielgatis/rembg/releases/expanded_assets/v0.0.0) คำขอ HEAD ไปยัง GitHub ล้มเหลว curl 7 และ pip ติดต่อ PyPI ไม่ได้ WinError 10013 ไม่มีการนำไฟล์จาก mirror ที่ตรวจสอบไม่ได้มาใช้ ไม่มีอันดับโมเดลใหม่ ไม่มีการลบโมเดลเดิม

ระบบได้เตรียม benchmark สำหรับผู้ใช้ที่มีไฟล์ตรงกับรุ่นใน rembg 2.0.81 ไว้แล้ว ไม่เรียกดาวน์โหลดเอง ใช้ตำแหน่ง .u2net/models/<model>/<model>.onnx ตรวจ SHA-256 จากแหล่งที่เชื่อถือได้ร่วมกับการตรวจ MD5 ระบุรุ่นของ rembg การมีแต่ MD5 ไม่พอ ตัวเลือก --model มีผลเฉพาะการทดลอง

## CPU และหน่วยความจำ

| ภาพ | Threads | Init s | Predict s | CPU เฉลี่ย % ทั้งเครื่อง | Peak Working Set MiB |
|---|---:|---:|---:|---:|---:|
| board | 2 | 11.31 | 65.82 | 10.24 | 2430.7 |
| lowcontrast | 2 | reuse | 53.21 | 12.17 | 2958.6 |
| vertical | 2 | reuse | 126.14 | 4.95 | 3689.5 |
| cable | 2 | 13.96 | 115.03 | 7.99 | 2460.9 |
| board | 4 | 12.23 | 56.29 | 16.83 | 3437.6 |
| board | 6 | 11.18 | 95.24 | 13.11 | 3076.5 |

ใช้ perf_counter และ process_time หารด้วยจำนวน logical CPUs วัด peak สะสมต่อโปรเซสด้วย GetProcessMemoryInfo สามรายการแรกใช้โปรเซสเดียวกัน โดย init_s ใน JSON คือค่าเริ่มต้นของโปรเซส แถวอื่นเริ่มโปรเซสใหม่ ภาระเครื่องไม่คงที่ ตัวเลข 4 threads ดีกว่าในหนึ่งครั้งแต่ใช้ peak สูงกว่า จึงคงค่าเดิม 2 threads และคิวทีละงาน ไม่เพิ่มเป็น 8 เมื่อ RAM ว่างน้อย

ผลจริง [2 threads](../benchmarks/results/bria-rmbg-2/board.json) · [4 threads](../benchmarks/results/bria-rmbg-4/board.json) · [6 threads](../benchmarks/results/bria-rmbg-6/board.json) · [สายไฟ](../benchmarks/results/bria-rmbg-2/cable.json)

## การประมวลผลซ้ำที่ localhost

ภาพ astronaut 512×512 ทดสอบด้วย Chromium และ BRIA จริง รอบแรก Balanced ใช้ init 10.559 s และ inference 48.440 s จากนั้น High ใช้ 0.306 s และ Fast 0.003 s สำหรับขั้นตอนหลังได้ Mask จาก cache โดยไม่รวม decode และ encode รอบทวนสอบใช้ init 13.719 s, inference 79.787 s และปรับซ้ำ 0.354 กับ 0.003 s ตามลำดับ จึงไม่ควรใช้ตัวเลขที่ได้จาก cache ประเมินความเร็วของรูปใหม่ ผล PNG ที่วัดรอบหลัง Balanced 319499 bytes, High 321961 bytes, Fast 441826 bytes Fast และ Balanced เท่ากันในระดับพิกเซล

## GPU

ONNX Runtime รายงาน CPUExecutionProvider และ AzureExecutionProvider เท่านั้น แอปบังคับ CPU ไม่มีการส่งรูปไป Azure ไม่มี CUDAExecutionProvider และไม่พบ wheel GPU ใน cache ที่ตรวจได้ จึงไม่ได้ติดตั้ง CUDA, cuDNN หรือเปลี่ยน driver ตัวเลือก --gpu ใน benchmark ตรวจ provider และ fallback ไป CPU พร้อมบันทึก providers ที่ใช้จริง ไม่มีการอ้างผล CUDA จากการ fallback ควรทดลองใน venv แยกพร้อม [ONNX Runtime CUDA compatibility](https://onnxruntime.ai/docs/execution-providers/CUDA-ExecutionProvider.html) ก่อนแก้ค่าหลัก

## การทำซ้ำจากโฟลเดอร์โปรเจกต์

```powershell
$p = ".\.venv\Scripts\python.exe"
& $p -m benchmarks.compare_models --threads 2
& $p -m benchmarks.compare_models --threads 4 --limit 1
& $p -m benchmarks.compare_models --threads 6 --limit 1
& $p -m benchmarks.mask_metrics
& $p -m benchmarks.quality
& $p -m benchmarks.edge_study
```

คำสั่ง quality ต้องมี scikit-image พร้อมไฟล์ตัวอย่างในเครื่อง และ edge_study ใช้ผลจาก quality กับ compare_models ชื่อไฟล์อ้างอิงตามโปรเจกต์ ตัวอย่างสำหรับโมเดลที่มี SHA-256 ผ่านการตรวจแหล่งที่มาแล้ว

```powershell
& $p -m benchmarks.compare_models --model birefnet-general-lite --sha256 $trustedLiteSHA256
& $p -m benchmarks.mask_metrics benchmarks/results/birefnet-general-lite-2
```

ดู [ผลการวิเคราะห์ภาพและข้อจำกัด](AI_UPGRADE_REPORT.md)

