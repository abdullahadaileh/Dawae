// ═══════════════════════════════════════════════
//  دوائي – Medication Manager (Web)
//  app.js – Core Logic
//  الواجهة نسخة من تطبيق الأندرويد؛ بيانات المستخدمين والأدوية بنفس مفاتيح localStorage السابقة.
// ═══════════════════════════════════════════════

'use strict';

// ── State ──────────────────────────────────────
let currentUser = null;      // { email, name, joinedAt, joinedISO? }
let reminderTimes = [];      // مواعيد نموذج الإضافة/التعديل (HH:mm)
let selectedUseMethod = 'قبل الأكل';
let selectedForm = '💊';
let editingId = null;        // معرّف الدواء قيد التعديل (أو null)

// ── Helpers ─────────────────────────────────────
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// الأرقام العربية/الفارسية -> لاتينية
function toAscii(s) {
  return String(s).replace(/[\u0660-\u0669]/g, (d) => d.charCodeAt(0) - 0x0660)
                  .replace(/[\u06F0-\u06F9]/g, (d) => d.charCodeAt(0) - 0x06F0);
}
// "14:30" -> "2:30 مساءً"
function fmt12(t) {
  const [h, m] = String(t).split(':').map(Number);
  if (Number.isNaN(h)) return t;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m || 0).padStart(2, '0')} ${h < 12 ? 'صباحاً' : 'مساءً'}`;
}
function pad2(n) { return String(n).padStart(2, '0'); }
function localISO(d = new Date()) { return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; }

// ── Storage Helpers ─────────────────────────────
const KEY_USERS   = 'dawae_users';     // global: all users
const KEY_SESSION = 'dawae_session';   // global: current logged-in email

function usersDB() { return JSON.parse(localStorage.getItem(KEY_USERS) || '{}'); }
function saveUsersDB(db) { localStorage.setItem(KEY_USERS, JSON.stringify(db)); }
function emailKey(email) { return email.toLowerCase().replace(/[^a-z0-9]/g, '_'); }
function userKey(email) { return `dawae_meds_${emailKey(email)}`; }
function waterKey(email) { return `dawae_water_${emailKey(email)}`; }
function getUserMeds(email) { return JSON.parse(localStorage.getItem(userKey(email)) || '[]'); }
function saveUserMeds(email, meds) { localStorage.setItem(userKey(email), JSON.stringify(meds)); }

// ── Auth ────────────────────────────────────────
function goStage(stage) {
  ['welcome', 'login', 'register'].forEach((s) => { $('stage-' + s).hidden = s !== stage; });
  const welcome = stage === 'welcome';
  $('authBack').hidden = welcome;
  $('authSub').hidden = !welcome;
  $('authTitle').textContent = { welcome: 'أهلاً بك في دوائي', login: 'تسجيل الدخول', register: 'إنشاء حساب جديد' }[stage];
  $('authTitle').className = welcome ? 't-headline' : 't-title-lg';
  $('authCircle').className = 'hero-circle ' + (welcome ? 'lg' : 'sm');
  $('loginError').classList.remove('show');
  $('registerError').classList.remove('show');
  window.scrollTo(0, 0);
}

function togglePw(btn) {
  const input = btn.parentElement.querySelector('input');
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  btn.textContent = show ? 'إخفاء' : 'إظهار';
}

function register() {
  const name     = $('regName').value.trim();
  const email    = $('regEmail').value.trim().toLowerCase();
  const password = $('regPassword').value;
  const confirm  = $('regConfirm').value;
  const errEl    = $('registerError');

  const showErr = (msg) => { errEl.textContent = msg; errEl.classList.add('show'); };
  errEl.classList.remove('show');

  if (!name)                          return showErr('الرجاء إدخال الاسم الكامل');
  if (!email || !email.includes('@')) return showErr('الرجاء إدخال بريد إلكتروني صحيح');
  if (password.length < 6)            return showErr('كلمة المرور يجب أن تكون 6 أحرف أو أرقام على الأقل');
  if (password !== confirm)           return showErr('كلمتا المرور غير متطابقتين');

  const db = usersDB();
  if (db[email]) return showErr('هذا البريد الإلكتروني مسجل مسبقاً');

  db[email] = { name, email, password, joinedAt: new Date().toLocaleDateString('ar-JO'), joinedISO: localISO() };
  saveUsersDB(db);
  loginAs(db[email]);   // Auto-login
}

function login() {
  const email    = $('loginEmail').value.trim().toLowerCase();
  const password = $('loginPassword').value;
  const errEl    = $('loginError');
  errEl.classList.remove('show');

  const user = usersDB()[email];
  if (!user || user.password !== password) { errEl.classList.add('show'); return; }
  loginAs(user);
}

function loginAs(user) {
  currentUser = user;
  localStorage.setItem(KEY_SESSION, user.email);
  showApp();
}

function logout() {
  localStorage.removeItem(KEY_SESSION);
  currentUser = null;
  $('app').classList.remove('active');
  $('authScreen').style.display = 'block';
  ['loginEmail', 'loginPassword', 'regName', 'regEmail', 'regPassword', 'regConfirm'].forEach((id) => { $(id).value = ''; });
  goStage('welcome');
}

function checkSession() {
  const email = localStorage.getItem(KEY_SESSION);
  if (!email) return;
  const user = usersDB()[email];
  if (user) loginAs(user);
}

function showApp() {
  $('authScreen').style.display = 'none';
  $('app').classList.add('active');
  updateHeader();
  renderWater();
  navigate(0);
}

function updateHeader() {
  const initials = currentUser.name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '؟';
  $('profileAvatar').textContent = initials;
  $('profileName').textContent = currentUser.name;
  $('profileEmail').textContent = currentUser.email;
  $('profileJoined').textContent = currentUser.joinedISO ? currentUser.joinedISO.replace(/-/g, '/') : currentUser.joinedAt;

  const hour = new Date().getHours();
  const gr = hour < 12 ? 'صباح الخير' : hour < 17 ? 'مساء النور' : 'مساء الخير';
  $('greetingText').textContent = `${gr}، ${currentUser.name.trim().split(/\s+/)[0]} 👋`;
  $('greetingDate').textContent = new Date().toLocaleDateString('ar-JO-u-nu-latn', {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
  });
}

// ── Navigation ──────────────────────────────────
const PAGES = ['pageDashboard', 'pageMeds', 'pageAdd', 'pageCompare', 'pageProfile'];

function navigate(idx, keepEdit) {
  if (!(idx === 2 && keepEdit)) editingId = null;
  PAGES.forEach((id, i) => $(id).classList.toggle('active', i === idx));
  document.querySelectorAll('.nav-item').forEach((btn, i) => {
    btn.classList.toggle('active', i === idx);
    if (i === idx) btn.setAttribute('aria-current', 'page'); else btn.removeAttribute('aria-current');
  });
  if (idx === 0) renderDashboard();
  if (idx === 1) renderMedsList();
  if (idx === 2) resetAddForm();
  if (idx === 3) renderInventory();
  if (idx === 4) renderProfile();
  window.scrollTo(0, 0);
}

// ── Dialog (مثل AlertDialog في التطبيق) ─────────
function showDialog({ title, text, password = false, confirmText = 'موافق', cancelText = 'إلغاء', danger = false }) {
  return new Promise((resolve) => {
    const root = $('dialogRoot');
    const prevFocus = document.activeElement;
    root.innerHTML = `
      <div class="scrim" id="dlgScrim">
        <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="dlgTitle">
          <h2 id="dlgTitle">${esc(title)}</h2>
          ${text ? `<p>${esc(text)}</p>` : ''}
          ${password ? `<div class="field has-toggle"><label for="dlgPw">كلمة المرور</label>
            <div class="in-wrap"><input type="password" id="dlgPw" autocomplete="current-password" />
            <button type="button" class="pw-toggle" onclick="togglePw(this)">إظهار</button></div></div>` : ''}
          <div class="actions">
            <button class="text-btn" id="dlgCancel">${esc(cancelText)}</button>
            <button class="text-btn ${danger ? 'danger' : ''}" id="dlgOk">${esc(confirmText)}</button>
          </div>
        </div>
      </div>`;
    const close = (result) => {
      document.removeEventListener('keydown', onKey);
      root.innerHTML = '';
      if (prevFocus && prevFocus.focus) prevFocus.focus();
      resolve(result);
    };
    const ok = () => close({ ok: true, value: password ? $('dlgPw').value : null });
    const onKey = (e) => { if (e.key === 'Escape') close({ ok: false }); if (e.key === 'Enter' && password) ok(); };
    document.addEventListener('keydown', onKey);
    $('dlgOk').onclick = ok;
    $('dlgCancel').onclick = () => close({ ok: false });
    $('dlgScrim').addEventListener('mousedown', (e) => { if (e.target.id === 'dlgScrim') close({ ok: false }); });
    (password ? $('dlgPw') : $('dlgOk')).focus();
  });
}

// ── Medications CRUD ─────────────────────────────
function getMeds() { return getUserMeds(currentUser.email); }
function saveMeds(meds) { saveUserMeds(currentUser.email, meds); }

// يبني yyyy-MM-dd مما كتبه المستخدم (اليوم اختياري => آخر يوم بالشهر)
function buildExpiry(d, m, y) {
  const mi = parseInt(m, 10);
  let yi = parseInt(y, 10);
  if (!mi || !yi) return null;
  if (yi < 100) yi += 2000;
  if (mi < 1 || mi > 12 || yi < 2000 || yi > 2100) return null;
  const last = new Date(yi, mi, 0).getDate();
  const di = d === '' ? last : parseInt(d, 10);
  if (!di || di < 1 || di > last) return null;
  return `${yi}-${pad2(mi)}-${pad2(di)}`;
}

function saveMedication() {
  const name    = $('medName').value.trim();
  const dose    = $('medDose').value.trim();
  const total   = parseInt($('medQtyTotal').value, 10) || 0;
  let   left    = $('medQtyLeft').value === '' ? total : (parseInt($('medQtyLeft').value, 10) || 0);
  if (total > 0) left = Math.min(left, total);
  const notes   = $('medNotes').value.trim();
  const expiry  = buildExpiry($('medExpDay').value, $('medExpMonth').value, $('medExpYear').value);

  if (!name)   return showToast('⚠️ الرجاء إدخال اسم الدواء');
  if (!dose)   return showToast('⚠️ الرجاء إدخال الجرعة');
  if (!expiry) return showToast('⚠️ تاريخ الانتهاء غير صحيح، اكتب الشهر والسنة على الأقل');

  const meds = getMeds();
  const fields = {
    name, dose, form: selectedForm, useMethod: selectedUseMethod, expiry,
    qtyTotal: total, qtyLeft: left, reminderTimes: [...reminderTimes], notes
  };
  if (editingId) {
    const i = meds.findIndex((m) => m.id === editingId);
    if (i >= 0) meds[i] = Object.assign({}, meds[i], fields);
  } else {
    meds.push(Object.assign({ id: Date.now().toString(), addedAt: new Date().toISOString(), taken: {} }, fields));
  }
  saveMeds(meds);
  showToast('✅ تم حفظ الدواء');
  editingId = null;
  navigate(1);
}

function editMed(id) { editingId = id; navigate(2, true); }
function cancelEdit() { navigate(1); }

async function deleteMed(id) {
  const med = getMeds().find((m) => m.id === id);
  if (!med) return;
  const r = await showDialog({ title: 'هل تريد حذف هذا الدواء؟', text: med.name, confirmText: 'حذف' });
  if (!r.ok) return;
  saveMeds(getMeds().filter((m) => m.id !== id));
  renderMedsList();
  renderDashboard();
  showToast('🗑️ تم حذف الدواء');
}

function confirmDose(id) {
  const meds = getMeds();
  const med = meds.find((m) => m.id === id);
  if (!med) return;
  if (med.qtyLeft > 0) {
    med.qtyLeft -= 1;
    const today = todayStr();
    med.taken = med.taken || {};
    med.taken[today] = (med.taken[today] || 0) + 1;
    saveMeds(meds);
    renderDashboard();
    renderMedsList();
    showToast(`✅ تم تسجيل أخذ ${med.name}`);
  } else {
    showToast('⚠️ الكمية المتبقية صفر');
  }
}

async function clearAllMeds() {
  if (!getMeds().length) return;
  const r = await showDialog({ title: 'هل أنت متأكد من حذف جميع الأدوية؟', confirmText: 'حذف', danger: true });
  if (!r.ok) return;
  saveMeds([]);
  renderProfile();
  renderDashboard();
  showToast('🗑️ تم حذف جميع الأدوية');
}

async function deleteAccount() {
  const r = await showDialog({
    title: 'حذف الحساب نهائياً',
    text: 'سيتم حذف حسابك وجميع أدويتك نهائياً ولا يمكن التراجع. أدخل كلمة المرور للتأكيد.',
    password: true, confirmText: 'حذف', danger: true
  });
  if (!r.ok) return;
  const email = currentUser.email;
  const db = usersDB();
  if (!db[email] || db[email].password !== r.value) return showToast('كلمة المرور غير صحيحة');
  delete db[email];
  saveUsersDB(db);
  localStorage.removeItem(userKey(email));
  localStorage.removeItem(waterKey(email));
  logout();
  showToast('تم حذف الحساب');
}

function showPrivacy() {
  showDialog({
    title: 'سياسة الخصوصية',
    text: 'تُحفظ بياناتك (الحساب والأدوية) داخل متصفحك على هذا الجهاز فقط، ولا تُرسل إلى أي خادم. يمكنك حذفها في أي وقت من «إدارة البيانات».',
    confirmText: 'موافق', cancelText: 'إغلاق'
  });
}

// ── Add Form Helpers ────────────────────────────
function resetAddForm() {
  const med = editingId ? getMeds().find((m) => m.id === editingId) : null;
  const [y = '', mo = '', d = ''] = med ? med.expiry.split('-') : [];
  $('medName').value     = med ? med.name : '';
  $('medDose').value     = med ? med.dose : '';
  $('medQtyTotal').value = med && med.qtyTotal > 0 ? med.qtyTotal : '';
  $('medQtyLeft').value  = med && med.qtyTotal > 0 ? med.qtyLeft : '';
  $('medExpYear').value  = y;
  $('medExpMonth').value = mo;
  $('medExpDay').value   = d;
  $('medNotes').value    = med ? (med.notes || '') : '';
  selectedForm      = med ? (med.form || '💊') : '💊';
  selectedUseMethod = med ? med.useMethod : 'قبل الأكل';
  reminderTimes     = med ? [...(med.reminderTimes || [])] : [];
  document.querySelectorAll('#formGroup .chip').forEach((b) => b.classList.toggle('on', b.dataset.val === selectedForm));
  document.querySelectorAll('#useMethodGroup .chip').forEach((b) => b.classList.toggle('on', b.dataset.val === selectedUseMethod));
  renderReminderChips();
  $('addTitle').textContent = med ? '✏️ تعديل الدواء' : '➕ إضافة دواء جديد';
  $('saveBtn').textContent  = med ? 'حفظ التعديلات' : 'حفظ الدواء';
  $('cancelEditBtn').hidden = !med;
}

function selectTag(btn) {
  btn.parentElement.querySelectorAll('.chip').forEach((b) => b.classList.remove('on'));
  btn.classList.add('on');
  selectedUseMethod = btn.dataset.val;
}
function selectForm(btn) {
  btn.parentElement.querySelectorAll('.chip').forEach((b) => b.classList.remove('on'));
  btn.classList.add('on');
  selectedForm = btn.dataset.val;
}

function addReminderTime(t) {
  const input = $('reminderTimeInput');
  input.value = '';
  if (!t) return;
  if (reminderTimes.includes(t)) return showToast('هذا الوقت مضاف مسبقاً');
  reminderTimes.push(t);
  reminderTimes.sort();
  renderReminderChips();
}
function removeReminderTime(t) {
  reminderTimes = reminderTimes.filter((x) => x !== t);
  renderReminderChips();
}
const CLOSE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>';
function renderReminderChips() {
  $('reminderChips').innerHTML = reminderTimes.map((t) =>
    `<div class="time-chip"><span>🕐 ${fmt12(t)}</span>
      <button type="button" aria-label="حذف الموعد ${fmt12(t)}" onclick="removeReminderTime('${t}')">${CLOSE_ICON}</button></div>`
  ).join('');
}

// ── Dashboard ───────────────────────────────────
function todayStr() { return localISO(); }
function daysUntil(dateStr) {
  const diff = new Date(dateStr) - new Date(todayStr());
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
}
function pctLeft(med) {
  if (!med.qtyTotal) return 100;
  return Math.max(0, Math.min(100, Math.round((med.qtyLeft / med.qtyTotal) * 100)));
}
const isLow = (m) => m.qtyTotal > 0 && pctLeft(m) <= 25 && m.qtyLeft > 0;

function renderDashboard() {
  const meds = getMeds();
  const lowMeds      = meds.filter(isLow);
  const expiringMeds = meds.filter((m) => { const d = daysUntil(m.expiry); return d >= 0 && d <= 30; });
  const todayMeds    = meds.filter((m) => m.reminderTimes && m.reminderTimes.length > 0);
  const expiredMeds  = meds.filter((m) => daysUntil(m.expiry) < 0);

  $('statTotal').textContent    = meds.length;
  $('statToday').textContent    = todayMeds.length;
  $('statLow').textContent      = lowMeds.length;
  $('statExpiring').textContent = expiringMeds.length + expiredMeds.length;

  const alerts = [];
  expiredMeds.forEach((m) => alerts.push({ type: 'danger', icon: '❌', title: m.name, sub: 'انتهت صلاحيته' }));
  expiringMeds.forEach((m) => alerts.push({ type: 'warning', icon: '⚠️', title: m.name, sub: `ينتهي خلال ${daysUntil(m.expiry)} يوم` }));
  lowMeds.forEach((m) => alerts.push({ type: 'info', icon: '📦', title: m.name, sub: `متبقي ${m.qtyLeft} وحدة` }));

  $('alertCount').textContent = alerts.length;
  $('alertsList').innerHTML = alerts.length === 0
    ? '<div class="empty-line">✅ لا توجد تنبيهات</div>'
    : alerts.map((a) =>
      `<div class="alert-card ${a.type}">
        <div class="alert-icon">${a.icon}</div>
        <div><strong>${esc(a.title)}</strong><span>${a.sub}</span></div>
      </div>`).join('');

  $('todayCount').textContent = todayMeds.length;
  $('todayMeds').innerHTML = todayMeds.length === 0
    ? '<div class="empty-line">لا توجد أدوية مجدولة اليوم</div>'
    : todayMeds.map((m) => medCardHTML(m, false)).join('');
}

// ── Meds List ───────────────────────────────────
function renderMedsList() {
  const meds = getMeds();
  $('medsCount').textContent = meds.length;
  const el = $('medsList');
  if (meds.length === 0) {
    el.innerHTML = `<div class="empty-state">
      <div class="big">💊</div>
      <div class="t-title-md">لا توجد أدوية مسجلة</div>
      <div class="muted">اضغط على تبويب «إضافة» لتسجيل أدويتك</div>
    </div>`;
    return;
  }
  el.innerHTML = meds.map((m) => medCardHTML(m, true)).join('');
}

const EDIT_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="#1A6B4A"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>';
const DELETE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="#E53935"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>';

function medCardHTML(med, full) {
  const pct  = pctLeft(med);
  const days = daysUntil(med.expiry);
  const barClass = pct <= 10 ? 'critical' : pct <= 25 ? 'low' : '';
  const stripe = days <= 7 ? 'danger' : (days <= 30 || isLow(med)) ? 'warning' : '';
  const exp = days < 0
    ? '<div class="med-meta bold-danger">⛔ انتهت الصلاحية</div>'
    : days <= 7  ? `<div class="med-meta bold-danger">⚠️ ينتهي خلال ${days} يوم</div>`
    : days <= 30 ? `<div class="med-meta bold-warning">⚠️ ينتهي خلال ${days} يوم</div>`
    : `<div class="med-meta">انتهاء: ${esc(med.expiry)}</div>`;
  const times = med.reminderTimes && med.reminderTimes.length
    ? '🕐 ' + med.reminderTimes.map(fmt12).join(' | ')
    : 'لا يوجد تذكير';

  return `
  <div class="card med-card">
    <div class="med-stripe ${stripe}"></div>
    <div class="med-main">
      <div class="med-icon">${esc(med.form || '💊')}</div>
      <div class="med-body">
        <div class="med-name">${esc(med.name)}</div>
        <div class="med-meta">${esc(med.dose)} · ${esc(med.useMethod)}</div>
        <div class="med-meta">${times}</div>
        ${exp}
        ${med.notes ? `<div class="med-meta">📝 ${esc(med.notes)}</div>` : ''}
        ${med.qtyTotal > 0 ? `
        <div class="qty-label"><span>المتبقي: ${med.qtyLeft} / ${med.qtyTotal}</span><span>${pct}%</span></div>
        <div class="qty-bar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="الكمية المتبقية">
          <div class="qty-bar-fill ${barClass}" style="width:${pct}%"></div>
        </div>` : ''}
        <div class="med-actions">
          ${med.qtyTotal > 0 ? `<button class="btn-tonal" onclick="confirmDose('${med.id}')">✅ أخذت الدواء</button>` : ''}
          <span class="spacer"></span>
          ${full ? `<button class="icon-btn" aria-label="تعديل ${esc(med.name)}" onclick="editMed('${med.id}')">${EDIT_ICON}</button>
          <button class="icon-btn" aria-label="حذف ${esc(med.name)}" onclick="deleteMed('${med.id}')">${DELETE_ICON}</button>` : ''}
        </div>
      </div>
    </div>
  </div>`;
}

// ── Water reminder ──────────────────────────────
let lastWaterKey = '';
function getWater() {
  const def = { enabled: false, every: 2, start: '08:00', end: '22:00' };
  if (!currentUser) return def;
  try { return Object.assign(def, JSON.parse(localStorage.getItem(waterKey(currentUser.email)) || '{}')); }
  catch (e) { return def; }
}
function saveWater(w) { localStorage.setItem(waterKey(currentUser.email), JSON.stringify(w)); }
function waterTimes(w) {
  if (!w.enabled) return [];
  const toMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  const out = [];
  for (let t = toMin(w.start); t <= toMin(w.end) && out.length < 24; t += w.every * 60) {
    out.push(`${pad2(Math.floor(t / 60))}:${pad2(t % 60)}`);
  }
  return out;
}
function renderWater() {
  const w = getWater();
  $('waterToggle').checked = w.enabled;
  $('waterCard').classList.toggle('on', w.enabled);
  document.querySelectorAll('#waterEvery .chip').forEach((b) => b.classList.toggle('on', Number(b.dataset.h) === w.every));
  $('waterStart').value = w.start; $('waterEnd').value = w.end;
  $('waterStartText').textContent = fmt12(w.start);
  $('waterEndText').textContent = fmt12(w.end);
}
function waterToggled(on) {
  const w = getWater(); w.enabled = on; saveWater(w); renderWater();
  if (on && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission();
}
function setWaterEvery(h) { const w = getWater(); w.every = h; saveWater(w); renderWater(); }
function setWaterTime(which, v) { if (!v) return; const w = getWater(); w[which] = v; saveWater(w); renderWater(); }
function waterTick() {
  if (!currentUser) return;
  const now = new Date();
  const hm = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
  const key = `${localISO(now)} ${hm}`;
  if (key === lastWaterKey || !waterTimes(getWater()).includes(hm)) return;
  lastWaterKey = key;
  if ('Notification' in window && Notification.permission === 'granted') {
    new Notification('💧 وقت شرب الماء', { body: 'اشرب كوب ماء الآن', icon: 'dawae-icon.png' });
  } else {
    showToast('💧 اشرب كوب ماء الآن');
  }
}

// ── Prescription Compare ─────────────────────────
function comparePrescription() {
  const raw = $('prescriptionInput').value;
  const inputMeds = raw.split('\n').map((l) => l.trim().toLowerCase()).filter(Boolean);
  if (inputMeds.length === 0) return showToast('أدخل أسماء الأدوية أولاً');

  const myMeds = getMeds();
  const available = [], notAvailable = [];
  inputMeds.forEach((inputName) => {
    const found = myMeds.find((m) => m.name.toLowerCase().includes(inputName) || inputName.includes(m.name.toLowerCase()));
    if (found) {
      if (daysUntil(found.expiry) >= 0) available.push({ found: found.name, qty: found.qtyLeft });
      else notAvailable.push({ input: inputName, reason: 'منتهي الصلاحية' });
    } else {
      notAvailable.push({ input: inputName, reason: 'غير موجود في المخزون' });
    }
  });

  const el = $('compareResult');
  const li = (txt, color) => `<div style="color:${color}">• ${txt}</div>`;
  if (notAvailable.length === 0) {
    el.className = 'card result show ok';
    el.innerHTML = `<div class="head" style="color:var(--primary)">✅ جميع أدوية الوصفة متوفرة لديك!</div>` +
      available.map((a) => li(`${esc(a.found)} — متبقي ${a.qty} وحدة`, 'var(--primary)')).join('');
  } else {
    el.className = 'card result show bad';
    el.innerHTML =
      (available.length ? `<div class="head" style="color:var(--primary)">✅ متوفر (${available.length})</div>` +
        available.map((a) => li(`${esc(a.found)} — متبقي ${a.qty} وحدة`, 'var(--primary)')).join('') : '') +
      `<div class="head" style="color:var(--danger)">⛔ يحتاج شراء (${notAvailable.length})</div>` +
      notAvailable.map((n) => li(`${esc(n.input)} — ${n.reason}`, 'var(--danger)')).join('');
  }
}

function renderInventory() {
  const meds = getMeds();
  const el = $('inventoryList');
  $('compareResult').classList.remove('show');
  if (meds.length === 0) { el.innerHTML = '<div class="muted">لا توجد أدوية في المخزون</div>'; return; }
  el.innerHTML = meds.map((m, i) => {
    const days = daysUntil(m.expiry);
    const tag = days < 0 ? '❌' : days <= 30 ? '⚠️' : '✅';
    return `<div class="inv-row"${i === meds.length - 1 ? '' : ''}><b>${esc(m.form || '💊')} ${esc(m.name)}</b><span>${tag} متبقي ${m.qtyLeft} وحدة</span></div>`;
  }).join('');
}

// ── Profile ─────────────────────────────────────
function renderProfile() {
  const meds = getMeds();
  $('profileTotal').textContent    = meds.length;
  $('profileLow').textContent      = meds.filter(isLow).length;
  $('profileExpiring').textContent = meds.filter((m) => { const d = daysUntil(m.expiry); return d >= 0 && d <= 30; }).length;
  $('clearAllBtn').disabled = meds.length === 0;
}

// ── Snackbar ─────────────────────────────────────
let toastTimer;
function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 4000);
}

// ── Init ─────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  goStage('welcome');
  checkSession();

  // Enter key on login
  ['loginEmail', 'loginPassword'].forEach((id) => {
    $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') login(); });
  });

  // خانات الأرقام: أرقام فقط (مع قبول الأرقام العربية) وبحد أقصى للطول
  const limits = { medQtyTotal: 6, medQtyLeft: 6, medExpDay: 2, medExpMonth: 2, medExpYear: 4 };
  Object.entries(limits).forEach(([id, max]) => {
    $(id).addEventListener('input', (e) => { e.target.value = toAscii(e.target.value).replace(/\D/g, '').slice(0, max); });
  });

  setInterval(waterTick, 15000);
});
