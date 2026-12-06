import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { collectReminders, normalizeWishItems, validateAvatar, validateSubscription, migrate } from '../features.js';

const fail = message => { throw new Error(message); };
test('wish items reject script links, credentials, missing titles and oversized lists', () => {
  assert.deepEqual(normalizeWishItems([{title:' Book ',comment:'Author',link:'https://example.com/book'}],fail), [{title:'Book',comment:'Author',link:'https://example.com/book'}]);
  for (const link of ['javascript:alert(1)','data:text/html,hi','https://secret:password@example.com']) {
    assert.throws(()=>normalizeWishItems([{title:'Book',link}],fail));
  }
  assert.throws(()=>normalizeWishItems([{comment:'No title'}],fail));
  assert.throws(()=>normalizeWishItems(Array.from({length:21},()=>({title:'Book'})),fail));
  assert.deepEqual(normalizeWishItems([],fail),[]);
});
test('avatars and push endpoints cannot contain executable markup or arbitrary destinations', () => {
  assert.equal(validateAvatar('',fail),'');
  assert.throws(()=>validateAvatar('data:image/svg+xml;base64,PHN2Zz4=',fail));
  assert.throws(()=>validateAvatar('data:image/png;base64,YmFk',fail));
  for (const endpoint of ['https://127.0.0.1/','http://fcm.googleapis.com/x','https://fcm.googleapis.com.evil.example/','https://example.com/']) {
    assert.throws(()=>validateSubscription({endpoint,keys:{p256dh:'a'.repeat(87),auth:'b'.repeat(22)}},fail));
  }
});
test('gift reminders respect Kazakhstan date, target membership and survive repeated checks', () => {
  const db=new DatabaseSync(':memory:');
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE users(id TEXT PRIMARY KEY);
    CREATE TABLE groups(id TEXT PRIMARY KEY,gift_date TEXT,drawn INTEGER);
    CREATE TABLE members(group_id TEXT,user_id TEXT);
    INSERT INTO users VALUES ('a'),('b');
    INSERT INTO groups VALUES ('soon','2026-12-07',1),('later','2026-12-20',1),('draft','2026-12-05',0);
    INSERT INTO members VALUES ('soon','a'),('soon','b'),('later','a'),('draft','a');`);
  migrate(db);
  const now=new Date('2026-12-04T20:00:00Z'); // December 5 in Qyzylorda.
  collectReminders(db,now);
  collectReminders(db,now);
  const rows=db.prepare('SELECT user_id,group_id,body FROM notifications').all();
  assert.equal(rows.length,2);
  assert.ok(rows.every(row=>row.group_id==='soon' && row.body.includes('2026-12-07')));
  collectReminders(db,new Date('2026-12-05T20:00:00Z'));
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM notifications').get().n,4);
  db.close();
});
