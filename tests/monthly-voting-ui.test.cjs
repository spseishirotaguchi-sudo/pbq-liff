const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
function frontend(){
  const elements={};const el=id=>elements[id]??={innerHTML:'',textContent:'',style:{},classList:{add(){},remove(){}},addEventListener(){}};
  const c=vm.createContext({document:{getElementById:el,querySelectorAll:()=>[]},window:{scrollTo(){}},location:{search:''},URLSearchParams,console,setTimeout,clearTimeout,setInterval,clearInterval});
  const html=fs.readFileSync(__dirname+'/../index.html','utf8');
  vm.runInContext(html.match(/<script>([\s\S]*?)<\/script>/)[1].replace('\nboot();',''),c);
  Object.assign(c.state,{hasProfile:true,fresh:true,session:'pm',monthlyLimit:4});
  c.state.practices=['2026-10','2026-11'].flatMap(month=>Array.from({length:5},(_,i)=>({id:month+'-'+i,monthKey:month,session:'pm',date:month+'-'+(i+1),capacity:22})));
  return {c,el};
}
test('画面：前月と翌月の申込済み回数を別々に表示',()=>{
  const {c,el}=frontend();
  c.state.mine=['2026-10-0','2026-11-0','2026-11-1','2026-11-2','2026-11-3'].map(practiceId=>({practiceId}));
  c.render();
  assert.match(el('limit-lead').innerHTML,/2026年10月.*1回（残り 3回）/);
  assert.match(el('limit-lead').innerHTML,/2026年11月.*4回（残り 0回）/);
});
test('画面：表示中の待機票と非表示票を二重計上せずに数える',()=>{
  const {c}=frontend();
  c.state.mine=[{practiceId:'2026-11-0',status:'waitlist'}];
  c.state.myMonthlyEntries=['2026-11-0','hidden'].map(practiceId=>({practiceId,monthKey:'2026-11',session:'pm'}));
  assert.equal(c.monthlySelectedCount('2026-11','pm'),2);
});
test('画面：アカウント切替と保存復元で本人の月集計を混ぜない',()=>{
  const {c}=frontend();const sample={practiceId:'hidden',monthKey:'2026-11',session:'pm'};c.applySnapshot_({practices:[],myMonthlyEntries:[sample]});assert.equal(c.state.myMonthlyEntries.length,1);
  c.resetForOtherUser_();assert.equal(c.state.myMonthlyEntries.length,0);
});
