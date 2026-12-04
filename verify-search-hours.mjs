import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Script, createContext } from 'node:vm';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');
const worker = (await read('./dist/server/index.js')).replace('export default {async fetch', 'globalThis.worker = {async fetch');
const ui = await read('./worker/performance-ui.js');
const path = '/api/performance?view=search';
const hourlyPath = path+'&period=H';
const propertyUrl = 'https://www.fragomenworkright.com/';
const env = {
  GSC_READONLY_OAUTH: JSON.stringify({client_id:'mock',client_secret:'mock',refresh_token:'mock'}),
  GSC_APPROVED_QUERIES: '["workright"]',
};

function metric(hour, fields, clicks, impressions, position) {
  return {keys:[hour,...fields],clicks,impressions,position,ctr:clicks/impressions};
}

function runner(now, searchHandler) {
  const requests = [];
  let instant = Date.parse(now);
  const mockFetch = async (url, options) => {
    if (url === 'https://oauth2.googleapis.com/token') {
      return Response.json({access_token:'mock-token',expires_in:3600});
    }
    assert.equal(url, 'https://www.googleapis.com/webmasters/v3/sites/'+encodeURIComponent(propertyUrl)+'/searchAnalytics/query');
    assert.equal(options.headers.Authorization, 'Bearer mock-token');
    const body = JSON.parse(options.body);
    requests.push(body);
    return Response.json(searchHandler(body));
  };
  class MockDate extends Date {
    constructor(...args) { super(...(args.length ? args : [instant])); }
    static now() { return instant; }
  }
  const context = createContext({Date:MockDate,Intl,URL,URLSearchParams,Response,fetch:mockFetch});
  new Script(worker).runInContext(context);
  return {
    requests,
    advance: ms => { instant += ms; },
    async get(query, bindings = env) {
      const response = await context.worker.fetch(new Request('https://workright.example'+query), bindings);
      return {status:response.status,data:await response.json()};
    },
  };
}

const now = '2026-11-30T18:58:00Z';
const [before, start, partial, latest, future] = ['2026-11-29T08:00:00-08:00','2026-11-29T09:00:00-08:00',
  '2026-11-30T06:00:00-08:00','2026-11-30T07:00:00-08:00','2026-11-30T12:00:00-08:00'];
const live = runner(now, body => {
  const dims = body.dimensions.join('/');
  assert.equal(body.endDate, '2026-11-30');
  assert.equal(body.dataState, 'hourly_all');
  assert.equal(body.type, 'web');
  if (!body.dimensionFilterGroups) {
    assert.equal(dims, 'hour');
    assert.equal(body.startDate, '2026-11-28');
    return {rows:[metric(latest,[],3,10,6),metric(start,[],1,5,2),metric(future,[],10,30,5)],
      metadata:{firstIncompleteHour:partial}};
  }
  assert.equal(body.startDate, '2026-11-29');
  assert.deepEqual(body.dimensionFilterGroups, [{filters:[{dimension:'country',operator:'equals',expression:'usa'}]}]);
  switch (dims) {
    case 'hour':
      return {rows:[metric(before,[],12,20,5),metric(partial,[],2,10,8),metric(start,[],1,5,2)]};
    case 'hour/query':
      return {rows:[metric(partial,['workright'],0,20,9),metric(start,['workright'],1,10,3),
        metric(start,['unapproved-secret'],5,15,7),metric(before,['workright'],4,10,6)]};
    case 'hour/query/page':
      return {rows:[metric(start,['workright',propertyUrl+'us?a=private'],1,5,2),
        metric(start,['workright','https://partner.example/unapproved'],9,10,2),
        metric(partial,['unapproved-secret',propertyUrl+'private'],6,10,2),
        metric(start,['workright',propertyUrl+'us/platform'],0,15,2),
        metric(partial,['workright',propertyUrl+'us/platform'],2,10,4)]};
    default: assert.fail('Unexpected report dimension '+dims);
  }
});
const usPath = hourlyPath+'&country=usa';
const hourly = await live.get(usPath);
assert.equal(hourly.status, 200);
assert.equal(hourly.data.hours.length, 24);
assert.equal(hourly.data.windowStart, '2026-11-29T17:00:00.000Z');
assert.equal(hourly.data.windowEnd, '2026-11-30T17:00:00.000Z');
assert.equal(hourly.data.latestHour, '2026-11-30T15:00:00.000Z');
assert.equal(hourly.data.hours[0].partial, false);
assert.equal(hourly.data.hours[1].metrics, null);
assert.equal(hourly.data.hours[21].partial, true);
assert.equal(hourly.data.hours[22].awaiting, false);
assert.equal(hourly.data.hours[23].awaiting, true);
assert.equal(hourly.data.hours[23].metrics, null);
assert.deepEqual(hourly.data.totals, {clicks:3,impressions:15,ctr:0.2,position:6});
assert.deepEqual(hourly.data.rows, [{query:'workright',page:'/us/platform',clicks:1,impressions:30,ctr:1/30,position:7}]);
assert.doesNotMatch(JSON.stringify(hourly.data), /unapproved|private/);
assert.equal(live.requests.length, 4);
await live.get(usPath);
assert.equal(live.requests.length, 4);
live.advance(3*60*1000);
await live.get(usPath);
assert.equal(live.requests.length, 8);
live.advance(6*60*1000);
await live.get(usPath);
assert.equal(live.requests.length, 12);
assert.equal((await live.get('/api/performance?view=summary&period=H')).status, 400);
assert.equal((await live.get(hourlyPath+'&country=invalid')).status, 400);
assert.equal((await live.get(path+'&period=R')).status, 400);

const noAllowlist = {...env,GSC_APPROVED_QUERIES:'[]'};
const dst = runner('2026-11-01T10:34:00Z', body => {
  assert.deepEqual(body.dimensions, ['hour']);
  assert.equal(body.dimensionFilterGroups, undefined);
  return {rows:[metric('2026-11-01T01:00:00-07:00',[],2,5,4),
    metric('2026-11-01T01:00:00-08:00',[],3,5,4)],metadata:{first_incomplete_hour:'2026-11-01T01:00:00-08:00'}};
});
const daylight = await dst.get(hourlyPath,noAllowlist);
assert.equal(daylight.data.rows.length, 0);
assert.equal(daylight.data.reviewPending, true);
assert.equal(dst.requests.length, 1);
assert.deepEqual(daylight.data.hours.filter(hour=>hour.metrics).map(hour=>[hour.time,hour.partial]),
  [['2026-11-01T08:00:00.000Z',false],['2026-11-01T09:00:00.000Z',true]]);
assert.equal(daylight.data.totals.clicks, 5);

const current = runner(now, () => ({rows:[metric('2026-11-30T10:00:00-08:00',[],1,5,4)]}));
const currentHour = await current.get(hourlyPath,noAllowlist);
assert.equal(currentHour.data.hours[23].time, '2026-11-30T18:00:00.000Z');
assert.ok(currentHour.data.hours.every(hour=>!hour.awaiting));

const disconnected = runner(now, () => assert.fail('Must not query without a Search Console binding'));
assert.match((await disconnected.get(hourlyPath,{})).data.reason, /access has not been connected/);
const empty = runner(now, () => ({}));
assert.match((await empty.get(hourlyPath,noAllowlist)).data.reason, /has not returned any recent hourly data/);

const historical = runner(now, body => {
  assert.equal(body.dataState, 'final');
  if (body.dimensions[0]==='date') return {rows:[{keys:['2026-11-26']}]};
  assert.equal(body.endDate, '2026-11-26');
  if (!body.dimensions.length) return {rows:[{clicks:42,impressions:210,ctr:0.2,position:5}]};
  if (body.dimensions.length===1) return {rows:[{keys:['workright'],clicks:5,impressions:10,ctr:0.5,position:2}]};
  return {rows:[{keys:['workright',propertyUrl+'uk?x=private']}]};
});
const daily = await historical.get(path+'&start=2026-11-20&end=2026-11-29');
assert.equal(daily.status, 200);
assert.equal(daily.data.availableThrough, '2026-11-26');
assert.equal(daily.data.totals.clicks, 42);
assert.equal(daily.data.rows[0].page, '/uk');
assert.equal(daily.data.hours, undefined);

const renderedRequests = [];
const React = {
  createElement: (type,props,...children)=>({type,props,children}),
  useState: value=>[value,()=>null],
  useEffect: effect=>{ effect(); },
};
const context = createContext({
  react:React,Intl,Date,URLSearchParams,AbortController,fixture:hourly.data,
  setInterval:()=>null,clearInterval:()=>null,
  fetch:url=>{renderedRequests.push(url);return Promise.resolve(Response.json(hourly.data));},
});
new Script(ui).runInContext(context);
new Script('usePerformanceReport("search",{period:"H"},{country:"usa"},true)').runInContext(context);
assert.deepEqual(renderedRequests, ['/api/performance?view=search&period=H&country=usa']);
const markup = new Script('JSON.stringify(SearchPerformance({data:fixture}))').runInContext(context);
assert.match(markup, /Latest reported hour starts/);
assert.match(markup, /Google Search performance by hour/);
assert.match(markup, /Preliminary/);
assert.match(markup, /No row reported/);
assert.match(markup, /Awaiting data/);
assert.doesNotMatch(markup, /Final Google Search data/);
console.log('Passed Search Console hourly bounds, metrics, DST, country, allowlist, empty state, cache, historical and UI checks.');
