import http from 'node:http';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from '../server.js';
const publicHost='weatheriq-test.onrender.com';
async function withCloud(options,fn){const s=createServer({publicHost,...options});await new Promise(r=>s.listen(0,'127.0.0.1',r));try{await fn(s.address().port);}finally{await new Promise(r=>s.close(r));}}
function req(port,path='/',opts={}){return new Promise((resolve,reject)=>{const r=http.request({hostname:'127.0.0.1',port,path,method:opts.method||'GET',headers:{Host:publicHost,...opts.headers}},res=>{let body='';res.on('data',c=>body+=c);res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body}));});r.on('error',reject);r.end(opts.body);});}
test('cloud configured host and HSTS',()=>withCloud({},async p=>{const r=await req(p);assert.equal(r.status,200);assert.equal(r.headers['strict-transport-security'],'max-age=31536000');}));
test('cloud foreign host rejected even with forwarded host',()=>withCloud({},async p=>assert.equal((await req(p,'/',{headers:{Host:'evil.test','X-Forwarded-Host':publicHost}})).status,403)));
test('cloud same HTTPS origin accepted',()=>withCloud({},async p=>assert.equal((await req(p,'/api/weather?city=Mumbai',{headers:{Origin:'https://'+publicHost}})).status,200)));
test('cloud HTTP and foreign origins rejected',()=>withCloud({},async p=>{for(const origin of ['http://'+publicHost,'https://evil.test'])assert.equal((await req(p,'/',{headers:{Origin:origin}})).status,403);}));
test('cloud health endpoint',()=>withCloud({},async p=>assert.deepEqual(JSON.parse((await req(p,'/healthz')).body),{status:'ok'})));
test('cloud local AI forced disabled',()=>withCloud({ai:true,model:'test',fetcher:()=>{throw Error('not allowed');}},async p=>{const r=await req(p,'/api/assistant',{method:'POST',headers:{Origin:'https://'+publicHost,'Content-Type':'application/json'},body:JSON.stringify({city:'Mumbai',question:'test'})});assert.equal(r.status,200);assert.equal(JSON.parse(r.body).aiStatus,'disabled');}));
test('invalid cloud hostname fails closed',()=>assert.throws(()=>createServer({publicHost:'evil.test'})));
test('cloud arbitrary absolute URL rejected',()=>withCloud({},async p=>assert.equal((await req(p,'https://evil.test/api/weather?city=Mumbai')).status,400)));
test('cloud upstream budget caps uncached calls',()=>{let calls=0;return withCloud({mode:'live',fetcher:async()=>{calls++;return Response.json({});}},async p=>{for(let i=0;i<5;i++)assert.equal((await req(p,'/api/locations?q=City'+i)).status,200);assert.equal((await req(p,'/api/locations?q=City6')).status,502);assert.equal(calls,5);});});
