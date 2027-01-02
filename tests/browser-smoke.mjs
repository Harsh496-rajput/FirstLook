// Optional local check. See README for the separate browser setup.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';

const dist=new URL('../dist/',import.meta.url);
const files=['index.html','styles.css','app.js','model.js','activity-chart.js','advanced.js','intelligence.js','demo.json'];
const assets=new Map(await Promise.all(files.map(async file=>['/'+file,await readFile(new URL(file,dist))])));
const types={html:'text/html',css:'text/css',js:'text/javascript',json:'application/json'};
const {meta:snapshot,issues,pulls}=JSON.parse(assets.get('/demo.json'));
const origin='https://firstlook.test';
const api='https://api.github.com/repos/';
const readme='A short description from the offline Tour fixture.';
const goModule='example.test/'+ 'long-service-'.repeat(7)+'module';
const tourSources={
 'README.md':readme,
 'package.json':'{"name":"offline-js-package","scripts":{"test":"node --test"}}',
 'go.mod':'module '+goModule+'\n\ngo 1.24.2\nrequire (\n  example.test/mod/v2 v2.0.0 // indirect\n)\n',
 'extra.mod':'module ignored.test/other',
};

async function respond(route,unexpected){
 const request=route.request(),url=new URL(request.url());
 if(request.method()==='GET'){
  if(url.origin===origin&&assets.has(url.pathname)){
   const type=types[url.pathname.split('.').pop()];
   return route.fulfill({body:assets.get(url.pathname),contentType:type+'; charset=utf-8'});
  }
  if(request.resourceType()==='image')return route.abort();
  const repo=api+snapshot.full_name;
  if(url.href===repo+'/git/trees/'+encodeURIComponent(snapshot.default_branch)+'?recursive=1'){
   return route.fulfill({json:{tree:Object.entries(tourSources).map(([path,source])=>({type:'blob',path,size:source.length,sha:path}))}});
  }
  for(const path of ['README.md','package.json','go.mod']){
   if(url.href===repo+'/git/blobs/'+path)return route.fulfill({json:{encoding:'base64',content:Buffer.from(tourSources[path]).toString('base64')}});
  }
  if(url.href===api+'demo/unavailable')return route.fulfill({status:404,json:{}});
 }
 unexpected.push(request.method()+' '+url.origin+url.pathname);
 return route.abort();
}

async function check(browser,width,mobile){
 const page=await browser.newPage({viewport:{width,height:850},serviceWorkers:'block'});
 const errors=[],unexpected=[];
 page.setDefaultTimeout(5000);
 page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/*',route=>respond(route,unexpected));
 async function view(name){
  if(mobile)await page.locator('#mobileNav').selectOption(name);
  else await page.locator('.nav[data-view="'+name+'"]').click();
  assert.equal(await page.locator('#mobileNav').inputValue(),name);
  assert.equal(await page.locator('.nav.active').getAttribute('data-view'),name);
  assert.equal(await page.locator('.nav[aria-current="page"]').getAttribute('data-view'),name);
 }
 try{
  await page.goto(origin+'/index.html');
  await page.locator('#status').filter({hasText:'Example snapshot'}).waitFor();
  assert(await page.locator('#repoHero h2').isVisible(),'Snapshot should be visible');
  assert.equal(await page.locator('#repoHero h2').innerText(),snapshot.full_name);
  assert.equal(await page.locator('#mobileNav').isVisible(),mobile);
  await page.locator('[data-quick="tour"]').waitFor();

  await view('activity');
  await page.getByRole('heading',{name:'Commit activity'}).waitFor();
  await page.locator('#calendarCoverage').waitFor();
  await page.locator('.chart-details summary').press('Enter');
  for(const days of [7,90,30]){
   await page.locator('[data-period="'+days+'"]').click();
   assert.equal(await page.locator('.chart-details[open] tbody tr').count(),days);
   assert.equal(await page.locator('[data-period]:focus').getAttribute('data-period'),String(days));
  }

  await view('work');
  const sample=issues.filter(issue=>!issue.pull_request);
  const search=page.locator('#issueSearch'),results=page.locator('#issueResults tbody tr');
  await search.fill('#'+sample[0].number);
  assert.equal(await results.count(),1);
  assert.equal(await results.locator('a').textContent(),'#'+sample[0].number+' '+sample[0].title.slice(0,150));
  await search.clear();
  assert.equal(await results.count(),sample.length);

  const pullStatus=page.getByRole('combobox',{name:'Pull request status'});
  const pullResults=page.locator('#pullResults tbody tr');
  const draftCount=pulls.filter(pull=>pull.state==='open'&&pull.draft).length;
  assert.equal(await pullStatus.count(),1);
  assert.equal(await pullResults.count(),pulls.length);
  await pullStatus.focus();
  await pullStatus.selectOption('open');
  assert.equal(await pullResults.count(),pulls.filter(pull=>pull.state==='open').length);
  assert.equal(await pullResults.getByText('Draft',{exact:true}).count(),draftCount);
  assert.equal(await pullStatus.evaluate(select=>select===document.activeElement),true);
  await page.getByRole('button',{name:'Starter labels',exact:true}).click();
  assert.equal(await pullStatus.inputValue(),'open');
  await search.fill('no such sampled issue');
  await pullStatus.selectOption('closed-unmerged');
  assert.equal(await pullResults.count(),pulls.filter(pull=>pull.state==='closed'&&!pull.merged_at).length);
  assert.equal(await search.inputValue(),'no such sampled issue');
  assert.equal(await page.locator('[data-filter].active').getAttribute('data-filter'),'starter');
  await pullStatus.selectOption('merged');
  const mergedCount=pulls.filter(pull=>pull.state==='closed'&&pull.merged_at).length;
  assert.equal(await pullResults.count(),mergedCount);
  if(!mergedCount)assert.equal(await page.getByText('No matching pull requests in this sample.',{exact:true}).count(),1);
  await pullStatus.selectOption('all');
  assert.equal(await pullResults.count(),pulls.length);

  await view('tour');
  await page.getByText(readme,{exact:true}).waitFor();
  const buildPanel=page.locator('article.panel').filter({has:page.getByRole('heading',{name:'Build & run signals',exact:true})});
  await buildPanel.getByText('Declared package: offline-js-package',{exact:true}).waitFor();
  await buildPanel.getByText('Declared Go module: '+goModule,{exact:true}).waitFor();
  await buildPanel.getByText('Go version: 1.24.2',{exact:true}).waitFor();
  await buildPanel.getByText('example.test/mod/v2',{exact:true}).waitFor();
  assert.equal(await buildPanel.getByRole('link',{name:'go.mod',exact:true}).getAttribute('href'),snapshot.html_url+'/blob/'+encodeURIComponent(snapshot.default_branch)+'/go.mod');
  assert(await buildPanel.evaluate(panel=>panel.scrollWidth<=panel.clientWidth));
  await page.getByText('3/30 source request budget',{exact:false}).waitFor();
  await view('overview');
  await page.locator('[data-quick="tour"]').waitFor();

  await page.locator('#repoInput').fill('demo/unavailable');
  await page.getByRole('button',{name:'Analyze repository'}).click();
  await page.locator('#status.error').filter({hasText:'Repository not found'}).waitFor();
  assert(await page.locator('#repoHero h2').isVisible(),'Snapshot should be visible');
  assert.equal(await page.locator('#repoHero h2').innerText(),snapshot.full_name);

  const first=api+'demo/folders-a',second=api+'demo/folders-b';
  let finishOld,finishNew;
  const oldFolder=new Promise(resolve=>{finishOld=resolve});
  const newFolder=new Promise(resolve=>{finishNew=resolve});
  const longTitle='Merged '+ 'long title '.repeat(20)+'end';
  await page.route(/^https:\/\/api\.github\.com\/repos\/demo\/folders-[ab](?:\/|$)/,async route=>{
   const url=route.request().url();
   for(const repo of [first,second]){
    const name=repo.split('/').at(-1);
    if(url===repo)return route.fulfill({json:{...snapshot,name,full_name:'demo/'+name}});
    if(url===repo+'/contents')return route.fulfill({json:[{type:'dir',name:'src',path:'src'}]});
    if(url===repo+'/contents/src')return route.fulfill(await (repo===first?oldFolder:newFolder));
    if(url===repo+'/languages')return route.fulfill({json:{}});
    if(repo===first&&url.startsWith(repo+'/pulls?'))return route.fulfill({json:[
     {number:99,title:longTitle,state:'closed',merged_at:'2027-01-01T00:00:00Z',html_url:'https://github.com/demo/folders-a/pull/99'},
     {number:98,title:'Closed draft',state:'closed',draft:true,html_url:'https://github.com/demo/folders-a/pull/98'},
    ]});
    if(repo===second&&url.startsWith(repo+'/pulls?'))return route.fulfill({status:503,json:{}});
    if(url.startsWith(repo+'/'))return route.fulfill({json:[]});
   }
   return route.fallback();
  });
  // Simulate a transport that still completes the old request after cancellation.
  await page.evaluate(oldUrl=>{
   const fetch=window.fetch.bind(window);
   window.fetch=(url,options)=>url===oldUrl?fetch(url,{...options,signal:undefined}):fetch(url,options);
  },first+'/contents/src');
  async function openFolder(repo){
   await page.locator('#repoInput').fill('demo/'+repo.split('/').at(-1));
   await page.getByRole('button',{name:'Analyze repository'}).click();
   await page.locator('#status').filter({hasText:'Live GitHub data'}).waitFor();
   await view('files');
   const request=page.waitForRequest(repo+'/contents/src');
   await page.getByRole('button',{name:'src',exact:true}).click();
   await request;
  }
  await openFolder(first);
  await openFolder(second);
  const oldResponse=page.waitForResponse(first+'/contents/src');
  finishOld(mobile?{status:503,json:{}}:{json:[{type:'file',name:'stale.js'}]});
  await (await oldResponse).finished();
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await page.getByText('Loading directory…',{exact:true}).count(),1);
  assert.equal(await page.locator('.crumbPath').textContent(),'demo/folders-b/');
  assert.equal(await page.locator('#status.error').count(),0);
  finishNew({json:[{type:'file',name:'current.js',html_url:'https://github.com/demo/folders-b/blob/main/src/current.js'}]});
  await page.getByRole('link',{name:'current.js',exact:true}).waitFor();
  assert.equal(await page.locator('.crumbPath').textContent(),'demo/folders-b/src');
  assert.equal(await page.getByText('stale.js',{exact:true}).count(),0);
  await page.getByRole('button',{name:'Parent folder'}).click();
  assert.equal(await page.locator('.crumbPath').textContent(),'demo/folders-b/');
  await page.getByRole('button',{name:'src',exact:true}).waitFor();
  await view('work');
  const pullPanel=page.locator('article.panel').filter({has:page.getByRole('heading',{name:'Pull requests',exact:true})});
  assert.equal(await pullPanel.getByText('Data unavailable for this endpoint.',{exact:true}).count(),1);
  assert.equal(await pullPanel.getByRole('combobox').count(),0);
  await page.locator('#repoInput').fill('demo/folders-a');
  await page.getByRole('button',{name:'Analyze repository'}).click();
  await page.locator('#status').filter({hasText:'cached for 5 minutes'}).waitFor();
  await view('work');
  assert.equal(await pullStatus.inputValue(),'all');
  await pullStatus.selectOption('merged');
  assert.equal(await pullResults.locator('a').textContent(),'#99 '+longTitle.slice(0,150));
  await pullStatus.selectOption('closed-unmerged');
  assert.equal(await pullResults.getByText('closed',{exact:true}).count(),1);
  assert.equal(await pullResults.getByText('Draft',{exact:true}).count(),0);
  await pullStatus.selectOption('open');
  assert.equal(await pullResults.count(),0);
  assert.equal(await pullPanel.getByText('No matching pull requests in this sample.',{exact:true}).count(),1);

  const crumbsRepo=api+'demo/breadcrumbs';
  const contents=crumbsRepo+'/contents';
  const featureName='features & tools '+'x'.repeat(72);
  const nested='src/'+featureName,nestedUrl=contents+'/src/features%20%26%20tools%20'+'x'.repeat(72);
  const seen=[];
  let finishFailure,failNextAncestor=false;
  const failedAncestor=new Promise(resolve=>{finishFailure=resolve});
  const folder=(name,path)=>({type:'dir',name,path});
  await page.route(/^https:\/\/api\.github\.com\/repos\/demo\/breadcrumbs(?:\/|$)/,async route=>{
   const url=route.request().url();
   if(url===crumbsRepo)return route.fulfill({json:{...snapshot,name:'breadcrumbs',full_name:'demo/breadcrumbs'}});
   if(url===contents)return route.fulfill({json:[folder('src','src')]});
   if(url.startsWith(contents+'/'))seen.push(url);
   if(url===contents+'/src')return route.fulfill({json:[folder(featureName,nested)]});
   if(url===nestedUrl)return route.fulfill(failNextAncestor?await failedAncestor:{json:[folder('auth',nested+'/auth')]});
   if(url===nestedUrl+'/auth')return route.fulfill({json:[{type:'file',name:'login.js',html_url:'https://github.com/demo/breadcrumbs/blob/main/src/login.js'}]});
   if(url===crumbsRepo+'/languages')return route.fulfill({json:{}});
   if(url.startsWith(crumbsRepo+'/')&&!url.startsWith(contents+'/'))return route.fulfill({json:[]});
   return route.fallback();
  });
  await page.locator('#repoInput').fill('demo/breadcrumbs');
  await page.getByRole('button',{name:'Analyze repository'}).click();
  await page.locator('#status').filter({hasText:'Live GitHub data'}).waitFor();
  await view('files');
  const breadcrumbs=page.getByRole('navigation',{name:'Repository folders'});
  assert.equal(await breadcrumbs.count(),1);
  const current=breadcrumbs.locator('[aria-current="location"]');
  async function openNested(){
   for(const segment of [featureName,'auth'])await page.locator('.row').getByRole('button',{name:segment,exact:true}).click();
   await page.getByRole('link',{name:'login.js',exact:true}).waitFor();
   assert.equal(await current.textContent(),'auth');
   assert(await breadcrumbs.evaluate(nav=>nav.scrollWidth<=nav.clientWidth));
  }
  await page.locator('.row').getByRole('button',{name:'src',exact:true}).click();
  await openNested();
  assert.deepEqual(seen,[contents+'/src',nestedUrl,nestedUrl+'/auth']);
  await breadcrumbs.getByRole('button',{name:'src',exact:true}).press('Enter');
  await page.locator('.row').getByRole('button',{name:featureName,exact:true}).waitFor();
  assert.equal(await current.textContent(),'src');
  assert(await current.evaluate(node=>node===document.activeElement));
  await openNested();
  failNextAncestor=true;
  const failedRequest=page.waitForRequest(nestedUrl);
  await breadcrumbs.getByRole('button',{name:featureName,exact:true}).click();
  await failedRequest;
  await page.getByText('Loading directory…',{exact:true}).waitFor();
  assert.equal(await page.getByRole('link',{name:'login.js',exact:true}).count(),0);
  finishFailure({status:503,json:{}});
  await page.locator('#status.error').filter({hasText:'GitHub returned 503'}).waitFor();
  assert.equal(await current.textContent(),'auth');
  await page.getByRole('link',{name:'login.js',exact:true}).waitFor();
  assert(await current.evaluate(node=>node===document.activeElement));
  const beforeRoot=seen.length;
  await breadcrumbs.getByRole('button',{name:'demo/breadcrumbs',exact:true}).click();
  await page.locator('.row').getByRole('button',{name:'src',exact:true}).waitFor();
  assert.equal(await current.textContent(),'demo/breadcrumbs');
  assert.equal(seen.length,beforeRoot);
 }finally{
  await page.close();
  assert.deepEqual(errors,[],width+'px page errors: '+errors.join(', '));
  assert.deepEqual(unexpected,[],width+'px unexpected requests: '+unexpected.join(', '));
 }
 console.log(width+'px — Overview, Activity, work filters, Tour, partial API, overlapping folders and ancestor breadcrumbs passed');
}

const browser=await chromium.launch();
try{
 await check(browser,1200,false);
 await check(browser,390,true);
}finally{
 await browser.close();
}
