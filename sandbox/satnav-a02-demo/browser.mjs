import { chromium, webkit } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const files=new Map([['/','index.html'],['/demo.mjs','demo.mjs'],['/instructions.mjs','instructions.mjs']]);
const server=createServer(async(req,res)=>{
 const name=files.get(req.url);
 if(!name){res.writeHead(404).end();return;}
 try{res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html; charset=utf-8':'text/javascript'});res.end(await readFile(new URL(name,import.meta.url)));}
 catch{res.writeHead(500).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let engine=process.env.BROWSER_ENGINE;
try{
 assert.ok(['chromium','webkit'].includes(engine));
 const browser=await ({chromium,webkit})[engine].launch();
 try{
  for(const viewport of [{width:390,height:844},{width:844,height:390}]){
   const page=await browser.newPage({viewport,isMobile:true,hasTouch:true});
   const errors=[];page.on('pageerror',e=>errors.push(String(e)));
   await page.goto('http://127.0.0.1:'+server.address().port+'/');
   await page.waitForFunction(()=>document.querySelector('#remaining').textContent==='290 m remaining');
   assert.equal(await page.locator('#route').getAttribute('points'),'20,140 120,140 120,60 230,60');
   await page.locator('#advance').click();
   assert.equal(await page.locator('#instruction').textContent(),'Turn left');
   assert.equal(await page.locator('#remaining').textContent(),'190 m remaining');
   await page.locator('#advance').click();
   assert.equal(await page.locator('#instruction').textContent(),'Turn right');
   assert.equal(await page.locator('#remaining').textContent(),'110 m remaining');
   await page.locator('#advance').click();
   assert.equal(await page.locator('#remaining').textContent(),'0 m remaining');
   assert.ok(await page.locator('#advance').isDisabled());
   await page.locator('#disconnect').click();
   assert.equal(await page.locator('#route').getAttribute('points'),'');
   assert.equal(await page.locator('#instruction').textContent(),'Mapped route unavailable');
   assert.equal(await page.locator('#remaining').textContent(),'No route distance');
   assert.ok(await page.locator('#advance').isDisabled());
   await page.locator('#reset').click();
   assert.equal(await page.locator('#remaining').textContent(),'290 m remaining');
   assert.deepEqual(errors,[]);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.close();console.log(engine,viewport,'PASS fictional presentation');
  }
 }finally{await browser.close();}
}finally{await new Promise(resolve=>server.close(resolve));}
