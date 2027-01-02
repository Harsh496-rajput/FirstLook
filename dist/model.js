export function parseRepo(value){
 let s=String(value||'').trim().replace(/\/$/,'');
 if(/^https?:\/\//i.test(s)||/^github\.com\//i.test(s)){
  const u=new URL(/^https?:\/\//i.test(s)?s:'https://'+s);
  if(u.hostname.toLowerCase()!=='github.com'||u.username||u.password||u.port||u.search||u.hash)throw Error('Enter a public GitHub repository URL.');
  s=u.pathname.replace(/^\//,'').replace(/\/$/,'');
 }
 s=s.replace(/\.git$/,'');
 const parts=s.split('/');
 if(parts.length!==2||!parts.every(p=>/^[a-zA-Z0-9_.-]+$/.test(p)&&p!=='.'&&p!=='..'))throw Error('Enter owner/repository, for example vitejs/vite.');
 return parts.join('/');
}
export const asList=x=>Array.isArray(x)?x:[];
export const compact=n=>{
 if(n===null||n===undefined||(typeof n==='string'&&!n.trim()))return '—';
 if(typeof n!=='number'&&typeof n!=='string')return '—';
 const value=Number(n);
 if(!Number.isFinite(value)||value<0)return '—';
 return new Intl.NumberFormat('en',{notation:'compact',maximumFractionDigits:1}).format(value);
};
export const dateOf=v=>{if(!v)return 'Unknown';const d=new Date(v);return Number.isNaN(d.valueOf())?'Unknown':new Intl.DateTimeFormat('en',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}).format(d)};
export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const safeLink=v=>{try{const u=new URL(v);return u.protocol==='https:'&&['github.com','avatars.githubusercontent.com'].includes(u.hostname)&&!u.username&&!u.password?u.href:'#'}catch{return '#'}};
export function daySeries(commits,days=30,reference=new Date()){
 const today=new Date(reference);today.setUTCHours(0,0,0,0);const start=new Date(today);start.setUTCDate(today.getUTCDate()-days+1);
 const bins=Array.from({length:days},(_,i)=>{const day=new Date(start);day.setUTCDate(start.getUTCDate()+i);return{date:day.toISOString().slice(0,10),count:0}});
 const map=new Map(bins.map(b=>[b.date,b]));
 for(const c of asList(commits)){const v=c.commit?.author?.date||c.commit?.committer?.date;if(!v)continue;const d=new Date(v);if(Number.isNaN(d.valueOf()))continue;const day=d.toISOString().slice(0,10);if(map.has(day))map.get(day).count++}
 return bins;
}
export function median(values){const a=values.filter(Number.isFinite).sort((a,b)=>a-b);if(!a.length)return null;return(a[Math.floor((a.length-1)/2)]+a[Math.ceil((a.length-1)/2)])/2}
function parseIsoTime(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}(?:T(?:[01]\d|2[0-3]):\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2}))?$/.test(value))return NaN;
 const time=Date.parse(value);
 if(!Number.isFinite(time))return NaN;
 // Date.parse can roll an impossible day into the next month.
 const day=value.slice(0,10);
 return new Date(day).toISOString().slice(0,10)===day?time:NaN;
}
export function prStats(pulls){
 const a=asList(pulls),closed=a.filter(p=>p.state==='closed'),merged=closed.filter(p=>p.merged_at);
 const times=closed.map(p=>(parseIsoTime(p.closed_at)-parseIsoTime(p.created_at))/86400000).filter(v=>v>=0);
 return{total:a.length,closed:closed.length,merged:merged.length,open:a.filter(p=>p.state==='open').length,medianDays:median(times)};
}
export function selectSamplePulls(pulls,status){
 const sample=asList(pulls);
 if(status==='open')return sample.filter(pull=>pull.state==='open');
 if(status==='merged')return sample.filter(pull=>pull.state==='closed'&&pull.merged_at);
 if(status==='closed-unmerged')return sample.filter(pull=>pull.state==='closed'&&!pull.merged_at);
 return sample;
}
export function releaseCadence(releases){
 const times=asList(releases).filter(release=>release&&!release.draft&&!release.prerelease)
  .map(release=>parseIsoTime(release.published_at)).filter(Number.isFinite).sort((a,b)=>a-b);
 const gaps=times.slice(1).map((time,index)=>(time-times[index])/86400000);
 return {count:times.length,medianDays:median(gaps)};
}
export function issueStats(issues){const a=asList(issues).filter(i=>!i.pull_request);return{count:a.length,starter:a.filter(isStarter).length,unassigned:a.filter(i=>!i.assignees?.length).length}}
export function isStarter(i){return asList(i.labels).some(l=>['good first issue','help wanted','beginner','first-timers-only'].includes(String(l.name||l).toLowerCase()))}
export function selectSampleIssues(issues,filter,query){
 const term=query.trim().toLowerCase();
 const number=/^#?\d+$/.test(term)?Number(term.replace(/^#/,'')):null;
 return asList(issues).filter(issue=>{
  if(issue.pull_request)return false;
  if(filter==='starter'&&!isStarter(issue))return false;
  if(filter==='unassigned'&&issue.assignees?.length)return false;
  if(number!==null)return issue.number===number;
  return String(issue.title??'').toLowerCase().includes(term);
 });
}
export function languageStats(langs){const pairs=Object.entries(langs&&typeof langs==='object'&&!Array.isArray(langs)?langs:{}).filter(([,v])=>Number.isFinite(v)&&v>0).sort((a,b)=>b[1]-a[1]);const total=pairs.reduce((s,[,v])=>s+v,0);return pairs.map(([name,bytes])=>({name,bytes,percent:bytes/total*100}))}
export function buildReport(data){
 const {meta,snapshot,fetchedAt,errors={}}=data;
 const available=key=>!Object.hasOwn(errors,key)&&Array.isArray(data[key]);
 const availability={
  languages:!Object.hasOwn(errors,'languages')&&!!data.languages&&typeof data.languages==='object'&&!Array.isArray(data.languages),
  pulls:available('pulls'),issues:available('issues'),commits:available('commits'),tree:available('tree')
 };
 return {
  repository:meta.full_name,source:'GitHub public REST API',snapshot,fetchedAt,
  counts:{stars:meta.stargazers_count,forks:meta.forks_count,openIssuesAndPRs:meta.open_issues_count},
  availability,
  languageStats:availability.languages?languageStats(data.languages):null,
  prSample:availability.pulls?prStats(data.pulls):null,
  issueSample:availability.issues?issueStats(data.issues):null,
  activity:availability.commits?daySeries(data.commits,90,new Date(fetchedAt)):null,
  rootDocumentation:availability.tree?rootChecks(data.tree):null,
  unavailable:errors
 };
}
export function rootChecks(items){const names=asList(items).map(i=>String(i.name).toLowerCase());return[
 {label:'README',match:names.some(n=>/^readme(\.|$)/.test(n)),detail:'Main documentation'},
 {label:'License',match:names.some(n=>/^(license|licence|copying)(\.|$)/.test(n)),detail:'Open-source usage terms'},
 {label:'Contribution guide',match:names.some(n=>/^contributing(\.|$)/.test(n)),detail:'How to contribute'},
 {label:'Code of conduct',match:names.some(n=>/^code_of_conduct(\.|$)/.test(n)),detail:'Community standards'},
 {label:'.github folder',match:names.includes('.github'),detail:'Potential workflows or issue templates'}]}
