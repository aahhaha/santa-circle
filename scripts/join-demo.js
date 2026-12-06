// Two extra test participants for a live four-person exchange.
const base=process.env.DEMO_URL||'http://127.0.0.1:3000';
const code=process.argv[2]?.trim().toUpperCase();
if(!/^[A-F0-9]{12}$/.test(code||''))throw new Error('Запуск: node scripts/join-demo.js КОД_ГРУППЫ. Сначала подготовьте аккаунты через scripts/demo.js.');
async function request(path,data,cookie){
  const response=await fetch(base+'/api'+path,{method:'POST',headers:{'Content-Type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(data)});
  const result=await response.json();
  if(!response.ok)throw new Error(result.error);
  return {data:result,cookie:response.headers.get('set-cookie')?.split(';')[0]};
}
for(const [email,title] of [['damir@example.com','Книга по дизайну'],['alina@example.com','Чай без добавок']]){
  const {cookie}=await request('/login',{email,password:'SantaDemo2026!'});
  const {data:group}=await request('/join',{code},cookie);
  await request('/groups/'+group.id+'/wishlist',{items:[{title,comment:'Можно выбрать на свой вкус',link:''}],avoid:'',size:''},cookie);
  console.log(`${email}: вступил в группу, желания сохранены`);
}
