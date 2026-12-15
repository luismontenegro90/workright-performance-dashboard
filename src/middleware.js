import {getSecret} from 'astro:env/server';
import {restricted} from './server/access.mjs';

// No public fallback. Both HTML and the data endpoint go through this gate.
export const onRequest=({request},next)=>restricted(request,getSecret('WR_REVIEWER_DIGESTS'),next);
