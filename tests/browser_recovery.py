"""Browser UI integration test with explicitly synthetic API fixtures, not live weather."""
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
html=(ROOT/'public/index.html').read_text().replace('<link rel="stylesheet" href="/style.css">','').replace('<script defer src="/app.js"></script>','')
weather={'mode':'live','timestamp':'2026-12-03T06:30:00Z','timezone':'Asia/Kolkata','city':'Mumbai','region':'Maharashtra','country':'India','temperature':28,'humidity':None,'wind':12,'rain':30,'condition':'Partly cloudy','partial':True,'forecast':[{'label':f'2026-12-0{i+3}','temperature':30,'min':23,'rain':30,'condition':'Clear'} for i in range(5)]}
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 page=b.new_page(viewport={'width':1200,'height':900});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.set_content(html);page.add_style_tag(content=(ROOT/'public/style.css').read_text())
 page.evaluate('''w=>{let calls=0;window.fetch=async(path,opts)=>{if(path.startsWith('/api/locations'))return Response.json([{id:1275339,name:'Mumbai',country:'India',region:'Maharashtra'}]);if(path.startsWith('/api/weather')){calls++;return calls===1?Response.json({error:'Weather provider timed out. Please retry.'},{status:504}):Response.json(w);}if(path==='/api/assistant')return Response.json({recommendation:'Consider carrying an umbrella.',aiStatus:'disabled',explanation:null});throw Error('unexpected route');};}''',weather)
 page.add_script_tag(content=(ROOT/'public/app.js').read_text());page.locator('#retry').wait_for(state='visible');assert 'timed out' in page.locator('#mode').inner_text();assert page.locator('#ask button').is_disabled()
 page.locator('#retry').click();page.wait_for_function("document.querySelector('#temp').textContent==='28°C'");assert page.locator('#humidity').inner_text()=='Unavailable';assert page.locator('#forecast article').count()==5;assert not page.locator('#retry').is_visible();assert page.locator('#ask button').is_enabled()
 page.fill('#question','Should I carry an umbrella?');page.click('#ask button');page.wait_for_function("document.querySelector('#answer').textContent.includes('Rule-based fallback')")
 page.click('#theme');assert page.locator('html').get_attribute('data-theme')=='light'
 for width in (1200,390,320):
  page.set_viewport_size({'width':width,'height':900});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),f'overflow at {width}'
 assert not errors,errors
 print('PASS: Chromium DOM + synthetic fetch integration: failure state, retry, partial data, five-day forecast, assistant fallback, theme, 1200/390/320 widths, no page errors.')
 b.close()
