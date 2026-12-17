import {items, queue, run, states, prepare, inspect, dispose, limit, full} from './queue.js?v=quality1'
import {openMask} from './mask-editor.js?v=quality1'
import {comparison, resize} from './comparison.js?v=studio3'
import {defaults, bindEditor, controls, compose} from './editor.js?v=studio3'
import {download} from './export.js?v=studio3'

const $ = id => document.getElementById(id)
let current, foreground, background, previewItem, previewPhoto
let revision = 0, generation = 0, busy = false, ingestion = Promise.resolve()
let photoRequest = 0
const completed = () => items.filter(i => i.state === 'completed')
const modeText = {
  fast:'Fast · ใช้ BRIA เดิม ลดการบีบอัด PNG ไฟล์อาจใหญ่ขึ้น',
  balanced:'Balanced · ผล BRIA ตามปกติ',
  high:'High Quality · ปรับขอบตามสี อาจมีพื้นหลังติดเพิ่มบางจุด'
}
for (const option of $('defaultQuality').options) $('qualityMode').add(option.cloneNode(true))
$('qualityMode').onchange = () => {
  const mode = $('qualityMode').value
  $('flatOption').hidden = mode!=='high'
  $('modeInfo').textContent = mode==='high' && $('flat').checked ?
    'เหมาะกับสายไฟหรือแผงวงจรบนพื้นเรียบ ส่วนที่สีตรงกับพื้นอาจถูกลบด้วย' : modeText[mode]
}
$('flat').onchange = $('qualityMode').onchange
const notice = message => {
  $('notice').textContent = message
  $('notice').hidden = !message
}

function release() {
  foreground?.close()
  background?.close()
  foreground = background = previewItem = previewPhoto = null
  $('after').width = $('after').height = 0
}

function paint() {
  if (!foreground || previewItem !== current) return
  compose($('after'),foreground,background,current.settings)
}

async function preview(item,token) {
  const canvas = $('after')
  const scale = Math.min(1,1800/Math.max(item.width,item.height))
  const width = Math.max(1,Math.round(item.width*scale))
  const height = Math.max(1,Math.round(item.height*scale))
  const photo = item.settings.mode === 'photo' && item.settings.photo
  try {
    if (previewItem !== item) {
      const fg = await createImageBitmap(item.result,{resizeWidth:width,resizeHeight:height})
      if (token !== revision) return fg.close()
      foreground = fg
      previewItem = item
      canvas.width = width
      canvas.height = height
    }
    if (previewPhoto !== photo) {
      background?.close()
      background = null
      previewPhoto = null
      if (photo) {
        const bg = await createImageBitmap(photo)
        if (token !== revision) return bg.close()
        background = bg
        previewPhoto = photo
      }
    }
    paint()
    comparison(item,true,false)
  } catch { if (token === revision) notice('เปิดภาพตัวอย่างไม่ได้ ลองเลือกรูปอีกครั้ง') }
}

function workspace(reset=false) {
  const token = ++revision
  const item = current
  const ready = item?.state === 'completed'
  $('tools').hidden = !ready
  $('rerun').disabled = $('maskOpen').disabled = busy || !ready
  if (ready) {
    $('qualityMode').value = item.quality
    $('flat').checked = !!item.flat
    $('qualityMode').onchange()
    if (item.error) $('modeInfo').textContent = 'ใช้ผลเดิม · '+item.error
  }
  document.body.classList.toggle('welcome', !item)
  $('editHint').hidden = ready
  if (reset || !ready) release()
  $('empty').hidden = !!item
  $('drop').classList.toggle('loaded',!!item)
  $('title').textContent = item?.file.name || 'พื้นที่ทำงาน'
  $('resolution').textContent = item?.width ? item.width+' × '+item.height+' px' : ''
  $('status').hidden = !item || ready
  $('status').textContent = item ? item.error || states[item.state] : ''
  controls(item?.settings || defaults(),ready && !busy)
  comparison(item,!!ready && !!foreground,reset)
  resize(item)
  if (ready) preview(item,token)
}
new ResizeObserver(() => resize(current)).observe($('drop'))

$('rerun').onclick = () => {
  if (busy || current?.state!=='completed') return
  if (full()) return notice('กรุณานำรูปบางส่วนออกก่อนประมวลผลใหม่')
  if (current.aiResult && !confirm('หากประมวลผลสำเร็จ การแก้ Mask ด้วยมือของรูปนี้จะถูกแทนที่ ต้องการทำต่อหรือไม่')) return
  current.nextQuality = $('qualityMode').value
  current.nextFlat = current.nextQuality==='high' && $('flat').checked
  current.error = ''
  current.state = 'pending'
  update(current)
  run(update)
}
$('maskOpen').onclick = async () => {
  const item = current
  if (busy || item?.state!=='completed') return
  const previous = item.result
  const valid = () => current===item && item.state==='completed' && item.result===previous && !busy
  try {
    await openMask(item, blob => {
      if (!valid()) throw Error('ภาพเปลี่ยนไป กรุณาเปิดใหม่')
      if (blob===previous) return
      const ai = item.aiResult || previous
      item.aiResult = blob===ai ? null : ai
      item.result = blob
      item.error = ''
      release()
      workspace()
      gallery()
    },valid)
  } catch {notice('เปิดเครื่องมือ Mask ไม่ได้ กรุณาตรวจหน่วยความจำ')}
}

function edit(patch) {
  if (!current || busy) return
  if ('mode' in patch) photoRequest++
  Object.assign(current.settings,patch)
  controls(current.settings,true)
  const s = current.settings
  if (foreground && (s.mode === 'photo' ? s.photo : false) === previewPhoto) paint()
  else preview(current,++revision)
}
bindEditor(edit)
$('restore').onclick = () => edit(defaults())
$('background').onchange = async event => {
  const token = ++photoRequest
  const item = current, file = event.target.files[0]
  event.target.value = ''
  if (!file) return
  try {
    const photos = new Set(items.filter(i=>i!==item).map(i=>i.settings.photo).filter(Boolean))
    if ([...photos].reduce((sum,f)=>sum+f.size,file.size)>limit) throw Error('ไฟล์พื้นหลังรวมเกิน 100 MiB')
    const check = await inspect(file)
    check.close()
    if (token === photoRequest && item === current && item.settings.mode === 'photo') {
      notice('')
      edit({photo:file})
    }
  } catch (err) { notice(err.message) }
}
$('apply').onclick = () => {
  for (const item of completed()) {
    if (item === current) continue
    const {format,quality} = item.settings
    item.settings = {...current.settings,quality,format:current.settings.mode==='transparent'?'PNG':format}
  }
  $('exportState').textContent = 'ใช้พื้นหลังกับ '+completed().length+' รูปแล้ว'
}

function select(item) {
  const changed = item !== current
  if (changed) photoRequest++
  current = item
  workspace(changed)
  gallery()
}
function button(label,onClick) {
  const b = document.createElement('button')
  b.textContent = label
  b.onclick = onClick
  return b
}
function gallery() {
  const done = completed().length
  const pending = items.filter(i=>i.state==='pending').length
  const active = items.find(i=>i.state==='processing')
  $('count').textContent = done+' / '+items.length+' รูปสำเร็จ'+(active?' · กำลังประมวลผล 1 รูป':'')
  $('progress').max = items.length || 1
  $('progress').value = items.length-pending-Number(!!active)
  $('pause').disabled = !pending && !active && !queue.paused
  $('pause').textContent = queue.paused ? 'ทำต่อ' : 'พักคิว'
  $('reset').disabled = !items.length || busy
  $('all').disabled = $('zip').disabled = !done || busy
  $('hint').hidden = !!items.length
  $('capacity').hidden = !pending || !full()
  $('gallery').replaceChildren(...items.map(item => {
    const card = document.createElement('article')
    card.classList.toggle('active',item===current)
    const open = button('',()=>{
      select(item)
      // Bring the preview back into view when selecting from a long gallery.
      if ($('drop').getBoundingClientRect().top < 48) window.scrollTo(0,0)
    })
    open.setAttribute('aria-pressed',String(item===current))
    if (item.thumb) {
      const img = document.createElement('img')
      img.src = item.thumb
      img.alt = ''
      open.append(img)
    }
    const text = document.createElement('span')
    for (const [tag,value] of [['strong',item.file.name],['small',
        (item.file.size/1048576).toFixed(2)+' MiB'+(item.width?' · '+item.width+' × '+item.height:'')],
        ['small',states[item.state]+(item.quality?' · '+(item.nextQuality || item.quality):'')+(item.aiResult?' · แก้แล้ว':'')]]) {
      const node = document.createElement(tag)
      node.textContent = value
      text.append(node)
    }
    open.append(text)
    const actions = document.createElement('div')
    if (item.state==='pending') actions.append(button('ยกเลิก',()=>{
      item.state=item.result ? 'completed' : 'cancelled'
      item.nextQuality=null
      item.nextFlat=false
      update(item)
    }))
    if (item.state==='failed' && item.url) actions.append(button('ลองใหม่',()=>{
      item.state='pending'
      item.error=''
      update(item)
      run(update)
    }))
    if (item!==active) actions.append(button('นำออก',()=>{
      dispose(item)
      select(item===current ? items[0] : current)
    }))
    card.append(open,actions)
    return card
  }))
}
function update(item) {
  gallery()
  if (item === current) workspace()
}
$('pause').onclick = () => {
  queue.paused = !queue.paused
  gallery()
  run(update)
}
$('reset').onclick = () => {
  generation++
  queue.paused = false
  for (const item of [...items]) if (item.state!=='processing') dispose(item)
  select(items[0])
  notice(items.length?'งานที่เริ่มแล้วจะทำต่อจนเสร็จ':'')
  $('exportState').textContent = ''
}

async function add(files,token,quality) {
  const errors = []
  for (const file of files) {
    if (token!==generation) return
    if (items.length>=20 || items.reduce((sum,i)=>sum+i.file.size,file.size)>limit) {
      errors.push('คิวรับได้ 20 รูป รวมไม่เกิน 100 MiB')
      break
    }
    if (items.some(i=>i.file.name===file.name && i.file.size===file.size && i.file.lastModified===file.lastModified)) {
      errors.push('ข้ามไฟล์ซ้ำ '+file.name)
      continue
    }
    let item
    try { item = await prepare(file); item.quality=quality }
    catch (error) {
      item = {file,state:'failed',error:error.message}
      errors.push(file.name+' · '+error.message)
    }
    if (token!==generation) {
      if (item.url) { URL.revokeObjectURL(item.url); URL.revokeObjectURL(item.thumb) }
      return
    }
    items.push(item)
    if (!current || (!current.url && item.url)) select(item)
    else gallery()
    run(update)
  }
  notice(errors.join(' · '))
}
function enqueue(list) {
  const token = generation, files = Array.from(list)
  const quality = $('defaultQuality').value
  ingestion = ingestion.then(()=>add(files,token,quality)).catch(err=>notice(err.message))
}
document.querySelectorAll('[data-upload]').forEach(b=>b.onclick=()=>$('files').click())
$('files').onchange = e => {enqueue(e.target.files); e.target.value=''}
document.ondragover = e => {e.preventDefault();document.body.classList.add('drag')}
document.ondragleave = e => {if (!e.relatedTarget) document.body.classList.remove('drag')}
document.ondrop = e => {
  e.preventDefault()
  document.body.classList.remove('drag')
  enqueue(e.dataTransfer.files)
}

async function output(list,zip=false) {
  if (busy || !list.length) return
  busy = true
  const snapshot = list.map(({file,width,height,result,settings})=>({file,width,height,result,settings:{...settings}}))
  const report = message => $('exportState').textContent = message
  gallery()
  $('editor').disabled = $('restore').disabled = true
  $('rerun').disabled = $('maskOpen').disabled = true
  notice('')
  try {
    await download(snapshot,zip,report)
    report('สร้างไฟล์แล้ว · '+snapshot.length+' รูป')
  } catch (error) {notice(error.message);report('')}
  finally {
    busy = false
    gallery()
    controls(current?.settings || defaults(),current?.state==='completed')
    $('rerun').disabled = $('maskOpen').disabled = current?.state!=='completed'
  }
}
$('download').onclick = ()=>output([current])
$('all').onclick = ()=>output(completed())
$('zip').onclick = ()=>output(completed(),true)
select(undefined)
