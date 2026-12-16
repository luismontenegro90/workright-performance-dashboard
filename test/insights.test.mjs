import test from 'node:test';
import assert from 'node:assert/strict';
import {insights} from '../src/server/insights.mjs';
import {period} from '../src/server/report.mjs';
const windowOf=(n,extra={})=>({start:'2026-11-17',end:'2026-12-14',firstFullDay:'2026-12-11',errors:{},current:{sessions:n,users:n,views:n,engaged:n},ai:{current:7},getStarted:{count:0},...extra});
test('thresholds and coverage',()=>{
 const a=windowOf(2739,{current:{sessions:2739,users:2391,views:3834,engaged:531},topCampaigns:[{name:'email',current:1208}],history:{start:'2026-08-01',end:'2026-10-31',users:4151,sessions:5744,views:9926}});
 const b=windowOf(2566,{current:{sessions:2566,users:2100,views:3941,engaged:608}});
 const r=insights(a,b);
 assert.match(r.users,/rose by 13.9%/);assert.match(r.views,/fell by 2.7%/);
 assert.match(r.baseline.users,/1,383.7/);assert.match(r.baseline.sessions,/62.4 per day/);
 assert.match(r.highlights.join(' '),/19.4%/);assert.match(r.highlights.join(' '),/tracking/);
 assert.doesNotMatch(r.highlights.join(' '),/accounted/);
 assert.match(r.ai,/too few/);assert.match(r.search,/finalized search/);
 assert.match(insights(windowOf(120),windowOf(100)).highlights.join(' '),/^(?!Visits rose)/);
 assert.match(insights(windowOf(121),windowOf(100)).highlights[0],/21%/);
 assert.match(insights(windowOf(25),windowOf(0)).sessions,/zero baseline/);
 assert.match(insights(windowOf(0),windowOf(0)).sessions,/zero in both/);
 assert.match(insights({...a,covered:false},b).users,/full period/);
 assert.match(insights({...a,errors:{ga4:'failure'}},b).users,/unavailable/);
 assert.deepEqual(insights(a,null).baseline,{});
 assert.match(insights(a,null).users,/counted once/);
});
test('unequal windows, majority, no attempts and coverage gates',()=>{
 const a=windowOf(150,{start:'2026-12-11',topCampaigns:[{name:'guide',current:90}]});
 const b=windowOf(100,{start:'2026-12-11'});
 const r=insights(a,b);
 assert.match(r.highlights[0],/no Get Started attempts/);
 assert.match(r.highlights.join(' '),/60%/);
 assert.doesNotMatch(insights(a,windowOf(100)).highlights.join(' '),/no Get Started/);
 const d=insights(a,{...b,start:'2026-12-13'});
 assert.match(d.sessions,/fell by 25%/);assert.match(d.users,/equal periods/);
 assert.match(insights({...a,errors:{gsc:'failed'}},b).search,/unavailable/);
});
test('API computes historical monthly averages and keeps comparisons isolated',async()=>{
 const real=globalThis.fetch;let span;
 globalThis.fetch=async(url,{body})=>{
  if(url.includes('oauth2'))return Response.json({access_token:'stub',expires_in:3600});
  const {requests}=JSON.parse(body);
  return Response.json({reports:requests.map(q=>{
    const row=(d,m)=>({dimensionValues:d.map(value=>({value})),metricValues:m.map(n=>({value:String(n)}))});
    if(q.dimensions[0]?.name==='yearMonth'){
      span=q.dateRanges[0];return {rows:['202608','202609','202610'].map(v=>row([v],[120,240,360,80]))};
    }
    if(!q.dimensions.length)return {rows:[row([],[100,200,300,40])]};
    if(q.dimensions[0].name==='date'){
      const {startDate,endDate}=q.dateRanges[0],rows=[];
      for(let t=Date.parse(startDate);t<=Date.parse(endDate);t+=86400000)rows.push(row([new Date(t).toISOString().slice(0,10).replaceAll('-','')],[100,200,300,40]));
      return {rows};
    }
    return {};
  })});
 };
 try{
 const req=async mode=>(await (await period(new Request('https://example.org/api/period?tab=overview&start=2026-11-24&end=2026-11-24&compareStart=2026-11-23&compareEnd=2026-11-23&compareMode='+mode),{GA4_READONLY_OAUTH:JSON.stringify({client_id:'stub',client_secret:'stub',refresh_token:'stub'})})).json());
 const r=await req('previous');
 assert.deepEqual(span,{startDate:'2026-08-01',endDate:'2026-10-31'});
 assert.match(r.insights.baseline.users,/120 monthly/);
 assert.deepEqual((await req('off')).insights.baseline,{});
 }finally{globalThis.fetch=real}
});
