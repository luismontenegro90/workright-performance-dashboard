import {getSecret} from 'astro:env/server';
import {restricted} from './server/access.mjs';
const base=import.meta.env.BASE_URL.replace(/\/$/,'');
export const onRequest=(context,next)=>{
 let address='unknown';
 try{address=context.clientAddress||address}catch{}
 return restricted(context.request,getSecret('WR_GATE_CONFIG'),remaining=>{
  context.locals.remaining=remaining;
  return next();
 },base,address);
};
