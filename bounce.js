// Drag a photo circle and every circle comes loose and bounces around the screen.
// Circles bounce off the window edges and off each other. While loose, photo
// circles can be grabbed and thrown; the labeled circles stay clickable links.

(() => {
  const circles = [...document.querySelectorAll('.circle')];
  const tidyBtn = document.querySelector('.tidy');
  const DRAG_START = 6;        // px of movement before a press counts as a drag
  const MIN_SPEED = 90;        // px/s, so circles never quite come to rest
  const CRUISE = 220;          // px/s, faster circles ease back down to this
  const MAX_THROW = 1000;      // px/s, cap on throw speed

  let bodies = [];             // { el, x, y, vx, vy, r }  (x, y = top-left, px)
  let loose = false;
  let rafId = 0;
  let last = 0;
  let drag = null;             // { body, offX, offY, samples: [{x, y, t}] }

  const place = b => { b.el.style.transform = `translate(${b.x}px, ${b.y}px)`; };
  const rand = (a, b) => a + Math.random() * (b - a);

  function letLoose() {
    if (loose) return;
    loose = true;
    bodies = circles.map(el => {
      const r = el.getBoundingClientRect();
      const angle = rand(0, Math.PI * 2);
      const speed = rand(150, 280);
      return { el, x: r.left, y: r.top, r: r.width / 2, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed };
    });
    for (const b of bodies) {
      b.el.classList.remove('settling');
      b.el.classList.add('loose');
      place(b);
    }
    tidyBtn.classList.add('show');
    last = performance.now();
    rafId = requestAnimationFrame(step);
  }

  function step(now) {
    const dt = Math.min((now - last) / 1000, 1 / 30);
    last = now;
    const W = window.innerWidth, H = window.innerHeight;

    for (const b of bodies) {
      if (drag && drag.body === b) continue;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      const d = b.r * 2;
      if (b.x < 0)     { b.x = 0;     b.vx =  Math.abs(b.vx); }
      if (b.x > W - d) { b.x = W - d; b.vx = -Math.abs(b.vx); }
      if (b.y < 0)     { b.y = 0;     b.vy =  Math.abs(b.vy); }
      if (b.y > H - d) { b.y = H - d; b.vy = -Math.abs(b.vy); }
    }

    // circle-vs-circle: equal masses, elastic
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        const a = bodies[i], c = bodies[j];
        const dx = (c.x + c.r) - (a.x + a.r);
        const dy = (c.y + c.r) - (a.y + a.r);
        const minDist = a.r + c.r;
        const dist2 = dx * dx + dy * dy;
        if (dist2 >= minDist * minDist || dist2 === 0) continue;
        const dist = Math.sqrt(dist2);
        const nx = dx / dist, ny = dy / dist;
        const overlap = minDist - dist;
        const aHeld = drag && drag.body === a, cHeld = drag && drag.body === c;
        // push apart (a held circle doesn't move)
        if (aHeld)      { c.x += nx * overlap; c.y += ny * overlap; }
        else if (cHeld) { a.x -= nx * overlap; a.y -= ny * overlap; }
        else { a.x -= nx * overlap / 2; a.y -= ny * overlap / 2; c.x += nx * overlap / 2; c.y += ny * overlap / 2; }
        // swap velocity along the normal if they're approaching
        const rel = (c.vx - a.vx) * nx + (c.vy - a.vy) * ny;
        if (rel < 0) {
          if (aHeld)      { c.vx -= 2 * rel * nx; c.vy -= 2 * rel * ny; }
          else if (cHeld) { a.vx += 2 * rel * nx; a.vy += 2 * rel * ny; }
          else { a.vx += rel * nx; a.vy += rel * ny; c.vx -= rel * nx; c.vy -= rel * ny; }
        }
      }
    }

    for (const b of bodies) {
      const s = Math.hypot(b.vx, b.vy);
      if (s < MIN_SPEED && !(drag && drag.body === b)) {
        if (s === 0) { const a = rand(0, Math.PI * 2); b.vx = Math.cos(a); b.vy = Math.sin(a); }
        const k = MIN_SPEED / Math.max(s, 1);
        b.vx *= k; b.vy *= k;
      } else if (s > CRUISE) {
        // gentle drag on fast circles so throws settle back to a calm drift
        const k = Math.max(1 - 1.2 * dt, CRUISE / s);
        b.vx *= k; b.vy *= k;
      }
      place(b);
    }
    rafId = requestAnimationFrame(step);
  }

  function putBack() {
    if (!loose) return;
    cancelAnimationFrame(rafId);
    drag = null;
    tidyBtn.classList.remove('show');
    for (const b of bodies) {
      const cell = b.el.parentElement.getBoundingClientRect();
      b.el.classList.add('settling');
      b.el.style.transform = `translate(${cell.left}px, ${cell.top}px)`;
    }
    setTimeout(() => {
      for (const b of bodies) {
        b.el.classList.remove('loose', 'settling', 'dragging');
        b.el.style.transform = '';
      }
      bodies = [];
      loose = false;
    }, 750);
  }

  // --- dragging photo circles ---
  for (const el of document.querySelectorAll('.photo')) {
    el.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      el.setPointerCapture(e.pointerId);
      const start = { x: e.clientX, y: e.clientY };
      let started = false;

      const move = ev => {
        if (!started) {
          if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < DRAG_START) return;
          started = true;
          letLoose();
          const body = bodies.find(b => b.el === el);
          if (!body) return;
          drag = { body, offX: start.x - body.x, offY: start.y - body.y, samples: [] };
          body.vx = body.vy = 0;
          el.classList.add('dragging');
        }
        if (!drag) return;
        const b = drag.body;
        b.x = ev.clientX - drag.offX;
        b.y = ev.clientY - drag.offY;
        drag.samples.push({ x: ev.clientX, y: ev.clientY, t: performance.now() });
        if (drag.samples.length > 6) drag.samples.shift();
      };

      const up = () => {
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);
        el.removeEventListener('pointercancel', up);
        el.classList.remove('dragging');
        if (!drag) return;
        const s = drag.samples;
        const b = drag.body;
        if (s.length >= 2) {
          const first = s[0], lastS = s[s.length - 1];
          const t = Math.max((lastS.t - first.t) / 1000, 0.016);
          b.vx = (lastS.x - first.x) / t;
          b.vy = (lastS.y - first.y) / t;
          const sp = Math.hypot(b.vx, b.vy);
          if (sp > MAX_THROW) { b.vx *= MAX_THROW / sp; b.vy *= MAX_THROW / sp; }
        }
        drag = null;
      };

      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
    });
  }

  tidyBtn.addEventListener('click', putBack);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') putBack(); });
})();
