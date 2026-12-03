// Explicit small alias table; never silently guess an ambiguous city.
const aliases=new Map([['banglore','Bengaluru'],['bangalore','Bengaluru'],['bengalore','Bengaluru'],['bombay','Mumbai'],['calcutta','Kolkata'],['madras','Chennai'],['poona','Pune']]);
export const canonicalCity=name=>aliases.get(name.toLowerCase())||name;
// Limited offline catalog, clearly identified. Coordinates/IDs are project reference data.
const catalog=[{id:1275339,name:'Mumbai',region:'Maharashtra',country:'India',latitude:19.076,longitude:72.8777,timezone:'Asia/Kolkata'},{id:1277333,name:'Bengaluru',region:'Karnataka',country:'India',latitude:12.9716,longitude:77.5946,timezone:'Asia/Kolkata'}];
export const offlineLocations=name=>catalog.filter(x=>x.name.toLowerCase()===name.toLowerCase()).map(x=>({...x,locationSource:'Built-in reference catalog'}));
