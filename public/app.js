const $ = id => document.getElementById(id);
let sequence = 0, selected = null, searchQuery = '', retryAction = null, displayed=null, askSequence=0;
const aliases=new Map([['banglore','Bengaluru'],['bangalore','Bengaluru'],['bengalore','Bengaluru'],['bombay','Mumbai'],['calcutta','Kolkata'],['madras','Chennai'],['poona','Pune']]);
const canonical=q=>aliases.get(q.toLowerCase())||q;
const askButton=()=>$('ask').querySelector('button');
function resetAnswer(){askSequence++;askButton().disabled=false;text('answer','Ask a weather question or ask for search help.');}
const display=(v,suffix='')=>v==null?'Unavailable':String(v)+suffix;
function status(message,retry=null){text('mode',message);retryAction=retry;$('retry').hidden=!retry;}
$('retry').addEventListener('click',()=>{const action=retryAction;if(action)action();});
const text = (id, value) => { $(id).textContent = value; };
async function request(path, options) {
  let r;try{r=await fetch(path,{...options,signal:AbortSignal.timeout(45000)});}catch{throw Error('Connection unavailable or timed out. Please retry.');}
  let d;try{d=await r.json();}catch{throw Error('Server returned an unexpected response. Please retry.');}
  if(!r.ok)throw Error(typeof d?.error==='string'?d.error:'Request failed. Please retry.');
  return d;
}
function clearWeather() {
  for (const id of ['temp','condition','humidity','wind','rain','location']) text(id,'—');
  $('forecast').replaceChildren(); displayed=null;
}
function render(w) {
  if(w?.locationId!=null&&String(w.locationId)!==String(selected?.id))throw Error('Location mismatch. Please search again.');
  if(!w||typeof w.city!=='string'||!Array.isArray(w.forecast)||w.forecast.length!==5)throw Error('Weather response is incomplete. Please retry.');
  status((w.stale?'STALE — cached '+(w.cachedAt||'previously')+' · ':'')+(w.mode==='mock'?'DEMO MODE · Synthetic data; not a real forecast.':(w.source||'Weather provider')+' · Modelled conditions: '+w.timestamp+' · '+w.timezone+(w.forecastMethod?' · '+w.forecastMethod:'')+(w.partial?' · Some measurements unavailable.':'')));
  text('location', [w.city,w.region,w.country].filter(Boolean).join(', '));
  text('temp',display(w.temperature,'°C')); text('condition',w.condition);
  text('humidity',display(w.humidity,'%')); text('wind',display(w.wind,' km/h'));
  text('rain',display(w.rain,'%'));
  $('forecast').replaceChildren();
  for (const d of w.forecast) {
    const card=document.createElement('article');
    for (const [tag,value] of [['small',d.label],['strong',display(d.temperature,'°')+(d.min==null?'':' / '+d.min+'°')],['small',d.condition||''],['small',d.rain==null?'':`Peak hourly rain chance: ${d.rain}%`]]) {
      const el=document.createElement(tag); el.textContent=value; card.append(el);
    }
    $('forecast').append(card);
  }
  displayed={id:String(selected?.id),data:w,shownAt:Math.min(Date.now(),Number.isFinite(w.retrievedAt)?w.retrievedAt:Date.now())};
}
async function load() {
  const token=++sequence; resetAnswer();const answerToken=askSequence;
  const prior=displayed&&selected&&displayed.id===String(selected.id)&&Date.now()-displayed.shownAt<=3*3600000?displayed:null;
  if(!prior)clearWeather();
  if (!selected){status('Select a matching location.');return;}
  status(prior?'Refreshing — previous forecast shown until retrieval completes.':'Loading weather…');
  try {
    const w=await request('/api/weather?'+new URLSearchParams({city:searchQuery,id:String(selected.id)}));
    if(token===sequence){render(w);if(w.stale)status($('mode').textContent,load);}
  } catch(e) { if(token===sequence){status((prior?'Previous data — refresh failed. ':'')+e.message,load);if(askSequence===answerToken)text('answer','Weather retrieval failed. Ask for troubleshooting help or retry.');} }
}
async function search() {
  const raw=$('search-input').value.trim(),q=canonical(raw);const same=selected&&displayed&&Date.now()-displayed.shownAt<=3*3600000&&q.toLowerCase()===searchQuery.toLowerCase()?displayed:null;
  const token=++sequence; selected=null; if(!same)clearWeather(); resetAnswer(); $('city').replaceChildren(); $('city').onchange=null; status(same?'Searching — previous data shown.':'Searching locations…');
  searchQuery=q;
  try {
    const results=await request('/api/locations?'+new URLSearchParams({q}));
    if(token!==sequence)return;
    if(!Array.isArray(results))throw Error('Location response is invalid. Please retry.');
    if(!results.length){clearWeather();status('No matching locations. '+(q!==raw?'Try '+q+'.':'Check the spelling or try another city.'));return;}
    if(q!==raw)$('search-input').value=q;
    const placeholder=document.createElement('option');placeholder.textContent='Choose a matching location';placeholder.value='';$('city').append(placeholder);
    for(const place of results){const option=document.createElement('option');option.value=String(place.id);option.textContent=[place.name,place.region,place.country].filter(Boolean).join(', ')+(place.locationSource&&place.locationSource!=='Open-Meteo'?' · '+place.locationSource:'');$('city').append(option);}
    $('city').onchange=()=>{selected=results.find(x=>String(x.id)===$('city').value)||null;load();};
    if(results.length===1){$('city').value=String(results[0].id);selected=results[0];load();}else {clearWeather();status('Select a matching location.');}
  }catch(e){if(token===sequence)status((same?'Previous data — search failed. ':'')+e.message,search);}
}
$('search-form').addEventListener('submit',e=>{e.preventDefault();search();});
$('theme').addEventListener('click',()=>{const next=document.documentElement.dataset.theme==='dark'?'light':'dark';document.documentElement.dataset.theme=next;text('theme',next==='dark'?'Light mode':'Dark mode');try{localStorage.setItem('weatheriq-theme',next);}catch{}});
try{if(localStorage.getItem('weatheriq-theme')==='light')$('theme').click();}catch{}
$('ask').addEventListener('submit',async e=>{
 e.preventDefault();const token=sequence,askToken=++askSequence,button=askButton();button.disabled=true;text('answer','Working…');
 try{const d=await request('/api/assistant',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({city:selected?searchQuery:null,id:selected?.id??null,question:$('question').value})});if(token===sequence&&askToken===askSequence)text('answer',d.recommendation+'\n\n'+(d.explanation?'Unverified local AI explanation:\n'+d.explanation:'Rule-based fallback · AI '+d.aiStatus));}
 catch(error){if(token===sequence&&askToken===askSequence)text('answer',error.message);}finally{if(token===sequence&&askToken===askSequence)button.disabled=false;}
});
search();
