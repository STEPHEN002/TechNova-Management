// Shared helpers used by every module
const DB = {
  get(k, d = []) { try { return JSON.parse(localStorage.getItem('tn_' + k)) ?? d; } catch { return d; } },
  set(k, v) { localStorage.setItem('tn_' + k, JSON.stringify(v)); },
  // Every future module saves through this, so records work offline and sync later
  save(table, record) {
    record.id = record.id || crypto.randomUUID();
    const rows = DB.get(table).filter(r => r.id !== record.id);
    DB.set(table, [...rows, record]);
    DB.set('queue', [...DB.get('queue').filter(q => q.record.id !== record.id), { table, record }]);
    window.dispatchEvent(new Event('tn-change'));
    return record;
  }
};
const ugx = n => 'UGX ' + Math.round(n || 0).toLocaleString('en-UG');
const day = (d = new Date()) => d.toLocaleDateString('en-CA'); // local YYYY-MM-DD
const sum = (rows, f) => rows.reduce((t, r) => t + Number(f(r) || 0), 0);
document.getElementById('menu')?.addEventListener('click', () => document.getElementById('side').classList.toggle('open'));
