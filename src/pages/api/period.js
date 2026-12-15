import {getSecret} from 'astro:env/server';
import reviewed from '../../../config/search-console-reviewed-queries.json';
import {period} from '../../server/report.mjs';

export const prerender = false;
export function ALL({request,locals}) {
  const secret = key => getSecret(key) ?? locals.runtime?.env?.[key];
  return period(request, {
    GA4_READONLY_OAUTH: secret('GA4_READONLY_OAUTH'),
    GSC_READONLY_OAUTH: secret('GSC_READONLY_OAUTH'),
    GSC_APPROVED_QUERIES: JSON.stringify(reviewed)
  });
}
