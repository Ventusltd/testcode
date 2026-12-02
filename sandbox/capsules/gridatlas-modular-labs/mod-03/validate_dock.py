"""MOD-03: isolated dock regression and negative controls; no publication."""
import argparse
import hashlib
import json
import subprocess
import time
from pathlib import Path
from playwright.sync_api import sync_playwright

COMMIT = '1059f8ca9ecc36242c2f55e29cc3a3cca754d004'
PATH = 'atlas/modules/g203-compact-dock.js'
SHA256 = 'b465c5252428102ec701c9d12f96cdb4cf7f4d2ff7e6c16081dc70aaf892a833'
BLOB = '1670e7ea0f8aaff8d59d36067ccf537525ecd1ad'
VIEWS = [(320,568),(393,852),(852,393),(1440,900),(2560,1440)]
SELECTORS = ['#satnav-toggle','#gridatlas-mobile-tray>button:nth-child(2)',
             '#gridatlas-mobile-tray>button:nth-child(3)','#gridatlas-dash-toggle']
FIXTURE = '''<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
<button id="satnav-toggle" aria-expanded="false">SatNav</button>
<div id="gridatlas-mobile-tray"><button>Home</button><button aria-pressed="false">Grid</button>
<button aria-pressed="false">Subs</button><button>Scope</button><button>Clear</button></div>
<button id="gridatlas-dash-toggle" aria-pressed="false">Layers</button>'''
SETUP = '''ss=>{window.originals=ss.map(s=>document.querySelector(s));window.clicks=[0,0,0,0];
 originals.forEach((b,i)=>b.addEventListener('click',()=>{clicks[i]++;const a=i===0?'aria-expanded':'aria-pressed';b.setAttribute(a,String(b.getAttribute(a)!=='true'));}));}'''
GEOMETRY = '''ss=>ss.map(s=>{const b=document.querySelector(s);if(!b)return null;const r=b.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,hit:b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))};})'''

class Detected(Exception):
    pass

def require(ok, reason):
    if not ok:
        raise Detected(reason)

def verify(data):
    require(len(data)==4059 and hashlib.sha256(data).hexdigest()==SHA256,'source integrity')
    require(hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==BLOB,'Git blob identity')
    return data.decode('utf-8')

def check(page, width, height):
    require(page.locator('#g203-native-dock').count()==1,'dock count')
    rects=page.evaluate(GEOMETRY,SELECTORS)
    require(all(r is not None for r in rects),'missing control')
    require(page.evaluate('ss=>ss.every((s,i)=>document.querySelector(s)===originals[i])',SELECTORS),'node identity')
    require(all(r['w']>=44 and r['h']>=44 for r in rects),'touch size')
    require(all(r['hit'] for r in rects),'hit target')
    require(all(r['x']>=0 and r['y']>=0 and r['x']+r['w']<=width+1 and r['y']+r['h']<=height+1 for r in rects),'viewport bounds')
    require(max(r['y'] for r in rects)-min(r['y'] for r in rects)<=1,'row alignment')
    require(all(a['x']+a['w']<=b['x']+1 for a,b in zip(rects,rects[1:])),'overlap')
    return rects

def interactions(page):
    for i,s in enumerate(SELECTORS):
        b=page.locator(s); a='aria-expanded' if i==0 else 'aria-pressed'
        for expected in ('true','false'):
            b.click(timeout=2000)
            require(b.get_attribute(a)==expected,'interaction state')
    require(page.evaluate('clicks')==[2,2,2,2],'listener counts')

def scenario(browser, source, view, mutation=None):
    start=time.monotonic(); w,h=view
    with browser.new_context(viewport={'width':w,'height':h},has_touch=w<900,service_workers='block') as ctx:
        ctx.route('**/*',lambda route:route.abort())
        page=ctx.new_page(); errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.set_content(FIXTURE);page.evaluate(SETUP,SELECTORS);page.add_script_tag(content=source)
        page.wait_for_selector('#g203-native-dock',timeout=2000)
        if mutation:
            page.evaluate(mutation)
        rects=check(page,w,h);interactions(page)
        page.evaluate("()=>{for(let i=0;i<3;i++)window.dispatchEvent(new Event('pageshow'));}")
        check(page,w,h)
        require(page.evaluate('clicks')==[2,2,2,2],'remount listener counts')
        if w==393:
            page.set_viewport_size({'width':852,'height':393});check(page,852,393)
            page.set_viewport_size({'width':w,'height':h});check(page,w,h)
        require(not errors,'browser page errors')
        return {'seconds':round(time.monotonic()-start,3),'geometry':rects}

NEGATIVE = {
 'undersized':("()=>{const b=document.querySelector('#satnav-toggle');b.style.setProperty('min-height','20px','important');b.style.setProperty('height','20px','important')}",'touch size'),
 'missing':("()=>document.querySelector('#satnav-toggle').remove()",'missing control'),
 'broken_interaction':("()=>document.querySelector('#satnav-toggle').addEventListener('click',e=>e.stopImmediatePropagation(),true)",'interaction state'),
 'replaced_node':("()=>{const b=document.querySelector('#satnav-toggle');b.replaceWith(b.cloneNode(true))}",'node identity'),
 'occluded':("()=>{const b=document.querySelector('#satnav-toggle'),r=b.getBoundingClientRect(),o=document.createElement('div');Object.assign(o.style,{position:'fixed',left:r.x+'px',top:r.y+'px',width:r.width+'px',height:r.height+'px',zIndex:'2147483647'});document.body.append(o)}",'hit target')
}

def main():
    p=argparse.ArgumentParser();g=p.add_mutually_exclusive_group(required=True)
    g.add_argument('--gridatlas',type=Path);g.add_argument('--blob',type=Path,help='Exact independently verified blob; not a checkout/manifest proof')
    p.add_argument('--chromium-path');p.add_argument('--engine',choices=['chromium','webkit','both'],default='both');a=p.parse_args()
    raw=subprocess.check_output(['git','-C',str(a.gridatlas),'show',COMMIT+':'+PATH]) if a.gridatlas else a.blob.read_bytes()
    source=verify(raw)
    try: verify(bytes([raw[0]^1])+raw[1:])
    except Detected as e: print(json.dumps({'negative':'corrupt_bytes','result':'PASS','detected':str(e)}))
    else: raise RuntimeError('Corrupt source accepted')
    print(json.dumps({'commit':COMMIT,'path':PATH,'source_sha256':SHA256,'blob':BLOB,'bytes':len(raw),'input':'git-show' if a.gridatlas else 'verified-blob','fixture':'synthetic DOM; production cartridge only'}))
    failed=0; healthy=0; negatives=0; unavailable=0
    with sync_playwright() as pw:
        for engine in ('chromium','webkit') if a.engine=='both' else (a.engine,):
            kw={'executable_path':a.chromium_path} if engine=='chromium' and a.chromium_path else {}
            try: browser=getattr(pw,engine).launch(**kw)
            except Exception as e:
                unavailable+=1; print(json.dumps({'engine':engine,'result':'UNAVAILABLE','error':str(e).splitlines()[0]}));continue
            with browser:
                print(json.dumps({'engine':engine,'version':browser.version}))
                for view in VIEWS:
                    try:
                        result=scenario(browser,source,view);healthy+=1;print(json.dumps({'engine':engine,'view':view,'result':'PASS',**result}))
                    except Exception as e:
                        failed+=1;print(json.dumps({'engine':engine,'view':view,'result':'FAIL','error':str(e)}))
                for name,(mutation,reason) in NEGATIVE.items():
                    try: scenario(browser,source,(393,852),mutation)
                    except Detected as e:
                        if str(e)==reason:
                            negatives+=1;print(json.dumps({'engine':engine,'negative':name,'result':'PASS','detected':str(e)}));continue
                        failed+=1;print(json.dumps({'engine':engine,'negative':name,'result':'FAIL','error':str(e)}))
                    except Exception as e:
                        failed+=1;print(json.dumps({'engine':engine,'negative':name,'result':'FAIL','error':str(e)}))
                    else:
                        failed+=1;print(json.dumps({'engine':engine,'negative':name,'result':'FAIL','error':'mutation escaped detection'}))
    print(json.dumps({'healthy_pass':healthy,'negative_browser_pass':negatives,'failed':failed,'unavailable_engines':unavailable,'requested_engine':a.engine}))
    return 1 if failed or unavailable else 0

if __name__=='__main__':
    raise SystemExit(main())
