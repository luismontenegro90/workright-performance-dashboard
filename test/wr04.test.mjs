import {test} from 'node:test';
import assert from 'node:assert/strict';
import {period} from '../src/server/report.mjs';

test('WR04 limits, scopes and redacts campaign review independently for both periods',async t=>{
 const config={GA4_READONLY_OAUTH:JSON.stringify({client_id:'stub',client_secret:'stub',refresh_token:'stub'})};
 const seen=[];
 const row=(src,medium,path,campaign,n)=>({dimensionValues:[src,medium,path,campaign].map(value=>({value})),metricValues:[{value:String(n)}]});
 t.mock.method(globalThis,'fetch',async(url,{body})=>{
  if(url.includes('oauth2'))return Response.json({access_token:'stub',expires_in:3600});
  const {requests}=JSON.parse(body);
  if(!requests)return Response.json({rows:[]});
  return Response.json({reports:requests.map(q=>{
   if(q.dimensions[0]?.name!=='sessionSource'||q.dimensions.length!==4)return {rows:[]};
   seen.push(q);
   if(q.dateRanges[0].startDate==='2026-11-01')throw Error('offline');
   return {rowCount:250,rows:[
    row('fragomen.com','referral','/us/home','(referral)',7),
    row('click.fragomen.com','referral','/','named',4),
    row('other.example','referral','/','(referral)',5),
    row('hre','E-mail','/audit-readiness-guide','guide-test',10),
    row('private@example.org','partner','/secret?key=value','private%40example.org',2),
    row('event','qr','(not set)','(not set)',3)
   ]};
  })});
 });
 const req=new Request('https://example.org/api/period?tab=health&quality=filtered&start=2026-11-24&end=2026-11-24&compareMode=custom&compareStart=2026-11-01&compareEnd=2026-11-01');
 const {current,comparison}=await (await period(req,config)).json();
 assert.equal(seen.length,2);
 for(const q of seen){
  for(const s of ['hostName','800x600','sessionSource','sessionMedium','sessionCampaignName','referral'])assert.ok(JSON.stringify(q.dimensionFilter).includes(s));
  assert.equal(q.limit,'200');
 }
 assert.deepEqual(current.campaignReview,{partial:true,rows:[
  {source:'hre',medium:'email',landing:'/audit-readiness-guide',sessions:10,campaign:'guide-test'},
  {source:'fragomen.com',medium:'referral',landing:'/us/home',sessions:7,campaign:null},
  {source:'event',medium:'qr',landing:'Unavailable',sessions:3,campaign:null},
  {source:'Withheld',medium:'partner',landing:'Withheld',sessions:2,campaign:'Withheld'}
 ]});
 assert.deepEqual(comparison.campaignReview,{partial:true,rows:[]});
 assert.ok(comparison.errors.campaignReview);
 assert.equal(comparison.tagChecks.length,3);
});
