import {trace} from '../../../public/utm.js';
export const prerender=false;
/** @param {object} context Astro request @returns {Promise<Response>} Protected link report */
export async function POST({request}){
 const reply=(message,status)=>Response.json({message},{status,headers:{'Cache-Control':'no-store'}});
 if(request.headers.get('origin')!==new URL(request.url).origin||request.headers.get('content-type')!=='application/json'||Number(request.headers.get('content-length')||Infinity)>2048)return reply('Invalid request.',400);
 try{
  const {url}=await request.json();
  if(typeof url!=='string')return reply('Invalid URL.',400);
  return reply(await trace(url),200);
 }catch(e){return reply(e.constructor===Error?e.message:'Unable to check this route. Verify manually.',422)}
}
