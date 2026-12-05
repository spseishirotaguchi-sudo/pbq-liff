const pbqPlayerJourney = (() => {
  const MAX_LEVEL = 30;
  const FINAL_TITLE = '「p.b.q レジェンド」の称号';
const esc = value => String(value ?? '').replace(/[&<>"']/g,char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);

function playerCard(level, points) {
  const grade = Math.min(6,Math.floor(level/5));
  return '<section class="level-card" data-grade="'+grade+'"><div class="court" aria-hidden="true"></div><div class="card-head"><span class="mark">p.b.q</span><small>PLAYER CARD</small></div>'+
    '<div class="lv">Lv.<strong>'+level+'</strong></div>'+
    (Number.isFinite(points)?'<p class="card-points">現在のポイント <strong>'+points.toLocaleString('ja-JP')+'</strong> pt</p>':'')+
    (level===MAX_LEVEL?'<span class="tag">p.b.q レジェンド　殿堂入り</span>':'')+'</section>';
}
function rewardLabel(level, gift) {
  return level === 10 ? 'イベント参加費1,000円割引券（1回分）' : gift;
}

function rewardJourney(level, gifts, selectedStage, delivered = new Set()){
  gifts = gifts.map(([target,gift])=>[target,rewardLabel(target,gift)]);
  const reached = gifts.findLast(([target])=>target<=level);
  const next = gifts.find(([target])=>target>level);
  const standing = reached?.[0] ?? 1;
  const walker = '<span class="walker" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>';
  const fullGifts = gifts.map(([target,gift])=>[target,target===30?FINAL_TITLE+'＋'+gift:gift]);
  const steps = [[1,'スタート'],...fullGifts];
  return '<section class="panel card-opts" aria-labelledby="journey-title"><div class="journey-head">'+
    '<h3 id="journey-title" class="panel-title">特典へのステップ</h3><p class="journey-status">'+
    (reached?'Lv.'+reached[0]+' 達成！':'現在 Lv.'+level+' ・スタート')+'</p><p class="journey-next">'+
    (next?'次の特典は Lv.'+next[0]:'Lv.30までの特典をすべて達成')+'</p></div>'+
    '<ol class="stairs" aria-label="レベルと特典の到達状況">'+steps.map(([target,gift],index)=>{
      const active=target===standing;
      const status=active?'現在の段':target<=level?'達成済み':target===next?.[0]?'次の特典':'未到達';
      const stepClass=active?'current':target<=level?'done':target===next?.[0]?'next':'';
      return '<li class="'+(active?'active':'')+'" '+(active?'aria-current="step"':'')+'><button type="button" data-stage="'+target+'" aria-pressed="'+(selectedStage===target)+'" aria-label="Lv.'+target+' '+esc(gift)+' '+status+'">'+
        '<span class="stair-step '+stepClass+'" style="--rise:'+index+'" aria-hidden="true">'+(target===30?'<span class="flag"></span>':'')+
        (active?walker:target<=level&&target>1?'<span class="stage-check">✓</span>':'')+'</span><span class="stair-level" aria-hidden="true">'+
        (target===1?'開始':'Lv.'+target)+'</span></button></li>';
    }).join('')+'</ol><div class="reward-guide"><h4>特典一覧（全6件）</h4><ol>'+gifts.map(([target,gift])=>{
      const achieved=target<=level;
      const upcoming=target===next?.[0];
      const selected=target===selectedStage;
      const style=(achieved?'reached':upcoming?'next-reward':'')+(selected?' selected-reward':'');
      const phrases=target===30?[FINAL_TITLE,'＋'+gift]:target===10?['イベント参加費','1,000円割引券','（1回分）']:[gift];
      const label=phrases.map(phrase=>'<span class="reward-phrase">'+esc(phrase)+'</span>').join('<wbr>');
      return '<li class="'+style+'" data-reward-level="'+target+'"><strong>Lv.'+target+'</strong><span class="reward-name">'+label+'</span>'+
        (achieved?'<span class="reward-tag">'+(delivered.has(target)?'受け取り済み':'✓ 達成')+'</span>':upcoming?'<span class="reward-tag">次の特典</span>':'')+'</li>';
    }).join('')+'</ol></div></section>';
}

return {playerCard,rewardJourney,rewardLabel};
})();
