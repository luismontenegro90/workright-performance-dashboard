// Audited snapshot from GA4, WorkRight hosts, Pacific time. Missing hourly rows stay null.
const email={date:'2026-11-24',name:'i9-audit-guide-eblast2',sessions:1167,total:1299,engaged:39,landing:1158,source:'hre / email',path:'/audit-readiness-guide',hours:Array.from({length:24},(_,i)=>[1,1110,26,2,4,4,3,4,3,1,11][i-6]??null)};

/** @param {object} report Selected GA4 view. @param {Function} fetchCampaigns Scoped rows for candidate dates. @returns {Promise<Array>} Dated campaign context. */
export async function campaignSpikes(report,fetchCampaigns){
 const notes=[];
 if(report.start<=email.date&&email.date<=report.end)notes.push({...email,baseline:true});
 const days=report.daily.filter(d=>d.sessions>0);
 const values=days.map(d=>d.sessions).sort((a,b)=>a-b),n=values.length;
 if(n<7)return notes;
 const median=(values[(n-1)>>1]+values[n>>1])/2;
 const peaks=days.filter(d=>d.date!==email.date&&d.sessions>3*median);
 if(!peaks.length)return notes;
 const rows=await fetchCampaigns(peaks.map(d=>d.date));
 for(const {date,sessions:total} of peaks){
  const top=rows.filter(row=>row.date===date&&row.name&&row.sessions>total/2&&row.sessions<=total);
  if(top.length===1)notes.push({...top[0],total});
 }
 return notes.sort((a,b)=>a.date.localeCompare(b.date));
}
