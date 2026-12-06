const eventEntry = /^\/operations\/events\/?(?:[?#]|$)/;
const opsEntry = /^\/operations(?:\/v2)?\/?(?:[?#]|$)/;

export function onRequestGet({request, next}) {
  const url = new URL(request.url);
  const state = url.searchParams.get('liff.state') || '';
  if (url.pathname !== '/') return next();
  const title=opsEntry.test(state)?'管理ページ':eventEntry.test(state)?'イベント参加申込':'';
  if (!title) return next();

  // LIFF first initializes at the configured endpoint. Leave the URL and
  // credentials untouched so the SDK can complete its secondary redirect.
  return new Response(`<!doctype html>
<html lang="ja">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>${title}｜p.b.q</title>
<link rel="preconnect" href="https://static.line-scdn.net" crossorigin>
<link rel="preconnect" href="https://script.google.com" crossorigin>
<style>
body{margin:0;background:#f6f4f0;color:#211c20;font:16px/1.65 system-ui,sans-serif}
main{max-width:620px;margin:auto;padding:24px 16px}
h1{margin:0;font-size:25px}
</style>
<main>
<h1>${title}</h1>
<p id="loading" role="status">LINEでページを開いています…</p>
</main>
<script src="https://static.line-scdn.net/liff/edge/2/sdk.js"></script>
<script>
Promise.resolve()
  .then(() => liff.init({liffId:'2011314745-16BXRKX0'}))
  .catch(() => {
    document.querySelector('#loading').textContent='ページを開けませんでした。公式LINEのメニューから開き直してください。';
  });
</script>
</html>`, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'Referrer-Policy': 'no-referrer'
    }
  });
}
