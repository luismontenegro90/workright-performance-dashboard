import test from 'node:test';
import assert from 'node:assert/strict';
import {forecast,trend,leader,attempt} from '../public/card-insights.js';
const ramp=Array.from({length:56},(_,i)=>10+Math.floor(i/7));
test('weekly regression passes a consistent trend',()=>assert.equal(forecast(ramp),18));
test('short, flat, sparse, extreme and noisy series suppress predictions',()=>{
 for(const a of [ramp.slice(1),ramp.map(()=>8),ramp.with(0,null),ramp.with(10,500),ramp.map((_,i)=>i%11+10)])assert.equal(forecast(a),null);
});
test('partial periods never project',()=>{
 const r={start:'2026-11-01',end:'2026-12-26',firstFullDay:'2026-12-11'};
 assert.match(trend(r,ramp.map(n=>['day',n]),'Attempts'),/Forecasts require/);
 assert.match(attempt(r,0),/16 full days/);
 assert.match(attempt(r,null),/No verified/);
});
test('rankings separate ties, missing and zero counts',()=>{
 assert.match(leader([['x',1],['y',1]]),/share/);
 assert.match(leader([['x',null]]),/No measured/);
 assert.match(leader([['x',0]]),/No visits/);
});
