const SCHEDULE_API = 'https://script.google.com/macros/s/AKfycbwFleZTrYMBT1ih-WcEpUvVc59dq8e2Bz5M1iLdVBoBB84FP_P--JQm55u2wytCww5-Kg/exec';

export async function onRequestGet({request, waitUntil}) {
  const url = new URL(request.url);
  const month = url.searchParams.get('month');
  if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month || ''))
    return Response.json({ok:false}, {status:400});
  const cacheKey = new Request(url.origin+'/api/schedule?month='+month);
  const hit = await caches.default.match(cacheKey);
  if (hit) return hit;
  try {
    const upstream = await fetch(SCHEDULE_API+'?action=schedule&month='+month+'&prefetch=1', {
      signal: AbortSignal.timeout(6000),
    });
    if (!upstream.ok) throw new Error('Schedule unavailable');
    const data = await upstream.json();
    if (data.ok!==true || data.month!==month || !Array.isArray(data.items))
      throw new Error('Unexpected schedule response');
    const response = Response.json(data, {headers:{'Cache-Control':'public, max-age=30'}});
    waitUntil(caches.default.put(cacheKey,response.clone()));
    return response;
  } catch {
    return Response.json({ok:false}, {status:502});
  }
}
