/* The world: a field at dusk, a drive-in screen, the projector beam, fireflies.
   One WebGL pass. `dusk` runs golden hour (0) → blue hour (.5) → night (1).
   The screen's film colour spills onto the grass and into the beam. */
const WORLD_FS = `
precision highp float;
uniform vec2 R; uniform float T; uniform float dusk; uniform float beam;
uniform vec4 scr;      // screen rect in px from bottom-left: x0, y0, x1, y1
uniform vec3 scrCol;   // average colour of the film right now
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), u.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), u.x), u.y); }
float fbm(vec2 p){ float v = 0., a = .5; mat2 m = mat2(1.6, 1.2, -1.2, 1.6); for (int i = 0; i < 5; i++){ v += a * noise(p); p = m * p; a *= .5; } return v; }
vec3 tri(vec3 a, vec3 b, vec3 c, float k){ return k < .5 ? mix(a, b, k * 2.) : mix(b, c, k * 2. - 1.); }

void main(){
  vec2 px = gl_FragCoord.xy; vec2 uv = px / R; float asp = R.x / R.y; float H = .37;
  float k = dusk;
  vec3 hor = tri(vec3(.99, .80, .56), vec3(.93, .55, .45), vec3(.16, .15, .22), k);
  vec3 mid = tri(vec3(.66, .70, .74), vec3(.33, .36, .56), vec3(.05, .07, .13), k);
  vec3 zen = tri(vec3(.30, .47, .64), vec3(.11, .17, .34), vec3(.015, .02, .05), k);
  vec3 col;
  // screen glow, used by sky haze, grass and beam
  vec2 sc = (scr.xy + scr.zw) * .5; vec2 sh = (scr.zw - scr.xy) * .5;
  float glowAmt = smoothstep(.35, .9, k);
  if (uv.y > H) {
    float t = (uv.y - H) / (1. - H);
    col = mix(hor, mid, smoothstep(0., .42, t)); col = mix(col, zen, smoothstep(.3, 1., t));
    // the sun sets behind the treeline
    vec2 sun = vec2(.78 * asp, H + .16 - k * .26);
    float sd = length(vec2(uv.x * asp, uv.y) - sun);
    vec3 sunCol = mix(vec3(1., .80, .55), vec3(1., .45, .32), smoothstep(.1, .5, k));
    col += sunCol * (.30 * exp(-sd * 2.6) + .5 * exp(-sd * 18.)) * (1. - smoothstep(.45, .75, k));
    // clouds, lit by whatever light is left
    vec2 q = vec2(uv.x * asp * 1.05 + T * .005, uv.y * 2.6);
    float warp = fbm(q * .9 + vec2(0., T * .003));
    float d = fbm(q * 1.3 + warp * .8);
    float band = smoothstep(.03, .24, t) * (1. - smoothstep(.6, .98, t) * .6);
    float c = smoothstep(.47, .72, d + .1 * band - .05) * band * (1. - k * .35);
    float d2 = fbm(q * 1.3 + warp * .8 + vec2(-.07, -.05));
    float lit = clamp((d - d2) * 5. + .55, 0., 1.);
    vec3 cLit = tri(vec3(1., .90, .76), vec3(.98, .62, .56), vec3(.16, .16, .24), k);
    vec3 cSh = tri(vec3(.58, .56, .64), vec3(.27, .28, .44), vec3(.05, .06, .10), k);
    vec3 cc = mix(cSh, cLit, lit); cc = mix(cc, hor, (1. - t) * .3);
    // stars come out behind the clouds
    vec2 sg = uv * vec2(asp, 1.) * 210.; vec2 si = floor(sg); float sr = hash(si);
    float star = step(.9965, sr) * (1. - smoothstep(.0, .45, length(fract(sg) - .5)));
    star *= .55 + .45 * sin(T * (1.5 + sr * 4.) + sr * 40.);
    col += vec3(.95, .93, 1.) * star * smoothstep(.55, .95, k) * smoothstep(.05, .5, t) * (1. - c);
    col = mix(col, cc, c * .95);
    col = mix(col, hor, exp(-(uv.y - H) * 20.) * .55);
    // treeline
    float tl = H + .011 + .018 * fbm(vec2(uv.x * asp * 8.5, 1.7)) * smoothstep(.0, .32, fbm(vec2(uv.x * asp * 2.1, 4.)));
    vec3 trees = tri(vec3(.36, .42, .35), vec3(.17, .18, .25), vec3(.03, .035, .05), k);
    if (uv.y < tl) col = mix(col, trees, .85);
  } else {
    float z = (H - uv.y) / H; float v = 1. / (z + .04);
    float X = (uv.x - .5) * asp * v;
    vec3 far = tri(vec3(.64, .63, .42), vec3(.34, .30, .34), vec3(.05, .06, .06), k);
    vec3 near = tri(vec3(.27, .37, .15), vec3(.12, .15, .13), vec3(.015, .025, .02), k);
    col = mix(far, near, smoothstep(0., .9, z));
    float detail = smoothstep(.015, .3, z);
    float patches = fbm(vec2(X * .32, v * .21));
    col *= mix(1., .80 + .36 * patches, smoothstep(0., .12, z));
    float sc2 = .35 + z * 1.1;
    vec2 bp = vec2(px.x / R.y * 520. / sc2, px.y / R.y * 120. / sc2);
    float blades = noise(bp + vec2(sin(px.y * .02 + T * .8) * .6, 0.)) * .6 + noise(bp * 2.3) * .4;
    col *= mix(1., .86 + .24 * blades, detail);
    float gust = fbm(vec2(X * .22 - T * .30, v * .16 - T * .04));
    col += tri(vec3(.12, .11, .05), vec3(.06, .05, .06), vec3(.012, .012, .01), k) * smoothstep(.45, .85, gust) * detail;
    col = mix(col, hor, exp(-z * 16.) * .5);
    // the film lights the grass in front of the screen
    vec2 gp = vec2((px.x - sc.x) / (sh.x * 3.2), (scr.y - px.y) / (sh.y * 6.));
    float pool = exp(-dot(gp, gp) * 1.6) * step(0., gp.y + .05);
    col += scrCol * pool * .55 * glowAmt * (.8 + .2 * blades);
  }
  // haze around the screen
  vec2 hd = (px - sc) / (sh * vec2(2.6, 3.4));
  col += scrCol * exp(-dot(hd, hd)) * .16 * glowAmt;
  // the projector beam: from behind the audience to the screen, dust in the light
  vec2 O = vec2(R.x * .5, -R.y * .18);
  vec2 dir = sc - O; float L = length(dir); dir /= L;
  vec2 rel = px - O; float along = dot(rel, dir) / L; float side = abs(dot(rel, vec2(-dir.y, dir.x)));
  float halfW = mix(R.x * .02, sh.x * .98, clamp(along, 0., 1.));
  float inCone = (1. - smoothstep(halfW * .55, halfW, side)) * step(0., along) * (1. - smoothstep(.97, 1., along));
  float dust = fbm(px / R.y * vec2(7., 7.) + vec2(T * .05, -T * .02));
  float motes = pow(noise(px / 2.6 + vec2(T * 1.7, T * .6)), 46.) * 2.2 * smoothstep(.2, .7, along);
  vec3 beamCol = mix(vec3(1., .94, .82), scrCol, .45);
  col += beamCol * inCone * (.03 + .085 * dust + motes) * beam * smoothstep(0., .35, along);
  // fireflies over the field
  float ff = 0.;
  for (int i = 0; i < 16; i++) {
    float fi = float(i);
    vec2 fp = vec2(hash(vec2(fi, 1.)) * asp, .05 + .28 * hash(vec2(fi, 2.)));
    fp += vec2(sin(T * .23 + fi * 3.1) * .05, sin(T * .37 + fi) * .02);
    float blink = smoothstep(.55, 1., sin(T * (.6 + hash(vec2(fi, 3.)) * .9) + fi * 7.));
    float dd = length(vec2(uv.x * asp, uv.y) - fp);
    ff += blink * (exp(-dd * 340.) * 1.1 + exp(-dd * 70.) * .16);
  }
  col += vec3(.95, .92, .45) * ff * smoothstep(.6, .95, k);
  // vignette + grain
  float vig = smoothstep(1.3, .3, length((uv - .5) * vec2(asp * .6, 1.)));
  col *= mix(.72 - k * .2, 1., vig);
  col += (hash(px + fract(T * 7.3) * 91.) - .5) * (.035 + k * .02);
  gl_FragColor = vec4(col, 1.);
}`;

export function createWorld(canvas) {
  const gl = canvas.getContext('webgl', { antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: false });
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }'));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, WORLD_FS));
  gl.linkProgram(prog); gl.useProgram(prog);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = {}; ['R', 'T', 'dusk', 'beam', 'scr', 'scrCol'].forEach((n) => { U[n] = gl.getUniformLocation(prog, n); });
  // the field renders below full resolution (it is soft by nature) and steps down further if frames run long
  let scale = 1, quality = 1;
  const cap = () => Math.min(window.devicePixelRatio || 1, 1.25) * quality;
  function resize() { scale = cap(); canvas.width = Math.max(2, Math.round(canvas.clientWidth * scale)); canvas.height = Math.max(2, Math.round(canvas.clientHeight * scale)); gl.viewport(0, 0, canvas.width, canvas.height); }
  resize();
  let acc = 0, n = 0;
  return {
    resize,
    // fed with frame times: if the page runs below ~50 fps, draw the field with fewer pixels
    tune(dt) { acc += dt; n++; if (n < 40) return; const avg = acc / n; acc = 0; n = 0; if (avg > .021 && quality > .5) { quality = Math.max(.5, quality * .8); resize(); } },
    // rect: the screen's DOM rect (CSS px, top-left origin)
    draw(t, dusk, beam, rect, rgb) {
      const h = canvas.height;
      gl.uniform2f(U.R, canvas.width, h); gl.uniform1f(U.T, t); gl.uniform1f(U.dusk, dusk); gl.uniform1f(U.beam, beam);
      gl.uniform4f(U.scr, rect.left * scale, h - rect.bottom * scale, rect.right * scale, h - rect.top * scale);
      gl.uniform3f(U.scrCol, rgb[0], rgb[1], rgb[2]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}
