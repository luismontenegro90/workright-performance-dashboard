import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pbkdf2Sync,randomBytes} from 'node:crypto';
import {restricted} from '../src/server/access.mjs';
import {period} from '../src/server/report.mjs';
test('Shared password, server access, throttling, session expiry and logout',async()=>{
 const salt=randomBytes(16).toString('hex'),password=randomBytes(32).toString('hex');
 const config=JSON.stringify({salt,hash:pbkdf2Sync(password,salt,600000,32,'sha256').toString('hex'),key:randomBytes(32).toString('hex')});
 const check=(path='/',cookie='',body,secret=config,origin='https://example.org')=>restricted(new Request('https://example.org/performance'+path,{headers:{cookie,origin,...(body?{'Content-Length':String(body.toString().length)}:{})},...(body?{method:'POST',body}:{})}),secret,()=>new Response('protected'),'/performance','test');
 const api='/api/period',login=new URLSearchParams({action:'login',password});
 assert.equal((await check(api)).status,401);
 assert.equal((await check('/','',null,'')).status,503);
 assert.equal((await check('/','',login,config,'https://other.example')).status,403);
 const r=await check('/','',login);
 assert.equal(r.status,303);
 const header=r.headers.get('set-cookie'),cookie=header.split(';')[0];
 assert.match(header,/HttpOnly; SameSite=Strict; Max-Age=86400; Secure/);
 for(const path of ['/','/api/period']){
  const result=await check(path,cookie);
  assert.equal(await result.text(),'protected');assert.match(result.headers.get('cache-control'),/no-store/);assert.match(result.headers.get('x-robots-tag'),/noindex/);
 }
 assert.equal((await check(api,cookie+'x')).status,401);
 assert.equal((await check(api,cookie,null,config.replace(JSON.parse(config).key,'a'.repeat(64)))).status,401);
 const clock=Date.now;
 try{Date.now=()=>clock()+86401000;assert.equal((await check(api,cookie)).status,401)}finally{Date.now=clock}
 await check('/',cookie,new URLSearchParams({action:'logout'}));
 assert.equal((await check(api,cookie)).status,401);
 for(let i=0;i<6;i++)assert.equal((await check('/','',new URLSearchParams({action:'login',password:'invalid'}))).status,i===5?429:401);
});
test('action reporting preserves totals, hides sensitive labels, removes QA and refuses mismatches',async()=>{
 const actions='guide_request_success';
 let mismatch=false;
 const rows=(...data)=>({rows:data.map(([names,n])=>({dimensionValues:names.map(value=>({value})),metricValues:[{value:String(n)}]}))});
 const original=global.fetch;
 global.fetch=async(url,{body})=>{
  if(url.includes('oauth2'))return Response.json({access_token:'stub',expires_in:3600});
  return Response.json({reports:JSON.parse(body).requests.map(q=>{
   const d=q.dimensions.map(t=>t.name).join(',');
   if(d==='eventName')return rows([[actions],3]);
   if(d==='dateHourMinute,pagePath,sessionCampaignName,sessionSourceMedium,sessionDefaultChannelGroup,deviceCategory')return rows([['202612141011','/us/get-started','a','example','Direct','desktop'],2]);
   if(d==='sessionCampaignName,eventName')return rows([['a',actions],2],[['(not set)',actions],1]);
   if(d==='pagePath,eventName')return rows([['/us/home',actions],2],[['/bad?private',actions],mismatch?2:1]);
   return {};
  })});
 };
 try{
 const load=async(tab,start='2026-12-10')=>(await period(new Request('https://example.org/api/period?tab='+tab+'&start='+start+'&end=2026-12-14&compareMode=off'),{GA4_READONLY_OAUTH:JSON.stringify({client_id:'a',client_secret:'b',refresh_token:'c'})})).json();
 const {current:c}=await load('overview');
 assert.deepEqual(c.ranking.map(x=>[x.name,x.values]),[['a',[2,0,0,0,1]],[null,[1,0,0,0,0]]]);
 const {current:l}=await load('leads');
 assert.equal(l.actionPages.find(x=>!x.name).values[0],1);
 assert.equal(l.actionPages.find(x=>x.name==='/us/get-started').values[4],1);
 mismatch=true;
 assert.equal((await load('leads','2026-12-11')).current.actionPages,null);
 }finally{global.fetch=original}
});
