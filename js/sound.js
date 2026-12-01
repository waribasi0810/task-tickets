// 効果音（Web Audio でノイズを合成。音声ファイル不要）
// ブラウザは「指を離した瞬間」などにならないと音を出させてくれないので、
// ページのどこかをタップした時点で準備する。
let ac, noise, unlocked = false;
const listeners = new Set();

export function onChange(fn) { listeners.add(fn); }
export const isOn = () => unlocked;

export function unlock() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  if (!ac) {
    ac = new AC();
    noise = ac.createBuffer(1, ac.sampleRate * 0.5, ac.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    ac.onstatechange = notify;
  }
  if (ac.state !== 'running') ac.resume();
  const s = ac.createBufferSource(); // iOS向け：無音を一度鳴らす
  s.buffer = ac.createBuffer(1, 1, ac.sampleRate);
  s.connect(ac.destination); s.start(0);
  setTimeout(notify, 50);
}
function notify() {
  unlocked = !!ac && ac.state === 'running';
  listeners.forEach(fn => fn(unlocked));
}
['pointerup', 'touchend', 'click', 'keydown'].forEach(ev =>
  document.addEventListener(ev, unlock, { capture: true, passive: true }));

function burst(when, dur, freq, q, gain, type = 'bandpass') {
  if (!unlocked) return;
  const src = ac.createBufferSource(); src.buffer = noise;
  const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, when);
  g.gain.exponentialRampToValueAtTime(gain, when + 0.003);
  g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
  src.connect(f).connect(g).connect(ac.destination);
  src.start(when, Math.random() * 0.4, dur + 0.02);
}

// ミシン線の穴を1つ破る「ぷつっ」
export function tick(i = 0) {
  if (!unlocked) return;
  const t = ac.currentTime + i * 0.014 + Math.random() * 0.006;
  burst(t, 0.03 + Math.random() * 0.03, 1800 + Math.random() * 2600, 0.9, 0.25 + Math.random() * 0.25);
}
// 切り離れる「ぴりっ」
export function rip() {
  if (!unlocked) return;
  const t = ac.currentTime;
  for (let i = 0; i < 4; i++) burst(t + i * 0.018, 0.08, 2200 + i * 500, 0.7, 0.35);
}
// ハンコの「ぽんっ」
export function stamp() {
  if (!unlocked) return;
  const t = ac.currentTime;
  burst(t, 0.09, 380, 0.7, 0.9, 'lowpass');
  const o = ac.createOscillator(), g = ac.createGain();
  o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(70, t + 0.12);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.5, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
  o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.2);
}
