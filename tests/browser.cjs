const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const root = 'http://127.0.0.1:'+process.argv[2]
const real = process.argv.includes('--real')
async function checkPreview(page, photo) {
  const measure = () => page.evaluate(async () => {
    // Allow the ResizeObserver callback and the following layout to finish.
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const box = id => {
      const {x,y,width,height} = document.getElementById(id).getBoundingClientRect()
      return [x + scrollX, y + scrollY, width, height]
    }
    const canvas = document.getElementById('after')
    return {
      drop:box('drop'), stage:box('stage'), after:box('after'),
      before:document.getElementById('before').hidden ? null : box('before'),
      slider:document.getElementById('slider').value, pixels:[canvas.width,canvas.height]
    }
  })
  const widths = new Set()
  for (const [width,height] of [[1320,860],[768,1024],[390,844],[844,390]]) {
    await page.setViewportSize({width,height})
    const base = await measure()
    const [x,y,w,h] = base.stage
    widths.add(w)
    assert(Math.abs(w-h*4/3)<=1)
    assert(Math.abs(x+w/2-base.drop[0]-base.drop[2]/2)<=1)
    assert(Math.abs(y+h/2-base.drop[1]-base.drop[3]/2)<=1)
    async function stable(label) {
      const now = await measure()
      for (const key of ['drop','stage','before','after']) {
        if (key==='before' && !now.before) continue
        const expected = key==='drop' ? base.drop : base.stage
        assert(now[key].every((v,i)=>Math.abs(v-expected[i])<=1),
          width+' '+label+' '+key+' '+now[key]+' expected '+expected)
      }
      assert.equal(now.slider,base.slider)
      assert.deepEqual(now.pixels,base.pixels)
    }
    for (const mode of ['solid','gradient','photo','transparent']) {
      await page.click('[data-mode='+mode+']')
      await stable(mode)
      if (mode==='solid') {
        for (const color of ['#010203','#eeffaa','#224466']) {
          await page.fill('#hex',color)
          await stable(color)
        }
      } else if (mode==='gradient') {
        await page.press('#angle','End')
        await stable('angle')
      } else if (mode==='photo') {
        await page.setInputFiles('#background',photo)
        await page.waitForSelector('#download:enabled')
        await stable('cover')
        await page.selectOption('#fit','contain')
        await page.press('#x','Home')
        await page.press('#y','End')
        await stable('contain and position')
      }
    }
    await page.click('[data-mode=gradient]')
    await page.click('#restore')
    await stable('restore')
    await page.uncheck('#compare')
    await stable('comparison off')
    await page.check('#compare')
    await stable('comparison on')
    console.log('stable preview',width,height,base.drop,base.stage)
  }
  assert(widths.size>=3,'stage must resize with the viewport')
  await page.setViewportSize({width:1320,height:860})
}

async function checkMask(page,save) {
  const open=async()=>{
    await page.click('#maskOpen')
    await page.waitForSelector('#maskCanvas')
  }
  const pixel=(x,y)=>page.locator('#maskCanvas').evaluate((c,[x,y])=>
      [...c.getContext('2d').getImageData(x,y,1,1).data],[x,y])
  const paint=async(x,y)=>{
    const box=await page.locator('#maskCanvas').boundingBox()
    await page.mouse.click(box.x+box.width*x/320, box.y+box.height*y/240)
  }
  await open()
  await page.press('#hardness','End')
  await page.press('#brushSize','ArrowRight')
  await paint(160,120)
  assert.equal((await pixel(160,120))[3],0)
  await page.click('#undo')
  assert.equal((await pixel(160,120))[3],255)
  await page.click('#redo')
  assert.equal((await pixel(160,120))[3],0)
  await page.click('[data-brush=restore]')
  await paint(23,24)
  assert.deepEqual(await pixel(23,24),[255,255,255,255])
  await page.click('#zoomIn')
  await page.click('#zoomIn')
  await page.click('[data-brush=pan]')
  const view=page.locator('#maskViewport')
  const pos=await view.boundingBox()
  const before=await view.evaluate(v=>v.scrollTop)
  await page.mouse.move(pos.x+pos.width/2,pos.y+pos.height/2)
  await page.mouse.down()
  await page.mouse.move(pos.x+pos.width/2,pos.y+pos.height/2-52)
  await page.mouse.up()
  assert((await view.evaluate(v=>v.scrollTop))>before)
  await page.click('#zoomOut')
  await page.click('#fitMask')
  await page.click('#maskApply')
  await page.waitForSelector('#split')
  await save('#download','manual.png')
  await open()
  await page.click('#maskReset')
  assert.equal((await pixel(23,24))[3],0)
  await page.click('#maskClose')
  await open()
  assert.equal((await pixel(23,24))[3],255)
  await page.click('#maskReset')
  await page.click('#maskApply')
  await page.waitForSelector('#split')
  console.log('mask, undo/redo, restore, zoom, pan, reset and cancel PASS')
}

async function main() {
  fs.mkdirSync('tests/output',{recursive:true})
  fs.mkdirSync('docs/screenshots',{recursive:true})
  const browser = await chromium.launch({args:['--disable-background-networking']})
  try {
    const page = await browser.newPage({hasTouch:true,viewport:{width:1320,height:860}})
    const errors = []
    page.on('pageerror', e=>{errors.push(e);console.error(e)})
    page.on('console', msg=>{
      // The retry test deliberately returns an HTTP 500.
      if (msg.type()==='error' && !msg.text().startsWith('Failed to load resource: the server responded with a status of 500'))
        errors.push(msg.text())
    })
    page.setDefaultTimeout(real ? 600000 : 8000)
    let requests=0, active=0, maxActive=0, fail=false, delay=10, png
    await page.route('**/*',async route=>{
      const url = route.request().url()
      if (!url.startsWith(root+'/')) { errors.push(url);return route.abort() }
      if (url!==root+'/remove-bg') return route.continue()
      requests++
      if (real) return route.continue()
      active++
      maxActive=Math.max(active,maxActive)
      await new Promise(r=>setTimeout(r,delay))
      active--
      if (fail) {
        fail=false
        return route.fulfill({status:500,json:{detail:'test failure'}})
      }
      return route.fulfill({contentType:'image/png',body:png})
    })
    await page.goto(root)
    assert.equal(await page.locator('h1 svg').evaluate(el=>el.getBoundingClientRect().width),36)
    assert.equal(await page.locator('aside').isVisible(),false)
    assert(await page.locator('#empty button').isVisible())
    assert.equal(await page.locator('#files').getAttribute('multiple'),'')
    if (!real) await page.screenshot({path:'docs/screenshots/workspace.png',fullPage:true})
    const data = await page.evaluate(()=>{
      const c=document.createElement('canvas')
      c.width=320;c.height=240
      const ctx=c.getContext('2d')
      ctx.fillStyle='navy';ctx.beginPath();ctx.arc(160,120,85,0,Math.PI*2);ctx.fill()
      const mask=c.toDataURL()
      ctx.globalCompositeOperation='destination-over'
      ctx.fillStyle='white';ctx.fillRect(0,0,320,240)
      return [mask,c.toDataURL()]
    })
    png = Buffer.from(data[0].split(',')[1],'base64')
    const file=(name='test.png',buffer=Buffer.from(data[1].split(',')[1],'base64'))=>({name,mimeType:'image/png',buffer})
    const upload=files=>page.setInputFiles('#files',files)
    const wait=n=>page.waitForFunction(n=>document.querySelector('#count').textContent.startsWith(n+' / '+n+' '),n)
    const save=async (selector,path)=>{
      const [d]=await Promise.all([page.waitForEvent('download'),page.click(selector)])
      await d.saveAs('tests/output/'+path)
      return d.suggestedFilename()
    }
    await upload(real && process.env.LOCAL_SAMPLE ? file('test.png',fs.readFileSync(process.env.LOCAL_SAMPLE)) : file())
    await wait(1)
    assert(await page.locator('aside').isVisible())
    await page.waitForSelector('#split')
    assert.equal(await save('#download',real?'real.png':'transparent.png'),'test-no-bg.png')
    console.log('single download PASS, real model:',real)
    if (real) {
      await page.screenshot({path:'docs/screenshots/real-result.png',fullPage:true})
      for (const mode of ['high','fast']) {
        await page.selectOption('#qualityMode',mode)
        const [response] = await Promise.all([
          page.waitForResponse(r=>r.url()===root+'/remove-bg'),page.click('#rerun')
        ])
        assert.equal(response.status(),200)
        await page.waitForSelector('#split')
        await save('#download','real-'+mode+'.png')
      }
      await page.click('#maskOpen')
      await page.waitForSelector('#maskDialog')
      await page.screenshot({path:'docs/screenshots/mask.png'})
      await page.click('#maskClose')
      assert.deepEqual(errors,[])
      return
    }
    const range=page.locator('#slider')
    assert.equal(await range.inputValue(),'50')
    await range.press('ArrowRight')
    assert.equal(await range.inputValue(),'51')
    const rect=await range.boundingBox()
    await page.mouse.move(rect.x+10,rect.y+20)
    await page.mouse.down()
    await page.mouse.move(rect.x+rect.width*.75,rect.y+25)
    await page.mouse.up()
    assert(Math.abs(Number(await range.inputValue())-75)<2)
    await page.touchscreen.tap(rect.x+rect.width*.2,rect.y+40)
    assert(Math.abs(Number(await range.inputValue())-20)<2)
    await checkPreview(page,file())
    await page.click('[data-mode=solid]')
    await page.fill('#hex','#ffcc00')
    await page.selectOption('#format','JPEG')
    await save('#download','solid.jpg')
    await page.click('[data-mode=gradient]')
    await page.locator('#angle').press('Home')
    assert.equal(await page.locator('#degrees').textContent(),'0°')
    await save('#download','linear.png')
    await page.selectOption('#kind','radial')
    await page.selectOption('#format','PNG')
    await save('#download','gradient.png')
    await page.click('[data-mode=photo]')
    await page.setInputFiles('#background',file('bad.png',Buffer.from('bad')))
    await page.waitForSelector('#notice')
    await page.setInputFiles('#background',file())
    await page.waitForSelector('#download:enabled')
    await save('#download','cover.png')
    await page.selectOption('#fit','contain')
    await save('#download','photo.png')
    await page.click('#restore')
    assert.equal(await page.locator('[data-mode=transparent]').getAttribute('aria-pressed'),'true')
    assert.equal(requests,1)
    await checkMask(page,save)
    assert.equal(requests,1)
    fail=true
    await page.selectOption('#qualityMode','high')
    await page.check('#flat')
    const highRequest=page.waitForRequest(r=>r.url()===root+'/remove-bg')
    await page.click('#rerun')
    assert((await highRequest).postDataBuffer().includes('name="flat"'))
    await page.waitForFunction(()=>document.querySelector('#modeInfo').textContent.includes('test failure'))
    assert.equal(await page.inputValue('#qualityMode'),'balanced')
    await page.selectOption('#qualityMode','fast')
    assert(await page.locator('#flatOption').isHidden())
    await page.click('#rerun')
    await page.waitForFunction(()=>document.querySelector('#modeInfo').textContent.startsWith('Fast'))
    await page.waitForSelector('#split')
    assert.equal(requests,3)
    await upload(file('test.png',png))
    await wait(2)
    await page.click('#maskOpen')
    await page.waitForSelector('#maskCanvas')
    await page.click('#maskCanvas')
    await page.click('#maskApply')
    await page.waitForSelector('#split')
    await page.click('[data-mode=solid]')
    await page.click('#apply')
    await page.locator('article').nth(1).locator('button').first().click()
    assert.equal(await page.locator('[data-mode=solid]').getAttribute('aria-pressed'),'true')
    await save('#zip','batch.zip')
    const downloads = []
    page.on('download',d=>downloads.push(d.suggestedFilename()))
    await page.click('#all')
    await page.waitForFunction(()=>!document.getElementById('all').disabled)
    await page.waitForTimeout(250)
    assert.deepEqual(downloads,['test-edited.png','test-edited-2.png'])
    console.log('slider, editor, apply, ZIP PASS')
    for (const width of [320,360,768,1366]) {
      await page.setViewportSize({width,height:820})
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),String(width))
    }
    await page.click('#reset')
    await page.evaluate(async b64=>{
      const dt=new DataTransfer()
      for (const name of ['drop1.png','drop2.png']) dt.items.add(new File([Uint8Array.from(atob(b64),c=>c.charCodeAt(0))],name,{type:'image/png'}))
      document.dispatchEvent(new DragEvent('drop',{dataTransfer:dt}))
    },data[1].split(',')[1])
    await wait(2)
    await page.click('#reset')
    const countBefore = requests
    await upload([file('<svg onload=alert(1)>.png',Buffer.from('invalid'))])
    await page.waitForSelector('#notice')
    assert.equal(await page.locator('#gallery svg').count(),0)
    assert.equal(requests,countBefore)
    await page.click('#reset')
    await page.evaluate(b64=>{
      const dt=new DataTransfer()
      const f = new File([Uint8Array.from(atob(b64),c=>c.charCodeAt(0))],'same.png',{type:'image/png'})
      dt.items.add(f)
      dt.items.add(f)
      document.dispatchEvent(new DragEvent('drop',{dataTransfer:dt}))
    },data[1].split(',')[1])
    await wait(1)
    await page.waitForSelector('#notice')
    assert.equal(requests,countBefore+1)
    await page.click('#reset')
    const original = png
    for (const [width,height] of [[160,320],[320,320]]) {
      const resized = await page.evaluate(([w,h])=>{
        const c = document.createElement('canvas')
        c.width=w; c.height=h
        return c.toDataURL().split(',')[1]
      },[width,height])
      png=Buffer.from(resized,'base64')
      await upload(file('ratio.png',png))
      await wait(1)
      await page.waitForSelector('#split')
      const bg=await page.locator('#before').boundingBox()
      assert.deepEqual(bg,await page.locator('#after').boundingBox())
      assert(Math.abs(bg.width/bg.height-width/height)<.01)
      png=original
      await upload(file('landscape.png'))
      await wait(2)
      await page.locator('article').nth(1).locator('button').first().click()
      await page.waitForSelector('#split')
      const landscape=await page.locator('#stage').boundingBox()
      assert(Math.abs(landscape.width/landscape.height-4/3)<.01)
      await page.locator('article').first().locator('button').first().click()
      await page.waitForSelector('#split')
      assert.deepEqual(await page.locator('#stage').boundingBox(),bg)
      await page.click('#reset')
    }
    png=original
    fail=true;delay=700
    await upload([file('a.png'),file('b.png'),file('c.png')])
    await page.waitForSelector('article:nth-child(3)')
    await page.click('#pause')
    await page.locator('article').nth(2).locator('div button').first().click()
    await page.waitForSelector('article:first-child div button')
    await page.locator('article').first().locator('div button').first().click()
    delay=10
    await page.click('#pause')
    await page.waitForFunction(()=>document.querySelector('#count').textContent.startsWith('2 / 3'))
    assert.equal(await page.locator('#progress').evaluate(p=>p.value),3)
    console.log('responsive, drag/drop, pause, retry, cancel PASS')
    for (const n of [1,5,10,20]) {
      await page.click('#reset')
      const start=Date.now()
      await upload(Array.from({length:n},(_,i)=>file(i+'.png')))
      await wait(n)
      console.log('mock batch',n,'PASS',Date.now()-start,'ms')
    }
    assert.equal(maxActive,1)
    assert.deepEqual(errors,[])
  } finally {await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
