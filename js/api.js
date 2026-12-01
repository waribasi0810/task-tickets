// データの読み書き。
// 「シートにつなぐ」で URL と合言葉が保存されていれば Google Apps Script 経由でシートを読み書きし、
// なければお試しデータ（この端末の localStorage）で動く。
//
// タスク1件の形
// { id, source, done, status, name, category, client, openDate, due, duration, priority, memo, startDate, beforeDiscard }
//   source        … 'task'（やることタブ）/ 'project'（案件管理タブ）
//   startDate     … 着手日（もぎった日）
//   beforeDiscard … 破棄前の段階
//   openDate      … 開始日（案件のみ。この日より前はチケット置き場に出さない）

const MOCK_KEY = 'task-tickets-mock-v2';
const CONFIG_KEY = 'task-tickets-config';
let memory = null; // localStorage が使えない環境用

const pad = n => String(n).padStart(2, '0');
export const fmt = d => `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}`;
export const today = () => fmt(new Date());
const addDays = n => { const d = new Date(); d.setDate(d.getDate() + n); return fmt(d); };

/* ===== 接続設定（URL と合言葉はこの端末だけに保存。コードには書かない） ===== */
export function getConfig() {
  try { return JSON.parse(localStorage.getItem(CONFIG_KEY)) || null; } catch (e) { return null; }
}
export function setConfig(cfg) {
  try {
    if (cfg) localStorage.setItem(CONFIG_KEY, JSON.stringify(cfg));
    else localStorage.removeItem(CONFIG_KEY);
  } catch (e) { /* noop */ }
}
export const isConnected = () => !!getConfig();

async function callSheet(method, payload) {
  const { url, key } = getConfig();
  let res;
  if (method === 'GET') {
    const q = new URLSearchParams({ ...payload, key });
    res = await fetch(`${url}?${q}`);
  } else {
    // text/plain にすると Apps Script でも事前確認なしで送れる
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ ...payload, key }),
    });
  }
  const data = await res.json();
  if (!data.ok) throw new Error(data.error || '読み込みに失敗しました');
  return data;
}

/* ===== 公開する関数 ===== */
// シートの日付は「Sun Dec 20 2026 00:00:00 GMT+0900 (日本標準時)」のような形で届くことがあるので、
// どんな形でも yyyy/MM/dd にそろえる
const MONTHS = { Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12 };
export function normalizeDate(v) {
  const s = String(v ?? '').trim();
  if (!s) return '';
  let m = s.match(/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})/); // 2026/12/20, 2026-12-20
  if (m) return `${m[1]}/${pad(m[2])}/${pad(m[3])}`;
  m = s.match(/([A-Z][a-z]{2}) (\d{1,2}) (\d{4})/); // Sun Dec 20 2026 …
  if (m && MONTHS[m[1]]) return `${m[3]}/${pad(MONTHS[m[1]])}/${pad(m[2])}`;
  return s;
}
const DATE_FIELDS = ['due', 'openDate', 'startDate'];

export async function fetchTasks() {
  if (isConnected()) {
    const tasks = (await callSheet('GET', { action: 'list' })).tasks;
    tasks.forEach(t => DATE_FIELDS.forEach(k => { if (k in t) t[k] = normalizeDate(t[k]); }));
    return tasks;
  }
  const list = loadMock();
  saveMock(list);
  return structuredClone(list);
}

// name は取り違え防止用。シート側で ID とタスク名の両方が一致した行だけを書き換える
export async function updateTask(id, patch, name) {
  if (isConnected()) return callSheet('POST', { action: 'update', id, patch, name });
  const list = loadMock();
  const t = list.find(x => x.id === id);
  if (!t) throw new Error('task not found: ' + id);
  Object.assign(t, patch);
  saveMock(list);
  return structuredClone(t);
}

export function resetMock() {
  memory = null;
  try { localStorage.removeItem(MOCK_KEY); } catch (e) { /* noop */ }
}

/* ===== お試しデータ ===== */
function seed() {
  const t = (id, name, category, due, extra = {}) => ({
    id, source: 'task', done: false, status: '未着手', name, category, due,
    duration: '', priority: '', memo: '', startDate: '', beforeDiscard: '', ...extra,
  });
  const p = (id, name, client, openDate, due, extra = {}) => ({
    ...t(id, name, 'イラスト', due), source: 'project', client, openDate, ...extra,
  });
  return [
    p('P0001', 'キャラクター立ち絵', 'サンプル商店', addDays(-3), addDays(10), { status: 'ラフ', priority: '高', memo: '表情差分3つ' }),
    p('P0002', 'SNS用アイコン', 'サンプル企画', addDays(0), addDays(5), { priority: '中' }),
    p('P0003', 'ポスターイラスト', 'サンプル出版', addDays(4), addDays(20), { priority: '低', memo: '開始日前なので置き場に出ない例' }),
    t('T0001', '見積もりへの返信', 'メール', addDays(1), { priority: '高', duration: '15分' }),
    t('T0002', '請求書の作成', '書類', addDays(3), { priority: '中', duration: '30分' }),
    t('T0003', '打ち合わせ（14:00〜15:00）', '予定', addDays(2), { duration: '60分', memo: 'カレンダーから転記' }),
    t('T0004', '画材の買い出し', 'その他', addDays(6), { priority: '低' }),
    t('T0005', 'ポートフォリオ更新', 'その他', addDays(-1), { priority: '中', memo: '期限を過ぎた例' }),
  ];
}
function loadMock() {
  try {
    const raw = localStorage.getItem(MOCK_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) { /* 使えないときはメモリで */ }
  return memory || (memory = seed());
}
function saveMock(list) {
  memory = list;
  try { localStorage.setItem(MOCK_KEY, JSON.stringify(list)); } catch (e) { /* noop */ }
}
