function giftScene(extraClass = '') {
  return `<button type="button" class="gift-scene gift-play ${extraClass}" aria-label="Открыть новогодний подарок"><span class="gift-halo" aria-hidden="true"></span><span class="gift" aria-hidden="true"><i class="bow"></i></span><span class="gift-surprise" aria-hidden="true">С Новым годом!</span>${Array.from({length:6},(_,i)=>`<span class="gift-spark spark-${i}" aria-hidden="true">✦</span>`).join('')}<span class="gift-caption" aria-hidden="true">Здесь маленький сюрприз</span></button>`;
}

document.addEventListener('click', event => {
  const gift=event.target.closest('.gift-play');
  if (!gift || gift.classList.contains('is-unwrapped')) return;
  gift.classList.add('is-unwrapped');
  gift.setAttribute('aria-label','С Новым годом! Открыть подарок ещё раз');
  setTimeout(()=>gift.classList.remove('is-unwrapped'),2200);
});

function avatarMarkup(person) {
  return person.avatar
    ? `<img class="avatar avatar-photo" src="${esc(person.avatar)}" alt="Фото ${esc(person.name)}">`
    : `<span class="avatar" aria-hidden="true">${esc(person.name[0]?.toUpperCase() || '?')}</span>`;
}

function prepareRecipientLetter(card,gid) {
  const key=`recipient-open:${user.id}:${gid}`;
  let opened=false;
  try{opened=sessionStorage.getItem(key)==='1';}catch{}
  const letter=document.createElement('div');
  letter.className='recipient-letter';
  letter.id='recipient-letter';
  letter.hidden=!opened;
  while(card.firstChild)letter.append(card.firstChild);
  const cover=document.createElement('div');
  cover.className='recipient-cover';
  cover.hidden=opened;
  cover.innerHTML='<span class="letter-envelope" aria-hidden="true"><i></i><b>S</b></span><p class="section-label">Письмо для вас</p><h2>Ваш получатель уже выбран</h2><p>Откройте письмо, чтобы узнать имя и посмотреть желания. Его видите только вы.</p><button class="btn" id="reveal-recipient" aria-controls="recipient-letter">Узнать, кому дарю</button>';
  card.append(cover,letter);
  cover.querySelector('button').onclick=()=>{
    try{sessionStorage.setItem(key,'1');}catch{}
    cover.hidden=true;letter.hidden=false;
    letter.classList.add('letter-opened');
    const heading=letter.querySelector('.recipient-name');
    heading.tabIndex=-1;heading.focus({preventScroll:true});
  };
}

function wishRow(item = {}) {
  return `<fieldset class="wish-row">
    <div class="wish-row-heading"><span>Пожелание</span><button type="button" class="text-btn remove-wish">Убрать</button></div>
    <label>Название<input name="title" value="${esc(item.title || '')}" maxlength="100" placeholder="Например, книга"></label>
    <label>Комментарий<textarea name="comment" maxlength="500" placeholder="Автор, цвет или другие детали">${esc(item.comment || '')}</textarea></label>
    <label>Ссылка<input name="itemLink" type="url" maxlength="500" value="${esc(item.link || '')}" placeholder="https://…"></label>
  </fieldset>`;
}

function wishlistEditorFields(wish) {
  return `<form id="wish-form">
    <div id="wish-items">${(wish.items?.length ? wish.items : [{}]).map(wishRow).join('')}</div>
    <button type="button" class="btn secondary small" id="add-wish">Добавить пожелание</button>
    <label for="avoid">Что не дарить</label><textarea id="avoid" name="avoid" maxlength="500" placeholder="Например, продукты с орехами">${esc(wish.avoid)}</textarea>
    <label for="size">Размеры и детали</label><input id="size" name="size" maxlength="100" value="${esc(wish.size)}" placeholder="Например, футболка M">
    <button type="submit" class="btn form-foot">Сохранить</button>
  </form>`;
}

function recipientItems(recipient) {
  return recipient.items?.length
    ? `<ul class="recipient-items">${recipient.items.map(item => `<li><h3>${esc(item.title)}</h3>${item.comment ? `<p>${esc(item.comment)}</p>` : ''}${item.link ? `<a href="${esc(item.link)}" target="_blank" rel="noopener noreferrer">Посмотреть подарок</a>` : ''}</li>`).join('')}</ul>`
    : '<p>Пожеланий пока нет. Можно спросить в чате, что подарить.</p>';
}

function bindWishlist(gid) {
  const container = document.querySelector('#wish-items');
  container.addEventListener('click', event => {
    if (event.target.closest('.remove-wish')) event.target.closest('.wish-row').remove();
  });
  click('add-wish', () => {
    if (container.children.length >= 20) return toast('Можно добавить до 20 пожеланий', true);
    container.insertAdjacentHTML('beforeend', wishRow());
    container.lastElementChild.querySelector('input').focus();
  });
  bindForm('wish-form', async data => {
    const items = [...container.querySelectorAll('.wish-row')].map(row => ({
      title: row.querySelector('[name=title]').value.trim(),
      comment: row.querySelector('[name=comment]').value.trim(),
      link: row.querySelector('[name=itemLink]').value.trim()
    })).filter(item => item.title || item.comment || item.link);
    await api('/groups/' + gid + '/wishlist', { items, avoid: data.avoid, size: data.size });
    toast('Пожелания сохранены');
  });
}

function showDialog(content) {
  const dialog = document.querySelector('#dialog');
  dialog.innerHTML = `<div class="dialog-head"><button type="button" class="text-btn" id="close-dialog">Закрыть</button></div>${content}`;
  dialog.setAttribute('aria-label',dialog.querySelector('h2')?.textContent||'Santa Circle');
  if (!dialog.open) dialog.showModal();
  document.querySelector('#close-dialog').onclick = () => dialog.close();
  return dialog;
}

async function resizeAvatar(file) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) throw new Error('Выберите PNG, JPEG или WebP размером до 5 МБ');
  const bitmap = await createImageBitmap(file);
  if (!bitmap.width || !bitmap.height) throw new Error('Изображение не удалось открыть');
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, 256, 256);
  const edge = Math.min(bitmap.width, bitmap.height);
  context.drawImage(bitmap, (bitmap.width - edge) / 2, (bitmap.height - edge) / 2, edge, edge, 0, 0, 256, 256);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.8);
}

async function profileDialog() {
  const push = await api('/push');
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && window.isSecureContext;
  let avatar = user.avatar || '';
  const dialog = showDialog(`<h2>Профиль</h2>
    <form id="profile-form">
      <div class="profile-avatar" id="profile-avatar">${avatarMarkup(user)}</div>
      <label for="profile-photo">Фото</label><input id="profile-photo" type="file" accept="image/png,image/jpeg,image/webp">
      <p class="field-note">До 5 МБ. Фото обрезается до квадрата.</p>
      <button type="button" class="text-btn" id="remove-avatar">Убрать фото</button>
      <label for="profile-name">Имя</label><input id="profile-name" name="name" value="${esc(user.name)}" maxlength="60" autocomplete="name" required>
      <p class="hint">Почта для входа: ${esc(user.email)}</p>
      <button type="submit" class="btn form-foot">Сохранить профиль</button>
    </form>
    <section class="push-settings"><h3>Уведомления</h3>
      <p class="hint">О жеребьёвке, сообщениях и вручении за три дня до даты. Имена и текст чата в push не попадают.</p>
      <p class="field-note">На iPhone добавьте сайт на экран «Домой», откройте его оттуда и включите уведомления. Нужна iOS 16.4 или новее.</p>
      <p id="push-status" class="hint">${!supported ? 'В этом браузере push недоступен. Уведомления можно читать внутри приложения.' : push.enabled ? 'Push включены для вашего аккаунта' : 'Push выключены'}</p>
      ${supported ? `<button class="btn secondary form-foot" id="toggle-push">${push.enabled ? 'Выключить push' : 'Включить push'}</button>${push.enabled ? '<button class="text-btn test-push" id="test-push">Проверить уведомление</button>' : ''}` : ''}
    </section>
    <section class="delete-account-section"><h3>Удаление аккаунта</h3><p class="hint">Профиль, желания и сообщения будут удалены. В ваших активных группах отменится жеребьёвка. Если вы организатор, его роль получит другой участник.</p><button class="text-btn danger" id="profile-delete">Удалить аккаунт</button></section>`);
  dialog.querySelector('#profile-photo').onchange = async event => {
    const saveButton=dialog.querySelector('#profile-form [type=submit]');
    saveButton.disabled=true;
    try {
      const file = event.target.files[0];
      if (!file) return;
      avatar = await resizeAvatar(file);
      dialog.querySelector('#profile-avatar').innerHTML = avatarMarkup({ ...user, avatar });
    } catch (error) { event.target.value = ''; toast(error.message, true); }
    finally { saveButton.disabled=false; }
  };
  click('remove-avatar', () => {
    avatar = '';
    dialog.querySelector('#profile-photo').value = '';
    dialog.querySelector('#profile-avatar').innerHTML = avatarMarkup({ ...user, avatar });
  });
  bindForm('profile-form', async data => {
    user = await api('/profile', { name: data.name, avatar });
    accountView();
    dialog.close();
    if (currentGroup) await openGroup(currentGroup); else await home();
    toast('Профиль сохранён');
  });
  click('toggle-push', async () => {
    if (push.enabled) {
      await api('/push', undefined, 'DELETE');
      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) await subscription.unsubscribe();
    } else {
      // Request permission only after the person's explicit click.
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') throw new Error('Уведомления не разрешены. Это можно изменить в настройках браузера');
      const registration = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        const key = Uint8Array.from(atob(push.publicKey.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0));
        subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      }
      await api('/push', { subscription: subscription.toJSON() });
    }
    await profileDialog();
  });
  click('test-push', async () => { await api('/push/test', {}); toast('Проверочное уведомление отправлено в очередь'); });
  click('profile-delete', async () => {
    if (!confirm('Удалить аккаунт без восстановления? Жеребьёвки в ваших активных группах отменятся, а сообщения будут удалены.')) return;
    await api('/account', undefined, 'DELETE');
    user = null;
    currentGroup = null;
    dialog.close();
    accountView();
    authView();
  });
}

async function updateNotificationCount() {
  if (!user) return;
  const notes = await api('/notifications');
  const button = document.querySelector('#notifications');
  if (button) button.textContent = notes.some(note => !note.seen) ? `Уведомления (${notes.filter(note => !note.seen).length})` : 'Уведомления';
}

async function inboxDialog() {
  const notes = await api('/notifications');
  const dialog = showDialog(`<h2>Уведомления</h2>${notes.length ? `<ul class="notification-list">${notes.map(note => `<li><button class="notification-item ${note.seen ? '' : 'unread'}" data-notification-group="${esc(note.groupId || '')}"><span>${esc(note.body)}</span><small>${new Date(note.created).toLocaleString('ru-RU')}</small></button></li>`).join('')}</ul>` : '<p>Новых уведомлений нет</p>'}`);
  dialog.querySelectorAll('[data-notification-group]').forEach(button => button.onclick = async () => {
    const gid = button.dataset.notificationGroup;
    if (!gid) return;
    try { await openGroup(gid); dialog.close(); window.scrollTo(0, 0); }
    catch (error) { toast(error.message, true); }
  });
  await api('/notifications/read', {});
  await updateNotificationCount();
}
