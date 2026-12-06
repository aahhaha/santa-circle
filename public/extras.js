function uiIcon(name) {
  const paths = {
    bell:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/>',
    logout:'<path d="M9 4H4v16h5M14 8l4 4-4 4M8 12h13"/>',
    settings:'<path d="m9 3-1 3-3 1-2 5 2 5 3 1 1 3h6l1-3 3-1 2-5-2-5-3-1-1-3z"/><circle cx="12" cy="12" r="3"/>',
    plus:'<path d="M12 5v14M5 12h14"/>',
    close:'<path d="m6 6 12 12M18 6 6 18"/>',
    back:'<path d="m12 5-7 7 7 7M5 12h15"/>',
    refresh:'<path d="M20 7v5h-5M4 17v-5h5"/><path d="M6 7a7 7 0 0 1 12-1l2 6M4 12l2 6a7 7 0 0 0 12-1"/>',
    link:'<path d="m10 13 4-4M8 16l-1 1a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0M16 8l1-1a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0" transform="translate(1 0) scale(.9)"/>',
    trash:'<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6"/>',
    send:'<path d="m3 3 19 9-19 9 4-9-4-9ZM7 12h15"/>',
    gift:'<rect x="4" y="10" width="16" height="11" rx="1"/><path d="M3 7h18v4H3zM12 7v14M12 7C2 7 6 0 10 4l2 3c10 0 6-7 2-3z"/>',
    save:'<path d="m5 12 4 4L19 6"/>',
    join:'<path d="M15 4h5v16h-5M3 12h12m-4-4 4 4-4 4"/>',
    people:'<circle cx="9" cy="8" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3M16 5a3 3 0 0 1 0 6M21 21v-3a6 6 0 0 0-4-5"/>',
    calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 11h18M8 15h2M14 15h2"/>',
    wallet:'<rect x="3" y="5" width="18" height="15" rx="2"/><path d="M3 9h18M16 14h5"/>',
    arrow:'<path d="M5 12h14m-6-6 6 6-6 6"/>',
    shuffle:'<path d="M3 6h3l12 12h3m-4-4 4 4-4 4M3 18h3l4-4m4-4 4-4h3m-4-4 4 4-4 4"/>',
    user:'<circle cx="12" cy="8" r="4"/><path d="M4 22v-2a8 8 0 0 1 16 0v2"/>'
  };
  return `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths[name] || paths.gift}</svg>`;
}

function decorateActions() {
  const actions = [
    ['#logout','logout',true], ['#account-profile','settings',true],
    ['#close-create, #close-dialog','close',true], ['#back','back',true],
    ['#refresh','refresh',true], ['.remove-wish, [data-remove]','trash',true],
    ['#chat-form button[type="submit"]','send',true],
    ['#show-create, #create-form button[type="submit"], #add-wish','plus',false],
    ['#copy-invite','link',false], ['#join-form button[type="submit"]','join',false],
    ['#draw, #confirm-draw','shuffle',false], ['#toggle-push, #test-push','bell',false], ['#auth-form button[type="submit"]','join',false], ['#chat-giver','gift',false], ['#chat-receiver','user',false], ['#reveal-recipient','gift',false],
    ['#delete-group, #profile-delete, #remove-avatar','trash',false],
    ['#wish-form button[type="submit"], #profile-form button[type="submit"]','save',false],
    ['#exclude-form button[type="submit"]','plus',false]
  ];
  for (const [selector, icon, compact] of actions) {
    document.querySelectorAll(selector).forEach(button => {
      if (button.dataset.iconReady) return;
      button.dataset.iconReady='1';
      if (compact) {
        const label=button.getAttribute('aria-label') || button.textContent.trim();
        button.setAttribute('aria-label',label);
        button.title=label;
        button.classList.add('icon-button');
        button.innerHTML=uiIcon(icon);
      } else {
        button.classList.add('with-icon');
        button.insertAdjacentHTML('afterbegin',uiIcon(icon));
      }
    });
  }
}
new MutationObserver(decorateActions).observe(document.body,{childList:true,subtree:true});

function giftScene(extraClass = '') {
  return `<button type="button" class="gift-scene gift-play ${extraClass}" aria-label="Открыть новогодний подарок"><span class="gift-halo" aria-hidden="true"></span><span class="gift" aria-hidden="true"><i class="bow"></i></span><span class="gift-surprise" aria-hidden="true">С Новым годом!</span>${Array.from({length:6},(_,i)=>`<span class="gift-spark spark-${i}" aria-hidden="true">✦</span>`).join('')}<span class="gift-caption" aria-hidden="true">Нажмите на подарок</span></button>`;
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
  cover.innerHTML='<span class="letter-envelope" aria-hidden="true"><i></i><b>S</b></span><p class="section-label">Письмо для вас</p><h2>Жеребьёвка готова</h2><p>В письме имя вашего получателя и его желания. Другие участники его не увидят.</p><button class="btn" id="reveal-recipient" aria-controls="recipient-letter">Узнать, кому дарю</button>';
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
  if (button) {
    const count=notes.filter(note=>!note.seen).length;
    button.setAttribute('aria-label',count ? 'Уведомления: '+count+' непрочитанных' : 'Уведомления');
    const badge=button.querySelector('.notification-count');
    if (badge) { badge.textContent=count>99?'99+':String(count); badge.hidden=!count; }
  }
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
