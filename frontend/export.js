import {compose} from './editor.js?v=studio3'

export async function renderFile(item) {
  const s = item.settings
  if (s.mode === 'transparent') return item.result
  if (s.mode === 'photo' && !s.photo) throw Error('กรุณาเลือกภาพพื้นหลังก่อน')
  const canvas = document.createElement('canvas')
  canvas.width = item.width
  canvas.height = item.height
  let fg,bg
  try {
    fg = await createImageBitmap(item.result)
    if (s.mode === 'photo') bg = await createImageBitmap(s.photo)
    compose(canvas,fg,bg,s)
    const type = s.format === 'JPEG' ? 'image/jpeg' : 'image/png'
    const blob = await new Promise(resolve => canvas.toBlob(resolve,type,s.quality/100))
    if (blob?.type !== type) throw Error('หน่วยความจำไม่พอสำหรับส่งออกรูปนี้')
    return blob
  } finally {
    fg?.close()
    bg?.close()
    canvas.width = canvas.height = 0
  }
}

function save(blob,name) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href),30000)
}

// ZIP32 STORE: PNG/JPEG payloads are already compressed. Keep Blob parts intact.
const crcTable = Uint32Array.from({length:256},(_,n) => {
  for (let k=0;k<8;k++) n = (n>>>1) ^ (n&1 ? 0xedb88320 : 0)
  return n
})
async function checksum(blob) {
  let crc = -1
  const reader = blob.stream().getReader()
  for (;;) {
    const {done,value} = await reader.read()
    if (done) return ~crc
    for (const byte of value) crc = crcTable[(crc^byte)&255] ^ (crc>>>8)
  }
}
function record(...fields) {
  const view = new DataView(new ArrayBuffer(fields.reduce((sum,v) => sum+(Array.isArray(v)?4:2),0)))
  let i=0
  for (const v of fields) {
    if (Array.isArray(v)) {view.setUint32(i,v[0],true);i+=4}
    else {view.setUint16(i,v,true);i+=2}
  }
  return view.buffer
}
class Archive {
  files = []
  directory = []
  offset = 0
  async add(blob,name) {
    if (this.offset+blob.size > 256*1024*1024) throw Error('ZIP เกิน 256 MiB กรุณาแบ่งคิวให้เล็กลง')
    const bytes = new TextEncoder().encode(name)
    const fields = [20,0x800,0,0,33,[await checksum(blob)],[blob.size],[blob.size],bytes.length,0]
    const header = record([0x04034b50],...fields)
    this.files.push(header,bytes,blob)
    this.directory.push(record([0x02014b50],20,...fields,0,0,0,[0],[this.offset]),bytes)
    this.offset += header.byteLength+bytes.length+blob.size
  }
  finish() {
    const directory = new Blob(this.directory)
    const n = this.files.length/3
    const end = record([0x06054b50],0,0,n,n,[directory.size],[this.offset],0)
    return new Blob([...this.files,directory,end],{type:'application/zip'})
  }
}

export async function download(items,zip,report) {
  const names = new Set()
  const archive = zip && new Archive()
  for (const [i,item] of items.entries()) {
    report((zip?'กำลังสร้าง ZIP ':'กำลังส่งออก ')+(i+1)+' / '+items.length)
    const blob = await renderFile(item)
    const stem = item.file.name.replace(/\.[^.]*$/,'').replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').replace(/^\.+/,'').slice(0,110) || 'image'
    const suffix = item.settings.mode === 'transparent' ? '-no-bg' : '-edited'
    const ext = blob.type === 'image/jpeg' ? '.jpg' : '.png'
    let n=1, name
    do {name = stem+suffix+(n===1?'':'-'+n)+ext;n++} while (names.has(name.toLowerCase()))
    names.add(name.toLowerCase())
    if (zip) await archive.add(blob,name)
    else save(blob,name)
  }
  if (zip) save(archive.finish(),'remove-bg.zip')
}
