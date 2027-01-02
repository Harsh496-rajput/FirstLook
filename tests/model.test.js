import test from 'node:test';import assert from 'node:assert/strict';import {buildReport,parseRepo,esc,safeLink,daySeries,median,prStats,issueStats,selectSampleIssues,selectSamplePulls,languageStats,rootChecks,releaseCadence,compact} from '../dist/model.js';
test('release cadence sorts stable publication times and uses only adjacent gaps',()=>{
 const releases=[
  {published_at:'2026-12-18T00:00:00Z'},
  {published_at:'2026-12-02T12:00:00+02:00',prerelease:true},
  {published_at:'2026-12-01T00:00:00Z',draft:true},
  {published_at:'2026-12-03T00:00:00Z'},
  {published_at:null,created_at:'2026-12-01T00:00:00Z'},
  {published_at:'bad'},
  {published_at:'2026-02-30T00:00:00Z'},
  {published_at:'2026-12-05T02:00:00+02:00'}
 ];
 assert.deepEqual(releaseCadence(releases),{count:3,medianDays:7.5});
 assert.equal(releases[0].published_at,'2026-12-18T00:00:00Z');
});
test('release cadence requires two valid stable publications and supports same-day gaps',()=>{
 const stable={published_at:'2026-12-31T12:00:00Z'};
 assert.deepEqual(releaseCadence(null),{count:0,medianDays:null});
 assert.deepEqual(releaseCadence([stable,{published_at:'2026-12-31',prerelease:true}]),{count:1,medianDays:null});
 assert.deepEqual(releaseCadence([stable,{published_at:'2026-12-31T00:00:00Z'}]),{count:2,medianDays:0.5});
 assert.deepEqual(releaseCadence([stable,stable]),{count:2,medianDays:0});
});

test('report distinguishes empty samples from failed or missing endpoints',()=>{
 const data={meta:{full_name:'demo/repo'},snapshot:true,fetchedAt:'2026-12-31T12:00:00Z',
  languages:{},pulls:[],issues:[],commits:[],tree:[]};
 const empty=buildReport(data);
 assert.equal(empty.snapshot,true);
 assert.equal(empty.fetchedAt,data.fetchedAt);
 assert.deepEqual(empty.languageStats,[]);
 assert.equal(empty.prSample.total,0);
 assert.equal(empty.issueSample.count,0);
 assert.equal(empty.activity.length,90);
 assert.ok(empty.activity.every(day=>day.count===0));
 assert.ok(empty.rootDocumentation.every(item=>!item.match));
 const endpoints={languages:'languageStats',pulls:'prSample',issues:'issueSample',commits:'activity',tree:'rootDocumentation'};
 for(const [key,field] of Object.entries(endpoints)){
  assert.equal(empty.availability[key],true);
  const failed=buildReport({...data,[key]:null,errors:{[key]:'Unavailable'}});
  assert.equal(failed.availability[key],false);
  assert.equal(failed[field],null);
  assert.equal(failed.unavailable[key],'Unavailable');
  assert.equal(buildReport({...data,[key]:undefined})[field],null);
  assert.equal(buildReport({...data,errors:{[key]:'Failed'}})[field],null);
 }
});

test('report exports only summaries and preserves live metadata',()=>{
 const data={meta:{full_name:'demo/repo',stargazers_count:0},snapshot:false,fetchedAt:'2026-12-31T12:00:00Z',
  commits:[{commit:{message:'private marker',author:{date:'2026-12-31T00:00:00Z'}}}],
  issues:[{title:'private marker',body:'private marker'}],pulls:[],tree:[{name:'README.md',content:'private marker'}],
  languages:{JavaScript:10},sources:{'app.js':'private marker'},errors:{releases:'Unavailable'}};
 const report=buildReport(data);
 assert.equal(report.snapshot,false);
 assert.equal(report.fetchedAt,data.fetchedAt);
 assert.equal(report.counts.stars,0);
 assert.equal(report.activity.at(-1).count,1);
 assert.equal(report.rootDocumentation[0].match,true);
 assert.deepEqual(report.unavailable,{releases:'Unavailable'});
 assert.doesNotMatch(JSON.stringify(report),/private marker/);
});
test('valid repo input',()=>{assert.equal(parseRepo('https://github.com/vitejs/vite/'),'vitejs/vite');assert.equal(parseRepo('owner/my.repo.git'),'owner/my.repo')});
test('reject malformed and spoofed URLs',()=>{for(const v of ['https://evil.com/a/b','https://github.com.evil.com/a/b','github.com/a/b/issues','a/..','a/b/c','https://github.com/a/b?x=1','https://evil@github.com/a/b'])assert.throws(()=>parseRepo(v))});
test('safe rendering',()=>{assert.equal(esc('<img onerror="x">'),'&lt;img onerror=&quot;x&quot;&gt;');assert.equal(safeLink('javascript:alert(1)'),'#');assert.equal(safeLink('https://github.com/a/b'),'https://github.com/a/b')});
test('UTC bins including empty days',()=>{const s=daySeries([{commit:{author:{date:'2026-12-31T12:00:00Z'}}}],3,new Date('2026-12-31T14:00:00Z'));assert.deepEqual(s.map(b=>b.count),[0,0,1])});
test('PR counts and median',()=>{const p=prStats([{state:'open'},{state:'closed',created_at:'2026-12-29T00:00Z',closed_at:'2026-12-31T00:00Z',merged_at:'2026-12-31T00:00Z'}]);assert.equal(p.open,1);assert.equal(p.merged,1);assert.equal(p.medianDays,2);assert.equal(median([1,2,3,4]),2.5);assert.equal(median([]),null)});
test('invalid or reversed close times do not change the median or the PR counts',()=>{
 const start='2024-02-28T00:00:00Z',end='2024-03-01T00:00:00Z';
 const closed=(created_at,closed_at)=>({state:'closed',created_at,closed_at});
 const invalid=[
  {...closed(null,end),merged_at:end},closed(start,null),closed(undefined,end),
  closed(start,undefined),closed('not a date',end),closed(start,'bad'),
  closed('2024-02-30T00:00:00Z',end),closed(start,'2024-02-29T25:00:00Z'),
  closed(end,start),closed(false,end),closed(start,[]),closed(' ',end)
 ];
 assert.deepEqual(prStats(invalid),{total:12,closed:12,merged:1,open:0,medianDays:null});
 const mixed=[...invalid,{state:'open'},closed(start,end),closed(end,end)];
 assert.deepEqual(prStats(mixed),{total:15,closed:14,merged:1,open:1,medianDays:1});
});
test('valid PR durations include zero, fractional days and timezone offsets',()=>{
 const created_at='2026-01-01T00:00:00Z';
 const closed_at='2026-01-01T14:00:00+02:00';
 assert.equal(prStats([{state:'closed',created_at,closed_at}]).medianDays,0.5);
 assert.equal(prStats([{state:'closed',created_at,closed_at:created_at}]).medianDays,0);
});
test('sample PR status filters preserve order and keep open drafts with open PRs',()=>{
 const open={number:7,state:'open'};
 const draft={number:6,state:'open',draft:true};
 const merged={number:4,state:'closed',merged_at:'2027-01-01T10:00:00Z'};
 const closed={number:3,state:'closed',merged_at:null};
 const closedDraft={number:2,state:'closed',draft:true,merged_at:null};
 const sample=[open,merged,draft,closed,closedDraft];
 assert.deepEqual(selectSamplePulls(sample,'all'),[open,merged,draft,closed,closedDraft]);
 assert.deepEqual(selectSamplePulls(sample,'open'),[open,draft]);
 assert.deepEqual(selectSamplePulls(sample,'merged'),[merged]);
 assert.deepEqual(selectSamplePulls(sample,'closed-unmerged'),[closed,closedDraft]);
 assert.deepEqual(selectSamplePulls([open],'merged'),[]);
 assert.deepEqual(selectSamplePulls(null,'all'),[]);
});
test('issues exclude PRs',()=>{const v=issueStats([{labels:[{name:'good first issue'}],assignees:[]},{pull_request:{},labels:[]}]);assert.deepEqual(v,{count:1,starter:1,unassigned:1})});
test('sample issue search combines titles and issue numbers with the existing filters',()=>{
 const issue={number:123,title:'Fix the parser',labels:[{name:'good first issue'}],assignees:[]};
 const assigned={number:1234,title:'Improve parser help',labels:[],assignees:[{login:'example'}]};
 const pull={number:124,title:'Parser PR',pull_request:{},labels:[],assignees:[]};
 const sample=[issue,assigned,pull];
 assert.deepEqual(selectSampleIssues(sample,'all','  PARSER '),[issue,assigned]);
 assert.deepEqual(selectSampleIssues(sample,'starter','parser'),[issue]);
 assert.deepEqual(selectSampleIssues(sample,'unassigned','parser'),[issue]);
 assert.deepEqual(selectSampleIssues(sample,'all','123'),[issue]);
 assert.deepEqual(selectSampleIssues(sample,'all','#123'),[issue]);
 assert.deepEqual(selectSampleIssues(sample,'all','124'),[]);
 assert.deepEqual(selectSampleIssues(sample,'starter',''),[issue]);
 assert.deepEqual(selectSampleIssues(sample,'all',''),[issue,assigned]);
 assert.deepEqual(selectSampleIssues(null,'all','parser'),[]);
});
test('language shares',()=>{assert.deepEqual(languageStats({JS:75,CSS:25}).map(v=>v.percent),[75,25]);assert.deepEqual(languageStats(null),[])});
test('root signals explicit',()=>{const a=rootChecks([{name:'README.md'},{name:'LICENSE'},{name:'.github'}]);assert.equal(a.filter(v=>v.match).length,3);assert.equal(a.find(v=>v.label==='Contribution guide').match,false)});

test('compact count formatting preserves zero and abbreviates positive values',()=>{assert.equal(compact(0),'0');assert.equal(compact(999),'999');assert.equal(compact(1500),'1.5K');assert.equal(compact('2500'),'2.5K')});
test('compact marks missing and invalid count values as unavailable',()=>{for(const value of [null,undefined,'','   ','not-a-number',NaN,Infinity,-1,true])assert.equal(compact(value),'—')});
