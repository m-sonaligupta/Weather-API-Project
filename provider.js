import {createMetProvider} from './met-provider.js';
// Fixed HTTPS origins, bounded JSON reads, and validated provider output.
const finite = (v, min, max) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
export const fail = (status, message) => Object.assign(new Error(message), {status});
export function cityOf(value) {
  if (typeof value !== 'string' || !/^[\p{L}\p{M}\p{N} .,'’()-]{2,80}$/u.test(value.trim())) throw fail(400, 'Enter a valid city name.');
  return value.trim();
}
export async function boundedJSON(response, max = 262144) {
  if (!response.ok) throw Object.assign(Error('Upstream status'), {upstreamStatus:response.status, diagnostic:'upstream_http'});
  if (!response.body) throw Object.assign(Error('Missing response'), {diagnostic:'missing_body'});
  const reader = response.body.getReader();
  const chunks = []; let size = 0;
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) throw Object.assign(Error('Response too large'), {diagnostic:'response_too_large'});
      chunks.push(Buffer.from(value));
    }
    try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw Object.assign(Error('Invalid JSON'), {diagnostic:'invalid_json'}); }
  } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
}
function condition(code) {
  if (code === 0) return 'Clear';
  if ([1,2,3].includes(code)) return ['','Mainly clear','Partly cloudy','Overcast'][code];
  if ([45,48].includes(code)) return 'Fog';
  if ([51,53,55,56,57].includes(code)) return 'Drizzle';
  if ([61,63,65,66,67,80,81,82].includes(code)) return 'Rain';
  if ([71,73,75,77,85,86].includes(code)) return 'Snow';
  if ([95,96,99].includes(code)) return 'Thunderstorm';
  return 'Unknown conditions';
}
const label = v => typeof v === 'string' && v.length <= 120 && v.length > 0;
const date = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10) === v;
// Log only fixed operation names, approved error categories and numeric status/timing.
// Never log query strings, coordinates, user prompts, raw responses or error messages.
export function createProvider(fetcher, {log=()=>{},metEnabled=false,forecastPauseUntil=0,now=Date.now}={}) {
  function report(operation, result, extra={}) { log({event:'weather_provider',operation,result,...extra}); }
  function invalid(operation, field) { report(operation,'invalid_schema',{field}); throw fail(502,'Weather provider returned invalid data. Please retry.'); }
  function unavailable(field) { return field === null; }
  const optionalNumber = (v,min,max) => unavailable(v)||finite(v,min,max);
  const optionalCode = v => unavailable(v)||Number.isInteger(v);
  function instant(v, offset) {
    if(finite(v,0,4102444800)) return new Date(v*1000).toISOString();
    if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(v)) return null;
    const t=Date.parse(v+'Z'); if(!Number.isFinite(t)||new Date(t).toISOString().slice(0,16)!==v.slice(0,16))return null;
    return new Date(t-offset*1000).toISOString();
  }
  function dailyLabel(v, offset) {
    if(date(v))return v;
    if(finite(v,0,4102444800))return new Date((v+offset)*1000).toISOString().slice(0,10);
    return null;
  }
  const cache = new Map(), pending = new Map();
  const pauses=new Map([['forecast',Number.isFinite(forecastPauseUntil)?forecastPauseUntil:0]]);
  const met=metEnabled?createMetProvider(fetcher,{boundedJSON,log,now}):null;
  function rateLimited(operation){const seconds=Math.max(1,Math.ceil(((pauses.get(operation)||0)-now())/1000));return Object.assign(fail(503,`Weather provider rate-limited requests. Retry in ${Math.ceil(seconds/60)} minute(s).`),{retryAfter:seconds,providerRateLimited:true});}
  async function request(url, operation) {
    if((pauses.get(operation)||0)>now()){report(operation,'cooldown');throw rateLimited(operation);}
    const start=Date.now(); let response;
    try {
      response=await fetcher(url,{signal:AbortSignal.timeout(12000),redirect:'error'});
      const value=await boundedJSON(response);
      report(operation,'http_ok',{status:response.status,elapsedMs:Date.now()-start});
      return value;
    } catch(error) {
      const allowed=['upstream_http','missing_body','response_too_large','invalid_json','local_budget'];
      const code=error?.cause?.code;
      const networkCodes=['ENOTFOUND','EAI_AGAIN','ECONNRESET','ECONNREFUSED','ETIMEDOUT','UND_ERR_CONNECT_TIMEOUT','UND_ERR_SOCKET'];
      const category=allowed.includes(error?.diagnostic)?error.diagnostic: ['TimeoutError','AbortError'].includes(error?.name)?'timeout':networkCodes.includes(code)?code:'network_or_stream';
      const status=Number.isInteger(response?.status)?response.status:undefined;
      report(operation,category,{status,elapsedMs:Date.now()-start});
      if(status===429){const h=response.headers.get('retry-after');const delay=h&&/^\d+$/.test(h)?Number(h)*1000:Date.parse(h||'')-now();pauses.set(operation,now()+Math.max(15*60*1000,Number.isFinite(delay)?delay:0));throw rateLimited(operation);}
      if(category==='local_budget')throw fail(503,'Weather service is busy. Please retry in a minute.');
      if(category==='timeout'||category==='UND_ERR_CONNECT_TIMEOUT')throw fail(504,'Weather provider timed out. Please retry.');
      throw fail(502,'Weather provider unavailable or invalid response.');
    }
  }
  async function cached(key, ttl, work) {
    const old = cache.get(key);
    if (old && Date.now()-old.time < ttl) return old.data;
    if (pending.has(key)) return pending.get(key);
    if (pending.size >= 12) throw fail(429, 'Too many upstream requests.');
    const job = Promise.resolve().then(work).then(data => {
      if (cache.size >= 200) cache.delete(cache.keys().next().value);
      cache.set(key,{time:Date.now(),data}); return data;
    }).finally(()=>pending.delete(key));
    pending.set(key,job); return job;
  }
  async function search(query) {
    const name = cityOf(query);
    return cached('geo:'+name.toLowerCase(), 3600000, async()=>{
      const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
      url.search = new URLSearchParams({name,count:'8',language:'en',format:'json'});
      const d = await request(url,'geocoding');
      if (!d || typeof d !== 'object' || d.error || (d.results !== undefined && !Array.isArray(d.results))) invalid('geocoding','results');
      return (d.results || []).slice(0,8).filter(x=>Number.isSafeInteger(x.id)&&x.id>0&&label(x.name)&&finite(x.latitude,-90,90)&&finite(x.longitude,-180,180)).map(x=>({id:x.id,name:x.name,region:label(x.admin1)?x.admin1:'',country:label(x.country)?x.country:'',latitude:x.latitude,longitude:x.longitude,timezone:label(x.timezone)?x.timezone:null}));
    });
  }
  async function weather(query, id) {
    const matches = await search(query);
    if (!matches.length) throw fail(404,'City not found.');
    if (id == null && matches.length > 1) throw fail(409,'Select a matching location first.');
    const place = id == null ? matches[0] : matches.find(x=>String(x.id)===String(id));
    if (!place) throw fail(400,'Invalid location selection.');
    try{return await cached('forecast:'+place.id,300000,async()=>{
      const url = new URL('https://api.open-meteo.com/v1/forecast');
      url.search = new URLSearchParams({latitude:String(place.latitude),longitude:String(place.longitude),current:'temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code',daily:'temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code',timezone:'auto',timeformat:'iso8601',forecast_days:'5',temperature_unit:'celsius',wind_speed_unit:'kmh'});
      const d=await request(url,'forecast'), c=d?.current, f=d?.daily;
      if(!d||d.error||!finite(d.utc_offset_seconds,-50400,50400)||!label(d.timezone))invalid('forecast','metadata');
      const timestamp=instant(c?.time,d.utc_offset_seconds);
      if(!timestamp)invalid('forecast','current.time');
      for(const [key,min,max] of [['temperature_2m',-100,70],['relative_humidity_2m',0,100],['wind_speed_10m',0,600]]){
        if(!optionalNumber(c[key],min,max))invalid('forecast','current.'+key);
      }
      if(!optionalCode(c.weather_code))invalid('forecast','current.weather_code');
      const keys=['time','temperature_2m_max','temperature_2m_min','precipitation_probability_max','weather_code'];
      if(!keys.every(k=>Array.isArray(f?.[k])&&f[k].length===5))invalid('forecast','daily.array_lengths');
      const forecast=f.time.map((t,i)=>{
        const hi=f.temperature_2m_max[i],lo=f.temperature_2m_min[i],rain=f.precipitation_probability_max[i],code=f.weather_code[i],day=dailyLabel(t,d.utc_offset_seconds);
        if(!day)invalid('forecast','daily.time');
        if(!optionalNumber(hi,-100,70)||!optionalNumber(lo,-100,70)||(hi!==null&&lo!==null&&lo>hi))invalid('forecast','daily.temperature');
        if(!optionalNumber(rain,0,100))invalid('forecast','daily.precipitation_probability_max');
        if(!optionalCode(code))invalid('forecast','daily.weather_code');
        return {label:day,temperature:hi,min:lo,rain,condition:code===null?'Unavailable':condition(code)};
      });
      const partial=[c.temperature_2m,c.relative_humidity_2m,c.wind_speed_10m,c.weather_code,...forecast.flatMap(x=>[x.temperature,x.min,x.rain])].some(v=>v===null);
      if(c.temperature_2m===null&&forecast.every(x=>x.temperature===null&&x.min===null))invalid('forecast','no_temperature_data');
      report('forecast','schema_ok',{days:forecast.length,partial});
      return {city:place.name,region:place.region,country:place.country,temperature:c.temperature_2m,humidity:c.relative_humidity_2m,wind:c.wind_speed_10m,rain:forecast[0].rain,condition:c.weather_code===null?'Unavailable':condition(c.weather_code),mode:'live',source:'Open-Meteo',timezone:d.timezone,timestamp,forecast,partial};
    });}catch(error){if(met&&error.providerRateLimited)return met(place);throw error;}
  }
  return {search,weather};
}
