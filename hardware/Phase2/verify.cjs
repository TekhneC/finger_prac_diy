const {chromium}=require('playwright-core'),assert=require('node:assert/strict')
;(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--enable-unsafe-swiftshader']})
try{
const p=await browser.newPage({viewport:{width:1440,height:900}}),errors=[]
p.on('pageerror',e=>errors.push(e.message))
await p.goto(require('url').pathToFileURL(require('path').resolve('index.html')).href)
await p.waitForSelector('.label')
await p.waitForTimeout(400)
await p.screenshot({path:'preview.png'})
const click=s=>p.locator(s).first().click({timeout:4500})
for(let i=1;i<=9;i++){await click('[data-i="'+i+'"]');console.log(i,await p.locator('h2').textContent());assert(await p.locator('.val').count()>4)}
await click('#solo');await click('#plan');await click('#front');await click('#solo');await click('#reset');await click('.ref');await p.waitForSelector('.flash');await click('#return')
for(let i=0;i<4;i++){await p.locator('nav button').nth(i).click();console.log(await p.locator('h2').textContent())}
await click('#close');await p.waitForTimeout(1800);assert.equal(await p.locator('.label:visible').count(),4)
await click('#open');await p.waitForTimeout(1700);assert.equal(await p.locator('.label:visible').count(),9)
await click('#play');await p.waitForTimeout(500);await click('#play');await click('#tags');await click('#reset')
await p.setViewportSize({width:390,height:844});await p.waitForTimeout(1300)
await click('.label');assert.equal(await p.locator('h2').textContent(),'上盖')
for(let i=0;i<4;i++){await p.locator('nav button').nth(i).click();assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))}
assert.deepEqual(errors,[]);console.log('PASS')
}finally{await browser.close()}})()
