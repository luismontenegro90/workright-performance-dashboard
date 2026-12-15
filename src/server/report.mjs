import {insights} from './insights.mjs';
import {googleClient} from './google.mjs';
const property='properties/526321443';
class InvalidQuery extends Error {}
function invalid(){throw new InvalidQuery()}
const pacificDay=date=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Los_Angeles'}).format(date);
const START='2026-12-10',FULL='2026-12-11',markets=['US','UK','AU'],day=86400000;
const actionList={guide_request_success:['Guide requests','2026-11-26'],assessment_complete:['Assessments completed','2026-11-26'],form_submit_webinar_signup:['Webinar registrations','2026-11-25'],form_submit_newsletter:['Newsletter signups','2026-11-25']};
const cond=(fieldName,value,matchType='EXACT')=>({filter:{fieldName,stringFilter:{matchType,value}}}),regex=(k,v)=>cond(k,v,'FULL_REGEXP'),not=notExpression=>({notExpression}),or=(...expressions)=>({orGroup:{expressions}});
const host=regex('hostName','(www\\.)?fragomenworkright\\.com'),channel='sessionDefaultChannelGroup',campaign='sessionCampaignName',source='sessionSourceMedium',device='deviceCategory';
const named=not(regex(campaign,'\\(.*\\)|')),getStarted=regex('pagePath','/(us|uk|au)/get-started/?');
const ai=or(cond(channel,'AI Assistant'),regex('sessionSource','(?i)^(www\\.)?(chatgpt\\.com|chat\\.openai\\.com|perplexity\\.ai|claude\\.ai|gemini\\.google\\.com|copilot\\.microsoft\\.com)$'));
const fmt=t=>new Date(t).toISOString().slice(0,10),iso=d=>d.slice(0,4)+'-'+d.slice(4,6)+'-'+d.slice(6,8);
const safe=s=>!/@|%40|https?:\/\/|[?#]|\b(?:\d[ -]?){10,}\b|[\x00-\x1F]/i.test(s),label=s=>safe(s)?s:'Withheld',pathOK=s=>/^\/(?!\/)/.test(s)&&safe(s)&&!s.includes('\\');
const add=(map,k,n)=>map.set(k,(map.get(k)||0)+n);
function list(rows){
 const counts=new Map();
 for(const [[name],[n]] of rows)add(counts,label(name),n);
 return [...counts].map(([name,current])=>({name,current})).sort((a,b)=>b.current-a.current||a.name.localeCompare(b.name));
}
const total=r=>r[0]?.[1]?.[0]??0;
function spec(d,m=['sessions'],...filters){
 return {dimensions:d.map(name=>({name})),metrics:m.map(name=>({name})),dimensionFilter:{andGroup:{expressions:[host,...filters]}},limit:'50000'};
}
async function batch(token,c,specs,post){
 const batches=[];
 for(let i=0;i<specs.length;i+=5){
  const requests=specs.slice(i,i+5).map(s=>({dateRanges:[{startDate:c.start,endDate:c.end}],...s}));
  batches.push(post('https://analyticsdata.googleapis.com/v1beta/'+property+':batchRunReports',token,{requests}).then(({reports})=>reports.map(r=>{
   if((r.rows||[]).length<(r.rowCount||0))throw Error('Incomplete');
   return (r.rows||[]).map(row=>[(row.dimensionValues||[]).map(d=>d.value||''),row.metricValues.map(m=>Number(m.value))]);
  })));
 }
 return (await Promise.all(batches)).flat();
}
const actionsSpec=spec(['eventName'],['eventCount'],or(...Object.keys(actionList).map(k=>cond('eventName',k))));
function actions(c,rows){
 c.actions=Object.entries(actionList).map(([key,[name,since]])=>({name,since,count:c.end<since?null:rows.find(([[n]])=>n===key)?.[1][0]??0}));
}
function forms(c){
 return c.end<START?[]:[{...spec(['dateHourMinute','pagePath',campaign,source,channel,device],['eventCount'],cond('eventName','commercial_form_submit'),getStarted),dateRanges:[{startDate:c.start<START?START:c.start,endDate:c.end}]}];
}
function submitted(c,rows=[]){
 const regions=markets.map(market=>({market,count:c.end<START?null:0,tests:c.end<START?null:0})),excluded=new Set(),bySource=new Map(),events=[];
 for(const [[stamp,path,rawCampaign,rawSource,ch,dev],[n]] of rows){
  const market=path.split('/')[1].toUpperCase(),idx=markets.indexOf(market),reg=regions[idx];
  if(!reg||!n)continue;
  const testMinute=['202612141011','202612141013','202612141015'][idx],key=stamp.slice(0,8)+market;
  const old=stamp.slice(0,8)==='20261210'&&rawSource==='tagassistant.google.com / referral'&&rawCampaign==='(referral)';
  const tests=!excluded.has(key)&&(old||stamp===testMinute)?1:0;
  if(tests)excluded.add(key);
  const count=n-tests,campaign=label(rawCampaign),source=label(rawSource),k=JSON.stringify([market,campaign,source]);
  reg.count+=count;reg.tests+=tests;
  const a=bySource.get(k)||{market,campaign,source,count:0,tests:0};a.count+=count;a.tests+=tests;bySource.set(k,a);
  events.push({date:iso(stamp),market,campaign,ch,dev,count,path});
 }
 c.campaigns=[...bySource.values()];
 return {regions,events};
}
function bucket(d,grain){
 if(grain==='day')return iso(d);
 if(grain==='month')return iso(d+'01');
 const jan4=Date.UTC(+d.slice(0,4),0,4);
 return fmt(jan4+day*((+d.slice(4)-1)*7-(new Date(jan4).getUTCDay()+6)%7));
}
// Calendar months immediately preceding the month in which the selection starts.
function historyWindow(date){
 const first=new Date(date.slice(0,7)+'-01T00:00:00Z');
 const end=fmt(first.getTime()-day);
 const start=fmt(first.setUTCMonth(first.getUTCMonth()-3));
 return {start,end};
}
function completeDays(range,dates){
 const seen=new Set(dates);
 for(let t=Date.parse(range.start);t<=Date.parse(range.end);t+=day)if(!seen.has(fmt(t)))return false;
 return true;
}
const intentNames={
 cta_audit_readiness_click:'Audit readiness',cta_talk_to_team_click:'Talk to our team',
 cta_get_started_click:'Get Started',cta_explore_platform_click:'Explore platform',
 assessment_step_view:'Step views',assessment_abandon:'Observed exits',assessment_complete:'Results reached',
 assessment_start:'Assessment starts',calculator_start:'Calculator starts',calculator_complete:'Calculator completions'
};
const actionFilter=keys=>or(...keys.map(k=>cond('eventName',k)));
const campaignName=s=>s.trim()&&!/^\(.*\)$/.test(s)&&safe(s)&&s!=='Withheld'?s:null;
const pageName=s=>pathOK(s)?s:null;
async function breakdown(c,query,by,events,visits=[]){
 const groups=new Map(),format=by===campaign?campaignName:pageName;
 function group(raw){
  const name=format(raw);
  if(!groups.has(name))groups.set(name,{name,visits:0,values:c.actions.map(a=>a.count===null?null:0).concat(c.end<START?null:0)});
  return groups.get(name);
 }
 for(const [[name],[n]] of visits)group(name).visits+=n;
 try{
  const keys=Object.keys(actionList);
  const [rows]=await query([spec([by,'eventName'],['eventCount'],actionFilter(keys))]);
  for(const [[name,key],[n]] of rows){
   const i=keys.indexOf(key);
   if(i<0||c.actions[i].count===null)continue;
   group(name).values[i]+=n;
  }
  for(const e of events)if(e.count)group(by===campaign?e.campaign:e.path).values[keys.length]+=e.count;
  const result=[...groups.values()];
  if(c.actions.some((a,i)=>a.count!==null&&a.count!==result.reduce((s,r)=>s+r.values[i],0)))throw Error('Action totals differ');
  return result;
 }catch{return null}
}
async function intent(c,query){
 try{
  const [rows]=await query([spec(['eventName'],['eventCount'],actionFilter(Object.keys(intentNames)))]);
  c.intent=Object.entries(intentNames).map(([key,name])=>({key,name,count:rows.find(([[e]])=>e===key)?.[1][0]??null}));
 }catch{c.intent=null}
}
const families={
 'Home':/^\/(?:home\/?)?$/,'Platform':/^\/platform(?:\/|$)/,'Get Started':/^\/get-started\/?$/,
 'Services':/^\/services?(?:-overview|\/|$)/,'Company':/^\/(about|why-workright|contact|partner|partnerships?)(\/|$)/,
 'Industries':/^\/industr(y|ies)(\/|$)/,'Case studies':/\/case-stud(y|ies)(\/|$)/,
 'Policies':/^\/(privacy|legal|terms|cookie)/,'Tools':/^\/(app|calculator)(\/|$)/
};
function classify(path){
 const market=path.match(/^\/(us|uk|au)(?=\/|$)/)?.[1];
 const local=market?path.slice(3)||'/':path;
 return {market:market?.toUpperCase()||'Global',family:Object.keys(families).find(k=>families[k].test(local))||'Unmatched'};
}

async function overview(c,query){
 const days=(Date.parse(c.end)-Date.parse(c.start))/day+1;
 const [grain,dim]=days>180?['month','yearMonth']:days>90?['week','isoYearIsoWeek']:['day','date'];
 const m=['totalUsers','sessions','screenPageViews','engagedSessions'];
 const primary=query([spec([],m),spec([dim],m),actionsSpec,spec(['sessionSource'],undefined,ai),spec([campaign]),...forms(c)]);
 const stats=([users=0,sessions=0,views=0,engaged=0]=[])=>({users,sessions,views,engaged});

 const history=async()=>{
   if(!c.benchmark)return;
   const {start,end}=c.benchmark;
   if(start<'2026-03-06')return;
   const actionsReady=Object.values(actionList).some(([,since])=>start>since);
   const formsReady=start>=FULL;
   const specs=[spec(['yearMonth'],m),spec(['yearMonth'],['sessions'],ai)];
   if(actionsReady||formsReady)specs.push(spec(['date']));
   if(actionsReady)specs.push(actionsSpec);
   if(formsReady)specs.push(...forms({start,end}));
   try{
     const [months,assist,dates,events,attempts]=await query(specs.map(q=>({...q,dateRanges:[{startDate:start,endDate:end}]})));
     if(months.length!==3)return;
     const sum=(rows,i)=>rows.reduce((a,row)=>a+row[1][i],0);
     c.history={start,end,users:sum(months,0),sessions:sum(months,1),views:sum(months,2)};
     if(assist.length===3)c.history.ai=sum(assist,0);
     if(!dates||!completeDays(c.benchmark,dates.map(([[d]])=>iso(d))))return;
     const historical={start,end};
     if(events){
       actions(historical,events);
       c.history.actions=Object.fromEntries(historical.actions.filter(a=>start>a.since).map(a=>[a.name,a.count]));
     }
     if(attempts){
       const {regions}=submitted(historical,attempts);
       c.history.regions=Object.fromEntries(regions.map(r=>[r.market,r.count]));
     }
   }catch{c.history=null}
 };
 const [[summary,trend,acts,refs,camps,raw]]=await Promise.all([primary,history()]);
 c.covered=summary.length>0&&trend.length>0&&(grain!=='day'||trend.length===days);
 const {regions,events}=submitted(c,raw),sum=k=>c.end<START?null:regions.reduce((a,r)=>a+r[k],0);
 actions(c,acts);c.current=stats(summary[0]?.[1]);c.granularity=grain;
 c.daily=trend.map(([[d],v])=>({date:bucket(d,grain),...stats(v)})).sort((a,b)=>a.date.localeCompare(b.date));
 c.aiSources=list(refs);c.ai={current:c.aiSources.reduce((a,r)=>a+r.current,0)};
 c.topCampaigns=list(camps.filter(([[n]])=>campaignName(n)));c.ranking=await breakdown(c,query,campaign,events,camps);c.getStarted={regions,count:sum('count'),tests:sum('tests')};
}
async function traffic(c,query,filters){
 const fields={channels:channel,countries:'country',sources:source,devices:device,regions:'region',cities:'city'};
 const s=(ds,...more)=>spec(ds,undefined,...filters,...more);
 const rows=await query([...Object.values(fields).map(d=>s([d])),s([campaign],named),s(['date',channel]),s(['date','sessionSource'],regex('sessionSource','(www\\.)?fragomen\\.com|click\\.fragomen\\.com')),...(filters.length?[spec(['country'])]:[])]);
 for(const key in fields)c[key]=list(rows.shift());
 c.topCampaigns=list(rows[0]);c.availableCountries=(rows[3]?list(rows[3]):c.countries).map(r=>r.name).sort();
 c.trend=rows[1].map(([[d,name],[current]])=>({date:iso(d),name,current}));
 const pairs=new Map();
 for(const [[d,s],[n]] of rows[2])add(pairs,iso(d)+' '+s.replace(/^www\./,''),n);
 c.referralTrend=[...pairs].map(([key,current])=>({date:key.slice(0,10),name:key.slice(11),current}));
 c.referrals=['fragomen.com','click.fragomen.com'].map(name=>({name,current:c.referralTrend.reduce((a,r)=>a+(r.name===name?r.current:0),0)}));
}
async function content(c,query){
 const m=['sessions','engagedSessions','userEngagementDuration'],stats=([sessions=0,engaged=0,seconds=0]=[])=>({sessions,engaged,rate:sessions?engaged/sessions:null,time:sessions?seconds/sessions:null});
 const [summary,pages,titles,organic,assist]=await query([spec([],m),spec(['pagePath'],m),spec(['pagePath','pageTitle'],['screenPageViews']),spec(['landingPage'],undefined,cond(channel,'Organic Search'),not(ai)),spec(['landingPage'],undefined,ai)]);
 const names=new Map(),groups=new Map();
 for(const [[path,title]] of titles.sort((a,b)=>b[1][0]-a[1][0]))if(title&&title!=='(not set)'&&!names.has(path))names.set(path,label(title));
 const types={'Blog posts':/\/blog\//,'Webinars':/\/webinars?(\/|$)/,'Guides':/\/[^/]*guides?(\/|$)/,'Product pages':/\/products?(\/|$)/,'Resource library':/^\/((us|uk|au)\/)?resources\/?$/};
 c.pages=[];
 for(const [[path],v] of pages){
  if(!pathOK(path))continue;
  const type=Object.keys(types).find(k=>types[k].test(path))||'Other pages';
  if(!groups.has(type))groups.set(type,[]);
  groups.get(type).push(path);
  c.pages.push({path,title:names.get(path)||path,type,...classify(path),...stats(v)});
 }
 c.pages.sort((a,b)=>b.engaged-a.engaged);
 c.summary=stats(summary[0]?.[1]);c.time=c.summary.time;
 const totals=await query([...groups.values()].map(values=>spec([],m,{filter:{fieldName:'pagePath',inListFilter:{values,caseSensitive:true}}})));
 c.types=[...groups.keys()].map((name,i)=>({name,...stats(totals[i][0]?.[1])}));
 c.landing=[organic,assist].flatMap((rows,i)=>rows.filter(([[p]])=>pathOK(p)).map(([[path],[current]])=>({path,current,channel:i?'AI assistants':'Organic search'}))).sort((a,b)=>b.current-a.current);
}
async function leads(c,query){
 const [arrivals,channels,devices,acts,site,raw]=await query([spec([campaign,'pagePath'],undefined,getStarted),spec([channel]),spec([device]),actionsSpec,spec([campaign]),...forms(c)]);
 const {regions,events}=submitted(c,raw);c.regions=regions;actions(c,acts);
 [c.actionPages]=await Promise.all([breakdown(c,query,'pagePath',events),intent(c,query)]);
 const dated=new Map(),byCampaign=new Map(),byChannel=new Map(),byDevice=new Map(),overall=new Map(),visits=new Map();
 const key=(name,market)=>JSON.stringify([name,market]);
 for(const [[name,path],[n]] of arrivals)add(visits,key(label(name),path.split('/')[1].toUpperCase()),n);
 for(const e of events){
  add(dated,e.date+e.market,e.count);add(byCampaign,key(e.campaign,e.market),e.count);
  add(overall,e.campaign,e.count);add(byChannel,e.ch,e.count);add(byDevice,e.dev,e.count);
 }
 c.trend=[];
 for(let t=Date.parse(c.start);t<=Date.parse(c.end);t+=day){
  const date=fmt(t);
  for(const market of markets)c.trend.push({date,market,count:date<START?null:dated.get(date+market)||0});
 }
 const combine=(a,b,fields)=>[...new Set([...a.keys(),...b.keys()])].map(k=>{
  const visits=a.get(k)||0,count=c.end<START?null:b.get(k)||0;
  return {...fields(k),visits,count,submitRate:c.start>=FULL&&visits?count/visits:null};
 }).sort((x,y)=>y.count-x.count||y.visits-x.visits);
 const map=r=>new Map(list(r).map(i=>[i.name,i.current]));
 c.allCampaignPerformance=combine(map(site),overall,campaign=>({campaign}));
 c.campaignPerformance=combine(visits,byCampaign,k=>{const [campaign,market]=JSON.parse(k);return {campaign,market}});
 c.byChannel=combine(map(channels),byChannel,name=>({name}));c.byDevice=combine(map(devices),byDevice,name=>({name}));
 c.coverage=c.end<START?'unmeasured':c.start<FULL?'partial':'full';c.funnelAvailable=false;
 c.rateBasis='Regional rates use Get Started page sessions. Channel and device rates use website sessions.';
}
// Return aggregates only. An outlier or location is never sufficient for exclusion.
async function quality(c,query){
 const [geo,medium]=await query([
  spec(['city','region'],['sessions','engagedSessions'],cond('country','United States'),regex('city','Ashburn|Cupertino|Palo Alto|Garner|Council Bluffs')),
  spec(['sessionMedium',campaign],undefined,regex('sessionMedium','(?i)(email|e-mail|qr|partner)'))
 ]);
 c.watch=geo.map(([[city,region],[visits,engaged]])=>({city:label(city+', '+region),visits,engaged})).sort((a,b)=>b.visits-a.visits);
 c.tagChecks=['email','partner','qr'].map(type=>{
  const hits=medium.filter(([[m]])=>m.toLowerCase().replace('e-mail','email')===type);
  const sum=rows=>rows.reduce((s,[,[n]])=>s+n,0);
  return {type,total:sum(hits),missing:sum(hits.filter(([[,name]])=>!name.trim()||/^\(.*\)$/.test(name)))};
 });
}
async function health(c,query){
 const [days,all,direct,unnamed]=await query([spec(['date']),spec([]),spec([],undefined,cond(channel,'Direct')),spec([source],undefined,not(named))]);
 const ratio=count=>({count,share:total(all)?count/total(all):null});
 c.daily=days.map(([[d],[sessions]])=>({date:iso(d),sessions})).filter(r=>r.sessions).sort((a,b)=>a.date.localeCompare(b.date));
 c.ga4From=c.daily[0]?.date??null;c.ga4Through=c.daily.at(-1)?.date??null;
 c.reportedSessions=total(all);
 c.direct=ratio(total(direct));c.untagged=ratio(unnamed.reduce((a,[,[n]])=>a+n,0));
 c.untaggedSources=list(unnamed).filter(r=>['fragomen.com / referral','click.fragomen.com / referral'].includes(r.name));c.untaggedDefinition='Sessions without a named campaign include direct, referral and organic traffic. This alone does not establish a missing UTM.';
 try{await quality(c,query)}catch{c.errors.quality='Quality checks unavailable.'}
}
async function search(c,tab,env){
 const {post}=env.google;
 const token=await env.google.accessToken('GSC');
 const url='https://www.googleapis.com/webmasters/v3/sites/'+encodeURIComponent('https://www.fragomenworkright.com/')+'/searchAnalytics/query';
 const q=async(dimensions,operator,expression,range=c)=>(await post(url,token,{startDate:range.start,endDate:range.end,dimensions,rowLimit:2000,dataState:'final',...(operator?{dimensionFilterGroups:[{filters:[{dimension:'query',operator,expression}]}]}:{})})).rows||[];
 const allow=new Set(JSON.parse(env.GSC_APPROVED_QUERIES||'[]'));
 const nonBrand=range=>q([],'excludingRegex','(?i)frag[ -]?omen|work[ -]?right',range);
 const benchmark=async()=>{
   if(!c.benchmark)return;
   try{
     const [calendar,clicks]=await Promise.all([q(['date'],null,null,c.benchmark),nonBrand(c.benchmark)]);
     if(completeDays(c.benchmark,calendar.map(r=>r.keys[0])))c.searchHistory={...c.benchmark,search:clicks.reduce((sum,r)=>sum+r.clicks,0)};
   }catch{c.searchHistory=null}
 };
 const [dates,rows]=await Promise.all([q(['date']),tab==='overview'?nonBrand(c):tab==='traffic'&&allow.size?q(['query','page'],'includingRegex','^('+[...allow].map(t=>t.replace(/[.*+?^$(){}|[\]\\]/g,'\\$&')).join('|')+')$'):[],benchmark()]);
 const days=dates.map(r=>r.keys[0]).sort();c.gscFrom=days[0]??null;c.gscThrough=days.at(-1)??null;
 if(tab==='overview')c.nonBranded={current:days.length?rows.reduce((a,r)=>a+r.clicks,0):null,complete:completeDays(c,days)};
 if(tab==='traffic'){
  c.queries=rows.filter(r=>allow.has(r.keys[0])).map(({keys,clicks,impressions,position})=>({term:keys[0],page:new URL(keys[1]).pathname,clicks,impressions,position})).filter(r=>pathOK(r.page));
  c.queryCoverage=allow.size?'Reviewed search terms · finalized Google Search data':'Search terms pending publication review';
 }
}
const reports={overview,traffic,content,leads,health},memo=new Map();
const now=()=>new Date().toISOString();
function span(start,end){
 for(const s of [start,end])if(!/^\d{4}-\d\d-\d\d$/.test(s)||!Number.isFinite(Date.parse(s))||fmt(Date.parse(s))!==s)invalid();
 if(start>end||Date.parse(end)-Date.parse(start)>=366*day||end>=pacificDay(new Date()))invalid();
 return {start,end};
}
function filtersFor(p){
 const filters=[],country=p.get('country'),site=p.get('site')?.toLowerCase(),dev=p.get('device')?.toLowerCase();
 if(country){if(!/^[\p{L} \p{M}(),.'’&-]{1,80}$/u.test(country))invalid();filters.push(cond('country',country))}
 if(site){
  if(['us','uk','au'].includes(site))filters.push(regex('landingPage','/'+site+'(/.*)?'));
  else if(site==='global home')filters.push(cond('landingPage','/'));
  else if(site==='other pages')filters.push(not(regex('landingPage','/((us|uk|au)(/.*)?)?')));
  else invalid();
 }
 if(dev){if(!['desktop','mobile','tablet','smart tv'].includes(dev))invalid();filters.push(cond(device,dev))}
 return filters;
}
async function report(tab,range,filters,env,benchmark){
 const pending=env.pending;
 const id=JSON.stringify([tab,range,filters,benchmark,env.GSC_APPROVED_QUERIES]),cached=memo.get(id);
 if(cached?.expiresAt>Date.now())return cached;
 if(pending.has(id))return pending.get(id);
 const job=(async()=>{
  const c={...range,benchmark,trackingStart:START,firstFullDay:FULL,errors:{},sourceChecks:{}};
  const run=async(service,fn)=>{
   try{await fn()}catch{c.errors[service]='Report unavailable. Try again shortly.'}
   c.sourceChecks[service]=now();
  };
  await Promise.all([run('ga4',async()=>{
   const token=await env.google.accessToken();await reports[tab](c,specs=>batch(token,c,specs,env.google.post),filters);
  }),['overview','traffic','health'].includes(tab)&&run('gsc',()=>search(c,tab,env))]);
  c.checkedAt=now();c.expiresAt=Date.now()+600000;
  if(!Object.keys(c.errors).length){
   if(memo.size>=64)memo.delete(memo.keys().next().value);
   memo.set(id,c);
  }else c.expiresAt=Date.now()+60000;
  return c;
 })();
 pending.set(id,job);
 try{return await job}finally{pending.delete(id)}
}
export async function period(req,config){
 const url=new URL(req.url);
 if(req.method!=='GET')return new Response(null,{status:405,headers:{Allow:'GET'}});
 const env={...config,google:googleClient(config),pending:new Map()};
 try{
  const p=url.searchParams,tab=p.get('tab'),compareMode=p.get('compareMode')||'previous';
  if(url.search.length>1000||[...p.keys()].some(k=>p.getAll(k).length!==1)||!Object.hasOwn(reports,tab)||!['previous','year','month','custom','off'].includes(compareMode))invalid();
  const range=span(p.get('start'),p.get('end')),prior=compareMode==='off'?null:span(p.get('compareStart'),p.get('compareEnd'));
  const filters=tab==='traffic'?filtersFor(p):[];
  const load=r=>r?report(tab,r,filters,env,tab==='overview'&&prior&&r===range?historyWindow(r.start):undefined):null;
  const [current,comparison]=await Promise.all([load(range),load(prior)]);
  return Response.json({current,comparison,compareMode,...(tab==='overview'?{insights:insights(current,comparison)}:{})},{headers:{'Cache-Control':'private,no-store','X-Robots-Tag':'noindex, nofollow'}});
 }catch(e){return Response.json({error:'Report unavailable'},{status:e instanceof InvalidQuery?400:503})}
}
