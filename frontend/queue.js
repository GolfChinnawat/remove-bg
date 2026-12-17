import {defaults} from './editor.js?v=studio3'

export const states = {pending:'รอคิว',processing:'กำลังลบพื้นหลัง',completed:'เสร็จแล้ว',failed:'ไม่สำเร็จ',cancelled:'ยกเลิกแล้ว'}
export const items = []
export const queue = {active:false,paused:false}
export const limit = 100*1024*1024
export const full = () => items.reduce((sum,item)=>sum+(item.result?.size || 0)+(item.aiResult?.size || 0),0) >= 256*1024*1024

// Read dimensions before allocating a decoded image buffer.
export async function inspect(file) {
  if (!file.size || file.size > 20*1024*1024) throw Error('ไฟล์ว่างหรือใหญ่เกิน 20 MiB')
  const data = new DataView(await file.slice(0,1024*1024).arrayBuffer())
  const u16 = i => data.getUint16(i)
  let w,h
  if (file.type === 'image/png' && data.byteLength >= 24 &&
      data.getUint32(0) === 0x89504e47 && data.getUint32(4) === 0x0d0a1a0a &&
      data.getUint32(12) === 0x49484452) {
    w = data.getUint32(16)
    h = data.getUint32(20)
  } else if (['image/jpeg','image/jpg'].includes(file.type) && data.byteLength > 2 && u16(0) === 0xffd8) {
    let i = 2
    while (i+9 < data.byteLength && data.getUint8(i) === 255) {
      const marker = data.getUint8(i+1)
      if (marker === 255) { i++; continue }
      if ([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker)) {
        h = u16(i+5)
        w = u16(i+7)
        break
      }
      if (marker === 218 || u16(i+2) < 2) break
      i += 2 + u16(i+2)
    }
  }
  if (!w || !h) throw Error('เลือกไฟล์ JPG หรือ PNG ที่อ่านได้')
  if (w*h > 24000000 || Math.max(w,h)>8192) throw Error('ภาพเกิน 24 MP หรือด้านใดด้านหนึ่งเกิน 8192 px')
  const bitmap = await createImageBitmap(file)
  if (bitmap.width * bitmap.height !== w*h) {
    bitmap.close()
    throw Error('ขนาดภาพไม่ตรงกับข้อมูลไฟล์')
  }
  return bitmap
}

export async function prepare(file) {
  const bitmap = await inspect(file)
  const {width,height} = bitmap
  const scale = Math.min(1,160/Math.max(width,height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1,Math.round(width*scale))
  canvas.height = Math.max(1,Math.round(height*scale))
  canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height)
  bitmap.close()
  const thumb = await new Promise(resolve => canvas.toBlob(resolve))
  return {file,width,height,thumb:URL.createObjectURL(thumb),url:URL.createObjectURL(file),
          state:'pending',settings:defaults()}
}

export function dispose(item) {
  for (const url of [item.thumb,item.url]) if (url) URL.revokeObjectURL(url)
  items.splice(items.indexOf(item),1)
}

export async function run(update) {
  if (queue.active) return
  queue.active = true
  try {
    while (!queue.paused) {
      const item = items.find(i => i.state === 'pending')
      if (!item) break
      if (full()) {
        queue.paused = true
        update(item)
        break
      }
      item.state = 'processing'
      update(item)
      try {
        const body = new FormData()
        body.append('file',item.file)
        // Keep the original one-file contract for the default mode.
        const mode = item.nextQuality || item.quality
        if (mode !== 'balanced') body.append('quality',mode)
        if (item.nextFlat) body.append('flat','1')
        const r = await fetch('/remove-bg',{method:'POST',body})
        if (!r.ok) {
          const detail = (await r.json()).detail
          if (mode!=='balanced' && r.status===400 && detail==='ข้อมูลอัปโหลดไม่ถูกต้อง')
            throw Error('โปรดบันทึกงาน ปิดเซิร์ฟเวอร์เดิม แล้วเปิด start.bat ใหม่เพื่อเลือกคุณภาพ')
          throw Error(detail || 'ประมวลผลไม่สำเร็จ')
        }
        const blob = await r.blob()
        if (blob.type !== 'image/png') throw Error('ผลลัพธ์ไม่ใช่ PNG')
        const check = await createImageBitmap(blob)
        const valid = check.width === item.width && check.height === item.height
        check.close()
        if (!valid) throw Error('ขนาดภาพผลลัพธ์ไม่ถูกต้อง')
        item.result = blob
        item.aiResult = null
        item.quality = item.nextQuality || item.quality
        item.flat = !!item.nextFlat
        item.nextFlat = false
        item.nextQuality = null
        item.error = ''
        item.state = 'completed'
      } catch (error) {
        item.state = item.result ? 'completed' : 'failed'
        item.nextFlat = false
        item.nextQuality = null
        item.error = error.message
      }
      update(item)
    }
  } finally { queue.active = false }
}
