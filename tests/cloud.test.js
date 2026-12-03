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
test('cloud upstream budget caps uncached calls',()=>{let calls=0;return withCloud({mode:'live',fetcher:async()=>{calls++;return Response.json({});}},async p=>{for(let i=0;i<5;i++)assert.equal((await req(p,'/api/locations?q=City'+i)).status,200);assert.equal((await req(p,'/api/locations?q=City6')).status,503);assert.equal(calls,5);});});

test('cloud signed visitor sessions isolate request limits and retain global ceiling',()=>withCloud({limit:2},async p=>{
 const path='/api/weather?city=Mumbai';const first=await req(p,path);assert.equal(first.status,200);const cookie=first.headers['set-cookie'][0];assert.match(cookie,/HttpOnly/);assert.match(cookie,/SameSite=Strict/);assert.match(cookie,/Secure/);const a=cookie.split(';')[0];
 assert.equal((await req(p,path,{headers:{Cookie:a}})).status,200);assert.equal((await req(p,path,{headers:{Cookie:a}})).status,429);
 const second=await req(p,path);assert.equal(second.status,200);const b=second.headers['set-cookie'][0].split(';')[0];assert.notEqual(a,b);assert.equal((await req(p,path,{headers:{Cookie:b}})).status,200);
 const forged=a.replace(/.$/,a.endsWith('0')?'1':'0');const f=await req(p,path,{headers:{Cookie:forged}});assert.equal(f.status,200);assert.notEqual(f.headers['set-cookie'][0].split(';')[0],forged);
 // Rotating session cookies cannot bypass the overall cap. Only isolated local fixture traffic.
 let rejected=false;for(let i=0;i<60;i++){const r=await req(p,path);if(r.status===429){rejected=true;break;}}assert.equal(rejected,true);
}));
