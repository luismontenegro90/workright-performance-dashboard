import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {restricted} from '../src/server/access.mjs';
import {period} from '../src/server/report.mjs';
test('UI and API reject absent, revoked, invalid and unconfigured credentials',async()=>{
 const pair='tester:'+randomBytes(32).toString('hex'),encode=x=>JSON.stringify([createHash('sha256').update(x).digest('hex')]);
 for(const path of ['/','/api/period']){
  const check=(auth,cfg)=>restricted(new Request('https://example.org'+path,{headers:{Authorization:'Basic '+btoa(auth)}}),cfg,()=>new Response('ok'));
  for(const [auth,cfg,status] of [[pair,undefined,503],['',encode(pair),401],[pair,encode(pair+'1'),401],[pair,encode(pair),200]]){
   const r=await check(auth,cfg);assert.equal(r.status,status);assert.match(r.headers.get('cache-control'),/no-store/);
  }
 }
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
