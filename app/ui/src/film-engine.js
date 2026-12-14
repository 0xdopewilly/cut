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

  // layout is measured once per string and size; until the film font has loaded, measurements are kept apart
  let fontOk = false;
  const fontsReady = () => fontOk || (fontOk = typeof document === 'undefined' || !document.fonts || document.fonts.check(`600 20px ${FONT}`));
  const memo = new Map();
  function once(key, fn) {
    const k = (fontsReady() ? 'r|' : 'w|') + key; let v = memo.get(k);
    if (v === undefined) { v = fn(); if (memo.size > 600) memo.clear(); memo.set(k, v); }
    return v;
  }
  // the largest size (max → min) at which s wraps into at most n lines of maxW; ok=false if even min needs more
  function fitBlock(ctx, s, weight, maxW, max, min, n, track) {
    return once(`fb|${weight}|${maxW}|${max}|${min}|${n}|${track}|${s}`, () => {
      const at = (size) => { ctx.font = `${weight} ${size}px ${FONT}`; ctx.letterSpacing = `${size * track}px`; return wrap(ctx, s, maxW); };
      for (let size = max; size >= min; size -= 2) {
        const ls = at(size);
        if (ls.length <= n && ls.every((l) => ctx.measureText(l).width <= maxW)) { ctx.letterSpacing = '0px'; return { ok: true, size, lines: ls }; }
      }
      const ls = at(min), out = ls.length > n ? [...ls.slice(0, n - 1), clip(ctx, ls.slice(n - 1).join(' '), maxW)] : ls.map((l) => clip(ctx, l, maxW));
      ctx.letterSpacing = '0px'; return { ok: false, size: min, lines: out };
    });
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
    const rough = c.released === false; // a version still in production: a rough cut
    const num = (n) => Math.round(n).toLocaleString('en-US');
    const people = c.people || [], crewN = c.crew ? c.crew.length : people.length;
    // every number tile shares one size: the largest at which the widest number fits its tile
    const statSize = (ctx) => once('stats|' + (c.stats || []).map((x) => x[0]).join(','), () => Math.min(200, ...(c.stats || []).map(([n]) => {
      ctx.font = `600 200px ${FONT}`; ctx.letterSpacing = '-9px'; const w = ctx.measureText(num(n)).width; ctx.letterSpacing = '0px';
      return Math.floor(200 * 280 / w);
    })));

    const DRAW = [
      // 1 · title
      (ctx, s, d, fg) => {
        ctx.fillStyle = A; ctx.fillRect(0, 300, W * ease.inOut(seg(s, 0, .8)), 8);
        ctx.font = `600 28px ${FONT}`; ctx.letterSpacing = '6px'; const proj = clip(ctx, c.project.toUpperCase(), 1080); ctx.letterSpacing = '0px';
        txt(ctx, proj, 96, 262, 28, 600, rgba(fg, .6), seg(s, .3, 1.2), 1, 0, 6);
        const one = fit(ctx, c.name, 600, 1080, 230);
        let nb = one >= 150 ? { size: one, lines: [c.name] } : fitBlock(ctx, c.name, 600, 1080, 112, 76, 2, 0);
        if (nb.lines.length > 1) nb.lines.forEach((ln, j) => txt(ctx, ln, 88, 522 - (nb.lines.length - 1 - j) * nb.size * 1.04, nb.size, 600, fg, seg(s, .5 + j * .18, 1.6 + j * .18)));
        else txt(ctx, c.name, 84, 522, nb.size, 600, fg, seg(s, .5, 1.6));
        const sub = rough ? (c.releaseIso ? `Rough cut  ·  due ${c.date}` : 'Rough cut  ·  in production') : (isSprint ? 'Closed ' : 'Released ') + c.date;
        txt(ctx, sub, 96, 594, 30, 400, rgba(fg, .6), seg(s, 1.1, 2));
      },
      // 2 · shipped
      (ctx, s, d, fg) => {
        const final = num(c.count), size = once('count|' + final, () => {
          ctx.font = `600 300px ${FONT}`; ctx.letterSpacing = '-14px'; const w = ctx.measureText(final).width; ctx.letterSpacing = '0px';
          return Math.min(300, Math.floor(300 * 640 / w));
        });
        const n = num(c.count * ease.out(seg(s, .1, 2)));
        ctx.font = `600 ${size}px ${FONT}`; ctx.letterSpacing = `${-14 * size / 300}px`; ctx.fillStyle = fg; ctx.fillText(n, 72, 384); ctx.letterSpacing = '0px';
        txt(ctx, !c.count ? 'work items tagged' : `${c.count === 1 ? 'work item' : 'work items'} ${rough ? 'planned' : 'shipped'}`, 92, 474, 46, 500, fg, seg(s, .4, 1.2));
        txt(ctx, !c.count ? 'to it yet.' : c.span ? `over ${c.span}.` : rough ? 'and counting.' : isSprint ? 'in one sprint.' : 'in one release.', 92, 532, 46, 500, rgba(fg, .45), seg(s, .7, 1.5));
        const its = c.items || [], y0 = 360 - (its.length * 84 - 18) / 2;
        its.forEach((it, k) => {
          const p = ease.out(seg(s, .6 + k * .16, 1.4 + k * .16)); if (p <= 0) return;
          const y = y0 + k * 84, x = 770 + (1 - p) * 320, col = k % 3 === 0 ? A : B;
          ctx.globalAlpha = p; ctx.shadowColor = 'rgba(0,0,0,.09)'; ctx.shadowBlur = 26; ctx.shadowOffsetY = 10;
          ctx.fillStyle = L.card; ctx.beginPath(); ctx.roundRect(x, y, 440, 66, 14); ctx.fill(); ctx.shadowColor = 'transparent';
          // done work is a filled square; work still open is an outline
          if (it.done !== false) { ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(x + 18, y + 25, 16, 16, 4); ctx.fill(); }
          else { ctx.strokeStyle = col; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.roundRect(x + 19.25, y + 26.25, 13.5, 13.5, 3.5); ctx.stroke(); }
          ctx.fillStyle = rgba(L.dark, .42); ctx.font = `600 13px ${FONT}`; ctx.fillText(it.key, x + 48, y + 29);
          ctx.fillStyle = L.dark; ctx.font = `500 18px ${FONT}`; ctx.fillText(clip(ctx, it.t, 368), x + 48, y + 51);
          ctx.globalAlpha = 1;
        });
      },
      // 3 · highlights
      (ctx, s, d, fg) => {
        const hs = c.highlights || [], n = hs.length;
        if (c.count) txt(ctx, 'HIGHLIGHTS', 96, 150, 24, 600, rgba(fg, .5), seg(s, .05, .6), 1, 0, 6);
        if (!n) {
          const t = !c.count ? 'A quiet one, for now.' : rough ? 'Work in progress.' : c.done >= c.count ? 'Every item, done.' : 'Item by item.';
          txt(ctx, t, 88, 420, fit(ctx, t, 600, 1060, 120), 600, fg, seg(s, .3, 1.1), 0, 1, -3);
          return;
        }
        const step = Math.max(1.85, (d - .9) / n);
        for (let k = 0; k < n; k++) {
          const on = seg(s - .3 - k * step, 0, .3);
          ctx.fillStyle = on > 0 ? A : rgba(fg, .16); ctx.fillRect(1100 + (3 - n) * 26 + k * 26, 142, 18, 4);
          const u = s - .3 - k * step, p = seg(u, 0, .7), q = k < n - 1 ? seg(u, step - .3, step + .1) : 0;
          if (p <= 0 || q >= 1) continue;
          const e = ease.out(p), eq = ease.inOut(q), h = hs[k];
          ctx.save(); ctx.globalAlpha = e * (1 - eq); ctx.translate(0, (1 - e) * 70 - eq * 70);
          ctx.fillStyle = A; ctx.font = `600 34px ${FONT}`; ctx.fillText('0' + (k + 1), 96, 280);
          ctx.font = `600 17px ${FONT}`; const kw = ctx.measureText(h.key).width + 30;
          ctx.fillStyle = rgba(fg, .1); ctx.beginPath(); ctx.roundRect(162, 254, kw, 34, 17); ctx.fill();
          ctx.fillStyle = rgba(fg, .8); ctx.fillText(h.key, 177, 277);
          // as large as it can be in two lines; three smaller ones if the title is long
          let b = fitBlock(ctx, h.t, 600, 1060, 92, 60, 2, -.033); if (!b.ok) b = fitBlock(ctx, h.t, 600, 1060, 58, 46, 3, -.033);
          ctx.font = `600 ${b.size}px ${FONT}`; ctx.letterSpacing = `${-.033 * b.size}px`; ctx.fillStyle = fg;
          b.lines.forEach((ln, j) => ctx.fillText(ln, 88, 330 + b.size * .75 + j * b.size * 1.09));
          ctx.letterSpacing = '0px'; ctx.restore();
        }
      },
      // 4 · the big one
      (ctx, s, d) => {
        const ink = L.dark, b = c.big;
        const g = ctx.createRadialGradient(990, 360, 20, 990, 360, 520); g.addColorStop(0, 'rgba(255,255,255,.22)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
        txt(ctx, b ? 'THE BIG ONE' : !c.count ? 'NEXT, IN JIRA' : 'AND', 96, 156, 26, 600, rgba(ink, .6), seg(s, .1, .8), 1, 0, 6);
        const title = b ? b.title.replace(/[.!?]$/, '') : !c.count ? 'Give work items this fix version.' : 'Everything in between.';
        const maxW = b ? 700 : 1080;
        let tb = fitBlock(ctx, title, 600, maxW, 150, 96, 2, -.02); if (!tb.ok) tb = fitBlock(ctx, title, 600, maxW, 94, 60, 3, -.02);
        const lh = tb.size * 1.02, top = 396 - (tb.lines.length * lh) / 2 + tb.size * .78;
        tb.lines.forEach((ln, j) => txt(ctx, ln, 84, top + j * lh, tb.size, 600, ink, seg(s, .2 + j * .22, 1.1 + j * .22), 1, 0, -.02 * tb.size));
        if (!b) return;
        const p = ease.out(seg(s, .6, 1.5)); if (p <= 0) return;
        ctx.save(); ctx.translate(1000, 360 + (1 - p) * 60); ctx.rotate((-9 + 6 * ease.out(seg(s, .6, 2.2))) * Math.PI / 180);
        ctx.globalAlpha = p; ctx.shadowColor = 'rgba(0,0,0,.28)'; ctx.shadowBlur = 44; ctx.shadowOffsetY = 22;
        ctx.fillStyle = ink; ctx.beginPath(); ctx.roundRect(-160, -200, 320, 400, 22); ctx.fill(); ctx.shadowColor = 'transparent';
        const sh = ctx.createLinearGradient(-160, -200, 160, 100); sh.addColorStop(0, 'rgba(255,255,255,.12)'); sh.addColorStop(.45, 'rgba(255,255,255,0)');
        ctx.fillStyle = sh; ctx.beginPath(); ctx.roundRect(-160, -200, 320, 400, 22); ctx.fill();
        ctx.fillStyle = rgba(L.light, .5); ctx.font = `600 17px ${FONT}`; ctx.fillText(b.key, -124, -146);
        const cb = fitBlock(ctx, b.card || b.title, 600, 248, 40, 28, 3, 0);
        ctx.fillStyle = L.light; ctx.font = `600 ${cb.size}px ${FONT}`;
        cb.lines.forEach((ln, j) => ctx.fillText(ln, -124, -92 + j * cb.size * 1.15));
        const by = -92 + (cb.lines.length - 1) * cb.size * 1.15 + 50;
        ctx.fillStyle = rgba(L.light, .1); for (let r = 0; r < 4 - cb.lines.length; r++) { ctx.beginPath(); ctx.roundRect(-124, by + r * 30, 170 + (r % 2) * 70, 10, 5); ctx.fill(); }
        // the status, in Jira's colours: done green, moving blue, waiting grey
        const st = (b.status || (b.done ? 'Done' : 'To do')).toUpperCase();
        const [lbg, lfg] = b.done ? ['#4bce97', '#0c0c0b'] : /progress|review|test|qa|doing|build/i.test(st) ? ['#579dff', '#0c0c0b'] : ['#dcdfe4', '#172b4d'];
        ctx.font = `700 15px ${FONT}`; ctx.letterSpacing = '1px'; const label = clip(ctx, st, 200), lw = ctx.measureText(label).width + 40;
        const dn = ease.back(seg(s, 1.4, 2.1)); ctx.translate(-124 + lw / 2, 142); ctx.scale(dn, dn);
        ctx.fillStyle = lbg; ctx.beginPath(); ctx.roundRect(-lw / 2, -18, lw, 36, 18); ctx.fill();
        ctx.fillStyle = lfg; ctx.textAlign = 'center'; ctx.fillText(label, 0, 6); ctx.letterSpacing = '0px';
        ctx.restore();
      },
      // 5 · numbers
      (ctx, s, d, fg) => {
        if (!c.count) {
          txt(ctx, 'THEN', 96, 150, 24, 600, rgba(fg, .5), seg(s, .05, .6), 1, 0, 6);
          const t = 'Cut writes them into the film.';
          txt(ctx, t, 88, 420, fit(ctx, t, 600, 1060, 110), 600, fg, seg(s, .3, 1.1), 0, 1, -3);
          return;
        }
        txt(ctx, 'BY THE NUMBERS', 96, 150, 24, 600, rgba(fg, .5), seg(s, .05, .6), 1, 0, 6);
        (c.stats || []).forEach(([n, label], k) => {
          const p = seg(s, .3 + k * .35, 1.2 + k * .35); if (p <= 0) return; const e = ease.out(p), x = 96 + k * 372, y = 250;
          const size = statSize(ctx);
          ctx.globalAlpha = e; ctx.fillStyle = A; ctx.fillRect(x, y, 300 * ease.inOut(seg(s, .4 + k * .35, 1.5 + k * .35)), 6);
          ctx.fillStyle = fg; ctx.font = `600 ${size}px ${FONT}`; ctx.letterSpacing = `${-9 * size / 200}px`; ctx.fillText(num(n * e), x - 10 * size / 200, y + 222 + (1 - e) * 40); ctx.letterSpacing = '0px';
          ctx.font = `500 34px ${FONT}`; ctx.fillStyle = rgba(fg, .58); ctx.fillText(clip(ctx, label, 330), x, y + 292); ctx.globalAlpha = 1;
        });
      },
      // 6 · credits
      (ctx, s, d, fg) => {
        if (!crewN) {
          ctx.textAlign = 'center';
          txt(ctx, 'Made by the team.', W / 2, 340, 96, 600, fg, seg(s, .05, .8), 0, 1, -2);
          txt(ctx, 'Thank you.', W / 2, 440, 64, 600, A, seg(s, 1.2, 2), 0, 1);
          ctx.textAlign = 'left'; return;
        }
        const head = c.sampled ? 'Made by the team.' : crewN === 1 ? `Made by ${people[0]}.` : `Made by ${num(crewN)} people.`;
        txt(ctx, head, 92, 182, fit(ctx, head, 600, 720, 64), 600, fg, seg(s, .05, .8));
        ctx.textAlign = 'right'; txt(ctx, 'Thank you.', 1188, 182, 64, 600, A, seg(s, 2.2, 3)); ctx.textAlign = 'left';
        const face = (x, y, r, k, label, sc) => {
          ctx.save(); ctx.translate(x, y); ctx.scale(sc, sc);
          ctx.fillStyle = k < 0 ? rgba(fg, .12) : AV[k % AV.length]; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
          const g = ctx.createRadialGradient(-r / 3, -r / 2.2, 2, -r / 5, -r / 3.4, r * .96); g.addColorStop(0, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
          if (k >= 0) { ctx.fillStyle = g; ctx.fill(); }
          ctx.fillStyle = k < 0 ? fg : '#0c0c0b'; ctx.textAlign = 'center';
          ctx.font = `600 ${fit(ctx, label, 600, r * 1.5, r * .7)}px ${FONT}`; ctx.fillText(label, 0, r * .25);
          ctx.restore();
        };
        if (crewN === 1 && !c.sampled) {
          const p = seg(s, .3, 1); if (p <= 0) return;
          face(W / 2, 384, 96, 0, people[0][0], ease.back(p));
          ctx.globalAlpha = ease.out(p); ctx.fillStyle = fg; ctx.font = `500 34px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText(people[0], W / 2, 540); ctx.textAlign = 'left'; ctx.globalAlpha = 1;
          return;
        }
        // up to fourteen faces; past that, thirteen and a "+N more"
        const more = crewN > 14 ? crewN - 13 : 0, open = c.sampled && crewN <= 13;
        const slots = more || open ? [...people.slice(0, 13), null] : people.slice(0, 14);
        const n = slots.length, per = n <= 7 ? n : Math.ceil(n / 2);
        slots.forEach((name, k) => {
          const row = Math.floor(k / per), inRow = row === 0 ? Math.min(per, n) : n - per, col = k - row * per;
          const p = seg(s, .3 + k * .06, .95 + k * .06); if (p <= 0) return;
          const x = W / 2 + (col - (inRow - 1) / 2) * 160, y = n <= 7 ? 384 : 322 + row * 172;
          face(x, y, 48, name ? k : -1, name ? name[0] : more ? `+${num(more)}` : '+', ease.back(p));
          ctx.globalAlpha = ease.out(p); ctx.fillStyle = fg; ctx.font = `500 22px ${FONT}`; ctx.textAlign = 'center';
          ctx.fillText(name ? clip(ctx, name, 150) : 'more', x, y + 84); ctx.textAlign = 'left'; ctx.globalAlpha = 1;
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
        txt(ctx, rough ? 'Coming soon.' : isSprint ? 'Sprint closed.' : 'Out now.', W / 2, 466, 50, 500, rgba(fg, .58), seg(s, .5, 1.3), 0, 1);
        ctx.font = `600 18px ${FONT}`; ctx.letterSpacing = '5px'; const foot = clip(ctx, `A CUT FILM  ·  ${c.project.toUpperCase()}`, 1000); ctx.letterSpacing = '0px';
        txt(ctx, foot, W / 2, 576, 18, 600, rgba(fg, .42), seg(s, .8, 1.6), 0, 1, 5);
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
    const progress = Math.max(0, Math.min(1, o.progress ?? (c.count ? (c.done || 0) / c.count : 0)));
    ctx.save(); ctx.clearRect(0, 0, w, h); ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    // a film in production glows from below as it fills up; a finished one is fully lit
    const lit = up ? .1 + .3 * progress : .38;
    let g = ctx.createLinearGradient(0, h * .38, 0, h); g.addColorStop(0, rgba(A, 0)); g.addColorStop(.75, rgba(A, lit)); g.addColorStop(1, rgba(A, up ? lit * 1.5 : .62));
    ctx.fillStyle = g; ctx.fillRect(0, h * .38, w, h * .62);
    g = ctx.createRadialGradient(w * .92, h * .04, 0, w * .92, h * .04, w * 1.05); g.addColorStop(0, rgba('#ffffff', up ? .1 : .16)); g.addColorStop(1, rgba('#ffffff', 0));
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.textBaseline = 'alphabetic';
    if (!up && c.count) { const cs = Math.min(w * .58, w * .58 * 4 / Math.max(4, String(c.count).length)); ctx.font = `700 ${cs}px ${FONT}`; ctx.letterSpacing = `${-cs * .06}px`; ctx.fillStyle = rgba(fg, .055); ctx.fillText(c.count.toLocaleString('en-US'), -w * .05, h * .5); ctx.letterSpacing = '0px'; }
    const sm = w * .032;
    ctx.font = `600 ${sm}px ${FONT}`; ctx.letterSpacing = `${sm * .28}px`; ctx.fillStyle = rgba(fg, .66);
    const tag = up ? (progress >= 1 ? 'READY TO SHIP' : 'IN PRODUCTION') : (c.kind === 'sprint' ? 'SPRINT FILM' : 'A CUT FILM');
    // the project name gets whatever the tag leaves, so the two never touch
    ctx.fillText(clip(ctx, c.project.toUpperCase(), w * .85 - ctx.measureText(tag).width - w * .06), w * .075, h * .085);
    ctx.textAlign = 'right'; ctx.fillStyle = up ? A : rgba(fg, .45); ctx.fillText(tag, w * .925, h * .085); ctx.textAlign = 'left';
    ctx.letterSpacing = '0px';
    const ts = fit(ctx, c.name, 600, w * .86, w * .25);
    ctx.font = `600 ${ts}px ${FONT}`; ctx.letterSpacing = `${-ts * .035}px`;
    // the title catches the light: bright at the top, a touch softer at its foot
    g = ctx.createLinearGradient(0, h * .69 - ts * .75, 0, h * .69); g.addColorStop(0, rgba(fg, 1)); g.addColorStop(1, rgba(fg, up ? .72 : .86));
    ctx.fillStyle = g; ctx.fillText(c.name, w * .065, h * .69); ctx.letterSpacing = '0px';
    ctx.fillStyle = A; ctx.fillRect(w * .075, h * .725, w * .26, Math.max(2, w * .011));
    ctx.font = `500 ${w * .041}px ${FONT}`; ctx.fillStyle = rgba(fg, up ? .55 : .8);
    const crew = c.sampled ? 0 : c.peopleCount != null ? c.peopleCount : c.crew ? c.crew.length : (c.people || []).length, cnt = (c.count || 0).toLocaleString('en-US');
    ctx.fillText(up ? (c.short ? `Due ${c.short}` : `${cnt} work items`) : `${cnt} work item${c.count === 1 ? '' : 's'}${crew ? ` · ${crew} ${crew === 1 ? 'person' : 'people'}` : ''}`, w * .075, h * .79);
    if (up) {
      const pw = w * .85, bh = w * .016; ctx.fillStyle = rgba(fg, .14); ctx.beginPath(); ctx.roundRect(w * .075, h * .865, pw, bh, bh / 2); ctx.fill();
      ctx.save(); ctx.shadowColor = rgba(A, .9); ctx.shadowBlur = w * .05; ctx.fillStyle = A; ctx.beginPath(); ctx.roundRect(w * .075, h * .865, Math.max(bh, pw * progress), bh, bh / 2); ctx.fill(); ctx.restore();
      ctx.font = `600 ${w * .03}px ${FONT}`; ctx.letterSpacing = `${w * .004}px`; ctx.fillStyle = rgba(fg, .7); ctx.fillText(progress >= 1 ? 'EVERY ITEM DONE' : `${Math.round(progress * 100)}% DONE`, w * .075, h * .93); ctx.letterSpacing = '0px';
    } else {
      ctx.textAlign = 'center'; ctx.font = `600 ${w * .024}px ${FONT}`; ctx.letterSpacing = `${w * .006}px`;
      ctx.fillStyle = rgba(fg, .42); ctx.fillText(o.rovo ? 'WRITTEN BY ROVO  ·  NARRATED  ·  MADE WITH CUT' : 'NARRATED  ·  MADE WITH CUT', w / 2, h * .9);
      ctx.fillStyle = A === bg ? fg : A; ctx.fillText(`${(c.kind === 'sprint' ? 'CLOSED ' : 'RELEASED ') + c.date.toUpperCase()}  ·  ${o.runtime || '0:35'}`, w / 2, h * .94);
      ctx.textAlign = 'left'; ctx.letterSpacing = '0px';
    }
    ctx.fillStyle = grainPattern(ctx); ctx.fillRect(0, 0, w, h);
    // gloss: a soft diagonal sheen and a lit top edge, like a print under glass
    g = ctx.createLinearGradient(0, 0, w, h * .62); g.addColorStop(0, rgba('#ffffff', .09)); g.addColorStop(.32, rgba('#ffffff', .03)); g.addColorStop(.33, rgba('#ffffff', 0)); g.addColorStop(1, rgba('#ffffff', 0));
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    g = ctx.createLinearGradient(0, 0, 0, h * .012); g.addColorStop(0, rgba('#ffffff', .22)); g.addColorStop(1, rgba('#ffffff', 0));
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h * .012);
    ctx.restore();
  }

  const fmt = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  return { W, H, make, leader, poster, ease, seg, clamp01, fmt, rgba, AV, SCENES };
})();
