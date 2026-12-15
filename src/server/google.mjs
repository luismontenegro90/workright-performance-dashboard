// Cache resolved tokens only. Worker I/O must stay in its originating request.
const tokens = new Map();
export function googleClient(env) {
  const signal = AbortSignal.timeout(16000);
  const refresh = new Map();
  const queue = [];
  let active = 0;
  async function json(url, options) {
    if (active >= 5) await new Promise(resolve => queue.push(resolve));
    active++;
    try {
      signal.throwIfAborted();
      const res = await fetch(url, {...options, signal});
      if (!res.ok) {
        await res.body?.cancel();
        throw Error('Google request failed ' + res.status);
      }
      return await res.json();
    } finally {
      active--;
      queue.shift()?.();
    }
  }
  async function authorize(service, raw) {
    const {client_id,client_secret,refresh_token} = JSON.parse(raw);
    if (!client_id || !client_secret || !refresh_token) throw Error('Incomplete credentials');
    const result = await json('https://oauth2.googleapis.com/token', {
      method:'POST', body:new URLSearchParams({client_id,client_secret,refresh_token,grant_type:'refresh_token'})
    });
    if (!result.access_token) throw Error('Missing authorization');
    tokens.set(service,{token:result.access_token,expiry:Date.now()+(result.expires_in-120)*1000});
    return result.access_token;
  }
  return {
    accessToken(service='GA4') {
      const raw = env[service+'_READONLY_OAUTH'];
      if (!raw) throw Error('Missing credentials');
      const hit = tokens.get(service);
      if (hit?.expiry>Date.now()) return hit.token;
      if (!refresh.has(service)) refresh.set(service,authorize(service,raw));
      return refresh.get(service);
    },
    post(url,token,body) {
      return json(url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});
    }
  };
}
