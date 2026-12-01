// 半券をもぎる動き
import * as sound from './sound.js';

const TEAR_LENGTH = 0.5; // 半券の高さの何倍引っぱると切れきるか（小さいほど短いストローク）

export function makeTearable(stub, container, onTorn) {
  let progress = 0, dragging = false, detached = false, finished = false;
  let sx = 0, sy = 0, dX = 0, dY = 0, dTheta = 0, theta = 0;

  const H = () => stub.offsetHeight;
  const holeGap = () => container.clientWidth * 0.022; // CSS の --hole-gap (2.2cqw)

  function apply(th, tx = 0, ty = 0) {
    // 回転の支点＝裂けている先端。上側だけがめくれて離れていく
    stub.style.transformOrigin = `0px ${progress * H()}px`;
    stub.style.transform = `translate(${tx}px, ${ty}px) rotate(${th}deg)`;
  }

  stub.addEventListener('pointerdown', e => {
    if (finished) return;
    if (e.pointerType === 'mouse') sound.unlock();
    dragging = true;
    stub.setPointerCapture(e.pointerId);
    stub.classList.add('grabbing');
    stub.style.transition = 'none';
    sx = e.clientX; sy = e.clientY;
  });

  stub.addEventListener('pointermove', e => {
    if (!dragging) return;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    if (!detached) {
      const pull = Math.max(0, dx * 0.75 + dy * 0.65);
      const np = Math.min(1, Math.max(0, (pull - 6) / (H() * TEAR_LENGTH)));
      if (np > progress) {
        const gap = holeGap();
        const holes = Math.floor(np * H() / gap) - Math.floor(progress * H() / gap);
        for (let i = 0; i < Math.min(holes, 6); i++) sound.tick(i);
        if (holes > 0 && navigator.vibrate) navigator.vibrate(4);
        progress = np;
      }
      theta = Math.min(pull * 0.16, 2 + progress * 16);
      apply(theta);
      if (progress >= 1) {
        detached = true; dX = dx; dY = dy; dTheta = theta;
        sound.rip();
        if (navigator.vibrate) navigator.vibrate(18);
      }
    } else {
      const tx = dx - dX, ty = dy - dY;
      theta = dTheta + tx * 0.04;
      apply(theta, tx, ty);
    }
  });

  function release(e) {
    if (!dragging) return;
    dragging = false;
    stub.classList.remove('grabbing');
    if (detached) {
      finished = true;
      const tx = e.clientX - sx - dX, ty = e.clientY - sy - dY;
      stub.style.transition = 'transform .8s cubic-bezier(.45,0,.8,.6), opacity .8s ease-in';
      apply(theta + 30, tx + 30, ty + 400);
      stub.style.opacity = '0';
      setTimeout(onTorn, 550);
    } else {
      stub.style.transition = 'transform .45s cubic-bezier(.3,1.6,.5,1)';
      apply(progress * 5);
    }
  }
  stub.addEventListener('pointerup', release);
  stub.addEventListener('pointercancel', release);
}
