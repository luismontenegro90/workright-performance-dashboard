import {deriveVerifier} from '../src/server/verifier.mjs';
import {randomBytes} from 'node:crypto';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {chromium} from 'playwright';
const base=process.env.WR_BASE||'/performance-preview';
const host='http://127.0.0.1:18774'+base;
const env={...process.env,HOST:'127.0.0.1',PORT:'18774'};
for(const k of ['GA4_READONLY_OAUTH','GSC_READONLY_OAUTH']){
  assert(env[k], 'Missing '+k);
  delete process.env[k];
}
const password=randomBytes(32).toString('hex'),salt=randomBytes(16).toString('hex');
env.WR_GATE_CONFIG=JSON.stringify({salt,version:2,hash:await deriveVerifier(password,salt,2),key:randomBytes(32).toString('hex')});
const server=spawn(process.execPath,['dist/server/entry.mjs'],{env,stdio:['ignore','pipe','inherit']});
let browser;
try {
  await Promise.race([once(server.stdout,'data'),once(server,'exit').then(()=>{throw Error('Server unavailable')})]);
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  for(const path of ['/','/api/period?tab=overview']){
    const res=await fetch(host+path);
    assert.equal(res.status,path==='/'?200:401);
    assert.match(res.headers.get('x-robots-tag'),/noindex/);
    assert.match(res.headers.get('cache-control'),/no-store/);
  }
  const p=await browser.newPage(),errors=[],reports=new Map();
  await p.goto(host+'/');
  await p.fill('#password','wrong-password');await p.click('button[value=login]');
  await p.getByRole('alert').waitFor({timeout:4000});
  await p.fill('#password',password);await p.click('button[value=login]');
  await p.locator('#logout').waitFor({timeout:5000});
  p.on('pageerror',e=>errors.push(e.name));
  p.on('response',res=>{
    if(!res.url().startsWith(host))errors.push('Unexpected path');
    if(res.status()>=400&&res.status()!==401)errors.push(new URL(res.url()).pathname+' '+res.status());
    if(res.url().includes('/api/period?'))reports.set(new URL(res.url()).searchParams.get('tab'),res);
  });
  const main=await p.reload();
  assert.match(main.headers()['x-robots-tag'],/noindex/);
  for(const tab of ['overview','traffic','content','leads','health']){
    await p.locator('nav a[href="#'+tab+'"]').click({timeout:6000});
    try {await p.waitForSelector('#report[data-view="'+tab+'"] article',{timeout:30000})}
    catch(e){ console.log('Failed view',tab,errors,await p.locator('#status').innerText());throw e }
    const response=reports.get(tab);assert(response);
    const {current,comparison}=await response.json();
    for(const report of [current,comparison]){
      assert.deepEqual(report.errors,{});
      assert(report.sourceChecks.ga4);
      if(['overview','traffic','health'].includes(tab))assert(report.sourceChecks.gsc && report.gscThrough);
    }
    if(tab==='traffic'){
      assert(current.queries.length>0);
      await p.waitForSelector('svg.map path',{timeout:5000});
      const [download]=await Promise.all([p.waitForEvent('download'),p.locator('button[aria-label$=" CSV"]:visible').first().click()]);
      assert.match(download.suggestedFilename(),/\.csv$/);
      assert.equal(await download.failure(),null);
      await download.delete();
    }
    for(const width of [1440,390,320,768,1024,1920]){
      await p.setViewportSize({width,height:880});
      assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),tab+' overflow at '+width);
    }
    console.log(tab,current.start,current.end,'vs',comparison.start,comparison.end, Object.keys(current.sourceChecks),await p.locator('#report article').count(),'cards');
  }
  await p.locator('nav a[href="#traffic"]').click();
  const [filtered]=await Promise.all([
    p.waitForResponse(r=>r.url().includes('/api/period?')&&r.url().includes('device=mobile')&&r.url().includes('compareMode=off'),{timeout:25000}),
    p.goto(host+'/?period=7&compareMode=off&device=mobile#traffic')
  ]);
  assert(filtered);
  const data=await filtered.json();
  assert.equal(data.comparison,null);
  assert.deepEqual(data.current.errors,{});
  assert(data.current.devices.every(d=>d.name==='mobile'));
  console.log('Verified map, CSV, mobile filter and comparison off');
  await p.click('#logout button');await p.waitForSelector('#password',{timeout:5000});
  assert.equal((await p.request.get(host+'/api/period?tab=overview')).status(),401);
  console.log('Signed out. Report API denied.');
  assert.deepEqual(errors,[]);
  console.log('Verified both ranges and six widths at',base);
}finally{
  await browser?.close();
  server.kill('SIGTERM');
}
