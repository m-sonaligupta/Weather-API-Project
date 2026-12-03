// Deterministic, bounded weather/help intents. No network tools or persistent chat history.
export function intent(q){
 if(/\b(why|error|not found|not working|not getting|fetch|retry|search|spell|location|city change|no match)\b/i.test(q))return 'help';
 if(/\b(wind|windy|breeze|gust)\w*/i.test(q))return 'wind';
 if(/\b(humid|humidity|sticky|muggy)\w*/i.test(q))return 'humidity';
 if(/\b(temperature|hot|cold|heat|warm|degrees|cool)\b/i.test(q))return 'temperature';
 if(/\b(tomorrow|forecast|next|week|five.day)\b/i.test(q))return 'forecast';
 if(/\b(rain|umbrella|precipitation|wet|shower)\w*/i.test(q))return 'rain';
 return 'general';
}
export function advice(q,w){const k=intent(q);if(k==='help')return 'Search using the full city name (for example Bengaluru instead of Banglore), select the matching region and country, then retry. If weather is unavailable, the provider may be busy. No forecast is available until retrieval succeeds.';
 if(!w)return 'Weather is unavailable. Choose a matching city or retry the weather request. I cannot give reliable weather advice without data.';
 const val=(x,s)=>x==null?'unavailable':`${x}${s}`;const name=w.city;let answer;
 switch(k){case 'wind':answer=`${name}: wind speed is ${val(w.wind,' km/h')}. Check official warnings before outdoor activities.`;break;
 case 'humidity':answer=`${name}: relative humidity is ${val(w.humidity,'%')}.`;break;
 case 'temperature':answer=`${name}: modelled temperature is ${val(w.temperature,'°C')}.`;break;
 case 'forecast':{const d=w.forecast?.[1];answer=d?`${name}, ${d.label}: forecast high ${val(d.temperature,'°C')}, low ${val(d.min,'°C')}, peak hourly rain chance ${val(d.rain,'%')}.`:'Forecast unavailable.';break;}
 case 'rain':answer=w.rain==null?`${name}: rain probability unavailable; check an official forecast.`:`${name}: peak hourly rain chance is ${w.rain}%. ${w.rain>=30?'Consider carrying an umbrella.':'Rain appears less likely; check an official forecast.'}`;break;
 default:answer=`${name}: ${w.condition}; temperature ${val(w.temperature,'°C')}, wind ${val(w.wind,' km/h')}. Ask specifically about rain, wind, humidity, temperature or tomorrow. This assistant cannot answer unrelated questions.`;
 }
 return (w.mode==='mock'?'DEMO data — ':w.stale?'STALE cached data — ':'')+answer;
}
