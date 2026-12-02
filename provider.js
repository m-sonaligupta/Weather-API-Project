// Fixed HTTPS origins, bounded JSON reads, and validated provider output.
const finite = (v, min, max) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
export const fail = (status, message) => Object.assign(new Error(message), {status});
export function cityOf(value) {
  if (typeof value !== 'string' || !/^[\p{L}\p{M}\p{N} .,'’()-]{2,80}$/u.test(value.trim())) throw fail(400, 'Enter a valid city name.');
  return value.trim();
}
export async function boundedJSON(response, max = 262144) {
  if (!response.ok) throw Error('Upstream status');
  if (!response.body) throw Error('Missing response');
  const reader = response.body.getReader();
  const chunks = []; let size = 0;
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) throw Error('Response too large');
      chunks.push(Buffer.from(value));
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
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
export function createProvider(fetcher) {
  const cache = new Map(), pending = new Map();
  async function request(url) {
    try { return await boundedJSON(await fetcher(url, {signal:AbortSignal.timeout(8000), redirect:'error'})); }
    catch { throw fail(502, 'Weather provider unavailable or invalid response.'); }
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
      const d = await request(url);
      if (!d || typeof d !== 'object' || d.error || (d.results !== undefined && !Array.isArray(d.results))) throw fail(502,'Invalid geocoding response.');
      return (d.results || []).slice(0,8).filter(x=>Number.isSafeInteger(x.id)&&x.id>0&&label(x.name)&&finite(x.latitude,-90,90)&&finite(x.longitude,-180,180)).map(x=>({id:x.id,name:x.name,region:label(x.admin1)?x.admin1:'',country:label(x.country)?x.country:'',latitude:x.latitude,longitude:x.longitude}));
    });
  }
  async function weather(query, id) {
    const matches = await search(query);
    if (!matches.length) throw fail(404,'City not found.');
    if (id == null && matches.length > 1) throw fail(409,'Select a matching location first.');
    const place = id == null ? matches[0] : matches.find(x=>String(x.id)===String(id));
    if (!place) throw fail(400,'Invalid location selection.');
    return cached('forecast:'+place.id,300000,async()=>{
      const url = new URL('https://api.open-meteo.com/v1/forecast');
      url.search = new URLSearchParams({latitude:String(place.latitude),longitude:String(place.longitude),current:'temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code',daily:'temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code',timezone:'auto',timeformat:'unixtime',forecast_days:'5',temperature_unit:'celsius',wind_speed_unit:'kmh'});
      const d=await request(url), c=d?.current, f=d?.daily;
      if (!finite(c?.temperature_2m,-100,70)||!finite(c?.relative_humidity_2m,0,100)||!finite(c?.wind_speed_10m,0,600)||!Number.isInteger(c?.weather_code)||!finite(c?.time,0,4102444800)||!finite(d?.utc_offset_seconds,-50400,50400)||!label(d?.timezone)) throw fail(502,'Invalid weather response.');
      const keys=['time','temperature_2m_max','temperature_2m_min','precipitation_probability_max','weather_code'];
      if (!keys.every(k=>Array.isArray(f?.[k])&&f[k].length===5)) throw fail(502,'Invalid forecast response.');
      const forecast=f.time.map((t,i)=>{
        const hi=f.temperature_2m_max[i],lo=f.temperature_2m_min[i],rain=f.precipitation_probability_max[i],code=f.weather_code[i];
        if(!finite(t,0,4102444800)||!finite(hi,-100,70)||!finite(lo,-100,70)||lo>hi||!(rain===null||finite(rain,0,100))||!Number.isInteger(code)) throw fail(502,'Invalid forecast response.');
        return {label:new Date((t+d.utc_offset_seconds)*1000).toISOString().slice(0,10),temperature:hi,min:lo,rain,condition:condition(code)};
      });
      return {city:place.name,region:place.region,country:place.country,temperature:c.temperature_2m,humidity:c.relative_humidity_2m,wind:c.wind_speed_10m,rain:forecast[0].rain,condition:condition(c.weather_code),mode:'live',source:'Open-Meteo',timezone:d.timezone,timestamp:new Date(c.time*1000).toISOString(),forecast};
    });
  }
  return {search,weather};
}
