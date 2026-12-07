import functools
import os
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
root=Path(__file__).resolve().parent
server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(SimpleHTTPRequestHandler,directory=str(root)))
threading.Thread(target=server.serve_forever,daemon=True).start()
try:
    with sync_playwright() as p:
        engine=os.environ['BROWSER']
        browser=getattr(p,engine).launch(headless=True)
        for w,h in [(390,844),(844,390)]:
            page=browser.new_page(viewport={'width':w,'height':h},is_mobile=True,has_touch=True)
            errors=[]
            page.on('pageerror',lambda e: errors.append(str(e)))
            page.goto(f'http://127.0.0.1:{server.server_port}/composition.html')
            expect(page.get_by_role('status')).to_have_text('Turn right · 300 m remaining')
            route=page.locator('#route')
            points=route.get_attribute('points')
            assert points
            page.locator('#style').tap()
            assert route.get_attribute('points')==points
            page.locator('#next').tap()
            expect(page.get_by_role('status')).to_have_text('Turn left · 150 m remaining')
            page.locator('#next').tap()
            expect(page.get_by_role('status')).to_have_text('Continue straight · 50 m remaining')
            page.locator('#fail').tap()
            expect(page.get_by_role('status')).to_have_text('Route unavailable')
            expect(route).to_have_attribute('points','')
            assert not errors,errors
            page.close()
            print(f'PASS {engine} {w}x{h} synthetic composition')
        browser.close()
finally:
    server.shutdown()
    server.server_close()
