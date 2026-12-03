const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
function harness(){const elements={},listeners={};function el(id){return elements[id]??={innerHTML:'',textContent:'',style:{},classList:{add(){},remove(){}},addEventListener(type,listener){listeners[id+":"+type]=listener;}};}const document={getElementById:el,querySelectorAll(){return [];}};const c=vm.createContext({document,window:{scrollTo(){}},location:{search:''},URLSearchParams,console,setTimeout,clearTimeout,setInterval,clearInterval});vm.runInContext(html.match(/<script>([\s\S]*?)<\/script>/)[1].replace('\nboot();',''),c);c.state.practices=Array.from({length:6},(_,i)=>({id:'d'+i,monthKey:'2026-09',date:'9/'+(i+1),time:'19:00-22:00',place:'検証用体育館',session:i===5?'am':'pm',capacity:2,capTrial:1}));c.state.roster=c.state.practices.map(p=>({id:p.id,members:['サンプル'],membersWait:[],trials:[],capMembers:2}));Object.assign(c.state,{fresh:true,hasProfile:true,session:'pm',mode:'',monthlyLimit:4,mine:[{practiceId:'d0',status:'confirmed'}],selected:{d0:true},myRemaining:{},myGuests:[],guests:[],expanded:{}});return {c,el,listeners};}
test('日付にチェックがなく、日付単位の申込と個別取消を表示する',()=>{
  const {c,el}=harness();
  c.render();
  assert.match(el('root').innerHTML,/data-practice-book="d1"[^>]*>申し込む/);
  assert.match(el('root').innerHTML,/data-practice-cancel="d0"/);
  assert.doesNotMatch(el('root').innerHTML,/role="checkbox"|この内容で送信/);
  assert.doesNotMatch(html,/id="submitBtn"/);
});
test('最新データを取得するまでは日付の申込を有効化しない',()=>{
  const {c,el}=harness();
  c.state.fresh=false;
  c.render();
  assert.match(el('root').innerHTML,/data-practice-book="d1" disabled/);
});
test('担当の空きだけ表示し、プレー参加を初期値にする',()=>{
  const {c}=harness();
  c.practiceDuties.d1={accepting:true,photo:'撮影担当'};
  const body=c.practiceBookingEditor_(c.state.practices[1],null);
  assert.match(body,/<select[^>]+><option value="play">プレー参加<\/option>/);
  assert.match(body,/審判役として参加/);
  assert.doesNotMatch(body,/撮影役として参加/);
});
test('参加方法を変更してもプルダウンを作り直さず同じ日付の注意書きだけ更新する',()=>{
  const {c,el,listeners}=harness();
  c.practiceDuties.d1={accepting:true};
  c.render();
  const originalHtml=el('root').innerHTML;
  assert.match(originalHtml,/<p class="duty-note" hidden>/);
  c.render=()=>assert.fail('選択確定時に画面を書き直してはいけない');
  const note={hidden:true};
  const select={
    value:'photo',
    getAttribute:()=> 'd1',
    closest:()=>({querySelector:()=>note}),
    focus:()=>assert.fail('プルダウンにフォーカスを戻してはいけない')
  };
  listeners['root:change']({target:select});
  assert.equal(c.practiceDutyDraft.d1,'photo');
  assert.equal(note.hidden,false);
  select.value='play';
  listeners['root:change']({target:select});
  assert.equal(c.practiceDutyDraft.d1,'play');
  assert.equal(note.hidden,true);
  assert.equal(el('root').innerHTML,originalHtml);
});
test('プレーの申込と取消は選択した日だけを送信する',async()=>{
  const {c}=harness();
  c.state.userId='self'; c.state.idToken='test'; c.window.confirm=()=>true;
  c.loadAll=async()=>{c.state.fresh=true;};
  const sent=[];
  c.apiPost=async body=>{sent.push(body);return {ok:true,results:[{practiceId:body.practiceId,status:'waitlist'}]};};
  await c.submitPracticeBooking_('d1',false);
  assert.equal(c.state.practiceFeedback.message,'キャンセル待ちを受け付けました。');
  await c.submitPracticeBooking_('d0',true);
  assert.deepEqual(sent.map(b=>[b.action,b.operation,b.practiceId]),[
    ['submit_practice','book','d1'],['submit_practice','cancel','d0']
  ]);
  assert.ok(sent.every(b=>!('practiceIds' in b)));
  assert.equal(c.state.mine[0].practiceId,'d0');
});
test('担当も日付の申込ボタンから保存し、押し直しで二重送信しない',async()=>{
  const {c}=harness();
  c.state.userId='self'; c.state.idToken='test';
  c.practiceDuties.d1={accepting:true}; c.practiceDutyDraft.d1='referee';
  c.loadAll=async()=>{};
  const sent=[];
  c.apiPost=async body=>{sent.push(body);return {ok:true,message:'審判役で参加確定しました。'};};
  const pending=c.submitPracticeBooking_('d1',false);
  assert.equal(c.submitPracticeBooking_('d1',false),undefined);
  await pending;
  assert.deepEqual(sent.map(b=>[b.action,b.practiceId,b.role]),[['save_practice_duty','d1','referee']]);
});
test('体験入口はメンバーの月4回案内を表示しない',()=>{const {c,el}=harness();c.state.mode='trial';c.state.session=null;c.render();assert.match(el('root').innerHTML,/体験は1日/);assert.doesNotMatch(el('root').innerHTML,/月4回/);});

test('朝の部で空き確認が終わるまで参加方法を開けず、確認後に空き担当が並ぶ',async()=>{
  const {c,el}=harness();
  Object.assign(c.state,{session:'am',isMember:true,userId:'self',idToken:'test'});
  let complete;
  c.apiPost=()=>new Promise(resolve=>{complete=resolve;});
  c.render();
  const pending=c.refreshPracticeDuties_();
  assert.match(el('root').innerHTML,/担当枠を確認中/);
  assert.match(el('root').innerHTML,/data-duty-select="d5" disabled/);
  complete({ok:true,slots:{d5:{open:true,accepting:true}}});
  await pending;
  assert.match(el('root').innerHTML,/data-duty-select="d5">/);
  assert.match(el('root').innerHTML,/撮影役として参加/);
  assert.match(el('root').innerHTML,/審判役として参加/);
  assert.doesNotMatch(el('root').innerHTML,/担当枠を確認中/);
});

test('担当枠の取得に失敗したら再読み込みを表示し、プレー申込みは利用できる',async()=>{
  const {c,el}=harness();
  Object.assign(c.state,{session:'am',isMember:true,userId:'self',idToken:'test'});
  c.apiPost=async()=>{throw new Error('network');};
  await c.refreshPracticeDuties_();
  assert.match(el('root').innerHTML,/担当枠を再読み込み/);
  assert.match(el('root').innerHTML,/data-practice-book="d5">申し込む/);
  c.apiPost=async()=>({ok:true,slots:{d5:{open:true,accepting:true,photo:'予約済み'}}});
  await c.refreshPracticeDuties_();
  assert.doesNotMatch(el('root').innerHTML,/担当枠を再読み込み|撮影役として参加/);
  assert.match(el('root').innerHTML,/審判役として参加/);
});
