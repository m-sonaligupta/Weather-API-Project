"""Run Chromium against the real local Node server; external weather is fixture-only."""
import subprocess, urllib.request, urllib.error, os
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
proc=subprocess.Popen(['node','tests/fixture-server.mjs'],cwd=root,stdout=subprocess.PIPE,text=True)
port=int(proc.stdout.readline().strip()); base=f'http://127.0.0.1:{port}'
checks=[]
def check(name,ok):
 checks.append((name,bool(ok))); print(('PASS' if ok else 'FAIL')+': '+name,flush=True)
try:
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox']); page=b.new_page(viewport={'width':1200,'height':900});errors=[]; page.on('pageerror',lambda e:errors.append(str(e)))
  # Browser policy may block direct loopback; use browser route bridge to actual HTTP server, not mocked frontend fetch.
  try: page.goto(base,timeout=5000);page.wait_for_function("document.querySelector('#temp')?.textContent==='28°C'",timeout=3000); print('MODE: direct Chromium to local server',flush=True)
  except Exception:
   page=b.new_page(viewport={'width':1200,'height':900});page.on('pageerror',lambda e:errors.append(str(e)))
   def bridge(path,options):
    options=options or {}; headers=options.get('headers') or {}; data=options.get('body');data=data.encode() if isinstance(data,str) else None
    req=urllib.request.Request(base+path,data=data,headers=headers,method=options.get('method','GET'))
    try: resp=urllib.request.urlopen(req,timeout=5)
    except urllib.error.HTTPError as e: resp=e
    with resp: return {'status':resp.status,'body':resp.read().decode()}
   html=(root/'public/index.html').read_text().replace('<link rel="stylesheet" href="/style.css">','').replace('<script defer src="/app.js"></script>','')
   page.set_content(html);page.add_style_tag(content=(root/'public/style.css').read_text());page.expose_function('nodeHttp',bridge)
   page.evaluate("()=>{window.fetch=async(path,options={})=>{const {status,body}=await window.nodeHttp(path,{method:options.method,headers:options.headers,body:options.body});return new Response(body,{status,headers:{'Content-Type':'application/json'}})};}")
   page.add_script_tag(content=(root/'public/app.js').read_text());page.wait_for_function("document.querySelector('#temp').textContent==='28°C'");print('MODE: Chromium DOM with local HTTP bridge to actual Node endpoints; native browser navigation blocked; fixture upstream',flush=True)
  def search(city,temp=None):
   page.fill('#search-input',city);page.click('#search-form button');
   if temp is not None:page.wait_for_function("v=>document.querySelector('#temp').textContent===v",arg=f'{temp}°C')
  def ask(q,match):
   page.fill('#question',q);page.click('#ask button');page.wait_for_function("v=>document.querySelector('#answer').textContent.includes(v)",arg=match)
  check('initial Mumbai and 5 cards',page.locator('#forecast article').count()==5)
  search('Banglore',24);check('misspelling resolves Bengaluru', 'Bengaluru' in page.locator('#location').inner_text() and page.input_value('#search-input')=='Bengaluru')
  ask('Is it windy?','wind speed');check('question-specific wind answer','umbrella' not in page.locator('#answer').inner_text())
  ask('Should I carry an umbrella?','umbrella');check('question-specific rain answer','30%' in page.locator('#answer').inner_text())
  search('London',9);check('international city switch London','London' in page.locator('#location').inner_text())
  search('Tokyo',13);check('international city switch Tokyo','Tokyo' in page.locator('#location').inner_text())
  search('Springfield');page.wait_for_function("document.querySelector('#mode').textContent.includes('Select a matching location')");page.select_option('#city','2');page.wait_for_function("document.querySelector('#location').textContent.includes('Massachusetts')");check('ambiguous location selection',page.locator('#temp').inner_text()=='15°C')
  search('Unknown City');page.wait_for_function("document.querySelector('#mode').textContent.includes('No matching')");check('old advice and weather cleared',page.locator('#temp').inner_text()=='—' and 'umbrella' not in page.locator('#answer').inner_text());check('assistant stays enabled',page.locator('#ask button').is_enabled());ask('Why is search not working?','Bengaluru');check('help without forecast','Bengaluru' in page.locator('#answer').inner_text())
  search('Failure');page.locator('#retry').wait_for(state='visible');check('provider outage visible and retry enabled',page.locator('#ask button').is_enabled());page.click('#retry');page.locator('#retry').wait_for(state='visible');check('repeat failure controlled',page.locator('#temp').inner_text()=='—');search('Mumbai',28);check('recover by changing location',page.locator('#forecast article').count()==5)
  page.click('#theme');check('theme switch',page.locator('html').get_attribute('data-theme')=='light')
  for width in (1200,768,390,320):
   page.set_viewport_size({'width':width,'height':900});check(f'no horizontal overflow {width}px',page.evaluate('document.documentElement.scrollWidth<=innerWidth'))
  check('no uncaught browser exceptions',not errors);b.close()
finally:
 proc.terminate();proc.wait(timeout=5)
print(f'TOTAL {len(checks)}; PASSED {sum(x[1] for x in checks)}; FAILED {sum(not x[1] for x in checks)}')
assert all(x[1] for x in checks)
