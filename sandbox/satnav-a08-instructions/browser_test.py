import functools
import os
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parent
server = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(SimpleHTTPRequestHandler, directory=str(root)))
threading.Thread(target=server.serve_forever, daemon=True).start()
try:
    with sync_playwright() as p:
        engine = os.environ.get('BROWSER', 'chromium')
        options = {'headless': True}
        if os.environ.get('BROWSER_EXECUTABLE'):
            options['executable_path'] = os.environ['BROWSER_EXECUTABLE']
        browser = getattr(p, engine).launch(**options)
        for width, height in [(390, 844), (844, 390)]:
            page = browser.new_page(viewport={'width': width, 'height': height}, is_mobile=True, has_touch=True)
            errors = []
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.goto(f'http://127.0.0.1:{server.server_port}/index.html')
            expect(page.get_by_role('status')).to_have_text('Turn left · 333 m remaining')
            page.get_by_role('button', name='Right fixture').click()
            expect(page.get_by_role('status')).to_have_text('Turn right · 121 m remaining')
            page.get_by_role('button', name='Unavailable fixture').click()
            expect(page.get_by_role('status')).to_have_text('Route unavailable')
            expect(page.locator('#caution')).to_contain_text('Check local conditions')
            assert not errors, errors
            page.close()
            print(f'PASS {engine} {width}x{height}')
        browser.close()
finally:
    server.shutdown()
    server.server_close()
