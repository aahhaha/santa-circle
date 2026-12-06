// Database migrations preserve groups created by earlier versions.
export function migrate(db) {
  const columns = table => db.prepare(`PRAGMA table_info(${table})`).all().map(column => column.name);
  if (!columns('users').includes('avatar')) db.exec("ALTER TABLE users ADD COLUMN avatar TEXT NOT NULL DEFAULT ''");
  db.exec(`
    CREATE TABLE IF NOT EXISTS wish_items (
      id TEXT PRIMARY KEY, group_id TEXT REFERENCES groups(id) ON DELETE CASCADE,
      user_id TEXT REFERENCES users(id) ON DELETE CASCADE, title TEXT NOT NULL,
      comment TEXT NOT NULL DEFAULT '', link TEXT NOT NULL DEFAULT '', position INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY, user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
      group_id TEXT REFERENCES groups(id) ON DELETE CASCADE, kind TEXT NOT NULL,
      body TEXT NOT NULL, created TEXT NOT NULL, seen INTEGER NOT NULL DEFAULT 0,
      pushed INTEGER NOT NULL DEFAULT 0, attempts INTEGER NOT NULL DEFAULT 0,
      next_attempt INTEGER NOT NULL DEFAULT 0, event_key TEXT UNIQUE
    );
    CREATE TABLE IF NOT EXISTS push_subscriptions (
      endpoint TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
      subscription TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `);
}

export function normalizeWishItems(value, fail) {
  if (!Array.isArray(value) || value.length > 20) fail('Можно добавить до 20 пожеланий');
  return value.map(item => {
    if (!item || typeof item !== 'object') fail('Проверьте пожелания');
    const title = typeof item.title === 'string' ? item.title.trim() : '';
    const comment = typeof item.comment === 'string' ? item.comment.trim() : '';
    const link = typeof item.link === 'string' ? item.link.trim() : '';
    if (!title || title.length > 100 || comment.length > 500 || link.length > 500) {
      fail('Название должно быть от 1 до 100 символов, комментарий и ссылка до 500');
    }
    if (link) {
      let url;
      try { url = new URL(link); } catch { fail('Проверьте ссылку на подарок'); }
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) fail('Нужна обычная ссылка http:// или https://');
    }
    return { title, comment, link };
  });
}

export function validateAvatar(value, fail) {
  if (value === '') return '';
  if (typeof value !== 'string' || value.length > 280000) fail('Фото слишком большое. Выберите другое изображение');
  const match = value.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!match) fail('Разрешены только PNG, JPEG и WebP');
  const bytes = Buffer.from(match[2], 'base64');
  const valid = match[1] === 'png'
    ? bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))
    : match[1] === 'jpeg'
      ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
      : bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
  if (!valid || bytes.length > 200000) fail('Файл не похож на корректное изображение');
  return value;
}

// Restrict outbound requests to browser push providers, preventing arbitrary URLs.
export function validateSubscription(value, fail) {
  let endpoint;
  try { endpoint = new URL(value?.endpoint); } catch { fail('Некорректная push-подписка'); }
  const host = endpoint.hostname;
  const allowed = host === 'fcm.googleapis.com' || host === 'updates.push.services.mozilla.com'
    || host === 'web.push.apple.com' || host.endsWith('.push.apple.com')
    || host.endsWith('.notify.windows.com');
  if (endpoint.protocol !== 'https:' || endpoint.port || endpoint.username || endpoint.password || !allowed) fail('Неизвестный сервис push-уведомлений');
  if (!/^[A-Za-z0-9_-]{80,100}$/.test(value?.keys?.p256dh || '') || !/^[A-Za-z0-9_-]{20,30}$/.test(value?.keys?.auth || '')) fail('Некорректные ключи push-подписки');
  if (value.endpoint.length > 2000) fail('Слишком длинная push-подписка');
  return { endpoint: value.endpoint, keys: { p256dh: value.keys.p256dh, auth: value.keys.auth } };
}

export function reminderDate(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Qyzylorda', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export function collectReminders(db, now = new Date()) {
  const today = reminderDate(now);
  const until = reminderDate(new Date(now.getTime() + 3 * 86400000));
  const groups = db.prepare('SELECT id,gift_date FROM groups WHERE drawn=1 AND gift_date BETWEEN ? AND ?').all(today, until);
  const insert = db.prepare('INSERT OR IGNORE INTO notifications (user_id,group_id,kind,body,created,event_key) VALUES (?,?,?,?,?,?)');
  for (const group of groups) {
    for (const member of db.prepare('SELECT user_id FROM members WHERE group_id=?').all(group.id)) {
      const body = group.gift_date === today ? 'Сегодня день вручения подарков. Загляните в группу' : `Вручение подарков ${group.gift_date}. Проверьте, всё ли готово`;
      insert.run(member.user_id, group.id, 'reminder', body, now.toISOString(), `reminder:${group.id}:${member.user_id}:${today}`);
    }
  }
}
