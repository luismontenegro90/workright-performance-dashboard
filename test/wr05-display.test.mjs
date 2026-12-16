import test from 'node:test';
import assert from 'node:assert/strict';
import {benchmark,campaignTotal,eligible} from '../public/benchmarks.js';
const report={start:'2027-03-01',end:'2027-03-31',benchmark:{start:'2026-12-01',end:'2027-02-28'}};
test('Monthly benchmark uses raw amounts, daily comparisons for uneven ranges, no prorating unique users',()=>{
 assert.deepEqual(benchmark(report,3,7),{monthly:7/3,daily:false,selected:3,reference:7/3});
 const week={...report,end:'2027-03-07'};
 assert.deepEqual(benchmark(week,14,90),{monthly:30,daily:true,selected:2,reference:1});
 assert.deepEqual(benchmark(week,14,90,true),{monthly:30});
 assert.deepEqual(benchmark(week,null,0),{monthly:0});
 assert.deepEqual(benchmark(report,4,null),{});
 assert.equal(eligible('2026-11-25'),'2027-03-01');
 assert.equal(eligible('2026-12-10'),'2027-04-01');
});
test('Campaign activity keeps incomplete attempts separate from measured zeros',()=>{
 const r={actions:[{name:'Guide'}],history:{actions:{Guide:9},ranking:[{name:'a',values:[9,null]}]}};
 assert.equal(campaignTotal(r,'a',-1),null);
 assert.equal(campaignTotal(r,'a',0),9);
 assert.equal(campaignTotal(r,'new',0),0);
 assert.equal(campaignTotal(r,'new',1),null);
 r.history.regions={US:1,UK:0,AU:0};r.history.ranking[0].values[1]=1;
 assert.equal(campaignTotal(r,'a',-1),10);
 r.history.ranking=null;
 assert.equal(campaignTotal(r,'new',0),null);
});
test('Recognize manually selected full months without treating rolling windows as calendar months',async()=>{
 const {isMonth}=await import('../public/benchmarks.js');
 assert.equal(isMonth({start:'2026-11-01',end:'2026-11-30'}),true);
 assert.equal(isMonth({start:'2028-02-01',end:'2028-02-29'}),true);
 assert.equal(isMonth({start:'2028-02-01',end:'2028-02-28'}),false);
 assert.equal(isMonth({start:'2026-11-17',end:'2026-12-14'}),false);
});
