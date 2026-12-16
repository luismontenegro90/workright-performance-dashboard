import assert from 'node:assert/strict';
import test from 'node:test';
import {campaignSpikes} from '../src/server/campaign-spikes.mjs';
import {period} from '../src/server/report.mjs';
const daily=[10,9,10,11,100,9,10].map((sessions,i)=>({date:'2026-12-0'+(i+1),sessions}));
const sample={start:'2026-12-01',end:'2026-12-07',daily};
test('WR03 audited day is independent of preview and date scope',async()=>{
 const [e]=await campaignSpikes({start:'2026-11-24',end:'2026-11-24',daily:[],quality:'suspect'},assert.fail);
 assert.equal(e.name,'i9-audit-guide-eblast2');assert.equal(e.hours.length,24);
 assert.equal(e.hours[7],1110);assert.equal(e.hours[0],null);
 assert.equal((100*e.sessions/e.total).toFixed(1),'89.8');
 assert.deepEqual(await campaignSpikes({...sample,daily:daily.slice(0,6)},assert.fail),[]);
});
test('WR03 flags a single majority only above three times the observed daily median',async()=>{
 const fetch=n=>async dates=>{assert.deepEqual(dates,['2026-12-05']);return [{name:'Example',date:dates[0],sessions:n}]};
 for(const n of [50,0,101])assert.deepEqual(await campaignSpikes(sample,fetch(n)),[]);
 assert.equal((await campaignSpikes(sample,fetch(51)))[0].total,100);
 assert.deepEqual(await campaignSpikes({...sample,daily:daily.map(d=>({...d,sessions:Math.min(30,d.sessions)}))},assert.fail),[]);
});
test('WR03 API preserves quality filters and handles missing campaign evidence',async t=>{
 const requests=[];
 const row=(dims,n)=>({dimensionValues:dims.map(value=>({value})),metricValues:[{value:String(n)}]});
 t.mock.method(globalThis,'fetch',async(url,{body})=>{
  if(url.includes('oauth2'))return Response.json({access_token:'stub',expires_in:3600});
  const q=JSON.parse(body).requests;
  if(!q)return Response.json({rows:[]});
  return Response.json({reports:q.map(s=>{
   if(s.dimensions[0]?.name!=='date')return {};
   if(s.dimensions.length===1)return {rows:daily.map(d=>row([d.date.replaceAll('-','')],d.sessions))};
   requests.push(s);
   if(s.dateRanges[0].startDate==='2026-12-02')throw Error('offline');
   return {rows:[row(['20261205','test@example.org'],88),row(['20261205','launch'],80)]};
  })});
 });
 const load=async start=>(await(await period(new Request('https://example.org/api/period?tab=health&quality=filtered&start='+start+'&end=2026-12-08&compareMode=off'),{GA4_READONLY_OAUTH:JSON.stringify({client_id:'a',client_secret:'b',refresh_token:'c'})})).json()).current;
 const c=await load(sample.start);assert.equal(c.campaignNotes[0].name,'launch');
 assert.match(JSON.stringify(requests[0]),/800x600/);
 const missing=await load('2026-12-02');assert.ok(missing.errors.campaigns);assert.ok(!missing.errors.ga4);assert.deepEqual(missing.campaignNotes,[]);
});
