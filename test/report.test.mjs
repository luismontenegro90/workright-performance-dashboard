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
