export const defaults = () => ({
  mode:'transparent', color:'#ffffff', kind:'linear', from:'#275be8', to:'#ebb5ff',
  angle:135, fit:'cover', x:50, y:50, photo:null, format:'PNG', quality:92
})

export function compose(canvas, foreground, background, settings) {
  const ctx = canvas.getContext('2d')
  const {width:w,height:h} = canvas
  const s = settings
  ctx.clearRect(0,0,w,h)
  if (s.mode === 'gradient') {
    const a = s.angle * Math.PI / 180
    const dx = Math.sin(a), dy = -Math.cos(a)
    const r = (w * Math.abs(dx) + h * Math.abs(dy)) / 2
    const g = s.kind === 'linear'
      ? ctx.createLinearGradient(w/2-dx*r,h/2-dy*r,w/2+dx*r,h/2+dy*r)
      : ctx.createRadialGradient(w/2,h/2,0,w/2,h/2,Math.hypot(w,h)/2)
    g.addColorStop(0,s.from)
    g.addColorStop(1,s.to)
    ctx.fillStyle = g
    ctx.fillRect(0,0,w,h)
  } else if (s.mode === 'solid') {
    ctx.fillStyle = s.color
    ctx.fillRect(0,0,w,h)
  } else if (s.mode === 'photo' && background) {
    ctx.fillStyle = 'white'
    ctx.fillRect(0,0,w,h)
    const scale = Math[s.fit === 'cover' ? 'max' : 'min'](w/background.width,h/background.height)
    const bw = background.width*scale, bh = background.height*scale
    ctx.drawImage(background,(w-bw)*s.x/100,(h-bh)*s.y/100,bw,bh)
  }
  ctx.drawImage(foreground,0,0,w,h)
}

const el = id => document.getElementById(id)
const fields = ['color','kind','from','to','angle','fit','x','y','format','quality']
export function controls(s, enabled) {
  el('editor').disabled = el('restore').disabled = !enabled
  document.querySelectorAll('[data-mode]').forEach(button =>
    button.setAttribute('aria-pressed', button.dataset.mode === s.mode))
  for (const id of ['solid','gradient','photo']) el(id).hidden = s.mode !== id
  const opaque = s.mode !== 'transparent' && (s.mode !== 'photo' || s.photo)
  el('format').options[1].disabled = !opaque
  if (!opaque) s.format = 'PNG'
  for (const id of fields) el(id).value = s[id]
  el('hex').value = s.color
  el('hex').removeAttribute('aria-invalid')
  el('angleRow').hidden = s.kind !== 'linear'
  el('degrees').value = s.angle + '°'
  el('qualityRow').hidden = s.format === 'PNG'
  el('percent').value = s.quality + '%'
  el('download').disabled = el('apply').disabled = s.mode === 'photo' && !s.photo
}

export function bindEditor(change) {
  document.querySelectorAll('[data-mode]').forEach(button =>
    button.onclick = () => change({mode:button.dataset.mode}))
  for (const id of fields) el(id).oninput = e => change({[id]:e.target.value})
  el('hex').oninput = e => {
    const value = e.target.value.trim()
    if (/^#?[0-9a-f]{6}$/i.test(value)) change({color:'#'+value.replace('#','')})
    else e.target.setAttribute('aria-invalid','true')
  }
  el('hex').onchange = () => change({})
  function swatch(parent, label, css, values) {
    const button = document.createElement('button')
    button.style.background = css
    button.setAttribute('aria-label',label)
    button.onclick = () => change(values)
    el(parent).append(button)
  }
  for (const color of ['#ffffff','#000000','#808080','#2563eb','#16a34a'])
    swatch('colors',color,color,{color})
  for (const [from,to] of [['#275be8','#ebb5ff'],['#fb7185','#fede87'],['#006c68','#97f6d8'],['#151d38','#709cfc']])
    swatch('presets',from+' '+to,'linear-gradient(135deg,'+from+','+to+')',{from,to})
}
