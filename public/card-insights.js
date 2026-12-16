const num=n=>n.toLocaleString('en-US',{maximumFractionDigits:1});
const pct=x=>num(x*100)+'%';
const valid=Number.isFinite;
const sum=a=>a.reduce((n,x)=>n+x,0);
const mean=a=>sum(a)/a.length;
const days=r=>1+(Date.parse(r.end)-Date.parse(r.start))/86400000;
const fit=y=>{
  const center=(y.length-1)/2,avg=mean(y);
  const xx=sum(y.map((_,i)=>(i-center)**2));
  const slope=sum(y.map((v,i)=>(v-avg)*(i-center)))/xx;
  const variance=sum(y.map(v=>(v-avg)**2));
  return {next:avg+slope*(y.length-center),r2:variance?slope*slope*xx/variance:0};
};
/** @param {number[]} series Complete daily counts. @returns {number|null} Next seven-day daily mean, when supported. */
export function forecast(series){
  if(series.length<56||series.some(v=>!valid(v)||v<0))return null;
  const daily=series.slice(-84),weeks=[];
  for(let i=daily.length;i>=7;i-=7)weeks.unshift(mean(daily.slice(i-7,i)));
  if(Math.min(...weeks)*7<30||Math.max(...daily)>5*mean(daily))return null;
  const errors=[],naive=[];
  for(let i=weeks.length-3;i<weeks.length;i++){
    const prediction=fit(weeks.slice(0,i)).next;
    errors.push(Math.abs(weeks[i]-prediction));
    naive.push(Math.abs(weeks[i]-weeks[i-1]));
  }
  const {r2,next}=fit(weeks);
  if(r2<.65||next<0||sum(errors)>=sum(naive)||sum(errors)>.2*sum(weeks.slice(-3)))return null;
  return next;
}
/** @param {object} r Report. @param {Array} data Chart values. @param {string} label Unit. @returns {string} Historical signal or qualified estimate. */
export function trend(r,data,label){
  const unit=label.toLowerCase(),values=data.map(row=>row[1]),known=data.filter(row=>valid(row[1]));
  if(!known.length)return 'No measured '+unit+' in this window. Check the coverage dates before comparing.';
  if(r.stale||r.refreshFailed||r.errors?.ga4||r.covered===false||r.start<'2026-03-06'||(unit==='attempts'&&r.start<r.firstFullDay)||known.length!==data.length)
    return 'Coverage is incomplete or saved. Review Data Health before interpreting changes.';
  const high=Math.max(...values);
  if(!high)return 'No '+unit+' recorded in the observed window. Check tracking before drawing conclusions.';
  const daily=days(r)===values.length;
  if(!daily)return 'The largest plotted count was '+num(high)+' '+unit+'. Check the length of the first and last intervals before comparing.';
  const prediction=forecast(values);
  if(prediction!==null)return 'After '+r.end+', the next 7 days could average about '+num(Math.round(prediction))+' '+unit+' per day. The last 7 averaged '+num(mean(values.slice(-7)))+'.';
  if(values.length<2)return 'Select a longer period to see how daily '+unit+' vary.';
  const sorted=[...values].sort((a,b)=>a-b),mid=sorted.length>>1;
  const median=sorted.length%2?sorted[mid]:mean(sorted.slice(mid-1,mid+1));
  if(high===sorted[0])return 'Daily '+unit+' held steady at '+num(high)+' throughout this window.';
  const note=r.campaignNotes?.find(v=>v.date===data[values.indexOf(high)][0]);
  if(high>3*median&&note&&['visitors','visits','pageviews','sessions'].includes(unit))return 'The peak on '+note.date+' ('+num(high)+' '+unit+') coincided with '+note.name+'. The daily median was '+num(median)+'.';
  if(high>3*median)return 'Peak of '+num(high)+' on '+data[values.indexOf(high)][0]+' vs. a daily median of '+num(median)+'. Check campaign timing before extrapolating.';
  if(values.length>=14){
    const latest=mean(values.slice(-7)),previous=mean(values.slice(-14,-7));
    return 'Daily '+unit+' averaged '+num(latest)+' in the last 7 selected days vs. '+num(previous)+' in the preceding 7.';
  }
  return 'Daily '+unit+' ranged from '+num(sorted[0])+' to '+num(high)+' with a median of '+num(median)+'.';
}
/** @param {Array} pairs Labels and counts. @param {string} unit Metric. @param {boolean} share Mutually exclusive rows. @returns {string} Ranked summary. */
export function leader(pairs,unit='visits',share=false){
  const values=pairs.filter(([k,n])=>k&&valid(n)&&n>=0).sort((a,b)=>b[1]-a[1]);
  if(!values.length)return 'No measured rows for this selection. Try a wider reporting window.';
  const [name,n]=values[0];
  if(!n)return 'No '+unit+' recorded in the measured rows. Check coverage before comparing.';
  const ties=values.filter(x=>x[1]===n).length;
  if(ties>1)return (ties<=3?values.slice(0,ties).map(v=>v[0]).join(' and '):ties+' rows')+' share the highest count ('+num(n)+' each).';
  const tail=share&&values.length>1?' ('+pct(n/sum(values.map(x=>x[1])))+' of listed '+unit+')':'';
  return name+' recorded '+num(n)+' '+(n===1?unit.replace(/s$/,''):unit)+tail+(values.length>1?', ahead of '+values[1][0]+' ('+num(values[1][1])+').':'.');
}
/** @param {object} r Report. @param {number} n Attempts. @returns {string} Coverage-aware regional readout. */
export function attempt(r,n){
  if(!valid(n)||r.end<r.trackingStart)return 'No verified count. Select dates from '+r.firstFullDay+' onward.';
  const fullDays=Math.max(0,days({...r,start:r.firstFullDay}));
  if(r.start<r.firstFullDay)return 'Only '+fullDays+' of '+days(r)+' days had full tracking. Avoid a full-period comparison.';
  if(!n)return 'No measured attempts. Check form traffic and tracking before inferring demand.';
  return num(n)+' recorded over '+days(r)+' days. Confirm accepted requests separately in Marketo.';
}
