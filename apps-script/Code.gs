const SCHEMA = {
  products: 'id,name,category,buyPrice,sellPrice,purchased,quantity,reorder,supplier,date',
  stockPurchases: 'id,date,supplierId,productId,qty,unitCost,total,paid',
  stockMovements: 'id,date,productId,type,qty,note,user',
  services: 'id,name,cost,price',
  sales: 'id,date,time,receiptNo,customer,total,discount,paid,balance,method,user',
  saleItems: 'id,saleId,date,type,itemId,name,qty,price,cost',
  expenses: 'id,date,description,category,amount,method,user,reference',
  losses: 'id,date,category,description,amount,user',
  suppliers: 'id,name,phone,email,location,products',
  customers: 'id,name,phone',
  feedback: 'id,date,name,phone,item,rating,comment,reviewed,response',
  dailyReports: 'id,date,revenue,cogs,expenses,losses,grossProfit,netProfit',
  activityLogs: 'id,date,time,user,action',
  payments: 'id,date,saleId,amount,method,user'
};
const ATTENDANT_TABLES = ['sales', 'saleItems', 'expenses', 'stockPurchases', 'payments'];
const TZ = 'Africa/Kampala';

function setup() { Object.keys(SCHEMA).forEach(sheet); }

// Finds a tab, creating it with headings if it is missing
function sheet(name) {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    const head = SCHEMA[name].split(',');
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function tooMany(cache, name, limit) { return Number(cache.get(name) || 0) >= limit; }
function strike(cache, name) { cache.put(name, String(Number(cache.get(name) || 0) + 1), 600); }

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    const body = JSON.parse(e.postData.contents);
    const props = PropertiesService.getScriptProperties();
    const key = props.getProperty('ACCESS_KEY'), code = props.getProperty('ADMIN_CODE');
    const cache = CacheService.getScriptCache();
    let admin = false;
    if (body.admin) {
      if (tooMany(cache, 'adm', 5)) throw new Error('Too many wrong codes. Wait 10 minutes.');
      admin = body.admin === code;
      if (!admin) { strike(cache, 'adm'); throw new Error('Wrong code'); }
    } else {
      if (tooMany(cache, 'att', 10)) throw new Error('Too many wrong passwords. Wait 10 minutes.');
      if (!key || body.key !== key) { strike(cache, 'att'); throw new Error('Wrong password'); }
    }
    lock.waitLock(20000);
    if (body.action === 'push') body.items.forEach(i => upsert(i.table, i.record, admin));
    const data = {};
    if (body.action === 'pull') {
      (admin ? Object.keys(SCHEMA) : ['products', 'services']).forEach(n => data[n] = read(n));
      if (!admin) { data.products.forEach(p => delete p.buyPrice); data.services.forEach(v => delete v.cost); }
      data.debts = debts();
    }
    return json({ ok: true, data });
  } catch (err) {
    return json({ ok: false, error: err.message });
  } finally { lock.releaseLock(); }
}

// Unpaid sales, after subtracting later payments
function debts() {
  const paid = {};
  read('payments').forEach(p => paid[p.saleId] = (paid[p.saleId] || 0) + Number(p.amount));
  return read('sales').map(s => ({ id: s.id, date: s.date, customer: s.customer, balance: Number(s.balance) - (paid[s.id] || 0) }))
    .filter(d => d.balance > 0);
}

// The same id is never added twice. Attendants can add records but not change them.
function upsert(table, rec, admin) {
  if (!SCHEMA[table]) throw new Error('Table not allowed');
  if (!admin && !ATTENDANT_TABLES.includes(table)) throw new Error('Admin only');
  const sh = sheet(table);
  const at = read(table).findIndex(r => r.id === rec.id);
  if (at >= 0 && !admin) return;
  const isNew = at < 0;
  if (isNew && table === 'saleItems') {
    const item = read(rec.type === 'product' ? 'products' : 'services').find(r => r.id === rec.itemId);
    if (item) rec.cost = rec.type === 'product' ? item.buyPrice : item.cost;
    if (rec.type === 'product') addStock(rec.itemId, -rec.qty);
  }
  if (isNew && table === 'stockPurchases') addStock(rec.productId, rec.qty);
  if (isNew && table === 'payments') {
    const d = debts().find(x => x.id === rec.saleId);
    rec.amount = d ? Math.min(Number(rec.amount), d.balance) : 0;
  }
  const row = SCHEMA[table].split(',').map(h => safe(rec[h]));
  const target = isNew ? sh.getLastRow() + 1 : at + 2;
  if (target > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), 500);
  sh.getRange(target, 1, 1, row.length).setValues([row]);
}

function addStock(id, qty) {
  const at = read('products').findIndex(p => p.id === id);
  if (at < 0) return;
  const col = SCHEMA.products.split(',').indexOf('quantity') + 1;
  const cell = sheet('products').getRange(at + 2, col);
  cell.setValue(Number(cell.getValue()) + Number(qty));
}

// Blocks formula injection and keeps leading zeros in phone numbers
function safe(v) {
  if (v === undefined || v === null) return '';
  return typeof v === 'string' && /^([=+\-@]|0\d)/.test(v) ? "'" + v : v;
}

function read(name) {
  const [head, ...rows] = sheet(name).getDataRange().getValues();
  return rows.map(r => Object.fromEntries(head.map((h, i) =>
    [h, r[i] instanceof Date ? Utilities.formatDate(r[i], TZ, h === 'time' ? 'HH:mm' : 'yyyy-MM-dd') : r[i]])));
}

function json(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
function setSecrets() {
  PropertiesService.getScriptProperties().setProperties({
    ACCESS_KEY: 'TechNova',
    ADMIN_CODE: 'Stephen@002'
  });
}