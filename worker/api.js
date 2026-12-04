const property="properties/526321443";
const timeZone="America/Los_Angeles";
const allowed=new Set([...Object.values(BREAKDOWNS).map(row=>row[0]),"hostName","screenResolution","browserVersion","operatingSystemVersion","pageTitle","language"]);
const metricFields=Object.fromEntries(NAMES.map((m,i)=>[m,FIELDS[i]]));
const cache=new Map();
const auth=new Map();
class InvalidQuery extends Error {}
function invalid(){throw new InvalidQuery()}
async function accessToken(env,service="GA4"){
 const existing=auth.get(service);
 if(existing&&Date.now()<existing.expiry)return existing.token;
 const binding=env["SECRET_"+service+"_READONLY_OAUTH"]??env[service+"_READONLY_OAUTH"];
 const raw=typeof binding?.get==="function"?await binding.get():binding;
 const {client_id,client_secret,refresh_token}=JSON.parse(raw);
 const response=await fetch("https://oauth2.googleapis.com/token",{method:"POST",body:new URLSearchParams({client_id,client_secret,refresh_token,grant_type:"refresh_token"})});
 if(!response.ok)throw Error(service+" authorization unavailable.");
 const result=await response.json();
 auth.set(service,{token:result.access_token,expiry:Date.now()+(result.expires_in-120)*1000});
 return result.access_token;
}
function pacificDay(date){return new Intl.DateTimeFormat("sv-SE",{timeZone}).format(date)}
function hourStamp(date){return pacificDay(date).replaceAll("-","")+new Intl.DateTimeFormat("en-GB",{timeZone,hour:"2-digit",hourCycle:"h23"}).format(date)}
function criteria(params){
 const list=JSON.parse(params.get("filters")||"[]");
 if(!Array.isArray(list)||list.length>20)invalid();
 const conditions=list.map(rule=>{
  if(!Array.isArray(rule))invalid();
  const [fieldName,op,value]=rule;
  const values=Array.isArray(value)?value:[value];
  if(!allowed.has(fieldName)||!["is","is not","contains","does not contain"].includes(op)||!values.length||values.length>250||values.some(v=>typeof v!=="string"||!v.length||v.length>500))invalid();
  const terms=values.map(v=>({filter:{fieldName,stringFilter:{matchType:op.includes("contain")?"CONTAINS":"EXACT",value:v}}}));
  const expr=terms.length===1?terms[0]:{orGroup:{expressions:terms}};
  return op.includes("not")?{notExpression:expr}:expr;
 });
 const period=params.get("period"),now=new Date();
 if(!/^[DERHWFNMPYLAC]$/.test(period))invalid();
 let startDate=params.get("start"),endDate=params.get("end");
 if(period==="H"){
  const cutoff=Math.floor(now.getTime()/3600000)*3600000;
  const hours=Array.from({length:24},(_,i)=>new Date(cutoff-(24-i)*3600000));
  startDate=pacificDay(hours[0]);endDate=pacificDay(hours[23]);
  conditions.push({filter:{fieldName:"dateHour",inListFilter:{values:hours.map(hourStamp)}}});
 }else if(period!=="R"){
  for(const d of [startDate,endDate])if(!/^\d{4}-\d{2}-\d{2}$/.test(d)||!Number.isFinite(Date.parse(d))||new Date(d).toISOString().slice(0,10)!==d)invalid();
  if(startDate>endDate||endDate>pacificDay(now))invalid();
 }
 return {period,startDate,endDate,conditions};
}
async function query(token,ctx,dimensions,metrics,options={}){
 const real=ctx.period==="R";
 const body={dimensions:dimensions.map(name=>({name})),metrics:metrics.map(name=>({name})),...options};
 if(!real)body.dateRanges=[{startDate:ctx.startDate,endDate:ctx.endDate}];
 if(ctx.conditions.length)body.dimensionFilter=ctx.conditions.length===1?ctx.conditions[0]:{andGroup:{expressions:ctx.conditions}};
 const r=await fetch("https://analyticsdata.googleapis.com/v1beta/"+property+(real?":runRealtimeReport":":runReport"),{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(body)});
 if(!r.ok)throw Error("GA4 request unavailable ("+r.status+").");
 const d=await r.json();
 return {rows:(d.rows||[]).map(row=>({d:row.dimensionValues?.map(v=>v.value)||[],v:row.metricValues.map(v=>Number(v.value))})),total:d.rowCount||0,currency:d.metadata?.currencyCode,restricted:Boolean(d.metadata?.subjectToThresholding||d.metadata?.dataLossFromOtherRow)};
}
function metrics(v=[]){
 return Object.fromEntries(NAMES.map((name,i)=>[metricFields[name],(v[i]||0)*(name==="bounceRate"?100:1)]));
}
async function hero(token,c){
 const base={previous:{},active:null,comparison:"previous period",updatedAt:new Date().toISOString()};
 if(c.period==="R"){
  if(c.conditions.length)return {...base,values:{},series:[],note:"Select a historical period for filtered traffic."};
  const [views,users]=await Promise.all([query(token,c,["minutesAgo"],["screenPageViews"],{minuteRanges:[{startMinutesAgo:29,endMinutesAgo:0}]}),query(token,c,[],["activeUsers"],{minuteRanges:[{startMinutesAgo:4,endMinutesAgo:0}]})]);
  const byMinute=new Map(views.rows.map(r=>[Number(r.d[0]),r.v[0]]));
  const series=Array.from({length:30},(_,i)=>({t:i-29,label:"−"+(29-i)+"m",views:byMinute.get(29-i)||0}));
  return {...base,active:users.rows[0]?.v[0]||0,values:{views:series.reduce((s,p)=>s+p.views,0)},series,note:"GA4 Realtime · Last 30 minutes"};
 }
 const hourly=c.period==="H"||c.startDate===c.endDate;
 const getTotals=async ctx=>metrics((await query(token,ctx,[],NAMES)).rows[0]?.v);
 const day=86400000,span=Date.parse(c.endDate)-Date.parse(c.startDate)+day;
 const before=d=>new Date(Date.parse(d)-span).toISOString().slice(0,10);
 const [current,previous,trend]=await Promise.all([getTotals(c),["H","A"].includes(c.period)?{}:getTotals({...c,startDate:before(c.startDate),endDate:before(c.endDate)}),query(token,c,[hourly?"dateHour":"date"],NAMES)]);
 const series=trend.rows.sort((a,b)=>a.d[0].localeCompare(b.d[0])).map(({d:[stamp],v})=>{
  const date=stamp.slice(0,4)+"-"+stamp.slice(4,6)+"-"+stamp.slice(6,8);
  const hour=stamp.slice(8);
  return {t:Date.parse(date+"T"+(hour||"00")+":00:00Z"),date:hourly?null:date,label:hourly?hour+":00":new Intl.DateTimeFormat("en-US",{timeZone:"UTC",month:"short",day:"2-digit"}).format(new Date(date)),...metrics(v)};
 });
 return {...base,values:current,previous,series,note:(c.period==="H"?"Last 24 complete hours":c.startDate+" – "+c.endDate)+" · Pacific time"};
}
async function breakdown(token,c,kind){
 if(kind==="exit")return {notice:"Exit counts by page are unavailable in this property’s GA4 Data API."};
 if(c.period==="R")return {notice:"Select a historical period to see this report."};
 const pair=Object.hasOwn(BREAKDOWNS,kind)?BREAKDOWNS[kind]:allowed.has(kind)?[kind,"eventCount"]:invalid();
 const [dim,metric]=pair,events=kind==="events",geo=["countries","regions","cities"].includes(kind);
 const fields=events?[metric,"totalUsers","activeUsers"]: [metric];
 const [result,aggregate]=await Promise.all([query(token,c,geo?[dim,"countryId"]:[dim],fields,{orderBys:[{metric:{metricName:metric},desc:true},{dimension:{dimensionName:dim}}],limit:events?"10000":"250"}),query(token,c,[],fields)]);
 const summarize=([count,users,active])=>({count,users,frequency:active?count/active:null});
 if(events)return {rows:result.rows.map(r=>({name:r.d[0],...summarize(r.v)})),totals:aggregate.rows.length?summarize(aggregate.rows[0].v):null};
 return {periodTotal:aggregate.rows[0]?.v[0]??null,total:result.total,rows:result.rows.map(r=>({name:r.d[0],value:r.v[0],...(geo?{code:r.d[1]}:{})}))};
}
export default {async fetch(req,env){
 const url=new URL(req.url);
 if(req.method!=="GET")return new Response(null,{status:405});
 if(url.pathname==="/")return new Response(HTML,{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"private, no-store"}});
 if(!["/api/hero","/api/breakdown","/api/performance"].includes(url.pathname))return new Response(null,{status:404});
 try{
  if(url.pathname==="/api/performance")return await performanceResponse(url,env);
  const c=criteria(url.searchParams),key=url.pathname+url.search;
  let entry=cache.get(key);
  if(!entry||entry.until<Date.now()){
   const token=await accessToken(env);
   const data=url.pathname==="/api/hero"?await hero(token,c):await breakdown(token,c,url.searchParams.get("kind"));
   if(cache.size>=350)cache.delete(cache.keys().next().value);
   entry={data,until:Date.now()+(c.period==="R"?60000:3600000)};cache.set(key,entry);
  }
  return Response.json(entry.data,{headers:{"Cache-Control":"private, no-store"}});
 }catch(err){
  const bad=err instanceof InvalidQuery||err instanceof SyntaxError;
  const service=url.pathname==="/api/performance"&&url.searchParams.get("view")==="search"?"Search Console":"GA4";
  return Response.json({error:bad?"Invalid report parameters.":service+" report unavailable. Try again shortly."},{status:bad?400:503});
 }
}};
