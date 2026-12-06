const app = document.querySelector('#app');
const account = document.querySelector('#account');
let user, currentGroup, groups = [], authMode = 'register', chatSide = 'giver', exclusions = [];
let toastTimer;
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date = value => new Date(value + 'T12:00:00').toLocaleDateString('ru-RU', {day:'numeric',month:'long'});
const money = value => new Intl.NumberFormat('ru-RU').format(value) + ' ₸';
const inviteCode = new URLSearchParams(location.search).get('join') || '';
function toast(message, error = false) {
  const node = document.querySelector('#toast'); node.textContent = message; node.className = error ? 'error' : ''; node.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => node.hidden = true, 5000);
}
async function api(path, data, method) {
  const response = await fetch('/api' + path, {method:method || (data ? 'POST' : 'GET'), headers:data?{'Content-Type':'application/json'}:{}, body:data?JSON.stringify(data):undefined});
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Не удалось выполнить запрос.');
  return result;
}
function formValues(form) { return Object.fromEntries(new FormData(form)); }
function bindForm(id, fn) {
  document.querySelector('#' + id)?.addEventListener('submit', async event => {
    event.preventDefault(); const button=event.target.querySelector('[type=submit]');
    if (button.disabled) return; button.disabled=true;
    try { await fn(formValues(event.target)); } catch(error) { toast(error.message,true); }
    finally { button.disabled=false; }
  });
}
function click(id, fn) { document.querySelector('#'+id)?.addEventListener('click',async () => { try { await fn(); } catch(e) { toast(e.message,true); } }); }
function accountView() {
  account.innerHTML=user?`<button class="profile-button" id="profile" aria-label="Профиль: ${esc(user.name)}" title="Профиль: ${esc(user.name)}">${avatarMarkup(user)}</button><button class="icon-button notification-button" id="notifications" aria-label="Уведомления" title="Уведомления">${uiIcon('bell')}<span class="notification-count" aria-hidden="true" hidden></span></button><button class="text-btn" id="logout">Выйти</button>`:'<span class="header-note">Обмен подарками</span>';
  click('profile',profileDialog);
  click('notifications',inboxDialog);
  if(user) updateNotificationCount().catch(()=>{});
  click('logout',async()=>{await api('/logout',{});user=null;currentGroup=null;accountView();authView();});
}
function authView() {
  app.innerHTML = `
    <div class="auth-layout">
      <section class="auth-intro">
        <p class="section-label">Подарки к Новому году</p>
        <h1>Тайный Санта<br>для вашей компании</h1>
        <p>Договоритесь о бюджете, напишите пожелания и узнайте, кому вы дарите подарок.</p>
        <ol class="how-it-works">
          <li><strong>Создайте группу</strong><span>Пригласите друзей или коллег по ссылке.</span></li>
          <li><strong>Заполните вишлист</strong><span>Добавьте идеи и то, что вам не подходит.</span></li>
          <li><strong>Проведите жеребьёвку</strong><span>Каждый увидит только своего получателя.</span></li>
        </ol>
        ${giftScene('auth-gift')}<p class="auth-note">Организатор тоже участвует. Чужие пары ему не видны.</p>
      </section>
      <section class="card auth">
        <div class="tabs">
          <button class="tab ${authMode==='register'?'active':''}" id="register-tab">Регистрация</button>
          <button class="tab ${authMode==='login'?'active':''}" id="login-tab">Вход</button>
        </div>
        <h2>${authMode==='register'?'Создать аккаунт':'Войти'}</h2>
        ${inviteCode?'<p>Вас пригласили в группу. Войдите или зарегистрируйтесь, чтобы вступить.</p>':''}
        <form id="auth-form">
          ${authMode==='register'?'<label for="name">Имя</label><input id="name" name="name" autocomplete="name" maxlength="60" required>':''}
          <label for="email">Почта</label>
          <input id="email" name="email" type="email" autocomplete="email" maxlength="200" placeholder="you@example.com" required>
          <label for="password">Пароль</label>
          <input id="password" name="password" type="password" minlength="8" maxlength="128" autocomplete="${authMode==='register'?'new-password':'current-password'}" required>
          <p class="field-note">От 8 символов</p>
          <button type="submit" class="btn full form-foot">${authMode==='register'?'Зарегистрироваться':'Войти'}</button>
        </form>
        <p class="hint">Почта нужна для входа. Другим участникам она не видна.</p>
      </section>
    </div>`;
  click('register-tab', () => { authMode='register'; authView(); });
  click('login-tab', () => { authMode='login'; authView(); });
  bindForm('auth-form', async data => {
    user=await api('/'+authMode,data);
    accountView();
    await home();
  });
}

function countPeople(count) {
  if(count%100>=11 && count%100<=14) return `${count} участников`;
  const last=count%10;
  return `${count} ${last===1?'участник':last>=2&&last<=4?'участника':'участников'}`;
}

async function home() {
  currentGroup=null;
  groups=await api('/groups');
  const today=new Date().toLocaleDateString('en-CA');
  const giftDate=new Date(Date.now()+21*86400000).toLocaleDateString('en-CA');
  app.innerHTML = `
    <div class="page-heading">
      <div class="welcome-copy"><p class="eyebrow">Подарки к Новому году</p><h1>Соберите друзей<br>на Тайного Санту</h1><p>Создайте группу и отправьте ссылку друзьям. После жеребьёвки каждый узнает, кому готовить подарок.</p></div>
      ${giftScene()}
      <button class="btn" id="show-create">Создать группу</button>
    </div>
    <section class="card create-panel" id="create-panel" hidden>
      <div class="card-head"><h2>Новая группа</h2><button class="text-btn" id="close-create">Закрыть</button></div>
      <form id="create-form">
        <div class="fields">
          <div><label for="group-name">Название</label><input id="group-name" name="name" maxlength="80" placeholder="Например, Новый год в офисе" required></div>
          <div><label for="budget">Бюджет, ₸</label><input id="budget" name="budget" type="number" min="1" max="10000000" value="5000" required></div>
          <div><label for="draw-date">Дата жеребьёвки</label><input id="draw-date" name="drawDate" type="date" value="${today}" required></div>
          <div><label for="gift-date">Дата вручения</label><input id="gift-date" name="giftDate" type="date" value="${giftDate}" required></div>
        </div>
        <button type="submit" class="btn form-foot">Создать группу</button>
      </form>
    </section>
    <h2 class="directory-title">Мои группы</h2>
    <div class="dashboard">
      <section class="group-directory" aria-label="Мои группы">
        ${groups.length?groups.map(g=>`
          <button class="group-row" data-group="${g.id}">
            <span class="group-monogram" aria-hidden="true">${esc(g.name[0])}</span>
            <span class="group-description">
              <span class="group-title">${esc(g.name.replaceAll(' — ',': '))}</span>
              <span class="group-meta"><span>${uiIcon('people')}${countPeople(g.members.length)}</span><span>${uiIcon('wallet')}${money(g.budget)}</span><span title="Дата вручения">${uiIcon('calendar')}<span class="sr-only">Вручение </span>${date(g.giftDate)}</span></span>
              <span class="group-role">${g.isOwner?'Вы организатор':'Вы участник'}</span>
            </span>
            <span class="group-state ${g.drawn?'ready':''}">${g.drawn?'Посмотреть получателя':'Сбор участников'}${uiIcon(g.drawn?'arrow':'people')}</span>
          </button>`).join(''):`<div class="empty"><h2>У вас пока нет групп</h2><p>Создайте группу или введите код приглашения.</p></div>`}
        <p class="directory-note">В каждой группе своя жеребьёвка, бюджет и список желаний.</p>
      </section>
      <aside class="card join-panel">
        <h2>Вступить по коду</h2><p>Попросите код у организатора.</p>
        <form id="join-form">
          <label for="join-code">Код группы</label>
          <input id="join-code" name="code" value="${esc(inviteCode)}" placeholder="12 символов" maxlength="30" required>
          <button type="submit" class="btn secondary full form-foot">Вступить в группу</button>
        </form>
      </aside>
    </div>
    <div class="account-settings"><button class="text-btn" id="account-profile">Настройки аккаунта</button></div>`;
  app.querySelectorAll('[data-group]').forEach(button => {
    button.onclick=()=>openGroup(button.dataset.group).then(()=>window.scrollTo(0,0)).catch(error=>toast(error.message,true));
  });
  click('show-create',()=>{
    document.querySelector('#create-panel').hidden=false;
    document.querySelector('#group-name').focus();
  });
  click('close-create',()=>{
    document.querySelector('#create-panel').hidden=true;
    document.querySelector('#show-create').focus();
  });
  bindForm('create-form',async data=>{
    const g=await api('/groups',data);
    await openGroup(g.id);
    window.scrollTo(0,0);
    toast('Группа создана. Пригласите ещё хотя бы двоих');
  });
  bindForm('join-form',async data=>{
    const g=await api('/join',data);
    await openGroup(g.id);
    window.scrollTo(0,0);
    toast('Вы вступили в группу');
  });
  click('account-profile',profileDialog);
  click('delete-account',async()=>{
    if(!confirm('Удалить аккаунт и созданные вами незапущенные группы? Отменить удаление нельзя.')) return;
    await api('/account',undefined,'DELETE');
    user=null;
    accountView();
    authView();
  });
}

async function openGroup(gid) {
  const g=await api('/groups/'+gid);currentGroup=gid;exclusions=g.exclusions.map(p=>[p.a,p.b]);
  const wish=g.wishlist;
  app.innerHTML=`<button class="text-btn back" id="back">Мои группы</button>
    <section class="group-hero">
    <div>
    <p class="eyebrow">${g.drawn?'Жеребьёвка проведена':'Сбор участников'}</p>
    <h1>${esc(g.name.replaceAll(" — ",": "))}</h1>
    <div class="metadata">
    <div>
    <small>Бюджет</small>
    <strong>${money(g.budget)}</strong>
    </div>
    <div>
    <small>Жеребьёвка</small>
    <strong>${date(g.drawDate)}</strong>
    </div>
    <div>
    <small>Вручение</small>
    <strong>${date(g.giftDate)}</strong>
    </div>
    </div>
    </div>
    <div class="invite">
    <p>Пригласить в группу</p>
    <code>${esc(g.code)}</code>
    <button class="btn small light" id="copy-invite">Копировать ссылку</button>
    </div>
    </section>
    <div class="columns">
    <div class="stack">
    <section class="card">
    <div class="card-head">
    <h2>Участники</h2>
    <span class="badge">${countPeople(g.members.length)}</span>
    </div>
    <div class="members">${g.members.map(m=>`<span class="person">
    ${avatarMarkup(m)}${esc(m.name)}${m.id===user.id?' (вы)':''}</span>`).join('')}</div>
    <p class="hint">После жеребьёвки добавить участников нельзя.</p>${g.isOwner&&!g.drawn?`<hr class="separator">
    <h3>Исключения для жеребьёвки</h3>
    <p class="hint">Выбранные люди не дарят друг другу. Например, можно исключить пару.</p>
    <div id="exclusions-list">
    </div>
    <form id="exclude-form">
    <div class="fields">
    <div>
    <label for="exclude-a">Участник</label>
    <select id="exclude-a" name="a">${g.members.map(m=>`<option value="${m.id}">${esc(m.name)}</option>`).join('')}</select>
    </div>
    <div>
    <label for="exclude-b">Не дарит участнику</label>
    <select id="exclude-b" name="b">${g.members.map(m=>`<option value="${m.id}">${esc(m.name)}</option>`).join('')}</select>
    </div>
    </div>
    <button type="submit" class="btn secondary small form-foot">Добавить исключение</button>
    </form>
    <hr class="separator">
    <button class="btn red full" id="draw">Провести жеребьёвку</button>
    <p class="hint">Нужны минимум три участника. Перед запуском проверьте, что все вступили в группу.</p>`:!g.drawn?'<p class="hint">Когда все соберутся, организатор запустит жеребьёвку.</p>':''}</section>${g.drawn?`<section class="card">
    <h2>Подарки</h2>
    <p>Общий прогресс группы, без имён получателей.</p>
    <div class="stat-row">
    <div class="stat">
    <strong>${g.progress.bought} / ${g.progress.total}</strong>
    <span>подарков куплено</span>
    </div>
    <div class="stat">
    <strong>${g.progress.received} / ${g.progress.total}</strong>
    <span>подарков получено</span>
    </div>
    </div>
    <label class="check">
    <input id="bought" type="checkbox" ${g.recipient.bought?'checked':''}> Я купил подарок</label>
    <label class="check">
    <input id="received" type="checkbox" ${g.received?'checked':''}> Я получил подарок</label>
    </section>`:''}<section class="card">
    <h2>Мои желания</h2>
    <p>Этот список увидит ваш Тайный Санта.</p>
    ${wishlistEditorFields(wish)}
    </section>
    </div>
    <div class="stack">${g.drawn?`<section class="card recipient">
    <span class="section-label">Вы дарите подарок</span>
    <h2 class="recipient-name">${esc(g.recipient.name)}</h2>
    <p>Получатель не знает, кто его Санта.</p>
    <div class="wish-details">
    <h3>Пожелания</h3>
    ${recipientItems(g.recipient)}
    <dl>
    <dt>Лучше не дарить</dt>
    <dd>${esc(g.recipient.avoid||'Не указано')}</dd>
    <dt>Размеры и детали</dt>
    <dd>${esc(g.recipient.size||'Не указано')}</dd></dl>
    </div>
    </section>
    <section class="card">
    <h2>Чат</h2>
    <p>Можно уточнить детали подарка. Имя Санты скрыто.</p>
    <div class="tabs">
    <button class="tab ${chatSide==='giver'?'active':''}" id="chat-giver">Получателю</button>
    <button class="tab ${chatSide==='receiver'?'active':''}" id="chat-receiver">Моему Санте</button>
    </div>
    <div class="chat-log" id="chat-log" aria-live="polite">
    </div>
    <form id="chat-form" class="chat-compose">
    <input name="message" aria-label="Сообщение" placeholder="Сообщение" maxlength="1000" required>
    <button type="submit" class="btn">Отправить</button>
    </form>
    </section>`:`<section class="card dark">
    <p class="eyebrow">Следующий шаг</p>
    <h2>Ждём жеребьёвку</h2>
    <p>Организатор запустит её, когда все вступят в группу. Пока можно заполнить свои желания.</p>
    </section>`}<button class="btn secondary" id="refresh">Обновить</button>${g.isOwner?'<button class="text-btn danger" id="delete-group">Удалить группу</button>':''}</div>
    </div>`;
  const columns=app.querySelector('.columns');
  const [oldLeft, oldRight]=columns.children;
  const people=oldLeft.children[0];
  const status=g.drawn ? oldLeft.children[1] : null;
  const wishlist=oldLeft.lastElementChild;
  const main=document.createElement('div');
  main.className='stack main-column';
  const side=document.createElement('aside');
  side.className='stack side-column';
  const personal=oldRight.querySelector('.recipient, .dark');
  if(g.drawn) prepareRecipientLetter(personal,gid);
  if(personal) main.append(personal);
  const chat=oldRight.querySelector('#chat-form')?.closest('section');
  if(chat) main.append(chat);
  const editor=document.createElement('details');
  editor.className='card wishlist-editor';
  editor.open=!g.wishlist.items?.length;
  const summary=document.createElement('summary');
  summary.innerHTML='<span>Мои желания</span><span class="summary-action">Изменить</span>';
  editor.append(summary);
  wishlist.querySelector('h2').remove();
  while(wishlist.firstChild) editor.append(wishlist.firstChild);
  main.append(editor);
  if(status) side.append(status);
  if(!g.drawn) {
    const invite=app.querySelector('.invite');
    invite.classList.add('card');
    side.append(invite);
  } else app.querySelector('.invite').remove();
  if(g.isOwner&&!g.drawn) {
    const drawButton=people.querySelector('#draw');
    const explanation=drawButton.nextElementSibling;
    const nextStep=main.querySelector('.dark');
    nextStep.classList.remove('dark');
    nextStep.classList.add('next-step');
    nextStep.querySelector('h2').textContent='Соберите всех перед жеребьёвкой';
    nextStep.querySelector('h2 + p').textContent='Отправьте приглашение участникам. После запуска вступить в группу уже не получится.';
    nextStep.append(drawButton,explanation);
    drawButton.disabled=g.members.length<3;
    if(g.members.length<3) explanation.textContent='Нужны минимум три участника';
    const exclusionForm=people.querySelector('#exclude-form');
    const settings=document.createElement('details');
    settings.className='exclusion-settings';
    const title=document.createElement('summary');
    title.textContent='Исключения для жеребьёвки';
    settings.append(title);
    const hint=exclusionForm.previousElementSibling.previousElementSibling;
    settings.append(hint,people.querySelector('#exclusions-list'),exclusionForm);
    people.querySelector('h3').remove();
    people.querySelectorAll('hr').forEach(node=>node.remove());
    people.append(settings);
  }
  people.querySelector('.members').classList.add('member-list');
  side.append(people);
  const deleteButton=oldRight.querySelector('#delete-group');
  if(deleteButton) {
    const settings=document.createElement('details');
    settings.className='group-settings';
    settings.innerHTML='<summary>Управление группой</summary>';
    settings.append(deleteButton);
    side.append(settings);
  }
  const refresh=oldRight.querySelector('#refresh');
  const nav=document.createElement('nav');
  nav.className='group-nav';
  nav.append(app.querySelector('#back'),refresh);
  refresh.className='text-btn';
  app.prepend(nav);
  columns.replaceChildren(main,side);
  click('back',home);click('refresh',()=>openGroup(gid));
  click('copy-invite',async()=>{const link=location.origin+'/?join='+g.code;try{await navigator.clipboard.writeText(link);toast('Ссылка скопирована.');}catch{prompt('Скопируйте приглашение:',link);}});
  bindWishlist(gid);
  click('delete-group',async()=>{if(confirm('Удалить группу вместе с жеребьёвкой и сообщениями? Восстановить её не получится.')) {await api('/groups/'+gid,undefined,'DELETE');await home();}});
  if(g.isOwner&&!g.drawn) {
    function exclusionsView() {
      const name=id=>g.members.find(m=>m.id===id)?.name||'';
      document.querySelector('#exclusions-list').innerHTML=exclusions.map(([a,b],i)=>`<div class="exclusion"><span>${esc(name(a))} + ${esc(name(b))}</span><button class="text-btn" data-remove="${i}" aria-label="Удалить исключение">Убрать</button></div>`).join('');
      app.querySelectorAll('[data-remove]').forEach(button=>button.onclick=async()=>{try{const next=exclusions.filter((_,i)=>i!==Number(button.dataset.remove));await api('/groups/'+gid+'/exclusions',{exclusions:next});exclusions=next;exclusionsView();}catch(e){toast(e.message,true);}});
    }
    exclusionsView();
    bindForm('exclude-form',async({a,b})=>{if(a===b)throw new Error('Выберите двух разных участников.');const next=[...exclusions];if(!next.some(p=>p.includes(a)&&p.includes(b)))next.push([a,b]);await api('/groups/'+gid+'/exclusions',{exclusions:next});exclusions=next;exclusionsView();});
    click('draw',()=>{
      const dialog=showDialog('<h2>Провести жеребьёвку?</h2><p>Проверьте, что все вступили в группу и исключения сохранены. После запуска добавить участников и повторить жеребьёвку не получится.</p><button class="btn form-foot" id="confirm-draw">Да, распределить подарки</button>');
      click('confirm-draw',async()=>{
        const button=dialog.querySelector('#confirm-draw');
        if(button.disabled)return;
        button.disabled=true;
        try{await api('/groups/'+gid+'/draw',{});dialog.close();await openGroup(gid);toast('Жеребьёвка проведена');}
        finally{button.disabled=false;}
      });
    });
  }
  if(g.drawn) {
    for(const kind of ['bought','received']) document.querySelector('#'+kind).onchange=async event=>{const checked=event.target.checked;try{await api('/groups/'+gid+'/status',{kind,value:checked});await openGroup(gid);}catch(e){event.target.checked=!checked;toast(e.message,true);}};
    click('chat-giver',()=>{chatSide='giver';return openGroup(gid);});click('chat-receiver',()=>{chatSide='receiver';return openGroup(gid);});
    bindForm('chat-form',async data=>{await api('/groups/'+gid+'/chat',{...data,side:chatSide});document.querySelector('#chat-form').reset();await loadChat(gid);});
    await loadChat(gid);
  }
}
async function loadChat(gid) {
  const side=chatSide;
  const messages=await api('/groups/'+gid+'/chat?side='+side);
  if(currentGroup!==gid||chatSide!==side)return;
  const node=document.querySelector('#chat-log');if(!node)return;
  const html=messages.length?messages.map(m=>`<div class="message ${m.mine?'mine':''}"><small>${m.mine?'Вы':side==='giver'?'Получатель':'Тайный Санта'}</small><br>${esc(m.body)}</div>`).join(''):'<p class="hint">Сообщений пока нет</p>';
  if(node.innerHTML!==html){node.innerHTML=html;node.scrollTop=node.scrollHeight;}
}
setInterval(()=>{if(currentGroup&&document.querySelector('#chat-log')&&!document.hidden)loadChat(currentGroup).catch(()=>{});},5000);
setInterval(()=>{if(user&&!document.hidden)updateNotificationCount().catch(()=>{});},30000);
(async()=>{
  try { user=await api('/me'); }
  catch { user=null; accountView(); authView(); return; }
  accountView();
  try {
    await home();
    const group=new URLSearchParams(location.search).get('group');
    if(group) await openGroup(group);
  } catch(error) { toast(error.message,true); }
})();
