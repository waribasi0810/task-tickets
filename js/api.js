// データの読み書き。
// 今はお試しデータ（この端末の localStorage）で動かしている。
// あとで Google Apps Script につなぐときは、この2つの関数の中身だけを差し替える。
//
// タスク1件の形（スプレッドシートの列に対応）
// { id, done, status, name, category, due, duration, priority, memo, startDate }
//   done      … 完了（チェックボックス）
//   status    … ステータス（未着手 / 着手 / ラフ / 線画 / 色塗り / 仕上げ / 完了 / 破棄）
//   startDate … 着手日（もぎった日。新しく足す列）

const KEY = 'task-tickets-mock-v1';
let memory = null; // localStorage が使えない環境用

const pad = n => String(n).padStart(2, '0');
export const fmt = d => `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}`;
export const today = () => fmt(new Date());
const addDays = n => { const d = new Date(); d.setDate(d.getDate() + n); return fmt(d); };

function seed() {
  const t = (id, name, category, due, extra = {}) => ({
    id, done: false, status: '未着手', name, category, due,
    duration: '', priority: '', memo: '', startDate: '', ...extra,
  });
  return [
    t('T001', 'キャラクター立ち絵', 'イラスト', addDays(10), { status: 'ラフ', priority: '高', duration: '8時間', memo: '表情差分3つ' }),
    t('T002', 'SNS用アイコン', 'イラスト', addDays(5), { priority: '中', duration: '3時間' }),
    t('T003', '見積もりへの返信', 'メール', addDays(1), { priority: '高', duration: '15分' }),
    t('T004', '請求書の作成', '書類', addDays(3), { priority: '中', duration: '30分' }),
    t('T005', '打ち合わせ（14:00〜15:00）', '予定', addDays(2), { duration: '60分', memo: 'カレンダーから転記' }),
    t('T006', '画材の買い出し', 'その他', addDays(6), { priority: '低' }),
    t('T007', 'ポートフォリオ更新', 'その他', addDays(-1), { priority: '中', memo: '期限を過ぎた例' }),
  ];
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) { /* 使えないときはメモリで */ }
  return memory || (memory = seed());
}
function save(list) {
  memory = list;
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) { /* noop */ }
}

export async function fetchTasks() {
  const list = load();
  save(list);
  return structuredClone(list);
}

export async function updateTask(id, patch) {
  const list = load();
  const t = list.find(x => x.id === id);
  if (!t) throw new Error('task not found: ' + id);
  Object.assign(t, patch);
  save(list);
  return structuredClone(t);
}

export function resetMock() {
  memory = null;
  try { localStorage.removeItem(KEY); } catch (e) { /* noop */ }
}
