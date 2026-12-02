from playwright.sync_api import sync_playwright
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 page=b.new_page(viewport={'width':1200,'height':1100},device_scale_factor=1)
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto('http://127.0.0.1:3000');page.locator('#temp').wait_for();page.wait_for_function("document.querySelector('#temp').textContent==='28°C'")
 page.screenshot(path='weatheriq-desktop.png',full_page=True)
 page.fill('#search-input','Delhi');page.click('#search-form button');page.wait_for_function("document.querySelector('#temp').textContent==='19°C'")
 page.fill('#question','Should I carry an umbrella?');page.click('#ask button');page.wait_for_function("document.querySelector('#answer').textContent.includes('Rule-based fallback')")
 page.click('#theme');assert page.locator('html').get_attribute('data-theme')=='light';page.reload();assert page.locator('html').get_attribute('data-theme')=='light';page.wait_for_function("document.querySelector('#temp').textContent==='28°C'");page.screenshot(path='weatheriq-light.png',full_page=True)
 page.click('#theme');page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth <= innerWidth');page.screenshot(path='weatheriq-mobile.png',full_page=True)
 page.set_viewport_size({'width':320,'height':700});assert page.evaluate('document.documentElement.scrollWidth <= innerWidth');assert not errors,errors
 print('PASS: mock render, city selection, assistant fallback, theme toggle, theme persistence, 390px and 320px overflow, no uncaught page errors.')
 b.close()
