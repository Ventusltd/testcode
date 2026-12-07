import sys
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    browser=getattr(p,sys.argv[1]).launch()
    for width,height in [(390,844),(844,390)]:
        page=browser.new_page(viewport={"width":width,"height":height},has_touch=True)
        errors=[]
        page.on("pageerror",lambda error: errors.append(str(error)))
        page.goto("http://127.0.0.1:8765/labs/satnav-p1-a07/")
        page.locator("#direction").wait_for()
        assert page.locator("#direction").inner_text()=="Turn right"
        assert page.locator("#remaining").inner_text()=="120 m remaining"
        page.locator("#next").click()
        assert page.locator("#direction").inner_text()=="Turn left"
        page.locator("#offline").click()
        assert page.locator("#direction").inner_text()=="Route unavailable"
        assert not page.locator("#route").is_visible()
        assert page.locator("#remaining").inner_text()==""
        page.locator("#reset").click()
        assert page.locator("#route").is_visible()
        assert page.locator("#direction").inner_text()=="Turn right"
        assert not errors,errors
        page.close()
        print(f"{sys.argv[1]} {width}x{height}: PASS")
    browser.close()
