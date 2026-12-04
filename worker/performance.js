const submitEvent = "commercial_form_submit";
const journeySteps = [
 ["session_start", "Arrived on the website"],
 ["commercial_form_view", "Saw the commercial form"],
 ["commercial_form_start", "Started the form"],
 [submitEvent, "Submitted the form"]
];
const entryMarkets = ["US", "UK", "AU", "Shared", "Unknown"];
const attributionFields = {
 channel: ["sessionDefaultChannelGroup"],
 source: ["sessionSource", "sessionMedium"],
 campaign: ["sessionCampaignName"],
 landing: ["landingPage"]
};
const searchProperty = "https://www.fragomenworkright.com/";
const wholeDay = 86400000;
const wholeHour = 3600000;
const verifiedPilot = { id:"3481", market:"US", label:"Get Started US" };
const performanceViews = new Set(["summary", "journey", "attribution", "search", "markets", "forms"]);
const browserSubmitEvent = "form_submit";
const formOutcomes = [
 {event:"form_submit_newsletter", label:"Newsletter signup", from:"2026-11-25"},
 {event:"form_submit_webinar_signup", label:"Webinar registration", from:"2026-11-25"},
 {event:"guide_request_success", label:"Audit Readiness Guide request", from:"2026-11-26"}
];

function validDay(day) {
 return typeof day==="string" && /^\d{4}-\d{2}-\d{2}$/.test(day) &&
   Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0,10)===day;
}

function performanceCriteria(params) {
 const view=params.get("view"), startDate=params.get("start"), endDate=params.get("end");
 const now=new Date(), today=pacificDay(now);
 const period=params.get("period");
 const group=params.get("group")||"channel", market=params.get("market")||"all";
 const form=params.get("form")||"3481:US", country=params.get("country")||"all";
 if(!["all","usa","gbr","aus"].includes(country))invalid();
 if(period!==null) {
   if(view!=="search"||period!=="H")invalid();
   const asOfHour=Math.floor(now.getTime()/wholeHour)*wholeHour;
   const startDate=new Date(Date.parse(today)-2*wholeDay).toISOString().slice(0,10);
   return {view,country,period,asOfHour,startDate,endDate:today};
 }
 if(!performanceViews.has(view)||!validDay(startDate)||!validDay(endDate)||startDate>endDate||
    (view==="forms"?endDate>today:endDate>=today)||Date.parse(endDate)-Date.parse(startDate)>365*wholeDay||
    !Object.hasOwn(attributionFields,group)||!["all",...entryMarkets].includes(market)||
    !/^[a-z0-9_-]{1,60}:(US|UK|AU|Shared)$/i.test(form))invalid();
 return {view,startDate,endDate,group,market,form,country,period:"C",conditions:[]};
}

function priorRange(ctx) {
 const span=Date.parse(ctx.endDate)-Date.parse(ctx.startDate)+wholeDay;
 const before=date=>new Date(Date.parse(date)-span).toISOString().slice(0,10);
 return {...ctx,startDate:before(ctx.startDate),endDate:before(ctx.endDate)};
}

function configuredForms(env) {
 const verified=JSON.parse(env.COMMERCIAL_FORM_COVERAGE||"[]");
 if(!Array.isArray(verified))throw Error("Invalid coverage catalogue.");
 const catalogue=new Map([[verifiedPilot.id+":"+verifiedPilot.market,{...verifiedPilot,from:null}]]);
 for(const item of verified) {
   if(!item||typeof item.id!=="string"||!/^[a-z0-9_-]{1,60}$/i.test(item.id)||
     !entryMarkets.slice(0,-1).includes(item.market)||!validDay(item.from)||
     typeof item.label!=="string"||!item.label.length||item.label.length>90)throw Error("Invalid coverage entry.");
   catalogue.set(item.id+":"+item.market,{id:item.id,market:item.market,label:item.label,from:item.from});
 }
 return [...catalogue.values()];
}

function coverage(ctx,forms) {
 const active=forms.filter(form=>form.from&&form.from<=ctx.endDate);
 const from=active.length?active.map(form=>form.from).sort()[0]:null;
 return {active,from,partial:active.length>0&&
   (active.length!==forms.length||active.some(form=>form.from>ctx.startDate)||
    ["US","UK","AU"].some(market=>!active.some(form=>form.market===market)))};
}

const exact=(fieldName,value)=>({filter:{fieldName,stringFilter:{matchType:"EXACT",value,caseSensitive:true}}});
const dateOnOrAfter=day=>({filter:{fieldName:"date",numericFilter:{operation:"GREATER_THAN_OR_EQUAL",
 value:{int64Value:day.replaceAll("-","")}}}});

function submitFilter(ctx,forms) {
 const eligible=forms.map(form=>({
   andGroup:{expressions:[
     exact("customEvent:form_id",form.id),exact("customEvent:site_market",form.market),dateOnOrAfter(form.from)
   ]}
 }));
 return {...ctx,conditions:[exact("eventName",submitEvent),{orGroup:{expressions:eligible}}]};
}

async function checkedReport(env,ctx,dimensions,metrics,options) {
 const result=await query(await accessToken(env),ctx,dimensions,metrics,options);
 if(result.restricted)throw Error("GA4 withheld or grouped rows for this report.");
 return result;
}

async function performanceFormSubmissions(ctx,env,forms) {
 const tracked=formOutcomes.filter(form=>form.from<=ctx.endDate);
 const conditions=[{orGroup:{expressions:[
   exact("eventName",browserSubmitEvent),
   ...tracked.map(form=>({andGroup:{expressions:[exact("eventName",form.event),dateOnOrAfter(form.from)]}}))
 ]}}];
 const active=coverage(ctx,forms).active;
 const commercialReport=active.length
   ?checkedReport(env,submitFilter(ctx,active),["customEvent:form_id","customEvent:site_market"],["eventCount"],
      {limit:String(active.length)}).catch(()=>null)
   :null;
 const [events,commercial]=await Promise.all([
   checkedReport(env,{...ctx,conditions},["eventName"],["eventCount"]),
   commercialReport
 ]);
 const counts=new Map(events.rows.map(row=>[row.d[0],row.v[0]]));
 const completeCommercial=commercial&&commercial.total<=commercial.rows.length;
 const attempts=new Map((completeCommercial?commercial.rows:[]).map(row=>[row.d.join(":"),row.v[0]]));
 return {status:"ready",browser:{event:browserSubmitEvent,count:counts.get(browserSubmitEvent)??0},
   outcomes:formOutcomes.map(form=>({...form,count:form.from<=ctx.endDate?(counts.get(form.event)??0):null})),
   commercial:{
     status:active.length?(completeCommercial?"ready":"unavailable"):"pending",
     rows:forms.map(form=>({...form,count:completeCommercial&&form.from&&form.from<=ctx.endDate
       ?(attempts.get(form.id+":"+form.market)??0):null}))
   }};
}

async function performanceSummary(ctx,env,forms) {
 const previous=priorRange(ctx);
 async function period(current) {
   const known=coverage(current,forms);
   const all=await checkedReport(env,current,[],["sessions"]);
   const sessions=all.rows[0]?.v[0]??0;
   const metrics={sessions,submits:null,sessionsWithSubmit:null,rate:null,coverageFrom:known.from,partial:known.partial};
   if(!known.active.length)return metrics;
   const rateVerified=env.COMMERCIAL_SESSION_RATE_VERIFIED==="true"&&!known.partial;
   const submits=await checkedReport(env,submitFilter(current,known.active),[],rateVerified?["eventCount","sessions"]:["eventCount"]);
   metrics.submits=submits.rows[0]?.v[0]??0;
   // Enable rates only after the event-filtered sessions metric reconciles with production QA.
   if(rateVerified) {
     const sessionsWithSubmit=submits.rows[0]?.v[1]??0;
     if(sessionsWithSubmit>sessions||sessionsWithSubmit>metrics.submits)throw Error("Session totals could not be reconciled.");
     metrics.sessionsWithSubmit=sessionsWithSubmit;
     metrics.rate=sessions?sessionsWithSubmit/sessions:null;
   }
   return metrics;
 }
 const currentForms=coverage(ctx,forms).active;
 const comparable=currentForms.length>0&&currentForms.every(form=>form.from<=previous.startDate);
 const [current,comparison]=await Promise.all([period(ctx),period(previous)]);
 if(!comparable) {
   comparison.submits=null;
   comparison.rate=null;
 }
 return {status:"ready",current,comparison,comparisonRange:{start:previous.startDate,end:previous.endDate},forms};
}

function marketForLanding(path) {
 const match=/^\/(us|uk|au)(?:\/|$)/i.exec(path);
 if(match)return match[1].toUpperCase();
 return path.startsWith("/")?"Shared":"Unknown";
}

function publicDimension(value) {
 if(typeof value!=="string"||/@|%40|[?&][^\s=]+=/i.test(value))return "Other";
 return value.slice(0,320);
}

async function performanceMarkets(ctx,env) {
 async function rows(range) {
   const report=await checkedReport(env,range,["landingPage"],["sessions"],{limit:"10000"});
   if(report.total>report.rows.length)throw Error("The page breakdown is incomplete.");
   return report.rows;
 }
 const [current,prior,total,previousTotal]=await Promise.all([
   rows(ctx),rows(priorRange(ctx)),checkedReport(env,ctx,[],["sessions"]),
   checkedReport(env,priorRange(ctx),[],["sessions"])
 ]);
 const summed=items=>items.reduce((sum,row)=>sum+row.v[0],0);
 const expected=total.rows[0]?.v[0]??0,prevExpected=previousTotal.rows[0]?.v[0]??0;
 return {status:"ready",sessions:expected,previousSessions:prevExpected,
   difference:expected-summed(current),previousDifference:prevExpected-summed(prior),rows:entryMarkets.map(market=>{
   const now=current.filter(row=>marketForLanding(row.d[0])===market);
   return {market,sessions:summed(now),previousSessions:summed(prior.filter(row=>marketForLanding(row.d[0])===market)),
     pages:now.sort((a,b)=>b.v[0]-a.v[0]).slice(0,8).map(row=>({page:publicDimension(row.d[0]),sessions:row.v[0]}))};
 })};
}

async function performanceAttribution(ctx,env,forms) {
 const scoped=forms.filter(form=>ctx.market==="all"||form.market===ctx.market);
 const {active,from,partial}=coverage(ctx,scoped);
 if(!active.length)return {status:"pending",reason:"No verified commercial form coverage for this market and period."};
 const dimensions=attributionFields[ctx.group], filtered=submitFilter(ctx,active);
 const [ranked,total]=await Promise.all([
   checkedReport(env,filtered,dimensions,["eventCount"],{limit:"25",orderBys:[{metric:{metricName:"eventCount"},desc:true}]}),
   checkedReport(env,filtered,[],["eventCount"])
 ]);
 return {status:"ready",from,partial:ctx.market==="all"?partial:
   active.length!==scoped.length||active.some(form=>form.from>ctx.startDate),submits:total.rows[0]?.v[0]??0,
   rows:ranked.rows.map(row=>({label:row.d.map(publicDimension).join(" / "),submits:row.v[0]}))};
}

function funnelSegment(name,steps,form) {
 return {name,userSegment:{userInclusionCriteria:{andSequenceGroups:[{
   sequenceScoping:"USER_CRITERIA_WITHIN_SAME_SESSION",
   userSequenceSteps:steps.map(([eventName])=>({
     segmentFilterExpression:{segmentEventFilter:{eventName,...(eventName==="session_start"?{}:{
       segmentParameterFilterExpression:{andGroup:{expressions:[
         ["form_id",form.id],["site_market",form.market]
       ].map(([eventParameterName,value])=>({
         segmentParameterFilter:{eventParameterName,stringFilter:{matchType:"EXACT",value,caseSensitive:true}}
       }))}}
     })}}
   }))
 }]}}};
}

async function performanceJourney(ctx,env,forms) {
 const form=forms.find(item=>item.id+":"+item.market===ctx.form);
 if(!form)invalid();
 if(!form.from||form.from>ctx.endDate)return {status:"pending",forms,reason:"Measurement for this form hasn’t been verified for this period."};
 const startDate=ctx.startDate<form.from?form.from:ctx.startDate;
 const token=await accessToken(env);
 const names=["Arrived","Viewed","Started","Submitted"];
 const body={
   dateRanges:[{startDate,endDate:ctx.endDate}],
   funnel:{isOpenFunnel:false,steps:[{
     name:"Arrival",filterExpression:{funnelEventFilter:{eventName:"session_start"}}
   }]},
   segments:names.map((name,index)=>funnelSegment(name,journeySteps.slice(0,index+1),form))
 };
 const response=await fetch("https://analyticsdata.googleapis.com/v1alpha/"+property+":runFunnelReport",{
   method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(body)
 });
 if(!response.ok)throw Error("GA4 funnel report unavailable.");
 const table=(await response.json()).funnelTable;
 const segmentIndex=table?.dimensionHeaders?.findIndex(item=>item.name==="segment")??-1;
 const userIndex=table?.metricHeaders?.findIndex(item=>item.name==="activeUsers")??-1;
 if(segmentIndex<0||userIndex<0||table.metadata?.subjectToThresholding||table.metadata?.samplingMetadatas?.length)throw Error("GA4 funnel counts unavailable.");
 const counts=new Map((table.rows||[]).map(row=>[
   row.dimensionValues[segmentIndex].value.replace(/^\d+\.\s+/,""),
   Number(row.metricValues[userIndex].value)
 ]));
 const users=names.map(name=>counts.get(name)??0);
 if(users.some((count,index)=>!Number.isInteger(count)||count<0||(index>0&&count>users[index-1])))throw Error("Inconsistent GA4 funnel counts.");
 return {status:"ready",forms,from:form.from,coveredStart:startDate,steps:journeySteps.map(([,label],index)=>({
   label,users:users[index],advanceRate:index&&users[index-1]?users[index]/users[index-1]:null
 }))};
}

async function searchReport(token,startDate,endDate,dimensions,filters,dataState="final") {
 const response=await fetch("https://www.googleapis.com/webmasters/v3/sites/"+encodeURIComponent(searchProperty)+"/searchAnalytics/query",{
   method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
   body:JSON.stringify({startDate,endDate,type:"web",dataState,dimensions,rowLimit:25000,
     ...(filters.length?{dimensionFilterGroups:[{filters}]}:{})})
 });
 if(!response.ok)throw Error("Search Console data unavailable.");
 const data=await response.json();
 return {rows:data.rows||[],metadata:data.metadata};
}

const searchMetrics=row=>({clicks:row?.clicks??0,impressions:row?.impressions??0,ctr:row?.ctr??null,position:row?.position??null});

function approvedSearchQueries(env) {
 const approved=JSON.parse(env.GSC_APPROVED_QUERIES||"[]");
 if(!Array.isArray(approved)||approved.some(term=>typeof term!=="string"))throw Error("Invalid Search Console publication list.");
 return new Set(approved);
}

function searchPage(raw) {
 if(typeof raw!=="string"||!raw.startsWith(searchProperty))return null;
 return publicDimension(new URL(raw).pathname);
}

function sumSearchMetrics(rows) {
 const clicks=rows.reduce((sum,row)=>sum+row.clicks,0);
 const impressions=rows.reduce((sum,row)=>sum+row.impressions,0);
 const position=impressions&&rows.every(row=>!row.impressions||Number.isFinite(row.position))
   ?rows.reduce((sum,row)=>sum+(row.position??0)*row.impressions,0)/impressions:null;
 return {clicks,impressions,ctr:impressions?clicks/impressions:null,position};
}

function searchHour(value) {
 if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}T\d{2}:00:00[+-]\d{2}:00$/.test(value))return NaN;
 return Date.parse(value);
}

function hourlySearchRows(ctx,rows) {
 return rows.map(row=>({...row,hour:searchHour(row.keys?.[0])}))
   .filter(row=>row.hour>=ctx.windowStart&&row.hour<ctx.windowEnd);
}

async function hourlySearch(ctx,token,filters,allow) {
 const propertyHours=await searchReport(token,ctx.startDate,ctx.endDate,["hour"],[],"hourly_all");
 const latest=propertyHours.rows.map(row=>searchHour(row.keys?.[0]))
   .filter(hour=>Number.isFinite(hour)&&hour<=ctx.asOfHour).sort((a,b)=>b-a)[0];
 if(latest===undefined)return {status:"pending",reason:"Search Console has not returned any recent hourly data."};
 const lastSlot=Math.min(latest+wholeHour,ctx.asOfHour);
 const windowEnd=lastSlot+wholeHour, windowStart=windowEnd-wholeDay;
 const scope={windowStart,windowEnd};
 const startDate=pacificDay(new Date(windowStart)), endDate=pacificDay(new Date(lastSlot));
 const report=dimensions=>searchReport(token,startDate,endDate,dimensions,filters,"hourly_all");
 const [aggregate,queries,pages]=await Promise.all([
   filters.length?report(["hour"]):propertyHours,allow.size?report(["hour","query"]):{rows:[]},
   allow.size?report(["hour","query","page"]):{rows:[]}
 ]);
 const metadata=[propertyHours.metadata,aggregate.metadata];
 const incomplete=Math.min(...metadata.map(data=>searchHour(data?.first_incomplete_hour??data?.firstIncompleteHour))
   .filter(Number.isFinite));
 const rows=hourlySearchRows(scope,aggregate.rows);
 const byHour=new Map(rows.map(row=>[row.hour,searchMetrics(row)]));
 const hours=Array.from({length:24},(_,index)=>{
   const hour=windowStart+index*wholeHour;
   return {time:new Date(hour).toISOString(),partial:Number.isFinite(incomplete)&&hour>=incomplete,
     awaiting:hour>latest&&!byHour.has(hour),
     metrics:byHour.get(hour)??null};
 });
 const queryRows=new Map(), pageRows=new Map();
 for(const row of hourlySearchRows(scope,queries.rows)){
   const term=row.keys[1];
   if(!allow.has(term))continue;
   if(!queryRows.has(term))queryRows.set(term,[]);
   queryRows.get(term).push(row);
 }
 for(const row of hourlySearchRows(scope,pages.rows)){
   const term=row.keys[1];
   if(!queryRows.has(term))continue;
   const page=searchPage(row.keys[2]);
   if(!page)continue;
   if(!pageRows.has(term))pageRows.set(term,new Map());
   const ranked=pageRows.get(term);
   const totals=ranked.get(page)??{clicks:0,impressions:0};
   totals.clicks+=row.clicks;
   totals.impressions+=row.impressions;
   ranked.set(page,totals);
 }
 const rank=(a,b)=>b.clicks-a.clicks||b.impressions-a.impressions;
 return {status:"ready",period:"H",windowStart:new Date(windowStart).toISOString(),
   windowEnd:new Date(windowEnd).toISOString(),latestHour:new Date(latest).toISOString(),reviewPending:!allow.size,
   totals:rows.length?sumSearchMetrics(rows):null,hours,
   rows:[...queryRows].map(([term,items])=>{
     const page=[...(pageRows.get(term)??[])].sort((a,b)=>rank(a[1],b[1])||a[0].localeCompare(b[0]))[0]?.[0]??null;
     return {query:term,page,...sumSearchMetrics(items)};
   }).sort((a,b)=>rank(a,b)||a.query.localeCompare(b.query)).slice(0,50)};
}

async function performanceSearch(ctx,env) {
 if(!(env.SECRET_GSC_READONLY_OAUTH||env.GSC_READONLY_OAUTH))return {status:"pending",reason:"Search Console read access has not been connected."};
 const token=await accessToken(env,"GSC");
 const filters=ctx.country==="all"?[]:[{dimension:"country",operator:"equals",expression:ctx.country}];
 if(ctx.period==="H")return hourlySearch(ctx,token,filters,approvedSearchQueries(env));
 const {rows:dates}=await searchReport(token,ctx.startDate,ctx.endDate,["date"],[]);
 const availableThrough=dates.map(row=>row.keys[0]).filter(day=>validDay(day)&&day<=ctx.endDate).sort().at(-1);
 if(!availableThrough||availableThrough<ctx.startDate)return {status:"pending",reason:"Final Search Console data is not available for this period yet."};
 const allow=approvedSearchQueries(env);
 const opts=[ctx.startDate,availableThrough];
 const [totals,queries,pages]=await Promise.all([
   searchReport(token,...opts,[],filters),
   allow.size?searchReport(token,...opts,["query"],filters):{rows:[]},
   allow.size?searchReport(token,...opts,["query","page"],filters):{rows:[]}
 ]);
 const associated=new Map();
 for(const row of pages.rows){
   const [term,raw]=row.keys;
   if(!allow.has(term)||associated.has(term))continue;
   const page=searchPage(raw);
   if(page)associated.set(term,page);
 }
 return {status:"ready",availableThrough,reviewPending:!allow.size,totals:searchMetrics(totals.rows[0]),
   rows:queries.rows.filter(row=>allow.has(row.keys[0])).slice(0,50).map(row=>({query:row.keys[0],page:associated.get(row.keys[0])??null,...searchMetrics(row)}))};
}

async function performanceResponse(url,env) {
 const ctx=performanceCriteria(url.searchParams);
 const key="performance:"+JSON.stringify(ctx);
 let cached=cache.get(key);
 if(!cached||cached.until<Date.now()) {
   const forms=["summary","attribution","journey","forms"].includes(ctx.view)?configuredForms(env):[];
   const views={summary:performanceSummary,markets:performanceMarkets,journey:performanceJourney,forms:performanceFormSubmissions,
     attribution:performanceAttribution,search:performanceSearch};
   const result=await views[ctx.view](ctx,env,forms);
   const dates=ctx.period==="H"?{}:{start:ctx.startDate,end:ctx.endDate};
   const data={...result,...dates,updatedAt:new Date().toISOString()};
   if(cache.size>=350)cache.delete(cache.keys().next().value);
   cached={data,until:Date.now()+(ctx.view==="search"&&ctx.period==="H"?300000:3600000)};cache.set(key,cached);
 }
 return Response.json(cached.data,{headers:{"Cache-Control":"private, no-store"}});
}
