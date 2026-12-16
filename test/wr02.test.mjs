import {test} from 'node:test';
import assert from 'node:assert/strict';
import {period} from '../src/server/report.mjs';

test('WR02 keeps comparison, attribution, QA tests and cache separate',async t=>{
 const config={GA4_READONLY_OAUTH:JSON.stringify({client_id:'stub',client_secret:'stub',refresh_token:'stub'})};
 const call=(mode,tab='leads')=>period(new Request('https://example.org/api/period?tab='+tab+'&quality='+mode+'&start=2026-12-14&end=2026-12-14&compareMode=custom&compareStart=2026-12-13&compareEnd=2026-12-13'),config);
 assert.equal((await call('unknown')).status,400);
 const seen=[];
 t.mock.method(globalThis,'fetch',async(url,{body})=>{
  if(url.includes('oauth2'))return Response.json({access_token:'stub',expires_in:3600});
  const {requests}=JSON.parse(body);if(!requests)return Response.json({rows:[]});
  return Response.json({reports:requests.map(q=>{
   const dims=q.dimensions.map(d=>d.name),filter=JSON.stringify(q.dimensionFilter);
   const fields=new Set([...dims,...Array.from(filter.matchAll(/"fieldName":"(.*?)"/g),m=>m[1])]);
   const mode=!filter.includes('800x600')?'all':filter.includes('"notExpression":{"andGroup":{"expressions":[{"filter":{"fieldName":"city"')?'filtered':'suspect';
   const day=q.dateRanges[0].startDate;
   seen.push({fields,mode,day,filter});
   const n={filtered:3,all:4,suspect:1}[mode];
   const values={dateHourMinute:day.replaceAll('-','')+'1011',pagePath:'/us/get-started',sessionCampaignName:'(referral)',sessionSourceMedium:'tagassistant.google.com / referral',sessionDefaultChannelGroup:'Referral',deviceCategory:'desktop'};
   return {rows:dims.length&&dims[0]!=='dateHourMinute'?[]:[{dimensionValues:dims.map(d=>({value:values[d]})),metricValues:q.metrics.map(()=>({value:String(n)}))}]};
  })})
 });
 for(const [mode,n] of [['all',4],['suspect',1],['filtered',3]]){
  const {current,comparison}=await(await call(mode)).json();
  assert.deepEqual(current.errors,{});
  for(const [r,expected] of [[current,n-1],[comparison,n]]){
   for(const group of ['regions','byChannel','byDevice','campaigns'])assert.equal(r[group].reduce((s,v)=>s+v.count,0),expected);
   assert.equal(r.quality,mode);
  }
 }
 const {current}=await(await call('filtered','health')).json();
 assert.equal(current.automation.all.visits,4);
 assert.equal(current.automation.suspect.visits,1);
 assert.equal(current.automation.filtered.visits,3);
 assert.ok(seen.every(r=>r.fields.size<=9&&r.filter.includes('hostName')));
 assert.ok(seen.filter(r=>r.mode!=='all').every(r=>r.filter.includes('Virginia')&&r.filter.includes('Ashburn')));
});
