// Optional local check. See README for the separate browser setup.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';

const dist=new URL('../dist/',import.meta.url);
const files=['index.html','styles.css','app.js','model.js','activity-chart.js','advanced.js','intelligence.js','demo.json'];
const assets=new Map(await Promise.all(files.map(async file=>['/'+file,await readFile(new URL(file,dist))])));
const types={html:'text/html',css:'text/css',js:'text/javascript',json:'application/json'};
const {meta:snapshot,issues}=JSON.parse(assets.get('/demo.json'));
const origin='https://firstlook.test';
const api='https://api.github.com/repos/';
const readme='A short description from the offline Tour fixture.';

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
   return route.fulfill({json:{tree:[{type:'blob',path:'README.md',size:readme.length,sha:'fixture'}]}});
  }
  if(url.href===repo+'/git/blobs/fixture'){
   return route.fulfill({json:{encoding:'base64',content:Buffer.from(readme).toString('base64')}});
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

  await view('tour');
  await page.getByText(readme,{exact:true}).waitFor();
  await view('overview');
  await page.locator('[data-quick="tour"]').waitFor();

  await page.locator('#repoInput').fill('demo/unavailable');
  await page.getByRole('button',{name:'Analyze repository'}).click();
  await page.locator('#status.error').filter({hasText:'Repository not found'}).waitFor();
  assert(await page.locator('#repoHero h2').isVisible(),'Snapshot should be visible');
  assert.equal(await page.locator('#repoHero h2').innerText(),snapshot.full_name);
 }finally{
  await page.close();
  assert.deepEqual(errors,[],width+'px page errors: '+errors.join(', '));
  assert.deepEqual(unexpected,[],width+'px unexpected requests: '+unexpected.join(', '));
 }
 console.log(width+'px — Overview, Activity, issue search, Tour and unavailable repository passed');
}

const browser=await chromium.launch();
try{
 await check(browser,1200,false);
 await check(browser,390,true);
}finally{
 await browser.close();
}
