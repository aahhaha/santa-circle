import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

test('multi-account exchange, authorization, chat privacy and progress', async t => {
  const child=spawn(process.execPath,['server.js'],{cwd:fileURLToPath(new URL('..',import.meta.url)),env:{...process.env,DB_PATH:':memory:',PORT:'3197'},stdio:['ignore','pipe','pipe']});
  t.after(()=>child.kill());
  await Promise.race([once(child.stdout,'data'),once(child,'exit').then(()=>{throw new Error('Server did not start');}),new Promise((_,reject)=>{const timer=setTimeout(()=>reject(new Error('Server timeout')),10000);timer.unref();})]);
  const request=async(path,data,cookie,method)=>{
    const response=await fetch('http://127.0.0.1:3197/api'+path,{method:method||(data?'POST':'GET'),headers:{...(cookie?{cookie}:{}),...(data?{'Content-Type':'application/json'}:{})},body:data?JSON.stringify(data):undefined});
    return {status:response.status,body:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};
  };
  const health=await fetch('http://127.0.0.1:3197/health');
  assert.equal(health.status,200);
  assert.deepEqual(await health.json(),{ok:true});
  const manifest=await fetch('http://127.0.0.1:3197/manifest.webmanifest');
  assert.match(manifest.headers.get('content-type'),/application\/manifest\+json/);
  const install=await manifest.json();
  assert.equal(install.display,'standalone');
  for(const icon of install.icons){
    const response=await fetch('http://127.0.0.1:3197'+icon.src);
    assert.equal(response.status,200);
    assert.equal(response.headers.get('content-type'),'image/png');
  }
  assert.equal((await request('/groups')).status,401);
  const users=[];
  for(let i=0;i<5;i++) {
    const result=await request('/register',{email:`person${i}@example.com`,password:'good-password',name:`Person ${i}`});
    assert.equal(result.status,200);users.push({...result.body,cookie:result.cookie});
  }
  const owner=users[0];
  const created=await request('/groups',{name:'Test circle',budget:5000,drawDate:'2026-12-04',giftDate:'2026-12-25'},owner.cookie);
  const gid=created.body.id;
  let group=(await request('/groups/'+gid,undefined,owner.cookie)).body;
  assert.equal((await request('/groups/'+gid+'/draw',{},owner.cookie)).status,400);
  for(const u of users.slice(1,4)) {
    assert.equal((await request('/join',{code:group.code},u.cookie)).status,200);
    await request('/groups/'+gid+'/wishlist',{wishes:'Wish '+u.id,avoid:'No mugs',size:'M',link:'https://example.com'},u.cookie);
  }
  assert.equal((await request('/groups/'+gid,undefined,users[4].cookie)).status,404);
  assert.equal((await request('/groups/'+gid+'/draw',{},users[1].cookie)).status,403);
  assert.equal((await request('/groups/'+gid+'/exclusions',{exclusions:[[owner.id,users[1].id]]},owner.cookie)).status,200);
  assert.equal((await request('/groups/'+gid+'/draw',{},owner.cookie)).status,200);
  assert.equal((await request('/groups/'+gid+'/draw',{},owner.cookie)).status,400);
  assert.equal((await request('/join',{code:group.code},users[4].cookie)).status,400);
  const pairs=[];
  for(const u of users.slice(0,4)) {
    const view=(await request('/groups/'+gid,undefined,u.cookie)).body;
    assert.ok(view.recipient.receiver!==u.id);
    assert.ok(view.members.every(m=>Object.keys(m).sort().join(',')==='avatar,id,name'));
    assert.equal(view.pairs,undefined);
    assert.equal(view.recipient.giver,undefined);
    assert.equal(view.members.some(m=>'wishes' in m || 'email' in m),false);
    pairs.push([u.id,view.recipient.receiver]);
  }
  assert.equal(new Set(pairs.map(p=>p[1])).size,4);
  assert.ok(pairs.every(([a,b])=>!(a===owner.id&&b===users[1].id)&&!(a===users[1].id&&b===owner.id)));
  const receiver=users.find(u=>u.id===pairs[0][1]);
  const uninvolved=users.slice(1,4).find(u=>u.id!==receiver.id);
  await request('/groups/'+gid+'/chat',{side:'giver',message:'Secret message'},owner.cookie);
  const received=(await request('/groups/'+gid+'/chat?side=receiver',undefined,receiver.cookie)).body;
  assert.equal(received[0].body,'Secret message');
  assert.equal(received[0].author,undefined);assert.equal(received[0].giver,undefined);
  assert.equal((await request('/groups/'+gid+'/chat?side=receiver',undefined,uninvolved.cookie)).body.length,0);
  assert.equal((await request('/groups/'+gid+'/chat?side=receiver',undefined,users[4].cookie)).status,404);
  await request('/groups/'+gid+'/chat',{side:'receiver',message:'Thanks, Santa'},receiver.cookie);
  const reply=(await request('/groups/'+gid+'/chat?side=giver',undefined,owner.cookie)).body;
  assert.equal(reply[1].body,'Thanks, Santa');assert.equal(reply[1].mine,false);
  await request('/groups/'+gid+'/status',{kind:'bought',value:true},owner.cookie);
  await request('/groups/'+gid+'/status',{kind:'received',value:true},receiver.cookie);
  group=(await request('/groups/'+gid,undefined,owner.cookie)).body;
  assert.deepEqual(group.progress,{total:4,bought:1,received:1});
  assert.equal((await request('/groups/'+gid+'/exclusions',{exclusions:[]},owner.cookie)).status,400);
  assert.equal((await request('/groups/'+gid,undefined,users[1].cookie,'DELETE')).status,403);

  const avatar='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
  const profile=await request('/profile',{name:'Updated name',avatar},owner.cookie);
  assert.equal(profile.status,200);
  assert.equal(profile.body.avatar,avatar);
  assert.equal((await request('/me',undefined,owner.cookie)).body.name,'Updated name');
  assert.equal((await request('/profile',{name:'Bad',avatar:'data:image/svg+xml;base64,PHN2Zz4='},owner.cookie)).status,400);
  const wishes=[{title:'Book',comment:'Hardcover',link:'https://example.com/book'},{title:'Tea',comment:'No sugar',link:''}];
  assert.equal((await request('/groups/'+gid+'/wishlist',{items:wishes,avoid:'No mugs',size:'M'},receiver.cookie)).status,200);
  const recipientView=(await request('/groups/'+gid,undefined,owner.cookie)).body;
  assert.deepEqual(recipientView.recipient.items,wishes);
  assert.equal(recipientView.members.some(m=>'items' in m),false);
  assert.equal((await request('/groups/'+gid+'/wishlist',{items:[{title:'Bad',link:'javascript:alert(1)'}]},receiver.cookie)).status,400);
  const ownNotes=(await request('/notifications',undefined,owner.cookie)).body;
  assert.ok(ownNotes.some(note=>note.kind==='draw'));
  assert.ok(ownNotes.some(note=>note.kind==='message'));
  assert.ok(ownNotes.every(note=>!('user_id' in note)&&!('author' in note)&&!('giver' in note)));
  assert.ok(ownNotes.every(note=>!note.body.includes('Secret message')&&!note.body.includes(receiver.id)));
  assert.deepEqual((await request('/notifications',undefined,users[4].cookie)).body,[]);
  await request('/notifications/read',{},owner.cookie);
  assert.ok((await request('/notifications',undefined,owner.cookie)).body.every(note=>note.seen));
  const push=(await request('/push',undefined,owner.cookie)).body;
  assert.ok(push.publicKey.length>80);
  assert.equal(push.privateKey,undefined);
  assert.equal((await request('/push',{subscription:{endpoint:'https://127.0.0.1/private'}},owner.cookie)).status,400);

  // Removing an active organizer must erase personal data without dangling pairs.
  assert.equal((await request('/account',undefined,owner.cookie,'DELETE')).status,200);
  assert.equal((await request('/me',undefined,owner.cookie)).status,401);
  assert.equal((await request('/login',{email:owner.email,password:'good-password'})).status,401);
  const remaining=(await request('/groups/'+gid,undefined,users[1].cookie)).body;
  assert.equal(remaining.drawn,false);
  assert.equal(remaining.isOwner,true);
  assert.equal(remaining.members.length,3);
  assert.equal(remaining.recipient,null);
  assert.deepEqual(remaining.exclusions,[]);
  assert.ok(remaining.members.every(m=>m.id!==owner.id));
  assert.equal((await request('/groups/'+gid+'/chat?side=giver',undefined,users[1].cookie)).status,400);
  assert.equal((await request('/groups/'+gid+'/draw',{},users[1].cookie)).status,200);
  assert.equal((await request('/groups/'+gid,undefined,users[1].cookie)).body.progress.total,3);
  assert.equal((await request('/groups/'+gid,undefined,users[1].cookie,'DELETE')).status,200);
});
