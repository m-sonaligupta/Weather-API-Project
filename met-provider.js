// Optional independent forecast provider. Only enable after the project owner accepts MET's terms.
// All coordinates are validated by the geocoder; URL and identifying header are fixed.
const number=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max?v:null;
const round=v=>Math.round(v*10)/10;
const trunc=v=>String(Math.trunc(v*10000)/10000);
const err=(status,message)=>Object.assign(new Error(message),{status});
const MIN_CACHE=3*60*60*1000;
function safeZone(zone){try{if(typeof zone==='string'&&zone.length<=80){new Intl.DateTimeFormat('en',{timeZone:zone});return zone;}}catch{}return 'UTC';}
function dayOf(t,zone){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(t);return ['year','month','day'].map(k=>parts.find(x=>x.type===k).value).join('-');}
function symbol(value){if(typeof value!=='string'||!/^[a-z_]{1,64}$/.test(value))return 'Unavailable';return value.replace(/_(day|night|polartwilight)$/,'').replaceAll('_',' ');}
function normalise(data,place){
 const ts=data?.properties?.timeseries;if(!Array.isArray(ts)||ts.length<5||ts.length>300)throw err(502,'Fallback returned invalid forecast.');
 const zone=safeZone(place.timezone),days=new Map();let first,previous=-Infinity;
 for(const row of ts){
  if(typeof row?.time!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(row.time))throw err(502,'Fallback returned invalid forecast.');
  const t=Date.parse(row.time);if(!Number.isFinite(t)||t<=previous)throw err(502,'Fallback returned invalid forecast.');
  previous=t;
  const instant=row.data?.instant?.details;const temp=number(instant?.air_temperature,-100,70),humidity=number(instant?.relative_humidity,0,100),wind=number(instant?.wind_speed,0,167);
  const period=row.data?.next_1_hours||row.data?.next_6_hours||row.data?.next_12_hours;
  const cond=symbol(period?.summary?.symbol_code);const rain=number(row.data?.next_1_hours?.details?.probability_of_precipitation,0,100);
  if(!first)first={temperature:temp,humidity,wind:wind===null?null:round(wind*3.6),condition:cond,timestamp:new Date(t).toISOString()};
  const date=dayOf(t,zone);if(!days.has(date))days.set(date,{temps:[],rain:[],condition:cond});const d=days.get(date);if(temp!==null)d.temps.push(temp);if(rain!==null)d.rain.push(rain);
 }
 const forecast=[...days].slice(0,5).map(([label,d])=>({label,temperature:d.temps.length?Math.max(...d.temps):null,min:d.temps.length?Math.min(...d.temps):null,rain:d.rain.length?Math.max(...d.rain):null,condition:d.condition}));
 if(forecast.length!==5||forecast.some((d,i)=>i>0&&Date.parse(d.label)-Date.parse(forecast[i-1].label)!==86400000)||!forecast.some(d=>d.temperature!==null))throw err(502,'Fallback returned insufficient forecast.');
 return {city:place.name,region:place.region,country:place.country,...first,rain:forecast[0].rain,mode:'live',source:'MET Norway',timezone:zone,forecast,partial:[first.temperature,first.humidity,first.wind,...forecast.flatMap(d=>[d.temperature,d.min,d.rain])].some(v=>v===null),forecastMethod:'Sampled forecast points; daily range is approximate.'};
}
export function createMetProvider(fetcher,{boundedJSON,log=()=>{},now=Date.now}={}){
 const cache=new Map(),pending=new Map();let pause=0;
 const report=(result,extra={})=>log({event:'weather_provider',operation:'met_forecast',result,...extra});
 const ttl=r=>Math.max(now()+MIN_CACHE,Date.parse(r.headers.get('expires')||'')||0);
 return async function forecast(place){
  if(number(place.latitude,-90,90)===null||number(place.longitude,-180,180)===null)throw err(400,'Invalid location.');
  const lat=trunc(place.latitude),lon=trunc(place.longitude),key=lat+','+lon,old=cache.get(key);
  if(old&&old.expires>now())return {...old.data,city:place.name,region:place.region,country:place.country};
  if(pause>now())throw err(503,'Fallback weather service is temporarily busy.');
  if(pending.has(key))return {...await pending.get(key),city:place.name,region:place.region,country:place.country};
  if(!old&&cache.size+pending.size>=200)throw err(503,'Fallback weather cache is full. Try an existing city.');
  if(pending.size>=2)throw err(503,'Fallback weather service is busy.');
  const work=(async()=>{
   const start=now(),url=new URL('https://api.met.no/weatherapi/locationforecast/2.0/compact');url.search=new URLSearchParams({lat,lon});
   const headers={'User-Agent':'WeatherIQ/0.2 (https://github.com/m-sonaligupta/Weather-API-Project)','Accept':'application/json'};
   if(old?.lastModified)headers['If-Modified-Since']=old.lastModified;
   let response;
   try{
    response=await fetcher(url,{headers,redirect:'error',signal:AbortSignal.timeout(12000)});
    report('http_status',{status:response.status,elapsedMs:now()-start});
    if(response.status===429){const h=response.headers.get('retry-after');const delay=h&&/^\d+$/.test(h)?Number(h)*1000:Date.parse(h||'')-now();pause=now()+Math.max(15*60*1000,Number.isFinite(delay)?delay:0);throw err(503,'Fallback weather service is temporarily busy.');}
    if(response.status===304&&old){old.expires=ttl(response);old.data={...old.data,retrievedAt:now()};return old.data;}
    const value=await boundedJSON(response,262144),data={...normalise(value,place),retrievedAt:now()};
    const modified=response.headers.get('last-modified');cache.set(key,{data,expires:ttl(response),lastModified:modified&&Number.isFinite(Date.parse(modified))?modified:null});
    report('schema_ok',{days:data.forecast.length,partial:data.partial});return data;
   }catch(e){report('failed',{status:response?.status||0});throw err(e.status===503?503:502,'Fallback weather service unavailable.');}
  })();pending.set(key,work);try{return {...await work,city:place.name,region:place.region,country:place.country};}finally{pending.delete(key);}
 };
}
