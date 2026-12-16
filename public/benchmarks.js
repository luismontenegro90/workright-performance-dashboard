const span=r=>1+(Date.parse(r.end)-Date.parse(r.start))/86400000;
/** @param {object} r Selected dates @returns {boolean} One whole month */
export function isMonth(r){
 return r.start.endsWith('-01')&&r.start.slice(0,7)===r.end.slice(0,7)&&new Date(Date.parse(r.end)+86400000).getUTCDate()===1;
}
/** @param {string} since Launch day (partial) @returns {string} First eligible report */
export function eligible(since){
 const date=new Date(since.slice(0,7)+'-01T00:00:00Z');
 date.setUTCMonth(date.getUTCMonth()+4);
 return date.toISOString().slice(0,10);
}
/** @param {object} r Report @param {number} n Selected value @param {number} sum History total @param {boolean} unique Unique visitors @returns {object} Comparable amounts */
export function benchmark(r,n,sum,unique=false){
 if(!r.benchmark||!Number.isFinite(sum))return {};
 const monthly=sum/3, daily=!isMonth(r);
 if(!Number.isFinite(n)||daily&&unique)return {monthly};
 return {monthly,daily,selected:daily?n/span(r):n,reference:daily?sum/span(r.benchmark):monthly};
}
/** @param {object} report Report @param {string|null} name Campaign @param {number} i Selected action @returns {number|null} Three-month sum */
export function campaignTotal(report,name,i){
 const h=report.history;
 if(!Array.isArray(h?.ranking))return null;
 const row=h.ranking.find(x=>x.name===name);
 const totals=report.actions.map(a=>h.actions?.[a.name]);
 totals.push(h.regions&&['US','UK','AU'].every(k=>Number.isFinite(h.regions[k]))?0:null);
 const values=totals.map((v,k)=>Number.isFinite(v)?row?row.values[k]:0:null);
 return i<0?values.every(Number.isFinite)?values.reduce((a,b)=>a+b,0):null:values[i];
}
