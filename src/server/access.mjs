// Local proposal only. Store a JSON array of SHA-256 hex digests of alias:randomToken.
// Require separate high-entropy tokens per reviewer. Never accept a URL parameter.
export async function restricted(request,config,next){
 const headers={'Cache-Control':'private, no-store','Vary':'Authorization','X-Robots-Tag':'noindex, nofollow'};
 let allowed;
 try{allowed=JSON.parse(config)}catch{}
 if(!Array.isArray(allowed)||!allowed.length||!allowed.every(v=>/^[a-f0-9]{64}$/.test(v)))
  return new Response('Access not configured',{status:503,headers});
 const basic=request.headers.get('Authorization')?.match(/^Basic ([A-Za-z0-9+/=]{1,1024})$/i);
 let pair='';
 try{if(basic)pair=atob(basic[1])}catch{}
 if(/^[a-zA-Z0-9._-]{1,64}:[a-zA-Z0-9_-]{32,128}$/.test(pair)){
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(pair));
  const digest=Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
  if(allowed.includes(digest)){
   const response=await next();
   for(const [k,v] of Object.entries(headers))response.headers.set(k,v);
   return response;
  }
 }
 return new Response('Sign in required',{status:401,headers:{...headers,'WWW-Authenticate':'Basic realm="WorkRight"'}});
}
