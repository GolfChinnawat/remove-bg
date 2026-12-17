// Coordinates and stroke widths are in original image pixels, independent of zoom.
const el = id => document.getElementById(id)
const dialog = el('maskDialog')
const view = el('maskViewport')
const canvas = el('maskCanvas')
const ctx = canvas.getContext('2d', {willReadFrequently:true})
const patch = document.createElement('canvas')
const source = patch.getContext('2d', {willReadFrequently:true})
const maxPoints = 30000
let item, original, base, ai, commit, pointer, zoom, saving, opening
let strokes = [], cursor = 0, brush = 'erase'

function tools() {
  el('undo').disabled = cursor === 0
  el('redo').disabled = cursor === strokes.length
  el('sizeText').value = el('brushSize').value+' px'
  el('hardText').value = el('hardness').value+'%'
  canvas.style.cursor = brush==='pan' ? 'grab' : 'crosshair'
  for (const b of dialog.querySelectorAll('[data-brush]'))
    b.setAttribute('aria-pressed',String(b.dataset.brush===brush))
}

function scale(value) {
  const x = (view.scrollLeft+view.clientWidth/2)/view.scrollWidth
  const y = (view.scrollTop+view.clientHeight/2)/view.scrollHeight
  zoom = Math.min(16,Math.max(.125,value))
  const fit = Math.min(view.clientWidth/canvas.width,view.clientHeight/canvas.height)
  canvas.style.width = canvas.width*fit*zoom+'px'
  canvas.style.height = canvas.height*fit*zoom+'px'
  view.scrollLeft = x*view.scrollWidth-view.clientWidth/2
  view.scrollTop = y*view.scrollHeight-view.clientHeight/2
  el('fitMask').textContent = 'พอดีจอ · '+Math.round(zoom*100)+'%'
}
new ResizeObserver(()=>{if (dialog.open) scale(zoom)}).observe(view)
el('zoomIn').onclick = ()=>scale(zoom*1.5)
el('zoomOut').onclick = ()=>scale(zoom/1.5)
el('fitMask').onclick = ()=>scale(1)
for (const b of dialog.querySelectorAll('[data-brush]')) b.onclick=()=>{brush=b.dataset.brush; tools()}
el('brushSize').oninput = el('hardness').oninput = tools

function point(event) {
  const r = canvas.getBoundingClientRect()
  return [Math.floor((event.clientX-r.left)*canvas.width/r.width)+.5,
          Math.floor((event.clientY-r.top)*canvas.height/r.height)+.5]
}

// Rasterize a capsule per segment. Read only intersecting tiles, never a full
// image per undo entry. Restore interpolates toward the source's actual alpha.
function segment(s, [ax,ay], [bx,by]) {
  const dx=bx-ax, dy=by-ay, length=dx*dx+dy*dy
  const r=s.size/2
  const right=Math.min(canvas.width,Math.ceil(Math.max(ax,bx)+r))
  const bottom=Math.min(canvas.height,Math.ceil(Math.max(ay,by)+r))
  const left=Math.max(0,Math.floor(Math.min(ax,bx)-r))
  const top=Math.max(0,Math.floor(Math.min(ay,by)-r))
  for (let y=top;y<bottom;y+=256) for (let x=left;x<right;x+=256) {
    const w=Math.min(256,right-x), h=Math.min(256,bottom-y)
    const data=ctx.getImageData(x,y,w,h), pixels=data.data
    let src
    if (s.mode==='restore') {
      source.clearRect(0,0,w,h)
      source.drawImage(original,x,y,w,h,0,0,w,h)
      src=source.getImageData(0,0,w,h).data
    }
    for (let v=0;v<h;v++) for (let u=0;u<w;u++) {
      const px=x+u+.5-ax, py=y+v+.5-ay
      const t=length ? Math.max(0,Math.min(1,(px*dx+py*dy)/length)) : 0
      const d=Math.hypot(px-t*dx,py-t*dy)
      if (d>r) continue
      const weight=s.hard===1 ? 1 : Math.min(1,(r-d)/(r*(1-s.hard)))
      const i=(v*w+u)*4
      if (src) {
        pixels[i]=src[i]; pixels[i+1]=src[i+1]; pixels[i+2]=src[i+2]
      }
      pixels[i+3] += ((src ? src[i+3] : 0)-pixels[i+3])*weight
    }
    ctx.putImageData(data,x,y)
  }
}

function drawBase(bitmap) {
  ctx.clearRect(0,0,canvas.width,canvas.height)
  ctx.drawImage(bitmap,0,0)
}
function replay() {
  drawBase(base)
  for (const s of strokes.slice(0,cursor)) {
    if (s.mode==='reset') drawBase(ai)
    else s.points.forEach((p,i)=>segment(s,s.points[Math.max(0,i-1)],p))
  }
  tools()
}
function record(s) {
  strokes.length=cursor
  strokes.push(s)
  cursor++
  tools()
}
canvas.onpointerdown = event => {
  if (pointer || saving || event.button!==0) return
  canvas.setPointerCapture(event.pointerId)
  pointer={id:event.pointerId,x:event.clientX+view.scrollLeft,y:event.clientY+view.scrollTop}
  if (brush==='pan') return
  if (cursor>=150 || strokes.slice(0,cursor).reduce((n,s)=>n+(s.points?.length || 0),0)>=maxPoints) {
    el('maskInfo').textContent='ประวัติเต็ม กดใช้การแก้ไขแล้วเปิดเครื่องมืออีกครั้ง'
    pointer=null
    return
  }
  const p=point(event)
  const s={mode:brush,size:+el('brushSize').value,hard:el('hardness').value/100,points:[p]}
  pointer.stroke=s
  record(s)
  segment(s,p,p)
}
canvas.onpointermove = event => {
  if (pointer?.id!==event.pointerId) return
  const s=pointer.stroke
  if (!s) {
    view.scrollLeft=pointer.x-event.clientX
    view.scrollTop=pointer.y-event.clientY
    return
  }
  const next=point(event)
  if (s.points.length>=maxPoints) return
  segment(s,s.points.at(-1),next)
  s.points.push(next)
}
canvas.onlostpointercapture = () => {pointer=null}
el('undo').onclick = ()=>{if (cursor) {cursor--;replay()}}
el('redo').onclick = ()=>{if (cursor<strokes.length) {cursor++;replay()}}
el('maskReset').onclick = ()=>{record({mode:'reset'});drawBase(ai)}
el('maskClose').onclick = ()=>dialog.close()
dialog.oncancel = e=>{if(saving) e.preventDefault()}

function release() {
  original?.close()
  base?.close()
  if (ai!==base) ai?.close()
  original=base=ai=item=pointer=commit=null
  canvas.width=canvas.height=patch.width=patch.height=0
  cursor=0
  strokes=[]
}
dialog.onclose=release
el('maskApply').onclick = async ()=>{
  if (saving || !item) return
  saving=true
  dialog.inert=true
  try {
    const last=strokes[cursor-1]
    const blob=!last ? item.result : last.mode==='reset' ? item.aiResult || item.result :
      await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
    if (!blob) throw Error('บันทึก Mask ไม่สำเร็จ')
    commit(blob)
    dialog.close()
  } catch (error) {el('maskInfo').textContent=error.message}
  finally {saving=false;dialog.inert=false}
}

export async function openMask(target, apply, valid) {
  if (opening || dialog.open) return
  opening=true
  try {
    item=target
    commit=apply
    original=await createImageBitmap(item.file)
    base=await createImageBitmap(item.result)
    ai=item.aiResult ? await createImageBitmap(item.aiResult) : base
    if (!valid()) return release()
    canvas.width=item.width
    canvas.height=item.height
    patch.width=patch.height=256
    drawBase(base)
    brush='erase'
    tools()
    zoom=1
    el('maskInfo').textContent=item.width+' × '+item.height+' px · คืนภาพจากต้นฉบับ ลบหรือคืนค่าได้ก่อนกดใช้การแก้ไข'
    dialog.showModal()
    scale(1)
  } catch (e) {release();throw e}
  finally {opening=false}
}
