/** 参加投票の公開管理（2026-12-12 本人承認）。
 *  1) 今回だけ：Tシャツ購入者に 2027年1月分を先行公開（12/12 20:00〜12/25 18:00）＋購入者だけに案内を1通。
 *  2) 毎月25日18:00：翌月分の練習日を一斉公開し、メンバー・準メンバーへ案内を1通。
 *  practicesのF列（表示）は変えずに先行分を見せ、一般公開時にF列をTRUEにする。 */
var VOTE_RELEASE_VERSION = 'vote-release-20261212';

var EARLY_VOTE = {
  month: '2027-01',
  opensAt: '2026-12-12T20:00:00+09:00',
  closesAt: '2026-12-25T18:00:00+09:00',
  formSheetId: '1FYq8H6FHHG-TyoD7k1PS7ZrTsyT9SR8q1w-ipZpHt8w',
  uidHeader: 'LINEユーザーID',   // 列は見出し名で探す（並べ替えても動く）
  statusHeader: '照合状況'       // 「対象外」で始まる行は除く
};
var EARLY_VOTE_TEXT = "【Tシャツ購入者限定🏀1月練習日の先行投票】\nお疲れさまです！\nチームTシャツを注文してくれて、本当にありがとうございます！🙇\n\n感謝の気持ちを込めて、購入してくれたみなさんだけ、1月の練習日の参加投票を一足先に開けました！\nメニューの「参加投票」から、参加したい日を選んでください！\n\n一般公開は12月25日（金）18時です。\nそれまでに投票してもらえれば、先に参加枠を確保できます🔥\n\nよろしくお願いします！";

function monthlyVoteReleaseText_(monthNum) {
  return '【' + monthNum + '月練習日の参加投票スタート🏀】\nお疲れさまです！\n' + monthNum +
    '月の練習日の参加投票を受付開始しました！\nメニューの「参加投票」から、参加したい日を選んでください！\n\n参加お待ちしてます！🔥';
}

/* ---------- 先行投票の判定 ---------- */

function earlyVoteWindowOpen_(nowMs) {
  var now = nowMs || Date.now();
  return now >= Date.parse(EARLY_VOTE.opensAt) && now < Date.parse(EARLY_VOTE.closesAt);
}

/** 購入者のLINEユーザーID（重複・形式不正・対象外を除く）。5分キャッシュ。 */
function earlyVoteUids_() {
  var cache = CacheService.getScriptCache(), hit = cache.get('early_vote_uids');
  if (hit) return JSON.parse(hit);
  var sh = SpreadsheetApp.openById(EARLY_VOTE.formSheetId).getSheets()[0];
  var values = sh.getDataRange().getValues(), head = values.shift().map(function(h) { return String(h).trim(); });
  var ui = head.indexOf(EARLY_VOTE.uidHeader), si = head.indexOf(EARLY_VOTE.statusHeader), seen = {}, out = [];
  if (ui < 0) throw new Error('Tシャツ回答シートに「' + EARLY_VOTE.uidHeader + '」列が見つかりません。');
  values.forEach(function(r) {
    var uid = String(r[ui] || '').trim(), status = si >= 0 ? String(r[si] || '') : '';
    if (!/^U[0-9a-f]{32}$/.test(uid) || status.indexOf('対象外') === 0 || seen[uid]) return;
    seen[uid] = true; out.push(uid);
  });
  cache.put('early_vote_uids', JSON.stringify(out), 300);
  return out;
}

/** 本人テスト用（12/12 本人依頼）：このIDだけ先行開始前から先行分を見られる。 */
var EARLY_VOTE_OWNER_UID = 'U43cf9c2d622e29c52815c3a96431cd16';
function earlyVoteTestUids_() {
  try { return JSON.parse(props_().getProperty('EARLY_VOTE_TEST_UIDS') || '[]'); } catch (e) { return []; }
}
function enableEarlyVoteTestForOwner() {
  assertBroadcastOperator_();
  props_().setProperty('EARLY_VOTE_TEST_UIDS', JSON.stringify([EARLY_VOTE_OWNER_UID]));
  Logger.log('先行投票テストを有効化（本人のみ）'); return earlyVoteTestUids_().length;
}
function disableEarlyVoteTest() { assertBroadcastOperator_(); props_().deleteProperty('EARLY_VOTE_TEST_UIDS'); return 0; }
/** 先行案内と同じ本文を本人だけに今すぐ1通送る。購入者向けの20時の予約には影響しない。 */
function sendEarlyVoteTestToOwner() {
  assertBroadcastOperator_();
  var res = mediaLineRequest_('multicast', {to: [EARLY_VOTE_OWNER_UID], messages: [{type: 'text', text: EARLY_VOTE_TEXT}]}, Utilities.getUuid());
  var r = {httpCode: res.getResponseCode(), to: 1}; Logger.log(JSON.stringify(r)); return r;
}

/** F列が非表示でも、先行期間中の対象月・開催予定の行を購入者（と運営）にだけ見せる。 */
function earlyVoteAllows_(uid, monthKey, row, nowMs) {
  if (!uid || monthKey !== EARLY_VOTE.month) return false;
  var now = nowMs || Date.now();
  var tester = now < Date.parse(EARLY_VOTE.closesAt) && earlyVoteTestUids_().indexOf(uid) >= 0;
  if (!tester && !earlyVoteWindowOpen_(now)) return false;
  if (scheduleTrue_(row[5]) || practiceIsCancelled_(row[11])) return false;
  if (tester || isAdmin_(uid)) return true;
  try { return earlyVoteUids_().indexOf(uid) >= 0; }
  catch (err) { console.warn('early_vote_list_unavailable'); return false; }  // 名簿が読めなくても通常の投票は止めない
}

/* ---------- 毎月25日18:00の一般公開 ---------- */

var VOTE_RELEASE_HANDLER = 'runMonthlyVoteRelease';

function vrJstParts_(ms) {
  var s = Utilities.formatDate(new Date(ms), 'Asia/Tokyo', 'yyyy-MM-dd-HH-mm').split('-').map(Number);
  return {y: s[0], m: s[1], d: s[2], h: s[3], min: s[4]};
}
function vrPad2_(n) { return (n < 10 ? '0' : '') + n; }
function vrReleaseIso_(y, m) { return y + '-' + vrPad2_(m) + '-25T18:00:00+09:00'; }

/** 次回（まだ来ていない）25日18:00 JST。 */
function nextVoteReleaseAt_(nowMs) {
  var p = vrJstParts_(nowMs), iso = vrReleaseIso_(p.y, p.m);
  if (nowMs >= Date.parse(iso)) { var y = p.m === 12 ? p.y + 1 : p.y, m = p.m === 12 ? 1 : p.m + 1; iso = vrReleaseIso_(y, m); }
  return iso;
}
/** 公開日時（25日18:00）→ 公開する練習の年月（翌月）。 */
function voteReleaseTargetMonth_(releaseIso) {
  var y = Number(releaseIso.slice(0, 4)), m = Number(releaseIso.slice(5, 7));
  return m === 12 ? (y + 1) + '-01' : y + '-' + vrPad2_(m + 1);
}

/** practicesの2行目以降（空行を含めて行番号を保つ）。列構成を確認する。 */
function voteReleaseSheetRows_(sh) {
  var rows = sh.getRange(1, 1, Math.max(1, sh.getLastRow()), 12).getValues(), head = rows.shift();
  if (head[0] !== 'practice_id' || ['表示（T/F）', 'visible'].indexOf(head[5]) < 0 || head[10] !== '開催年' || head[11] !== '開催状態') {
    throw new Error('practicesの列構成を確認してください。公開していません。');
  }
  return rows;
}

/** 公開対象：翌月・F列が非表示・中止でない行。 */
function voteReleaseTargets_(rows, month) {
  var out = [];
  rows.forEach(function(r, i) {
    var id = String(r[0] || '').trim();
    if (!id || scheduleTrue_(r[5]) || practiceIsCancelled_(r[11])) return;
    if (scheduleDay_(r[1], r[10]).slice(0, 7) !== month) return;
    out.push({row: i + 2, id: id});
  });
  return out;
}

function voteReleaseTriggers_() {
  return ScriptApp.getProjectTriggers().filter(function(t) { return t.getHandlerFunction() === VOTE_RELEASE_HANDLER; });
}

/** エディタから1回実行：次回の25日18:00に予約。以後は実行のたびに翌月分を自動で予約し直す。 */
function installMonthlyVoteRelease() {
  assertBroadcastOperator_();
  voteReleaseTriggers_().forEach(function(t) { ScriptApp.deleteTrigger(t); });
  var at = nextVoteReleaseAt_(Date.now());
  ScriptApp.newTrigger(VOTE_RELEASE_HANDLER).timeBased().at(new Date(at)).create();
  props_().setProperty('VOTE_RELEASE_NEXT', at);
  var r = {version: VOTE_RELEASE_VERSION, nextReleaseAt: at, targetMonth: voteReleaseTargetMonth_(at)};
  Logger.log(JSON.stringify(r)); return r;
}

/** 25日18:00のトリガー。18:00前は何もしない。同じ月は二重に公開・送信しない。 */
function runMonthlyVoteRelease() {
  var at = props_().getProperty('VOTE_RELEASE_NEXT');
  if (!at || Date.now() < Date.parse(at)) return;
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  var month = voteReleaseTargetMonth_(at), key = 'VOTE_RELEASE_DONE_' + month, result;
  try {
    if (props_().getProperty(key)) { result = JSON.parse(props_().getProperty(key)); }
    else {
      var sh = ss_().getSheetByName(SHEET_PRACTICES);
      var rows = voteReleaseSheetRows_(sh);
      var targets = voteReleaseTargets_(rows, month);
      if (targets.length) {
        sh.getRangeList(targets.map(function(t) { return 'F' + t.row; })).setValue(true);
        SpreadsheetApp.flush();
        CacheService.getScriptCache().removeAll(['practices_json', 'roster_json']);
        var after = sh.getRange(2, 6, rows.length, 1).getValues();
        if (targets.some(function(t) { return after[t.row - 2][0] !== true; })) throw new Error('翌月分の公開（F列）を確認できませんでした。');
      }
      result = {month: month, openedAt: new Date().toISOString(), opened: targets.map(function(t) { return t.id; }), broadcast: 'skipped'};
      // 1件も公開しなかった月は案内を送らない（練習日の取り込み漏れの可能性）。
      if (targets.length) {
        var monthNum = Number(month.slice(5, 7));
        try { result.broadcast = scheduleVoteMulticast_({key: 'PBQ_VOTE_RELEASE_' + month.replace('-', ''), handler: 'dispatchVoteMulticast',
          scheduledAt: at, expiresAt: new Date(Date.parse(at) + 3 * 3600 * 1000).toISOString(),
          text: monthlyVoteReleaseText_(monthNum), audience: 'member,semi', onlyUids: null, immediate: true}).state; }
        catch (err) { result.broadcast = 'error: ' + String((err && err.message) || err).slice(0, 200); }
      }
      props_().setProperty(key, JSON.stringify(result));
    }
  } finally { lock.releaseLock(); }
  // 翌月分を予約し直す（失敗しても今回の公開は完了している）。
  voteReleaseTriggers_().forEach(function(t) { ScriptApp.deleteTrigger(t); });
  var next = nextVoteReleaseAt_(Math.max(Date.now(), Date.parse(at) + 60000));
  ScriptApp.newTrigger(VOTE_RELEASE_HANDLER).timeBased().at(new Date(next)).create();
  props_().setProperty('VOTE_RELEASE_NEXT', next);
  Logger.log(JSON.stringify({result: result, next: next}));
  return result;
}

/** 読取専用の確認。公開・送信・予約はしない。 */
function previewVoteRelease() {
  assertBroadcastOperator_();
  var at = props_().getProperty('VOTE_RELEASE_NEXT') || nextVoteReleaseAt_(Date.now());
  var month = voteReleaseTargetMonth_(at), rows = voteReleaseSheetRows_(ss_().getSheetByName(SHEET_PRACTICES));
  var early = voteReleaseTargets_(rows, EARLY_VOTE.month);
  CacheService.getScriptCache().remove('early_vote_uids');
  var r = {version: VOTE_RELEASE_VERSION, nextReleaseAt: at, targetMonth: month,
    targetIds: voteReleaseTargets_(rows, month).map(function(t) { return t.id; }),
    earlyMonth: EARLY_VOTE.month, earlyWindowOpen: earlyVoteWindowOpen_(), earlyPracticeIds: early.map(function(t) { return t.id; }),
    earlyBuyerCount: earlyVoteUids_().length, installed: voteReleaseTriggers_().length > 0};
  Logger.log(JSON.stringify(r)); return r;
}

/* ---------- 購入者への先行案内（今回だけ） ---------- */

var EARLY_VOTE_JOB_KEY = 'PBQ_EARLY_VOTE_202701_BROADCAST';

function scheduleEarlyVoteBroadcast() {
  assertBroadcastOperator_();
  return scheduleVoteMulticast_({key: EARLY_VOTE_JOB_KEY, handler: 'dispatchVoteMulticast',
    scheduledAt: EARLY_VOTE.opensAt, expiresAt: '2026-12-12T20:30:00+09:00',
    text: EARLY_VOTE_TEXT, audience: 'tshirt-buyers(member,semi)', onlyUids: 'early', immediate: false});
}
function getEarlyVoteBroadcastStatus() { assertBroadcastOperator_(); return voteMulticastStatus_(EARLY_VOTE_JOB_KEY); }
function cancelEarlyVoteBroadcast() {
  assertBroadcastOperator_();
  var job = voteJobRead_(EARLY_VOTE_JOB_KEY);
  if (job && job.state !== 'accepted') { job.state = 'cancelled'; voteJobFinish_(job); }
  return voteMulticastStatus_(EARLY_VOTE_JOB_KEY);
}

/* ---------- 予約multicast（12月の配信と同じ安全策：早期送信なし・期限切れ停止・同一retry key・最大3回） ---------- */

var VOTE_JOBS_KEY = 'PBQ_VOTE_MULTICAST_JOBS';

function voteJobRead_(key) { return JSON.parse(props_().getProperty(key) || 'null'); }
function voteJobWrite_(job) {
  props_().setProperty(job.key, JSON.stringify(job));
  var list = JSON.parse(props_().getProperty(VOTE_JOBS_KEY) || '[]');
  if (list.indexOf(job.key) < 0) { list.push(job.key); props_().setProperty(VOTE_JOBS_KEY, JSON.stringify(list.slice(-24))); }
}
function voteJobTriggers_() {
  return ScriptApp.getProjectTriggers().filter(function(t) { return t.getHandlerFunction() === 'dispatchVoteMulticast'; });
}
function voteJobPending_() {
  return JSON.parse(props_().getProperty(VOTE_JOBS_KEY) || '[]').map(voteJobRead_).filter(function(j) {
    return j && ['scheduled', 'retrying', 'pending'].indexOf(j.state) >= 0;
  });
}
function voteJobFinish_(job) {
  voteJobWrite_(job);
  if (!voteJobPending_().length) voteJobTriggers_().forEach(function(t) { ScriptApp.deleteTrigger(t); });
}

function voteJobRecipients_(job) {
  var cfg = {opts: {tiers: ['member', 'semi'], practiceId: '', noEntryThisMonth: false, inactiveDays: 0}, label: job.audience,
    limit: 300, messages: [{type: 'text', text: job.text}]};
  var targets = mediaBroadcastTargets_(cfg).map(function(p) { return p.uid; });
  if (job.onlyUids === 'early') {
    CacheService.getScriptCache().remove('early_vote_uids');
    var allow = {}; earlyVoteUids_().forEach(function(u) { allow[u] = true; });
    targets = targets.filter(function(u) { return allow[u]; });
  }
  if (!targets.length) throw new Error('送信対象が0人です。');
  return {uids: targets, excluded: cfg.excludedCount || 0};
}

function scheduleVoteMulticast_(o) {
  var lock = LockService.getScriptLock(), owned = false;
  try { owned = lock.tryLock(1); } catch (e) {}
  try {
    var existing = voteJobRead_(o.key);
    if (existing) {
      if (existing.text !== o.text) throw new Error('同じ予約IDで本文が異なります。重複予約はしません。');
      return voteMulticastStatus_(o.key);
    }
    if (!o.immediate && Date.now() >= Date.parse(o.scheduledAt)) throw new Error('予約時刻を過ぎています。今すぐ送信はしません。');
    var job = {key: o.key, state: 'scheduled', scheduledAt: o.scheduledAt, expiresAt: o.expiresAt, audience: o.audience,
      onlyUids: o.onlyUids, text: o.text, retryKey: Utilities.getUuid(), attempts: 0, createdAt: new Date().toISOString()};
    var validation = mediaLineRequest_('validate/multicast', {messages: [{type: 'text', text: o.text}]});
    if (validation.getResponseCode() !== 200) throw new Error('LINEの本文形式チェックに失敗しました。予約していません。');
    var preview = voteJobRecipients_(job);
    job.previewTargetCount = preview.uids.length; job.previewExcludedCount = preview.excluded;
    job.quotaRemainingAtSchedule = checkMediaQuota_(preview.uids.length);
    voteJobWrite_(job);
    if (!voteJobTriggers_().length || o.immediate) {
      var when = o.immediate ? new Date(Date.now() + 60000) : new Date(o.scheduledAt);
      ScriptApp.newTrigger('dispatchVoteMulticast').timeBased().at(when).create();
    }
    return voteMulticastStatus_(o.key);
  } finally { if (owned) lock.releaseLock(); }
}

/** 予約時刻を過ぎたジョブを送る。手動実行でも予定時刻前は送らない。 */
function dispatchVoteMulticast() {
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  var retry = false, nextAt = null;
  try {
    voteJobPending_().forEach(function(job) {
      var due = Date.parse(job.scheduledAt);
      if (Date.now() < due) { nextAt = nextAt ? Math.min(nextAt, due) : due; return; }
      if (Date.now() > Date.parse(job.expiresAt)) { job.state = 'expired'; job.lastError = '送信期限を過ぎたため停止'; voteJobWrite_(job); return; }
      job.attempts++; delete job.lastError;
      try {
        if (!job.to) { var fresh = voteJobRecipients_(job); checkMediaQuota_(fresh.uids.length); job.to = fresh.uids; job.targetCount = fresh.uids.length; }
        job.state = 'pending'; voteJobWrite_(job);
        var res = mediaLineRequest_('multicast', {to: job.to, messages: [{type: 'text', text: job.text}]}, job.retryKey);
        var code = res.getResponseCode(), acceptedId = '', headers = res.getAllHeaders();
        Object.keys(headers).forEach(function(k) { if (k.toLowerCase() === 'x-line-accepted-request-id') acceptedId = String(headers[k]); });
        if ((code >= 200 && code < 300) || (code === 409 && acceptedId)) {
          job.state = 'accepted'; job.acceptedAt = new Date().toISOString(); job.httpCode = code; job.acceptedRequestId = acceptedId;
          delete job.to; voteJobWrite_(job); return;
        }
        job.lastError = 'LINE HTTP ' + code;
        if (code !== 429 && code < 500) { job.state = 'needs_review'; voteJobWrite_(job); return; }
      } catch (err) { job.lastError = job.lastError || String((err && err.message) || err).slice(0, 200); }
      if (job.attempts >= 3) { job.state = 'needs_review'; voteJobWrite_(job); return; }
      job.state = 'retrying'; voteJobWrite_(job); retry = true;
    });
  } finally { lock.releaseLock(); }
  voteJobTriggers_().forEach(function(t) { ScriptApp.deleteTrigger(t); });
  if (retry) ScriptApp.newTrigger('dispatchVoteMulticast').timeBased().after(60000).create();
  else if (nextAt) ScriptApp.newTrigger('dispatchVoteMulticast').timeBased().at(new Date(nextAt)).create();
}

function voteMulticastStatus_(key) {
  var job = voteJobRead_(key);
  var r = job ? {key: key, state: job.state, scheduledAt: job.scheduledAt, audience: job.audience,
    targetCount: job.targetCount || job.previewTargetCount, excludedCount: job.previewExcludedCount,
    triggerPresent: voteJobTriggers_().length > 0, attempts: job.attempts, acceptedAt: job.acceptedAt || '', lastError: job.lastError || ''} : {key: key, state: 'not_scheduled'};
  Logger.log(JSON.stringify(r)); return r;
}

/** 担当枠の受付判定。先行公開中で本人に見えている日（item.visible）は、F列がFALSEでも受付中として扱う。 */
function earlyVoteOpenPractice_(pid, item, now, rows) {
  var open = waitlistPractice_(pid, now, rows);
  if (open || !item || !item.visible || item.cancelled) return open;
  var list = (rows || practiceStatusRows_()).filter(function(r) { return String(r[0]).trim() === String(pid); });
  if (list.length !== 1) return null;
  var copy = list[0].slice(); copy[5] = true;
  return waitlistPractice_(pid, now, [copy]);
}
