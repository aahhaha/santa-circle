self.addEventListener('push', event => {
  const payload = event.data?.json() || {};
  event.waitUntil(self.registration.showNotification('Santa Circle', {
    body: payload.body || 'Новое уведомление',
    tag: String(payload.id || 'santa'),
    data: { groupId: payload.groupId }
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const groupId = event.notification.data?.groupId;
  const path = groupId && /^[a-f0-9]{32}$/.test(groupId) ? '/?group=' + groupId : '/';
  event.waitUntil(clients.openWindow(new URL(path, self.location.origin).href));
});
