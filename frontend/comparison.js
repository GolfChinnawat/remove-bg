const stage = document.querySelector('#stage')
const slider = document.querySelector('#slider')
const split = document.querySelector('#split')
const before = document.querySelector('#before')
const compare = document.querySelector('#compare')

function move(value) {
  slider.value = value
  stage.style.setProperty('--pos', slider.value + '%')
}
slider.oninput = () => move(slider.value)
function pointer(event) {
  const rect = stage.getBoundingClientRect()
  move(100 * (event.clientX - rect.left) / rect.width)
}
slider.onpointerdown = event => {
  event.preventDefault()
  slider.focus({preventScroll:true})
  slider.setPointerCapture(event.pointerId)
  pointer(event)
}
slider.onpointermove = event => {
  if (slider.hasPointerCapture(event.pointerId)) pointer(event)
}
function toggle() {
  split.hidden = compare.disabled || !compare.checked
  before.hidden = !compare.disabled && !compare.checked
  before.style.clipPath = split.hidden ? 'none' : ''
  document.querySelector('#after').style.clipPath = split.hidden ? 'none' : 'inset(0 0 0 var(--pos))'
}
compare.onchange = toggle

export function comparison(item, ready, reset) {
  stage.hidden = !item?.url
  if (item?.url) {
    if (before.src !== item.url) before.src = item.url
    if (reset) move(50)
  } else before.removeAttribute('src')
  compare.disabled = !ready
  toggle()
}

export function resize(item) {
  if (!item?.width) return
  const box = stage.parentElement
  const scale = Math.min(box.clientWidth / item.width, box.clientHeight / item.height)
  stage.style.width = item.width * scale + 'px'
  stage.style.height = item.height * scale + 'px'
}
