import test from 'node:test';
import assert from 'node:assert/strict';
import {period} from '../src/server/report.mjs';
const credentials=JSON.stringify({client_id:'stub',client_secret:'stub',refresh_token:'stub'});
const config={GA4_READONLY_OAUTH:credentials,GSC_READONLY_OAUTH:credentials};
function calendar(start,end){
 const list=[];
 for(let t=Date.parse(start);t<=Date.parse(end);t+=86400000)list.push(new Date(t).toISOString().slice(0,10));
 return list;
}
const row=(ds,ms)=>({dimensionValues:ds.map(value=>({value})),metricValues:ms.map(n=>({value:String(n)}))});
test('Overview benchmarks respect source coverage, rollout dates and calendar boundaries',async t=>{
 const RealDate=Date,original=globalThis.fetch;
 globalThis.Date=class extends RealDate{constructor(...args){super(...(args.length?args:['2029-01-01T12:00:00Z']))}};
 t.after(()=>{globalThis.fetch=original;globalThis.Date=RealDate});
 let gap=false,failSearch=false,clicks=7,aiMonths=2,mismatch=false,partialRanking=false;
 const read=async(start,mode='previous')=>{
  const url='https://example.org/api/period?tab=overview&start='+start+'&end='+start+'&compareStart=2026-11-01&compareEnd=2026-11-01&compareMode='+mode;
  const res=await period(new Request(url),config);
  assert.equal(res.status,200);return res.json();
 };
 globalThis.fetch=async(url,{body})=>{
   if(url.includes('oauth2'))return Response.json({access_token:'stub',expires_in:3600});
   const q=JSON.parse(body);
   if(!q.requests){
     assert.equal(q.dataState,'final');
     const days=calendar(q.startDate,q.endDate);
     if(days.length>1&&failSearch)throw Error('benchmark failure');
     if(gap&&days.length>1)days.splice(10,1);
     if(q.dimensions.includes('date'))return Response.json({rows:days.map(d=>({keys:[d]}))});
     assert.equal(q.dimensionFilterGroups[0].filters[0].operator,'excludingRegex');
     return Response.json({rows:clicks?[{clicks}]:[]});
   }
   return Response.json({reports:q.requests.map(r=>{
     const {startDate,endDate}=r.dateRanges[0];
     const ds=calendar(startDate,endDate);
     switch(r.dimensions[0]?.name){
       case 'yearMonth':{
         const months=[...new Set(ds.map(d=>d.slice(0,7).replace('-','')))];
         return {rows:r.metrics.length===1?months.slice(0,aiMonths).map(m=>row([m],[12])):months.map(m=>row([m],[100,150,200,50]))};
       }
       case 'sessionCampaignName':{
         if(r.dimensions[1]?.name!=='eventName'||ds.length===1)return {};
         return {metadata:{dataLossFromOtherRow:partialRanking},rows:[row(['news','assessment_complete'],[mismatch?3:6]),row(['(not set)','assessment_complete'],[3])]};
       }
       case 'date':return {rows:ds.slice(gap&&ds.length>1?1:0).map(d=>row([d.replaceAll('-','')],[10,15,20,5]))};
       case 'dateHourMinute':return {rows:[['us',6],['au',1]].map(([code,n])=>row([ds[0].replaceAll('-','')+'1122','/'+code+'/get-started','news','email','Email','desktop'],[n]))};
       case 'eventName':return {rows:[row(['assessment_complete'],[9])]};
       case undefined:return {rows:[row([],[10,15,20,5])]};
       default:return {};
     }
   })});
 };
 const nov=await read('2026-11-17');
 assert.match(nov.insights.baseline.search,/2.3 clicks\/month/);
 assert.equal(nov.current.history.regions,undefined);
 assert.equal(nov.current.history.ai,24);
 assert.equal(nov.current.history.ranking,null);
 aiMonths=0;
 const mar=await read('2027-03-31');
 assert.equal(mar.current.history.regions,undefined);
 assert.equal(mar.current.history.actions['Assessments completed'],9);
 assert.equal(mar.current.history.ai,0);
 assert.deepEqual(mar.current.history.ranking,[{name:'news',values:[0,6,0,0,null]},{name:null,values:[0,3,0,0,null]}]);
 const apr=await read('2027-04-01');
 assert.deepEqual(apr.current.benchmark,{start:'2027-01-01',end:'2027-03-31'});
 assert.deepEqual(apr.current.history.regions,{US:6,UK:0,AU:1});
 assert.deepEqual(apr.current.history.ranking,[{name:'news',values:[0,6,0,0,7]},{name:null,values:[0,3,0,0,0]}]);
 const off=await read('2027-04-01','off');
 assert.equal(off.current.benchmark,undefined);assert.deepEqual(off.insights.baseline,{});
 gap=true;
 const incomplete=await read('2027-04-02');
 assert.equal(incomplete.current.history,null);
 assert.equal(incomplete.insights.baseline.ai,undefined);
 assert.equal(incomplete.insights.baseline.users,undefined);
 assert.match(incomplete.insights.baseline.search,/unavailable/);
 gap=false;failSearch=true;
 const unavailable=await read('2027-04-03');
 assert.equal(unavailable.current.nonBranded.current,7);
 assert.match(unavailable.insights.baseline.search,/unavailable/);
 failSearch=false;clicks=0;
 const leap=await read('2028-03-01');
 assert.equal(leap.current.benchmark.end,'2028-02-29');
 assert.equal(leap.current.searchHistory.search,0);
 assert.match(leap.insights.baseline.search,/0 clicks\/month/);
 mismatch=true;
 const inconsistent=await read('2027-04-04');
 assert.equal(inconsistent.current.history.ranking,null);
 assert.equal(inconsistent.current.history.actions['Assessments completed'],9);
 mismatch=false;partialRanking=true;
 const partial=await read('2027-04-05');
 assert.equal(partial.current.history.ranking,null);
 assert.equal(partial.current.history.sessions,450);
});
