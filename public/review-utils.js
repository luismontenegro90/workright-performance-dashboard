/** @param {string} text Prepared aggregate CSV @param {object} range Selected dates @returns {Map} Exact paths and exit counts */
export function parseExits(text,range){
 if(text.length>1000000)throw Error('Use a file under 1 MB.');
 const rows=text.trim().replace(/^\uFEFF/,'').split(/\r?\n/);
 const cells=line=>line.split(',').map(s=>s.trim().replace(/^"([^"]*)"$/,'$1'));
 if(cells(rows.shift()).join(',').toLowerCase()!=='start,end,path,exits'||!rows.length)throw Error('Use the template header and add one row per page.');
 const result=new Map();
 rows.forEach((line,i)=>{
  const [start,end,path,exits,...extra]=cells(line);
  const reject=message=>{throw Error('Row '+(i+2)+' · '+message)};
  if(start!==range.start||end!==range.end)reject('Dates must match the selected window exactly.');
  if(!/^\/(?!\/)[a-zA-Z0-9/_-]{0,220}$/.test(path||'')||/\d{9}|[a-f\d]{24}|\/\.\./i.test(path))reject('Only public paths without queries or identifiers are allowed.');
  if(extra.length||!/^\d{1,10}$/.test(exits||''))reject('Use whole, nonnegative exit counts.');
  if(result.has(path))reject('Duplicate path.');
  result.set(path,Number(exits));
 });
 return result;
}
/** @param {Array} actions Activity groups @param {object} roles Owner mappings @returns {object} Mutually exclusive counts */
export function previewRoles(actions,roles){
 const counts={Demo:0,Contact:0,Unclassified:0};
 for(const {market,count} of actions){
  const role=['Demo','Contact'].includes(roles[market])?roles[market]:'Unclassified';
  counts[role]=Number.isFinite(count)&&counts[role]!=null?counts[role]+count:null;
 }
 return counts;
}
