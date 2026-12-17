const season = (() => {
  const body = document.body;
  const canvas = document.querySelector('#snow');
  const splash = document.querySelector('#splash');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const strings = [...document.querySelectorAll('.festoon')];
  const palette = ['#ffbd5b', '#68edc1', '#ff766d', '#a8d7ff', '#ffd78c'];
  const lights = [0,1,4,2,3,0,1,2,4,3];
  let enabled = false;
  let frame = 0;
  let last = 0;
  let flakes = [];
  let context;
  let width;
  let height;
  let ready = false;
  let exitTimer;
  let resizeFrame;
  let introStart;

  function garland(element, index) {
    const arches = Math.max(1, Math.round(width / (index ? 338 : 410)));
    if (element.childElementCount === arches) return;
    const id = 'glow' + index;
    const curve = 'M0 0Q150 37 300 0';
    const lamps = lights.map((tone, i) => {
      const t = (i + .5) / lights.length;
      const x = t * 300;
      const y = 74 * t * (1 - t);
      const angle = 13 * (1 - 2 * t) + 7 * Math.sin(i * 5);
      const color = palette[tone];
      return `<g transform="translate(${x} ${y}) rotate(${angle})" color="${color}">
        <circle class="lamp-light" cy="9" r="20" fill="url(#${id}-${tone})" style="animation-delay:-${(i * 1.37).toFixed(2)}s"/>
        <path fill="#42575c" stroke="#111f27" stroke-width=".7" d="M-2.7-1h5.4v6h-5.4z"/>
        <path fill="currentColor" d="M-2.1 4.5q-2.2 1.6-.9 6.1Q-1.6 15 0 15t3-4.4q1.3-4.5-.9-6.1z"/>
        <path stroke="#fffbea" stroke-width="1.45" stroke-linecap="round" opacity=".9" d="M-1.25 6.5q-.45 2 .55 4"/>
      </g>`;
    }).join('');
    const gradients = palette.map((color, i) => `<radialGradient id="${id}-${i}" color="${color}">
      <stop stop-color="currentColor" stop-opacity=".85"/><stop offset=".32" stop-color="currentColor" stop-opacity=".28"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/>
    </radialGradient>`).join('');
    element.innerHTML = Array.from({length: arches}, (_, i) =>
      `<svg viewBox="0 0 300 38" preserveAspectRatio="none" focusable="false">
        ${i ? '' : '<defs>' + gradients + '</defs>'}
        <path d="${curve}" stroke="#091116" stroke-width="3" fill="none"/>
        <path d="${curve}" stroke="#536770" stroke-width="1" fill="none"/>${lamps}
      </svg>`
    ).join('');
  }

  function draw(delta, time) {
    context.clearRect(0, 0, width, height);
    context.fillStyle = '#e5f7ff';
    const gust = 9 * Math.sin(time / 6500);
    for (const f of flakes) {
      f.y += f.speed * delta;
      f.x += (gust + f.drift + 8 * Math.cos(f.phase + time / 2300)) * delta;
      if (f.y > height + 4) {
        f.y = -4;
        f.x = Math.random() * width;
      }
      if (f.x > width + 5) f.x = -4;
      if (f.x < -5) f.x = width + 4;
      context.globalAlpha = f.alpha * (.86 + .14 * Math.sin(f.phase + time / 1300));
      context.beginPath();
      context.arc(f.x, f.y, f.r, 0, 2 * Math.PI);
      context.fill();
      if (f.r > 1.8) {
        context.globalAlpha *= .16;
        context.beginPath();
        context.arc(f.x, f.y, f.r * 2.2, 0, 2 * Math.PI);
        context.fill();
      }
    }
  }

  function tick(time) {
    if (!last || time - last >= 1000 / 30 - 1) {
      draw(last ? Math.min((time - last) / 1000, .08) : 0, time);
      last = time;
    }
    frame = requestAnimationFrame(tick);
  }

  function run() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    last = 0;
    if (enabled && context && !document.hidden && !motion.matches) frame = requestAnimationFrame(tick);
  }

  function resize() {
    if (!enabled) return;
    const w = innerWidth;
    const h = innerHeight;
    if (w === width && h === height) return;
    width = w;
    height = h;
    strings.forEach((element, index) => {
      if (index || !splash.hidden) garland(element, index);
    });
    if (!context) return;
    const scale = Math.min(devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    context.setTransform(scale, 0, 0, scale, 0, 0);
    flakes = Array.from({length: Math.min(290, Math.max(46, Math.round(w * h / 4850)))}, () => {
      const depth = Math.random() ** 2;
      return {
        x: Math.random() * w, y: Math.random() * h,
        r: .55 + 1.7 * depth, alpha: .34 + .55 * Math.random(),
        speed: 13 + 36 * depth, drift: 8 + Math.random() * 7, phase: Math.random() * Math.PI * 2
      };
    });
    draw(0, 0);
  }

  function winter(value) {
    enabled = Boolean(value);
    body.classList.toggle('winter', enabled);
    canvas.hidden = !enabled;
    if (enabled) {
      if ('CanvasRenderingContext2D' in window) context = canvas.getContext('2d');
      resize();
    } else {
      flakes = [];
      canvas.width = canvas.height = 0;
      width = height = 0;
    }
    run();
  }

  function skip(event) {
    if (event.type === 'keydown' && !['Escape','Enter',' ','Tab'].includes(event.key)) return;
    if (event.key !== 'Tab') event.preventDefault();
    finish(true);
  }

  function finish(instant = false) {
    if (!body.classList.contains('booting')) return;
    clearTimeout(exitTimer);
    document.removeEventListener('keydown', skip, true);
    splash.removeEventListener('click', skip);
    body.classList.remove('booting');
    splash.inert = true;
    if (instant || motion.matches || document.hidden) splash.hidden = true;
    else {
      splash.classList.add('depart');
      setTimeout(() => { splash.hidden = true; }, 390);
    }
  }

  function settle() {
    if (ready || !body.classList.contains('booting')) return;
    ready = true;
    clearTimeout(exitTimer);
    const elapsed = performance.now() - introStart;
    if (motion.matches || document.hidden) finish(true);
    else exitTimer = setTimeout(finish, Math.max(0, 1470 - elapsed));
  }

  function start(settings) {
    introStart = performance.now();
    exitTimer = setTimeout(finish, 4000);
    splash.addEventListener('click', skip);
    document.addEventListener('keydown', skip, true);
    if (!settings.intro) finish(true);
    winter(settings.winter);
  }

  motion.addEventListener('change', () => {
    if (motion.matches) finish(true);
    run();
  });
  document.addEventListener('visibilitychange', run);
  window.addEventListener('resize', () => {
    if (resizeFrame || !enabled) return;
    resizeFrame = requestAnimationFrame(() => { resizeFrame = 0; resize(); });
  });
  return { start, winter, settle };
})();
