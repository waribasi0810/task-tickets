/**
 * Task Tickets ⇔ スプレッドシート の橋渡し役
 *
 * 設置方法は SETUP.md を参照。
 * - スプレッドシートの「拡張機能 → Apps Script」に、このファイルの中身を貼り付ける
 * - スクリプト プロパティ APP_KEY に合言葉を入れる
 * - ウェブアプリとしてデプロイする
 */

// タブと列の対応。列は見出しの名前で探すので、順番は入れ替えてもよい
const SHEETS = {
  task: {
    name: 'やること',
    prefix: 'T', // 自動で振る ID の頭文字（T0001, T0002 …）
    fields: {
      done: '完了', status: 'ステータス', name: 'タスク名', category: '分類',
      due: '期日', duration: '所要時間', priority: '優先度', memo: 'メモ',
      id: 'ID', startDate: '着手日', beforeDiscard: '破棄前の段階',
    },
  },
  project: {
    name: '案件管理',
    prefix: 'P', // P0001, P0002 …
    category: 'イラスト', // このタブの行はすべてイラスト扱い
    fields: {
      status: 'ステータス', client: 'クライアント名', name: '制作内容',
      openDate: '開始日', due: '納期', priority: '優先度', memo: 'メモ',
      id: 'ID', startDate: '着手日', beforeDiscard: '破棄前の段階',
    },
  },
};

// アプリから書き換えてよい列（これ以外は読むだけ）
const WRITABLE = ['status', 'done', 'startDate', 'beforeDiscard'];

/* ===== 入口 ===== */
function doGet(e) {
  return handle_((e && e.parameter) || {});
}
function doPost(e) {
  let body = {};
  try { body = JSON.parse(e.postData.contents); } catch (err) { /* 空のまま */ }
  return handle_(body);
}

function handle_(req) {
  try {
    checkKey_(req.key);
    if (req.action === 'list') return json_({ ok: true, tasks: listAll_() });
    if (req.action === 'update') return json_({ ok: true, task: update_(req.id, req.patch || {}, req.name) });
    throw new Error('不明な操作です: ' + req.action);
  } catch (err) {
    return json_({ ok: false, error: String((err && err.message) || err) });
  }
}

function checkKey_(key) {
  const secret = PropertiesService.getScriptProperties().getProperty('APP_KEY');
  if (!secret) throw new Error('スクリプト プロパティに APP_KEY が設定されていません');
  if (key !== secret) throw new Error('合言葉がちがいます');
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* ===== シートの読み書き ===== */
function readSheet_(kind) {
  const def = SHEETS[kind];
  const sh = SpreadsheetApp.getActive().getSheetByName(def.name);
  if (!sh) throw new Error('「' + def.name + '」タブが見つかりません');
  const values = sh.getDataRange().getValues();
  const header = values[0].map(function (h) { return String(h).trim(); });
  const col = {};
  Object.keys(def.fields).forEach(function (k) {
    const i = header.indexOf(def.fields[k]);
    if (i >= 0) col[k] = i;
  });
  if (col.id === undefined) throw new Error('「' + def.name + '」タブに ID 列がありません');
  if (col.name === undefined) throw new Error('「' + def.name + '」タブに「' + def.fields.name + '」列がありません');
  return { sh: sh, def: def, values: values, col: col };
}

function cell_(v) {
  if (Object.prototype.toString.call(v) === '[object Date]') return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy/MM/dd');
  if (typeof v === 'boolean') return v;
  return String(v == null ? '' : v).trim();
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try { return fn(); } finally { lock.releaseLock(); }
}

// 全タブのタスクを返す。ID が空の行には ID を振る
function listAll_() {
  return withLock_(function () {
    const out = [];
    const seen = {}; // 同じ ID が2回出てきたら（行をコピーしたときなど）、あとの行に新しい ID を振る
    Object.keys(SHEETS).forEach(function (kind) {
      const s = readSheet_(kind);
      const re = new RegExp('^' + s.def.prefix + '(\\d+)$');
      let max = 0;
      s.values.slice(1).forEach(function (row) {
        const m = String(row[s.col.id]).trim().match(re);
        if (m) max = Math.max(max, Number(m[1]));
      });
      for (let r = 1; r < s.values.length; r++) {
        const row = s.values[r];
        if (!String(row[s.col.name] || '').trim()) continue; // 空行は飛ばす
        let id = String(row[s.col.id]).trim();
        if (!id || seen[id]) {
          max += 1;
          id = s.def.prefix + ('0000' + max).slice(-4);
          s.sh.getRange(r + 1, s.col.id + 1).setValue(id);
        }
        seen[id] = true;
        const t = { id: id, source: kind };
        Object.keys(s.col).forEach(function (k) { if (k !== 'id') t[k] = cell_(row[s.col[k]]); });
        if (s.def.category) t.category = s.def.category;
        t.status = t.status || '未着手';
        t.done = t.done === true;
        out.push(t);
      }
    });
    return out;
  });
}

// ID のタスクの、書き換えてよい列だけを更新する。
// 別の行を書き換えないように、ID に加えてタスク名（制作内容）も一致するか確かめる。
function update_(id, patch, name) {
  if (!id) throw new Error('ID がありません');
  return withLock_(function () {
    const hits = [];
    Object.keys(SHEETS).forEach(function (kind) {
      const s = readSheet_(kind);
      for (let r = 1; r < s.values.length; r++) {
        if (String(s.values[r][s.col.id]).trim() === String(id)) hits.push({ s: s, r: r });
      }
    });
    if (hits.length === 0) throw new Error('ID ' + id + ' のタスクが見つかりません。「更新」を押してください');
    if (hits.length > 1) throw new Error('ID ' + id + ' が複数の行にあります。「更新」を押すと振り直されます');
    const s = hits[0].s, r = hits[0].r;
    if (name != null && String(s.values[r][s.col.name]).trim() !== String(name).trim()) {
      throw new Error('シートの内容が変わっています。「更新」を押してから、もう一度操作してください');
    }
    WRITABLE.forEach(function (key) {
      if (!(key in patch) || s.col[key] === undefined) return; // 列がないタブでは無視
      const v = key === 'done' ? !!patch[key] : String(patch[key] == null ? '' : patch[key]);
      s.sh.getRange(r + 1, s.col[key] + 1).setValue(v);
    });
    return { id: id };
  });
}
