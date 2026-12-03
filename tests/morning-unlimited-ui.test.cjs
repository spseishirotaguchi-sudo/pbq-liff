const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync(__dirname+'/../index.html','utf8');
function harness(limit=4){const elements={},store={};const el=id=>elements[id]??={innerHTML:'',textContent:'',style:{},classList:{add(){},remove(){}},addEventListener(){}};
 const c=vm.createContext({document:{getElementById:el,querySelectorAll:()=>[]},window:{scrollTo(){}},location:{search:''},URLSearchParams,console,setTimeout(){},clearTimeout(){},localStorage:{setItem:(k,v)=>store[k]=v}});
 vm.runInContext(html.match(/<script>([\s\S]*?)<\/script>/)[1].replace('\nboot();',''),c);
 Object.assign(c.state,{fresh:true,hasProfile:true,session:'am',monthlyLimit:limit,accountTier:limit===2?'semi':'member',practices:['am','pm'].flatMap(session=>Array.from({length:8},(_,i)=>({id:session+i,monthKey:'2026-11',session,date:'11/'+(i+1),time:session==='am'?'9:00-12:00':'19:00-22:00',capacity:24,capSemi:2,capTrial:1})))});
 return {c,el,store};}
test('朝の申込済み8日を表示し、夜には各会員の上限を表示する',()=>{
  for(const limit of [4,2]){
    const {c,el}=harness(limit);
    c.state.mine=Array.from({length:8},(_,i)=>({practiceId:'am'+i,status:'confirmed'}));
    c.render();
    assert.equal(c.selectedInSession('am'),8);
    assert.match(el('limit-lead').innerHTML,/回数制限なし.*8日.*申込済み/);
    c.pickSession('pm');
    assert.match(el('limit-lead').innerHTML,new RegExp(limit+'回.*残り '+limit+'回'));
  }
});
test('時間帯の選択画面でも朝と夜の違いを明記',()=>{const h=harness(2);h.c.state.session=null;h.c.render();assert.match(h.el('root').innerHTML,/朝の部は回数制限なし。夜の部は月2回/);});
test('保存した部別上限を復元し、アカウント変更時に消す',()=>{const h=harness(2);h.c.state.monthlySessionLimits={am:null,pm:2};h.c.saveSnapshot();const saved=JSON.parse(h.store[h.c.SNAP_KEY]);assert.equal(saved.monthlySessionLimits.am,null);h.c.applySnapshot_(saved);assert.equal(h.c.sessionLimit_('am'),null);assert.equal(h.c.sessionLimit_('pm'),2);h.c.resetForOtherUser_();assert.equal(Object.keys(h.c.state.monthlySessionLimits).length,0);});
test('朝の非表示申込を夜の月回数に含めない',()=>{
  const {c}=harness();
  c.state.myMonthlyEntries=Array.from({length:10},(_,i)=>({practiceId:'past'+i,monthKey:'2026-11',session:'am',visible:false}));
  assert.equal(c.monthlySelectedCount('2026-11','pm'),0);
});
test('朝の上限をなくしても体験申込は1日選択の案内を維持',()=>{const h=harness();h.c.state.mode='trial';h.c.state.session=null;h.c.render();assert.match(h.el('root').innerHTML,/体験は1日を選んで/);assert.doesNotMatch(h.el('root').innerHTML,/朝の部は回数制限なし/);});
