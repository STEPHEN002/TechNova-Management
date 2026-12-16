const $ = id => document.getElementById(id);
let cart = [];
const user = 'Attendant';
const now = () => new Date().toTimeString().slice(0, 5);
function catalogue() {
  const queued = DB.get('queue');
  // Stock shown = Sheet quantity, adjusted by records not yet synced
  const change = id => sum(queued.filter(q => q.table === 'stockPurchases' && q.record.productId === id), q => q.record.qty)
    - sum(queued.filter(q => q.table === 'saleItems' && q.record.itemId === id), q => q.record.qty);
  return [
    ...DB.get('products').filter(p => p.name).map(p => ({ type: 'product', id: p.id, name: p.name, price: Number(p.sellPrice), stock: Number(p.quantity) + change(p.id) })),
    ...DB.get('services').filter(s => s.name && Number(s.price)).map(s => ({ type: 'service', id: s.id, name: s.name, price: Number(s.price) }))
  ];
}
function fill(select, rows, label) {
  const old = select.value;
  select.replaceChildren(new Option('Choose…', ''), ...rows.map(r => new Option(label(r), r.id)));
  select.value = old;
}
const totals = () => Math.max(0, sum(cart, c => c.price * c.qty) - Number($('discount').value));
function render() {
  const all = catalogue();
  fill($('item'), all, r => `${r.name} (${ugx(r.price)}${r.type === 'product' ? ', ' + r.stock + ' left' : ''})`);
  fill($('product'), all.filter(r => r.type === 'product'), r => r.name);
  $('cart').replaceChildren(...cart.map((c, i) => {
    const tr = document.createElement('tr');
    [c.name, c.qty + ' × ' + ugx(c.price), ugx(c.qty * c.price)].forEach(t => tr.insertCell().textContent = t);
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Remove' });
    b.onclick = () => { cart.splice(i, 1); render(); };
    tr.insertCell().append(b);
    return tr;
  }));
  $('total').textContent = 'Total: ' + ugx(totals());
  renderDebts();
}
$('addForm').onsubmit = e => {
  e.preventDefault();
  const r = catalogue().find(x => x.id === $('item').value), qty = Number($('qty').value);
  const inCart = sum(cart.filter(c => c.id === r.id), c => c.qty);
  if (r.type === 'product' && qty + inCart > r.stock) return alert('Not enough stock.');
  cart.push({ ...r, qty }); render();
};
$('discount').oninput = render;
$('saleForm').onsubmit = e => {
  e.preventDefault();
  if (!cart.length) return alert('Add at least one item.');
  const total = totals(), tendered = Number($('paid').value), paid = Math.min(tendered, total);
  if (paid < total && !$('customer').value.trim()) return alert('Enter the customer name and phone so the balance can be traced.');
  const sale = DB.save('sales', { date: day(), time: now(), receiptNo: 'R' + Date.now().toString(36).toUpperCase(), customer: $('customer').value,
    total, discount: Number($('discount').value), paid, balance: total - paid, method: $('method').value, user });
  cart.forEach(c => DB.save('saleItems', { saleId: sale.id, date: sale.date, type: c.type, itemId: c.id, name: c.name, qty: c.qty, price: c.price }));
  $('receipt').textContent = ['TECHNOVA COMPUTER CENTRE', 'Bweyale, Uganda', `Receipt ${sale.receiptNo}`, `${sale.date} ${sale.time}`, '',
    ...cart.map(c => `${c.name}  ${c.qty} x ${ugx(c.price)} = ${ugx(c.qty * c.price)}`), '',
    `Discount: ${ugx(sale.discount)}`, `Total: ${ugx(total)}`, `Paid: ${ugx(paid)}`, `Change: ${ugx(tendered - paid)}`,
    `Balance: ${ugx(sale.balance)}`, `Method: ${sale.method}`, '', 'Thank you for your business!'].join('\n');
  cart = []; e.target.reset(); render(); window.print(); sync();
};
$('expForm').onsubmit = e => {
  e.preventDefault();
  DB.save('expenses', { date: day(), description: $('desc').value, category: $('cat').value, amount: Number($('amount').value), method: 'Cash', user });
  e.target.reset(); alert('Expense saved.'); sync();
};
$('stockForm').onsubmit = e => {
  e.preventDefault();
  DB.save('stockPurchases', { date: day(), productId: $('product').value, qty: Number($('received').value) });
  e.target.reset(); alert('Stock saved.'); sync();
};
function renderDebts() {
  const q = DB.get('queue');
  const paidLater = id => sum(q.filter(x => x.table === 'payments' && x.record.saleId === id), x => x.record.amount);
  const list = new Map(DB.get('debts').map(d => [d.id, d]));
  q.filter(x => x.table === 'sales' && x.record.balance > 0).forEach(x => list.set(x.record.id, x.record));
  const rows = [...list.values()].map(d => ({ ...d, left: d.balance - paidLater(d.id) })).filter(d => d.left > 0);
  $('debtTitle').textContent = `Unpaid balances (${rows.length})`;
  $('debts').replaceChildren(...(rows.length ? rows : [null]).map(d => {
    const div = document.createElement('div'); div.className = 'debt';
    if (!d) { div.textContent = 'No unpaid balances.'; return div; }
    div.append(Object.assign(document.createElement('span'), { textContent: `${d.customer || '(no name)'}, ${d.date}: owes ${ugx(d.left)}` }));
    const amt = Object.assign(document.createElement('input'), { type: 'number', min: 1, max: d.left, placeholder: 'Amount paid' });
    const btn = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Record payment' });
    btn.onclick = () => {
      const a = Math.min(Number(amt.value), d.left);
      if (!(a > 0)) return alert('Enter the amount paid.');
      DB.save('payments', { date: day(), saleId: d.id, amount: a, method: 'Cash', user }); sync();
    };
    div.append(amt, btn); return div;
  }));
}
$('admin').onclick = () => { location.href = 'admin.html'; };
$('signout').onclick = () => {
  const n = DB.get('queue').length;
  if (n && !confirm(n + ' records have not synced yet and will be lost. Sign out anyway?')) return;
  localStorage.clear(); location.reload();
};
$('loginDlg').addEventListener('cancel', e => e.preventDefault());
$('loginForm').onsubmit = async e => {
  e.preventDefault();
  DB.set('config', { key: $('pass').value });
  try { await call({ action: 'verify' }); $('loginDlg').close(); sync(); }
  catch (err) { DB.set('config', {}); $('loginMsg').textContent = navigator.onLine ? err.message : 'Connect to the internet to sign in.'; }
};
window.addEventListener('tn-change', render);
sessionStorage.removeItem('tn_admin');
render();
if (DB.get('config', {}).key) sync(); else $('loginDlg').showModal();
