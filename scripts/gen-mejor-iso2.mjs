// Generates the Mejor homepage 3-2 "software development" isometric illustration (iso-2) as an animated scene.
//   node scripts/gen-mejor-iso2.mjs
//
// Source art: mejor-frontend public/images/home/iso-2.webp (1536×1024, transparent background). The violet
// code lines, the terminal cursor and the two connectors leaving the server are painted out of the raster
// (diffusion inpaint) and revealed again from the ORIGINAL pixels through a trimmed-stroke alpha matte, so
// they draw on with the art's own rendering (no vector look-alike). Pulses and rings are vector overlays;
// the database / cube / cloud / </> glows are brightened crops of the art's own violet pixels.
//
// Timeline (60 fps) — markers "intro" [0, 200) plays once, "loop" [200, 560) repeats on the site:
//   intro  the illustration fades in, the code lines type in, </> flashes, two pulses carry the code to the
//          server, its LEDs light top to bottom, the connectors draw to the database and the cube (a pulse
//          climbs to the cloud), those light up, the outer pins answer.
//   loop   a highlight runs over the code, then the same chain as pulses, then calm.
//   The terminal cursor blinks throughout (period 60, in phase across the intro → loop seam).
// No effects or blend modes (lottie-web's light player supports neither).

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "public", "projects", "mejor-home", "scene-2");
const SITE_DIR = "/Users/SingYo/Development/Mejor/梅爵官網/mejor-frontend/public/lottie/iso-2";
const SRC_IMG = "/Users/SingYo/Development/Mejor/梅爵官網/mejor-frontend/public/images/home/iso-2.webp";

const W = 1536;
const H = 1024;
const FPS = 60;
const INTRO = 200;
const LOOP = 360;
const OP = INTRO + LOOP;
const DILATE = 4;

// ------------------------------------------------------------------ raster (CanvasKit)

const ckDir = path.dirname(require.resolve("canvaskit-wasm/full"));
const CK = await require(path.join(ckDir, "canvaskit.js"))({ locateFile: (f) => path.join(ckDir, f) });
const info = { width: W, height: H, colorType: CK.ColorType.RGBA_8888, alphaType: CK.AlphaType.Unpremul, colorSpace: CK.ColorSpace.SRGB };
const px = new Uint8Array(CK.MakeImageFromEncoded(fs.readFileSync(SRC_IMG)).readPixels(0, 0, info)); // original, read-only

const xy = (k) => [k % W, (k / W) | 0];
const violet = (k) => { const i = k * 4; return px[i + 3] > 90 && px[i + 2] > 140 && px[i + 2] - px[i + 1] > 60 && px[i + 2] - px[i] > 25; };
const faint = (k) => { const i = k * 4; return px[i + 3] > 60 && px[i + 2] > 70 && px[i + 2] - px[i + 1] > 28 && px[i + 2] - px[i] > 12; };
const light = (k) => { const i = k * 4; return px[i + 3] > 120 && px[i] > 150 && px[i + 1] > 150 && px[i + 2] > 150; };

/** 8-connected pixels passing `test`, grown from the passing pixel nearest the seed, inside the box */
function component(test, [sx, sy], [x0, y0, x1, y1]) {
  let seed = -1, best = Infinity;
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const k = y * W + x, d = (x - sx) ** 2 + (y - sy) ** 2;
      if (d < best && test(k)) { best = d; seed = k; }
    }
  if (seed < 0) throw new Error(`nothing near ${sx},${sy}`);
  const m = new Set([seed]), q = [seed];
  while (q.length) {
    const [x, y] = xy(q.pop());
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy, n = ny * W + nx;
        if (nx >= x0 && ny >= y0 && nx <= x1 && ny <= y1 && !m.has(n) && test(n)) { m.add(n); q.push(n); }
      }
  }
  return [...m];
}
const centroid = (ks) => ks.reduce(([a, b], k) => { const [x, y] = xy(k); return [a + x / ks.length, b + y / ks.length]; }, [0, 0]);
const bbox = (ks) => ks.reduce(([a, b, c, d], k) => { const [x, y] = xy(k); return [Math.min(a, x), Math.min(b, y), Math.max(c, x), Math.max(d, y)]; }, [W, H, 0, 0]);
const r1 = (v) => +v.toFixed(1);

/** ordered centerline of a line-shaped component: geodesic distance from the end nearest `from`, 6 px bins */
function trace(ks, from, step = 6) {
  const inside = new Set(ks);
  let start = ks[0], best = Infinity;
  for (const k of ks) { const [x, y] = xy(k), d = (x - from[0]) ** 2 + (y - from[1]) ** 2; if (d < best) { best = d; start = k; } }
  const dist = new Map([[start, 0]]), q = [start];
  for (let h = 0; h < q.length; h++) {
    const k = q[h], [x, y] = xy(k);
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const n = (y + dy) * W + x + dx;
        if (inside.has(n) && !dist.has(n)) { dist.set(n, dist.get(k) + 1); q.push(n); }
      }
  }
  const bins = [];
  for (const [k, d] of dist) { const b = (d / step) | 0, [x, y] = xy(k); bins[b] ??= [0, 0, 0]; bins[b][0] += x; bins[b][1] += y; bins[b][2]++; }
  return bins.filter(Boolean).map(([x, y, n]) => [r1(x / n), r1(y / n)]);
}

/** straight round-capped stroke fitted to a component: principal axis, ends inset by half the width */
function segment(ks) {
  const [mx, my] = centroid(ks);
  let sxx = 0, sxy = 0, syy = 0;
  for (const k of ks) { const [x, y] = xy(k); sxx += (x - mx) ** 2; sxy += (x - mx) * (y - my); syy += (y - my) ** 2; }
  const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy), ux = Math.cos(ang), uy = Math.sin(ang);
  let s0 = Infinity, s1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const k of ks) {
    const [x, y] = xy(k), s = (x - mx) * ux + (y - my) * uy, v = (y - my) * ux - (x - mx) * uy;
    s0 = Math.min(s0, s); s1 = Math.max(s1, s); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
  }
  const w = v1 - v0 + 1, vc = (v0 + v1) / 2;
  const at = (s) => [r1(mx + ux * s - uy * vc), r1(my + uy * s + ux * vc)];
  const [a, b] = [at(s0 + w / 2), at(s1 - w / 2)];
  return a[0] <= b[0] ? { a, b, w: r1(w) } : { a: b, b: a, w: r1(w) };
}

function ringAt([gx, gy], rMax = 15) {
  const pts = [];
  for (let y = gy - rMax; y <= gy + rMax; y++)
    for (let x = gx - rMax; x <= gx + rMax; x++)
      if ((x - gx) ** 2 + (y - gy) ** 2 <= rMax * rMax && light(y * W + x)) pts.push([x, y]);
  const c = [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
  return { c: c.map(r1), r: r1(Math.max(...pts.map(([x, y]) => Math.hypot(x - c[0], y - c[1])))) };
}

/** a violet dot: [x, y, r] from its wide rows only, so a dashed line through it doesn't skew it */
function pin([gx, gy], box = 12) {
  const rows = new Map();
  for (const k of component(violet, [gx, gy], [gx - box, gy - box, gx + box, gy + box])) {
    const [x, y] = xy(k), r = rows.get(y) ?? [x, x];
    rows.set(y, [Math.min(r[0], x), Math.max(r[1], x)]);
  }
  const widest = Math.max(...[...rows.values()].map(([a, b]) => b - a + 1));
  const body = [...rows].filter(([, [a, b]]) => b - a + 1 >= widest * 0.5);
  const ys = body.map(([y]) => y), xs = body.flatMap(([, r]) => r);
  return [r1((Math.min(...xs) + Math.max(...xs)) / 2), r1((Math.min(...ys) + Math.max(...ys)) / 2), r1(widest / 2)];
}

// ------------------------------------------------------------------ measure the art

const CODE_BOX = [440, 420, 580, 570];
const CODE_PX = [436, 459, 483, 506, 530].map((y) => component(faint, [458, y], CODE_BOX));
const CODE = CODE_PX.map(segment);
const CURSOR_PX = component(faint, [251, 517], [226, 498, 278, 538]);
const CURSOR = segment(CURSOR_PX);

const MID_BOX = [575, 415, 725, 595];
const C1 = segment([...new Set([...component(faint, [690, 442], MID_BOX), ...component(faint, [618, 481], MID_BOX)])]);
const C2 = segment(component(faint, [671, 556], MID_BOX));

const C3_PX = component(faint, [775, 660], [630, 645, 790, 800]); // server → cube (through the relay dot)
const C4_PX = component(faint, [1036, 594], [1030, 585, 1211, 730]); // server port → database
const RELAY_RING = ringAt([703, 770]);

const LEDS = [[748, 442], [748, 522], [748, 603]].map((g) => pin(g));
const PINS = { port: pin([1022, 584]), cloud: pin([1025, 350]), top: pin([846, 212]), left: pin([449, 635]) };
const RELAY = [...RELAY_RING.c, RELAY_RING.r - 2.5];

// the dashed line from the server top up to the cloud
const DASH = (() => {
  const x = Math.round(PINS.cloud[0]), ys = [];
  for (let y = 262; y <= 420; y++) for (let dx = -3; dx <= 3; dx++) if (faint(y * W + x + dx)) { ys.push(y); break; }
  return { x: PINS.cloud[0], top: Math.min(...ys), bottom: Math.max(...ys) };
})();

const DB = { cx: 1290.4, cy: 576.4, rx: 78.1, ry: 41.6 }; // database top rim (read off a grid crop)

// ------------------------------------------------------------------ base: paint the animated parts out

const core = new Uint8Array(W * H);
for (const ks of [...CODE_PX, CURSOR_PX, C3_PX, C4_PX]) for (const k of ks) core[k] = 1;
{
  const [cx, cy] = RELAY_RING.c, rr = RELAY_RING.r + 1.5;
  for (let y = Math.floor(cy - rr); y <= cy + rr; y++) for (let x = Math.floor(cx - rr); x <= cx + rr; x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= rr * rr) core[y * W + x] = 1;
}
const hole = new Uint8Array(W * H);
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++)
    if (core[y * W + x])
      for (let dy = -DILATE; dy <= DILATE; dy++)
        for (let dx = -DILATE; dx <= DILATE; dx++) {
          const nx = x + dx, ny = y + dy;
          if (dx * dx + dy * dy <= DILATE * DILATE && nx >= 0 && ny >= 0 && nx < W && ny < H && px[(ny * W + nx) * 4 + 3] > 0) hole[ny * W + nx] = 1;
        }

// diffusion inpaint (Jacobi) of the hole from its surroundings, alpha included
const base = new Uint8Array(px);
let minHoleAlpha = 255;
{
  const idx = [];
  for (let k = 0; k < W * H; k++) if (hole[k]) { idx.push(k); minHoleAlpha = Math.min(minHoleAlpha, px[k * 4 + 3]); }
  const val = new Float32Array(W * H * 4);
  for (let k = 0; k < W * H; k++) for (let c = 0; c < 4; c++) val[k * 4 + c] = hole[k] ? 0 : px[k * 4 + c];
  const next = new Float32Array(idx.length * 4);
  for (let it = 0; it < 240; it++) {
    idx.forEach((k, n) => {
      const nb = [k - 1, k + 1, k - W, k + W];
      for (let c = 0; c < 4; c++) {
        let s = 0, w = 0;
        for (const m of nb) { const wt = !hole[m] ? 1 : it === 0 ? 0 : 1; s += val[m * 4 + c] * wt; w += wt; }
        next[n * 4 + c] = w ? s / w : 0;
      }
    });
    idx.forEach((k, n) => { for (let c = 0; c < 4; c++) val[k * 4 + c] = next[n * 4 + c]; });
  }
  idx.forEach((k) => { for (let c = 0; c < 4; c++) base[k * 4 + c] = Math.round(val[k * 4 + c]); });
}

// reveal source: the original pixels inside the hole, transparent elsewhere
const reveal = new Uint8Array(px);
for (let k = 0; k < W * H; k++) if (!hole[k]) reveal[k * 4 + 3] = 0;

function encode(buf, w, h, file) {
  const img = CK.MakeImage({ ...info, width: w, height: h }, buf, w * 4);
  const bytes = img.encodeToBytes(CK.ImageFormat.WEBP, 92) ?? img.encodeToBytes();
  fs.writeFileSync(path.join(OUT_DIR, file), Buffer.from(bytes));
  return bytes.length;
}

/** brightened copy of the art's violet pixels in a box (alpha = how violet), for "lights up" flashes */
function glowCrop(id, [x0, y0, x1, y1]) {
  const w = x1 - x0 + 1, h = y1 - y0 + 1, buf = new Uint8Array(w * h * 4);
  const sm = (e0, e1, v) => { const t = Math.min(1, Math.max(0, (v - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = ((y0 + y) * W + x0 + x) * 4, o = (y * w + x) * 4;
      const [r, g, b, a] = [px[i], px[i + 1], px[i + 2], px[i + 3]];
      buf[o] = Math.min(255, r * 1.85 + 36);
      buf[o + 1] = Math.min(255, g * 1.85 + 28);
      buf[o + 2] = Math.min(255, b * 1.6 + 44);
      buf[o + 3] = Math.round(255 * sm(22, 70, b - g) * sm(55, 120, b) * (a / 255));
    }
  return { id, x: x0, y: y0, w, h, bytes: encode(buf, w, h, `${id}.webp`) };
}

fs.mkdirSync(OUT_DIR, { recursive: true });
for (const f of fs.readdirSync(OUT_DIR)) if (/\.(webp|png)$/.test(f)) fs.rmSync(path.join(OUT_DIR, f));
const sizes = { base: encode(base, W, H, "base.webp"), reveal: encode(reveal, W, H, "reveal.webp") };
const GLOW = {
  glyph: glowCrop("glow-code", [426, 336, 514, 404]),
  db: glowCrop("glow-database", [1205, 530, 1375, 625]),
  cube: glowCrop("glow-cube", [498, 716, 580, 842]),
  cloud: glowCrop("glow-cloud", [960, 140, 1175, 320]),
};

// ------------------------------------------------------------------ Lottie helpers (as gen-mejor-iso1)

const rgb = (h) => [1, 3, 5].map((i) => +(parseInt(h.slice(i, i + 2), 16) / 255).toFixed(4)).concat(1);
const C = { bg: rgb("#11111A"), accent: rgb("#7484FD"), halo: rgb("#B1BFFF"), core: rgb("#EAEFFF"), white: [1, 1, 1, 1] };

const EASE = {
  out: [0, 0.65, 0.51, 0.99], // settle-soft
  sharp: [0.2, 0.75, 0.34, 0.94], // entrance-sharp
  trace: [0.45, 0, 0.25, 1], // near-linear middle, soft ends
  lin: [0, 0, 1, 1],
};
const st = (k) => ({ a: 0, k });
const slot = (sid, k) => ({ a: 0, k, sid });

/** [[frame, value, ease?], ...] sorted; ease shapes the segment leaving that key ("hold" = step). */
function kf(list) {
  const sorted = [...list].sort((a, b) => a[0] - b[0]);
  return {
    a: 1,
    k: sorted.map(([t, v, e = "out"], idx) => {
      const key = { t, s: Array.isArray(v) ? v : [v] };
      if (idx < sorted.length - 1) {
        if (e === "hold") key.h = 1;
        else {
          const [x1, y1, x2, y2] = EASE[e];
          key.o = { x: [x1], y: [y1] };
          key.i = { x: [x2], y: [y2] };
        }
      }
      return key;
    }),
  };
}
/** a value that rests at `rest` and runs `shape(t0)` key lists at every event time */
const events = (rest, times, shape) => kf([[0, rest, "lin"], ...times.flatMap(shape)]);

function bezierEase([x1, y1, x2, y2]) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const X = (t) => ((ax * t + bx) * t + cx) * t;
  const Y = (t) => ((ay * t + by) * t + cy) * t;
  return (x) => {
    let lo = 0, hi = 1;
    for (let n = 0; n < 40; n++) { const m = (lo + hi) / 2; if (X(m) < x) lo = m; else hi = m; }
    return Y((lo + hi) / 2);
  };
}

const tr = (o = {}) => ({ ty: "tr", p: o.p ?? st([0, 0]), a: st(o.a ?? [0, 0]), s: o.s ?? st([100, 100]), r: st(0), o: o.o ?? st(100), sk: st(0), sa: st(0) });
const group = (nm, items, t = tr()) => ({ ty: "gr", nm, it: [...items, t] });
const shp = (nm, bez) => ({ ty: "sh", nm, ks: st(bez) });
const ell = (s, p = [0, 0]) => ({ ty: "el", p: st(p), s: s.a !== undefined ? s : st(s) });
const fill = (c, o = 100) => ({ ty: "fl", c, o: typeof o === "number" ? st(o) : o, r: 1 });
const stroke = (c, w, o = 100) => ({ ty: "st", c, o: typeof o === "number" ? st(o) : o, w: st(w), lc: 2, lj: 2, ml: 4 });
const trim = (s, e) => ({ ty: "tm", nm: "trace", s, e, o: st(0), m: 1 });
const layerKs = (o = {}) => ({ o: o.o ?? st(100), r: st(0), p: o.p?.a !== undefined ? o.p : st(o.p ?? [0, 0, 0]), a: st(o.a ?? [0, 0, 0]), s: o.s ?? st([100, 100, 100]) });
const shapeLayer = (nm, shapes, ks = layerKs(), ip = 0, op = OP) => ({ ddd: 0, ty: 4, nm, sr: 1, ks, ao: 0, shapes, ip, op, st: 0, bm: 0 });
const imageLayer = (nm, refId, ks, ip = 0, op = OP) => ({ ddd: 0, ty: 2, nm, refId, sr: 1, ks, ao: 0, ip, op, st: 0, bm: 0 });
const accent = () => slot("accentColor", C.accent);

function smooth(pts, r = 2) {
  return pts.map((p, k) => {
    if (k < r || k >= pts.length - r) return p;
    let x = 0, y = 0;
    for (let j = -r; j <= r; j++) { x += pts[k + j][0]; y += pts[k + j][1]; }
    return [x / (2 * r + 1), y / (2 * r + 1)];
  });
}
function catmull(pts) {
  const n = pts.length;
  const T = pts.map((_, k) => {
    const a = pts[Math.max(0, k - 1)], b = pts[Math.min(n - 1, k + 1)];
    const div = k === 0 || k === n - 1 ? 1 : 2;
    return [(b[0] - a[0]) / div / 3, (b[1] - a[1]) / div / 3];
  });
  const r2 = (v) => [+v[0].toFixed(2), +v[1].toFixed(2)];
  return { c: false, v: pts.map(r2), o: T.map(r2), i: T.map(([x, y]) => r2([-x, -y])) };
}
const seg = ({ a, b }) => ({ c: false, v: [a, b], i: [[0, 0], [0, 0]], o: [[0, 0], [0, 0]] });
/** push both ends `d` px further along their end directions (matte strokes must cover the line's caps) */
function extend(pts, d) {
  const dir = (p, q) => { const l = Math.hypot(p[0] - q[0], p[1] - q[1]); return [(p[0] - q[0]) / l, (p[1] - q[1]) / l]; };
  const n = pts.length, s = dir(pts[0], pts[2]), e = dir(pts[n - 1], pts[n - 3]);
  return [[pts[0][0] + s[0] * d, pts[0][1] + s[1] * d], ...pts, [pts[n - 1][0] + e[0] * d, pts[n - 1][1] + e[1] * d]];
}
function polyline(pts) {
  const lens = [0];
  for (let k = 1; k < pts.length; k++) lens.push(lens[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
  const nearest = ([x, y]) => pts.reduce((b, p, k) => (Math.hypot(p[0] - x, p[1] - y) < Math.hypot(pts[b][0] - x, pts[b][1] - y) ? k : b), 0);
  const distTo = ([x, y]) => {
    let best = Infinity;
    for (let k = 1; k < pts.length; k++) {
      const [ax, ay] = pts[k - 1], [bx, by] = pts[k], vx = bx - ax, vy = by - ay;
      const t = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy)));
      best = Math.min(best, Math.hypot(ax + vx * t - x, ay + vy * t - y));
    }
    return best;
  };
  return { pts, fractionAt: (p) => lens[nearest(p)] / lens[lens.length - 1], distTo };
}

// ------------------------------------------------------------------ paths

const C3 = polyline(smooth(trace(C3_PX, [775, 650])));
const C4 = polyline(smooth(trace(C4_PX, [1034, 592])));
const C3_BEZ = catmull(C3.pts);
const C4_BEZ = catmull(C4.pts);
// matte stroke = twice the farthest line pixel from the centreline, plus the inpaint dilation
const matteWidth = (line, ks) => r1(2 * (Math.max(...ks.map((k) => line.distTo(xy(k)))) + DILATE) + 2);
const MW = { c3: matteWidth(C3, C3_PX.filter((k) => Math.hypot(xy(k)[0] - RELAY_RING.c[0], xy(k)[1] - RELAY_RING.c[1]) > RELAY_RING.r + 2)), c4: matteWidth(C4, C4_PX) };
const RELAY_FR = C3.fractionAt(RELAY_RING.c);
const DASH_BEZ = seg({ a: [DASH.x, DASH.bottom], b: [DASH.x, DASH.top] }); // climbs to the cloud
const CLOUD_FR = (DASH.bottom - PINS.cloud[1]) / (DASH.bottom - DASH.top);

// ------------------------------------------------------------------ timeline

const L = (f) => INTRO + f;
// one entry per pass: the intro (draw-ons ride these windows) and the loop (pulses only)
const BEATS = [
  {
    code: [0, 1, 2, 3, 4].map((k) => [34 + 7 * k, 50 + 7 * k]),
    glyph: 80,
    c1: [82, 104],
    c2: [88, 110],
    leds: [104, 111, 118],
    port: 120,
    c4: [120, 156],
    c3: [126, 162],
    dash: [128, 150],
    cloud: 150,
    db: 156,
    cube: 162,
    answers: [160, 166],
  },
  {
    code: [0, 1, 2, 3, 4].map((k) => [L(24 + 6 * k), L(42 + 6 * k)]),
    glyph: L(70),
    c1: [L(72), L(94)],
    c2: [L(78), L(100)],
    leds: [L(94), L(101), L(108)],
    port: L(110),
    c4: [L(110), L(146)],
    c3: [L(116), L(152)],
    dash: [L(118), L(140)],
    cloud: L(140),
    db: L(146),
    cube: L(152),
    answers: [L(150), L(156)],
  },
];
const FADE = kf([[0, 0, "out"], [40, 100]]);
const BLINK_FROM = 40; // cursor: 4-frame fades, on 26, off 26, period 60 — frames 200 and 560 land on the same phase
const BLINK = kf([
  [0, 0, "lin"],
  ...Array.from({ length: Math.ceil((OP - BLINK_FROM) / 60) + 1 }, (_, n) => BLINK_FROM + 60 * n).flatMap((t) => [[t, 0, "lin"], [t + 4, 100, "hold"], [t + 30, 100, "lin"], [t + 34, 0, "hold"]]),
]);
const traceEase = bezierEase(EASE.trace);
const headFrameAt = ([f0, f1], fraction) => {
  for (let f = f0; f <= f1; f++) if (traceEase((f - f0) / (f1 - f0)) >= fraction) return f;
  return f1;
};
const both = (key) => BEATS.map((b) => b[key]);

// ------------------------------------------------------------------ layers (first = top)

function pinPulse(nm, [x, y, r], times, { reach = 22, peak = 70 } = {}) {
  const ring = group("ring", [
    ell(events([r * 2, r * 2], times, (t) => [[t, [r * 2, r * 2], "out"], [t + 32, [(r + reach) * 2, (r + reach) * 2], "hold"], [t + 33, [r * 2, r * 2], "lin"]])),
    stroke(st(C.halo), 2, events(0, times, (t) => [[t, 0, "sharp"], [t + 3, peak, "out"], [t + 32, 0, "lin"]])),
    stroke(accent(), 6, events(0, times, (t) => [[t, 0, "sharp"], [t + 3, peak * 0.35, "out"], [t + 32, 0, "lin"]])),
  ]);
  const flash = group("flash", [ell([r * 2 + 6, r * 2 + 6]), fill(st(C.halo), events(0, times, (t) => [[t, 0, "sharp"], [t + 4, 55, "out"], [t + 26, 0, "lin"]]))]);
  return shapeLayer(nm, [ring, flash], layerKs({ p: [x, y, 0] }));
}

/** light pulse riding a path: the tail trails the head by `lag` frames */
function pulseLayer(nm, bez, windows, { lag = 9, core = 3.5, glow = [9, 55], haze = [20, 16] } = {}) {
  return shapeLayer(nm, [
    group("pulse", [
      shp("path", bez),
      trim(
        kf([[0, 0, "lin"], ...windows.flatMap(([f0, f1]) => [[f0 + lag, 0, "trace"], [f1 + lag, 100, "hold"], [f1 + lag + 1, 0, "lin"]])]),
        kf([[0, 0, "lin"], ...windows.flatMap(([f0, f1]) => [[f0, 0, "trace"], [f1, 100, "hold"], [f1 + lag + 1, 0, "lin"]])]),
      ),
      stroke(st(C.core), core),
      stroke(accent(), glow[0], glow[1]),
      stroke(accent(), haze[0], haze[1]),
    ]),
  ]);
}

const glowLayer = (nm, g, times, peak = 95) =>
  imageLayer(nm, g.id, layerKs({ p: [g.x, g.y, 0], o: events(0, times, (t) => [[t - 2, 0, "sharp"], [t + 6, peak, "out"], [t + 34, 0, "lin"]]) }));

const drawOn = ([f0, f1]) => kf([[0, 0, "lin"], [f0, 0, "trace"], [f1, 100]]);
const relayPop = headFrameAt(BEATS[0].c3, RELAY_FR) - 2;
const relayHole = RELAY_RING.r + 1.5 + DILATE + 1;

const revealMatte = shapeLayer("reveal · matte", [
  ...CODE.map((c, k) => group(`code ${k + 1}`, [shp("line", seg(c)), trim(st(0), drawOn(BEATS[0].code[k])), stroke(st(C.white), r1(c.w + 2 * DILATE + 2))])),
  group("cursor", [shp("cursor", seg(CURSOR)), stroke(st(C.white), r1(CURSOR.w + 2 * DILATE + 2))], tr({ o: BLINK })),
  group("server → cube", [shp("line", catmull(extend(C3.pts, 6))), trim(st(0), drawOn(BEATS[0].c3)), stroke(st(C.white), MW.c3)]),
  group("relay dot", [ell([relayHole * 2, relayHole * 2]), fill(st(C.white))], tr({
    p: st(RELAY_RING.c),
    s: kf([[0, [0, 0], "lin"], [relayPop, [0, 0], "sharp"], [relayPop + 8, [118, 118], "out"], [relayPop + 16, [100, 100]]]),
  })),
  group("server → database", [shp("line", catmull(extend(C4.pts, 6))), trim(st(0), drawOn(BEATS[0].c4)), stroke(st(C.white), MW.c4)]),
]);

const dbTimes = both("db");
const dbRing = shapeLayer("database · ring", [
  group("ring", [
    ell([DB.rx * 2, DB.ry * 2]),
    stroke(st(C.core), 2, events(0, dbTimes, (t) => [[t, 0, "sharp"], [t + 4, 80, "out"], [t + 30, 0, "lin"]])),
    stroke(accent(), 7, events(0, dbTimes, (t) => [[t, 0, "sharp"], [t + 4, 28, "out"], [t + 30, 0, "lin"]])),
  ], tr({ s: events([40, 40], dbTimes, (t) => [[t, [40, 40], "out"], [t + 30, [92, 92], "hold"], [t + 31, [40, 40], "lin"]]) })),
], layerKs({ p: [DB.cx, DB.cy, 0] }));

const layers = [
  ...CODE.map((c, k) => pulseLayer(`code · line ${k + 1} highlight`, seg(c), BEATS.map((b) => b.code[k]), { lag: 3, core: 1.8, glow: [5, 40], haze: [10, 10] })),
  pulseLayer("editor → server · upper pulse", seg(C1), both("c1"), { core: 3, glow: [8, 50], haze: [18, 14] }),
  pulseLayer("editor → server · lower pulse", seg(C2), both("c2"), { core: 3, glow: [8, 50], haze: [18, 14] }),
  pulseLayer("server → database · pulse", C4_BEZ, both("c4")),
  pulseLayer("server → cube · pulse", C3_BEZ, both("c3")),
  pulseLayer("server → cloud · pulse", DASH_BEZ, both("dash"), { lag: 7, core: 2.6, glow: [8, 50], haze: [16, 14] }),

  pinPulse("pin · relay", RELAY, BEATS.map((b) => headFrameAt(b.c3, RELAY_FR)), { reach: 16 }),
  pinPulse("pin · port", PINS.port, both("port"), { reach: 16 }),
  pinPulse("pin · cloud", PINS.cloud, BEATS.map((b) => headFrameAt(b.dash, CLOUD_FR)), { reach: 16 }),
  ...LEDS.map((led, i) => pinPulse(`server · led ${i + 1}`, led, BEATS.map((b) => b.leds[i]), { reach: 14, peak: 75 })),
  pinPulse("pin · top", PINS.top, BEATS.map((b) => b.answers[0])),
  pinPulse("pin · left", PINS.left, BEATS.map((b) => b.answers[1])),

  dbRing,
  glowLayer("database · glow", GLOW.db, dbTimes),
  glowLayer("cube · glow", GLOW.cube, both("cube")),
  glowLayer("cloud · glow", GLOW.cloud, both("cloud")),
  glowLayer("editor </> · glow", GLOW.glyph, both("glyph")),

  { ...revealMatte, td: 1 },
  { ...imageLayer("reveal · original pixels (code, cursor, connectors)", "reveal", layerKs({ o: FADE })), tt: 1 },
  imageLayer("base · iso-2 (animated parts painted out)", "base", layerKs({ o: FADE })),
  shapeLayer("background", [group("bg", [{ ty: "rc", p: st([W / 2, H / 2]), s: st([W, H]), r: st(0) }, fill(slot("bgColor", C.bg))])]),
].map((layer, k) => ({ ...layer, ind: k + 1 }));

const doc = {
  v: "5.12.0",
  fr: FPS,
  ip: 0,
  op: OP,
  w: W,
  h: H,
  nm: "Mejor 首頁 3-2 · 軟體開發等距插圖（淡入開場＋資料流循環）",
  ddd: 0,
  markers: [
    { tm: 0, cm: "intro", dr: INTRO },
    { tm: INTRO, cm: "loop", dr: LOOP },
  ],
  assets: [
    { id: "base", w: W, h: H, u: "", p: "base.webp", e: 0 },
    { id: "reveal", w: W, h: H, u: "", p: "reveal.webp", e: 0 },
    ...Object.values(GLOW).map((g) => ({ id: g.id, w: g.w, h: g.h, u: "", p: `${g.id}.webp`, e: 0 })),
  ],
  slots: { bgColor: { p: st(C.bg) }, accentColor: { p: st(C.accent) } },
  layers,
};

const controls = {
  controls: [
    { sid: "bgColor", label: "背景色" },
    { sid: "accentColor", label: "光暈色（紫）" },
  ],
};

fs.writeFileSync(path.join(OUT_DIR, "lottie.json"), JSON.stringify(doc));
fs.writeFileSync(path.join(OUT_DIR, "controls.json"), JSON.stringify(controls, null, 2) + "\n");

// site export for mejor-frontend (LottieIllustration in the 3-2 block): same animation without the
// preview background, so the block's violet band shows through around the art
fs.mkdirSync(SITE_DIR, { recursive: true });
for (const f of fs.readdirSync(SITE_DIR)) if (/\.(webp|png)$/.test(f)) fs.rmSync(path.join(SITE_DIR, f));
fs.writeFileSync(path.join(SITE_DIR, "lottie.json"), JSON.stringify({ ...doc, layers: doc.layers.filter((l) => l.nm !== "background") }));
for (const a of doc.assets) fs.copyFileSync(path.join(OUT_DIR, a.p), path.join(SITE_DIR, a.p));

const kb = (b) => (b / 1024).toFixed(0);
console.log(`wrote ${path.relative(ROOT, OUT_DIR)} · ${layers.length} layers · ${OP} frames (intro ${INTRO} + loop ${LOOP})`);
console.log("code", JSON.stringify(CODE));
console.log("cursor", JSON.stringify(CURSOR), "c1", JSON.stringify(C1), "c2", JSON.stringify(C2));
console.log(`c3 ${C3.pts.length} pts ${JSON.stringify(C3.pts[0])}→${JSON.stringify(C3.pts.at(-1))} bbox ${bbox(C3_PX)} mw ${MW.c3} relay ${JSON.stringify(RELAY_RING)} @${RELAY_FR.toFixed(2)}`);
console.log(`c4 ${C4.pts.length} pts ${JSON.stringify(C4.pts[0])}→${JSON.stringify(C4.pts.at(-1))} bbox ${bbox(C4_PX)} mw ${MW.c4}`);
console.log("leds", JSON.stringify(LEDS), "pins", JSON.stringify(PINS), "dash", JSON.stringify(DASH), `cloud @${CLOUD_FR.toFixed(2)}`);
console.log(`hole min alpha ${minHoleAlpha} · base ${kb(sizes.base)}KB · reveal ${kb(sizes.reveal)}KB · glows ${Object.values(GLOW).map((g) => `${g.id} ${kb(g.bytes)}KB`).join(", ")} · json ${kb(fs.statSync(path.join(OUT_DIR, "lottie.json")).size)}KB`);
