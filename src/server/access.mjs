import {gate} from './gate.mjs';
const utf=new TextEncoder(),bytes=s=>utf.encode(s),hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,'0')).join('');
const random=()=>hex(crypto.getRandomValues(new Uint8Array(16)));
const ttl=86400, attempts=new Map(),denied=new Map();
function equal(a,b){
 let mismatch=a.length^b.length;
 for(let i=0;i<a.length;i++)mismatch|=a.charCodeAt(i)^b.charCodeAt(i);
 return !mismatch;
}
async function passwordMatches(password,config){
 const key=await crypto.subtle.importKey('raw',bytes(password),'PBKDF2',false,['deriveBits']);
 const result=await crypto.subtle.deriveBits({name:'PBKDF2',salt:bytes(config.salt),iterations:600000,hash:'SHA-256'},key,256);
 return equal(config.hash,hex(result));
}
async function sign(config,scope,payload){
 const key=await crypto.subtle.importKey('raw',bytes(config.key),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 return hex(await crypto.subtle.sign('HMAC',key,bytes([config.hash,scope,payload].join('|'))));
}
export async function restricted(request,raw,next,base,client){
 const url=new URL(request.url),secure=url.protocol==='https:',now=Math.floor(Date.now()/1000);
 const scope=url.origin+base, name=(secure?'__Secure-':'')+'wr_v5_'+base.replace(/[^a-z0-9]/gi,'_');
 const headers={'Cache-Control':'private, no-store','Vary':'Cookie','X-Robots-Tag':'noindex, nofollow, noarchive','Referrer-Policy':'same-origin','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY'};
 const fail=status=>new Response(null,{status,headers});
 if(!secure&&!['127.0.0.1','localhost','[::1]'].includes(url.hostname))return fail(403);
 let config;
 try{config=JSON.parse(raw)}catch{}
 if(!/^[a-f0-9]{32}$/.test(config?.salt)||![config?.hash,config?.key].every(x=>/^[a-f0-9]{64}$/.test(x)))return fail(503);
 const show=(message='',status=200)=>{
  const nonce=random();
  return new Response(gate(message,nonce),{status,headers:{...headers,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; img-src data:; style-src 'nonce-"+nonce+"'; script-src 'nonce-"+nonce+"'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"}});
 };
 const cookie=(request.headers.get('cookie')||'').split(/;\s*/).find(x=>x.startsWith(name+'='))?.slice(name.length+1)||'';
 const [exp,id,mac]=cookie.split('.');
 for(const map of [attempts,denied])for(const [key,item] of map)if(item.until<=now)map.delete(key);
 const valid=/^\d{10}\.[a-f0-9]{32}\.[a-f0-9]{64}$/.test(cookie)&&exp>now&&exp<=now+ttl&&!denied.has(cookie)&&equal(mac,await sign(config,scope,exp+'.'+id));
 const page=url.pathname===base||url.pathname===base+'/';
 const redirect=(value,age)=>new Response(null,{status:303,headers:{...headers,Location:base+'/'+url.search,'Set-Cookie':name+'='+value+'; Path='+(base||'/')+'; HttpOnly; SameSite=Strict; Max-Age='+age+(secure?'; Secure':'')}});
 if(page&&request.method==='POST'){
  if(request.headers.get('origin')!==url.origin||!request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded'))return fail(403);
  if(!request.headers.get('content-length')||Number(request.headers.get('content-length'))>4096)return fail(413);
  const form=new URLSearchParams(await request.text());
  if(form.get('action')==='logout'){
   if(valid)denied.set(cookie,{until:Number(exp)});
   return redirect('',0);
  }
  if(form.get('action')!=='login')return fail(400);
  const key=scope+'|'+client,lim=attempts.get(key)||{count:0,until:now+300};
  if(lim.count>=5||(!attempts.has(key)&&attempts.size>=4096)){
   headers['Retry-After']=String(lim.until-now);
   return show('Too many attempts. Please try again in five minutes.',429);
  }
  lim.count++;attempts.set(key,lim);
  const password=form.get('password');
  if(!password||password.length>256||!await passwordMatches(password,config))return show('Incorrect password. Please try again.',401);
  attempts.delete(key);
  const token=(now+ttl)+'.'+random();
  return redirect(token+'.'+await sign(config,scope,token),ttl);
 }
 if(!valid)return page&&['GET','HEAD'].includes(request.method)?show():fail(401);
 const response=await next(Number(exp)-now);
 for(const [k,v] of Object.entries(headers))response.headers.set(k,v);
 return response;
}
