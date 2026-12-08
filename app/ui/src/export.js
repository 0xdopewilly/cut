/* Export: the film as an MP4 file, made on this computer (WebCodecs + mp4-muxer).
   Picture at 1080p30 with the narration burned in as captions, and the score as the soundtrack.
   (Browsers do not let a page record its own speech voice, so the words travel as captions.) */
import { Muxer, ArrayBufferTarget } from 'mp4-muxer';
import { CutFilm } from './film-engine.js';
import { fitScenes } from './narrator.js';
import { renderScore } from './audio.js';

const { make, W: FW, H: FH } = CutFilm;
const FONT = '"Schibsted Grotesk", system-ui, sans-serif';

export const canExport = () => typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined';

async function pickVideo(w, h) {
  for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.42e028']) {
    try { const s = await VideoEncoder.isConfigSupported({ codec, width: w, height: h, bitrate: 9e6, framerate: 30 }); if (s.supported) return codec; } catch { /* next */ }
  }
  return null;
}
async function pickAudio(sr) {
  if (typeof AudioEncoder === 'undefined') return null;
  for (const c of [{ codec: 'mp4a.40.2', m: 'aac' }, { codec: 'opus', m: 'opus' }]) {
    try { const s = await AudioEncoder.isConfigSupported({ codec: c.codec, sampleRate: sr, numberOfChannels: 2, bitrate: 160000 }); if (s.supported) return c; } catch { /* next */ }
  }
  return null;
}

// a caption box like the player's: centred, rounded, glassy dark, wrapped to two or three lines
function caption(x, text, a, W, H) {
  if (!text || a <= 0) return;
  const fs = Math.round(H * .033), lh = fs * 1.32, maxW = W * .72, padX = fs * .8, padY = fs * .45;
  x.font = `550 ${fs}px ${FONT}`; x.letterSpacing = `${-fs * .015}px`;
  const words = text.split(/\s+/), lines = []; let cur = '';
  for (const w of words) { const t = cur ? cur + ' ' + w : w; if (x.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; }
  if (cur) lines.push(cur);
  const bw = Math.max(...lines.map((l) => x.measureText(l).width)) + padX * 2, bh = lines.length * lh + padY * 2;
  const bx = (W - bw) / 2, by = H - H * .045 - bh + (1 - a) * 8;
  x.save(); x.globalAlpha = a;
  x.fillStyle = 'rgba(8, 8, 9, .66)'; x.beginPath(); x.roundRect(bx, by, bw, bh, fs * .45); x.fill();
  x.strokeStyle = 'rgba(255, 255, 255, .08)'; x.lineWidth = 1.5; x.stroke();
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'alphabetic';
  lines.forEach((l, i) => x.fillText(l, W / 2, by + padY + fs * .98 + i * lh));
  x.restore(); x.letterSpacing = '0px';
}

export async function exportFilm({ cut, look, lines, narrator, onProgress = () => {}, isCancelled = () => false }) {
  if (!canExport()) throw new Error('This browser cannot make video files. Try Chrome or Edge.');
  const FPS = 30, SR = 48000;
  let W = 1920, H = 1080, vcodec = await pickVideo(W, H);
  if (!vcodec) { W = 1280; H = 720; vcodec = await pickVideo(W, H); }
  if (!vcodec) throw new Error('This browser cannot encode H.264 video.');
  const acodec = await pickAudio(SR);
  if (document.fonts && document.fonts.load) await document.fonts.load(`600 40px ${FONT}`).catch(() => {});

  const film = make(cut, look, fitScenes(lines, narrator));
  const len = film.len, N = Math.ceil(len * FPS);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const x = cv.getContext('2d', { alpha: false });

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({ target, fastStart: 'in-memory', video: { codec: 'avc', width: W, height: H, frameRate: FPS },
    ...(acodec ? { audio: { codec: acodec.m, numberOfChannels: 2, sampleRate: SR } } : {}) });
  let failed = null;
  const venc = new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error: (e) => { failed = e; } });
  venc.configure({ codec: vcodec, width: W, height: H, bitrate: 9e6, framerate: FPS });

  const sceneAt = (t) => { let i = 0; while (i < film.scenes.length - 1 && t >= film.scenes[i].t1) i++; return i; };
  let lastYield = performance.now();
  for (let i = 0; i < N; i++) {
    if (failed) throw failed;
    if (isCancelled()) { venc.close(); throw Object.assign(new Error('Cancelled'), { cancelled: true }); }
    const t = Math.min(len - .001, i / FPS);
    x.setTransform(W / FW, 0, 0, H / FH, 0, 0); film.draw(x, t, 0); x.setTransform(1, 0, 0, 1, 0, 0);
    // each line shows through its scene, fading in after the cut and out before the next
    const k = sceneAt(t), S = film.scenes[k], tin = t - S.t0 - .15, tout = S.t1 - .3 - t;
    caption(x, lines[k], Math.max(0, Math.min(1, tin / .3, tout / .3)), W, H);
    const vf = new VideoFrame(cv, { timestamp: Math.round(i * 1e6 / FPS), duration: Math.round(1e6 / FPS) });
    venc.encode(vf, { keyFrame: i % (FPS * 2) === 0 }); vf.close();
    if (venc.encodeQueueSize > 6) await new Promise((r) => venc.addEventListener('dequeue', r, { once: true }));
    if (performance.now() - lastYield > 40) { onProgress(.92 * i / N); await new Promise((r) => setTimeout(r, 0)); lastYield = performance.now(); }
  }
  await venc.flush(); venc.close();
  if (failed) throw failed;

  if (acodec) {
    const buf = await renderScore(cut.score || 0, len, SR);
    const aenc = new AudioEncoder({ output: (c, m) => muxer.addAudioChunk(c, m), error: (e) => { failed = e; } });
    aenc.configure({ codec: acodec.codec, sampleRate: SR, numberOfChannels: 2, bitrate: 160000 });
    const L = buf.getChannelData(0), R = buf.getChannelData(1), STEP = 4800;
    for (let s = 0; s < L.length; s += STEP) {
      const n = Math.min(STEP, L.length - s), planar = new Float32Array(n * 2);
      planar.set(L.subarray(s, s + n), 0); planar.set(R.subarray(s, s + n), n);
      const ad = new AudioData({ format: 'f32-planar', sampleRate: SR, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round(s / SR * 1e6), data: planar });
      aenc.encode(ad); ad.close();
    }
    await aenc.flush(); aenc.close();
    if (failed) throw failed;
  }
  onProgress(1);
  muxer.finalize();
  return { blob: new Blob([target.buffer], { type: 'video/mp4' }), width: W, height: H, seconds: len, audio: acodec ? acodec.m : null };
}

export function fileName(f, audience) {
  const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `${slug(f.project)}-${slug(f.name)}-${audience}.mp4`;
}
