'use strict';
import {benchmark,campaignTotal,eligible,isMonth} from './benchmarks.js';
import {parseExits,previewRoles} from './review-utils.js';
import {checked} from './utm.js';
import {trend as readTrend,leader,attempt} from './card-insights.js';

function insight(box,message,method){
  const card=box.closest('article')||box;
  let line=card.querySelector('.card-reading');
  if(!line){line=node('div',null,'card-reading');card.querySelector('.cardhead').after(line)}
  const projection=message.includes('the next 7 days could');
  line.replaceChildren(node('strong',projection?'7-day estimate':'Insight'),node('span',message));
  if(method){
    const info=node('details');
    info.append(node('summary','How this works'),node('p',method));
    line.append(info);
  }
}
const trendMethod='Daily charts use observed values only. A linear fit uses the latest 8–12 complete seven-day averages, with at least 30 counts per week. We skip spikes above 5× the daily mean. The fit must explain at least 65% of weekly variation and beat repeating the prior week across three historical checks, with total absolute error at most 20% of their combined observed values. Estimates refer to the week after the selected dates. Campaigns can change the outcome.';
function byName(box,list,field='current',unit='visits',share=false){
  insight(box,leader((list||[]).map(v=>[v.name,v[field]]),unit,share));
}

const mount=document.documentElement.dataset.mount;
const $=id=>document.getElementById(id);
const root=$('report'), dialog=document.querySelector('dialog');
function node(tag,text,cls){
  const e=document.createElement(tag);
  if(text!=null)e.textContent=text;
  if(cls)e.className=cls;
  return e;
}
function button(text,fn){const b=node('button',text);b.type='button';b.onclick=fn;return b}
function svg(tag,attrs){
  const e=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);
  return e;
}
const tabs={
  overview:['Executive overview','M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z'],
  traffic:['Traffic & Channels','M2 18l6-8 5 4 8-10 M15 4h6v6'],
  content:['Content','M4 2h11l5 5v15H4z M8 11h8 M8 15h8 M8 7h3'],
  leads:['Leads & Campaigns','M2 4h20l-8 10v5l-4 2v-7z'],
  health:['Data Health','M1 12h6l3-8 4 16 3-8h6']
};
for(const [key,[name,path]] of Object.entries(tabs)){
  const a=node('a',name),icon=svg('svg',{viewBox:'0 0 24 24','aria-hidden':true});
  icon.append(svg('path',{d:path,fill:'none',stroke:'currentColor','stroke-width':1.8}));
  a.href='#'+key;a.prepend(icon);document.querySelector('nav').append(a);
}
const iso=d=>d.toISOString().slice(0,10);
const shift=(s,n)=>iso(new Date(Date.parse(s)+86400000*n));
const days=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/86400000)+1;
const dateText=s=>new Date(s).toLocaleDateString('en-US',{timeZone:'UTC',month:'short',day:'numeric',year:'numeric'});
function calendarShift(s,months){
  const d=new Date(s),day=d.getUTCDate();
  d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+months);
  const last=new Date(d);last.setUTCMonth(last.getUTCMonth()+1,0);
  d.setUTCDate(Math.min(day,last.getUTCDate()));return iso(d);
}
function pacificDate(){
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
  return ['year','month','day'].map(k=>parts.find(p=>p.type===k).value).join('-');
}
const initial=new URLSearchParams(location.search);
const dateIds=['start','end','compareStart','compareEnd'];
for(const id of ['period','compareMode','quality','site','device',...dateIds]){
  if(initial.has(id)){
    const old=$(id).value;$(id).value=initial.get(id);if(!$(id).value)$(id).value=old;
  }
}
if(initial.get('country'))$('country').add(new Option(initial.get('country'),initial.get('country'),true,true));
function setDates(){
  const today=pacificDate(),last=shift(today,-1),period=$('period').value,mode=$('compareMode').value;
  for(const id of dateIds)$(id).max=last;
  let a=$('start').value||shift(last,-27),b=$('end').value||last;
  if(period!=='custom'){
    b=last;
    if(period==='month'){b=shift(today.slice(0,8)+'01',-1);a=b.slice(0,8)+'01'}
    else if(period==='ytd')a=today.slice(0,4)+'-01-01';
    else if(period.endsWith('m'))a=calendarShift(today,-parseInt(period));
    else a=shift(today,-Number(period));
  }
  $('start').value=a;$('end').value=b;
  let c=shift(a,-days(a,b)),d=shift(a,-1);
  if(mode==='month'||(mode==='previous'&&isMonth({start:a,end:b}))){
    d=shift(a.slice(0,8)+'01',-1);c=d.slice(0,8)+'01';
  }else if(mode==='year'){c=calendarShift(a,-12);d=calendarShift(b,-12)}
  if(mode!=='custom'||!$('compareStart').value||!$('compareEnd').value){$('compareStart').value=c;$('compareEnd').value=d}
  $('primaryDates').hidden=period!=='custom';$('secondaryDates').hidden=mode!=='custom';
  $('apply').hidden=period!=='custom'&&mode!=='custom';
}
let A,B,tab,selection,seq=0,timer,warmTimer;
const fmt=(n,places=1)=>Number.isFinite(n)?n.toLocaleString('en-US',{maximumFractionDigits:places}):'—';
const value=(n,unit='')=>Number.isFinite(n)?fmt(unit==='%'?100*n:n,unit==='%'?2:1)+unit:'—';
const lengthOf=r=>days(r.start,r.end);
const different=()=>B&&lengthOf(A)!==lengthOf(B);
function delta(a,b,unit='',inverse=false){
  if(!Number.isFinite(a)||!Number.isFinite(b))return node('span','—','flat');
  const n=a-b,absolute=!b||unit==='%'||unit==='s'||unit==='pos';
  const amount=Math.abs(unit==='%'?100*n:absolute?n:n/b*100);
  const text=n?(n>0?'↑ ':'↓ ')+(amount<.005?'<0.01':fmt(amount,2))+(unit==='%'?' pp':absolute?(unit==='s'?'s':''):'%'):'→ 0';
  const badge=node('span',text,'delta '+(!n?'flat':(n>0)!==inverse?'up':'down'));
  badge.title='From '+value(b,unit==='pos'?'':unit)+' to '+value(a,unit==='pos'?'':unit);
  return badge;
}
const viewState=new Map();
const channelIcon='M3 6h18M6 12h12M9 18h6';
const searchIcon='M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6';
const segmentIcons={
  Overview:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  'Missing UTMs':searchIcon,'UTM Builder':'M12 4v16M4 12h16','Link Validator':'M4 12l5 5L20 6',
  Visitors:'M14 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M2 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2M18 4q5 3 0 6M20 14q3 2 2 6',
  Visits:'M3 3l7 18 3-8 8-3zM14 14l7 7',
  Pageviews:'M2 12Q12-4 22 12Q12 28 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  Channels:channelIcon,Channel:channelIcon,
  Sources:'M9 3h6v6H9zM12 9v4M5 16v-3h14v3M2 16h6v5H2zM16 16h6v5h-6z',
  Campaigns:'M3 8h5l12-5v16L8 14H3zM8 8v6M5 14l2 7h4l-2-6',
  Map:'M2 5l7-3 6 3 7-3v17l-7 3-6-3-7 3zM9 2v17M15 5v17',
  Countries:'M5 22V3q4-2 8 0t8 0v10q-4 2-8 0t-8 0',
  Regions:'M20 10q0 5-8 12Q4 15 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  Cities:'M2 21h20M4 21V3h10v18M14 10h6v11M8 7h2M8 11h2M8 15h2',
  'Both sources':'M3 6h4l6 6-6 6H3M13 12h8m-4-4 4 4-4 4',
  'fragomen.com':'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM2 12h20M12 2q-9 10 0 20 9-10 0-20',
  'click.fragomen.com':'M10 14l4-4M8 10l-4 4a4 4 0 0 0 6 6l4-4M10 8l4-4a4 4 0 0 1 6 6l-4 4',
  'All terms':searchIcon,'Organic search':searchIcon,
  Branded:'M3 3h9l10 10-9 9L3 12zM8 8h.1',
  'Non-branded':'M3 3l18 18M8 3h4l10 10-3 3M3 8v4l10 10 3-3',
  'AI assistants':'M10 4q1 9 9 9-8 1-9 9-1-8-8-9 7-1 8-9ZM19 2v6M16 5h6',
  Device:'M12 17H2V4h18v3M8 17v4M5 21h6M15 10h7v11h-7z'
};
function switcher(box,items,render,initialIndex=0){
  const bar=node('div',null,'row seg'),area=node('div');
  box.append(bar,area);
  const id=tab+':'+box.querySelector('h2').textContent+':'+box.querySelectorAll('.seg').length;
  function select(name){
    viewState.set(id,name);
    [...bar.children].forEach(b=>b.setAttribute('aria-pressed',String(b.textContent===name)));
    area.replaceChildren();render(area,name);
  }
  bar.setAttribute('role','group');
  bar.setAttribute('aria-label',box.querySelector('h2').textContent);
  items.forEach(item=>{
    const control=button(item,()=>select(item));
    const icon=svg('svg',{viewBox:'0 0 24 24','aria-hidden':true,fill:'none',stroke:'currentColor','stroke-width':1.8,'stroke-linecap':'round','stroke-linejoin':'round'});
    icon.append(svg('path',{d:segmentIcons[item]||channelIcon}));
    control.prepend(icon);bar.append(control);
  });
  select(items.includes(viewState.get(id))?viewState.get(id):items[initialIndex]);
}
let restore;
dialog.setAttribute('aria-label','Expanded panel');
dialog.onclose=()=>{restore?.();restore=null};
$('close').onclick=()=>dialog.close();
function panel(title,cls='',parent=root){
  const card=node('article',null,cls),head=node('div',null,'row cardhead');
  head.append(node('h2',title));
  const expand=button('⛶',()=>{
    const marker=document.createComment('panel');
    card.replaceWith(marker);$('expanded').append(card);expand.hidden=true;
    restore=()=>{marker.replaceWith(card);expand.hidden=false;if(document.activeElement===document.body)expand.focus({preventScroll:true})};
    dialog.showModal();
  });
  expand.className='end';expand.setAttribute('aria-label','Expand '+title);head.append(expand);card.append(head);parent.append(card);
  return card;
}
function csv(title,headers,rows){
  const cell=v=>{
    let text=String(v??'');
    if(typeof v==='string'&&/^[\s]*[=+@-]/.test(text))text="'"+text;
    return '"'+text.replaceAll('"','""')+'"';
  };
  const body=[headers,...rows].map(row=>row.map(cell).join(',')).join('\r\n');
  const a=node('a');a.download=title.toLowerCase().replace(/[^a-z0-9]+/g,'-')+'-'+A.start+'.csv';
  a.href=URL.createObjectURL(new Blob(['\ufeff',body],{type:'text/csv;charset=utf-8'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
}
function table(box,headers,rows,{limit=10,bars=false,search=false,empty='No records for these dates.'}={}){
  const tools=node('div',null,'row table-tools'),wrap=node('div',null,'wrap'),t=node('table'),head=t.createTHead().insertRow(),body=t.createTBody(),pager=node('div',null,'row pagination');
  const title=box.closest('article')?.querySelector('h2')?.textContent||'Report';
  t.setAttribute('aria-label',title+' · '+headers[0]);
  const fullHeaders=headers.map((h,i)=>['Prior','Change'].includes(h)&&i>1&&headers.length>8?
    headers[i-(h==='Change'&&headers[i-1]==='Prior'?2:1)]+' · '+h:h);
  const compactSort=node('select');
  compactSort.setAttribute('aria-label','Sort '+title);
  compactSort.add(new Option('Sort by…',''));
  fullHeaders.forEach((h,i)=>compactSort.add(new Option(h,i)));
  const direction=button('↓',()=>head.cells[sort].firstChild.click());
  direction.disabled=true;direction.setAttribute('aria-label','Reverse sort order');
  compactSort.onchange=()=>{if(compactSort.value!=='')head.cells[Number(compactSort.value)].firstChild.click()};
  const sorting=node('div',null,'compact-sort');
  sorting.append(compactSort,direction);
  const text=x=>x instanceof Node?[...x.childNodes].map(v=>v.textContent).join(' · '):x;
  const raw=x=>x instanceof Node&&x.dataset.sort!==undefined?Number(x.dataset.sort):text(x);
  let list=rows.slice(),page=0,sort=-1,order=1,printAll=false;
  function draw(){
    body.replaceChildren();pager.replaceChildren();
    const max=Math.max(0,...list.map(r=>Number(raw(r[1]))||0));
    const visible=printAll?list:list.slice(page*limit,(page+1)*limit);
    if(!visible.length){const td=body.insertRow().insertCell();td.colSpan=headers.length;td.textContent=empty}
    for(const row of visible){
      const tr=body.insertRow();
      row.forEach((item,i)=>{
        const td=tr.insertCell();
        td.dataset.label=fullHeaders[i];
        if(['Covered','Tracked'].includes(item))td.className='up';
        if(['Before tracking','Partial','Unverified'].includes(item))td.className='warn';
        if(item==='Connection error')td.className='down';
        if(item instanceof Node)td.append(item);
        else td.textContent=typeof item==='number'?fmt(item):item??'—';
        if(i===0&&bars&&max>0){
          const bar=node('i',null,'meter');bar.style.width=100*(Number(raw(row[1]))||0)/max+'%';td.append(bar);
        }
      });
    }
    if(list.length>limit){
      const prev=button('Previous',()=>{page--;draw()}),next=button('Next',()=>{page++;draw()});
      prev.disabled=page===0;next.disabled=(page+1)*limit>=list.length;
      pager.append(node('small',(page*limit+1)+'–'+Math.min((page+1)*limit,list.length)+' of '+list.length),prev,next);
    }
  }
  function reorder(){
    if(sort>=0)list.sort((x,y)=>{
      const a=raw(x[sort]),b=raw(y[sort]);
      return order*(typeof a==='number'&&typeof b==='number'?a-b:String(a).localeCompare(String(b),'en',{numeric:true}));
    });
    page=0;draw();
  }
  headers.forEach((name,i)=>{
    const th=node('th');th.scope='col';
    th.append(button(name,()=>{
      order=sort===i?-order:i===0?1:-1;sort=i;
      for(const h of head.cells)h.removeAttribute('aria-sort');
      th.setAttribute('aria-sort',order===1?'ascending':'descending');
      compactSort.value=String(sort);direction.disabled=false;direction.textContent=order===1?'↑':'↓';reorder();
    }));head.append(th);
  });
  if(search){
    const input=node('input');input.type='search';input.placeholder='Search '+headers[0].toLowerCase().replace(' / ',' or ');input.setAttribute('aria-label',input.placeholder);
    input.oninput=()=>{list=rows.filter(r=>r.some(x=>String(text(x)).toLowerCase().includes(input.value.toLowerCase())));reorder()};tools.append(input);
  }
  const download=button('CSV ↓',()=>csv(title,fullHeaders,list.map(r=>r.map(text))));
  download.className='end';download.setAttribute('aria-label','Download '+title+' CSV');tools.append(download);
  wrap.append(t);box.append(tools,sorting,wrap,pager);
  const sizeTable=()=>{
    const tableWidth=wrap.clientWidth||wrap.closest('article')?.clientWidth;
    if(!tableWidth)return;
    const limit=headers.length>9?1130:headers.length>6?820:headers.length>=5?(headers.includes('Checked PT')?540:480):headers.includes('Next action')?640:340;
    const compact=tableWidth<limit;
    wrap.classList.toggle('stacked',compact);
    sorting.classList.toggle('active',compact&&rows.length>1);
  };
  const observer=new ResizeObserver(sizeTable);observer.observe(wrap);
  if(box.tagName==='DETAILS')box.addEventListener('toggle',sizeTable);
  t.printRows=all=>{printAll=all;draw()};draw();
}
function join(a=[],b=[],key='name'){
  const get=typeof key==='function'?key:r=>r[key];
  const one=new Map(a.map(r=>[get(r),r])),two=new Map(b.map(r=>[get(r),r]));
  return [...new Set([...one.keys(),...two.keys()])].map(k=>[k,one.get(k),two.get(k)]);
}
function numberCell(n,unit=''){
  const cell=node('span',value(n,unit));if(Number.isFinite(n))cell.dataset.sort=n;return cell;
}
function comparison(box,label,metric,rows,opts={}){
  if(['Type','Entry page'].includes(label))insight(box,leader(rows.map(([k,n])=>[k.textContent||k,n]),metric.toLowerCase()));
  if(label==='Page'){
    const first=rows[0];
    insight(box,!first?'No qualifying page lost visits.':different()?'The selected periods differ in length. Check visits per day before interpreting declines.':first[0].textContent+' lost '+fmt(first[2]-first[1])+' visits, the largest absolute drop among qualifying pages.');
  }
  const avg=different()&&opts.additive!==false;
  const baseline=B&&opts.baseline;
  const headers=[label,metric,...(B?['Prior','Change']:[]),...(avg?['Per day','Prior / day']:[]),...(baseline?['3-mo avg / month']:[])];
  table(box,headers,rows.map(([name,a,b,key])=>[name,a,...(B?[b,opts.covered&&!opts.covered(name)?'Partial':delta(a,b)]:[]),...(avg?[a==null?null:fmt(a/lengthOf(A),2),b==null?null:fmt(b/lengthOf(B),2)]:[]),...(baseline?[baseline(key,a)]:[])]),{bars:true,...opts});
}
function ranked(box,key,metric='Visits',opts={}){
  if(key!=='referrals'&&key!=='aiSources')byName(box,A[key],'current','visits',true);
  comparison(box,opts.label||'Source',metric,join(A[key],B?.[key]).map(([name,a,b])=>[name,a?.current??null,b?.current??null]),opts);
}
function kpi(box,a,b,unit='',additive=false,valid=true,overviewMetric=false){
  box.append(node('strong',value(a,unit),'value'));
  if(B){
    const line=node('div',null,'row');
    const unequal=overviewMetric&&different();
    const badge=!valid?node('small','Partial coverage','warn'):
      unequal&&!additive?node('small','Unequal periods','sub'):
      unequal&&Number.isFinite(a)&&Number.isFinite(b)?delta(a/lengthOf(A),b/lengthOf(B),unit):delta(a,b,unit);
    if(unequal&&additive&&valid)badge.append(' per day');
    line.append(badge,node('small','Prior '+value(b,unit)));box.append(line);
  }
  if(different()&&valid&&additive&&a!=null&&b!=null)box.append(node('small',fmt(a/lengthOf(A),2)+' vs. '+fmt(b/lengthOf(B),2)+' per day','sub'));
}
function buckets(r,items,metric,grain,zeroSince){
  const bins=new Map();
  function key(day){
    if(grain==='month')return day.slice(0,8)+'01';
    if(grain==='week')return shift(day,-((new Date(day).getUTCDay()+6)%7));
    return day;
  }
  for(let day=r.start;day<=r.end;day=shift(day,1)){
    const k=key(day);
    if(!bins.has(k))bins.set(k,{start:day,end:day,n:null});
    const bin=bins.get(k);bin.end=day;
    if(zeroSince&&day>=zeroSince)bin.n=0;
  }
  for(const row of items||[]){
    const bin=bins.get(key(row.date));
    if(bin&&Number.isFinite(row[metric]))bin.n=(bin.n||0)+row[metric];
  }
  return [...bins.values()].map(b=>[b.start+(b.end===b.start?'':' – '+b.end),b.n]);
}
function grain(r){return r.granularity||(lengthOf(r)>180?'month':lengthOf(r)>90?'week':'day')}
function windowReport(){return A}
function priorReport(){return B}
function chart(box,label,source,metric,zeroSince,A=windowReport(),B=priorReport(),priorOnly=false){
  if(B&&grain(A)!==grain(B)){
    box.append(node('p','Different time scales · Read each trend separately.','sep'));
    chart(box,label,source,metric,zeroSince,A,null);
    chart(box,label,source,metric,zeroSince,B,null,true);
    return;
  }
  const data=[A,...(B?[B]:[])].map(r=>buckets(r,source(r),metric,grain(r),zeroSince));
  const len=Math.max(...data.map(s=>s.length)),max=Math.max(1,...data.flat().map(v=>v[1]||0));
  if(!priorOnly)insight(box,readTrend(A,data[0],label),trendMethod);
  const legend=node('div',null,'row legend'),plot=node('div',null,'chart'),readout=node('div',null,'readout');
  const graph=svg('svg',{viewBox:'0 0 720 238',tabindex:0,role:'group','aria-label':label+'. Use left and right arrows to inspect values.'});
  let width=720;
  const x=i=>48+(width-68)*i/Math.max(1,len-1),y=n=>202-184*n/max;
  const markers=[A,B].map((r,j)=>data[j]?.map(([range])=>['users','views','sessions'].includes(metric)?(r?.campaignNotes||[]).filter(e=>e.date>=range.slice(0,10)&&e.date<=range.slice(-10)):[]));
  const seriesGroups=[];
  function caption(px,py,text,anchor='end'){const e=svg('text',{x:px,y:py,'text-anchor':anchor});e.textContent=text;graph.append(e)}
  const shown=data.map(()=>true);
  data.forEach((series,j)=>{
    const g=svg('g',{}),color=j||priorOnly?'#a0b5c6':'#69dcfa';
    seriesGroups.push({g,series,color,j});
    const btn=button((j||priorOnly?'Comparison':'Current')+' · '+grain(j?B:A),()=>{
      if(shown[j]&&shown.filter(Boolean).length===1)return;
      shown[j]=!shown[j];btn.setAttribute('aria-pressed',String(shown[j]));g.style.display=shown[j]?'':'none';inspect(index);
    });
    if(data.length===1){btn.disabled=true}
    btn.className='key'+(j||priorOnly?' prior':'');btn.setAttribute('aria-pressed','true');legend.append(btn);
  });
  const cursor=svg('line',{y1:12,y2:202,'stroke-dasharray':'3 3'});graph.append(cursor);
  let index=0;
  function inspect(i){
    index=Math.max(0,Math.min(len-1,i));cursor.setAttribute('x1',x(index));cursor.setAttribute('x2',x(index));
    readout.replaceChildren();
    data.forEach((s,j)=>{if(shown[j]&&s[index])readout.append(node('span',s[index][0]+' · '+fmt(s[index][1])+' '+label.toLowerCase(),'key'+(j||priorOnly?' prior':'')))});
    markers.forEach((rows,j)=>{
      if(shown[j])for(const e of rows?.[index]||[])readout.append(node('span',(j||priorOnly?'Comparison':'Selected')+' · '+campaignLabel(e),'campaign-tip'));
    });
    if(B&&shown.every(Boolean)&&grain(A)===grain(B)&&(!zeroSince||B.start>=zeroSince))readout.append(delta(data[0][index]?.[1],data[1][index]?.[1]));
  }
  readout.classList.add('row');readout.setAttribute('aria-live','polite');
  graph.onpointermove=e=>{const pt=new DOMPoint(e.clientX,e.clientY).matrixTransform(graph.getScreenCTM().inverse());inspect(Math.round((pt.x-48)/(width-68)*(len-1)))};
  graph.onkeydown=e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();inspect(index+(e.key==='ArrowLeft'?-1:1))}};
  index=data[0].length-1;
  function renderPlot(){
    if(!plot.clientWidth)return;
    width=Math.max(240,Math.min(1120,plot.clientWidth));
    graph.setAttribute('viewBox','0 0 '+width+' 238');
    graph.replaceChildren();
    for(const tick of new Set([0,Math.floor(max/2),max])){
      graph.append(svg('line',{x1:48,x2:width-20,y1:y(tick),y2:y(tick)}));
      caption(40,y(tick)+4,fmt(tick));
    }
    const ticks=width<410?[0,len-1]:[0,Math.floor((len-1)/2),len-1];
    for(const i of new Set(ticks)){
      const stamp=(data[0][i]?.[0]||data[1]?.[i]?.[0]||'').slice(0,10);
      if(stamp)caption(x(i),228,dateText(stamp).split(',')[0],i===0?'start':i===len-1?'end':'middle');
    }
    for(const {g,series,color,j} of seriesGroups){
      g.replaceChildren();
    let d='',pen=false;
    series.forEach(([,n],i)=>{
      if(n==null){pen=false;return}
      d+=(pen?'L':'M')+x(i)+' '+y(n)+' ';pen=true;
      const events=markers[j][i];
      if(events.length){
        const mark=svg('circle',{cx:x(i),cy:y(n),r:8,fill:'#ffce78',stroke:'#092636','stroke-width':2});
        const title=svg('title',{});title.textContent=events.map(campaignLabel).join(' / ');mark.append(title);
        mark.onclick=mark.onpointerenter=()=>inspect(i);g.append(mark);
      }else if(len<45||series[i-1]?.[1]==null)g.append(svg('circle',{cx:x(i),cy:y(n),r:3,fill:color}));
    });
    g.append(svg('path',{d,stroke:color,'stroke-width':2,'stroke-dasharray':j||priorOnly?'6 5':'none',fill:'none','vector-effect':'non-scaling-stroke'}));graph.append(g);

    }
    graph.append(cursor);inspect(index);
  }
  if(markers.some(rows=>rows?.some(events=>events.length)))legend.append(node('small','● Campaign activity','campaign-key'));
  plot.append(graph,readout);box.append(legend,plot);
  const resize=new ResizeObserver(renderPlot);resize.observe(plot);
  if(!data.some(series=>series.some(([,n])=>n!=null))){
    legend.hidden=true;plot.hidden=true;
    box.append(node('p','No measured values for these dates.','empty'));
  }
  if(!plot.hidden&&data.some(s=>s.some(([,n])=>n==null)))plot.append(node('small','Gaps indicate dates without measurement. Zero values are shown on the baseline.','sub'));
  const details=node('details');details.append(node('summary','Exact values & CSV'));box.append(details);
  table(details,['Date',label,...(B?['Comparison date','Prior']:[])],Array.from({length:len},(_,i)=>[...(data[0][i]||['—',null]),...(B?data[1][i]||['—',null]:[])]));
}
const markets={US:'🇺🇸 United States',UK:'🇬🇧 United Kingdom',AU:'🇦🇺 Australia'};
function tracking(box){
  const begins='2026-12-10';
  box.append(node('p',A.end<begins?'Tracking began after this period.':(A.start<'2026-12-11'||B?.start<'2026-12-11'?'Partial coverage · ':'')+'Marketo submission attempts since Dec 10, 2026. Launch tests excluded.','sep'));
}
const benchmarkHead='3-mo avg / month';
const benchDates=()=>dateText(A.benchmark.start)+' – '+dateText(A.benchmark.end);
function benchmarkDelta(result){
 if(result.reference===undefined)return null;
 const badge=delta(result.selected,result.reference);
 const mode=result.daily?'daily':'monthly';
 badge.title='Selected '+mode+' average '+fmt(result.selected,4)+' · Benchmark '+fmt(result.reference,4);
 badge.append(document.createTextNode(result.daily?' per day':' vs. avg'));
 return badge;
}
function benchmarkCell(n,sum){
 const result=benchmark(A,A.covered&&!A.errors.ga4?n:null,sum);
 const cell=numberCell(result.monthly);
 const change=benchmarkDelta(result);
 if(change){cell.className='wr-avg-cell';cell.append(change)}
 return cell;
}
function averageFor(group){
 if(!B||!A.benchmark)return null;
 return (key,n)=>benchmarkCell(n,A.history?.[group]?.[key]);
}
function benchmarkCaption(box,group,since){
 if(!B||!A.benchmark||!since)return;
 const first=eligible(since),waiting=A.start<first;
 const message=waiting?'First eligible report starts '+dateText(first)+'.':
 !A.history?.[group]?'Complete history unavailable.':isMonth(A)?'Change vs. monthly average.':'Change compares daily averages.';
 const note=node('div',null,'wr-average');
 note.append(node('strong',waiting?'Building history':'3-month average'),node('small',benchDates(),'sub'),node('span',message,waiting?'warn':'sub'));
 box.append(note);
}
function showBenchmark(box,key){
 if(!B||!A.benchmark)return;
 const search=key==='search',unique=key==='users';
 const covered=search?!A.errors.gsc&&A.gscThrough===A.end&&A.gscFrom===A.start&&A.nonBranded?.complete!==false:A.covered&&!A.errors.ga4;
 const n=search?A.nonBranded?.current:key==='ai'?A.ai?.current:A.current?.[key];
 const result=benchmark(A,covered?n:null,search?A.searchHistory?.search:A.history?.[key],unique);
 const note=node('div',null,'wr-average'),head=node('div',null,'row');
 head.append(node('strong','3-month average'),node('b',fmt(result.monthly)+(result.monthly!=null?' / month':'')));
 note.append(head,node('small',benchDates(),'sub'));
 const change=benchmarkDelta(result);
 if(change){
  if(result.daily)note.append(node('span',fmt(result.selected,2)+' vs. '+fmt(result.reference,2)+' per day','sub'));
  note.append(change);
  if(n<30||result.monthly<30)note.append(node('small','Low volume · Interpret changes with care.','sub'));
 }else note.append(node('span',result.monthly==null?'Waiting for three complete months.':!covered?'Partial coverage · Change unavailable.':'Select a full calendar month to compare unique visitors.','sub'));
 box.append(note);
}
function actions(box){
  comparison(box,'Action','Events',join(A.actions,B?.actions).map(([k,a,b])=>{
    const name=node('span',k);
    name.dataset.since=(a||b).since;name.append(node('small','Since '+(a||b).since,'sub'));
    return [name,a?.count,b?.count,k];
  }),{additive:false,baseline:averageFor('actions'),covered:name=>A.start>name.dataset.since&&B.start>name.dataset.since});
  benchmarkCaption(box,'actions',A.actions?.map(a=>a.since).sort().at(-1)||'2026-11-26');
  byName(box,A.actions,'count','events');
  box.append(node('small','Launch windows may include tests. A dash means no measurement.','sub'));
}
function campaignLabel(e){
  return dateText(e.date)+' · '+e.name+' · '+fmt(e.sessions)+' of '+fmt(e.total)+' sessions ('+fmt(100*e.sessions/e.total)+'%)'+(e.baseline?' · All traffic':' · Detected');
}
function emailNote(box,r,prior=false){
  if(!r||r.errors.ga4)return;
  for(const e of r.campaignNotes||[]){
    const card=node('details',null,'campaign-event');
    const heading=node('summary',(prior?'Comparison':'Selected')+' · '+campaignLabel(e));
    card.append(heading);box.append(card);
    if(!e.baseline){
      card.append(node('p','This day exceeded 3× the median of at least seven observed days. One named campaign accounted for more than half of sessions. Confirm the send in the campaign log.'));continue;
    }
    const peak=Math.max(...e.hours),hour=e.hours.indexOf(peak);
    card.append(node('p','Email campaign · '+e.source+' · '+fmt(e.landing)+' sessions started on '+e.path+'.'));
    card.append(node('h3','Hourly campaign sessions · PT'),node('p',fmt(peak)+' sessions between '+hour+' and '+(hour+1)+' AM. The send time is pending confirmation.','sub'));
    const bars=node('div',null,'hour-bars'),out=node('p',null,'hour-output');
    out.setAttribute('aria-live','polite');
    e.hours.forEach((count,i)=>{
      const label=String(i).padStart(2,'0')+':00 PT · '+(count==null?'No row reported':fmt(count)+(count===1?' session':' sessions'));
      const focus=()=>{out.textContent=label};
      const col=button('',focus);
      col.title=label;col.setAttribute('aria-label',label);col.onfocus=col.onpointerenter=focus;
      const bar=node('i');bar.style.height=(100*count/peak)+'%';
      if(count===peak){col.className='peak';focus()}
      col.append(bar,node('span',i%4===0?String(i).padStart(2,'0'):''));bars.append(col);
    });
    card.append(bars,out,node('p',fmt(e.engaged)+' engaged sessions. Email scanner activity remains unverified.','sub'),node('small','GA4 snapshot · Dec 16, 2026 · All WorkRight traffic, independent of the traffic preview. Hourly counts are estimated separately.','sub'));
    const exact=node('details');exact.append(node('summary','Hourly values & CSV'));card.append(exact);
    table(exact,['Hour (PT)','Sessions'],e.hours.map((v,i)=>[String(i).padStart(2,'0')+':00',v]),{limit:24});
  }
}
function overview(notes){
  const complete=[A,B].filter(Boolean).every(r=>!r.errors.ga4&&r.start>='2026-03-06'&&r.covered!==false);
  function explain(box,key){
    if(!notes?.[key])return showBenchmark(box,key);
    if(key==='search')insight(box,notes[key]);else box.append(node('p',notes[key],'wr-explanation'));
    showBenchmark(box,key);
  }
  const hero=panel('Audience','wide hero');
  switcher(hero,['Visitors','Visits','Pageviews'],(area,label)=>{
    const metric={Visitors:'users',Visits:'sessions',Pageviews:'views'}[label];
    kpi(area,A.current?.[metric],B?.current?.[metric],'',metric!=='users',complete,true);
    explain(area,metric);
    chart(area,label,r=>r.daily,metric);
    emailNote(area,A);emailNote(area,B,true);
  });
  const search=panel('Non-branded search clicks','third');
  kpi(search,A.nonBranded?.current,B?.nonBranded?.current,'',true,[A,B].filter(Boolean).every(r=>r.gscThrough===r.end&&r.gscFrom===r.start&&r.nonBranded?.complete!==false),true);
  explain(search,'search');
  const pairs=[['Selected',A.nonBranded?.current],...(B?[['Comparison',B.nonBranded?.current]]:[])];
  const max=Math.max(1,...pairs.map(r=>r[1]||0));
  for(const [i,[name,n]] of pairs.entries()){
    search.append(node('small',name+' · '+fmt(n),'sub'));
    const bar=node('i',null,'meter'+(i?' priorbar':''));bar.style.width=100*(n||0)/max+'%';search.append(bar);
  }
  search.append(node('small','Reported terms excluding Fragomen and WorkRight. Finalized through '+(A.gscThrough||'unavailable')+'.','sep sub'));
  const ai=panel('AI assistant visits','third');
  kpi(ai,A.ai?.current,B?.ai?.current,'',true,complete,true);explain(ai,'ai');ranked(ai,'aiSources','Visits',{limit:3});
  byName(ai,A.aiSources,'current','visits',true);
  const summary=node('section',null,'insight');
  const header=node('div',null,'row wr-insight-head');
  const link=node('a','View GA4 Insights ↗','wr-google');
  link.href='https://analytics.google.com/analytics/web/#/a385841514p526321443/insights/hub';
  link.target='_blank';link.rel='noopener noreferrer';
  link.setAttribute('aria-label','View GA4 Insights in a new tab. WorkRight Analytics access required.');
  header.append(node('h2','Dashboard insights'),link);summary.append(header);
  const observations=node('div',null,'wr-observations');
  for(const text of notes?.highlights||['Insights are unavailable for this report.'])observations.append(node('p',text));
  summary.append(observations);
  if(notes?.rules){
    const rules=notes.rules,method=node('details',null,'wr-method');
    method.append(node('summary','How these insights are calculated'),node('small',
      'The dashboard flags changes over '+fmt(100*rules.change)+'%, campaign shares above '+fmt(100*rules.majority)+'% and engagement below '+fmt(100*rules.engagement)+'%. Trends require '+rules.minCount+' observations per period. Unequal ranges use daily averages for additive counts. Unique visitors are compared over equal ranges only. Benchmarks use the three full calendar months before the selected start. These are descriptive checks. Google’s own insights open separately and require property access.','sub'));
    summary.append(method);
  }
  root.append(summary);
  const forms=panel('Get Started by market','half');
  comparison(forms,'Market','Attempts',join(A.getStarted?.regions,B?.getStarted?.regions,'market').map(([m,a,b])=>[markets[m],a?.count,b?.count,m]),{additive:false,baseline:averageFor('regions'),covered:()=>A.start>=A.firstFullDay&&B.start>=B.firstFullDay});
  benchmarkCaption(forms,'regions',A.trackingStart);tracking(forms);
  insight(forms,A.start<A.firstFullDay?attempt(A,A.getStarted?.count):leader((A.getStarted?.regions||[]).map(x=>[x.market,x.count]),'attempts',true));
  actions(panel('Key website actions','half'));
  actionBreakdown(false);formTypes();
}
function actionBreakdown(byPage){
 const field=byPage?'actionPages':'ranking',box=panel(byPage?'Actions by page':'Campaigns by tracked actions');
 if(!A[field]||!A.actions){box.append(node('p','Breakdown unavailable or totals could not be reconciled.','warn'));return}
 const labels=[...A.actions.map(a=>a.name),'Get Started attempts'];
 box.append(node('p',byPage?'Page where the event occurred. The entry page may differ.':'GA4 session campaign · Event counts include repeats. Marketing review is pending.'),
 node('small','Guide requests since Nov 26, 2026 · Assessments since Nov 26 · Email signups since Nov 25 · Get Started since Dec 10. Only documented Get Started tests are excluded.','sub'));
 if(A.qaReview)box.append(node('p',A.qaReview,'warn'));
 const display=(target,market)=>segment(target,'Action to compare',['All tracked actions',...labels],(area,label)=>{
  const i=labels.indexOf(label);
  const since=r=>i<0||i===4?r.trackingStart:r.actions[i].since;
  const partial=r=>r&&r[field]&&r.start<=since(r);
  const has=r=>r?.[field]&&r.end>=(i<0?'2026-11-25':since(r));
  const count=(r,row)=>!has(r)?null:!row?0:i<0?row.values.reduce((a,n)=>a+(n||0),0):row.values[i];
  const items=r=>r?.[field]?.filter(x=>!byPage||market==='All paths'||(x.name?.match(/^\/(us|uk|au)(?:\/|$)/)?.[1]?.toUpperCase()||(x.name?'Global':'Unknown'))===market);
  const bench=!byPage&&B&&A.benchmark;
  if(bench)benchmarkCaption(area,'ranking',since(A));
  if(!has(A)){area.append(node('p','Before tracking began for this selection.'));return}
  if(partial(A)||partial(B)||B&&!has(B))area.append(node('p','Incomplete tracking window · Compare observed counts only. A dash means unavailable.','warn'));
  const rows=join(items(A),items(B)).map(([k,a,b])=>({k,a,b,n:count(A,a),p:count(B,b)})).sort((x,y)=>y.n-x.n||(y.a?.visits||0)-(x.a?.visits||0));
  const unknown=rows.find(x=>!x.k)?.n||0,total=rows.reduce((s,x)=>s+x.n,0);
  insight(area,!total?'No actions recorded for this selection. Check tracking dates before comparing.':
   !byPage&&unknown>=total/2?fmt(unknown/total*100,1)+'% of observed events lack a reportable campaign. Check link tags before allocating spend.':
   leader(rows.filter(x=>x.k).map(x=>[x.k,x.n]),'events')+(partial(A)?' Tracking covers only part of this window.':''));
  area.append(node('h3',byPage?total+' events on selected paths':(total-unknown)+' of '+total+' events with a named campaign'));
  if(!byPage)area.append(node('p',unknown+' without a publishable campaign name. Only named campaigns with events receive a rank.'));
  let rank=0,last=null;
  const ordered=byPage?rows:[...rows.filter(x=>x.k&&x.n),...rows.filter(x=>!x.k),...rows.filter(x=>x.k&&!x.n)];
  table(area,[byPage?'Event page':'Session campaign',i<0?'Events':label,...(B?['Prior']:[]),...(bench?[benchmarkHead]:[]),...(!byPage?['Visits',...(B?['Prior visits']:[])]:[]),...(i<0?['Guide','Assessment','Webinar','Newsletter','Attempts']:[])],
   ordered.map(({k,a,b,n,p},index)=>{
    if(n!==last){last=n;rank=index+1}
    const title=byPage?k||'Unknown page':!k?'Unattributed / withheld':(n?'#'+rank+'  ':'')+k;
    return [title,n,...(B?[p]:[]),...(bench?[benchmarkCell(partial(A)?null:n,campaignTotal(A,k,i))]:[]),...(!byPage?[a?.visits??0,...(B?[B[field]?b?.visits??0:null]:[])]:[]),...(i<0?a?.values||[...A.actions.map(t=>t.count===null?null:0),A.end<A.trackingStart?null:0]:[])];
   }),{bars:true,limit:8,search:true,empty:'No recorded actions on these paths.'});
 });
 if(byPage)segment(box,'Page region',['All paths','US','UK','AU','Global','Unknown'],display);
 else display(box);
}
function formTypes(){
 const box=panel('Request types');
 box.append(node('p','Guide requests have a success signal. Sales still needs to classify Get Started as demo or contact.'),
 node('small','Marketo onSubmit counts attempts. UK and AU share a form ID and use different regional paths.','sub'));
 insight(box,Number.isFinite(A.getStarted?.count)?fmt(A.getStarted.count)+' observed attempts remain unclassified by intent. '+(A.getStarted.count?'Confirm the form mapping with Sales.':'Demo and contact totals remain unknown.'):'Demo and contact counts require verified tracking and form mapping.');
 if(A.getStarted?.regions?.length)rolePreview(box);
 const metric=(r,m)=>r?.getStarted?.regions.find(v=>v.market===m)?.count;
 const avg=(group,key,n)=>B&&A.benchmark?[averageFor(group)(key,n)]:[];
 table(box,['Type','Events',...(B?['Prior']:[]),...(B&&A.benchmark?[benchmarkHead]:[]),'Since','Signal'],[
 ['Guide requests',A.actions?.[0]?.count,...(B?[B.actions?.[0]?.count]:[]),...avg('actions','Guide requests',A.actions?.[0]?.count),'Nov 26, 2026','Webflow success'],
 ...['US','UK','AU'].map(m=>['Unclassified · '+m,metric(A,m),...(B?[metric(B,m)]:[]),...avg('regions',m,metric(A,m)),'Dec 10, 2026','Marketo '+(m==='US'?'3481':'3586')+' · attempt']),
 ...['Demo requests','Contact requests'].map(n=>[n,null,...(B?[null]:[]),...(B&&A.benchmark?[null]:[]),'Pending','Awaiting mapping'])
 ]);
 if(B&&A.benchmark)box.append(node('small','3-month average · '+benchDates()+'. '+(A.start<eligible(A.trackingStart)?'First eligible reports start '+dateText(eligible('2026-11-26'))+' for guides and '+dateText(eligible(A.trackingStart))+' for Get Started. ':'')+'Demo and contact types require mapping.','sep sub'));
}
function activity(){
 actionBreakdown(true);
 const box=panel('CTA and calculator activity');
 box.append(node('p','Scorecard mapping and start tracking are pending validation. Results reached follows Profile → Hygiene → Results. Step views include revisits. A dash means no event was observed or tracking is unverified.'));
 if(!A.intent){box.append(node('p','Activity unavailable.'));return}
 byName(box,A.intent.filter(x=>x.key.startsWith('cta_')),'count','clicks');
 table(box,['Interaction','Events',...(B?['Prior']:[]),'GA4 event'],join(A.intent,B?.intent).map(([name,a,b])=>[name,a.count,...(B?[b?.count]:[]),a.key]),{bars:true});
}
function reviewList(){
 const box=panel('Monthly review · 10 minutes');
 box.append(node('p','Local to this browser. Record the owner and next action for any exception.'));
 const key='wr-review-'+A.start+'-'+A.end+(A.quality==='all'?'':'-'+A.quality);
 let state={};
 try{state=JSON.parse(localStorage.getItem(key)||'{}')}catch{}
 const status=node('small','','sub'),tasks=['Check GA4 and Search Console dates','Verify internal traffic settings','Review unusual locations and spikes','Check email, partner and QR tags','Check US, UK and AU attempts and test exclusions','Assign unresolved issues'];
 const update=()=>{status.textContent=tasks.filter((_,i)=>state[i]).length+' / 6 reviewed · '+A.start+' – '+A.end;const next=tasks.find((_,i)=>!state[i]);insight(box,next?'Next check · '+next+'.':'All six checks are marked reviewed. Follow up on recorded exceptions.')};
 function control(parent,label,type,id){
  const l=node('label'),input=node('input');input.type=type;
  const prop=type==='checkbox'?'checked':'value';
  input[prop]=state[id]??(type==='date'?pacificDate():type==='checkbox'?false:'');
  state[id]=input[prop];
  input.oninput=()=>{state[id]=input[prop];update();try{localStorage.setItem(key,JSON.stringify(state))}catch{status.textContent='Local storage unavailable'}};
  l.append(input,document.createTextNode(label));if(type!=='checkbox')l.prepend(l.lastChild);
  parent.append(l);
 }
 const timerRow=node('div',null,'row review-controls'),clock=node('output'),elapsed=()=>Math.floor(((state.ms||0)+(state.running?Math.max(0,Date.now()-state.running):0))/1000);
 const tick=()=>{const seconds=elapsed();clock.textContent=String(Math.floor(seconds/60)).padStart(2,'0')+'∶'+String(seconds%60).padStart(2,'0')+' / 10 min';clock.className=seconds>600?'warn':'sub'};
 const persist=()=>{try{localStorage.setItem(key,JSON.stringify(state))}catch{status.textContent='Local storage unavailable'}};
 const toggle=button(state.running?'Pause timer':'Start timer',()=>{
  if(state.running){state.ms=(state.ms||0)+Date.now()-state.running;state.running=0}
  else state.running=Date.now();
  toggle.textContent=state.running?'Pause timer':'Start timer';tick();persist()
 });
 timerRow.append(toggle,clock,button('Reset timer',()=>{state.ms=state.running=0;toggle.textContent='Start timer';tick();persist()}));
 tick();const interval=setInterval(()=>{if(!box.isConnected)clearInterval(interval);else if(state.running)tick()},1000);
 box.append(timerRow,node('small','Pause before leaving. Use roles and issue IDs only. Do not enter personal or confidential details.','sub'));
 const top=node('div',null,'row');control(top,'Review date','date','date');control(top,'Reviewer role','text','role');box.append(top,status);
 tasks.forEach((t,i)=>{const r=node('div',null,'review-task');control(r,(i===0||i===5?'1 min · ':'2 min · ')+t,'checkbox',i);control(r,'Owner / next action','text','note'+i);box.append(r)});
 update();
 box.append(button('Export review CSV',()=>csv('Monthly review',['Start','End','Date','Reviewer role','Elapsed seconds','Traffic filter','Check','Reviewed','Owner / next action'],tasks.map((t,i)=>[A.start,A.end,state.date,state.role,elapsed(),A.quality,t,state[i]?'Yes':'No',state['note'+i]]))));
}
function segment(box,title,options,draw){
  const label=node('label',title),select=node('select'),area=node('div');
  const id=tab+'-'+title;
  for(const opt of options)select.add(new Option(opt,opt));
  if(options.includes(viewState.get(id)))select.value=viewState.get(id);
  label.append(select);box.append(label,area);
  select.onchange=()=>{viewState.set(id,select.value);area.replaceChildren();draw(area,select.value)};select.onchange();
}
const mapData=fetch(mount+'/map.json').then(res=>res.json()).catch(()=>[]);
const countryCodes=new Map();
const formatter=new Intl.DisplayNames(['en'],{type:'region'});
for(const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ')for(const d of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'){
  const code=c+d,name=formatter.of(code);if(name!==code&&!countryCodes.has(name))countryCodes.set(name,code);
}
for(const [name,code] of Object.entries({'United Kingdom':'GB','United States':'US',Russia:'RU',France:'FR',Germany:'DE',Palestine:'PS',Türkiye:'TR','Hong Kong':'HK',Macao:'MO',Serbia:'RS'}))countryCodes.set(name,code);
function flag(name){const code=countryCodes.get(name);return code?Array.from(code,c=>String.fromCodePoint(c.charCodeAt(0)+127397)).join('')+' ':''}
async function world(area){
  const shapes=await mapData;
  if(!area.isConnected)return;
  if(!shapes.length){area.append(node('p','Map unavailable. Open Countries for exact values.'));return}
  const colors=['#304354','#185e7d','#208fb4','#4bc7e6','#adf5ff'];
  const maps=node('div',null,'grid');area.append(maps);
  for(const [j,r] of [A,B].filter(Boolean).entries()){
    const block=node('div',null,B?'half':''),graphic=svg('svg',{viewBox:'0 -105 720 455',class:'map',role:'group','aria-label':'Visits by country'});
    const tip=node('p','Select a country or use the arrow keys.');
    tip.setAttribute('aria-live','polite');
    const regions=[];
    const counts=new Map((r.countries||[]).map(row=>[row.name,row.current]));
    block.append(node('small',j?'Comparison':'Selected'),graphic,tip);maps.append(block);
    for(const [code,name,d] of shapes){
      const region=/^[A-Z]{2}$/.test(code)?formatter.of(code):name;
      const key=[region,name,code==='PS'?'Palestine':null,code==='TR'?'Türkiye':null].find(n=>counts.has(n))||region;
      const n=counts.get(key),label=flag(key)+key+' · '+(n==null?'No reported visits':fmt(n)+' visits');
      const shape=svg('path',{d,fill:colors[n>=1000?4:n>=100?3:n>=10?2:n?1:0],stroke:'#0b2130','stroke-width':.6,'aria-label':label});
      shape.setAttribute('role','img');
      if(n){shape.setAttribute('tabindex',regions.length?'-1':'0');regions.push(shape)}
      shape.onfocus=shape.onpointerenter=shape.onclick=()=>tip.textContent=label;graphic.append(shape);
    }
    graphic.onkeydown=e=>{
      const i=regions.indexOf(e.target);
      if(i<0||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
      e.preventDefault();
      const next=regions[(i+(['ArrowRight','ArrowDown'].includes(e.key)?1:-1)+regions.length)%regions.length];
      regions.forEach(path=>path.setAttribute('tabindex',path===next?'0':'-1'));next.focus();
    };
  }
  const scale=node('div',null,'row sep');area.append(scale);
  ['No data','1–9','10–99','100–999','1,000+'].forEach((text,i)=>{const item=node('span',text,'scale'),key=node('i');key.style.background=colors[i];item.prepend(key);scale.append(item)});
}
// Only infer zero when another channel confirms traffic for that filtered day.
function dailyVisits(report,series,selection){
  if(report.errors?.ga4||!Array.isArray(series))return [];
  const totals=new Map();
  for(const row of report.trend||[]){
    if(Number.isFinite(row.current))totals.set(row.date,0);
  }
  for(const row of series){
    if((selection==null||row.name===selection)&&Number.isFinite(row.current)){
      totals.set(row.date,(totals.get(row.date)||0)+row.current);
    }
  }
  return Array.from(totals,([date,current])=>({date,current}));
}
function traffic(){
  const countries=[...new Set([...(A.availableCountries||[]),...(B?.availableCountries||[]),$('country').value].filter(Boolean))].sort();
  const selected=$('country').value;$('country').replaceChildren(new Option('All countries',''));
  countries.forEach(n=>$('country').add(new Option(flag(n)+n,n)));$('country').value=selected;
  const channels=join(A.channels,B?.channels);
  segment(panel('Visits by channel'),'Channel',['All channels',...channels.map(r=>r[0])],(area,key)=>{
    const rows=r=>dailyVisits(r,r.trend,key==='All channels'?null:key);
    chart(area,'Visits',rows,'current');
  });
  switcher(panel('Acquisition','half'),['Channels','Sources','Campaigns'],(area,key)=>ranked(area,{Channels:'channels',Sources:'sources',Campaigns:'topCampaigns'}[key],'Visits',{label:key}));
  ranked(panel('Device use','half'),'devices','Visits',{label:'Device'});
  const geo=panel('Visits by location');
  switcher(geo,['Map','Countries','Regions','Cities'],(area,key)=>{
    byName(area,key==='Map'?A.countries:A[key.toLowerCase()],'current','visits',true);
    if(key==='Map'){world(area);return}
    const prop=key.toLowerCase(),total=r=>r?.[prop]?.reduce((s,v)=>s+v.current,0);
    table(area,[key,'Visits','Share',...(B?['Prior','Prior share','Change']:[])],join(A[prop],B?.[prop]).map(([name,a,b])=>[(key==='Countries'?flag(name):'')+name,a?.current,numberCell(a?.current/total(A),'%'),...(B?[b?.current,numberCell(b?.current/total(B),'%'),delta(a?.current,b?.current)]:[])]),{bars:true,search:true});
  });
  const ref=panel('Fragomen referrals');
  switcher(ref,['Both sources','fragomen.com','click.fragomen.com'],(area,key)=>{
    const source=r=>dailyVisits(r,r.referralTrend,key==='Both sources'?null:key);
    chart(area,'Visits',source,'current');ranked(area,'referrals');
  });
  const query=panel('Google search queries');
  query.append(node('p','Reviewed terms · All countries and devices · Finalized through '+(A.gscThrough||'unavailable')+(B?' vs. '+(B.gscThrough||'unavailable'):'')+'.'));
  switcher(query,['All terms','Branded','Non-branded'],(area,key)=>{
    const matches=join(A.queries,B?.queries,r=>r.term+'\n'+r.page).filter(([,a,b])=>key==='All terms'||/frag[ -]?omen|work[ -]?right/i.test((a||b).term)===(key==='Branded'));
    const terms=matches.map(([,a])=>a).filter(x=>x?.impressions>0).sort((a,b)=>b.impressions-a.impressions);
    const first=terms[0];
    insight(area,first?'“'+first.term+'” → '+first.page+' had '+fmt(first.impressions)+' impressions and '+fmt(first.clicks)+' clicks ('+fmt(100*first.clicks/first.impressions,2)+'% CTR) among reviewed results.'+(A.gscThrough!==A.end?' Coverage is partial.':''):'No reviewed impressions available for this filter.');
    const metrics=[['Clicks','clicks',''],['Impressions','impressions',''],['CTR','ctr','%'],['Position','position','pos']];
    table(area,['Term / landing page',...metrics.flatMap(([label])=>B?[label,'Prior','Change']:[label])],matches.map(([,a,b])=>{
      const r=a||b,name=node('span',r.term);name.append(node('small',r.page,'sub'));
      return [name,...metrics.flatMap(([,field,u])=>{
        const metric=item=>field==='ctr'?item?.clicks/item?.impressions:item?.[field];
        const current=metric(a),prior=metric(b),unit=u==='pos'?'':u;
        return [numberCell(current,unit),...(B?[numberCell(prior,unit),delta(current,prior,u,u==='pos')]:[])];
      })];
    }),{search:true,limit:10,empty:'No reviewed search terms match this selection.'});
  });
}
function pathLink(path,title){
  const a=node('a',title||path);a.href='https://www.fragomenworkright.com'+path;a.target='_blank';a.rel='noopener noreferrer';
  if(title&&title!==path)a.append(node('small',path,'sub'));return a;
}
function content(){
  const rows=join(A.pages,B?.pages,'path'),eligible=rows.filter(([,a,b])=>a?.sessions>=30&&(!B||b?.sessions>=30));
  const top=[...rows].sort((x,y)=>(y[1]?.sessions||0)-(x[1]?.sessions||0))[0]?.[1];
  const rate=[...eligible].sort((x,y)=>y[1].rate-x[1].rate)[0]?.[1];
  const growth=([,a,b])=>a.sessions/b.sessions-1;
  const rankedPages=B?[...eligible].sort((x,y)=>growth(y)-growth(x)):[];
  for(const [title,page,score] of [['Most visited',top,fmt(top?.sessions)+' visits'],['Highest engagement',rate,value(rate?.rate,'%')],...(B?[['Fastest growth',rankedPages.find(r=>growth(r)>0)?.[1],rankedPages.length?value(growth(rankedPages[0]),'%'):'—']]:[])]){
    const box=panel(title,B?'quarter':'third');if(page)box.append(node('strong',score,'value'),pathLink(page.path));else box.append(node('p','No qualifying page.'));
    insight(box,!page?'Review the visit threshold and comparison dates.':title==='Most visited'?fmt(page.engaged)+' of these visits were engaged.':title==='Highest engagement'?fmt(page.sessions)+' visits qualified this page for ranking.':fmt(B.pages.find(p=>p.path===page.path).sessions)+' prior visits vs. '+fmt(page.sessions)+' selected.');
  }
  const engagement=panel('Avg. engagement',B?'quarter':'third');
  kpi(engagement,A.time,B?.time,'s');
  insight(engagement,Number.isFinite(A.time)&&Number.isFinite(B?.time)?fmt(Math.abs(A.time-B.time),1)+' seconds '+(A.time===B.time?'difference':A.time>B.time?'longer':'shorter')+' per visit vs. prior.':A.summary?.sessions?fmt(A.summary.engaged)+' engaged visits out of '+fmt(A.summary.sessions)+'.':'No measured visit duration.');
  const pages=panel('Page performance');
  pages.append(node('p','Growth and engagement leaders require 30 visits per period. Categories are based on URL paths.'));
  pages.append(node('small','For exit counts, import GA4 Explore exports in Page exits below.','sub'));
  segment(pages,'Page region',['All paths','US','UK','AU','Global'],(scope,region)=>{
  segment(scope,'Content type',['All content',...new Set(rows.map(([,a,b])=>(a||b).type))],(area,type)=>{
    const filtered=rows.filter(([,a,b])=>(region==='All paths'||(a||b).market===region)&&(type==='All content'||(a||b).type===type)).sort((a,b)=>(b[1]?.sessions||0)-(a[1]?.sessions||0));
    const opportunity=filtered.map(([,a])=>a).filter(a=>a?.sessions>=30&&Number.isFinite(a.rate)).sort((a,b)=>a.rate-b.rate)[0];
    insight(area,opportunity?'Lowest engagement among pages with 30+ visits in this selection · '+opportunity.path+' ('+fmt(100*opportunity.rate,1)+'% of '+fmt(opportunity.sessions)+' visits). Review the entry experience.':'No selected page has 30 measured visits for an engagement review.');
    const labels=[['Visits','sessions',''],['Engaged visits','engaged',''],['Engagement rate','rate','%'],['Avg. time','time','s']];
    table(area,['Page',...labels.flatMap(([n])=>B?[n,'Prior','Change']:[n])],filtered.map(([path,a,b])=>[pathLink(path,(a||b).title),...labels.flatMap(([,field,u])=>[numberCell(a?.[field],u),...(B?[numberCell(b?.[field],u),delta(a?.[field],b?.[field],u)]:[])])]),{bars:true,search:true});
  });
  });
  exitsPanel();
  const other=panel('Inside Other pages');
  other.append(node('p','The category total counts each engaged session once. A session can visit several pages, so these rows overlap.'));
  const paths=rows.filter(([,a,b])=>(a||b).type==='Other pages').sort((x,y)=>(y[1]?.engaged||0)-(x[1]?.engaged||0));
  segment(other,'Page family',['All families',...new Set(paths.map(([,a,b])=>(a||b).family))],(area,family)=>{
    insight(area,leader(paths.filter(([,a])=>a&&(family==='All families'||a.family===family)).map(([k,a])=>[k,a.engaged]),'engaged visits'));
    table(area,['Path','Engaged visits',...(B?['Prior']:[]),'Region','Family'],paths.filter(([,a,b])=>family==='All families'||(a||b).family===family).map(([k,a,b])=>[k,a?.engaged,...(B?[b?.engaged]:[]),(a||b).market,(a||b).family]),{search:true,bars:true,limit:6});
  });
  if(B)comparison(panel('Largest traffic declines','half'),'Page','Visits',rankedPages.filter(r=>growth(r)<0).sort((a,b)=>(a[1].sessions-a[2].sessions)-(b[1].sessions-b[2].sessions)).slice(0,5).map(([path,a,b])=>[pathLink(path),a.sessions,b.sessions]));
  comparison(panel('Content types',B?'half':''),'Type','Engaged visits',join(A.types,B?.types).map(([key,a,b])=>[key,a?.engaged,b?.engaged]));
  switcher(panel('Search landing pages'),['Organic search','AI assistants'],(area,key)=>{
    const items=r=>r?.landing?.filter(t=>t.channel===key);
    comparison(area,'Entry page','Visits',join(items(A),items(B),'path').map(([path,a,b])=>[pathLink(path),a?.current,b?.current]));
  });
}
function leads(){
  for(const [key,name] of Object.entries(markets)){
    const item=r=>r?.regions?.find(m=>m.market===key),box=panel(name,'third');
    kpi(box,item(A)?.count,item(B)?.count,'',true,A.start>=A.firstFullDay&&(!B||B.start>=B.firstFullDay));
    box.append(node('small',A.end<A.trackingStart?'Before tracking':A.start<A.firstFullDay?'Partial · since Dec 10':'Full tracking window','sub'));
    const tests=item(A)?.tests;
    insight(box,attempt(A,item(A)?.count));
    if(tests)box.append(node('small',fmt(tests)+' QA '+(tests===1?'test':'tests')+' excluded','sub'));
  }
  const trend=panel('Get Started submissions');tracking(trend);
  segment(trend,'Form market',['All markets','US','UK','AU'],(area,market)=>{
    chart(area,'Attempts',r=>r.trend?.filter(t=>market==='All markets'||t.market===market),'count');
    const campaigns=r=>market==='All markets'?r?.allCampaignPerformance:r?.campaignPerformance?.filter(v=>v.market===market);
    area.append(node('h3',market==='All markets'?'All website visits by campaign':'Visits to the selected Get Started page'));
    performanceTable(area,'Campaign',campaigns(A),campaigns(B),'campaign');
    const records=r=>r?.campaigns?.filter(t=>t.count>0&&(market==='All markets'||t.market===market));
    area.append(node('h3','Attribution by market'));
    comparison(area,'Campaign · source / medium · market','Attempts',join(records(A),records(B),v=>[v.campaign,v.source,v.market].join(' · ')).map(([name,a,b])=>[name,a?.count,b?.count]),{additive:false,covered:()=>A.start>=A.firstFullDay&&B.start>=B.firstFullDay});
  });
  activity();
  const groups=panel('Attempts per website visit');
  groups.append(node('p','Rates require a full tracking window. A visitor may submit more than once.'));
  switcher(groups,['Channel','Device'],(area,key)=>performanceTable(area,key,A['by'+key],B?.['by'+key],'name'));
  actions(panel('Other website actions','half'));
  const funnel=panel('Commercial funnel','half');
  funnel.append(node('p','Pending validation · Verify ordered steps for the same user in one session before reporting completion rates.'),node('p','Website visit → Get Started view → Form start → Submission','sep'));
}
function performanceTable(area,label,one,two,key){
  if(label!=='Campaign'){
    const eligible=(one||[]).filter(x=>x.visits>=30&&Number.isFinite(x.submitRate));
    insight(area,A.start<A.firstFullDay?attempt(A,A.regions?.[0]?.count):!eligible.length?'No measured group has 30 visits for a rate comparison.':leader(eligible.map(x=>[x.name,x.count]),'attempts')+' Only groups with 30+ visits are included.');
  }
  const rows=join(one,two,key).sort((a,b)=>(b[1]?.count||0)-(a[1]?.count||0));
  table(area,[label,'Attempts','Visits','Rate',...(B?['Prior attempts','Prior visits','Prior rate','Rate change']:[])],rows.map(([name,a,b])=>[name,a?.count,a?.visits,numberCell(a?.submitRate,'%'),...(B?[b?.count,b?.visits,numberCell(b?.submitRate,'%'),delta(a?.submitRate,b?.submitRate,'%')]:[])]),{bars:true});
}
function health(){
  reviewList();
  const coverage=r=>['ga4','gsc'].map(key=>{
    const first=r[key+'From'],last=r[key+'Through'];
    return [key==='ga4'?'GA4':'Search Console',r.errors[key]?'Connection error':!first?'No rows':first>r.start||last<r.end?'Partial':'Covered',first,last,localTime(r.sourceChecks?.[key])];
  });
  for(const [i,r] of [A,B].filter(Boolean).entries()){
    const box=panel(i?'Comparison coverage':'Selected coverage',B?'half':'');
    const gaps=coverage(r).filter(row=>row[1]!=='Covered');
    insight(box,gaps.length?'Check '+gaps.map(row=>row[0]+' ('+row[1].toLowerCase()+')').join(' and ')+' before comparing periods.':'Both sources span the selected dates. Check individual event start dates separately.');
    table(box,['Source','Status','From','Through','Checked PT'],coverage(r));
    box.append(node('p','Dates show the first and last observations returned in this window.','sep'));
  }
  const dates=panel('Tracking timeline');
  const status=(r,since)=>r.end<since?'Before tracking':r.start<=since?'Partial':'Tracked';
  table(dates,['Form or action','Tracking began','Selected',...(B?['Comparison']:[])],[['Webinar and newsletter','2026-11-25'],['Guide and assessment','2026-11-26'],...Object.entries(markets).map(([k,name])=>[name+' · '+(k==='US'?'3481':'3586'),'2026-12-10'])].map(([n,s])=>[n,s,status(A,s),...(B?[status(B,s)]:[])]));
  dates.append(node('p','Get Started · Production checks on December 10 and 14. First full day December 11, 2026.','sep'));
  const tracked=['2026-11-25','2026-11-26','2026-12-10'].filter(s=>A.start>s&&(!B||B.start>s)).length;
  insight(dates,tracked+' of 3 rollout groups have full date coverage across the requested periods.');
  migrationPanel();
  const checks=panel('Traffic quality');
  comparison(checks,'Source','Sessions',[['Direct',A.direct?.count,B?.direct?.count],['No named campaign',A.untagged?.count,B?.untagged?.count]]);
  checks.append(node('p',A.untaggedDefinition));
  checks.append(node('h3','Website visits over time'));
  chart(checks,'Sessions',r=>r.daily,'sessions');
  emailNote(checks,A);emailNote(checks,B,true);
  const audit=panel('Automation review');
  const r=A.automation,prior=B?.automation;
  audit.append(node('p','All traffic baseline · Ashburn, Virginia + 800×600 · GA4 filter in Testing as of Dec 16, 2026.','sub'));
  if(r){
    const n=r.suspect.visits;
    insight(audit,r.all.visits?(n?fmt(n)+' visits matched ('+fmt(100*n/r.all.visits,1)+'%). '+fmt(r.suspect.engaged)+' were engaged. '+fmt(r.links)+' came from click.fragomen.com.':'No matching visits in this window.'):'No visits available in this window.',
      'The review always uses the full site. Matching visits may include people. GA4 estimates each group independently, so counts may not add up. The preview changes dashboard queries only.');
    comparison(audit,'Traffic view','Visits',[
      ['All traffic',r.all.visits,prior?.all.visits],
      ['Suspicious only',n,prior?.suspect.visits],
      ['Filtered · preview',r.filtered.visits,prior?.filtered.visits]
    ]);
    audit.append(node('p',(r.peak?'Peak matches · '+dateText(r.peak.date)+' · '+fmt(r.peak.visits)+' visits. ':'')+'No permanent exclusions. Verify against email scanner logs before activation.','sep sub'));
  }else audit.append(node('p','Automation counts unavailable. Retry this report.','warn'));
  const evidence=panel('Monitored locations');
  evidence.append(node('p','Selected traffic view · US locations. City alone never triggers an exclusion.','sub'));
  if(A.watch){
    const watch=A.watch.find(v=>v.visits>0);
    insight(evidence,watch?watch.city+' accounted for '+fmt(watch.visits)+' visits, including '+fmt(watch.engaged)+' engaged. Low engagement alone cannot confirm automation.':'No visits in the monitored locations.');
    table(evidence,['Location','Visits','Engaged visits'],A.watch.map(v=>[v.city,v.visits,v.engaged]));
  }else evidence.append(node('p','Location review unavailable.','warn'));
  campaignTracking(A,B);
  const days=(A.daily||[]).map(r=>r.sessions).sort((a,b)=>a-b),median=days.length?(days[(days.length-1)>>1]+days[days.length>>1])/2:0;
  const spikes=(A.daily||[]).filter(r=>!(A.campaignNotes||[]).some(e=>e.date===r.date)&&days.length>=7&&r.sessions>3*median);
  const review=panel('Checks requiring evidence','checks');
  insight(review,A.errors.ga4||days.length<7?'At least seven observed days are needed to review spikes.':fmt(spikes.length)+' additional days exceeded three times the median of '+fmt(median)+' sessions. '+(spikes.length?'Check referral sources.':'Continue monitoring campaign dates.'));
  table(review,['Check','Last checked','Next action'],[['Fragomen & HandOff traffic','2026-12-16','GTM v10 marker published. GA4 in Testing. Verify a processed filter match, a clean browser and corporate ranges before activation.'],['Form starts','Unverified','Validate same-session steps in GA4.'],['Campaign tags',A.tagChecks?A.checkedAt?.slice(0,10):'Unavailable','Compare source links against campaign names.'],['Unusual days',A.checkedAt?.slice(0,10),A.errors.ga4?'GA4 unavailable.':days.length<7?'Select at least seven observed days.':spikes.length?spikes.length+' days above 3× median. Inspect sources and locations.':'No unexplained days above 3× median.']]);
  if(spikes.length)review.append(node('p','Days to investigate · '+spikes.map(r=>r.date+' ('+r.sessions+')').join(', ')+'. High traffic alone does not identify bots.'));
}
function localTime(s){return s?new Date(s).toLocaleString('en-US',{timeZone:'America/Los_Angeles',dateStyle:'medium',timeStyle:'short'})+' PT':'Unavailable'}
const cache=new Map(),pending=new Map(),views={overview,traffic,content,leads,health};
function requestKey(name){
  const p=new URLSearchParams(selection);
  p.delete('period');p.set('tab',name);
  if(name!=='traffic')for(const k of ['country','site','device'])p.delete(k);
  return mount+'/api/period?'+p;
}
function request(key){
  if(pending.has(key))return pending.get(key);
  const task=fetch(key+'&refresh=1').then(res=>{
    if(res.status===401)lockReport();if(!res.ok)throw Error('Report unavailable');
    return res.json();
  }).then(data=>{
    cache.set(key,data);
    if(cache.size>32)cache.delete(cache.keys().next().value);
    return data;
  }).finally(()=>pending.delete(key));
  pending.set(key,task);return task;
}
const expires=d=>Math.min(d.current.expiresAt??0,d.comparison?(d.comparison.expiresAt??0):Infinity);
function show(data){
  A=data.current;B=data.comparison;
  const warnings=[];
  for(const [label,r] of [['Selected',A],['Comparison',B]]){
    if(!r)continue;
    if(r.stale||r.refreshFailed)warnings.push(label+' · saved data');
    if(r.start<'2026-03-06')warnings.push(label+' · GA4 coverage begins Mar 6, 2026');
    if(r.sourceChecks?.gsc&&!r.errors?.gsc&&!r.gscThrough)warnings.push(label+' · No finalized search data');
    if(r.gscFrom&&r.gscFrom>r.start)warnings.push(label+' · Search begins '+dateText(r.gscFrom));
    if(r.gscThrough&&r.gscThrough<r.end)warnings.push(label+' · Search through '+dateText(r.gscThrough));
    for(const key of Object.keys(r.errors||{}))warnings.push(label+' · '+(key==='ga4'?'GA4':key==='campaigns'?'Automatic spike review':key==='automation'?'Automation review':key==='quality'?'Quality checks':'Search Console')+' unavailable');
  }
  const reports=[A,B].filter(Boolean);
  const failed=reports.some(r=>r.refreshFailed||Object.keys(r.errors||{}).length);
  $('status').replaceChildren(node('small',(failed?'Last attempt · ':'Checked ')+localTime(A.checkedAt)));
  if(failed)$('status').append(button('Retry',()=>load(true)));
  root.replaceChildren();
  root.dataset.view=tab;
  if(A.quality&&A.quality!=='all')root.append(node('div',(A.quality==='suspect'?'Showing only':'Preview excluding')+' Ashburn, Virginia at 800×600 · Unverified GA4 matches. Search Console is unchanged.','warn notice'));
  if(warnings.length)root.append(node('div',warnings.join(' • '),'warn notice'));
  if(tab!=='health'&&reports.every(r=>r.errors?.ga4&&(r.errors?.gsc||['content','leads'].includes(tab)))){
    root.append(node('p','No report is available. Retry to refresh the selected dates.','empty'));return;
  }
  if(tab==='overview')overview(data.insights);else views[tab]();
  for(const card of root.querySelectorAll('article')){
    if(!card.querySelector('.card-reading'))insight(card,card.querySelector('h2').textContent==='Commercial funnel'?'Completion rates require verified same-session events for all four steps.':'This selection lacks sufficient verified data. Check Data Health.');
  }
  if(tab==='traffic'){
    const [acq,device]=root.querySelectorAll('article.half');
    acq.classList.add('acquisition');device.classList.add('devices');
  }
}
async function load(force=false){
  const id=++seq,key=requestKey(tab),saved=cache.get(key);
  clearTimeout(timer);clearTimeout(warmTimer);
  if(dialog.open)dialog.close();
  if(saved)show(saved);
  else root.replaceChildren(...['','half','half'].map(c=>node('div',null,'ghost '+c)));
  try{
    let data=saved;
    if(force||!saved||expires(saved)<=Date.now()){
      root.setAttribute('aria-busy','true');
      $('status').textContent=saved?'Refreshing · showing saved results':'Loading report…';
      data=await request(key);
      if(id!==seq)return;
      show(data);
    }
    timer=setTimeout(()=>{if(!document.hidden)load()},Math.max(60000,expires(data)-Date.now()+100));
    warmTimer=setTimeout(async()=>{
      const queue=Object.keys(tabs).filter(k=>k!==tab);
      async function next(){
        while(queue.length&&seq===id&&!document.hidden){
          const k=requestKey(queue.shift());
          if(!cache.has(k)||expires(cache.get(k))<=Date.now())await request(k).catch(()=>{});
        }
      }
      await Promise.all([next(),next()]);
    },350);
  }catch(err){
    if(id!==seq)return;
    console.error(err);
    if(!saved)root.replaceChildren();
    $('status').replaceChildren(node('span',saved?'Refresh failed · saved results':'Report unavailable','warn'),button('Retry',load));
  }finally{if(id===seq)root.setAttribute('aria-busy','false')}
}
function navigate(){
  const hash=location.hash.slice(1);
  tab=Object.hasOwn(tabs,hash)?hash:'overview';
  $('heading').textContent=tabs[tab][0];document.title=tabs[tab][0]+' · WorkRight';$('filters').hidden=tab!=='traffic';
  document.querySelectorAll('nav a').forEach(a=>{
    if(a.hash==='#'+tab)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
  });
  const nav=document.querySelector('nav'),link=nav.querySelector('[aria-current]');
  if(nav.scrollWidth>nav.clientWidth)nav.scrollLeft=link.offsetLeft-nav.offsetLeft-8;
  const interval=(a,b)=>a===b?dateText(a)+' · 1 day':dateText(a)+' – '+dateText(b)+' · '+days(a,b)+' days';
  $('dates').replaceChildren(node('span',interval(selection.start,selection.end)));
  if(selection.compareMode!=='off')$('dates').append(node('span','vs. '+interval(selection.compareStart,selection.compareEnd),'sub'));
  load();
}
function apply(){
  setDates();
  const ids=['period','compareMode','quality','start','end','country','site','device'];
  if($('compareMode').value!=='off')ids.push('compareStart','compareEnd');
  const p=Object.fromEntries(ids.map(id=>[id,$(id).value]).filter(e=>e[1]));
  for(const [a,b] of [[p.start,p.end],...(p.compareMode==='off'?[]:[[p.compareStart,p.compareEnd]])]){
    if(!(days(a,b)>0&&days(a,b)<=366&&b<pacificDate())){
      $('validation').textContent='Choose 1–366 complete days per period. The report still shows the last applied dates.';return;
    }
  }
  $('validation').textContent='';selection=p;
  history.replaceState(null,'','?'+new URLSearchParams(p)+location.hash);navigate();
}
$('controls').onsubmit=e=>{e.preventDefault();apply()};
for(const k of ['period','compareMode','quality','country','device','site'])$(k).onchange=()=>$(k).value==='custom'?setDates():apply();
for(const k of dateIds)$(k).required=true;
addEventListener('hashchange',()=>{if(selection)navigate()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&selection&&expires(cache.get(requestKey(tab))||{current:{expiresAt:0}})<=Date.now())load()});
$('pdf').onclick=()=>window.print();
addEventListener('beforeprint',()=>root.querySelectorAll('table').forEach(t=>t.printRows?.(true)));
addEventListener('afterprint',()=>root.querySelectorAll('table').forEach(t=>t.printRows?.(false)));
apply();

// Remove visible report data on expiry, sign-out in another tab or a restored session.
function lockReport(){
 document.documentElement.style.visibility='hidden';
 cache.clear();location.reload();
}
const sessionChannel=typeof BroadcastChannel==='function'?new BroadcastChannel('wr-signout-'+mount):null;
if(sessionChannel)sessionChannel.onmessage=lockReport;
$('logout').onsubmit=async event=>{
 event.preventDefault();
 const button=$('logout').querySelector('button');button.disabled=true;
 try{
  const response=await fetch(location.pathname+location.search,{method:'POST',body:new URLSearchParams({action:'logout'})});
  if(!response.ok||!response.redirected)throw Error();
  sessionChannel?.postMessage('logout');lockReport();
 }catch{button.disabled=false;button.textContent='Retry sign out'}
};
addEventListener('pageshow',event=>{if(event.persisted)lockReport()});
const lifetime=Number(document.documentElement.dataset.sessionTtl);
if(lifetime>0)setTimeout(lockReport,lifetime*1000);

function campaignTracking(current,prior){
 const card=panel('Campaign Tracking','campaign-tools');
 const report=current.campaignReview,checks=current.tagChecks;
 const rows=report?.rows||[],issues=rows.filter(r=>!r.campaign);
 const count=list=>list.reduce((n,r)=>n+r.sessions,0);
 const referrals=count(issues.filter(r=>r.medium==='referral'));
 insight(card,!report||report.partial?'Placement data is incomplete. Review the source inventory before drawing conclusions.':
  fmt(referrals)+' Fragomen referral sessions have no campaign name. Match them to placements before adding tags. Regular referrals may be valid.');
 const draft={url:'',source:'',medium:'email',campaign:'',link:''};
 switcher(card,['Overview','Missing UTMs','UTM Builder','Link Validator'],(area,name)=>{
  if(name==='UTM Builder'||name==='Link Validator')return linkTools(area,draft,name==='UTM Builder');
  if(report?.partial||!report)area.append(node('p','Incomplete landing page detail. Results may be limited or unavailable.','warn'));
  if(name==='Overview'){
   if(checks){
    const total=checks.reduce((n,r)=>n+r.total,0),missing=checks.reduce((n,r)=>n+r.missing,0);
    area.append(node('h3',total?fmt(total-missing)+' of '+fmt(total)+' identifiable sessions had a campaign name':'No identifiable campaign media'));
    table(area,['Medium','Sessions','No name','Named share',...(prior?['Prior sessions']:[])],checks.map(t=>[t.type==='qr'?'QR':t.type,t.total||null,t.total?t.missing:null,t.total?((t.total-t.missing)*100/t.total).toFixed(1)+'%':null,...(prior?[prior.tagChecks?.find(p=>p.type===t.type)?.total||null]:[])]));
   }else area.append(node('p','Campaign totals unavailable.','warn'));
   area.append(node('p','A dash means no matching data. GA4 cannot identify fully untagged placements or prove that a link carried all three tags.','sub'));
   if(checks&&count(rows.filter(r=>r.campaign))!==checks.reduce((sum,t)=>sum+t.total-t.missing,0))area.append(node('p','Landing page detail covers '+fmt(count(rows.filter(r=>r.campaign)))+' named sessions. GA4 totals above are reported separately.','warn'));
   if(rows.some(r=>r.campaign))table(area,['Campaign','Source','Medium','Landing page','Sessions'],rows.filter(r=>r.campaign).map(r=>[r.campaign,r.source,r.medium,r.landing,r.sessions]));
  }else{
   area.append(node('h3',report&&!current.errors.campaignReview?fmt(count(issues))+' sessions to review'+(report.partial?' · partial':''):'Review unavailable'),node('p','These are sessions, not broken links. Check the original email, partner placement or QR before making changes. Never tag internal navigation.','sub'));
   if(report&&!current.errors.campaignReview)table(area,['Source','Medium','Landing page','Sessions'],issues.map(r=>[r.source,r.medium,r.landing,r.sessions]),{search:true,empty:'No candidates found in the returned rows.'});
  }
 });
}
function linkTools(area,draft,build){
 area.append(node('p',build?'For external placements only. Use approved lowercase names with hyphens. Existing source, medium and campaign tags will be replaced.':'Check the three campaign tags, then test HTTP redirects on public WorkRight pages. Check external short links and browser redirects separately.','sub'));
 const fields=node('div',null,'utm-fields'),actions=node('div',null,'row'),result=node('div',null,'utm-result');
 result.setAttribute('aria-live','polite');
 area.append(fields,actions,result);
 let version=0;
 function field(label,key,hint,options){
  const box=node('label',label),input=node(options?'select':'input');
  if(options)options.forEach(v=>input.add(new Option(v,v)));
  else{input.placeholder=hint;input.maxLength=1024;input.autocomplete='off';input.spellcheck=false}
  input.value=draft[key];
  input.oninput=()=>{version++;draft[key]=input.value.trim();if(build)draft.link='';result.replaceChildren()};
  box.append(input);fields.append(box);
 }
 field(build?'Destination URL':'Tagged URL',build?'url':'link','https://www.fragomenworkright.com/…');
 if(build){
  field('Source','source','hre');
  field('Medium','medium','',['email','partner','qr']);
  field('Campaign','campaign','i9-audit-guide-eblast2');
 }
 actions.append(button(build?'Build link':'Validate link',async()=>{
  const id=++version;
  result.replaceChildren();
  try{
   const url=checked(build?draft.url:draft.link,build?draft:undefined);
   draft.link=url.href;
   result.append(node('strong',build?'Tagged destination':'All three tags match the naming rules'),node('p',url.href));
   const controls=node('div',null,'row');result.append(controls);
   if(build){
    const copy=button('Copy link',async()=>{try{await navigator.clipboard.writeText(url.href);copy.textContent='Copied'}catch{copy.textContent='Select the URL above to copy'}});
    controls.append(copy);
    if(draft.medium==='qr'){
     const {default:generator}=await import(/* @vite-ignore */ document.documentElement.dataset.qr);
     if(id!==version)return;
     const qr=generator(0,'M');qr.addData(url.href);qr.make();
     const image=node('img');image.src=qr.createDataURL(8,32);image.alt='Scan to test the tagged destination';
     const download=node('a','Download QR');download.href=image.src;download.download=draft.campaign+'.gif';
     controls.append(image,download);
    }
   }
   const check=button('Test redirects',async()=>{
    check.disabled=true;status.textContent='Checking destination…';
    try{
     const response=await fetch(mount+'/api/check-link',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:url.href})});
     const data=await response.json();
     status.className=response.ok?'':'warn';status.textContent=data.message||'Sign in again to check this link.';
    }catch{status.textContent='Route check unavailable. Try again.'}
    finally{check.disabled=false}
   });
   const status=node('p');controls.append(check);result.append(status);
  }catch(e){if(id===version)result.append(node('p',e instanceof TypeError?'Check the URL or reload the QR tool.':e.message||'Unable to build this link.','warn'))}
 }));
}

function exitsPanel(){
 const box=panel('Page exits');
 insight(box,'An exit is the last page of a visit. The connected reporting API does not return this metric.');
 if(A.quality&&A.quality!=='all'){box.append(node('p','Select All traffic before loading an unfiltered export.','warn'));return}
 box.append(node('p','In GA4 Explore, use Page path and screen class with Exits for WorkRight production only. Use Pacific dates, check row limits and remove totals. Copy the two columns into the matching template. No personal data.','sub'));
 const tools=node('div',null,'row review-controls'),out=node('div'),loaded=new Map();
 box.append(tools,out,node('small','Manual data stays in this view only. Changing reports or refreshing clears it. A dash means no matching row.','sub'));
 const draw=()=>{
  out.replaceChildren();
  const a=loaded.get(A),b=loaded.get(B),keys=[...new Set([...(a?.keys()||[]),...(b?.keys()||[])])];
  if(keys.length)table(out,['Page','Selected exits',...(B?['Prior exits','Change']:[])],keys.sort((x,y)=>(a?.get(y)||0)-(a?.get(x)||0)).map(k=>[k,a?.get(k),...(B?[b?.get(k),delta(a?.get(k),b?.get(k))]:[])]),{search:true,bars:true});
 };
 for(const range of [A,B].filter(Boolean)){
  const label=range===A?'Selected':'Prior',group=node('div',null,'review-unit');
  const picker=node('input'),status=node('p','Awaiting file','sub');
  picker.type='file';picker.accept='.csv';picker.setAttribute('aria-label',label+' exits CSV');status.setAttribute('role','status');
  const {start,end}=range;
  const template=button('Download template',()=>csv(label+' exits '+start,['start','end','path','exits'],[[start,end,'','']]));
  let version=0;
  picker.onchange=async()=>{
   const file=picker.files[0],seq=++version;
   loaded.delete(range);draw();
   try{
    if(!file||file.size>1000000)throw Error('Choose a CSV up to 1 MB.');
    const data=parseExits(await file.text(),range);
    if(seq!==version)return;
    loaded.set(range,data);status.textContent=data.size+' paths · Manual import';draw();
   }catch(e){if(seq===version)status.textContent=e.message}
  };
  group.append(node('strong',label+' · '+start+' – '+end),template,picker,status);tools.append(group);
 }
}
function migrationPanel(){
 const box=panel('Form migration checks');
 insight(box,'Retest each market separately. The UK and Australia share a Marketo ID, so the page path matters.');
 const status=node('p','Local QA record only. Do not enter customer data, URLs or credentials.','sub');
 const rows=[],all=['Consent denied','Consent granted','Returning visitor','Revoked','Invalid form','Retry','One event','Market','GA4 received','Test excluded'];
 box.append(status);
 const key='wr-migrations-v1';
 let store={};try{store=JSON.parse(localStorage.getItem(key)||'{}')||{}}catch{}
 const save=()=>{try{localStorage.setItem(key,JSON.stringify(store))}catch{status.textContent='Local storage unavailable. Export your record before leaving.'}};
 for(const market of ['US','UK','AU'])for(const provider of ['Marketo','HubSpot']){
  const id=market+' '+provider,path='/'+market.toLowerCase()+'/get-started',row=store[id]??={};
  const section=node('details',null,'review-unit'),summary=node('summary'),grid=node('div',null,'review-fields');
  const update=()=>{summary.textContent=id+' · '+path+' · '+all.filter(k=>row[k]).length+' / '+all.length+' checked'};
  section.append(summary,node('p',provider==='Marketo'?'onSubmit · Counts an attempt. Confirm the production ID before testing.':'Confirm the new form ID, event and success callback with the owner before testing.','sub'),grid);
  const fields=['Form ID','Test date','Evidence reference',...all];
  row['Form ID']??=provider==='Marketo'?(market==='US'?'3481':'3586'):'';
  for(const k of fields){
   const toggle=all.includes(k),l=node('label',null,toggle?'checkline':''),input=node('input');
   input.type=toggle?'checkbox':k==='Test date'?'date':'text';
   if(toggle)input.checked=!!row[k];else{input.maxLength=60;input.value=row[k]||''}
   input.onchange=()=>{
    if(!toggle&&!/^[a-zA-Z0-9 _-]{0,60}$/.test(input.value)){input.value=row[k]||'';status.textContent='Use short internal references only.';return}
    if(k==='Form ID'&&input.value!==row[k]){for(const check of all)row[check]=false;for(const el of grid.querySelectorAll('input[type=checkbox]'))el.checked=false;for(const el of grid.querySelectorAll('input:not([type=checkbox])'))if(el!==input)el.value='';row['Test date']=row['Evidence reference']=''}
    row[k]=toggle?input.checked:input.value;update();save()
   };
   l.append(input,document.createTextNode(k));if(!toggle)l.prepend(l.lastChild);grid.append(l);
  }
  update();box.append(section);rows.push([market,provider,path,row]);
 }
 box.append(button('Export migration checks',()=>csv('Migration checks',['Market','Provider','Path','Form ID','Date','Evidence reference',...all],rows.map(([m,p,path,r])=>[m,p,path,r['Form ID'],r['Test date'],r['Evidence reference'],...all.map(k=>r[k]?'Checked':'Pending')]))));
}
function rolePreview(box){
 const details=node('details',null,'review-unit'),controls=node('div',null,'row'),out=node('p'),roles={};
 details.append(node('summary','Preview a Sales mapping'),node('p','Scenario only. Choose a single purpose per market only if every attempt has that purpose. This preview never updates reported figures.','sub'),controls,out);
 const draw=()=>{
  const result=previewRoles(A.getStarted.regions,roles);
  out.textContent='Scenario · Attempts only · '+Object.entries(result).map(([key,n])=>key+' '+fmt(n)).join(' · ');
 };
 for(const {market} of A.getStarted.regions){
  const label=node('label',market),pick=node('select');
  for(const name of ['Unclassified','Demo','Contact'])pick.add(new Option(name,name));
  pick.onchange=()=>{roles[market]=pick.value;draw()};label.append(pick);controls.append(label);
 }
 draw();box.append(details);
}
