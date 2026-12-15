import assert from 'node:assert/strict';
import {period} from '../src/server/report.mjs';
const request=path=>period(new Request('https://example.org/performance'+path),{});
for(const query of ['tab=unknown','tab=traffic&start=2026-02-30&end=2026-03-01','tab=overview&start=2026-01-01&end=2026-01-02&compareMode=custom','tab=traffic&start=2026-01-01&end=2026-01-02&compareMode=off&device=invalid'])assert.equal((await request('/api/period?'+query)).status,400);
globalThis.fetch=async(url,{body})=>{
 if(url.includes('oauth2'))return Response.json({access_token:'stub',expires_in:3600});
 return Response.json({reports:JSON.parse(body).requests.map(s=>s.dimensions[0]?.name==='dateHourMinute'?{rows:['us','uk','au'].map((r,i)=>({dimensionValues:[['202612141011','202612141013','202612141015'][i],'/'+r+'/get-started','(referral)','tagassistant.google.com / referral','Referral','desktop'].map(value=>({value})),metricValues:[{value:String(i+1)}]}))}:{})});
};
const RealDate=Date;globalThis.Date=class extends RealDate {constructor(...args){super(...(args.length?args:["2026-12-16T12:00:00Z"]))}};
const res=await period(new Request('https://example.org/api/period?tab=leads&start=2026-12-14&end=2026-12-14&compareMode=off'),{GA4_READONLY_OAUTH:JSON.stringify({client_id:'stub',client_secret:'stub',refresh_token:'stub'})});
const {current,comparison}=await res.json();
assert.equal(comparison,null);
assert.deepEqual(current.regions.map(r=>[r.count,r.tests]),[[0,1],[1,1],[2,1]]);
console.log('Verified API, date validation and QA exclusions');

const base='/api/period?tab=traffic&start=2026-11-01&end=2026-11-30&compareMode=previous&compareStart=2026-10-01&compareEnd=2026-10-31';
for (const suffix of ['&device=mobile&device=desktop','&site=bad','&country=bad123','&tab=leads']) {
  assert.equal((await request(base+suffix)).status,400);
}
const missing=await (await request(base)).json();
for(const range of [missing.current,missing.comparison]){
  assert(range.errors.ga4 && range.errors.gsc);
  assert.equal(range.channels,undefined);
}
const credentials=JSON.stringify({client_id:'stub',client_secret:'stub',refresh_token:'stub'});
const config={GA4_READONLY_OAUTH:credentials,GSC_READONLY_OAUTH:credentials,GSC_APPROVED_QUERIES:'["workright"]'};
let calls=0;
globalThis.fetch=async (url,{body})=>{
  calls++;
  if(url.includes('oauth2'))return Response.json({access_token:'stub',expires_in:3600});
  const {requests,dimensions}=JSON.parse(body);
  if(requests)return Response.json({reports:requests.map(()=>({}))});
  if(dimensions[0]==='date')return Response.json({rows:[{keys:['2026-10-01']}]});
  return Response.json({rows:['workright','unreviewed'].map(term=>({keys:[term,'https://www.fragomenworkright.com/us/home?ignore=1'],clicks:1,impressions:5,position:2}))});
};
const read=async suffix=>(await period(new Request('https://example.org'+base+suffix),config)).json();
const result=await read('&site=US');
for(const range of [result.current,result.comparison]){
  assert.deepEqual(range.errors,{});
  assert.deepEqual(range.queries.map(q=>[q.term,q.page]),[['workright','/us/home']]);
}
const before=calls;
await read('&site=US');
assert.equal(calls,before);
await read('&site=UK');
assert(calls>before);
console.log('Verified filters, partial failures, reviewed queries and cache isolation');

globalThis.fetch=async(url,{body})=>{
  if(url.includes('oauth2'))return Response.json({access_token:'stub',expires_in:3600});
  const {requests}=JSON.parse(body);
  if(!requests)return Response.json({rows:[]});
  return Response.json({reports:requests.map(q=>{
    const row=(ds,ms)=>({dimensionValues:ds.map(value=>({value})),metricValues:ms.map(n=>({value:String(n)}))});
    const byDim={city:[row(['Ashburn','Virginia'],[84,12])],sessionMedium:[row(['email','test'],[18]),row(['qr','(not set)'],[2])],sessionSourceMedium:[row(['private / referral'],[3]),row(['fragomen.com / referral'],[7])],date:[row(['20261124'],[1299])]};
    return {rows:byDim[q.dimensions[0]?.name]??[row([],[1299])]};
  })});
};
const qc=await readHealth('2026-11-24');
async function readHealth(start){
 return (await (await period(new Request('https://example.org/api/period?tab=health&start='+start+'&end=2026-11-30&compareMode=off'),config)).json()).current;
}
assert.equal(qc.reportedSessions,1299);
assert.equal(qc.watch[0].visits,84);
assert.deepEqual(qc.tagChecks.map(v=>[v.total,v.missing]),[[18,0],[0,0],[2,2]]);
assert.deepEqual(qc.untaggedSources,[{name:'fragomen.com / referral',current:7}]);
const okFetch=globalThis.fetch;
globalThis.fetch=async(url,options)=>{
 if(options.body.includes('"city"'))throw Error('optional report failed');
 return okFetch(url,options);
};
const degraded=await readHealth('2026-11-23');
assert.equal(degraded.reportedSessions,1299);
assert(degraded.errors.quality&&!degraded.errors.ga4);
