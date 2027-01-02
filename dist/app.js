import {activityChart} from './activity-chart.js';
import {bindAdvanced,isAdvanced,startAdvanced,renderAdvanced,wireAdvanced} from './advanced.js';
import {buildReport,parseRepo,asList,compact,dateOf,esc,safeLink,daySeries,prStats,issueStats,isStarter,selectSampleIssues,selectSamplePulls,languageStats,rootChecks,releaseCadence} from './model.js';
const $=q=>document.querySelector(q),$$=q=>[...document.querySelectorAll(q)];
let data=null,view='overview',filter='all',issueQuery='',pullStatus='all',activityPeriod=30,controller=null,treePath='',treeItems=[],folderRequest=null;
const cache=new Map(),views={overview:'Overview',tour:'Codebase Tour',impact:'Change Impact',memory:'Project Memory',activity:'Activity',people:'Contributors',work:'Issues & PRs',files:'Structure',releases:'Releases',contribute:'Contribution map'};
const paths={languages:'/languages',commits:'/commits?per_page=100',contributors:'/contributors?per_page=30',issues:'/issues?state=open&per_page=50',pulls:'/pulls?state=all&per_page=30',releases:'/releases?per_page=10',tree:'/contents',starter:'/issues?state=open&labels=good%20first%20issue&per_page=25'};
const colors=['#b7e985','#85b8e4','#dab679','#a9a1e6','#e68e79','#7cb9a6','#d7c8a9','#80929a'];
const anchor=(url,label)=>'<a href="'+esc(safeLink(url))+'" target="_blank" rel="noopener noreferrer">'+esc(label)+'</a>';
const avatar=(url,login)=>safeLink(url)!=='#'?'<img class="avatar" src="'+esc(safeLink(url))+'" alt="" loading="lazy" referrerpolicy="no-referrer">':'';
const section=(title,sub,body)=>'<article class="panel"><div class="panel-title"><div><h3>'+esc(title)+'</h3><p>'+esc(sub)+'</p></div></div>'+body+'</article>';
const metric=(label,value,sub)=>'<article class="metric"><div class="label">'+esc(label)+'</div><strong>'+esc(value)+'</strong><small>'+esc(sub)+'</small></article>';
const empty=s=>'<p class="empty">'+esc(s)+'</p>';
const formatNumber=n=>Number.isFinite(n)?n.toLocaleString('en-US'):'—';
const fallback=(k)=>data?.[k]===null?'Data unavailable for this endpoint.':'No items returned.';
function setStatus(message,error=false){$('#status').textContent=message;$('#status').classList.toggle('error',error)}
async function api(path,signal){
 const response=await fetch('https://api.github.com/repos/'+path,{headers:{Accept:'application/vnd.github+json'},signal});
 if(!response.ok){if(response.status===403||response.status===429)throw Error('GitHub rate limit or access restriction. Retry later.');if(response.status===404)throw Error('Repository not found or not publicly accessible.');throw Error('GitHub returned '+response.status+'.')}
 const raw=await response.json();return raw;
}
async function analyze(value){
 let name;try{name=parseRepo(value)}catch(e){setStatus(e.message,true);return}
 controller?.abort();controller=new AbortController();const signal=controller.signal;
 $('#repoInput').value=name;setStatus('Reading '+name+' from GitHub…');
 if(cache.has(name.toLowerCase())&&Date.now()-cache.get(name.toLowerCase()).time<300000){
  const hit=cache.get(name.toLowerCase());setData(hit.data);setStatus('Live GitHub data · cached for 5 minutes · '+dateOf(hit.data.fetchedAt));return
 }
 try{
  const meta=await api(name,signal);
  if(signal.aborted)return;
  setStatus('Repository found. Loading activity, issues, contributors, releases and structure…');
  const out={meta,fetchedAt:new Date().toISOString(),snapshot:false,errors:{}};
  const jobs=await Promise.allSettled(Object.entries(paths).map(async([k,p])=>[k,await api(name+p,signal)]));
  if(signal.aborted)return;
  for(const [i,result] of jobs.entries()){const key=Object.keys(paths)[i];if(result.status==='fulfilled')out[key]=result.value[1];else{out[key]=null;out.errors[key]=result.reason?.message||'Unavailable'}}
  cache.set(name.toLowerCase(),{data:out,time:Date.now()});setData(out);
  const unavailable=Object.keys(out.errors);
  setStatus(unavailable.length?'Live GitHub data · partial result: '+unavailable.join(', ')+' unavailable.':'Live GitHub data · fetched '+new Date(out.fetchedAt).toLocaleTimeString()+' · public API samples');
 }catch(e){if(signal.aborted)return;setStatus(e.message+(data?' Previous repository remains visible.':''),true)}
}
function setData(next){folderRequest?.abort();folderRequest=null;data=next;bindAdvanced(data,{render,fetchAPI:api});treePath='';treeItems=asList(next.tree);$('#export').disabled=false;$('#sideRepo').innerHTML='<span class="repoicon">▣</span> '+esc(next.meta.full_name);$('#repoInput').value=next.meta.full_name;renderHero();switchView('overview')}
function renderHero(){
 const m=data.meta;$('#repoHero').hidden=false;$('#repoHero').className='repohero';
 $('#repoHero').innerHTML=avatar(m.owner?.avatar_url,m.owner?.login).replace('class="avatar"','class="repo-hero-avatar"')+'<div class="repo-copy"><h2><span>'+esc(m.owner?.login)+'/</span>'+esc(m.name)+'</h2><p class="repo-description">'+esc(m.description||'No repository description provided.')+'</p><div class="hero-meta"><span class="pill">'+esc(m.default_branch||'Unknown branch')+'</span><span class="pill">'+esc(m.license?.spdx_id||'License not detected')+'</span><span class="pill">'+(m.archived?'Archived':'Public')+'</span><span class="pill">Updated '+esc(dateOf(m.updated_at))+'</span></div></div><div class="hero-action">'+anchor(m.html_url,'View on GitHub')+'</div>';
}
function switchView(name){
 if(!views[name])return;
 view=name;filter='all';issueQuery='';pullStatus='all';$('#crumb').textContent=views[name];$('#mobileNav').value=name;
 $$('.nav').forEach(b=>{
  const current=b.dataset.view===name;
  b.classList.toggle('active',current);
  if(current)b.setAttribute('aria-current','page');
  else b.removeAttribute('aria-current');
 });
 render();if(data&&isAdvanced(name))startAdvanced(data,name)
}
function table(headers,rows){return '<div class="table-scroll"><table class="table"><thead><tr>'+headers.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>'}
function setActivityPeriod(button){
 const wasOpen=$('#view .chart-details')?.open;
 activityPeriod=Number(button.dataset.period);
 render();
 const details=$('#view .chart-details');
 if(wasOpen&&details)details.open=true;
 $('#view [data-period="'+activityPeriod+'"]').focus();
}
function languages(){const l=languageStats(data.languages);if(!l.length)return empty(fallback('languages'));return '<div class="stack">'+l.map((x,i)=>'<div title="'+esc(x.name+' '+x.percent.toFixed(1)+'%')+'" style="width:'+x.percent+'%;background:'+colors[i%colors.length]+'"></div>').join('')+'</div><div class="languages">'+l.map((x,i)=>'<div class="language"><span class="swatch" style="background:'+colors[i%colors.length]+'"></span>'+esc(x.name)+'<span>'+x.percent.toFixed(1)+'%</span></div>').join('')+'</div>'}
function heatmap(){
 if(data.commits===null)return empty(fallback('commits'));
 const bins=daySeries(data.commits,90,new Date(data.fetchedAt)),max=Math.max(1,...bins.map(b=>b.count));
 const label=b=>esc(b.date+' UTC · '+b.count+' sampled commit'+(b.count===1?'':'s'));
 const cells=bins.map((b,i)=>{
  const level=b.count?Math.max(1,Math.ceil(4*b.count/max)):0,day=label(b);
  return '<input type="radio" name="activityDay" class="heatcell level-'+level+'" title="'+day+'" aria-label="'+day+'" aria-description=""'+(i===bins.length-1?' checked':'')+'>';
 }).join('');
 return '<div class="heatmap" role="radiogroup" aria-label="Activity by day" aria-describedby="calendarCoverage">'+cells+'</div>'+
  '<div id="activityCount" aria-hidden="true">'+label(bins.at(-1))+'</div>'+
  '<div class="heatlegend" aria-hidden="true">Less <span class="heatcell level-0"></span><span class="heatcell level-1"></span><span class="heatcell level-2"></span><span class="heatcell level-3"></span><span class="heatcell level-4"></span> More</div>'+
  '<p id="calendarCoverage" class="source-note">Coverage limited to latest 100 commits; empty cells may reflect sample limits, not inactivity.</p>';
}
$('#view').addEventListener('change',e=>{
 if(e.target.name==='activityDay')$('#activityCount').textContent=e.target.title;
 if(e.target.id==='pullStatus'){
  pullStatus=e.target.value;
  $('#pullResults').innerHTML=sampledPullResults();
 }
});
function commitTable(n=10){const a=asList(data.commits).slice(0,n);if(!a.length)return empty(fallback('commits'));return table(['Commit','Author','Date'],a.map(c=>'<tr><td>'+anchor(c.html_url,String(c.commit?.message||'Commit').split('\n')[0].slice(0,140))+'<span class="muted mono">'+esc(c.sha?.slice(0,7))+'</span></td><td>'+esc(c.author?.login||c.commit?.author?.name||'Unknown')+'</td><td class="num">'+esc(dateOf(c.commit?.author?.date))+'</td></tr>'))}
function contributorRows(n=8){const a=asList(data.contributors).slice(0,n);if(!a.length)return empty(fallback('contributors'));const max=Math.max(1,...a.map(c=>c.contributions||0));return a.map(c=>'<div class="row">'+avatar(c.avatar_url,c.login)+'<div style="flex:1;min-width:0">'+anchor(c.html_url,c.login||'Unknown')+'<div class="progress-track"><span style="width:'+Math.min(100,100*(c.contributions||0)/max)+'%"></span></div></div><span class="right">'+formatNumber(c.contributions)+'</span></div>').join('')}
function renderOverview(){const m=data.meta,p=prStats(data.pulls);return '<div class="quick-actions"><button class="quick-feature" data-quick="tour"><span>01 / UNDERSTAND</span><strong>Codebase Tour</strong><small>Entry points, modules and feature search</small></button><button class="quick-feature" data-quick="impact"><span>02 / INSPECT</span><strong>Change Impact</strong><small>References and test candidates</small></button><button class="quick-feature" data-quick="memory"><span>03 / TRACE</span><strong>Project Memory</strong><small>Readable, evidence-linked history</small></button></div><div class="grid">'+metric('Stars',compact(m.stargazers_count),formatNumber(m.stargazers_count)+' total')+metric('Forks',compact(m.forks_count),formatNumber(m.forks_count)+' total')+metric('Open issues & PRs',compact(m.open_issues_count),'GitHub combined count')+metric('Watchers',compact(m.subscribers_count),'Notification subscribers')+'</div><div class="columns">'+section('Commit activity','Latest sample · trailing 30 days',activityChart(data.commits,30,data.fetchedAt))+section('Language breakdown','Share of reported source bytes',languages())+'</div><div class="columns">'+section('Recent commits','Default branch · live sample',commitTable(7))+section('Leading contributors','GitHub contribution count · first '+asList(data.contributors).length,contributorRows(5))+'</div><div class="columns equal">'+section('Pull request sample','Latest '+p.total+' PR records',p.total?'<div class="grid" style="grid-template-columns:repeat(3,1fr);margin:0">'+metric('Open',p.open,'sample')+metric('Merged',p.merged,'sample')+metric('Closed',p.closed,'includes merged')+'</div><p class="source-note">Median time to close: '+(p.medianDays===null?'Not available':p.medianDays.toFixed(1)+' days')+' · not repo-wide.</p>':empty(fallback('pulls')))+section('Contribution readiness','Root-level documentation files',rootChecklist())+'</div>'}
function rootChecklist(){if(data.tree===null)return empty(fallback('tree'));return rootChecks(data.tree).map(c=>'<div class="check"><span class="'+(c.match?'ok':'missing')+'">'+(c.match?'✓':'○')+'</span><strong>'+esc(c.label)+'</strong><small>· '+esc(c.match?c.detail:'Not detected at root')+'</small></div>').join('')}
function renderActivity(){const a=asList(data.commits);return '<div class="section-title"><h2>Commit activity</h2><div class="filters"><button data-period="7" class="'+(activityPeriod===7?'active':'')+'">7 days</button><button data-period="30" class="'+(activityPeriod===30?'active':'')+'">30 days</button><button data-period="90" class="'+(activityPeriod===90?'active':'')+'">90 days</button></div></div>'+section('Activity distribution','UTC days · '+a.length+' latest commits',activityChart(data.commits,activityPeriod,data.fetchedAt))+'<div style="height:14px"></div>'+section('Activity calendar','90-day sampled commit heatmap',heatmap())+'<div style="height:14px"></div>'+section('Commit history','Up to 100 latest default-branch commits',commitTable(100))}
function renderPeople(){const a=asList(data.contributors),counts=new Map();asList(data.commits).forEach(c=>{const n=c.author?.login||c.commit?.author?.name||'Unknown';counts.set(n,(counts.get(n)||0)+1)});const top=[...counts].sort((a,b)=>b[1]-a[1]);return '<div class="section-title"><h2>Contributors</h2><span class="pill">Sampled data</span></div><div class="columns equal">'+section('Leading contributors','GitHub-reported contribution counts; up to 30',contributorRows(30))+section('Recent commit authors','Last '+asList(data.commits).length+' commits',top.length?top.slice(0,20).map(([n,v])=>'<div class="row"><span>'+esc(n)+'</span><span class="right">'+v+' commits</span></div>').join(''):empty('No recent commit authors.'))+'</div><div class="callout">Contributor totals are the GitHub endpoint’s counts, not a verified measure of individual productivity. Bots, merge behavior and commit attribution can affect them.</div>'}
function issueTable(items){return items.length?table(['Issue','Labels','Updated'],items.map(i=>'<tr><td>'+anchor(i.html_url,'#'+i.number+' '+String(i.title||'').slice(0,150))+'<span class="muted">'+esc(i.user?.login||'')+(i.assignees?.length?' · assigned':' · unassigned')+'</span></td><td>'+asList(i.labels).slice(0,4).map(l=>'<span class="chip '+(isStarter({labels:[l]})?'good':'')+'">'+esc(l.name||l)+'</span>').join('')+'</td><td class="num">'+esc(dateOf(i.updated_at))+'</td></tr>')):empty('No matching issues in this sample.')}
function prTable(items){return items.length?table(['Pull request','Status','Updated'],items.map(p=>'<tr><td>'+anchor(p.html_url,'#'+p.number+' '+String(p.title||'').slice(0,150))+'<span class="muted">'+esc(p.user?.login||'')+'</span></td><td><span class="chip '+(p.merged_at?'good':'')+'">'+esc(p.merged_at?'Merged':p.state==='open'&&p.draft?'Draft':p.state)+'</span></td><td class="num">'+esc(dateOf(p.updated_at))+'</td></tr>')):empty('No matching pull requests in this sample.')}
function sampledIssueResults(){
 return data.issues===null?empty(fallback('issues')):issueTable(selectSampleIssues(data.issues,filter,issueQuery));
}
function sampledPullResults(){
 return prTable(selectSamplePulls(data.pulls,pullStatus));
}
function renderWork(){
 const st=issueStats(data.issues),prs=asList(data.pulls),stats=prStats(prs);
 const filterButtons=['all','starter','unassigned'].map(k=>'<button class="'+(filter===k?'active':'')+'" data-filter="'+k+'">'+({all:'All issues',starter:'Starter labels',unassigned:'Unassigned'}[k])+'</button>').join('');
 const search='<div class="adv-form"><input id="issueSearch" type="search" aria-label="Search sampled issues by title or number" placeholder="Search sample by title or #123" value="'+esc(issueQuery)+'"></div>';
 const pullOptions={all:'All pull requests',open:'Open',merged:'Merged','closed-unmerged':'Closed without merge'};
 const pullFilter='<div class="filters"><label for="pullStatus">Pull request status</label><select id="pullStatus" aria-controls="pullResults">'+
  Object.entries(pullOptions).map(([value,label])=>'<option value="'+value+'"'+(value===pullStatus?' selected':'')+'>'+label+'</option>').join('')+'</select></div>';
 const pullPanel=data.pulls===null?empty(fallback('pulls')):pullFilter+'<div id="pullResults">'+sampledPullResults()+'</div>';
 return '<div class="section-title"><h2>Issue & PR health</h2><span class="pill">Bounded sample</span></div><div class="grid">'+metric('Open issue sample',st.count,'Excludes pull requests')+metric('Starter-labelled',st.starter,'In issue sample')+metric('Open PRs',stats.open,'In latest '+stats.total+' PRs')+metric('Median close time',stats.medianDays===null?'—':stats.medianDays.toFixed(1)+'d','Closed PR sample · incl. merged')+'</div>'+
  section('Open issues','Latest 50 mixed issue/PR records, filtered to issues','<div class="filters">'+filterButtons+'</div>'+search+'<div id="issueResults">'+sampledIssueResults()+'</div>')+
  '<div style="height:14px"></div>'+section('Pull requests','Latest 30 records, open and closed',pullPanel);
}
function renderReleases(){
 const a=asList(data.releases);
 const cadence=releaseCadence(a);
 const summary=cadence.medianDays===null?'':'<p class="source-note">Sample median: '+cadence.medianDays.toFixed(1)+' days between '+cadence.count+' published stable releases.</p>';
 return '<div class="section-title"><h2>Release timeline</h2><span class="pill">Latest '+a.length+'</span></div>'+summary+(a.length?a.map(r=>'<article class="panel list-card"><div class="tagrow"><span class="chip '+(!r.prerelease?'good':'')+'">'+(r.prerelease?'Pre-release':'Release')+'</span><span class="pill">'+esc(r.tag_name)+'</span><small>'+esc(dateOf(r.published_at))+'</small></div><h3>'+anchor(r.html_url,r.name||r.tag_name)+'</h3><p class="subtext text-overflow">'+esc(String(r.body||'No release notes.').replace(/\n/g,' ').slice(0,350))+'</p></article>').join(''):section('Releases','GitHub releases endpoint',empty(fallback('releases'))))
}
function folderBreadcrumbs(){
 const segments=[data.meta.full_name,...(treePath?treePath.split('/'):[])];
 const separator='<span aria-hidden="true">/</span>';
 const crumbs=segments.map((segment,index)=>{
  if(index===segments.length-1)return '<span aria-current="location" tabindex="-1">'+esc(segment)+'</span>';
  const path=segments.slice(1,index+1).join('/');
  return '<button type="button" class="button quiet" data-folder="'+esc(path)+'" data-folder-ancestor>'+esc(segment)+'</button>';
 });
 return '<nav class="crumbPath" aria-label="Repository folders">'+crumbs.join(separator)+(treePath?'':separator)+'</nav>';
}
function renderFiles(){const items=treeItems.slice().sort((a,b)=>(a.type==='dir'?0:1)-(b.type==='dir'?0:1)||a.name.localeCompare(b.name));return '<div class="section-title"><h2>Repository structure</h2><span class="pill">'+esc(data.meta.default_branch)+'</span></div><article class="panel"><div class="panel-title"><div><h3>Browse source</h3><p>Directory contents · click folders to expand</p></div>'+(treePath?'<button class="button" id="treeBack">Parent folder</button>':'')+'</div>'+folderBreadcrumbs()+(folderRequest?'<p class="empty" role="status">Loading directory…</p>':items.length?items.map(i=>'<div class="row"><span class="folder">'+(i.type==='dir'?'▸':'▤')+'</span>'+(i.type==='dir'?'<button class="button quiet text-overflow" data-folder="'+esc(i.path)+'">'+esc(i.name)+'</button>':anchor(i.html_url,i.name))+'<span class="right">'+esc(i.type==='dir'?'Folder':((i.size||0)/1024).toFixed(1)+' KB')+'</span></div>').join(''):empty('No entries returned.'))+'</article><div style="height:14px"></div>'+section('Root documentation signals','Checks cover only the root directory, not nested community files',rootChecklist())}
async function browseFolder(path,fromBreadcrumb=false){
 if(folderRequest||!data)return;
 function renderDirectory(){
  render();
  if(fromBreadcrumb)$('.crumbPath [aria-current="location"]')?.focus({preventScroll:true});
 }
 const current=data,request=new AbortController();
 folderRequest=request;
 renderDirectory();
 try{
  const value=path?await api(current.meta.full_name+'/contents/'+path.split('/').map(encodeURIComponent).join('/'),request.signal):current.tree;
  if(folderRequest!==request)return;
  treePath=path;
  treeItems=asList(value);
 }catch(e){
  if(folderRequest===request)setStatus(e.message,true);
 }finally{
  if(folderRequest===request){
   folderRequest=null;
   renderDirectory();
  }
 }
}
function renderContribute(){const list=[...asList(data.starter),...asList(data.issues).filter(isStarter)].filter(i=>!i.pull_request).filter((i,n,a)=>a.findIndex(x=>x.number===i.number)===n);return '<div class="section-title"><h2>Contribution map</h2><span class="pill">Read-only guidance</span></div><div class="callout">Start with repository rules and a reproducible issue. Advanced contributors can use activity patterns, recent PR decisions and release history to find an appropriate area of work.</div><div class="columns equal">'+section('Repository onboarding','Root-level community signals',rootChecklist())+section('Engineering entry points','Check upstream before sending work','<div class="row">'+anchor(data.meta.html_url+'/issues','Review existing issues')+'</div><div class="row">'+anchor(data.meta.html_url+'/pulls','Inspect open pull requests')+'</div><div class="row">'+anchor(data.meta.html_url+'/actions','Check public CI workflows')+'</div><div class="row">'+anchor(data.meta.html_url+'/discussions','Explore discussions (if enabled)')+'</div>')+'</div>'+section('Starter-labelled issues','Good first issue / help wanted labels found in sampled data',list.length?issueTable(list):empty('No starter-labelled issues found in this sample. Check the repository’s issue tracker for its full backlog.'))+'<p class="source-note">This tool does not assign issues or rate maintainers. Always follow the repository’s contribution policy.</p>'}
function render(){if(!data)return;if(isAdvanced(view)){$('#view').innerHTML=renderAdvanced(data,view);wireAdvanced(data,view,switchView);return}$('#view').innerHTML=({overview:renderOverview,activity:renderActivity,people:renderPeople,work:renderWork,files:renderFiles,releases:renderReleases,contribute:renderContribute}[view])();$$('[data-quick]').forEach(b=>b.onclick=()=>switchView(b.dataset.quick));$$('[data-filter]').forEach(b=>b.onclick=()=>{filter=b.dataset.filter;render()});$$('[data-period]').forEach(b=>b.onclick=()=>setActivityPeriod(b));$$('[data-folder]').forEach(b=>b.onclick=()=>browseFolder(b.dataset.folder,b.hasAttribute('data-folder-ancestor')));$('#treeBack')?.addEventListener('click',()=>browseFolder(treePath.split('/').slice(0,-1).join('/')))}
$('#view').addEventListener('input',e=>{
 if(e.target.id!=='issueSearch')return;
 issueQuery=e.target.value;
 $('#issueResults').innerHTML=sampledIssueResults();
});
$('#repoForm').addEventListener('submit',e=>{e.preventDefault();analyze($('#repoInput').value)});
$$('[data-example]').forEach(b=>b.onclick=()=>analyze(b.dataset.example));$$('.nav').forEach(b=>b.onclick=()=>switchView(b.dataset.view));$('#mobileNav').onchange=e=>switchView(e.target.value);
$('#theme').onclick=()=>{const next=document.documentElement.dataset.theme==='light'?'dark':'light';document.documentElement.dataset.theme=next;try{localStorage.setItem('firstlook-theme',next)}catch{}};try{document.documentElement.dataset.theme=localStorage.getItem('firstlook-theme')==='light'?'light':'dark'}catch{}
$('#export').onclick=()=>{if(!data)return;const file=new Blob([JSON.stringify(buildReport(data),null,2)],{type:'application/json'});const u=URL.createObjectURL(file),a=document.createElement('a');a.href=u;a.download='firstlook-'+data.meta.full_name.replace('/','-')+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)};
fetch('./demo.json').then(r=>{if(!r.ok)throw Error();return r.json()}).then(d=>{if(!data){setData(d);setStatus('Example snapshot · real GitHub data captured '+dateOf(d.fetchedAt)+' · Analyze for a fresh result.')}}).catch(()=>setStatus('Enter a public GitHub repository to begin.'));
