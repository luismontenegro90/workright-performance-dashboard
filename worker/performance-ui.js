const h = react.createElement;
const performanceTabs = [
 ["traffic", "Website Traffic"],
 ["search", "Search Queries"],
 ["markets", "Visits by Market"],
 ["forms", "Form Submissions"]
];
const performanceNumber = new Intl.NumberFormat("en-US");
const performancePercent = new Intl.NumberFormat("en-US",{style:"percent",maximumFractionDigits:1});
const asCount = value => Number.isFinite(value)?performanceNumber.format(value):"—";
const asRate = value => Number.isFinite(value)?performancePercent.format(value):"—";
const changeFrom = (now,previous) => previous>0&&Number.isFinite(now)?asRate((now-previous)/previous):null;

function PerformanceTabs({current,onSelect}) {
 function onKey(event,index) {
   const last=performanceTabs.length-1;
   const next={ArrowRight:(index+1)%(last+1),ArrowLeft:(index+last)%(last+1),Home:0,End:last}[event.key];
   if(next===undefined)return;
   event.preventDefault();
   const [id]=performanceTabs[next];
   onSelect(id);
   document.getElementById("wr-performance-tab-"+id)?.focus();
 }
 return h("div",{className:"wr-performance-tabs",role:"tablist","aria-label":"Performance reports"},
   performanceTabs.map(([id,label],index)=>h("button",{key:id,type:"button",id:"wr-performance-tab-"+id,
     role:"tab","aria-selected":current===id,"aria-controls":"wr-performance-panel-"+id,tabIndex:current===id?0:-1,
     onClick:()=>onSelect(id),onKeyDown:event=>onKey(event,index)},label)));
}

function validPerformanceRange(range,allowToday=false) {
 const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Los_Angeles"}).format(new Date());
 return Boolean(range?.start&&range?.end&&range.start<=range.end&&(range.end<today||allowToday&&range.end===today)&&
   Date.parse(range.end)-Date.parse(range.start)<=365*86400000&&range.period!=="H");
}

function usePerformanceReport(view,range,settings,connected) {
 const hourly=view==="search"&&range?.period==="H";
 const key=hourly?new URLSearchParams({view,period:"H",...settings}).toString():
   validPerformanceRange(range,view==="forms")?new URLSearchParams({view,start:range.start,end:range.end,...settings}).toString():null;
 const [state,setState]=react.useState(null);
 const [retry,setRetry]=react.useState(0);
 react.useEffect(()=>{
   if(!connected||!key)return;
   const controller=new AbortController();
   let timer;
   async function refresh(){
     try {
       const response=await fetch("/api/performance?"+key,{signal:controller.signal});
       const data=await response.json();
       if(!response.ok)throw Error(data.error||"This report could not be loaded.");
       if(!controller.signal.aborted)setState({key,data});
     }catch(error){
       if(!controller.signal.aborted)setState({key,data:{status:"error",reason:error.message}});
     }
   }
   refresh();
   if(hourly)timer=setInterval(()=>{if(document.visibilityState==="visible")refresh();},300000);
   return ()=>{controller.abort();clearInterval(timer);};
 },[key,retry,connected,hourly]);
 if(!connected)return {data:{status:"pending",reason:"Open the connected WorkRight dashboard to view this report."}};
 if(!range)return {data:{status:"loading"}};
 if(!key)return {data:{status:"pending",reason:view==="forms"?"Choose a date range of up to 366 days.":"Choose a completed historical period of up to 366 days."}};
 return {data:state?.key===key?state.data:{status:"loading"},retry:()=>{setState(null);setRetry(value=>value+1);}};
}

function PerformanceTable({columns,rows,caption}) {
 return h("div",{className:"wr-performance-table",tabIndex:0,role:"region","aria-label":caption},
   h("table",null,h("caption",null,caption),
     h("thead",null,h("tr",null,columns.map(title=>h("th",{key:title,scope:"col"},title)))),
     h("tbody",null,rows.map((row,rowIndex)=>h("tr",{key:rowIndex},
       row.map((value,index)=>h(index===0?"th":"td",index===0?{key:index,scope:"row"}:{key:index},value)))))));
}

function PerformanceStat({label,value,detail}) {
 return h("div",{className:"wr-performance-stat"},
   h("span",null,label),h("strong",null,value),detail&&h("small",null,detail));
}

function PerformanceSelect({label,value,items,onChange}) {
 return h("label",{className:"wr-performance-select"},label,
   h("select",{value,onChange:event=>onChange(event.target.value)},
     items.map(([id,name])=>h("option",{key:id,value:id},name))));
}

function PerformanceNotice({status,reason,retry}) {
 return h("div",{className:"wr-performance-notice","data-status":status,role:"status"},
   h("p",null,reason||(status==="loading"?"Loading report…":"Measurement pending.")),
   status==="error"&&retry&&h("button",{type:"button",onClick:retry},"Try again"));
}

function SummaryPerformance({data}) {
 const {current,comparison}=data;
 const label=comparison.submits>0&&Number.isFinite(current.submits)?"Commercial form submits":"Visits";
 const [selected,prior]=label==="Visits"?[current.sessions,comparison.sessions]:[current.submits,comparison.submits];
 const direction=selected>prior?"increased":"decreased";
 const sentence=selected===prior
   ? `${label} stayed at ${asCount(selected)}.`
   : prior>0
     ? `${label} ${direction} by ${asRate(Math.abs(selected-prior)/prior)} (${asCount(prior)} to ${asCount(selected)}).`
     : `The selected period recorded ${asCount(selected)} ${label.toLowerCase()}.`;
 return h(react.Fragment,null,h("p",{className:"wr-performance-insight"},sentence),
   h("div",{className:"wr-performance-stats"},
     h(PerformanceStat,{label:"Visits",value:asCount(current.sessions),detail:"Previous period: "+asCount(comparison.sessions)}),
     h(PerformanceStat,{label:"Commercial form submits",value:asCount(current.submits),
       detail:current.submits===null?"Measurement pending":comparison.submits===null?"No comparable prior coverage":"Previous period: "+asCount(comparison.submits)}),
     h(PerformanceStat,{label:"Visits with a submit",value:asRate(current.rate),detail:current.rate===null?"Verified session rate pending":asCount(current.sessionsWithSubmit)+" distinct visits"})),
   current.partial&&h("p",{className:"wr-performance-footnote"},"Submit coverage is partial. Counts include verified forms only."),
   current.coverageFrom&&h("p",{className:"wr-performance-footnote"},"Commercial measurement from "+current.coverageFrom+" · Previous period "+data.comparisonRange.start+" to "+data.comparisonRange.end+"."));
}

function JourneyPerformance({data}) {
 const overall=data.steps[0].users;
 return h(react.Fragment,null,
   h("ol",{className:"wr-performance-funnel","aria-label":"Journey steps"},data.steps.map(step=>
     h("li",{key:step.label},
       h("div",null,h("span",null,step.label),h("strong",null,asCount(step.users))),
       h("div",{className:"wr-performance-bar","aria-hidden":"true"},h("i",{style:{width:(overall?100*step.users/overall:0)+"%"}}))))),
   h(PerformanceTable,{caption:"Journey by step",columns:["Step","People","Advanced from previous step","Did not advance"],
     rows:data.steps.map((step,index)=>[step.label,asCount(step.users),asRate(step.advanceRate),
       index===0?"—":asCount(data.steps[index-1].users-step.users)])}),
   h("p",{className:"wr-performance-footnote"},"Ordered activity within one GA4 session · Data from "+data.coveredStart+"."));
}

function MarketsPerformance({data}) {
 return h(react.Fragment,null,
   h(PerformanceTable,{caption:"Sessions by entry market",columns:["Entry market","Visits","Previous period","Change","Top entry pages"],
     rows:data.rows.map(row=>[row.market,asCount(row.sessions),asCount(row.previousSessions),
       changeFrom(row.sessions,row.previousSessions)??"—",row.pages.length?h("details",null,h("summary",null,"View pages"),
         h("ul",null,row.pages.map((page,index)=>h("li",{key:index},page.page+" · "+asCount(page.sessions))))):"—"])}),
   h("p",{className:"wr-performance-footnote"},"GA4 total: "+asCount(data.sessions)+" visits. Market reflects the page where the visit started."),
   (data.difference!==0||data.previousDifference!==0)&&h("p",{className:"wr-performance-footnote"},
     "The page breakdown differs from the GA4 total by "+asCount(data.difference)+" visits in this period and "+asCount(data.previousDifference)+" in the comparison period."));
}

function AttributionPerformance({data}) {
 return h(react.Fragment,null,
   h("p",{className:"wr-performance-insight"},asCount(data.submits)+" commercial form submits in the covered period."),
   data.rows.length?h(PerformanceTable,{caption:"Submit attribution",columns:["Session attribution","Submits"],
     rows:data.rows.map(row=>[row.label||"(not set)",asCount(row.submits)])}):h("p",null,"No submits reported for this selection."),
   h("p",{className:"wr-performance-footnote"},"Measurement from "+data.from+". "+(data.partial?"Coverage is partial. ":"")+"Attribution uses the session that recorded the submit."));
}

function FormSubmissionsPerformance({data}) {
 const {browser,outcomes,commercial}=data;
 return h(react.Fragment,null,
   h("div",{className:"wr-performance-stats"},
     h(PerformanceStat,{label:"GA4 browser submission events",value:asCount(browser.count),detail:browser.event})),
   h("p",{className:"wr-performance-footnote"},
     "This count reflects browser activity. A browser event and a confirmed outcome may reflect the same submission."),
   h(PerformanceTable,{caption:"Confirmed Webflow form outcomes",
     columns:["Outcome","GA4 event","Events","Tracking since"],
     rows:outcomes.map(row=>[row.label,row.event,row.count===null?"Outside coverage":asCount(row.count),row.from])}),
   h("p",{className:"wr-performance-footnote"},"Each outcome fires when the tracked Webflow form displays its success state."),
   h(PerformanceTable,{caption:"Commercial Marketo attempts",
     columns:["Form","Market","Attempts","Tracking since"],
     rows:commercial.rows.map(row=>[row.label,row.market,asCount(row.count),row.from??"Pending verification"])}),
   h("p",{className:"wr-performance-footnote"},"A Marketo attempt counts when onSubmit fires, before Marketo reports the result."),
   commercial.status!=="ready"&&h("p",{role:"status"},commercial.status==="pending"
     ?"Verified commercial tracking is unavailable for these dates."
     :"GA4 could not return the verified commercial counts."));
}

function SearchPerformance({data}) {
 const [rowLimit,setRowLimit]=react.useState("20");
 const hourly=data.period==="H";
 const timeLabel=new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",month:"short",day:"numeric",
   hour:"numeric",minute:"2-digit",timeZoneName:"short"});
 const labelTime=value=>timeLabel.format(new Date(value));
 const totals=data.totals??{};
 const columns=["Clicks","Impressions","CTR","Average position"];
 return h(react.Fragment,null,
   h("div",{className:"wr-performance-stats"},[
     [columns[0],asCount(totals.clicks)],[columns[1],asCount(totals.impressions)],
     [columns[2],asRate(totals.ctr)],[columns[3],totals.position?.toFixed(1)??"—"]
   ].map(([label,value])=>h(PerformanceStat,{key:label,label,value}))),
   hourly&&h("p",{className:"wr-performance-footnote"},"Last 24 hours with available Search Console data · "+labelTime(data.windowStart)+" to "+labelTime(data.windowEnd)+". Latest reported hour starts at "+labelTime(data.latestHour)+". Recent data can change as it is processed."),
   hourly&&!data.totals&&h("p",{role:"status"},"Search Console has not returned any hourly rows for this selection."),
   hourly&&h("details",null,h("summary",null,"Hourly Search Console data"),
     h(PerformanceTable,{caption:"Google Search performance by hour",columns:["Hour",...columns,"Data status"],
       rows:data.hours.map(({time,partial,awaiting,metrics})=>[labelTime(time),asCount(metrics?.clicks),asCount(metrics?.impressions),
         asRate(metrics?.ctr),metrics?.position?.toFixed(1)??"—",metrics?(partial?"Preliminary":"Reported"):awaiting?"Awaiting data":"No row reported"])})),
   data.rows.length>5&&h(PerformanceSelect,{label:"Queries to show",value:rowLimit,onChange:setRowLimit,
     items:[["5","5"],["10","10"],["20","20"],["all","All available"]]}),
   data.rows.length?h(PerformanceTable,{caption:"Approved Google Search queries",columns:["Query",...columns,"Top page"],
     rows:(rowLimit==="all"?data.rows:data.rows.slice(0,Number(rowLimit))).map(row=>[row.query,asCount(row.clicks),asCount(row.impressions),asRate(row.ctr),row.position?.toFixed(1)??"—",row.page??"—"])}):
     h("p",null,data.reviewPending?"Query terms are pending publication review.":"No approved query rows were reported for this selection."),
   h("p",{className:"wr-performance-footnote"},hourly
     ?"Totals use available hourly rows and include traffic beyond the approved queries."
     :"Final Google Search data through "+data.availableThrough+". Totals include traffic beyond the published query rows."));
}

function PerformancePanel({tab,range,connected}) {
 const [group,setGroup]=react.useState("channel");
 const [market,setMarket]=react.useState("all");
 const [country,setCountry]=react.useState("all");
 const [form,setForm]=react.useState("3481:US");
 const [searchPeriod,setSearchPeriod]=react.useState(null);
 const [customDates,setCustomDates]=react.useState(()=>periodDates("F"));
 const view=tab;
 const activeSearchPeriod=searchPeriod??(range?.period==="H"?"H":"selected");
 const useWebsiteDates=validPerformanceRange(range);
 let reportRange=range;
 if(view==="search") {
   if(activeSearchPeriod==="H")reportRange={period:"H"};
   else if(activeSearchPeriod!=="selected"||!useWebsiteDates) {
     const today=localDay();
     const [yesterday]=periodDates("E",null,today);
     let dates;
     if(activeSearchPeriod==="custom")dates=customDates;
     else if(/^days-/.test(activeSearchPeriod)){
       const days=Number(activeSearchPeriod.slice(5));
       dates=[iso$1(Date.parse(today)-days*dayMs),yesterday];
     } else {
       dates=periodDates(activeSearchPeriod==="selected"?"F":activeSearchPeriod,null,today);
       if(dates[1]===today)dates=[dates[0],yesterday];
     }
     reportRange={start:dates[0],end:dates[1]};
   }
 }
 const settings=view==="search"?{country}:view==="attribution"?{group,market}:view==="journey"?{form}:{};
 const {data,retry}=usePerformanceReport(view,reportRange,settings,connected);
 const title=performanceTabs.find(([id])=>id===tab)[1];
 const content={summary:SummaryPerformance,journey:JourneyPerformance,markets:MarketsPerformance,forms:FormSubmissionsPerformance,
   attribution:AttributionPerformance,search:SearchPerformance}[view];
 return h("section",{className:"wr-performance-panel",role:"tabpanel",id:"wr-performance-panel-"+tab,
   "aria-labelledby":"wr-performance-tab-"+tab,"aria-busy":data.status==="loading"},
   h("header",{className:"wr-performance-heading"},
     h("h1",null,title),
     reportRange?.start&&reportRange?.end&&h("p",null,reportRange.start+" to "+reportRange.end+" · Pacific time"),
     data.updatedAt&&h("p",null,"Last checked "+new Date(data.updatedAt).toLocaleString("en-US",{timeZone:"America/Los_Angeles"})+" PT")),
   view==="attribution"&&h("div",{className:"wr-performance-controls"},
     h(PerformanceSelect,{label:"Group by",value:group,onChange:setGroup,
       items:[["channel","Channel"],["source","Source / medium"],["campaign","Campaign"],["landing","Entry page"]]}),
     h(PerformanceSelect,{label:"Form market",value:market,onChange:setMarket,
       items:[["all","All covered markets"],["US","US"],["UK","UK"],["AU","AU"],["Shared","Shared"]]})),
   view==="search"&&h("div",{className:"wr-performance-controls"},
     h(PerformanceSelect,{label:"Search period",value:activeSearchPeriod,onChange:setSearchPeriod,
       items:[["selected",useWebsiteDates?"Selected website dates":"Website dates (last 28 days)"],["H","Last 24 Hours"],
         ["E","Yesterday"],["W","Last 7 Days"],["F","Last 28 Days"],["days-30","Last 30 Days"],
         ["days-90","Last 90 Days"],["days-180","Last 180 Days"],["days-365","Last 365 Days"],
         ["M","Month to Date"],["P","Previous Month"],["Y","Year to Date"],["L","Last 12 Complete Months"],["custom","Custom Dates"]]}),
     activeSearchPeriod==="custom"&&["Start date","End date"].map((label,index)=>
       h("label",{key:label},label,h("input",{type:"date",value:customDates[index],max:periodDates("E")[0],
         onChange:event=>{const next=[...customDates];next[index]=event.target.value;setCustomDates(next);}}))),
     h(PerformanceSelect,{label:"Searcher country",value:country,onChange:setCountry,
       items:[["all","All countries"],["usa","United States"],["gbr","United Kingdom"],["aus","Australia"]]})),
   view==="journey"&&h(PerformanceSelect,{label:"Commercial form",value:form,onChange:setForm,
     items:(data.forms||[{id:"3481",market:"US",label:"Get Started US"}]).map(item=>[item.id+":"+item.market,item.label])}),
   data.status==="ready"?h(content,{data}):h(PerformanceNotice,{status:data.status,reason:data.reason,retry}));
}
