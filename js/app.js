import * as api from './api.js';
import * as sound from './sound.js';
import { makeTearable } from './tear.js';

/* ===== 決まりごと ===== */
// イラストの段階。もぎると「着手」、ハンコを押すたびに1つ進む
const ILLUST = 'イラスト';
const ILLUST_STEPS = ['着手', 'ラフ', '線画', '色塗り', '仕上げ', '完了'];
const CLOSED = new Set(['完了', '破棄']);

// 分類ごとの色 [紙の色, 柄の色]
const COLORS = {
  'イラスト': ['#f8cdbf', '#efb3a2'], // ピンク
  'メール':   ['#cfe0f2', '#a8c6e6'], // 水色
  '書類':     ['#f6e6b4', '#ecd28a'], // レモン
  '予定':     ['#cfe8d9', '#a9d3bb'], // ミント
  'その他':   ['#ddd3ee', '#c2b2e0'], // ラベンダー
};
const DEFAULT_COLOR = ['#e4dfdb', '#cfc7c1']; // 知らない分類

/* ===== 状態 ===== */
let tasks = [];
const $ = s => document.querySelector(s);
const find = id => tasks.find(t => t.id === id);

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const colorStyle = t => { const [p, d] = COLORS[t.category] || DEFAULT_COLOR; return `--paper:${p};--paper-dark:${d}`; };
const shortDate = s => (s || '').slice(2); // yyyy/MM/dd → yy/MM/dd
const untilText = t => t.due ? (t.category === '予定' ? t.due : `${t.due} まで`) : '期日なし';
const isOverdue = t => t.due && t.due < api.today();

function slotsFor(t) { return t.category === ILLUST ? ILLUST_STEPS.slice(1) : ['完了']; }
function filled(t) {
  if (t.category === ILLUST) return Math.max(0, ILLUST_STEPS.indexOf(t.status));
  return t.status === '完了' ? 1 : 0;
}
function nextStatus(t) {
  if (t.category !== ILLUST) return '完了';
  const i = Math.max(0, ILLUST_STEPS.indexOf(t.status));
  return ILLUST_STEPS[Math.min(i + 1, ILLUST_STEPS.length - 1)];
}

/* ===== 描画 ===== */
function ticketHTML(t) {
  const shortDue = t.due ? (t.category === '予定' ? shortDate(t.due) : `${shortDate(t.due)} まで`) : '—';
  const type = t.category === ILLUST && t.status !== '未着手' ? `${t.category}・${t.status}済` : t.category;
  const chips = [t.priority && `優先度 ${t.priority}`, t.duration && t.duration !== '不明' && `所要 ${t.duration}`]
    .filter(Boolean).map(c => `<span class="chip">${esc(c)}</span>`).join('');
  return `
  <article class="ticket-wrap" data-id="${esc(t.id)}" style="${colorStyle(t)}">
    <div class="ticket">
      <div class="main-wrap"><div class="main paper">
        <div class="title">TICKET FOR YOU</div>
        <div class="row name">
          <div class="label"><span class="ico"></span>NAME<small>なまえ</small></div>
          <div class="field"><span>${esc(t.name)}</span></div>
        </div>
        <div class="row sub">
          <div class="label"><span class="ico"></span>DATE<small>有効期限</small></div>
          <div class="field date-field ${isOverdue(t) ? 'overdue' : ''}"><span>${esc(shortDue)}</span></div>
          <div class="label"><span class="ico"></span>TYPE<small>種類</small></div>
          <div class="field"><span>${esc(type)}</span></div>
        </div>
        <div class="meta">${chips}<span class="memo">${esc(t.memo)}</span></div>
      </div></div>
      <div class="stub-wrap">
        <div class="stub paper stub-pattern">
          <div class="motto">${esc(t.name)}</div>
          <div class="date">${esc(untilText(t))}</div>
          <div class="day">${esc(t.status)}</div>
        </div>
      </div>
    </div>
  </article>`;
}

function stubHTML(t) {
  const n = filled(t);
  const slots = slotsFor(t).map((label, i) => `
    <li><button class="slot ${i < n ? 'stamped' : ''}" data-i="${i}" ${i === n ? '' : 'disabled'}
        style="--rot:${(i * 37 % 17) - 10}deg" aria-label="${esc(label)}のハンコ">
      <span class="label-text">${esc(label)}</span><span class="ink">${esc(label)}</span>
    </button></li>`).join('');
  return `
  <article class="stubcard" data-id="${esc(t.id)}" style="${colorStyle(t)}">
    <div class="sc-paper">
      <div class="sc paper stub-pattern">
        <div class="sc-name">${esc(t.name)}</div>
        <div class="sc-date">${esc(untilText(t))}</div>
        <ol class="slots">${slots}</ol>
      </div>
    </div>
    <div class="sc-actions">
      <button class="mini tomorrow">明日に送る</button>
      <button class="mini discard">破棄</button>
    </div>
  </article>`;
}

const byDue = (a, b) => (a.due || '9999').localeCompare(b.due || '9999');

function render(arrivedId) {
  const t0 = api.today();
  const rack = tasks.filter(t => !CLOSED.has(t.status) && t.startDate !== t0).sort(byDue);
  const active = tasks.filter(t => !CLOSED.has(t.status) && t.startDate === t0).sort(byDue);
  const done = tasks.filter(t => t.status === '完了' && t.startDate === t0);

  $('#rack-list').innerHTML = rack.map(ticketHTML).join('') || '<p class="empty">チケットはぜんぶもぎりました</p>';
  $('#today-list').innerHTML = active.map(stubHTML).join('') || '<p class="empty">まだ半券がありません。<br>チケット置き場でもぎってね</p>';
  $('#done-list').innerHTML = done.map(stubHTML).join('');
  $('#done-title').hidden = done.length === 0;
  $('#rack-count').textContent = rack.length;
  $('#today-count').textContent = active.length;

  document.querySelectorAll('#rack-list .ticket-wrap').forEach(el => {
    makeTearable(el.querySelector('.stub-wrap'), el, () => tear(el.dataset.id, el));
  });
  if (arrivedId) document.querySelector(`#today-list [data-id="${CSS.escape(arrivedId)}"]`)?.classList.add('arrive');
}

/* ===== 操作 ===== */
async function change(id, patch, message) {
  const t = find(id);
  const before = { ...t };
  Object.assign(t, patch);
  try {
    await api.updateTask(id, patch);
  } catch (e) {
    Object.assign(t, before);
    render();
    toast('保存できませんでした');
    return;
  }
  if (message) toast(message, async () => {
    const back = {};
    for (const k of Object.keys(patch)) back[k] = before[k];
    Object.assign(t, back);
    await api.updateTask(id, back);
    render();
  });
}

// もぎった → 今日やることへ
async function tear(id, el) {
  const t = find(id);
  el.classList.add('leaving');
  await change(id, { startDate: api.today(), status: t.status === '未着手' ? '着手' : t.status },
    `「${t.name}」を今日やることに追加しました`);
  setTimeout(() => {
    render(id);
    const tab = document.querySelector('.tab[data-tab="today"]');
    tab.classList.remove('bump'); void tab.offsetWidth; tab.classList.add('bump');
  }, 300);
}

// ハンコ → 1段階進む（イラスト以外は完了）
async function stamp(id, btn) {
  const t = find(id);
  btn.classList.add('stamped', 'pressing');
  btn.disabled = true;
  sound.stamp();
  if (navigator.vibrate) navigator.vibrate(12);
  const ns = nextStatus(t);
  await change(id, { status: ns, done: ns === '完了' },
    ns === '完了' ? `「${t.name}」を完了にしました` : `「${t.name}」が${ns}まで進みました`);
  setTimeout(() => {
    if (ns === '完了') {
      btn.closest('.stubcard').classList.add('leaving');
      setTimeout(() => render(), 400);
    } else render();
  }, ns === '完了' ? 600 : 350);
}

// 青いハンコ → 破棄
async function discard(id, card) {
  const t = find(id);
  const ink = document.createElement('div');
  ink.className = 'discard-ink'; ink.textContent = '破棄';
  card.querySelector('.sc-paper').append(ink);
  card.querySelectorAll('button').forEach(b => b.disabled = true);
  sound.stamp();
  await change(id, { status: '破棄', done: false }, `「${t.name}」を破棄しました`);
  setTimeout(() => { card.classList.add('leaving'); setTimeout(() => render(), 400); }, 700);
}

// 明日に送る → チケット置き場に戻す
async function sendTomorrow(id, card) {
  const t = find(id);
  card.classList.add('leaving');
  await change(id, { startDate: '' }, `「${t.name}」をチケット置き場に戻しました`);
  setTimeout(() => render(), 400);
}

$('#today').addEventListener('click', e => {
  const card = e.target.closest('.stubcard');
  if (!card || card.closest('.done')) return;
  const id = card.dataset.id;
  const slot = e.target.closest('.slot');
  if (slot && !slot.disabled) return stamp(id, slot);
  if (e.target.closest('.discard')) return discard(id, card);
  if (e.target.closest('.tomorrow')) return sendTomorrow(id, card);
});

/* ===== タブ ===== */
document.querySelectorAll('.tab').forEach(tab => tab.addEventListener('click', () => {
  document.querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x === tab));
  document.querySelectorAll('.panel').forEach(p => p.classList.toggle('active', p.dataset.panel === tab.dataset.tab));
}));

/* ===== トースト ===== */
let toastTimer;
function toast(text, undo) {
  const el = $('#toast');
  $('#toast-text').textContent = text;
  const btn = $('#toast-undo');
  btn.hidden = !undo;
  btn.onclick = undo ? () => { el.hidden = true; undo(); } : null;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 5000);
}

/* ===== 音ボタン ===== */
sound.onChange(on => { $('#sound').textContent = on ? '🔊 音あり' : '🔇 音オフ'; });

/* ===== 更新 ===== */
async function refresh(showToast) {
  tasks = await api.fetchTasks();
  render();
  if (showToast) toast('最新の状態に更新しました');
}
$('#refresh').addEventListener('click', () => refresh(true));
$('#reset-mock').addEventListener('click', () => { api.resetMock(); refresh(true); });

refresh();
