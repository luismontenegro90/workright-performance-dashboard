const rules={minCount:30,change:0.20,majority:0.50,engagement:0.20};
const days=r=>1+(Date.parse(r.end)-Date.parse(r.start))/86400000;
const num=n=>n.toLocaleString('en-US',{maximumFractionDigits:1});
const pct=x=>num(100*x)+'%';
const available=r=>r&&!r.errors?.ga4&&r.start>='2026-03-06'&&r.current&&r.covered!==false;
const searchOK=r=>r&&!r.errors?.gsc&&r.nonBranded?.complete!==false&&r.gscFrom===r.start&&r.gscThrough===r.end;
const measured=r=>available(r)&&r.start>=r.firstFullDay&&Number.isFinite(r.getStarted?.count);
const namedMonth=d=>new Date(d).toLocaleDateString('en-US',{month:'short',year:'numeric',timeZone:'UTC'});
function change(a,b,A,B,label,unique=false,search=false){
 const valid=search?searchOK:available;
 if(A.errors?.[search?'gsc':'ga4'])return label+' are unavailable for this period.';
 if(!valid(A))return search?'Trends use finalized search data for the entire period.':'Trends require a full period of GA4 data.';
 if(!Number.isFinite(a))return 'No measured value is available.';
 if(!B)return ({'Unique visitors':'Each visitor is counted once across the selected dates.','Visits':'A visitor can make several visits to the website.','Pageviews':'Pageviews include repeat views of the same page.','AI assistant visits':'These visits came from recognized AI assistants.','Non-branded clicks':'These clicks came from reported searches without brand terms.'})[label];
 if(!valid(B)||!Number.isFinite(b))return 'Trends require two fully measured periods.';
 const unequal=days(A)!==days(B);
 if(unique&&unequal)return 'Choose equal periods to compare unique visitors.';

 const x=unequal?a/days(A):a,y=unequal?b/days(B):b;
 if(!b)return !a?label+' were zero in both periods.':label+' reached '+num(a)+' from a zero baseline.';
 if(Math.min(a,b)<rules.minCount)return label+' totaled '+num(a)+' versus '+num(b)+' across the two periods, too few for a trend.';
 if(unequal)label='The daily average for '+(label.startsWith('AI')?label:label.toLowerCase());
 if(x===y)return label+(unequal?' was':' were')+' unchanged.';
 const diff=Math.abs(x-y)/y;
 return label+' '+(x>y?'rose':'fell')+' by '+(diff<0.001?'less than 0.1%':pct(diff))+' versus the comparison period.';
}

/**
 * Build a descriptive overview from independent GA4 and Search Console aggregates.
 * @param {object} A Selected window.
 * @param {object|null} B Comparison window.
 * @returns {object} Display copy and rule thresholds, without modifying cached reports.
 */
export function insights(A,B){
 const out={rules,highlights:[],baseline:{}};
 for(const [key,label] of Object.entries({users:'Unique visitors',sessions:'Visits',views:'Pageviews',ai:'AI assistant visits',search:'Non-branded clicks'})){
   const read=r=>key==='ai'?r?.ai?.current:key==='search'?r?.nonBranded?.current:r?.current?.[key];
   const a=read(A),b=read(B);
   out[key]=change(a,b,A,B,label,key==='users',key==='search');
   if(key==='search'){
     const h=A.searchHistory;
     if(B&&h&&Number.isFinite(h.search)){
       const avg=h.search/3;
       out.baseline.search=namedMonth(h.start)+' – '+namedMonth(h.end)+' · '+num(avg)+' clicks/month · '+(h.search/days(h)).toFixed(2)+' per day';
     }else if(B)out.baseline.search='Three-month average unavailable · Check finalized Search Console coverage.';
     continue;
   }
   const h=A.history;
   if(B&&available(A)&&h&&Number.isFinite(h[key])&&Number.isFinite(a)){
     const month=A.start.endsWith('-01')&&A.start.slice(0,7)===A.end.slice(0,7)&&new Date(Date.parse(A.end)+86400000).getUTCDate()===1;
     const perDay=!month&&key!=='users';
     const base=h[key]/(perDay?days(h):3),observed=perDay?a/days(A):a;
     const compare=(month||perDay)&&a>=rules.minCount&&h[key]>=3*rules.minCount&&base>0;
     out.baseline[key]=namedMonth(h.start)+' – '+namedMonth(h.end)+' · '+num(base)+(perDay?' per day':' monthly average')+(compare&&Math.abs(observed-base)>=base*0.001?' · '+pct(Math.abs(observed-base)/base)+(observed>base?' above':' below'):'');
   }
 }
 if(!available(A)){
   out.highlights.push('See Data Health for the dates reported by GA4.');
   return out;
 }
 const {sessions:n,engaged}=A.current,lead=A.topCampaigns?.[0];
 const trafficReady=n>=rules.minCount;
 const comparable=available(B)&&trafficReady&&B.current.sessions>=rules.minCount;
 const delta=comparable?(n/days(A))/(B.current.sessions/days(B))-1:null;
 if(comparable&&Math.abs(delta)>rules.change+1e-10)out.highlights.push(out.sessions);
 if(trafficReady&&lead&&lead.current<=n&&lead.current/n>rules.majority&&lead.name!=='Withheld')
   out.highlights.push(lead.name+' accounted for '+pct(lead.current/n)+' of all visits.');
 if(trafficReady&&Number.isFinite(engaged)&&engaged/n<rules.engagement)
   out.highlights.push('Only '+pct(engaged/n)+' of visits were engaged. Review traffic sources.');
 if(!measured(A))out.highlights.push('Get Started tracking does not cover the full period. Avoid comparing submission rates.');
 else if(measured(B)&&delta>rules.change+1e-10&&A.getStarted.count===0)
   out.highlights.unshift('Visits increased, but GA4 recorded no Get Started attempts. Check the form journey.');
 if(out.highlights.length>3)out.highlights.splice(out.highlights.indexOf(out.sessions),1);
 if(!out.highlights.length)out.highlights.push('No traffic alerts met the review thresholds for these dates.');
 out.highlights=out.highlights.slice(0,3);
 return out;
}
