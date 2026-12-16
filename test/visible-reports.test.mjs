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
