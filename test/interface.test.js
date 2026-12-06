import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

test('interface connects profile, wishlist items, draw and inbox to the real API', async t => {
  const root=fileURLToPath(new URL('..',import.meta.url));
  const child=spawn(process.execPath,['server.js'],{cwd:root,env:{...process.env,DB_PATH:':memory:',PORT:'3198'},stdio:['ignore','pipe','pipe']});
  t.after(()=>child.kill());
  let errors='';
  child.stderr.on('data',chunk=>errors+=chunk);
  await Promise.race([once(child.stdout,'data'),once(child,'exit').then(()=>{throw new Error(errors||'Server did not start');})]);
  const base='http://127.0.0.1:3198';
  const dom=new JSDOM(readFileSync(root+'/public/index.html','utf8'),{url:base,runScripts:'dangerously',pretendToBeVisual:true});
  const w=dom.window;
  t.after(()=>w.close());
  let cookie='';
  w.fetch=async(path,options={})=>{
    const result=await fetch(new URL(path,base),{...options,headers:{...options.headers,...(cookie?{cookie}:{})}});
    if(result.headers.get('set-cookie'))cookie=result.headers.get('set-cookie').split(';')[0];
    return result;
  };
  w.confirm=()=>true;
  w.scrollTo=()=>{};
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  w.HTMLDialogElement.prototype.close=function(){this.open=false;};
  const wait=async check=>{
    for(let i=0;i<150;i++){if(check())return;await new Promise(resolve=>setTimeout(resolve,20));}
    throw new Error('UI did not reach expected state: '+w.document.body.textContent.slice(-1200));
  };
  const query=selector=>w.document.querySelector(selector);
  const value=(selector,text)=>{query(selector).value=text;};
  const click=selector=>query(selector).click();
  const submit=selector=>query(selector).requestSubmit();
  const api=async(path,data,session=cookie)=>{
    const response=await fetch(base+'/api'+path,{method:data?'POST':'GET',headers:{cookie:session,...(data?{'Content-Type':'application/json'}:{})},body:data?JSON.stringify(data):undefined});
    assert.equal(response.status,200,await response.clone().text());
    return {body:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};
  };
  for (const file of ['extras.js','app.js']) {
    const script=w.document.createElement('script');
    script.textContent=readFileSync(root+'/public/'+file,'utf8');
    w.document.head.append(script);
  }
  await wait(()=>query('#auth-form'));
  value('#name','Interface owner');value('#email','interface@example.com');value('#password','good-password');
  submit('#auth-form');
  await wait(()=>query('#show-create'));
  click('#show-create');value('#group-name','UI exchange');
  value('#draw-date','2026-12-05');value('#gift-date','2026-12-25');submit('#create-form');
  await wait(()=>query('#wish-form'));
  let group=(await api('/groups')).body[0];
  for(let i=0;i<2;i++){
    const person=await api('/register',{email:`ui${i}@example.com`,name:`Friend ${i}`,password:'good-password'},'');
    await api('/join',{code:group.code},person.cookie);
    await api('/groups/'+group.id+'/wishlist',{items:[{title:'Friend wish',comment:'Details',link:''}]},person.cookie);
  }
  click('#refresh');
  await wait(()=>query('#draw')&&!query('#draw').disabled);
  value('#wish-items [name=title]','Book');value('#wish-items [name=comment]','Hardcover');
  click('#add-wish');
  query('#wish-items').lastElementChild.querySelector('[name=title]').value='Tea';
  submit('#wish-form');
  await wait(()=>query('#toast').textContent==='Пожелания сохранены');
  assert.equal((await api('/groups/'+group.id)).body.wishlist.items.length,2);
  click('#profile');
  await wait(()=>query('#profile-form'));
  value('#profile-name','New name');submit('#profile-form');
  await wait(()=>query('#profile')?.getAttribute('aria-label')==='Профиль: New name');
  assert.equal((await api('/me')).body.name,'New name');
  await wait(()=>query('#draw'));
  click('#draw');
  await wait(()=>query('#confirm-draw'));
  assert.equal((await api('/groups/'+group.id)).body.drawn,false);
  click('#confirm-draw');
  await wait(()=>query('.recipient'));
  assert.equal(query('#recipient-letter').hidden,true);
  click('#reveal-recipient');
  assert.equal(query('#recipient-letter').hidden,false);
  assert.ok(query('.main-column').firstElementChild.matches('.recipient'));
  assert.equal(query('.recipient-items h3').textContent,'Friend wish');
  click('#notifications');
  await wait(()=>query('.notification-list'));
  await wait(()=>query('#notifications .notification-count')?.hidden===true);
  assert.ok(query('#notifications svg'), 'Reading notifications preserves the bell icon');
  assert.ok(query('.notification-list').textContent.includes('Жеребьёвка проведена'));
  assert.equal(query('.notification-list').textContent.includes('Friend 0'),false);
  click('#close-dialog');
  click('#profile');
  await wait(()=>query('#profile-delete'));
  click('#profile-delete');
  await wait(()=>query('#auth-form'));
  assert.equal((await fetch(base+'/api/me',{headers:{cookie}})).status,401);
});
