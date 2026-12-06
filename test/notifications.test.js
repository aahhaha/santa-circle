import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { migrate } from '../features.js';
import { notifications } from '../notifications.js';

function database(t) {
  const db=new DatabaseSync(':memory:');
  db.exec(`PRAGMA foreign_keys=ON; CREATE TABLE users(id TEXT PRIMARY KEY); CREATE TABLE groups(id TEXT PRIMARY KEY,drawn INTEGER,gift_date TEXT); CREATE TABLE members(group_id TEXT,user_id TEXT); INSERT INTO users VALUES ('user'),('offline'); INSERT INTO groups VALUES ('group',1,'2099-12-25');`);
  migrate(db);
  t.after(()=>db.close());
  return db;
}
const subscription={endpoint:'https://fcm.googleapis.com/test-subscription',keys:{p256dh:'a'.repeat(87),auth:'b'.repeat(22)}};
const fail=message=>{throw new Error(message);};
test('outbox skips unsubscribed users and delivers generic notification payload once',async t=>{
  const db=database(t), sent=[];
  const service=notifications(db,fail,async(sub,payload)=>{sent.push({sub,payload:JSON.parse(payload)});});
  for(let i=0;i<40;i++)service.add('offline','group','message','Новое сообщение в анонимном чате');
  service.subscribe('user',subscription);
  service.add('user','group','draw','Жеребьёвка проведена');
  await service.flush();
  await service.flush();
  assert.equal(sent.length,1);
  assert.equal(sent[0].payload.groupId,'group');
  assert.equal(sent[0].payload.body,'Жеребьёвка проведена');
  assert.equal(sent[0].payload.giver,undefined);
  assert.equal(sent[0].payload.receiver,undefined);
  assert.equal(sent[0].payload.userId,undefined);
  assert.ok(sent[0].sub.endpoint.startsWith('https://fcm.googleapis.com/'));
});
test('expired push subscriptions are removed rather than retried forever',async t=>{
  const db=database(t);
  const service=notifications(db,fail,async()=>{throw Object.assign(new Error('Expired'),{statusCode:410});});
  service.subscribe('user',subscription);
  service.add('user','group','message','Новое сообщение в анонимном чате');
  await service.flush();
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM push_subscriptions').get().n,0);
});
