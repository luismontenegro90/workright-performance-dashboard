import assert from 'node:assert/strict';
import test from 'node:test';
import {parseExits,previewRoles} from '../public/review-utils.js';
const range={start:'2026-11-01',end:'2026-11-30'},head='start,end,path,exits\n',row='2026-11-01,2026-11-30,';
test('Explore template supports explicit zero and absent paths',()=>{
 const data=parseExits(head+row+'/us/home,0\n'+row+'"/",42',range);
 assert.equal(data.get('/'),42);assert.equal(data.get('/us/home'),0);assert.equal(data.get('/uk/home'),undefined);
});
test('Reject duplicate paths, personal identifiers, extra columns and wrong periods',()=>{
 for(const line of ['/us/home,1\n'+row+'/us/home,1','/test?email=x,2','//user,3','/user/2234567890,1','/a,3,4','/a,-2','/a,1.3'])assert.throws(()=>parseExits(head+row+line,range));
 assert.throws(()=>parseExits(head+row+'/a,1',{...range,start:'2026-11-02'}));
});
test('Each regional attempt has one scenario type, unmapped stays unknown',()=>{
 const data=[{market:'US',count:5},{market:'AU',count:2},{market:'UK',count:3}];
 assert.deepEqual(previewRoles(data,{US:'Demo',UK:'Contact'}),{Demo:5,Contact:3,Unclassified:2});
 assert.equal(previewRoles([{market:'US',count:null}],{}).Unclassified,null);
});
