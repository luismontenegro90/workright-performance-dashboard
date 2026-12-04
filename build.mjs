import {mkdir,readFile,writeFile} from 'node:fs/promises';
const source=await readFile('worker/api.js','utf8');
const template = await readFile('worker/dashboard.html', 'utf8');
const performanceApi=await readFile('worker/performance.js','utf8');
const performanceUi=await readFile('worker/performance-ui.js','utf8');
const performanceCss=await readFile('worker/performance.css','utf8');
const mountBranch = 'if (hosted || !localSource) mount(reviewedSnapshot, Boolean(hosted));';
// This Worker embeds the layout snapshot. Its report components fetch live GA4 separately.
if (!template.includes(mountBranch)) throw new Error('Dashboard bootstrap changed; verify the embedded snapshot mount.');
const dashboardMarker='function DashboardContent(){';
if (!template.includes(dashboardMarker)) throw new Error('Dashboard entrypoint changed.');
const html = template.replace(mountBranch, 'if (hosted || !localSource) mount(reviewedSnapshot, false);')
  .replace(dashboardMarker, () => performanceUi+'\n'+dashboardMarker)
  .replace('</head>', () => '<style>'+performanceCss+'</style></head>');
const config=await readFile('worker/config.json','utf8');
await mkdir('dist/server',{recursive:true});
await writeFile('dist/server/index.js','const HTML='+JSON.stringify(html)+';\nconst {BREAKDOWNS,NAMES,FIELDS}='+config+';\n'+source+'\n'+performanceApi);
