import argparse
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

parser = argparse.ArgumentParser()
parser.add_argument('--engine', choices=['chromium', 'webkit'], required=True)
parser.add_argument('--executable')
args = parser.parse_args()
with sync_playwright() as p:
    options = {'executable_path': args.executable} if args.executable else {}
    browser = getattr(p, args.engine).launch(**options)
    for width, height in [(393, 852), (852, 393)]:
        page = browser.new_page(viewport={'width': width, 'height': height}, has_touch=True)
        errors, external = [], []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('request', lambda r: external.append(r.url) if r.url.startswith(('http:', 'https:')) else None)
        page.set_content(Path(__file__).with_name('index.html').read_text(encoding='utf-8'))
        instruction, distance, route = (page.locator('#' + x) for x in ['instruction', 'distance', 'route'])
        for i, (label, metres) in enumerate([('Turn left in 100 m', 320), ('Turn right in 100 m', 220), ('Continue for 120 m', 120), ('Arrived (simulation)', 0)]):
            if i:
                page.locator('#next').tap()
            expect(instruction).to_have_text(label)
            expect(distance).to_have_text(f'{metres} m remaining')
            expect(route).to_be_visible()
        expect(page.locator('#next')).to_be_disabled()
        page.locator('#unavailable').tap()
        expect(instruction).to_have_text('Walking route unavailable')
        expect(distance).to_have_text('')
        expect(route).to_be_hidden()
        expect(page.locator('#next')).to_be_disabled()
        page.locator('#reset').tap()
        expect(route).to_be_visible()
        expect(distance).to_have_text('320 m remaining')
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert not errors, errors
        assert not external, external
        page.close()
        print(f'PASS {args.engine} {width}x{height}: presentation fixture, unavailable, reset, no network/pageerrors')
    browser.close()
