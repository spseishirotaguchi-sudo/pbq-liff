const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
function harness(){const elements={},listeners={};function el(id){return elements[id]??={innerHTML:'',textContent:'',style:{},classList:{add(){},remove(){}},addEventListener(type,listener){listeners[id+":"+type]=listener;}};}const document={getElementById:el,querySelectorAll(){return [];}};const c=vm.createContext({document,window:{scrollTo(){}},location:{search:''},URLSearchParams,console,setTimeout,clearTimeout,setInterval,clearInterval});vm.runInContext(html.match(/<script>([\s\S]*?)<\/script>/)[1].replace('\nboot();',''),c);c.state.practices=Array.from({length:6},(_,i)=>({id:'d'+i,monthKey:'2026-09',date:'9/'+(i+1),time:'19:00-22:00',place:'検証用体育館',session:i===5?'am':'pm',capacity:2,capTrial:1}));c.state.roster=c.state.practices.map(p=>({id:p.id,members:['サンプル'],membersWait:[],trials:[],capMembers:2}));Object.assign(c.state,{fresh:true,hasProfile:true,session:'pm',mode:'',monthlyLimit:4,mine:[{practiceId:'d0',status:'confirmed'}],selected:{d0:true},myRemaining:{},myGuests:[],guests:[],expanded:{}});return {c,el,listeners};}
test('日付ごとにチェックし、最後に「この内容で送信」でまとめて送る',()=>{
  const {c,el}=harness();
  c.render();
  assert.match(el('root').innerHTML,/data-pick-play="d0" checked/);
  assert.match(el('root').innerHTML,/data-pick-play="d1">/);
  assert.doesNotMatch(el('root').innerHTML,/data-practice-book|申し込む<\/button>/);
  assert.match(html,/id="submitBtn"[^>]*>この内容で送信/);
});
test('最新データを取得するまではチェックできない',()=>{
  const {c,el}=harness();
  c.state.fresh=false;
  c.render();
  assert.match(el('root').innerHTML,/data-pick-play="d1" disabled/);
});
test('役割は空いている枠だけ選べ、埋まった枠はグレーアウトする',()=>{
  const {c}=harness();
  c.dutyAvailability='ready';
  c.practiceDuties.d1={open:true,accepting:true,photo:'撮影担当'};
  const body=c.practiceBookingEditor_(c.state.practices[1],null);
  assert.match(body,/data-pick-role="d1" value="referee">/);
  assert.match(body,/data-pick-role="d1" value="photo" disabled>/);
  assert.match(body,/撮影役として参加<small>（埋まっています）/);
});
test('参加だけなら送信でプレー参加、役割にもチェックするとその役割で申込む',async()=>{
  const {c,listeners}=harness();
  Object.assign(c.state,{userId:'self',idToken:'test'});
  c.dutyAvailability='ready';
  c.practiceDuties.d1={open:true,accepting:true};c.practiceDuties.d2={open:true,accepting:true};
  c.loadAll=async()=>{};
  const chk=(attr,pid,checked,value)=>listeners['root:change']({target:{checked,value,getAttribute:k=>k===attr?pid:null}});
  chk('data-pick-play','d1',true);
  chk('data-pick-play','d2',true);
  chk('data-pick-role','d2',true,'referee');
  assert.equal(c.effectivePick_('d1'),'play');
  assert.equal(c.effectivePick_('d2'),'referee');
  const sent=[];
  c.apiPost=async body=>{sent.push(body);return {ok:true,results:[{practiceId:body.practiceId,status:'confirmed'}]};};
  await c.submitPicks();
  assert.deepEqual(sent.map(b=>[b.action,b.operation||b.role,b.practiceId]),[
    ['submit_practice','book','d1'],['save_practice_duty','referee','d2']
  ]);
  assert.equal(c.state.practiceFeedback.d2.message,'審判役で参加が確定しました。');
});
test('役割のチェックを外すとプレー参加に戻り、参加のチェックを外すと取消になる',()=>{
  const {c,listeners}=harness();
  c.dutyAvailability='ready';c.practiceDuties.d1={open:true,accepting:true};
  const chk=(attr,pid,checked,value)=>listeners['root:change']({target:{checked,value,getAttribute:k=>k===attr?pid:null}});
  chk('data-pick-role','d1',true,'photo');assert.equal(c.effectivePick_('d1'),'photo');
  chk('data-pick-role','d1',false,'photo');assert.equal(c.effectivePick_('d1'),'play');
  chk('data-pick-play','d0',false);assert.equal(c.effectivePick_('d0'),'');
  assert.deepEqual(c.pendingChanges_().map(x=>[x.p.id,x.from,x.to]),[['d0','play',''],['d1','','play']]);
});
test('取消を先に送り、押し直しで二重送信しない',async()=>{
  const {c}=harness();
  Object.assign(c.state,{userId:'self',idToken:'test'});c.window.confirm=()=>true;
  c.loadAll=async()=>{};
  c.practicePicks.d1='play';c.practicePicks.d0='';
  const sent=[];
  c.apiPost=async body=>{sent.push(body);return {ok:true,results:[]};};
  const pending=c.submitPicks();
  assert.equal(c.submitPicks(),undefined);
  await pending;
  assert.deepEqual(sent.map(b=>[b.operation,b.practiceId]),[['cancel','d0'],['book','d1']]);
});
test('プレーから役割への変更で役割が埋まっていたら、プレー参加に戻す',async()=>{
  const {c}=harness();
  Object.assign(c.state,{userId:'self',idToken:'test'});
  c.dutyAvailability='ready';c.practiceDuties.d0={open:true,accepting:true};c.practicePicks.d0='photo';
  c.loadAll=async()=>{};
  const sent=[];
  c.apiPost=async body=>{sent.push(body);return body.action==='save_practice_duty'?{ok:false,error:'その担当枠は埋まりました。'}:{ok:true,results:[]};};
  await c.submitPicks();
  assert.deepEqual(sent.map(b=>[b.action,b.operation||b.role]),[['submit_practice','cancel'],['save_practice_duty','photo'],['submit_practice','book']]);
  assert.match(c.state.practiceFeedback.d0.message,/プレー参加のままにしました/);
});
test('夜の部の月上限を超えるチェックはできず、役割での参加は数えない',()=>{
  const {c}=harness();
  c.dutyAvailability='ready';['d1','d2','d3','d4'].forEach(id=>c.practiceDuties[id]={open:true,accepting:true});
  ['d1','d2','d3'].forEach(id=>c.setPick_(id,'play'));
  c.setPick_('d4','play');
  assert.equal(c.effectivePick_('d4'),'');
  assert.match(c.state.practiceFeedback.d4.message,/4回まで/);
  c.setPick_('d4','referee');
  assert.equal(c.effectivePick_('d4'),'referee');
});
test('体験入口はメンバーの月4回案内を表示しない',()=>{const {c,el}=harness();c.state.mode='trial';c.state.session=null;c.render();assert.match(el('root').innerHTML,/体験は1日/);assert.doesNotMatch(el('root').innerHTML,/月4回/);});

test('朝の部で担当枠の確認中は役割を選べず、確認後に空いている役割を選べる',async()=>{
  const {c,el}=harness();
  Object.assign(c.state,{session:'am',isMember:true,userId:'self',idToken:'test'});
  let complete;
  c.apiPost=()=>new Promise(resolve=>{complete=resolve;});
  c.render();
  const pending=c.refreshPracticeDuties_();
  assert.match(el('root').innerHTML,/data-pick-role="d5" value="photo" disabled>/);
  assert.match(el('root').innerHTML,/（確認中）/);
  complete({ok:true,slots:{d5:{open:true,accepting:true}}});
  await pending;
  assert.match(el('root').innerHTML,/data-pick-role="d5" value="photo">/);
  assert.match(el('root').innerHTML,/data-pick-role="d5" value="referee">/);
  assert.doesNotMatch(el('root').innerHTML,/（確認中）/);
});
test('担当枠の取得に失敗したら再読み込みを表示し、プレー参加はチェックできる',async()=>{
  const {c,el}=harness();
  Object.assign(c.state,{session:'am',isMember:true,userId:'self',idToken:'test'});
  c.apiPost=async()=>{throw new Error('network');};
  await c.refreshPracticeDuties_();
  assert.match(el('root').innerHTML,/担当枠を再読み込み/);
  assert.match(el('root').innerHTML,/data-pick-play="d5">/);
  c.apiPost=async()=>({ok:true,slots:{d5:{open:true,accepting:true,photo:'予約済み'}}});
  await c.refreshPracticeDuties_();
  assert.doesNotMatch(el('root').innerHTML,/担当枠を再読み込み/);
  assert.match(el('root').innerHTML,/data-pick-role="d5" value="photo" disabled>/);
  assert.match(el('root').innerHTML,/data-pick-role="d5" value="referee">/);
});

