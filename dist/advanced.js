import {esc,asList,dateOf} from './model.js';
import {cleanTree,isScannable,roleFor,roleInfo,pickScanFiles,summarizeReadme,documentedFlow,readManifest,staticReferences,impactFor,peerCandidates,featureSearch,projectMemory,filterMemory,basename,dirname} from './intelligence.js';
const views=new Set(['tour','impact','memory']);
const roles=['Entry points','API & routes','Core logic & services','Data & storage','Auth & middleware','UI & presentation','Build & configuration','Tests','Documentation','Other source'];
const $=q=>document.querySelector(q),$$=q=>[...document.querySelectorAll(q)];
const sessions=new Map();
let bound=null,renderCurrent=null,api=null;
const text=(v,limit=160)=>esc(String(v??'').slice(0,limit));
const panel=(h,sub,body)=>'<article class="panel adv-panel"><div class="panel-title"><div><h3>'+esc(h)+'</h3><p>'+esc(sub)+'</p></div></div>'+body+'</article>';
const empty=s=>'<p class="empty">'+esc(s)+'</p>';
const chip=s=>'<span class="chip">'+esc(s)+'</span>';
const metric=(l,v,s)=>'<article class="metric"><div class="label">'+esc(l)+'</div><strong>'+esc(v)+'</strong><small>'+esc(s)+'</small></article>';
function fileURL(data,path,line){return data.meta.html_url+'/blob/'+encodeURIComponent(data.meta.default_branch||'main')+'/'+path.split('/').map(encodeURIComponent).join('/')+(line?'#L'+line:'')}
function link(data,path,line){return '<a class="file-link" href="'+esc(fileURL(data,path,line))+'" target="_blank" rel="noopener noreferrer">'+esc(path)+(line?':'+line:'')+'</a>'}
function gh(url,label){let href='#';try{const u=new URL(url);if(u.protocol==='https:'&&u.hostname==='github.com')href=u.href}catch{}return '<a href="'+esc(href)+'" target="_blank" rel="noopener noreferrer">'+esc(label)+'</a>'}
function state(data){const key=data.meta.full_name.toLowerCase()+'@'+data.meta.default_branch;if(!sessions.has(key))sessions.set(key,{key,files:[],sources:{},failed:{},treeStatus:'idle',scanStatus:'idle',truncated:false,requests:0,maxRequests:30,impactTarget:'',impactStatus:'idle',impactError:'',query:'',memoryKind:'all',memoryType:'all',memorySearch:'',memoryMax:30});return sessions.get(key)}
function refresh(data){if(bound===data)renderCurrent?.()}
export function bindAdvanced(data,{render,fetchAPI}){bound=data;renderCurrent=render;api=fetchAPI}
export function isAdvanced(view){return views.has(view)}
async function getTree(data){
 const s=state(data);if(s.treeStatus!=='idle')return s.treePromise;
 s.treeStatus='loading';refresh(data);
 s.treePromise=(async()=>{
  try{const raw=await api(data.meta.full_name+'/git/trees/'+encodeURIComponent(data.meta.default_branch||'main')+'?recursive=1');if(!Array.isArray(raw.tree))throw Error('Git tree not returned');s.files=cleanTree(raw.tree);s.truncated=!!raw.truncated||raw.tree.length>12000;s.treeStatus='ready'}
  catch(e){s.treeError=e.message;const raw=asList(data.tree).map(x=>({path:x.path,type:x.type==='dir'?'tree':'blob',size:x.size,sha:x.sha}));s.files=cleanTree(raw);s.truncated=true;s.treeStatus=s.files.length?'partial':'failed'}
  refresh(data)
 })();return s.treePromise;
}
async function getSource(data,path){
 const s=state(data);if(Object.hasOwn(s.sources,path)||Object.hasOwn(s.failed,path))return;
 const f=s.files.find(x=>x.path===path);if(!f||!isScannable(f)||s.requests>=s.maxRequests)return;
 s.requests++;
 try{
  const blob=f.sha?await api(data.meta.full_name+'/git/blobs/'+f.sha):await api(data.meta.full_name+'/contents/'+path.split('/').map(encodeURIComponent).join('/')+'?ref='+encodeURIComponent(data.meta.default_branch||'main'));
  if(blob.encoding!=='base64'||typeof blob.content!=='string')throw Error('Unsupported file encoding');
  const raw=atob(blob.content.replace(/\s/g,'')),bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));if(bytes.length>130000)throw Error('File exceeds scan size limit');
  const content=new TextDecoder('utf-8',{fatal:true}).decode(bytes);if(content.includes('\u0000'))throw Error('Binary file');s.sources[path]=content;
 }catch(e){s.failed[path]=e.message}
}
async function runScan(data){
 const s=state(data);if(s.scanStatus!=='idle')return s.scanPromise;
 s.scanStatus='loading';refresh(data);
 s.scanPromise=(async()=>{await getTree(data);if(!s.files.length){s.scanStatus='failed';refresh(data);return}
 const files=pickScanFiles(s.files,12);await Promise.all(files.map(p=>getSource(data,p)));s.scanStatus=Object.keys(s.sources).length?'ready':'partial';refresh(data)})();return s.scanPromise
}
function retryScan(data){const s=state(data);if(s.scanStatus==='loading')return;const key=s.key;sessions.delete(key);runScan(data)}
export function startAdvanced(data,view){if(view==='tour'||view==='impact')runScan(data)}
function scanBanner(s){const tree=s.treeStatus==='ready'?'Indexed tree':s.treeStatus==='partial'?'Root-only fallback':'Tree unavailable';const count=s.files.filter(f=>f.type==='blob').length;return '<div class="adv-banner"><div><span class="adv-dot '+(s.scanStatus==='loading'?'pending':'')+'"></span><strong>'+esc(s.scanStatus==='loading'?'Scanning repository…':tree)+'</strong><small>'+count.toLocaleString()+' indexed files · '+Object.keys(s.sources).length+' inspected source files · '+s.requests+'/'+s.maxRequests+' source request budget'+(s.truncated?' · partial/truncated tree':'')+'</small></div>'+(s.scanStatus==='failed'||s.scanStatus==='partial'?'<button id="retryScan" class="button">Retry scan</button>':'')+'</div>'}
function renderTour(data){
 const s=state(data),scanned=Object.keys(s.sources),m=data.meta;
 if(s.scanStatus==='idle'||s.scanStatus==='loading')return '<div class="section-title"><h2>Codebase Tour</h2><span class="pill">Source analysis</span></div>'+scanBanner(s)+'<div class="skeleton"><span></span><span></span><span></span></div>';
 const readme=scanned.find(p=>/^readme/i.test(basename(p))),summary=summarizeReadme(s.sources[readme]),packagePath=scanned.find(p=>p==='package.json'||basename(p)==='package.json'),manifest=readManifest(s.sources[packagePath],packagePath||'');
 const goPath=scanned.includes('go.mod')?'go.mod':scanned.find(p=>basename(p)==='go.mod');
 const goManifest=goPath?readManifest(s.sources[goPath],goPath):null;
 const packageSignals=manifest?'<div class="subtext">Declared package: '+esc(manifest.name||'Unnamed')+'</div><div class="tagrow" style="margin-top:10px">'+manifest.scripts.map(chip).join('')+'</div><p class="source-note">Script names declared by package.json. Review actual commands before running.</p><div class="tagrow">'+manifest.dependencies.slice(0,12).map(chip).join('')+'</div>':'';
 const goSignals=goManifest?'<p class="subtext">Declared Go module: '+esc(goManifest.name)+'</p>'+
  (goManifest.goVersion?'<p class="subtext">Go version: '+esc(goManifest.goVersion)+'</p>':'')+
  (goManifest.dependencies.length?'<p class="source-note">Required modules in the manifest</p><div class="tagrow">'+goManifest.dependencies.slice(0,12).map(chip).join('')+'</div>':'')+
  '<p class="source-note">Source: '+link(data,goPath)+'</p>':'';
 const groups=roles.map(role=>({role,files:s.files.filter(f=>f.type==='blob'&&roleFor(f.path)===role)})).filter(g=>g.files.length);
 const entries=groups.find(g=>g.role==='Entry points')?.files||[],entryPaths=new Set(entries.map(f=>f.path));
 const confirmed=asList(manifest?.entry).map(x=>x.replace(/^\.\//,'')).filter(p=>s.files.some(f=>f.path===p));
 const sourceLinks=scanned.flatMap(p=>staticReferences(s.sources[p],p,s.files.map(f=>f.path)).map(r=>({from:p,...r}))).slice(0,16);
 const hits=featureSearch(s.query,s.files,s.sources),flow=documentedFlow(s.sources[readme]);
 return '<div class="section-title"><h2>Codebase Tour</h2><span class="pill">Evidence-based · no AI API</span></div>'+scanBanner(s)+(s.treeError?'<div class="callout">Tree indexing response: '+esc(s.treeError)+'. Root-level paths may still be available.</div>':'')+
 '<div class="columns equal">'+panel('What this repository does','Repository description + sampled README','<p class="subtext">'+esc(summary.intro||m.description||'No description or readable README introduction available.')+'</p>'+(readme?'<div class="source-note">Source: '+link(data,readme)+'</div>':'')+(summary.headings.length?'<div class="tagrow" style="margin-top:13px">'+summary.headings.slice(0,8).map(chip).join('')+'</div>':''))+panel('Start here','Manifest-declared paths and filename signals',confirmed.length?confirmed.map(p=>'<div class="row">'+link(data,p)+'<span class="right">Manifest entry</span></div>').join('')+(packagePath?'<p class="source-note">Declared in '+link(data,packagePath)+'</p>':''):entries.length?entries.slice(0,6).map(f=>'<div class="row">'+link(data,f.path)+'<span class="right">Likely entry</span></div>').join(''):empty('No familiar entry filename detected. Begin with README and build manifests.'))+'</div>'+
 '<div class="columns equal">'+panel('Build & run signals','Manifest metadata only; commands are never executed',packageSignals+goSignals||empty('No readable package.json or go.mod manifest in the sampled files.'))+panel('Observed local references','Sampled import / path matches between actual files',sourceLinks.length?sourceLinks.slice(0,7).map(r=>'<div class="relation"><div>'+link(data,r.from,r.line)+'</div><span>references</span><div>'+link(data,r.target)+'</div></div>').join(''):empty('No resolvable relative references in inspected files. This is not proof of no dependencies.'))+'</div>'+
 (flow.length?panel('Documented architecture & request flow','Extracted from repository README; not independently verified runtime behavior',flow.map(v=>'<div class="flow-section"><strong>'+esc(v.title)+'</strong><ul>'+v.lines.map(l=>'<li>'+esc(l)+'</li>').join('')+'</ul><small>Source: '+link(data,readme,v.line)+'</small></div>').join('')):'')+
 '<article class="panel adv-panel"><div class="panel-title"><div><h3>Find a feature</h3><p>Search indexed filenames and the text of inspected files only.</p></div></div><form id="featureForm" class="adv-form"><input id="featureQuery" aria-label="Search repository features" placeholder="e.g. auth, login, database" value="'+esc(s.query)+'"><button class="button primary">Find in codebase</button></form>'+
 (s.query?(hits.length?hits.map(h=>'<div class="row"><span class="folder">▤</span>'+link(data,h.path,h.line)+'<span class="right">'+esc(h.reason)+'</span><button class="button quiet" data-impact="'+esc(h.path)+'">Impact</button></div>').join(''):empty('No match in indexed paths or inspected text. Try a different term or inspect a specific file.')):'<p class="source-note">Results open the matching GitHub path or source line. Not a repository-wide semantic search.</p>')+'</article>'+
 '<div class="section-title"><h2>Architecture map</h2><span class="pill">Filename-based inference</span></div><div class="adv-layer-grid">'+groups.map(g=>panel(g.role,g.files.length+' indexed paths · convention-based', '<p class="subtext">'+esc(roleInfo[g.role]||'')+'</p>'+g.files.slice(0,4).map(f=>'<div class="row">'+link(data,f.path)+'<button class="button quiet" data-impact="'+esc(f.path)+'">Impact</button></div>').join(''))).join('')+'</div><p class="source-note">The architecture map groups paths by conventions; it does not prove runtime data flow. Only the reference list is derived from inspected file text. '+Object.keys(s.failed).length+' source reads failed or were unavailable.</p>'
}
function renderImpact(data){
 const s=state(data);let files=s.files.filter(f=>f.type==='blob'||f.type==='tree');
 const selected=s.impactTarget;const options=files.filter(f=>roleFor(f.path)!=='Other source'||f.path===selected).slice(0,1800);
 if(s.scanStatus==='idle'||s.scanStatus==='loading')return '<div class="section-title"><h2>Change Impact</h2><span class="pill">Source analysis</span></div>'+scanBanner(s)+'<div class="skeleton"><span></span><span></span><span></span></div>';
 let out='<div class="section-title"><h2>Change Impact</h2><span class="pill">Static references + candidates</span></div>'+scanBanner(s)+'<article class="panel adv-panel"><div class="panel-title"><div><h3>Select a file or folder</h3><p>Inspect likely affected files, direct relative references, related tests and docs. No code is executed.</p></div></div><form id="impactForm" class="adv-form"><input id="impactInput" aria-label="Search indexed paths or folders" list="impactPaths" value="'+esc(selected)+'" placeholder="src/index.ts or src/api" required><datalist id="impactPaths">'+options.map(f=>'<option value="'+esc(f.path)+'"></option>').join('')+'</datalist><button class="button primary">Analyze impact</button></form><p class="source-note">Use an exact indexed path. Suggestions show up to 1,800 paths; other indexed paths may be typed manually.</p></article>';
 if(!selected)return out+panel('How to use this','Select a path from your repository','<p class="subtext">FirstLook follows resolvable relative references in the bounded source sample, then surfaces nearby files, tests and documents as candidates. It cannot guarantee all callers, runtime behavior or test coverage.</p>');
 if(s.impactError)return out+'<div class="callout">'+esc(s.impactError)+'</div>';
 if(s.impactStatus==='loading')return out+empty('Inspecting selected path and candidate peer files…');
 const f=files.find(x=>x.path===selected);if(!f)return out+empty('Selected path not found in current index.');
 if(f.type==='tree'){
  const within=files.filter(x=>x.type==='blob'&&x.path.startsWith(selected+'/'));const sampled=Object.keys(s.sources).filter(p=>p.startsWith(selected+'/'));const related=files.filter(x=>x.type==='blob'&&roleFor(x.path)==='Tests'&&x.path.toLowerCase().includes(basename(selected).toLowerCase())).slice(0,10);
  return out+'<div class="grid">'+metric('Files under folder',within.length,'Indexed paths')+metric('Inspected files',sampled.length,'Bounded source sample')+metric('Related test candidates',related.length,'Filename matches')+metric('Role',roleFor(selected),'Path convention')+'</div>'+panel('Folder contents','First 20 matching indexed files',within.slice(0,20).map(x=>'<div class="row">'+link(data,x.path)+'<button class="button quiet" data-impact="'+esc(x.path)+'">Inspect</button></div>').join('')||empty('No indexed files under this folder.'))+panel('Related tests','Heuristic filename matches',related.map(x=>'<div class="row">'+link(data,x.path)+'</div>').join('')||empty('No matching candidates.'))}
 const result=impactFor(selected,s.files,s.sources);const targetReadable=Object.hasOwn(s.sources,selected);
 const list=items=>items.length?items.map(p=>'<div class="row">'+link(data,p)+'</div>').join(''):empty('No candidates found in the index.');
 return out+'<div class="grid">'+metric('Outgoing references',result.outbound.length,targetReadable?'Selected source inspected':'Source not inspected')+metric('Incoming references',result.inbound.length,'From scanned files only')+metric('Test candidates',result.related.length,'Path-based suggestions')+metric('Source files checked',result.checked,'Not exhaustive')+'</div>'+
 '<div class="columns equal">'+panel('Outgoing references','Resolved local references in selected file',targetReadable?(result.outbound.length?result.outbound.map(r=>'<div class="relation">'+link(data,selected,r.line)+'<span>references</span>'+link(data,r.target)+'</div>').join(''):empty('No resolvable references found.')):empty('Selected file could not be read (size, format, budget or API restriction).'))+panel('Incoming references','Observed references from inspected peers',result.inbound.length?result.inbound.map(r=>'<div class="relation">'+link(data,r.source,r.line)+'<span>references</span>'+link(data,selected)+'</div>').join(''):empty('No incoming references found in sampled peers. Unscanned files may still reference it.'))+'</div><div class="columns equal">'+panel('Related tests','Candidates for selected file and observed outgoing references; not guaranteed coverage',list(result.related))+panel('Nearby files','Same-directory candidates',list(result.nearby))+'</div><div class="columns equal">'+panel('Relevant documentation','Root or related documentation candidates',list(result.docs))+panel('Review before changing','Suggested review, not vulnerability or risk scores',result.concerns.map(t=>'<div class="check"><span class="ok">•</span>'+esc(t)+'</div>').join('')||empty('Review contracts and tests manually.'))+'</div><p class="source-note">Analysis is heuristic and bounded. It may miss alias imports, dynamic imports, language-specific resolution and runtime dependencies. Always validate changes with tests.</p>';
}
async function inspect(data,target){const s=state(data);target=String(target||'').trim();s.impactTarget=target;s.impactError='';const f=s.files.find(x=>x.path===target);if(!f){s.impactStatus='failed';s.impactError='This exact path was not found in the indexed tree.';refresh(data);return}
 s.impactStatus='loading';refresh(data);
 const id=target;try{if(f.type==='blob')await getSource(data,target);await Promise.all(peerCandidates(target,s.files,7).map(p=>getSource(data,p)));if(s.impactTarget===id)s.impactStatus='ready'}catch(e){if(s.impactTarget===id){s.impactError=e.message;s.impactStatus='failed'}}refresh(data)
}
function renderMemory(data){
 const s=state(data),entries=projectMemory(data.commits,data.releases),types=['Feature','Fix','Performance','Refactor','Docs','Tests','Build/CI','Security','Maintenance','Release','Revert','Other'];
 const filtered=filterMemory(entries,s.memoryKind,s.memoryType,s.memorySearch);
 const counts=Object.fromEntries(types.map(t=>[t,entries.filter(e=>e.type===t).length]));
 const weeks=entries.reduce((o,e)=>{const month=e.date.slice(0,7);o[month]=(o[month]||0)+1;return o},{});
 return '<div class="section-title"><h2>Project Memory</h2><span class="pill">Evidence-linked timeline</span></div><div class="callout">Commit titles are classified using conventional prefixes or keywords; release summaries quote the first published bullet points. These are not AI-generated explanations or a complete changelog.</div><div class="grid">'+metric('Features',counts.Feature,'Recent commit title signals')+metric('Fixes',counts.Fix,'Recent title signals')+metric('Releases',entries.filter(e=>e.kind==='release').length,'Published releases')+metric('Timeline entries',entries.length,'Bounded commits + releases')+'</div>'+
 '<div class="columns equal">'+panel('Change themes','Counts in observed timeline',types.filter(t=>counts[t]).map(t=>'<button class="theme-count '+(s.memoryType===t?'active':'')+'" data-memory-type="'+esc(t)+'"><span>'+esc(t)+'</span><strong>'+counts[t]+'</strong></button>').join('')||empty('No entries.'))+panel('History coverage','Observed month buckets',Object.entries(weeks).map(([m,n])=>'<div class="row"><span class="mono">'+esc(m)+'</span><span class="right">'+n+' entries</span></div>').join('')||empty('No observed history.'))+'</div>'+
 '<article class="panel adv-panel"><div class="panel-title"><div><h3>Engineering timeline</h3><p>Filter features, fixes, releases and other changes. Click a source to inspect its actual diff or release notes.</p></div></div><form class="adv-form" id="memoryForm"><input id="memoryQuery" value="'+esc(s.memorySearch)+'" placeholder="Search change titles"><select id="memoryKind" aria-label="Entry kind"><option value="all">All entries</option><option value="commit" '+(s.memoryKind==='commit'?'selected':'')+'>Commits</option><option value="release" '+(s.memoryKind==='release'?'selected':'')+'>Releases</option></select><select id="memoryType" aria-label="Change theme"><option value="all">All categories</option>'+types.map(t=>'<option '+(s.memoryType===t?'selected':'')+' value="'+esc(t)+'">'+esc(t)+'</option>').join('')+'</select><button class="button primary">Filter</button><button type="button" class="button quiet" id="clearMemory">Clear</button></form><div class="timeline">'+(filtered.length?filtered.slice(0,s.memoryMax).map(e=>'<article class="timeline-entry"><div class="timeline-date">'+esc(dateOf(e.date))+'</div><div class="timeline-body"><div class="tagrow">'+chip(e.type)+chip(e.kind==='release'?'Release notes':'Commit')+'</div><h3>'+gh(e.url,e.title)+'</h3>'+(e.notes?.length?'<ul>'+e.notes.map(n=>'<li>'+esc(n)+'</li>').join('')+'</ul>':'<p class="source-note">Classified from commit title · '+esc(e.author)+'</p>')+'</div></article>').join(''):empty('No matching activity.'))+'</div>'+(filtered.length>s.memoryMax?'<button class="button" id="moreMemory">Show more ('+Math.min(30,filtered.length-s.memoryMax)+')</button>':'')+'<p class="source-note">Loaded up to '+asList(data.commits).length+' commits and '+asList(data.releases).length+' releases. Duplicate release commits and release records may both appear.</p></article>';
}
export function renderAdvanced(data,view){return view==='tour'?renderTour(data):view==='impact'?renderImpact(data):renderMemory(data)}
export function wireAdvanced(data,view,switchView){
 const s=state(data);$('#retryScan')?.addEventListener('click',()=>retryScan(data));$('#featureForm')?.addEventListener('submit',e=>{e.preventDefault();s.query=$('#featureQuery').value.trim();refresh(data)});
 $$('.adv-panel [data-impact], .adv-layer-grid [data-impact]').forEach(b=>b.onclick=()=>{switchView('impact');inspect(data,b.dataset.impact)});
 $('#impactForm')?.addEventListener('submit',e=>{e.preventDefault();inspect(data,$('#impactInput').value)});
 $('#memoryForm')?.addEventListener('submit',e=>{e.preventDefault();s.memoryKind=$('#memoryKind').value;s.memorySearch=$('#memoryQuery').value.trim();s.memoryType=$('#memoryType').value;s.memoryMax=30;refresh(data)});
 $('#clearMemory')?.addEventListener('click',()=>{s.memoryKind='all';s.memoryType='all';s.memorySearch='';s.memoryMax=30;refresh(data)});
 $$('[data-memory-type]').forEach(b=>b.onclick=()=>{s.memoryType=s.memoryType===b.dataset.memoryType?'all':b.dataset.memoryType;s.memoryMax=30;refresh(data)});
 $('#moreMemory')?.addEventListener('click',()=>{s.memoryMax+=30;refresh(data)});
}
