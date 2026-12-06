import * as webpush from 'web-push';
import { collectReminders, validateSubscription } from './features.js';

export function notifications(db, fail, deliver = webpush.sendNotification) {
  let keys = db.prepare("SELECT value FROM settings WHERE key='vapid'").get();
  if (!keys) {
    const value = JSON.stringify(webpush.generateVAPIDKeys());
    db.prepare("INSERT INTO settings VALUES ('vapid',?)").run(value);
    keys = { value };
  }
  const vapid = JSON.parse(keys.value);
  const options = {
    vapidDetails: { subject: process.env.VAPID_SUBJECT || 'https://github.com/aahhaha/santa-circle', ...vapid },
    timeout: 10000, TTL: 86400
  };
  let running = false;
  async function flush() {
    if (running) return;
    running = true;
    try {
      collectReminders(db);
      const queue = db.prepare('SELECT * FROM notifications n WHERE pushed=0 AND attempts<5 AND next_attempt<=? AND EXISTS (SELECT 1 FROM push_subscriptions s WHERE s.user_id=n.user_id) ORDER BY id LIMIT 30').all(Date.now());
      for (const note of queue) {
        const subscriptions = db.prepare('SELECT * FROM push_subscriptions WHERE user_id=?').all(note.user_id);
        if (!subscriptions.length) continue;
        let retry = false;
        for (const subscription of subscriptions) {
          try {
            await deliver(JSON.parse(subscription.subscription), JSON.stringify({ title: 'Santa Circle', body: note.body, groupId: note.group_id, id: note.id }), options);
          } catch (error) {
            if ([404, 410].includes(error.statusCode)) db.prepare('DELETE FROM push_subscriptions WHERE endpoint=?').run(subscription.endpoint);
            else { retry = true; console.error('Push delivery failed:', error.statusCode || error.code || 'network'); }
          }
        }
        db.prepare('UPDATE notifications SET pushed=?,attempts=attempts+1,next_attempt=? WHERE id=?').run(retry ? 0 : 1, Date.now() + 60000 * 2 ** note.attempts, note.id);
      }
    } finally { running = false; }
  }
  return {
    publicKey: vapid.publicKey,
    add(userId, groupId, kind, body) {
      db.prepare('INSERT INTO notifications (user_id,group_id,kind,body,created) VALUES (?,?,?,?,?)').run(userId, groupId, kind, body, new Date().toISOString());
    },
    subscribe(userId, value) {
      const subscription = validateSubscription(value, fail);
      db.prepare('INSERT INTO push_subscriptions VALUES (?,?,?) ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id,subscription=excluded.subscription').run(subscription.endpoint, userId, JSON.stringify(subscription));
      // Old events remain in the inbox; only new events should trigger a push.
      db.prepare('UPDATE notifications SET pushed=1 WHERE user_id=?').run(userId);
    },
    flush,
    start() {
      collectReminders(db);
      const timer = setInterval(() => flush().catch(error => console.error('Notification worker:', error.message)), 60000);
      timer.unref();
    }
  };
}
