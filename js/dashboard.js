const $ = id => document.getElementById(id);
const charts = {};
// Restocking is already counted in cost of goods sold, so leave it out of operating expenses
const STOCK_BUYS = ['Stationery restocking', 'Printing materials'];
const between = (rows, a, b) => rows.filter(r => r.date >= a && r.date <= b);
function figures(a, b) {
  const sales = between(DB.get('sales'), a, b), items = between(DB.get('saleItems'), a, b);
  const expenses = between(DB.get('expenses'), a, b);
  const revenue = sum(sales, s => s.paid) + sum(between(DB.get('payments'), a, b), p => p.amount);
  const byType = t => sum(items.filter(i => i.type === t), i => i.price * i.qty);
  const profit = revenue - sum(items, i => i.cost * i.qty) - sum(expenses.filter(e => !STOCK_BUYS.includes(e.category)), e => e.amount);
  return { sales, items, revenue, profit, service: byType('service'), goods: byType('product'),
    expense: sum(expenses, e => e.amount), loss: sum(between(DB.get('losses'), a, b), l => l.amount) };
}
function range() {
  const p = $('period').value, now = new Date();
  if (p === 'custom') return [$('from').value || '0000', $('to').value || day()];
  if (p === 'week') now.setDate(now.getDate() - 6);
  if (p === 'month') now.setDate(1);
  return [day(now), day()];
}
function draw(id, title, type, labels, sets) {
  if (!window.Chart) return;
  if (!charts[id]) {
    const box = document.createElement('div'); box.className = 'panel';
    box.innerHTML = `<h3>${title}</h3><canvas></canvas>`; $('charts').append(box);
    charts[id] = new Chart(box.querySelector('canvas'), { type, data: {} });
  }
  const colours = ['#1565d8', '#0b1f3a'];
  charts[id].data = { labels, datasets: sets.map(([label, data], i) => ({ label, data, backgroundColor: colours[i], borderColor: colours[i] })) };
  charts[id].update();
}
function bestSellers(items, type) {
  const t = {};
  items.filter(i => i.type === type).forEach(i => t[i.name] = (t[i.name] || 0) + Number(i.qty));
  return Object.entries(t).sort((a, b) => b[1] - a[1]).slice(0, 5);
}
function render() {
  const [a, b] = range(), f = figures(a, b);
  const products = DB.get('products');
  const low = products.filter(p => Number(p.quantity) <= Number(p.reorder));
  const cards = [['Total sales', ugx(sum(f.sales, s => s.total))], ['Service sales', ugx(f.service)], ['Stationery sales', ugx(f.goods)],
    ['Expenses', ugx(f.expense)], ['Net profit', ugx(f.profit)], ['Losses', ugx(f.loss)],
    ['Inventory items', products.length], ['Low-stock products', low.length], ['Customers served', f.sales.length],
    ['Outstanding (all dates)', ugx(sum(DB.get('debts'), d => d.balance))]];
  $('cards').innerHTML = cards.map(([k, v]) => `<div class="card">${k}<b>${v}</b></div>`).join('');
  $('low').replaceChildren(...(low.length ? low.map(p => `${p.name}: ${p.quantity} left`) : ['No low-stock products.'])
    .map(t => Object.assign(document.createElement('li'), { textContent: t })));

  const days = [...Array(7)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() - 6 + i); return day(d); });
  const week = days.map(d => figures(d, d));
  const months = [...Array(6)].map((_, i) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 5 + i); return day(d).slice(0, 7); });
  const monthly = months.map(m => figures(m + '-01', m + '-31'));
  const labels = days.map(d => d.slice(5));
  draw('daily', 'Daily sales, last 7 days', 'bar', labels, [['Revenue', week.map(x => x.revenue)]]);
  draw('monthly', 'Monthly sales', 'bar', months, [['Revenue', monthly.map(x => x.revenue)]]);
  draw('vs', 'Income and expenses', 'bar', months, [['Income', monthly.map(x => x.revenue)], ['Expenses', monthly.map(x => x.expense)]]);
  draw('trend', 'Net profit trend', 'line', labels, [['Net profit', week.map(x => x.profit)]]);
  const p = bestSellers(f.items, 'product'), s = bestSellers(f.items, 'service');
  draw('prod', 'Best-selling stationery', 'bar', p.map(x => x[0]), [['Quantity', p.map(x => x[1])]]);
  draw('serv', 'Most purchased services', 'bar', s.map(x => x[0]), [['Quantity', s.map(x => x[1])]]);
}
['period', 'from', 'to'].forEach(id => $(id).onchange = () => { if (id !== 'period') $('period').value = 'custom'; render(); });
window.addEventListener('tn-change', render);
render(); sync();
// Remove business data from a shared computer when the admin leaves
$('exit').onclick = () => {
  sessionStorage.removeItem('tn_admin');
  const waiting = new Set(DB.get('queue').map(q => q.record.id));
  ['sales','saleItems','expenses','losses','stockPurchases','payments','debts','stockMovements','suppliers','customers','feedback','dailyReports','activityLogs']
    .forEach(t => DB.set(t, DB.get(t).filter(r => waiting.has(r.id))));
};

// Admin view of what the attendant has entered, plus a way into the entry screen
const link = Object.assign(document.createElement('a'), { href: 'attendant.html', textContent: 'Sales and data entry' });
$('exit').before(link);
const log = Object.assign(document.createElement('section'), { className: 'panel' });
log.style.cssText = 'margin-top:12px;overflow-x:auto';
document.querySelector('main').append(log);
let shown = 10, only = 'all';
function records() {
  const [a, b] = range();
  const product = id => DB.get('products').find(p => p.id === id)?.name || id;
  const sold = id => DB.get('saleItems').filter(i => i.saleId === id).map(i => `${i.name} x${i.qty}`).join(', ');
  let rows = [
    ...between(DB.get('sales'), a, b).map(s => [s.date + ' ' + (s.time || ''), 'Sale', sold(s.id), ugx(s.total)]),
    ...between(DB.get('expenses'), a, b).map(e => [e.date, 'Expense', e.description, ugx(e.amount)]),
    ...between(DB.get('payments'), a, b).map(p => [p.date, 'Debt payment', '', ugx(p.amount)]),
    ...between(DB.get('stockPurchases'), a, b).map(p => [p.date, 'Stock received', `${product(p.productId)} x${p.qty}`, ''])
  ].sort((x, y) => y[0].localeCompare(x[0]));
  if (only === 'sales') rows = rows.filter(r => r[1] === 'Sale');
  const label = $('period').value === 'custom' ? `${a} to ${b}` : $('period').selectedOptions[0].textContent;
  log.innerHTML = `<h3>Attendant records: ${label} (${rows.length})</h3><label>Show <select id="only"><option value="all">All records</option><option value="sales">Sales only</option></select></label><table style="width:100%;text-align:left"></table>`;
  const sel = log.querySelector('#only'); sel.value = only;
  sel.onchange = () => { only = sel.value; shown = 10; records(); };
  const table = log.querySelector('table');
  [['Date', 'Type', 'Details', 'Amount'], ...rows.slice(0, shown)].forEach(r => {
    const tr = table.insertRow();
    r.forEach(v => tr.insertCell().textContent = v);
  });
  if (rows.length > shown) {
    const more = Object.assign(document.createElement('button'), { textContent: 'Show more' });
    more.onclick = () => { shown += 10; records(); };
    log.append(more);
  }
}
['period', 'from', 'to'].forEach(id => $(id).addEventListener('change', () => { shown = 10; records(); }));
window.addEventListener('tn-change', records);
records();

// Who still owes money
const owed = Object.assign(document.createElement('section'), { className: 'panel' });
owed.style.cssText = 'margin-top:12px;overflow-x:auto';
$('low').parentElement.after(owed);
function owing() {
  const rows = DB.get('debts'), wasOpen = owed.querySelector('details')?.open;
  owed.innerHTML = `<details><summary style="cursor:pointer;font-weight:700">Unpaid balances (${rows.length})</summary><table style="width:100%;text-align:left"></table></details>`;
  if (wasOpen) owed.querySelector('details').open = true;
  const t = owed.querySelector('table');
  [['Customer', 'Date of sale', 'Still owes'], ...rows.map(d => [d.customer || '(no name)', d.date, ugx(d.balance)])].forEach(r => {
    const tr = t.insertRow(); r.forEach(v => tr.insertCell().textContent = v);
  });
}
window.addEventListener('tn-change', owing);
owing();

// Admin adds a brand new product here instead of editing the Excel file
const CATS = ['Exercise books', 'Pens and pencils', 'Printing papers', 'Files and folders', 'Envelopes', 'Photocopying materials', 'Computer accessories', 'Toners and ink cartridges', 'Other stationery'];
const addBox = document.createElement('details');
addBox.className = 'panel'; addBox.style.marginTop = '12px';
addBox.innerHTML = `<summary style="cursor:pointer;font-weight:700">Add new stock item</summary>
<form style="display:flex;flex-wrap:wrap;gap:10px;margin-top:10px">
<label>Product name<input id="n_name" required></label>
<label>Category<select id="n_cat">${CATS.map(c => `<option>${c}</option>`).join('')}</select></label>
<label>Buying price (UGX)<input id="n_buy" type="number" min="0" required></label>
<label>Selling price (UGX)<input id="n_sell" type="number" min="0" required></label>
<label>Quantity in stock<input id="n_qty" type="number" min="0" required></label>
<label>Reorder level<input id="n_re" type="number" min="0" required></label>
<label>Supplier (optional)<input id="n_sup"></label>
<button>Save product</button> <span id="n_msg"></span></form>`;
log.before(addBox);
addBox.querySelector('form').onsubmit = e => {
  e.preventDefault();
  const v = id => addBox.querySelector('#' + id).value.trim();
  const name = v('n_name'), buy = Number(v('n_buy')), sell = Number(v('n_sell')), qty = Number(v('n_qty'));
  if (DB.get('products').some(p => String(p.name).toLowerCase() === name.toLowerCase()))
    return alert('This product already exists. Use Receive stock on the attendant screen to add quantity.');
  if (sell < buy && !confirm('The selling price is lower than the buying price. Save anyway?')) return;
  const next = Math.max(0, ...DB.get('products').map(p => parseInt(String(p.id).replace(/\D/g, ''), 10) || 0)) + 1;
  const id = 'P' + String(next).padStart(3, '0');
  DB.save('products', { id, name, category: v('n_cat'), buyPrice: buy, sellPrice: sell, purchased: qty, quantity: qty, reorder: Number(v('n_re')), supplier: v('n_sup'), date: day() });
  if (qty) DB.save('stockMovements', { date: day(), productId: id, type: 'Opening stock', qty, note: 'Added from admin', user: 'Admin' });
  e.target.reset();
  addBox.querySelector('#n_msg').textContent = name + ' saved as ' + id;
  sync();
};

// Admin edits products and adjusts stock
const pendingAdj = id => sum(DB.get('queue').filter(q => q.table === 'stockMovements' && q.record.type === 'Adjustment' && q.record.productId === id), q => q.record.qty);
const stockOf = p => Number(p.quantity) + pendingAdj(p.id);
const listBox = Object.assign(document.createElement('details'), { className: 'panel' });
listBox.style.cssText = 'margin-top:12px;overflow-x:auto';
addBox.before(listBox);
const editDlg = document.createElement('dialog');
editDlg.innerHTML = `<form style="display:flex;flex-direction:column;gap:8px"><h3>Edit product</h3><p id="e_stock"></p>
<label>Product name<input id="e_name" required></label>
<label>Category<select id="e_cat">${CATS.map(c => `<option>${c}</option>`).join('')}</select></label>
<label>Buying price (UGX)<input id="e_buy" type="number" min="0" required></label>
<label>Selling price (UGX)<input id="e_sell" type="number" min="0" required></label>
<label>Reorder level<input id="e_re" type="number" min="0" required></label>
<label>Supplier<input id="e_sup"></label>
<label>Add or remove stock (use a minus to remove)<input id="e_adj" type="number" placeholder="0"></label>
<label>Reason for stock change<select id="e_why"><option>Count correction</option><option>Damaged</option><option>Expired</option><option>Missing</option><option>Other</option></select></label>
<div><button>Save</button> <button type="button" id="e_cancel">Cancel</button></div></form>`;
document.body.append(editDlg);
let editing = null;
const field = id => editDlg.querySelector('#' + id);
function products() {
  const rows = DB.get('products').filter(p => p.name);
  listBox.innerHTML = `<summary style="cursor:pointer;font-weight:700">Products and stock (${rows.length})</summary><table style="width:100%;text-align:left"></table>`;
  const t = listBox.querySelector('table');
  const head = t.insertRow(); ['Product', 'Stock', 'Buy', 'Sell', ''].forEach(h => head.insertCell().textContent = h);
  rows.forEach(p => {
    const tr = t.insertRow();
    [p.name, stockOf(p), ugx(p.buyPrice), ugx(p.sellPrice)].forEach(v => tr.insertCell().textContent = v);
    const b = Object.assign(document.createElement('button'), { textContent: 'Edit' });
    b.onclick = () => {
      editing = p.id;
      field('e_stock').textContent = 'Current stock: ' + stockOf(p);
      Object.entries({ e_name: p.name, e_cat: p.category || CATS[8], e_buy: p.buyPrice, e_sell: p.sellPrice, e_re: p.reorder, e_sup: p.supplier || '', e_adj: '', e_why: 'Count correction' }).forEach(([k, v]) => field(k).value = v);
      editDlg.showModal();
    };
    tr.insertCell().append(b);
  });
}
field('e_cancel').onclick = () => editDlg.close();
editDlg.querySelector('form').onsubmit = ev => {
  ev.preventDefault();
  const p = DB.get('products').find(x => x.id === editing);
  if (!p) return;
  const name = field('e_name').value.trim(), buy = Number(field('e_buy').value), sell = Number(field('e_sell').value);
  const adj = Number(field('e_adj').value || 0), why = field('e_why').value;
  if (DB.get('products').some(x => x.id !== p.id && String(x.name).toLowerCase() === name.toLowerCase())) return alert('Another product already uses this name.');
  if (sell < buy && !confirm('The selling price is lower than the buying price. Save anyway?')) return;
  if (adj < 0 && -adj > stockOf(p)) return alert('You cannot remove more than the stock available.');
  DB.save('products', { ...p, name, category: field('e_cat').value, buyPrice: buy, sellPrice: sell, reorder: Number(field('e_re').value), supplier: field('e_sup').value.trim() });
  if (adj) {
    DB.save('stockMovements', { date: day(), productId: p.id, type: 'Adjustment', qty: adj, note: why, user: 'Admin' });
    const loss = { Damaged: 'Damaged stationery', Expired: 'Damaged stationery', Missing: 'Missing stock' }[why];
    if (adj < 0 && loss) DB.save('losses', { date: day(), category: loss, description: `${name} x${-adj} (${why})`, amount: -adj * buy, user: 'Admin' });
  }
  editDlg.close(); sync();
};
window.addEventListener('tn-change', products);
products();

document.head.append(Object.assign(document.createElement('style'), { textContent: 'details form label,dialog form label{display:flex;flex-direction:column;gap:4px;font-size:13px;font-weight:600}details form label{flex:1 1 180px}dialog form input,dialog form select{width:100%}' }));
