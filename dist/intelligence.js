/** Evidence-based, deliberately bounded static repository analysis. */
const SRC=/\.(?:[cm]?[jt]sx?|py|go|java|kt|rs|rb|php|vue|svelte|html|css|scss|yml|yaml|json|toml|md|sh|sql)$/i;
const GENERATED=/(?:^|\/)(?:node_modules|vendor|coverage|build|dist|\.next|\.git|__pycache__|target|\.venv)(?:\/|$)/i;
const SENSITIVE=/(?:^|\/)(?:\.env(?:\..*)?|id_rsa|id_ed25519|credentials(?:\.[^/]*)?|secrets?(?:\.[^/]*)?)(?:\/|$)|\.(?:pem|key|p12|pfx)$/i;
export const basename=p=>p.split('/').at(-1);
export const dirname=p=>p.split('/').slice(0,-1).join('/');
export function isScannable(f){return f?.type==='blob'&&typeof f.path==='string'&&f.size<=130000&&(SRC.test(f.path)||basename(f.path)==='go.mod')&&!GENERATED.test(f.path)&&!SENSITIVE.test(f.path)}
export function cleanTree(tree){return (Array.isArray(tree)?tree:[]).filter(f=>f&&typeof f.path==='string'&&f.path.length<=600&&!GENERATED.test(f.path)&&!SENSITIVE.test(f.path)).slice(0,12000)}
export function roleFor(p){
 const n=basename(p).toLowerCase(),l=p.toLowerCase();
 if(/(?:^|\/)(?:tests?|__tests__|specs?|e2e)(?:\/|$)|\.(?:test|spec)\./.test(l))return 'Tests';
 if(/^(readme|contributing|license|changelog|code_of_conduct)(\.|$)/.test(n)||/(?:^|\/)docs(?:\/|$)/.test(l))return 'Documentation';
 if(/^(package\.json|pyproject\.toml|requirements.*\.txt|cargo\.toml|go\.mod|pom\.xml|build\.gradle|composer\.json|dockerfile|makefile|vercel\.json|tsconfig.*\.json)$/.test(n)||/(?:config|\.github\/workflows)/.test(l))return 'Build & configuration';
 if(/^(main|index|app|server|manage|wsgi|asgi)\.(?:[cm]?[jt]sx?|py|go|rs|java|html)$/.test(n)&&p.split('/').length<=4)return 'Entry points';
 if(/(?:^|\/)(?:api|routes?|controllers?|endpoints?|handlers?)(?:\/|$)|(?:route|controller|handler)\.[jt]sx?$/.test(l))return 'API & routes';
 if(/(?:^|\/)(?:db|database|models?|migrations?|schema|repositories|storage|prisma|supabase)(?:\/|$)|\.(?:sql|prisma)$/.test(l)||/(?:database|storage|supabase|prisma|dbclient)/.test(n))return 'Data & storage';
 if(/(?:^|\/)(?:auth|security|middleware)(?:\/|$)|auth|middleware/.test(n))return 'Auth & middleware';
 if(/(?:^|\/)(?:services?|domain|lib|utils?|core)(?:\/|$)/.test(l))return 'Core logic & services';
 if(/(?:^|\/)(?:components?|pages?|views?|ui|screens?|styles?)(?:\/|$)|\.(?:tsx|jsx|vue|svelte|css|scss|html)$/.test(n))return 'UI & presentation';
 return 'Other source';
}
export const roleInfo={
 'Entry points':'Likely application or package startup. Check these to see how execution begins.',
 'API & routes':'Request-routing and endpoint conventions. Inspect handlers to understand incoming requests.',
 'Core logic & services':'Reusable functions and domain services; likely places to follow implementation logic.',
 'Data & storage':'Models, schema, migrations or storage-related paths. Check persistence and invariants.',
 'Auth & middleware':'Authentication or middleware naming signals. Review access controls before changing.',
 'UI & presentation':'Views, components, styles and other interface files.',
 'Build & configuration':'Dependency manifests, CI, deployment or build configuration.',
 'Tests':'Test and spec naming conventions. Relevant for validating changes.',
 'Documentation':'Project documentation and contribution guidance.',
 'Other source':'Remaining source and configuration candidates.'
};
export function pickScanFiles(files,limit=12){
 const candidates=files.filter(isScannable);
 const priority=['Documentation','Build & configuration','Entry points','API & routes','Core logic & services','Data & storage','Auth & middleware','UI & presentation','Tests'];
 const result=[],seen=new Set();
 const add=f=>{if(f&&!seen.has(f.path)&&result.length<limit){seen.add(f.path);result.push(f.path)}};
 const byDepth=(a,b)=>a.path.split('/').length-b.path.split('/').length||a.path.localeCompare(b.path);
 for(const role of priority){
  const sorted=candidates.filter(f=>basename(f.path)!=='go.mod'&&roleFor(f.path)===role).sort(byDepth);
  if(role==='Documentation')add(sorted.find(f=>/^readme/i.test(basename(f.path)))||sorted[0]);
  else if(role==='Build & configuration')add(sorted.find(f=>f.path==='package.json'||f.path==='pyproject.toml')||sorted[0]);
  else add(sorted[0]);
 }
 add(candidates.filter(f=>basename(f.path)==='go.mod').sort(byDepth)[0]);
 for(const f of candidates.slice().sort((a,b)=>a.path.split('/').length-b.path.split('/').length||a.path.localeCompare(b.path)))if(roleFor(f.path)==='Entry points')add(f);
 for(const f of candidates.slice().sort((a,b)=>a.path.split('/').length-b.path.split('/').length||a.path.localeCompare(b.path)))if(/\.[cm]?[jt]sx?$|\.py$|\.go$|\.rs$/i.test(f.path))add(f);
 return result;
}
export function summarizeReadme(text){
 if(!text)return {headings:[],intro:''};
 const lines=String(text).split(/\r?\n/),prose=[];
 let fence=null;
 for(const line of lines){
  const marker=line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
  if(fence){
   if(marker&&marker[1][0]===fence[0]&&marker[1].length>=fence.length&&/^[ \t]*$/.test(marker[2]))fence=null;
   continue;
  }
  if(marker&&(marker[1][0]!=='`'||!marker[2].includes('`'))){fence=marker[1];continue}
  prose.push(line);
 }
 const paragraph=[];
 for(const line of prose){
  const m=line.match(/^#{1,4}\s+(.+?)\s*#*$/);if(m){if(paragraph.length)break;continue}
  if(!line.trim()){if(paragraph.length)break;continue}
  if(/^\s*(?:[<!\[|>]|[-*]\s|\d+\.\s)/.test(line)||/!\[/.test(line))continue;
  paragraph.push(line.replace(/\[([^\]]+)\]\([^)]+\)/g,'$1').replace(/[*_`]/g,''));
  if(paragraph.join(' ').length>400)break;
 }
 const all=prose.filter(l=>/^#{1,4}\s+/.test(l)).map(l=>l.replace(/^#{1,4}\s+/,'').trim()).slice(0,12);
 return {headings:all,intro:paragraph.join(' ').trim().slice(0,420)};
}
export function documentedFlow(text){
 const sections=[];let current=null,fence=false,diagram=null;
 function mermaidSteps(lines){
  const labels=new Map();
  for(const line of lines){
   for(const m of line.matchAll(/\b([A-Za-z][\w]*)\["([^"]{1,220})"\]/g))labels.set(m[1],m[2]);
   const participant=line.match(/^\s*participant\s+(\w+)\s+as\s+(.+)$/);if(participant)labels.set(participant[1],participant[2].trim())
  }
  const out=[],name=x=>labels.get(x)||x;
  for(const line of lines){
   let m=line.match(/^\s*(\w+)\s*(?:\["[^"]+"\])?\s*(?:-->>|->>|-->|->)\s*(\w+)(?:\s*:\s*(.+))?/);
   if(m)out.push(name(m[1])+' → '+name(m[2])+(m[3]?' — '+m[3].trim():''));
  }
  return out.slice(0,8);
 }
 for(const [i,line] of String(text||'').split(/\r?\n/).entries()){
  if(/^\s*```|^\s*~~~/.test(line)){
   if(!fence){fence=true;diagram=current&&/^\s*(?:```|~~~)mermaid\s*$/i.test(line)?[]:null}
   else{if(diagram&&current)current.lines.push(...mermaidSteps(diagram).slice(0,Math.max(0,8-current.lines.length)));fence=false;diagram=null}continue
  }
  if(fence){if(diagram)diagram.push(line);continue}
  const h=line.match(/^#{1,4}\s+(.+)$/);
  if(h){if(current?.lines.length)sections.push(current);current=/(architecture|request flow|data flow|how it works|system overview)/i.test(h[1])?{title:h[1].trim(),line:i+1,lines:[]}:null;continue}
  if(current&&current.lines.length<4&&line.trim()&&!/^\s*(?:[<!|>]|!\[)/.test(line)){const plain=line.trim().replace(/^[-*]\s+/,'').replace(/\[([^\]]+)\]\([^)]+\)/g,'$1').replace(/[*_`]/g,'');if(plain.length>6)current.lines.push(plain.slice(0,240))}
 }
 if(current?.lines.length)sections.push(current);
 return sections.slice(0,3)
}
function readGoManifest(text){
 let name=null,goVersion=null,block=null;
 const dependencies=new Set();
 const unwrap=value=>(value||'').replace(/^(["`])([^"`]*)\1$/,'$2');
 const modulePath=/^[a-z\d._~-]+(?:\/[a-z\d._~-]+)*$/i;
 const moduleVersion=/^v\d+\.\d+\.\d+(?:[-+][a-z\d.+-]+)?$/i;
 for(const raw of text.split(/\r?\n/)){
  const line=raw.replace(/\/\/.*$/,'').trim();
  if(!line)continue;
  if(line===')'){
   if(!block)return null;
   block=null;
   continue;
  }
  const opening=line.match(/^([a-z][a-z\d]*)\s*\($/);
  if(opening){
   if(block||opening[1]==='module'||opening[1]==='go')return null;
   block=opening[1];
   continue;
  }
  const fields=line.split(/\s+/);
  const directive=block||fields.shift();
  const value=unwrap(fields[0]);
  if(directive==='module'){
   if(name!==null||fields.length!==1||!modulePath.test(value))return null;
   name=value;
  }else if(directive==='go'){
   if(goVersion!==null||fields.length!==1||!/^\d+\.\d+(?:\.\d+)?(?:(?:beta|rc)\d+)?$/.test(value))return null;
   goVersion=value;
  }else if(directive==='require'){
   if(fields.length!==2||!modulePath.test(value)||!moduleVersion.test(unwrap(fields[1])))return null;
   if(dependencies.size<24)dependencies.add(value);
  }
 }
 return name&&!block?{name,goVersion,dependencies:[...dependencies]}:null;
}
export function readManifest(text,filename='package.json'){
 if(typeof filename!=='string')return null;
 if(basename(filename)==='go.mod')return typeof text==='string'?readGoManifest(text):null;
 if(!text||!filename.endsWith('package.json'))return null;
 try{const m=JSON.parse(text);return{entry:[m.main,m.module,m.types,typeof m.exports==='string'?m.exports:null].filter(x=>typeof x==='string'),scripts:Object.entries(m.scripts||{}).filter(([k,v])=>typeof v==='string').slice(0,12).map(([k])=>k),dependencies:Object.keys({...m.dependencies,...m.devDependencies}).slice(0,24),name:typeof m.name==='string'?m.name:null}}catch{return null}
}
function normalPath(p){const out=[];for(const bit of p.split('/')){if(!bit||bit==='.')continue;if(bit==='..'){if(!out.length)return null;out.pop()}else out.push(bit)}return out.join('/')}
const extensions=['','.js','.jsx','.ts','.tsx','.mjs','.cjs','.py','.json','.css','.vue','.svelte','.html','/index.js','/index.ts','/index.tsx','/index.jsx','/__init__.py'];
function resolveRelative(from,spec,paths){if(!spec.startsWith('.'))return null;const raw=normalPath(dirname(from)+'/'+spec);if(!raw)return null;const set=new Set(paths);const alternatives=[raw,...extensions.map(x=>raw+x)];if(/\.js$/.test(raw))alternatives.push(raw.replace(/\.js$/,'.ts'),raw.replace(/\.js$/,'.tsx'));return alternatives.find(x=>set.has(x))||null}
export function staticReferences(source,file,paths){
 const refs=[],seen=new Set();if(!source)return refs;
 const lines=String(source).split(/\r?\n/);
 for(let i=0;i<lines.length;i++){
  const line=lines[i];if(/^\s*(?:\/\/|\*|#)/.test(line))continue;
  // Textual syntax match only; no code execution or claim of parser-level completeness.
  const patterns=[/(?:\bfrom\s*|\bimport\s*(?:\(\s*)?|\brequire\s*\(\s*)['"]([^'"]+)['"]/g,/(?:\bsrc|\bhref)\s*=\s*['"]([^'"]+)['"]/g];
  for(const pattern of patterns)for(const m of line.matchAll(pattern)){
    const spec=m[1];if(!spec.startsWith('.'))continue;const target=resolveRelative(file,spec,paths);
    if(target&&!seen.has(target)){seen.add(target);refs.push({target,line:i+1,kind:'relative reference'})}
  }
  if(file.endsWith('.py')){
   const py=line.match(/^\s*from\s+(\.+)([\w.]*)\s+import\s+/);
   if(py){const target=resolveRelative(file,'../'.repeat(py[1].length-1)+'./'+py[2].replaceAll('.','/'),paths);if(target&&!seen.has(target)){seen.add(target);refs.push({target,line:i+1,kind:'relative Python import'})}}
  }
 }
 return refs;
}
export function impactFor(target,files,sources){
 const all=files.filter(f=>f.type==='blob').map(f=>f.path),sourcePaths=Object.keys(sources);
 const outbound=staticReferences(sources[target],target,all);
 const inbound=sourcePaths.filter(p=>p!==target).flatMap(p=>staticReferences(sources[p],p,all).filter(r=>r.target===target).map(r=>({source:p,line:r.line,kind:r.kind})));
 const stem=basename(target).replace(/\.[^/.]+$/,'').replace(/(?:\.test|\.spec)$/,'').toLowerCase(),parent=dirname(target);
 const relatedStems=[stem,...outbound.map(r=>basename(r.target).replace(/\.[^/.]+$/,'').toLowerCase())].filter(Boolean);
 const related=all.filter(p=>p!==target&&roleFor(p)==='Tests'&&(relatedStems.some(v=>basename(p).toLowerCase().includes(v))||parent&&p.startsWith(parent+'/'))).slice(0,12);
 const nearby=all.filter(p=>p!==target&&dirname(p)===parent&&roleFor(p)!=='Tests').slice(0,10);
 const docs=all.filter(p=>roleFor(p)==='Documentation'&&(basename(p).toLowerCase().includes(stem)||dirname(p)===parent||/^readme/i.test(basename(p)))).slice(0,8);
 const concerns=[];const role=roleFor(target);
 if(['Auth & middleware','Data & storage','API & routes','Build & configuration'].includes(role))concerns.push('Review compatibility and security assumptions for '+role.toLowerCase()+'.');
 if(inbound.length)concerns.push('Review '+inbound.length+' observed incoming references before changing exports or behavior.');
 if(outbound.length)concerns.push('Verify contracts with '+outbound.length+' referenced local files.');
 if(!related.length)concerns.push('No filename-related test was found in the indexed tree; inspect broader test coverage.');
 return {outbound,inbound,related,nearby,docs,concerns,checked:sourcePaths.length};
}
export function peerCandidates(target,files,max=7){
 const parent=dirname(target),stem=basename(target).replace(/\.[^/.]+$/,'').toLowerCase(),isDir=files.some(f=>f.type==='tree'&&f.path===target);
 return files.filter(f=>isScannable(f)&&f.path!==target).map(f=>({path:f.path,score:(isDir&&f.path.startsWith(target+'/')?9:0)+(dirname(f.path)===parent?5:0)+(basename(f.path).toLowerCase().includes(stem)?4:0)+(roleFor(f.path)==='Entry points'?2:0)})).filter(f=>f.score>0).sort((a,b)=>b.score-a.score||a.path.localeCompare(b.path)).slice(0,max).map(f=>f.path);
}
export function classifyCommit(message){
 const title=String(message||'').split(/\r?\n/)[0].trim(),lower=title.toLowerCase();
 const prefix=lower.match(/^(feat|fix|perf|refactor|docs|test|ci|build|chore|revert|security|release)(?:\([^)]*\))?!?:\s*/)?.[1];
 if(prefix)return ({feat:'Feature',fix:'Fix',perf:'Performance',refactor:'Refactor',docs:'Docs',test:'Tests',ci:'Build/CI',build:'Build/CI',chore:'Maintenance',revert:'Revert',security:'Security',release:'Release'})[prefix];
 if(/\b(vulnerability|cve-|security patch)\b/.test(lower))return 'Security';
 if(/\b(fix|bug|regression)\b/.test(lower))return 'Fix';if(/\b(add|implement|introduce|support)\b/.test(lower))return 'Feature';if(/\b(doc|docs|readme)\b/.test(lower))return 'Docs';if(/\b(test|tests)\b/.test(lower))return 'Tests';if(/\b(release|version|bump)\b/.test(lower))return 'Release';return 'Other';
}
export function filterMemory(entries,kind,type,search){
 const query=search.trim().toLowerCase();
 return entries.filter(entry=>(kind==='all'||entry.kind===kind)
  &&(type==='all'||entry.type===type)
  &&entry.title.toLowerCase().includes(query));
}
export function projectMemory(commits,releases){
 const entries=[];for(const c of Array.isArray(commits)?commits:[]){const raw=c.commit?.message||'',title=String(raw).split(/\r?\n/)[0].slice(0,220),date=c.commit?.author?.date||c.commit?.committer?.date;if(!date||!title)continue;entries.push({type:classifyCommit(raw),title,date,url:c.html_url,author:c.author?.login||c.commit?.author?.name||'Unknown',kind:'commit'})}
 for(const r of Array.isArray(releases)?releases:[]){if(!r.published_at)continue;const notes=String(r.body||'').split(/\r?\n/).filter(l=>/^\s*[-*]\s+/.test(l)).slice(0,4).map(l=>l.replace(/^\s*[-*]\s+/,'').replace(/\[([^\]]+)\]\([^)]+\)/g,'$1').slice(0,260));entries.push({type:'Release',title:r.name||r.tag_name||'Release',date:r.published_at,url:r.html_url,notes,kind:'release',author:r.author?.login||'Release'})}
 return entries.filter(e=>Number.isFinite(Date.parse(e.date))).sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));
}
export function featureSearch(query,files,sources,max=30){
 const q=String(query||'').trim().toLowerCase();if(!q)return[];
 const words=q.split(/\s+/).filter(Boolean).slice(0,5),hits=[];
 for(const f of files){if(f.type!=='blob')continue;const path=f.path.toLowerCase();if(words.every(w=>path.includes(w)))hits.push({path:f.path,reason:'Path match',line:null,score:3})}
 for(const [path,text] of Object.entries(sources)){for(const [i,line] of String(text).split(/\r?\n/).entries()){if(words.every(w=>line.toLowerCase().includes(w))){const old=hits.find(h=>h.path===path);if(old){old.reason='Path + sampled text match';old.line=i+1;old.score=5}else hits.push({path,reason:'Sampled text match',line:i+1,score:4});break}}}
 return hits.sort((a,b)=>b.score-a.score||a.path.localeCompare(b.path)).slice(0,max);
}
