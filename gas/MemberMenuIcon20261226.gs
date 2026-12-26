/**
 * メンバー用リッチメニューの「自分のLv.を確認する」アイコンだけを差し替える（2026-12-26）。
 * タップ範囲とリンクは今のメンバー用メニューをそのまま複製し、画像だけを新しくする。
 * 1) pbqMemberMenuIconPreview で確認 → 2) pbqMemberMenuIconApply で差し替え。
 * 戻したいときは pbqMemberMenuIconRollback。
 */
const PBQ_MEMBER_MENU_ICON_IMAGE = 'https://pbq-liff.pages.dev/richmenu_member_v11.png';
const PBQ_MEMBER_MENU_ICON_KEY = 'PBQ_MEMBER_MENU_ICON_20261226';

function pbqMemberMenuIconState_() {
  const props = props_();
  const line = (path,method,payload) => pbqOwnerMenuRequest_('api.line.me',path,method,
    payload === undefined ? undefined : JSON.stringify(payload),'application/json');
  const journal = JSON.parse(props.getProperty(PBQ_MEMBER_MENU_ICON_KEY) || 'null') ||
    {from:props.getProperty('RICHMENU_MEMBER'),retryKey:Utilities.getUuid()};
  if (!journal.from || [props.getProperty('RICHMENU_TRIAL'),props.getProperty('RICHMENU_LOCKED'),
      props.getProperty('PBQ_OPERATIONS_MENU_ID')].includes(journal.from))
    throw new Error('メンバー用メニューを特定できません。');
  const current = line('/v2/bot/richmenu/'+journal.from,'get');
  if (current.areas.length !== 6 || !current.areas.some(area => /\/operations\/member\/?$/.test(area.action?.uri || '')))
    throw new Error('今のメンバー用メニューの形が想定と違います。差し替えを止めました。');
  return {props,line,journal,current};
}

function pbqMemberMenuIconPreview() {
  pbqOpsRequireOwner_();
  const {journal,current} = pbqMemberMenuIconState_();
  const image = UrlFetchApp.fetch(PBQ_MEMBER_MENU_ICON_IMAGE,{muteHttpExceptions:true});
  console.log(JSON.stringify({menu:current.name,buttons:current.areas.length,
    labels:current.areas.map(area => area.action.label),imageHttp:image.getResponseCode(),
    imageType:image.getHeaders()['Content-Type'],imageBytes:image.getContent().length,alreadyApplied:!!journal.done}));
}

function pbqMemberMenuIconApply() {
  pbqOpsRequireOwner_();
  const {props,line,journal,current} = pbqMemberMenuIconState_();
  if (journal.done) { console.log('差し替え済みです。'); return; }
  if (!journal.to) {
    const image = UrlFetchApp.fetch(PBQ_MEMBER_MENU_ICON_IMAGE,{muteHttpExceptions:true});
    const bytes = image.getContent();
    if (image.getResponseCode() !== 200 || !/image\/png/.test(image.getHeaders()['Content-Type'] || '') || bytes.length > 1000000)
      throw new Error('新しいメニュー画像を取得できません。');
    const body = {size:current.size,selected:current.selected,name:'p.b.q メンバー 20261226',
      chatBarText:current.chatBarText,areas:current.areas};
    line('/v2/bot/richmenu/validate','post',body);
    const id = line('/v2/bot/richmenu','post',body).richMenuId;
    pbqOwnerMenuRequest_('api-data.line.me','/v2/bot/richmenu/'+id+'/content','post',bytes,'image/png');
    journal.to = id;
    props.setProperty(PBQ_MEMBER_MENU_ICON_KEY,JSON.stringify(journal));
  }
  pbqMemberMenuIconLink_(props,line,journal,journal.from,journal.to);
  journal.done = true;
  props.setProperty(PBQ_MEMBER_MENU_ICON_KEY,JSON.stringify(journal));
  props.setProperty('RICHMENU_MEMBER',journal.to);
  console.log(JSON.stringify({memberMenuIcon:'succeeded',from:journal.from,to:journal.to}));
}

function pbqMemberMenuIconRollback() {
  pbqOpsRequireOwner_();
  const props = props_();
  const journal = JSON.parse(props.getProperty(PBQ_MEMBER_MENU_ICON_KEY) || 'null');
  if (!journal?.done) throw new Error('戻す対象がありません。');
  const line = (path,method,payload) => pbqOwnerMenuRequest_('api.line.me',path,method,
    payload === undefined ? undefined : JSON.stringify(payload),'application/json');
  pbqMemberMenuIconLink_(props,line,{retryKey:Utilities.getUuid()},journal.to,journal.from);
  props.setProperty('RICHMENU_MEMBER',journal.from);
  props.deleteProperty(PBQ_MEMBER_MENU_ICON_KEY);
  console.log('前のメンバー用メニューに戻しました。');
}

function pbqMemberMenuIconLink_(props,line,journal,from,to) {
  const token = props.getProperty('LINE_CHANNEL_ACCESS_TOKEN');
  const defaultCheck = UrlFetchApp.fetch('https://api.line.me/v2/bot/user/all/richmenu',
    {headers:{Authorization:'Bearer '+token},muteHttpExceptions:true});
  if (![200,404].includes(defaultCheck.getResponseCode()) ||
      (defaultCheck.getResponseCode() === 200 && JSON.parse(defaultCheck.getContentText()).richMenuId === from))
    throw new Error('全体の既定メニューと対象が重なっています。');
  const payload = {operations:[{type:'link',from,to}],resumeRequestKey:journal.retryKey};
  line('/v2/bot/richmenu/validate/batch','post',payload);
  const response = UrlFetchApp.fetch('https://api.line.me/v2/bot/richmenu/batch',{method:'post',contentType:'application/json',
    headers:{Authorization:'Bearer '+token},payload:JSON.stringify(payload),muteHttpExceptions:true});
  if (response.getResponseCode() !== 202) throw new Error('メンバーへの割当を受理できません。HTTP '+response.getResponseCode());
  const headers = response.getAllHeaders();
  const requestId = String(headers[Object.keys(headers).find(k => k.toLowerCase() === 'x-line-request-id')] || '');
  let phase;
  for (let i = 0; i < 15; i++) {
    phase = line('/v2/bot/richmenu/progress/batch?requestId='+encodeURIComponent(requestId),'get').phase;
    if (phase !== 'ongoing') break;
    Utilities.sleep(1000);
  }
  if (phase !== 'succeeded') throw new Error('割当状況 '+phase+'。数分おいてもう一度実行してください。');
  for (const alias of line('/v2/bot/richmenu/alias/list','get').aliases || []) {
    if (alias.richMenuId === from) line('/v2/bot/richmenu/alias/'+alias.richMenuAliasId,'post',{richMenuId:to});
  }
}
