/* Cut film engine. A release (plain data) becomes a ~35 s film on a 1280×720 canvas.
   draw(ctx, t) is pure — the same code previews, plays, and exports to MP4.
   No ctx.filter blur (it stalls weaker GPUs): motion smear is three ghost copies instead. */
export const CutFilm = (() => {
  const W = 1280, H = 720;
  const FONT = '"Schibsted Grotesk", system-ui, sans-serif';
  const ease = {
    out: (x) => 1 - Math.pow(1 - x, 4),
    inOut: (x) => (x < .5 ? 8 * x ** 4 : 1 - Math.pow(-2 * x + 2, 4) / 2),
    back: (x) => (x <= 0 ? 0 : 1 + 2.9 * Math.pow(x - 1, 3) + 1.9 * Math.pow(x - 1, 2)),
  };
  const clamp01 = (x) => Math.max(0, Math.min(1, x));
  const seg = (t, a, b) => clamp01((t - a) / (b - a));
  const rgbCache = {};
  function rgba(hex, a) {
    let c = rgbCache[hex];
    if (!c) { const n = parseInt(hex.slice(1), 16); c = rgbCache[hex] = [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
    return `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  }
  const AV = ['#ff5b1f', '#2684ff', '#4bce97', '#a28dff', '#f5cd47', '#ff8f73', '#6cc3e0'];
  const LOOKS = {
    premiere: { dark: '#0c0c0b', light: '#f4efe6', card: '#ffffff' },
    daylight: { dark: '#13233b', light: '#fbfaf7', card: '#ffffff' },
    noir: { dark: '#060606', light: '#e9e8e4', card: '#ffffff' },
  };
  const SCENES = [['Title', 4, 'dark'], ['Shipped', 5, 'light'], ['Highlights', 6, 'dark'], ['The big one', 6, 'accent'], ['Numbers', 5, 'light'], ['Credits', 6, 'dark'], ['Out now', 3, 'light']];

  function txt(ctx, s, x, y, size, weight, color, p = 1, dx = 1, dy = 0, track = 0) {
    if (p <= 0) return;
    const e = ease.out(p), a0 = ctx.globalAlpha;
    ctx.font = `${weight} ${size}px ${FONT}`; ctx.letterSpacing = track + 'px'; ctx.fillStyle = color;
    const ox = (1 - e) * size * .8 * dx, oy = (1 - e) * size * .8 * dy;
    if (e < .995) for (let k = 3; k >= 1; k--) {
      ctx.globalAlpha = a0 * e * .15 * (4 - k) / 3;
      ctx.fillText(s, x + ox + k * (1 - e) * size * .22 * dx, y + oy + k * (1 - e) * size * .22 * dy);
    }
    ctx.globalAlpha = a0 * e; ctx.fillText(s, x + ox, y + oy);
    ctx.globalAlpha = a0; ctx.letterSpacing = '0px';
  }
  function wrap(ctx, s, maxW) {
    const out = []; let line = '';
    for (const w of s.split(' ')) { const t = line ? line + ' ' + w : w; if (ctx.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t; }
    if (line) out.push(line); return out;
  }
  function fit(ctx, s, weight, maxW, maxSize) {
    ctx.font = `${weight} ${maxSize}px ${FONT}`; const w = ctx.measureText(s).width;
    return w > maxW ? Math.floor(maxSize * maxW / w) : maxSize;
  }
  function clip(ctx, s, maxW) {
    if (ctx.measureText(s).width <= maxW) return s;
    while (s.length > 3 && ctx.measureText(s + '…').width > maxW) s = s.slice(0, -1);
    return s + '…';
  }

  // durs: seconds per scene, fitted to the narration (see narrator.fitScenes)
  function make(c, lookName = 'premiere', durs) {
    const L = LOOKS[lookName] || LOOKS.premiere;
    const A = lookName === 'noir' ? '#d9d7d1' : c.accent;
    const B = lookName === 'noir' ? '#8a8a86' : (c.alt || '#2684ff');
    const bgOf = { dark: L.dark, light: L.light, accent: A };
    let acc = 0;
    const scenes = SCENES.map(([name, d0, kind], i) => { const d = durs && durs[i] ? durs[i] : d0; const s = { name, t0: acc, t1: acc + d, d, kind }; acc += d; return s; });
    const len = acc;
    const isSprint = c.kind === 'sprint';

    const DRAW = [
      // 1 · title
      (ctx, s, d, fg) => {
        ctx.fillStyle = A; ctx.fillRect(0, 300, W * ease.inOut(seg(s, 0, .8)), 8);
        txt(ctx, c.project.toUpperCase(), 96, 262, 28, 600, rgba(fg, .6), seg(s, .3, 1.2), 1, 0, 6);
        txt(ctx, c.name, 84, 522, fit(ctx, c.name, 600, 1080, 230), 600, fg, seg(s, .5, 1.6));
        txt(ctx, (isSprint ? 'Closed ' : 'Released ') + c.date, 96, 594, 30, 400, rgba(fg, .6), seg(s, 1.1, 2));
      },
      // 2 · shipped
      (ctx, s, d, fg) => {
        const n = Math.round(c.count * ease.out(seg(s, .1, 2)));
        ctx.font = `600 300px ${FONT}`; ctx.letterSpacing = '-14px'; ctx.fillStyle = fg; ctx.fillText(String(n), 72, 400); ctx.letterSpacing = '0px';
        txt(ctx, 'work items shipped', 92, 474, 46, 500, fg, seg(s, .4, 1.2));
        txt(ctx, 'over ' + c.span + '.', 92, 532, 46, 500, rgba(fg, .45), seg(s, .7, 1.5));
        for (let k = 0; k < 6; k++) {
          const p = ease.out(seg(s, .6 + k * .16, 1.4 + k * .16)); if (p <= 0) continue;
          const y = 112 + k * 84, x = 770 + (1 - p) * 320, it = c.items[k];
          ctx.globalAlpha = p; ctx.shadowColor = 'rgba(0,0,0,.09)'; ctx.shadowBlur = 26; ctx.shadowOffsetY = 10;
          ctx.fillStyle = L.card; ctx.beginPath(); ctx.roundRect(x, y, 440, 66, 14); ctx.fill(); ctx.shadowColor = 'transparent';
          ctx.fillStyle = k % 3 === 0 ? A : B; ctx.beginPath(); ctx.roundRect(x + 18, y + 25, 16, 16, 4); ctx.fill();
          ctx.fillStyle = rgba(L.dark, .42); ctx.font = `600 13px ${FONT}`; ctx.fillText(it.key, x + 48, y + 29);
          ctx.fillStyle = L.dark; ctx.font = `500 18px ${FONT}`; ctx.fillText(clip(ctx, it.t, 368), x + 48, y + 51);
          ctx.globalAlpha = 1;
        }
      },
      // 3 · highlights
      (ctx, s, d, fg) => {
        txt(ctx, 'HIGHLIGHTS', 96, 150, 24, 600, rgba(fg, .5), seg(s, .05, .6), 1, 0, 6);
        const step = Math.max(1.85, (d - .9) / 3);
        for (let k = 0; k < 3; k++) {
          const on = seg(s - .3 - k * step, 0, .3);
          ctx.fillStyle = on > 0 ? A : rgba(fg, .16); ctx.fillRect(1100 + k * 26, 142, 18, 4);
          const u = s - .3 - k * step, p = seg(u, 0, .7), q = k < 2 ? seg(u, step - .3, step + .1) : 0;
          if (p <= 0 || q >= 1) continue;
          const e = ease.out(p), eq = ease.inOut(q), h = c.highlights[k];
          ctx.save(); ctx.globalAlpha = e * (1 - eq); ctx.translate(0, (1 - e) * 70 - eq * 70);
          ctx.fillStyle = A; ctx.font = `600 34px ${FONT}`; ctx.fillText('0' + (k + 1), 96, 280);
          ctx.font = `600 17px ${FONT}`; const kw = ctx.measureText(h.key).width + 30;
          ctx.fillStyle = rgba(fg, .1); ctx.beginPath(); ctx.roundRect(162, 254, kw, 34, 17); ctx.fill();
          ctx.fillStyle = rgba(fg, .8); ctx.fillText(h.key, 177, 277);
          ctx.font = `600 92px ${FONT}`; ctx.letterSpacing = '-3px'; ctx.fillStyle = fg;
          wrap(ctx, h.t, 1060).slice(0, 2).forEach((ln, j) => ctx.fillText(ln, 88, 398 + j * 100));
          ctx.letterSpacing = '0px'; ctx.restore();
        }
      },
      // 4 · the big one
      (ctx, s, d) => {
        const ink = L.dark, b = c.big;
        const g = ctx.createRadialGradient(990, 360, 20, 990, 360, 520); g.addColorStop(0, 'rgba(255,255,255,.22)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
        txt(ctx, 'THE BIG ONE', 96, 156, 26, 600, rgba(ink, .6), seg(s, .1, .8), 1, 0, 6);
        txt(ctx, b.a, 84, 356, fit(ctx, b.a, 600, 760, 170), 600, ink, seg(s, .2, 1.1));
        txt(ctx, b.b, 84, 524, fit(ctx, b.b, 600, 760, 170), 600, ink, seg(s, .45, 1.35));
        const p = ease.out(seg(s, .6, 1.5)); if (p <= 0) return;
        ctx.save(); ctx.translate(1000, 360 + (1 - p) * 60); ctx.rotate((-9 + 6 * ease.out(seg(s, .6, 2.2))) * Math.PI / 180);
        ctx.globalAlpha = p; ctx.shadowColor = 'rgba(0,0,0,.28)'; ctx.shadowBlur = 44; ctx.shadowOffsetY = 22;
        ctx.fillStyle = ink; ctx.beginPath(); ctx.roundRect(-160, -200, 320, 400, 22); ctx.fill(); ctx.shadowColor = 'transparent';
        const sh = ctx.createLinearGradient(-160, -200, 160, 100); sh.addColorStop(0, 'rgba(255,255,255,.12)'); sh.addColorStop(.45, 'rgba(255,255,255,0)');
        ctx.fillStyle = sh; ctx.beginPath(); ctx.roundRect(-160, -200, 320, 400, 22); ctx.fill();
        ctx.fillStyle = rgba(L.light, .5); ctx.font = `600 17px ${FONT}`; ctx.fillText(b.key, -124, -146);
        ctx.fillStyle = L.light; ctx.font = `600 40px ${FONT}`; ctx.fillText(b.card[0], -124, -92); ctx.fillText(b.card[1], -124, -46);
        ctx.fillStyle = rgba(L.light, .1); for (let r = 0; r < 3; r++) { ctx.beginPath(); ctx.roundRect(-124, 12 + r * 30, 170 + (r % 2) * 70, 10, 5); ctx.fill(); }
        const dn = ease.back(seg(s, 1.4, 2.1)); ctx.translate(-78, 142); ctx.scale(dn, dn);
        ctx.fillStyle = '#4bce97'; ctx.beginPath(); ctx.roundRect(-46, -18, 92, 36, 18); ctx.fill();
        ctx.fillStyle = '#0c0c0b'; ctx.font = `700 15px ${FONT}`; ctx.textAlign = 'center'; ctx.letterSpacing = '1px'; ctx.fillText('DONE', 0, 6);
        ctx.restore();
      },
      // 5 · numbers
      (ctx, s, d, fg) => {
        txt(ctx, 'BY THE NUMBERS', 96, 150, 24, 600, rgba(fg, .5), seg(s, .05, .6), 1, 0, 6);
        c.stats.forEach(([n, label], k) => {
          const p = seg(s, .3 + k * .35, 1.2 + k * .35); if (p <= 0) return; const e = ease.out(p), x = 96 + k * 372, y = 250;
          ctx.globalAlpha = e; ctx.fillStyle = A; ctx.fillRect(x, y, 300 * ease.inOut(seg(s, .4 + k * .35, 1.5 + k * .35)), 6);
          ctx.fillStyle = fg; ctx.font = `600 200px ${FONT}`; ctx.letterSpacing = '-9px'; ctx.fillText(String(Math.round(n * e)), x - 10, y + 222 + (1 - e) * 40); ctx.letterSpacing = '0px';
          ctx.font = `500 34px ${FONT}`; ctx.fillStyle = rgba(fg, .58); ctx.fillText(label, x, y + 292); ctx.globalAlpha = 1;
        });
      },
      // 6 · credits
      (ctx, s, d, fg) => {
        const P = c.people;
        txt(ctx, `Made by ${P.length} people.`, 92, 182, 64, 600, fg, seg(s, .05, .8));
        ctx.textAlign = 'right'; txt(ctx, 'Thank you.', 1188, 182, 64, 600, A, seg(s, 2.2, 3)); ctx.textAlign = 'left';
        P.forEach((name, k) => {
          const col = k % 7, row = Math.floor(k / 7), p = seg(s, .3 + k * .06, .95 + k * .06); if (p <= 0) return;
          const sc = ease.back(p), x = 142 + col * 160, y = 322 + row * 172;
          ctx.save(); ctx.translate(x, y); ctx.scale(sc, sc);
          ctx.fillStyle = AV[k % AV.length]; ctx.beginPath(); ctx.arc(0, 0, 48, 0, Math.PI * 2); ctx.fill();
          const g = ctx.createRadialGradient(-16, -22, 2, -10, -14, 46); g.addColorStop(0, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = g; ctx.fill();
          ctx.fillStyle = '#0c0c0b'; ctx.font = `600 34px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText(name[0], 0, 12);
          ctx.restore();
          ctx.globalAlpha = ease.out(p); ctx.fillStyle = fg; ctx.font = `500 22px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText(name, x, y + 84); ctx.textAlign = 'left'; ctx.globalAlpha = 1;
        });
      },
      // 7 · out now
      (ctx, s, d, fg) => {
        const size = fit(ctx, c.name + '.', 600, 1000, 210);
        ctx.font = `600 ${size}px ${FONT}`; ctx.letterSpacing = `${-size * .03}px`;
        const wn = ctx.measureText(c.name).width, wd = ctx.measureText('.').width, x0 = W / 2 - (wn + wd) / 2;
        ctx.letterSpacing = '0px';
        txt(ctx, c.name, x0, 380, size, 600, fg, seg(s, .05, .9), 0, 1, -size * .03);
        txt(ctx, '.', x0 + wn, 380, size, 600, A, seg(s, .3, 1.1), 0, 1);
        ctx.textAlign = 'center';
        txt(ctx, isSprint ? 'Sprint closed.' : 'Out now.', W / 2, 466, 50, 500, rgba(fg, .58), seg(s, .5, 1.3), 0, 1);
        txt(ctx, `A CUT FILM  ·  ${c.project.toUpperCase()}`, W / 2, 576, 18, 600, rgba(fg, .42), seg(s, .8, 1.6), 0, 1, 5);
        ctx.textAlign = 'left';
      },
    ];

    // drift: seconds the picture has been holding for the voice; keeps the push-in alive
    function draw(ctx, t, drift = 0) {
      t = Math.max(0, Math.min(len - 1e-3, t));
      let i = 0; while (i < scenes.length - 1 && t >= scenes[i].t1) i++;
      const S = scenes[i], s = t - S.t0;
      ctx.save(); ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
      ctx.fillStyle = bgOf[S.kind]; ctx.fillRect(0, 0, W, H);
      const fg = S.kind === 'dark' ? L.light : L.dark;
      // a slow push-in keeps every scene alive
      const z = 1 + .035 * ease.inOut(s / S.d) + .012 * (1 - Math.exp(-drift * .6));
      ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(z, z); ctx.translate(-W / 2, -H / 2);
      DRAW[i](ctx, s, S.d, fg);
      ctx.restore();
      const nx = scenes[i + 1];
      if (nx) {
        const w = ease.inOut(seg(s, S.d - .5, S.d));
        if (w > 0) { ctx.fillStyle = bgOf[nx.kind]; if (i % 2) ctx.fillRect(W - W * w, 0, W * w, H); else ctx.fillRect(0, 0, W * w, H); }
      } else {
        const f = seg(s, S.d - .6, S.d); if (f > 0) { ctx.globalAlpha = f; ctx.fillStyle = L.dark; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
      }
      ctx.restore();
    }
    return { len, scenes, draw };
  }

  // the projectionist's leader: 3 · 2 · 1, drawn in the same canvas before the film
  function leader(ctx, u) {
    const n = 3 - Math.floor(u), f = u % 1;
    ctx.save(); ctx.fillStyle = '#0c0c0b'; ctx.fillRect(0, 0, W, H);
    const flick = .9 + .1 * Math.sin(u * 61) * Math.sin(u * 23);
    ctx.globalAlpha = flick;
    ctx.strokeStyle = 'rgba(244,239,230,.16)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, H / 2); ctx.lineTo(W, H / 2); ctx.moveTo(W / 2, 0); ctx.lineTo(W / 2, H); ctx.stroke();
    ctx.beginPath(); ctx.arc(W / 2, H / 2, 250, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(W / 2, H / 2, 214, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(255,91,31,.9)'; ctx.beginPath(); ctx.moveTo(W / 2, H / 2);
    ctx.arc(W / 2, H / 2, 214, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2); ctx.closePath(); ctx.globalAlpha = flick * .32; ctx.fill();
    ctx.globalAlpha = flick; ctx.fillStyle = '#f4efe6'; ctx.font = `600 260px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(Math.max(1, n)), W / 2, H / 2 + 12);
    ctx.restore();
  }

  // one-off poster render (2:3). `up` = still in production: muted, with a progress bar.
  let grain = null;
  function grainPattern(ctx) {
    if (!grain) {
      const g = document.createElement('canvas'); g.width = g.height = 160; const x = g.getContext('2d'); const im = x.createImageData(160, 160);
      for (let i = 0; i < im.data.length; i += 4) { const v = Math.random() * 255; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 22; }
      x.putImageData(im, 0, 0); grain = g;
    }
    return ctx.createPattern(grain, 'repeat');
  }
  function poster(ctx, c, w, h, o = {}) {
    const up = !!o.upcoming, bg = c.pbg || '#0c0c0b', fg = c.pfg || '#f4efe6', A = c.accent;
    ctx.save(); ctx.clearRect(0, 0, w, h); ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    let g = ctx.createLinearGradient(0, h * .38, 0, h); g.addColorStop(0, rgba(A, 0)); g.addColorStop(.75, rgba(A, up ? .1 : .38)); g.addColorStop(1, rgba(A, up ? .16 : .62));
    ctx.fillStyle = g; ctx.fillRect(0, h * .38, w, h * .62);
    g = ctx.createRadialGradient(w * .92, h * .04, 0, w * .92, h * .04, w * 1.05); g.addColorStop(0, rgba('#ffffff', up ? .05 : .16)); g.addColorStop(1, rgba('#ffffff', 0));
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.textBaseline = 'alphabetic';
    if (!up && c.count) { ctx.font = `700 ${w * .58}px ${FONT}`; ctx.letterSpacing = `${-w * .035}px`; ctx.fillStyle = rgba(fg, .055); ctx.fillText(String(c.count), -w * .05, h * .5); ctx.letterSpacing = '0px'; }
    const sm = w * .032;
    ctx.font = `600 ${sm}px ${FONT}`; ctx.letterSpacing = `${sm * .28}px`; ctx.fillStyle = rgba(fg, .66);
    ctx.fillText(c.project.toUpperCase(), w * .075, h * .085);
    ctx.textAlign = 'right'; ctx.fillStyle = up ? A : rgba(fg, .45); ctx.fillText(up ? 'IN PRODUCTION' : (c.kind === 'sprint' ? 'SPRINT FILM' : 'A CUT FILM'), w * .925, h * .085); ctx.textAlign = 'left';
    ctx.letterSpacing = '0px';
    const ts = fit(ctx, c.name, 600, w * .86, w * .25);
    ctx.font = `600 ${ts}px ${FONT}`; ctx.letterSpacing = `${-ts * .035}px`; ctx.fillStyle = up ? rgba(fg, .4) : fg; ctx.fillText(c.name, w * .065, h * .69); ctx.letterSpacing = '0px';
    ctx.fillStyle = up ? rgba(fg, .2) : A; ctx.fillRect(w * .075, h * .725, w * .26, Math.max(2, w * .011));
    ctx.font = `500 ${w * .041}px ${FONT}`; ctx.fillStyle = rgba(fg, up ? .55 : .8);
    ctx.fillText(up ? `Due ${c.due}` : `${c.count} work items · ${c.people.length} people`, w * .075, h * .79);
    if (up) {
      const pw = w * .85; ctx.fillStyle = rgba(fg, .12); ctx.beginPath(); ctx.roundRect(w * .075, h * .865, pw, w * .014, w * .007); ctx.fill();
      ctx.fillStyle = A; ctx.beginPath(); ctx.roundRect(w * .075, h * .865, pw * c.progress, w * .014, w * .007); ctx.fill();
      ctx.font = `600 ${w * .03}px ${FONT}`; ctx.fillStyle = rgba(fg, .55); ctx.fillText(`${Math.round(c.progress * 100)}% DONE`, w * .075, h * .93);
    } else {
      ctx.textAlign = 'center'; ctx.font = `600 ${w * .024}px ${FONT}`; ctx.letterSpacing = `${w * .006}px`;
      ctx.fillStyle = rgba(fg, .42); ctx.fillText('WRITTEN BY ROVO  ·  NARRATED  ·  MADE WITH CUT', w / 2, h * .9);
      ctx.fillStyle = A === bg ? fg : A; ctx.fillText(`${(c.kind === 'sprint' ? 'CLOSED ' : 'RELEASED ') + c.date.toUpperCase()}  ·  ${o.runtime || '0:35'}`, w / 2, h * .94);
      ctx.textAlign = 'left'; ctx.letterSpacing = '0px';
    }
    ctx.fillStyle = grainPattern(ctx); ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  const fmt = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  return { W, H, make, leader, poster, ease, seg, clamp01, fmt, rgba, AV, SCENES };
})();
