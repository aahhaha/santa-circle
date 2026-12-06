const base = process.env.DEMO_URL || 'http://127.0.0.1:3000';
const password = 'SantaDemo2026!';
const people = [
  {name:'Бекжан',email:'bekzhan@example.com',wishes:'Настольная игра для компании или хороший кофе в зёрнах.',avoid:'Сувенирные кружки и сладости',size:'Футболка M'},
  {name:'Айдана',email:'aidana@example.com',wishes:'Скетчбук с плотной бумагой, акварель или уютные носки.',avoid:'Ароматические свечи',size:'Носки 38–39'},
  {name:'Дамир',email:'damir@example.com',wishes:'Книга по дизайну, пазл или небольшой конструктор.',avoid:'Еда с орехами: аллергия',size:''},
  {name:'Алина',email:'alina@example.com',wishes:'Чай, термокружка или блокнот без линовки.',avoid:'Косметика и парфюм',size:''}
];
async function request(path, data, cookie) {
  const response=await fetch(base+'/api'+path,{method:data?'POST':'GET',headers:{...(data?{'Content-Type':'application/json'}:{}),...(cookie?{cookie}:{})},body:data?JSON.stringify(data):undefined});
  const result=await response.json();
  if(!response.ok) throw new Error(result.error);
  return {data:result,cookie:response.headers.get('set-cookie')?.split(';')[0]};
}
for(const person of people) {
  let result;
  try { result=await request('/login',{email:person.email,password}); }
  catch { result=await request('/register',{...person,password}); }
  person.cookie=result.cookie;
  person.id=result.data.id;
}
const owner=people[0];
const suffix=process.argv.includes('--fresh')?' '+new Date().toISOString().replace('T',' ').slice(5,19):'';
for(const [name,draw] of [['Наша новогодняя компания'+suffix,false],['Подарки команды: демо'+suffix,true]]) {
  const existing=(await request('/groups',null,owner.cookie)).data.find(g=>g.name===name);
  if(existing) { console.log(`${name}: уже есть, код ${existing.code}`);continue; }
  const {data:{id}}=await request('/groups',{name,budget:5000,drawDate:'2026-12-04',giftDate:'2026-12-25'},owner.cookie);
  const group=(await request('/groups/'+id,null,owner.cookie)).data;
  for(const person of people) {
    if(person!==owner)await request('/join',{code:group.code},person.cookie);
    await request('/groups/'+id+'/wishlist',{items:[{title:person.wishes,comment:'',link:''}],avoid:person.avoid,size:person.size},person.cookie);
  }
  if(draw) {
    await request('/groups/'+id+'/exclusions',{exclusions:[[people[0].id,people[1].id]]},owner.cookie);
    await request('/groups/'+id+'/draw',{},owner.cookie);
    await request('/groups/'+id+'/chat',{side:'giver',message:'Привет! Есть любимые цвета или детали, которые стоит учесть при выборе подарка?'},owner.cookie);
    await request('/groups/'+id+'/status',{kind:'bought',value:true},people[1].cookie);
  }
  console.log(`${name}: код ${group.code}`);
}
console.log(`Демо готово. Вход: ${owner.email}, пароль: ${password}`);
console.log('Это только демонстрационные аккаунты. Не используйте этот пароль для реальных данных.');
