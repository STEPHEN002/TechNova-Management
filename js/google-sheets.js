const TABLES = ['products','stockPurchases','stockMovements','services','sales','saleItems','expenses','losses','suppliers','customers','feedback','dailyReports','activityLogs','payments'];
let busy = false;
function setStatus(text) {
  const el = document.getElementById('status');
  if (!el) return;
  el.textContent = text; el.className = 'badge ' + text.split(' ')[0];
}
async function call(body) {
  const res = await fetch(WEB_APP_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain' },
    body: JSON.stringify({ ...body, key: DB.get('config', {}).key, admin: sessionStorage.getItem('tn_admin') }) });
  const out = await res.json();
  if (!out.ok) throw new Error(out.error);
  return out;
}
async function sync() {
  if (busy) return;
  if (!DB.get('config', {}).key && !sessionStorage.getItem('tn_admin')) return;
  if (!navigator.onLine) return setStatus('Offline');
  busy = true; setStatus('Synchronizing');
  try {
    const sent = DB.get('queue').slice(0, 200);
    if (sent.length) {
      await call({ action: 'push', items: sent });
      const done = new Set(sent.map(q => JSON.stringify(q)));
      DB.set('queue', DB.get('queue').filter(q => !done.has(JSON.stringify(q))));
    }
    const { data } = await call({ action: 'pull' });
    const pending = DB.get('queue');
    TABLES.forEach(t => {
      if (!data[t]) return; // attendants only receive products and services
      const map = new Map(data[t].map(r => [r.id, r]));
      pending.filter(q => q.table === t).forEach(q => map.set(q.record.id, q.record));
      DB.set(t, [...map.values()]);
    });
    if (data.debts) DB.set('debts', data.debts);
    setStatus('Synced');
    window.dispatchEvent(new Event('tn-change'));
  } catch (e) {
    console.error(e); setStatus('Synchronization failed: ' + e.message);
    if (/Wrong password/.test(e.message)) { DB.set('config', {}); location.reload(); }
    if (/Wrong code/.test(e.message)) { sessionStorage.removeItem('tn_admin'); location.href = 'admin.html'; }
  } finally { busy = false; }
}
window.addEventListener('online', sync);
window.addEventListener('offline', () => setStatus('Offline'));
setInterval(sync, 60000); // automatic retry
document.getElementById('sync')?.addEventListener('click', sync);
