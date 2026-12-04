import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Script, createContext } from 'node:vm';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');
const worker = (await read('./dist/server/index.js')).replace('export default {async fetch', 'globalThis.worker = {async fetch');
const ui = await read('./worker/performance-ui.js');
const path = '/api/performance?view=forms';
const fixtureTime = '2026-11-30T20:00:00Z';
const env = {GA4_READONLY_OAUTH:'{"client_id":"mock","client_secret":"mock","refresh_token":"mock"}'};
const catalogue = [
  {id:'3481',market:'US',label:'Get Started US',from:'2026-11-29'},
  {id:'4567',market:'UK',label:'UK enquiry',from:'2026-11-30'},
  {id:'5600',market:'AU',label:'AU enquiry',from:'2026-12-01'},
];
const configured = {...env,COMMERCIAL_FORM_COVERAGE:JSON.stringify(catalogue)};
const row = (dimensions,count) => ({
  dimensionValues:dimensions.map(value=>({value})),metricValues:[{value:String(count)}],
});

class FixtureDate extends Date {
  constructor(...args) { super(...(args.length ? args : [fixtureTime])); }
  static now() { return Date.parse(fixtureTime); }
}

function runner({ events = [], commercial = [], commercialStatus = 200 } = {}) {
  const calls = [];
  const fetch = async (url, options) => {
    if(url==='https://oauth2.googleapis.com/token')return Response.json({access_token:'mock',expires_in:3600});
    assert.equal(url,'https://analyticsdata.googleapis.com/v1beta/properties/526321443:runReport');
    const body=JSON.parse(options.body);
    calls.push(body);
    assert.deepEqual(body.metrics,[{name:'eventCount'}]);
    const isCommercial=body.dimensions[0]?.name==='customEvent:form_id';
    const rows=isCommercial?commercial:events;
    return Response.json({rows,rowCount:rows.length},{status:isCommercial?commercialStatus:200});
  };
  const ctx=createContext({Date:FixtureDate,Intl,URL,URLSearchParams,Response,fetch});
  new Script(worker).runInContext(ctx);
  return {calls,async get(start,end,bindings=env) {
    const res=await ctx.worker.fetch(new Request('https://workright.example'+path+'&start='+start+'&end='+end),bindings);
    return {status:res.status,data:await res.json()};
  }};
}

const events=[row(['form_submit'],21),row(['form_submit_newsletter'],3),row(['guide_request_success'],5)];
const baseline=runner({events});
const report=await baseline.get('2026-11-20','2026-11-30');
assert.equal(report.status,200);
assert.deepEqual(report.data.browser,{event:'form_submit',count:21});
assert.deepEqual(report.data.outcomes.map(({event,count})=>[event,count]),[
  ['form_submit_newsletter',3],['form_submit_webinar_signup',0],['guide_request_success',5],
]);
assert.deepEqual(report.data.commercial,{status:'pending',rows:[{id:'3481',market:'US',label:'Get Started US',from:null,count:null}]});
assert.equal(baseline.calls.length,1);
const [request]=baseline.calls;
assert.deepEqual(request.dimensions,[{name:'eventName'}]);
assert.deepEqual(request.dateRanges,[{startDate:'2026-11-20',endDate:'2026-11-30'}]);
const requestedEvents=request.dimensionFilter.orGroup.expressions;
assert.equal(requestedEvents[0].filter.stringFilter.value,'form_submit');
assert.deepEqual(requestedEvents.slice(1).map(({andGroup})=>andGroup.expressions.map(({filter})=>
  filter.stringFilter?.value??filter.numericFilter?.value.int64Value)),[
  ['form_submit_newsletter','20261125'],['form_submit_webinar_signup','20261125'],['guide_request_success','20261126'],
]);
assert.equal((await baseline.get('2026-11-30','2026-12-01')).status,400);
assert.equal((await baseline.get('2026-11-30','2026-11-20')).status,400);

const older=runner({events:[row(['form_submit'],2)]});
const historical=await older.get('2026-11-20','2026-11-24');
assert.ok(historical.data.outcomes.every(outcome=>outcome.count===null));
assert.equal(older.calls[0].dimensionFilter.orGroup.expressions.length,1);

const verified=runner({events,commercial:[row(['3481','US'],4)]});
const withCommercial=await verified.get('2026-11-20','2026-11-30',configured);
assert.deepEqual(withCommercial.data.commercial.rows.map(({id,count})=>[id,count]),[
  ['3481',4],['4567',0],['5600',null],
]);
const query=verified.calls.find(call=>call.dimensions[0]?.name==='customEvent:form_id');
assert.deepEqual(query.dimensions,[{name:'customEvent:form_id'},{name:'customEvent:site_market'}]);
assert.match(JSON.stringify(query.dimensionFilter),/commercial_form_submit/);
assert.match(JSON.stringify(query.dimensionFilter),/20261129/);
assert.doesNotMatch(JSON.stringify(query.dimensionFilter),/5600/);

const restricted=runner({events,commercialStatus:403});
const unavailable=await restricted.get('2026-11-20','2026-11-30',configured);
assert.equal(unavailable.data.commercial.status,'unavailable');
assert.equal(unavailable.data.browser.count,21);

const renderedRequests=[];
const React={
  createElement:(type,props,...children)=>({type,props,children}),
  useState:value=>[value,()=>null],
  useEffect:effect=>{ effect(); },
};
const uiCtx=createContext({
  react:React,Date:FixtureDate,Intl,URLSearchParams,AbortController,fixture:report.data,
  fetch:url=>{renderedRequests.push(url);return Promise.resolve(Response.json(report.data));},
});
new Script(ui).runInContext(uiCtx);
new Script('usePerformanceReport("forms",{start:"2026-11-30",end:"2026-11-30"},{},true)').runInContext(uiCtx);
assert.deepEqual(renderedRequests,[path+'&start=2026-11-30&end=2026-11-30']);
const nav=new Script('JSON.stringify(PerformanceTabs({current:"forms"}))').runInContext(uiCtx);
assert.match(nav,/Form Submissions/);
assert.match(nav,/wr-performance-panel-forms/);
const body=new Script('JSON.stringify(FormSubmissionsPerformance({data:fixture}))').runInContext(uiCtx);
assert.match(body,/GA4 browser submission events/);
assert.match(body,/Confirmed Webflow form outcomes/);
assert.match(body,/Commercial Marketo attempts/);
assert.match(body,/Pending verification/);
console.log('Passed Forms route, event definitions, coverage, date validation, distinct counts, and navigation/UI checks.');
