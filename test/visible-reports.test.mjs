import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const src=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
test('Shared dashboard omits unsupported reports and keeps the measured actions',()=>{
 assert.doesNotMatch(src,/Page exits|Commercial funnel|Request types|Awaiting mapping|exitsPanel|rolePreview/);
 assert.match(src,/Get Started by market/);
 assert.match(src,/Other website actions/);
});
test('Activity preserves zero, prior-only counts and source errors',()=>{
 const render=new Function('A','B','panel','table','actionBreakdown','node','byName',
  src.slice(src.indexOf('function join('),src.indexOf('function numberCell('))+
  src.slice(src.indexOf('function activity('),src.indexOf('function reviewList('))+'activity()');
 const run=(current,prior)=>{
  let cards=0,rows=[];
  render({intent:current},{intent:prior},()=>{cards++;return {append(){}}},(_,h,r)=>rows=r,()=>{},()=>{},()=>{});
  return [cards,rows];
 };
 const entry=(count)=>[{key:'assessment_start',name:'Start',count}];
 assert.equal(run(entry(null),entry(null))[0],0);
 assert.equal(run(null,[])[0],1);
 assert.equal(run(entry(0),[])[1][0][1],0);
 assert.equal(run([],entry(4))[1][0][2],4);
});
test('Content uses a single regional, icon-based filter with a nested site section breakdown',()=>{
 assert.doesNotMatch(src,/Inside Other pages|segment\(scope,'Content type'/);
 assert.match(src,/switcher\(scope,types/);
 assert.match(src,/segment\(area,'Site section'/);
 for(const name of ['Blog posts','Webinars','Guides','Product pages','Resource library','Other pages','All content'])assert.ok(src.slice(src.indexOf('const segmentIcons'),src.indexOf('function switcher')).includes(name));
});
test('Dates qualify observed counts without repeated status labels',()=>{
 assert.doesNotMatch(src,/['"]Partial['"]|Partial coverage|Coverage is partial|Incomplete tracking window/);
 assert.match(src,/if\(B&&searchReady\)/);
 assert.match(src,/if\(B&&valid\)/);
 assert.match(src,/Connection error/);
});
