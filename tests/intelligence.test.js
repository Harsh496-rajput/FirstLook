import test from 'node:test';import assert from 'node:assert/strict';
import {cleanTree,isScannable,roleFor,pickScanFiles,summarizeReadme,documentedFlow,readManifest,staticReferences,impactFor,peerCandidates,classifyCommit,projectMemory,filterMemory,featureSearch} from '../dist/intelligence.js';
test('timeline kind combines with title and theme without confusing release commits with published releases',()=>{
 const date='2026-12-31T12:00:00Z';
 const entries=projectMemory([
  {commit:{message:'release: v1',author:{date}}},
  {commit:{message:'fix: v1 typo',author:{date}}}
 ],[{name:'v1',published_at:date},{name:'v2',published_at:date}]);
 assert.deepEqual(filterMemory(entries,'commit','Release',' V1 '),[entries[0]]);
 assert.deepEqual(filterMemory(entries,'release','Release','v1'),[entries[2]]);
 assert.deepEqual(filterMemory(entries,'release','Fix',''),[]);
 assert.deepEqual(filterMemory(entries,'all','all',''),entries);
 assert.deepEqual(filterMemory(entries,'all','Release','v1'),[entries[0],entries[2]]);
});
const files=['README.md','package.json','src/index.ts','src/service.ts','src/api/routes.ts','src/db/model.ts','src/service.test.ts','src/util.ts','.env','dist/build.js'].map(path=>({path,type:'blob',size:200}));
test('exclude secrets and generated output',()=>{assert.equal(cleanTree(files).length,8);assert.equal(isScannable(files[8]),false);assert.equal(isScannable({...files[0],size:200000}),false)});
test('classification identifies useful layers',()=>{assert.equal(roleFor('src/index.ts'),'Entry points');assert.equal(roleFor('src/api/routes.ts'),'API & routes');assert.equal(roleFor('src/service.test.ts'),'Tests');assert.ok(pickScanFiles(cleanTree(files)).includes('src/index.ts'))});
test('readme markdown summary',()=>{const r=summarizeReadme('# Demo\n\nA simple tool for testing.\n\n## Setup\nRun npm test');assert.equal(r.intro,'A simple tool for testing.');assert.ok(r.headings.includes('Setup'))});
test('readme summary excludes headings inside backtick and tilde fences',()=>{
 const many=Array.from({length:14},(_,i)=>`## Section ${i+1}`).join('\n');
 const md=['# Demo','','Intro text.','','```sh','# install','## fake backtick heading','```','','~~~bash','# tilde comment','### fake tilde heading','~~~','','## Real After Fence',many].join('\n');
 const r=summarizeReadme(md);
 assert.equal(r.intro,'Intro text.');
 assert.equal(r.headings.length,12);
 assert.equal(r.headings[0],'Demo');
 assert.equal(r.headings[1],'Real After Fence');
 assert.ok(!r.headings.includes('install'));
 assert.ok(!r.headings.includes('fake backtick heading'));
 assert.ok(!r.headings.includes('tilde comment'));
 assert.ok(!r.headings.includes('fake tilde heading'));
});
test('manifest evidence and no execution',()=>{const m=readManifest(JSON.stringify({main:'src/index.ts',scripts:{test:'node --test'},dependencies:{express:'1'}}));assert.deepEqual(m.entry,['src/index.ts']);assert.deepEqual(m.scripts,['test']);assert.deepEqual(m.dependencies,['express'])});
test('Go manifest evidence keeps module, language version and declared requirements',()=>{
 const source=[
  'module "example.test/cloud/agent" // comment',
  'go 1.24.2',
  'require example.test/one v1.0.0',
  'require (',
  '  `example.test/two/v2` v2.1.0 // indirect',
  '  example.test/three v0.0.0-20270101100000-abcdef123456',
  ')',
  'exclude example.test/ignored v1.0.0',
  'replace (',
  '  example.test/four v1.0.0 => ../four',
  ')',
  'toolchain go1.25.0',
 ].join('\r\n');
 assert.deepEqual(readManifest(source,'internal/service/go.mod'),{
  name:'example.test/cloud/agent',goVersion:'1.24.2',dependencies:['example.test/one','example.test/two/v2','example.test/three']
 });
 assert.deepEqual(readManifest('module example.test/sample','go.mod'),{name:'example.test/sample',goVersion:null,dependencies:[]});
 assert.equal(readManifest(source,'internal/service/tools.mod'),null);
 assert.equal(readManifest(source,'internal/service/other-go.mod'),null);
});
test('malformed Go declarations do not produce manifest claims',()=>{
 for(const invalid of [
  'go 1.24',
  'module "bad path"',
  'module example.test/a\nmodule example.test/b',
  'module example.test/a\ngo unknown',
  'module example.test/a\nrequire (\n example.test/b v1.0.0',
  'module example.test/a\nrequire example.test/b',
 ])assert.equal(readManifest(invalid,'go.mod'),null,invalid);
});
test('Go manifest scan uses its exact name and the existing size and request bounds',()=>{
 const make=(path,size=100)=>({path,type:'blob',size});
 const candidates=files.concat(make('service/go.mod'),make('go.mod'),make('vendor/other/go.mod'),make('another.mod'));
 assert.equal(isScannable(make('service/go.mod')),true);
 for(const file of [make('another.mod'),make('other-go.mod'),make('vendor/other/go.mod'),make('go.mod',130001)]){
  assert.equal(isScannable(file),false);
 }
 const picked=pickScanFiles(candidates,12);
 assert(picked.includes('package.json'));
 assert(picked.includes('go.mod'));
 assert(!picked.includes('service/go.mod'));
 assert(pickScanFiles(candidates.filter(file=>file.path!=='go.mod'),12).includes('service/go.mod'));
 assert(picked.length<=12);
 assert.equal(pickScanFiles(candidates,2).length,2);
});
test('relative references resolve actual tree paths',()=>{const p=cleanTree(files).map(f=>f.path);const x=staticReferences("import {foo} from './service.js';\nconst x = require('./util');\nimport x from 'external';",'src/index.ts',p);assert.deepEqual(x.map(v=>v.target),['src/service.ts','src/util.ts']);assert.equal(x[0].line,1)});
test('impact has outbound, incoming and plausible tests',()=>{const sources={'src/index.ts':"import './service';",'src/service.ts':"import './util';"};const v=impactFor('src/service.ts',cleanTree(files),sources);assert.equal(v.inbound[0].source,'src/index.ts');assert.equal(v.outbound[0].target,'src/util.ts');assert.ok(v.related.includes('src/service.test.ts'));assert.equal(v.checked,2);assert.ok(peerCandidates('src/service.ts',files).includes('src/index.ts'))});
test('commit classifications',()=>{assert.equal(classifyCommit('feat(core): add caching'),'Feature');assert.equal(classifyCommit('fix!: regression'),'Fix');assert.equal(classifyCommit('update docs'),'Docs');assert.equal(classifyCommit('misc'),'Other')});
test('timeline links and ordering',()=>{const v=projectMemory([{commit:{message:'fix: crash',author:{date:'2026-12-29T12:00:00Z'}},html_url:'https://github.com/a/b/commit/x'}],[{name:'v1',published_at:'2026-12-30T12:00:00Z',body:'- Improved tests',html_url:'https://github.com/a/b/releases/tag/v1'}]);assert.equal(v[0].kind,'release');assert.deepEqual(v[0].notes,['Improved tests']);assert.equal(v[1].type,'Fix')});
test('search returns paths and cited text lines',()=>{const hits=featureSearch('login',cleanTree(files),{'src/service.ts':'export function login() {}'});assert.equal(hits[0].path,'src/service.ts');assert.equal(hits[0].line,1)});

test('documented request flow has heading and source line',()=>{const flows=documentedFlow('# Project\n\n## Architecture\n- Entry calls the API\n- API validates input\n## Other\nUnrelated');assert.equal(flows[0].line,3);assert.deepEqual(flows[0].lines,['Entry calls the API','API validates input'])});

test('documented Mermaid flow maps named nodes and sequence actions',()=>{const md='## Architecture\n```mermaid\nflowchart TD\nA["React UI"] --> B\nB["API"] --> C\nC["Storage"]\n```\n## Request flow\n```mermaid\nparticipant UI as Frontend\nparticipant API as Backend\nUI->>API: Send request\n```';const flows=documentedFlow(md);assert.deepEqual(flows[0].lines,['React UI → API','API → Storage']);assert.deepEqual(flows[1].lines,['Frontend → Backend — Send request'])});

test('readme summary tracks marker type and opening fence length',()=>{
 const md=['# Demo','', 'Intro text.','','````markdown','~~~','# hidden tilde','~~~','```','# hidden short backtick','```','```` trailing text','# still hidden','`````  ','## Real'].join('\n');
 const r=summarizeReadme(md);assert.deepEqual(r.headings,['Demo','Real']);assert.equal(r.intro,'Intro text.');
});
test('readme summary skips an unterminated tilde fence',()=>{
 const md=['# Demo','','~~~markdown','```','# hidden backtick','```','~~','# hidden short tilde'].join('\n');
 assert.deepEqual(summarizeReadme(md).headings,['Demo']);assert.equal(summarizeReadme(md).intro,'');
});
