const required=['source','medium','campaign'];
const optional=['content','term','id'];
const fail=message=>{throw new Error(message)};
const slug=value=>/^[a-z0-9]+(-[a-z0-9]+)*$/.test(value)&&value.length<=90&&!/\d{9}/.test(value);
function destination(raw){
 if(!raw||raw.length>1024)fail('Enter a public WorkRight URL up to 1,024 characters.');
 const url=new URL(raw);
 if(!['https://www.fragomenworkright.com','https://fragomenworkright.com'].includes(url.origin)||url.username||url.password||
 !/^\/[a-z0-9/_-]*$/i.test(url.pathname)||/^\/(?:api|performance[^/]*|admin|login|logout)(?:\/|$)/i.test(url.pathname)||url.pathname.includes('//')||/\d{9}/.test(url.pathname)||!/^([#][a-z0-9_-]+)?$/i.test(url.hash))
 fail('Use a public HTTPS WorkRight page without credentials or personal data.');
 for(const key of new Set(url.searchParams.keys())){
  if(![...required,...optional].some(k=>'utm_'+k===key))fail('Use a clean destination. Review other parameters separately.');
  if(url.searchParams.getAll(key).length!==1)fail('Duplicate '+key+'. Keep one value.');
 }
 return url;
}
/** @param {string} raw Public URL @param {object} [fields] New tags @returns {URL} Checked URL */
export function checked(raw,fields){
 const u=destination(raw);
 if(fields)for(const key of required)u.searchParams.set('utm_'+key,fields[key]||'');
 const missing=required.filter(k=>!u.searchParams.get('utm_'+k));
 if(missing.length)fail('Missing '+missing.map(k=>'utm_'+k).join(', ')+'.');
 for(const [key,value] of u.searchParams)if(!slug(value))fail('Use lowercase letters, digits and single hyphens in '+key+'.');
 if(!['email','partner','qr'].includes(u.searchParams.get('utm_medium')))fail('Use email, partner or qr for this review.');
 if(u.href.length>1024)fail('Shorten the link to 1,024 characters.');
 return u;
}
/** @param {string} raw Tagged URL @param {Function} request HTTP client @returns {Promise<string>} Route check */
export async function trace(raw,request=fetch){
 let url=checked(raw);
 const tags=[...url.searchParams],signal=AbortSignal.timeout(8000);
 for(let step=0;step<=5;step++){
  const res=await request(url,{method:'HEAD',redirect:'manual',credentials:'omit',signal});
  if(res.status===200)return 'HTTP 200 · '+step+' redirect(s) · All tags retained at '+url.pathname+'. GA4 receipt requires a browser visit.';
  if(![301,302,303,307,308].includes(res.status)||!res.headers.get('location'))fail('HTTP '+res.status+' · Verify this destination manually.');
  url=destination(new URL(res.headers.get('location'),url).href);
  for(const [key,value] of tags)if(url.searchParams.get(key)!==value)fail('Redirect '+(step+1)+' lost or changed '+key+'.');
 }
 fail('More than five redirects. Review the route.');
}
