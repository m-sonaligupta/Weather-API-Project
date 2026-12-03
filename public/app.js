const $ = id => document.getElementById(id);
let sequence = 0, selected = null, searchQuery = '', retryAction = null;
const display=(v,suffix='')=>v==null?'Unavailable':String(v)+suffix;
function status(message,retry=null){text('mode',message);retryAction=retry;$('retry').hidden=!retry;}
$('retry').addEventListener('click',()=>{const action=retryAction;if(action)action();});
const text = (id, value) => { $(id).textContent = value; };
async function request(path, options) {
  let r;try{r=await fetch(path,{...options,signal:AbortSignal.timeout(30000)});}catch{throw Error('Connection unavailable or timed out. Please retry.');}
  let d;try{d=await r.json();}catch{throw Error('Server returned an unexpected response. Please retry.');}
  if(!r.ok)throw Error(typeof d?.error==='string'?d.error:'Request failed. Please retry.');
  return d;
}
function clearWeather() {
  for (const id of ['temp','condition','humidity','wind','rain','location']) text(id,'—');
  $('forecast').replaceChildren(); $('ask').querySelector('button').disabled = true;
}
function render(w) {
  status(w.mode==='mock'?'DEMO MODE · Synthetic data; not a real forecast.':(w.source||'Weather provider')+' · Modelled conditions: '+w.timestamp+' · '+w.timezone+(w.forecastMethod?' · '+w.forecastMethod:'')+(w.partial?' · Some measurements unavailable.':''));
  text('location', [w.city,w.region,w.country].filter(Boolean).join(', '));
  text('temp',display(w.temperature,'°C')); text('condition',w.condition);
  text('humidity',display(w.humidity,'%')); text('wind',display(w.wind,' km/h'));
  text('rain',w.rain===null?'Unavailable':w.rain+'%');
  $('forecast').replaceChildren();
  for (const d of w.forecast) {
    const card=document.createElement('article');
    for (const [tag,value] of [['small',d.label],['strong',display(d.temperature,'°')+(d.min==null?'':' / '+d.min+'°')],['small',d.condition||''],['small',d.rain==null?'':`Peak hourly rain chance: ${d.rain}%`]]) {
      const el=document.createElement(tag); el.textContent=value; card.append(el);
    }
    $('forecast').append(card);
  }
  $('ask').querySelector('button').disabled=false;
}
async function load() {
  const token=++sequence; clearWeather(); text('answer','Choose a city and ask a question.');
  if (!selected){status('Select a matching location.');return;}
  status('Loading weather…');
  try {
    const w=await request('/api/weather?'+new URLSearchParams({city:searchQuery,id:String(selected.id)}));
    if(token===sequence)render(w);
  } catch(e) { if(token===sequence){status(e.message,load);text('answer','Weather data unavailable. Retry weather before using the assistant.');} }
}
async function search() {
  const token=++sequence; selected=null; clearWeather(); $('city').replaceChildren(); status('Searching locations…');
  const q=$('search-input').value.trim();
  try {
    const results=await request('/api/locations?'+new URLSearchParams({q}));
    if(token!==sequence)return;
    searchQuery=q;
    if(!results.length){status('No matching locations. Try another city.');return;}
    const placeholder=document.createElement('option');placeholder.textContent='Choose a matching location';placeholder.value='';$('city').append(placeholder);
    for(const place of results){const option=document.createElement('option');option.value=String(place.id);option.textContent=[place.name,place.region,place.country].filter(Boolean).join(', ');$('city').append(option);}
    $('city').onchange=()=>{selected=results.find(x=>String(x.id)===$('city').value)||null;load();};
    if(results.length===1){$('city').value=String(results[0].id);selected=results[0];load();}else status('Select a matching location.');
  }catch(e){if(token===sequence)status(e.message,search);}
}
$('search-form').addEventListener('submit',e=>{e.preventDefault();search();});
$('theme').addEventListener('click',()=>{const next=document.documentElement.dataset.theme==='dark'?'light':'dark';document.documentElement.dataset.theme=next;text('theme',next==='dark'?'Light mode':'Dark mode');try{localStorage.setItem('weatheriq-theme',next);}catch{}});
try{if(localStorage.getItem('weatheriq-theme')==='light')$('theme').click();}catch{}
$('ask').addEventListener('submit',async e=>{e.preventDefault();if(!selected)return;const token=sequence,button=e.currentTarget.querySelector('button');button.disabled=true;text('answer','Working…');try{const d=await request('/api/assistant',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({city:searchQuery,id:selected.id,question:$('question').value})});if(token===sequence)text('answer',d.recommendation+'\n\n'+(d.explanation?'Unverified local AI explanation:\n'+d.explanation:'Rule-based fallback · AI '+d.aiStatus));}catch(error){if(token===sequence)text('answer',error.message);}finally{if(token===sequence)button.disabled=false;}});
search();
