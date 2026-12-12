'use strict';
/* ========= ثوابت ========= */
const KEY = 'iced_pos_v1';
const API = 'http://localhost:8000/api';
const $ = (s, e = document) => e.querySelector(s);
const egp = n => Math.round(n) + ' ج.م';
const SZ = { s: { n: 'صغير', m: .75, p: -8 }, m: { n: 'وسط', m: 1, p: 0 }, l: { n: 'كبير', m: 1.3, p: 10 } };
const MILK = { full: { n: 'لبن عادي', p: 0, m: 1 }, almond: { n: 'لبن لوز', p: 10, m: 1 }, none: { n: 'بدون لبن', p: 0, m: 0 } };
const SUG = ['بدون سكر', 'سكر خفيف', 'سكر وسط', 'سكر زيادة'];
const TOP = { car: { n: 'كراميل', p: 8 }, cho: { n: 'شوكولاتة', p: 8 }, cre: { n: 'كريمة', p: 6 } };
const CATS = { coffee: ['قهوة مثلجة', '#8a5a3c'], smooth: ['سموذي', '#e5484d'], shake: ['ميلك شيك', '#8e6bd8'], ice: ['آيس كريم', '#2a9d8f'] };
const ROLES = {
  cashier: ['كاشير', ['pos', 'orders']],
  barista: ['باريستا', ['kitchen']],
  shift: ['مدير شيفت', ['pos', 'orders', 'kitchen', 'inv']],
  manager: ['مدير / مساعد مدير', ['pos', 'orders', 'kitchen', 'inv', 'reports']],
  acc: ['محاسب', ['reports', 'inv', 'prices']],
  owner: ['المالك', ['reports']]
};
const VIEWS = { pos: 'الكاشير', kitchen: 'شاشة المطبخ', orders: 'الطلبات والمرتجعات', inv: 'المخزون', reports: 'التقارير', prices: 'الأسعار والإعدادات' };

/* ========= البيانات ========= */
const seed = () => ({
  inv: [['milk', 'لبن', 'مل', 24000, 4000, 'كرتونة', 12000], ['cup', 'أكواب', 'قطعة', 500, 100, 'علبة', 50],
    ['cof', 'بن قهوة', 'جم', 4000, 800, 'كيس', 1000], ['man', 'مانجو', 'جم', 8000, 2000, 'كرتونة', 5000],
    ['str', 'فراولة', 'جم', 6000, 2000, 'كرتونة', 5000], ['icr', 'آيس كريم', 'جم', 12000, 3000, 'علبة', 5000],
    ['car', 'صوص كراميل', 'مل', 3000, 500, 'إزازة', 1000], ['cho', 'صوص شوكولاتة', 'مل', 3000, 500, 'إزازة', 1000],
    ['cre', 'كريمة', 'جم', 2500, 500, 'علبة', 500]].map(([id, n, u, stock, min, bu, bq]) => ({ id, n, u, stock, min, bu, bq })),
  prods: [['c1', 'آيس لاتيه', 'coffee', 45, { cof: 18, milk: 150, cup: 1 }], ['c2', 'آيس موكا', 'coffee', 55, { cof: 18, milk: 120, cho: 20, cup: 1 }],
    ['s1', 'سموذي مانجو', 'smooth', 50, { man: 200, milk: 80, cup: 1 }], ['s2', 'سموذي فراولة', 'smooth', 50, { str: 200, milk: 80, cup: 1 }],
    ['m1', 'ميلك شيك فانيليا', 'shake', 55, { icr: 150, milk: 200, cup: 1 }], ['m2', 'ميلك شيك شوكولاتة', 'shake', 60, { icr: 150, milk: 200, cho: 30, cup: 1 }],
    ['i1', 'كوب آيس كريم', 'ice', 35, { icr: 180, cup: 1 }]].map(([id, name, cat, price, recipe]) => ({ id, name, cat, price, recipe })),
  orders: [], counter: 0, ckey: '', set: { mode: 'day', start: 1 }, codes: { ICE10: 10, STUDENT5: 5 }
});

let S;
try { S = JSON.parse(localStorage.getItem(KEY)) || seed(); } catch { S = seed(); }
const saveLocal = () => localStorage.setItem(KEY, JSON.stringify(S));

async function api(path, opts = {}) {
  const res = await fetch(`${API}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    ...opts,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || `HTTP ${res.status}`);
  return data;
}

async function syncState({ quiet = false } = {}) {
  try {
    const remote = await api('/state');
    const prevNew = S.orders.filter(o => o.status === 'new').length;
    S = { ...seed(), ...remote };
    saveLocal();
    const curNew = S.orders.filter(o => o.status === 'new').length;
    if (curNew > prevNew) beep();
    seen = curNew;
    if (!$('#dlg')?.open) render();
  } catch {
    if (!quiet) toast('العمل محليًا (بدون اتصال بالسيرفر)');
  }
}

/* ========= حالة الواجهة ========= */
let role = sessionStorage.getItem('role'), view = 'pos', cat = 'coffee', cart = [], otype = 'تيك أواي', pay = 'cash', code = '', cur = null, days = 1, seen = 0;
const PAY = { cash: '💵 كاش', insta: '📱 InstaPay', card: '💳 كارت' };

/* ========= حسابات ========= */
const prod = id => S.prods.find(p => p.id === id);
const inv = id => S.inv.find(i => i.id === id);
const unitPrice = it => prod(it.pid).price + SZ[it.size].p + MILK[it.milk].p + it.tops.reduce((a, t) => a + TOP[t].p, 0);
const usage = it => {
  const u = {}, r = prod(it.pid).recipe;
  for (const k in r) u[k] = r[k] * (k === 'cup' ? 1 : SZ[it.size].m) * (k === 'milk' ? MILK[it.milk].m : 1) * it.qty;
  it.tops.forEach(t => u[t] = (u[t] || 0) + 15 * it.qty);
  return u;
};
const totals = () => {
  const sub = cart.reduce((a, i) => a + unitPrice(i) * i.qty, 0), pc = S.codes[code.toUpperCase()] || 0;
  return { sub, disc: sub * pc / 100, total: sub - sub * pc / 100 };
};
const nextNo = () => {
  const d = new Date(), sh = d.getHours() < 15 ? 1 : 2;
  const k = S.set.mode === 'shift' ? d.toDateString() + sh : d.toDateString();
  if (S.ckey !== k) { S.ckey = k; S.counter = S.set.start - 1; }
  return ++S.counter;
};
const desc = i => `${SZ[i.size].n} · ${MILK[i.milk].n} · ${SUG[i.sug]}${i.tops.length ? ' · ' + i.tops.map(t => TOP[t].n).join('، ') : ''}`;
const fmtUse = u => Object.entries(u).filter(([k]) => k !== 'cup').map(([k, a]) => `${inv(k).n} ${Math.round(a)} ${inv(k).u}`).join(' • ');

/* ========= أدوات ========= */
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2600); }
let ac;
function beep() {
  try {
    ac = ac || new AudioContext(); const o = ac.createOscillator(), g = ac.createGain();
    o.connect(g); g.connect(ac.destination); o.frequency.value = 880; g.gain.setValueAtTime(.2, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(.001, ac.currentTime + .5); o.start(); o.stop(ac.currentTime + .5);
  } catch { }
}
const lows = () => S.inv.filter(i => i.stock <= i.min);

/* ========= العرض ========= */
function render() {
  const top = $('#top'), app = $('#app');
  if (!role) {
    top.innerHTML = '<h1>🧊 Iced Drinks</h1>';
    app.innerHTML = `<section class="login"><h2>أهلًا بيك</h2><p>اختار وظيفتك علشان تدخل</p>
      <div class="roles">${Object.entries(ROLES).map(([k, [n]]) => `<button data-a="login" data-v="${k}">${n}</button>`).join('')}</div></section>`;
    return;
  }
  const allowed = ROLES[role][1];
  if (!allowed.includes(view)) view = allowed[0];
  top.innerHTML = `<h1>🧊 Iced Drinks</h1>${allowed.map(v => `<button class="${v === view ? 'on' : ''}" data-a="nav" data-v="${v}">${VIEWS[v]}${v === 'inv' && lows().length ? ' ⚠️' : ''}</button>`).join('')}
    <span class="badge">${ROLES[role][0]}</span><button data-a="logout">خروج</button>`;
  app.innerHTML = { pos, kitchen, orders: ordersView, inv: invView, reports, prices }[view]();
}

function pos() {
  const t = totals();
  return `<div class="pos"><section>
    <div class="cats">${Object.entries(CATS).map(([k, [n, c]]) => `<button class="cat ${k === cat ? 'on' : ''}" style="--c:${c}" data-a="cat" data-v="${k}">${n}</button>`).join('')}</div>
    <div class="grid">${S.prods.filter(p => p.cat === cat).map(p => `<button class="prod" style="--c:${CATS[p.cat][1]}" data-a="pick" data-v="${p.id}"><b>${p.name}</b><span>${egp(p.price)}</span></button>`).join('')}</div>
  </section><aside class="cart"><h2>الطلب الحالي</h2>
    ${cart.length ? cart.map((i, n) => `<div class="line"><div>${prod(i.pid).name}<small>${desc(i)}</small></div>
      <div class="qty"><button data-a="qty" data-n="${n}" data-v="-1" aria-label="أقل">−</button><b>${i.qty}</b><button data-a="qty" data-n="${n}" data-v="1" aria-label="أكثر">+</button></div></div>`).join('') : '<p class="empty">اختار مشروب من القائمة</p>'}
    <div class="seg">${['تيك أواي', 'دليفري'].map(x => `<button class="${x === otype ? 'on' : ''}" data-a="otype" data-v="${x}">${x}</button>`).join('')}</div>
    <div class="seg pay">${Object.entries(PAY).map(([k, v]) => `<button class="${k === pay ? 'on' : ''}" data-a="pay" data-v="${k}">${v}</button>`).join('')}</div>
    <div class="seg"><input id="code" placeholder="كود الخصم" value="${code}" data-c="code" size="10"><button data-a="noop">تطبيق</button></div>
    ${t.disc ? `<div class="line"><span>خصم</span><span>− ${egp(t.disc)}</span></div>` : code ? '<small class="low">الكود غير صحيح</small>' : ''}
    <div class="total"><span>الإجمالي</span><span>${egp(t.total)}</span></div>
    <button class="go" data-a="checkout">تأكيد وطباعة الفاتورتين</button>
    ${cart.length ? '<button class="sub" data-a="clear">إلغاء الطلب</button>' : ''}
  </aside></div>`;
}

function kitchen() {
  const list = S.orders.filter(o => o.status === 'new');
  return `<h2>الطلبات قيد التحضير (${list.length})</h2>` + (list.length ? `<div class="tickets">${list.map(o => {
    const late = Date.now() - o.time > 5 * 60000;
    return `<article class="tk ${late ? 'late' : ''}"><h3>#${o.no}</h3><small>${o.type} • ${new Date(o.time).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })}</small>
      <ul>${o.items.map(i => `<li><b>${i.qty}× ${prod(i.pid)?.name || i.name}</b><small>${desc(i)}</small><small>${fmtUse(usage(i))}</small></li>`).join('')}</ul>
      <button data-a="done" data-v="${o.id}">تم التجهيز ✓ OK</button></article>`;
  }).join('')}</div>` : '<p class="empty">مفيش طلبات دلوقتي</p>');
}

function ordersView() {
  const today = S.orders.filter(o => new Date(o.time).toDateString() === new Date().toDateString()).reverse();
  const st = { new: ['قيد التحضير', ''], done: ['جاهز', 'ok'], returned: ['مرتجع', 'red'], waste: ['هالك', 'red'] };
  return `<h2>طلبات النهاردة</h2><div class="wrap"><table><tr><th>رقم</th><th>الأصناف</th><th>الدفع</th><th>الإجمالي</th><th>الحالة</th><th></th></tr>
  ${today.map(o => `<tr><td>#${o.no}</td><td>${o.items.map(i => `${i.qty}× ${i.name}`).join('، ')}</td><td>${PAY[o.pay]}</td><td>${egp(o.total)}</td>
    <td><span class="badge ${st[o.status][1]}">${st[o.status][0]}</span></td>
    <td>${['new', 'done'].includes(o.status) ? `<button data-a="ret" data-v="${o.id}">مرتجع</button> <button class="sub" data-a="waste" data-v="${o.id}">هالك</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">لسه مفيش طلبات</td></tr>'}</table></div>
  <p><small>مرتجع: المنتج رجع سليم والمخزون بيتعوض وبتتطبع فاتورة مرتجع. هالك: المنتج باظ ومبيتعوضش المخزون.</small></p>`;
}

function invView() {
  return `<h2>المخزون</h2>${lows().length ? `<p class="low">⚠️ قرب يخلص: ${lows().map(i => i.n).join('، ')}</p>` : ''}
  <div class="wrap"><table><tr><th>الصنف</th><th>الرصيد (وحدة الوصفة)</th><th>بوحدة الشراء</th><th>حد التنبيه</th><th>توريد جديد</th></tr>
  ${S.inv.map(i => `<tr><td>${i.n}</td><td class="${i.stock <= i.min ? 'low' : ''}">${Math.round(i.stock)} ${i.u}</td><td>${(i.stock / i.bq).toFixed(1)} ${i.bu}</td>
    <td><input type="number" min="0" value="${i.min}" data-c="min" data-id="${i.id}" aria-label="حد التنبيه"></td>
    <td><input type="number" min="1" id="r_${i.id}" placeholder="عدد ${i.bu}"> <button data-a="restock" data-v="${i.id}">إضافة</button></td></tr>`).join('')}</table></div>`;
}

function reports() {
  const from = Date.now() - days * 864e5, os = S.orders.filter(o => o.time >= from);
  const ok = os.filter(o => ['new', 'done'].includes(o.status)), sum = a => a.reduce((x, o) => x + o.total, 0);
  const by = (arr, f) => { const m = {}; arr.forEach(o => f(o).forEach(([k, v]) => m[k] = (m[k] || 0) + v)); return Object.entries(m).sort((a, b) => b[1] - a[1]); };
  const best = by(ok, o => o.items.map(i => [i.name, i.qty])).slice(0, 5);
  const hrs = by(ok, o => [[new Date(o.time).getHours() + ':00', 1]]).sort((a, b) => parseInt(a[0]) - parseInt(b[0]));
  const pays = by(ok, o => [[PAY[o.pay], o.total]]);
  const bars = (arr, f = v => v) => { const mx = Math.max(1, ...arr.map(a => a[1])); return arr.map(([k, v]) => `<div class="bar"><span>${k}</span><i style="width:${v / mx * 55}%"></i><span>${f(v)}</span></div>`).join('') || '<p class="empty">لا توجد بيانات</p>'; };
  return `<h2>التقارير</h2><div class="seg" style="margin-bottom:1rem">${[[1, 'اليوم'], [7, 'أسبوع'], [30, 'شهر']].map(([d, n]) => `<button class="${d === days ? 'on' : ''}" data-a="days" data-v="${d}">${n}</button>`).join('')}</div>
  <div class="stats"><div class="stat">إجمالي المبيعات<b>${egp(sum(ok))}</b></div><div class="stat">عدد الطلبات<b>${ok.length}</b></div>
  <div class="stat">متوسط الطلب<b>${egp(ok.length ? sum(ok) / ok.length : 0)}</b></div>
  <div class="stat">مرتجع / هالك<b>${os.filter(o => o.status === 'returned').length} / ${os.filter(o => o.status === 'waste').length}</b>قيمة الهالك: ${egp(sum(os.filter(o => o.status === 'waste')))}</div></div>
  <div class="cols"><div class="panel"><h3>الأكثر مبيعًا</h3>${bars(best)}</div><div class="panel"><h3>ساعات الذروة</h3>${bars(hrs)}</div><div class="panel"><h3>طرق الدفع</h3>${bars(pays, egp)}</div></div>`;
}

function prices() {
  return `<h2>الأسعار والإعدادات</h2><div class="cols"><div class="panel"><h3>أسعار المنتجات</h3>
  ${S.prods.map(p => `<div class="line"><span>${p.name}</span><input type="number" min="0" value="${p.price}" data-c="price" data-id="${p.id}" aria-label="سعر ${p.name}"></div>`).join('')}</div>
  <div class="panel"><h3>ترقيم الأوردرات</h3><div class="line"><span>يبدأ من 1 من أول</span><select data-c="mode"><option value="day" ${S.set.mode === 'day' ? 'selected' : ''}>كل يوم</option><option value="shift" ${S.set.mode === 'shift' ? 'selected' : ''}>كل شيفت</option></select></div>
  <div class="line"><span>رقم البداية (مثلًا 100 في العروض)</span><input type="number" min="1" value="${S.set.start}" data-c="start"></div>
  <h3>أكواد الخصم</h3>${Object.entries(S.codes).map(([k, v]) => `<div class="line"><span>${k}</span><b>${v}%</b></div>`).join('')}
  <h3>بيانات التجربة</h3><button class="sub" data-a="reset">مسح كل البيانات</button></div></div>`;
}

/* ========= نافذة تخصيص المشروب ========= */
function dlg() {
  const d = $('#dlg'), p = prod(cur.pid), chip = (k, v, label, on) => `<button class="chip ${on ? 'on' : ''}" data-a="opt" data-k="${k}" data-v="${v}">${label}</button>`;
  const price = unitPrice(cur) * cur.qty;
  d.innerHTML = `<div class="opts"><h2>${p.name}</h2>
    <div><b>الحجم</b><div class="seg">${Object.entries(SZ).map(([k, v]) => chip('size', k, `${v.n}${v.p ? ` (${v.p > 0 ? '+' : ''}${v.p})` : ''}`, cur.size === k)).join('')}</div></div>
    <div><b>اللبن</b><div class="seg">${Object.entries(MILK).map(([k, v]) => chip('milk', k, v.n + (v.p ? ` (+${v.p})` : ''), cur.milk === k)).join('')}</div></div>
    <div><b>السكر</b><div class="seg">${SUG.map((s, i) => chip('sug', i, s, cur.sug === i)).join('')}</div></div>
    <div><b>إضافات</b><div class="seg">${Object.entries(TOP).map(([k, v]) => chip('top', k, `${v.n} (+${v.p})`, cur.tops.includes(k))).join('')}</div></div>
    <div class="qty"><button data-a="cq" data-v="-1">−</button><b>${cur.qty}</b><button data-a="cq" data-v="1">+</button></div>
    <button class="go" data-a="add">إضافة للطلب – ${egp(price)}</button><button data-a="close">إلغاء</button></div>`;
  if (!d.open) d.showModal();
}

/* ========= الطباعة ========= */
function printOrder(o, refund) {
  const items = o.items.map(i => `<li>${i.qty}× ${i.name}<br><small>${desc(i)}</small></li>`).join('');
  const head = `<h2>Iced Drinks – طنطا</h2><p>${refund ? '<b>فاتورة مرتجع</b><br>' : ''}طلب #${o.no} • ${o.type}<br>${new Date(o.time).toLocaleString('ar-EG')}</p>`;
  $('#print').innerHTML = `<div class="rc">${head}<ul>${items}</ul><p>الدفع: ${PAY[o.pay]}<br><b>الإجمالي: ${egp(o.total)}</b></p><p style="text-align:center">نسخة العميل – شكرًا لزيارتك</p></div>
  ${refund ? '' : `<div class="rc"><h1>#${o.no}</h1><p style="text-align:center">${o.type}</p><ul>${items}</ul><p style="text-align:center">نسخة مسؤول التسليم</p></div>`}`;
  setTimeout(() => window.print(), 80);
}

/* ========= الأفعال ========= */
const act = {
  login: async d => {
    role = d.v;
    sessionStorage.setItem('role', role);
    view = ROLES[role][1][0];
    try { await api('/auth/login', { method: 'POST', body: JSON.stringify({ role }) }); } catch { }
  },
  logout: () => { role = null; sessionStorage.removeItem('role'); },
  nav: d => { view = d.v; syncState({ quiet: true }); },
  cat: d => cat = d.v,
  pay: d => pay = d.v,
  otype: d => otype = d.v,
  days: d => days = +d.v,
  noop: () => { },
  clear: () => cart = [],
  qty: d => { cart[d.n].qty += +d.v; if (cart[d.n].qty < 1) cart.splice(d.n, 1); },
  pick: d => { cur = { pid: d.v, size: 'm', milk: 'full', sug: 2, tops: [], qty: 1 }; dlg(); return 'skip'; },
  opt: d => {
    if (d.k === 'top') cur.tops = cur.tops.includes(d.v) ? cur.tops.filter(x => x !== d.v) : [...cur.tops, d.v];
    else cur[d.k] = d.k === 'sug' ? +d.v : d.v;
    dlg(); return 'skip';
  },
  cq: d => { cur.qty = Math.max(1, cur.qty + +d.v); dlg(); return 'skip'; },
  close: () => $('#dlg').close(),
  add: () => { cart.push({ ...cur, name: prod(cur.pid).name }); $('#dlg').close(); },
  checkout: async () => {
    if (!cart.length) return toast('أضف مشروب واحد على الأقل');
    try {
      const res = await api('/orders', {
        method: 'POST',
        body: JSON.stringify({
          items: cart.map(({ pid, size, milk, sug, tops, qty }) => ({ pid, size, milk, sug, tops, qty })),
          order_type: otype,
          pay_method: pay,
          code,
        }),
      });
      await syncState({ quiet: true });
      cart = []; code = '';
      printOrder(res.order);
      const l = res.low_stock_alerts || [];
      toast(l.length ? `تم الطلب #${res.order.no} – تنبيه: ${l.map(i => i.name).join('، ')} قرب يخلص` : `تم إرسال الطلب #${res.order.no} للمطبخ`);
    } catch (err) {
      if (err.message.includes('المخزون غير كافي')) return toast(err.message);
      const need = {}; cart.forEach(i => { const u = usage(i); for (const k in u) need[k] = (need[k] || 0) + u[k]; });
      const short = Object.keys(need).find(k => inv(k).stock < need[k]);
      if (short) return toast(`المخزون غير كافي: ${inv(short).n}`);
      const t = totals();
      const o = { id: Date.now(), no: nextNo(), items: structuredClone(cart), type: otype, pay, total: t.total, status: 'new', time: Date.now() };
      for (const k in need) inv(k).stock -= need[k];
      S.orders.push(o); saveLocal();
      const l = lows().filter(i => Object.keys(need).includes(i.id));
      cart = []; code = ''; printOrder(o);
      toast(l.length ? `تم الطلب #${o.no} (أوفلاين) – تنبيه: ${l.map(i => i.n).join('، ')} قرب يخلص` : `تم إرسال الطلب #${o.no} للمطبخ (أوفلاين)`);
    }
  },
  done: async d => {
    try { await api(`/orders/${d.v}/done`, { method: 'POST' }); await syncState({ quiet: true }); }
    catch { const o = S.orders.find(x => x.id == d.v); if (o) { o.status = 'done'; saveLocal(); } }
  },
  ret: async d => {
    const o = S.orders.find(x => x.id == d.v); if (!o || !confirm(`تسجيل مرتجع للطلب #${o.no}؟`)) return;
    try { await api(`/orders/${d.v}/return`, { method: 'POST' }); await syncState({ quiet: true }); printOrder(o, true); }
    catch {
      o.items.forEach(i => { const u = usage(i); for (const k in u) inv(k).stock += u[k]; });
      o.status = 'returned'; saveLocal(); printOrder(o, true);
    }
  },
  waste: async d => {
    const o = S.orders.find(x => x.id == d.v); if (!o || !confirm(`تسجيل هالك للطلب #${o.no}؟`)) return;
    try { await api(`/orders/${d.v}/waste`, { method: 'POST' }); await syncState({ quiet: true }); toast('تم تسجيل الهالك'); }
    catch { o.status = 'waste'; saveLocal(); toast('تم تسجيل الهالك (أوفلاين)'); }
  },
  restock: async d => {
    const el = $('#r_' + d.v), n = +el.value; if (!(n > 0)) return;
    try {
      const res = await api(`/inventory/${d.v}/restock`, { method: 'POST', body: JSON.stringify({ buy_units: n }) });
      await syncState({ quiet: true });
      toast(`تمت إضافة ${n} ${inv(d.v).bu} ${res.name}`);
    } catch {
      const i = inv(d.v); i.stock += n * i.bq; saveLocal(); toast(`تمت إضافة ${n} ${i.bu} ${i.n} (أوفلاين)`);
    }
  },
  reset: async () => {
    if (!confirm('مسح كل البيانات؟')) return;
    try { await api('/reset', { method: 'POST' }); await syncState({ quiet: true }); toast('تمت إعادة ضبط البيانات'); }
    catch { S = seed(); saveLocal(); toast('تم مسح البيانات محليًا'); }
  }
};

const chg = {
  code: async t => { code = t.value.trim(); },
  min: async t => {
    const val = +t.value;
    inv(t.dataset.id).min = val; saveLocal();
    try { await api(`/inventory/${t.dataset.id}/min`, { method: 'PATCH', body: JSON.stringify({ min_stock: val }) }); } catch { }
  },
  price: async t => {
    const val = +t.value;
    prod(t.dataset.id).price = val; saveLocal();
    try { await api(`/products/${t.dataset.id}/price`, { method: 'PATCH', body: JSON.stringify({ price: val }) }); } catch { }
  },
  mode: async t => {
    S.set.mode = t.value; saveLocal();
    try { await api('/settings', { method: 'PATCH', body: JSON.stringify({ mode: t.value }) }); } catch { }
  },
  start: async t => {
    const val = Math.max(1, +t.value);
    S.set.start = val; saveLocal();
    try { await api('/settings', { method: 'PATCH', body: JSON.stringify({ start_no: val }) }); } catch { }
  }
};

document.addEventListener('click', async e => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  ac = ac || (window.AudioContext ? new AudioContext() : null);
  const res = await act[b.dataset.a](b.dataset);
  if (res !== 'skip') { saveLocal(); render(); }
});

document.addEventListener('change', async e => {
  const f = chg[e.target.dataset.c]; if (!f) return;
  await f(e.target);
  if (e.target.dataset.c === 'code') render();
});

window.addEventListener('storage', e => {
  if (e.key !== KEY) return;
  S = JSON.parse(e.newValue);
  const n = S.orders.filter(o => o.status === 'new').length;
  if (n > seen) beep();
  seen = n; if (!$('#dlg').open) render();
});

// تحديث شاشة المطبخ/الطلبات دوريًا من السيرفر عند الاتصال
setInterval(() => { if (role && !$('dialog[open]')) syncState({ quiet: true }); }, 4000);

seen = S.orders.filter(o => o.status === 'new').length;
render();
syncState({ quiet: true });
