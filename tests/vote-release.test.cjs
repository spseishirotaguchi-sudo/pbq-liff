const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const read=f=>fs.readFileSync(__dirname+'/../gas/'+f,'utf8');
const BUYER='U'+'a'.repeat(32), OTHER='U'+'b'.repeat(32), ADMIN='U'+'c'.repeat(32), EXCLUDED='U'+'d'.repeat(32);
const HEAD=['practice_id','date','time','place','capacity','表示（T/F）','tc','sc','session','掲載','開催年','開催状態'];
const row=(id,date,vis,year,status='')=>[id,date,'20:00-22:00','東体育館',22,vis,3,3,'夜の部',true,year,status];
const ROWS=()=>[row('1222pm','12/22(火)',true,2026),row('0107pm','1/7(木)',false,2027),row('0110pm','1/10(日)',false,2027),
  row('0114pm','1/14(水)',false,2027,'開催中止'),['','','','',0,false,0,0,'','',0,''],row('0119pm','1/19(火)',true,2027),row('0203pm','2/3(水)',false,2027)];

function env({now,rows=ROWS(),form=[[BUYER,'名前','自動一致'],[OTHER,'x','対象外（現在メンバーではない）'],['','','未一致'],[BUYER,'dup','']]}={}){
  const props={},cache={},triggers=[],sent=[],sheetWrites=[];let clock=now;
  const F=rows.map(r=>[r[5]]);
  const practicesSheet={getLastRow:()=>rows.length+1,getRange:(r,c,n,m)=>({getValues:()=>r===1?[HEAD,...rows]:F.slice(0,n)}),
    getRangeList:cells=>({setValue:v=>cells.forEach(a=>{const i=+a.slice(1)-2;rows[i][5]=v;F[i][0]=v;sheetWrites.push(a);})})};
  const formSheet={getDataRange:()=>({getValues:()=>[['名前','LINEユーザーID','LINE名','照合状況'],...form.map(r=>[r[1],r[0],'',r[2]])]})};
  const ctx=vm.createContext({console,Math,JSON,Object,String,Number,Array,RegExp,Error,Intl,
    Date:class extends Date{constructor(...a){super(...(a.length?a:[clock]));} static now(){return clock;}},
    SHEET_PRACTICES:'practices',DEFAULT_CAPACITY:20,DEFAULT_TRIAL_CAP:3,DEFAULT_SEMI_CAP:3,
    SESSION_LABEL:{am:'朝の部',pm:'夜の部'},TIER:{MEMBER:'member',SEMI:'semi'},monthlyLimitOf_:()=>4,
    isAdmin_:u=>u===ADMIN,practiceStatusRows_:()=>rows.filter(r=>String(r[0]).trim()),practiceIsCancelled_:v=>/中止/.test(v||''),
    composeLabel_:(d,t,p)=>[d,t,p].join(' '),normalizeSession_:()=> 'pm',sessionOf_:()=> 'pm',isTrialPool_:()=>false,
    assertBroadcastOperator_(){},Logger:{log(){}},
    props_:()=>({getProperty:k=>k in props?props[k]:null,setProperty:(k,v)=>{props[k]=String(v);},deleteProperty:k=>{delete props[k];}}),
    CacheService:{getScriptCache:()=>({get:k=>cache[k]??null,put:(k,v)=>{cache[k]=v;},remove:k=>{delete cache[k];},removeAll:ks=>ks.forEach(k=>delete cache[k])})},
    LockService:{getScriptLock:()=>({waitLock(){},tryLock:()=>true,releaseLock(){}})},
    ss_:()=>({getSheetByName:()=>practicesSheet}),SpreadsheetApp:{openById:()=>({getSheets:()=>[formSheet]}),flush(){}},
    ScriptApp:{getProjectTriggers:()=>triggers.slice(),deleteTrigger:t=>triggers.splice(triggers.indexOf(t),1),
      newTrigger:h=>({timeBased:()=>({at:d=>({create:()=>{const t={h,at:+d,getHandlerFunction:()=>h};triggers.push(t);return t;}}),
        after:ms=>({create:()=>{const t={h,at:clock+ms,getHandlerFunction:()=>h};triggers.push(t);return t;}})})})},
    Utilities:{getUuid:()=>'uuid',formatDate:(d,tz,f)=>{const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(d).map(x=>[x.type,x.value]));
      return f==='yyyy-MM-dd'?`${p.year}-${p.month}-${p.day}`:`${p.year}-${p.month}-${p.day}-${p.hour}-${p.minute}`;}},
    mediaLineRequest_:(path,body)=>{if(path==='multicast')sent.push(body);return {getResponseCode:()=>200,getAllHeaders:()=>({})};},
    checkMediaQuota_:()=>1000,
    mediaBroadcastTargets_:cfg=>{cfg.excludedCount=1;return [BUYER,OTHER,ADMIN].map(uid=>({uid}));}
  });
  vm.runInContext(read('ActivitySchedule.gs')+'\n'+read('MonthlyVoting.gs')+'\n'+read('VoteRelease.gs'),ctx);
  return {ctx,props,triggers,sent,rows,sheetWrites,setNow:t=>{clock=t;},
    visible:uid=>Object.entries(ctx.votingPracticeCatalog_(uid)).filter(([,v])=>v.visible).map(([k])=>k).sort()};
}
const T=s=>Date.parse(s);

test('先行期間前は購入者にも1月の非表示分は見えない',()=>{
  const e=env({now:T('2026-12-12T19:59:00+09:00')});
  assert.deepEqual(e.visible(BUYER),['0119pm','1222pm']);
});
test('先行期間中は購入者と運営だけ、中止・2月・対象外は見えない',()=>{
  const e=env({now:T('2026-12-12T20:00:00+09:00')});
  assert.deepEqual(e.visible(BUYER),['0107pm','0110pm','0119pm','1222pm']);
  assert.deepEqual(e.visible(ADMIN),['0107pm','0110pm','0119pm','1222pm']);
  assert.deepEqual(e.visible(OTHER),['0119pm','1222pm']);
  assert.deepEqual(e.visible(''),['0119pm','1222pm']);
  assert.deepEqual(e.visible(undefined),['0119pm','1222pm']);
  assert.deepEqual(JSON.parse(JSON.stringify(e.ctx.earlyVoteUids_())),[BUYER]);
});
test('12/25 18:00以降は先行の特別扱いが終わる',()=>{
  const e=env({now:T('2026-12-25T18:00:00+09:00')});
  assert.deepEqual(e.visible(BUYER),['0119pm','1222pm']);
});
test('次回公開日時と対象月',()=>{
  const e=env({now:T('2026-12-12T10:00:00+09:00')}),c=e.ctx;
  assert.equal(c.nextVoteReleaseAt_(T('2026-12-12T10:00:00+09:00')),'2026-12-25T18:00:00+09:00');
  assert.equal(c.nextVoteReleaseAt_(T('2026-12-25T17:59:00+09:00')),'2026-12-25T18:00:00+09:00');
  assert.equal(c.nextVoteReleaseAt_(T('2026-12-25T18:00:00+09:00')),'2027-01-25T18:00:00+09:00');
  assert.equal(c.nextVoteReleaseAt_(T('2027-12-26T00:00:00+09:00')),'2028-01-25T18:00:00+09:00');
  assert.equal(c.voteReleaseTargetMonth_('2026-12-25T18:00:00+09:00'),'2027-01');
  assert.equal(c.voteReleaseTargetMonth_('2027-01-25T18:00:00+09:00'),'2027-02');
});
test('25日18:00前は何もせず、18:00以降に翌月分だけ公開して案内・翌月予約',()=>{
  const e=env({now:T('2026-12-12T10:00:00+09:00')});
  const inst=e.ctx.installMonthlyVoteRelease();assert.equal(inst.nextReleaseAt,'2026-12-25T18:00:00+09:00');
  e.setNow(T('2026-12-25T17:59:00+09:00'));e.ctx.runMonthlyVoteRelease();assert.deepEqual(e.sheetWrites,[]);
  e.setNow(T('2026-12-25T18:00:30+09:00'));const r=e.ctx.runMonthlyVoteRelease();
  assert.deepEqual([...r.opened],['0107pm','0110pm']);
  assert.deepEqual(e.sheetWrites,['F3','F4']);  // 空行を挟んでも行番号がずれない
  assert.equal(e.rows[3][5],false);assert.equal(e.rows[6][5],false); // 2月は触らない
  assert.equal(e.props.VOTE_RELEASE_NEXT,'2027-01-25T18:00:00+09:00');
  e.setNow(T('2026-12-25T18:02:00+09:00'));e.ctx.dispatchVoteMulticast();
  assert.equal(e.sent.length,1);assert.deepEqual([...e.sent[0].to],[BUYER,OTHER,ADMIN]);
  assert.match(e.sent[0].messages[0].text,/^【1月練習日の参加投票スタート🏀】/);
  // 二重実行しても再公開・再送しない
  e.props.VOTE_RELEASE_NEXT='2026-12-25T18:00:00+09:00';e.ctx.runMonthlyVoteRelease();e.ctx.dispatchVoteMulticast();
  assert.equal(e.sent.length,1);assert.deepEqual(e.sheetWrites,['F3','F4']);
});
test('公開する練習日が0件の月は案内を送らない',()=>{
  const e=env({now:T('2027-01-25T18:00:30+09:00')});
  e.props.VOTE_RELEASE_NEXT='2027-01-25T18:00:00+09:00';
  e.rows[6][5]=true;const r=e.ctx.runMonthlyVoteRelease();
  assert.equal(r.broadcast,'skipped');e.setNow(T('2027-01-25T18:05:00+09:00'));e.ctx.dispatchVoteMulticast();assert.equal(e.sent.length,0);
});
test('先行案内は20:00前に送らず、購入者（配信除外後）だけに1回',()=>{
  const e=env({now:T('2026-12-12T12:00:00+09:00')});
  const s=e.ctx.scheduleEarlyVoteBroadcast();assert.equal(s.state,'scheduled');assert.equal(s.targetCount,1);
  assert.equal(e.triggers.length,1);assert.equal(e.triggers[0].at,T('2026-12-12T20:00:00+09:00'));
  e.ctx.dispatchVoteMulticast();assert.equal(e.sent.length,0); // 早期送信しない
  e.setNow(T('2026-12-12T20:00:10+09:00'));e.ctx.dispatchVoteMulticast();
  assert.equal(e.sent.length,1);assert.deepEqual([...e.sent[0].to],[BUYER]);
  assert.match(e.sent[0].messages[0].text,/よろしくお願いします！$/);
  assert.doesNotMatch(e.sent[0].messages[0].text,/12\/21/);
  e.ctx.dispatchVoteMulticast();assert.equal(e.sent.length,1);
  assert.equal(e.ctx.getEarlyVoteBroadcastStatus().state,'accepted');
  assert.equal(e.ctx.scheduleEarlyVoteBroadcast().state,'accepted'); // 再予約しない
});
test('先行案内は20:30を過ぎたら送らない',()=>{
  const e=env({now:T('2026-12-12T12:00:00+09:00')});e.ctx.scheduleEarlyVoteBroadcast();
  e.setNow(T('2026-12-12T20:31:00+09:00'));e.ctx.dispatchVoteMulticast();
  assert.equal(e.sent.length,0);assert.equal(e.ctx.getEarlyVoteBroadcastStatus().state,'expired');
});

test('本人テスト：有効化した本人だけ20時前から見られ、12/25 18時で終わる',()=>{
  const e=env({now:T('2026-12-12T10:50:00+09:00')}),OWNER='U43cf9c2d622e29c52815c3a96431cd16';
  assert.deepEqual(e.visible(OWNER),['0119pm','1222pm']);
  e.ctx.enableEarlyVoteTestForOwner();
  assert.deepEqual(e.visible(OWNER),['0107pm','0110pm','0119pm','1222pm']);
  assert.deepEqual(e.visible(BUYER),['0119pm','1222pm']);
  e.setNow(T('2026-12-25T18:00:00+09:00'));assert.deepEqual(e.visible(OWNER),['0119pm','1222pm']);
});
test('本人テスト送信は本人1人だけ',()=>{
  const e=env({now:T('2026-12-12T10:50:00+09:00')});e.ctx.sendEarlyVoteTestToOwner();
  assert.equal(e.sent.length,1);assert.deepEqual([...e.sent[0].to],['U43cf9c2d622e29c52815c3a96431cd16']);
  assert.equal(e.triggers.length,0);
});
