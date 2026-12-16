import test from 'node:test';
import assert from 'node:assert/strict';
import {checked,trace} from '../public/utm.js';
const page='https://www.fragomenworkright.com/audit-readiness-guide';
const fields={source:'hre',medium:'email',campaign:'i9-audit-guide-eblast2'};
const raw=checked(page,fields).href;
test('External links retain content and fragment and replace existing tags',()=>{
 for(const medium of ['email','partner','qr']){
 const u=checked(page+'?utm_medium=old&utm_content=hero#guide',{...fields,medium});
 assert.equal(u.hash,'#guide');assert.equal(u.searchParams.get('utm_content'),'hero');
 assert.deepEqual(u.searchParams.getAll('utm_medium'),[medium]);assert.equal(checked(u.href).href,u.href);
 }
});
test('Reject unsafe targets, unknown parameters and malformed tags',()=>{
 for(const link of [page,raw+'&utm_source=two',raw+'&token=xyz',raw.replace('hre','A+B'),raw.replace('www.','x.'),raw.replace('/audit','/performance-preview/audit'),raw.replace('https','http'),raw.replace('www.','x@www.')])assert.throws(()=>checked(link));
});
test('Only follow tagged in-scope redirects',async()=>{
 const hop=location=>new Response(null,{status:302,headers:{location}});
 let calls=0;
 assert.match(await trace(raw,async(u,opts)=>{assert.equal(opts.redirect,'manual');return calls++?new Response():hop('/us/home'+u.search)}),/1 redirect/);
 for(const target of [page,'https://example.com',raw.replace('hre','changed'),raw])await assert.rejects(trace(raw,async()=>hop(target)));
});
