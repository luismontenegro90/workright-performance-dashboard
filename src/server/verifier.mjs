// Keep each derivation within workerd's per-call iteration limit.
// Version 1 remains readable for the original Node-only local preview.
export async function deriveVerifier(password,salt,version){
 const encode=s=>new TextEncoder().encode(s);
 let material=encode(password);
 const rounds=version===2?6:1;
 for(let i=0;i<rounds;i++){
  const key=await crypto.subtle.importKey('raw',material,'PBKDF2',false,['deriveBits']);
  material=new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',salt:encode(rounds===1?salt:salt+'-'+i),iterations:600000/rounds,hash:'SHA-256'},key,256));
 }
 return Array.from(material,n=>n.toString(16).padStart(2,'0')).join('');
}
