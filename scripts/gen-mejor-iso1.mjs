// Generates the Mejor homepage 3-2 "UIUX design" isometric illustration (iso-1) as an animated scene.
//   node scripts/gen-mejor-iso1.mjs
//
// Source art: mejor-frontend public/images/home/iso-1.webp (1536×1024). The violet connector is
// painted out of the raster (diffusion inpaint) and redrawn as a vector so it can draw on; the rest
// of the art stays the original raster.
//
// Timeline (60 fps) — markers "intro" [0, 200) plays once, "loop" [200, 560) repeats on the site:
//   intro  the illustration fades in; the card's pin pops, the connector draws to the CTA (mid pin and
//          arrow pop as it passes), the CTA is clicked (press dip, release flash, halo, cursor ripple),
//          the other pins answer.
//   loop   a light pulse runs the connector again, click, answers, calm.
// Glows are stacked strokes, no effects (lottie-web's light player ignores effects).

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "public", "projects", "mejor-home", "scene-1");
const SRC_IMG = "/Users/SingYo/Development/Mejor/梅爵官網/mejor-frontend/public/images/home/iso-1.webp";

const W = 1536;
const H = 1024;
const FPS = 60;
const INTRO = 200;
const LOOP = 360;
const OP = INTRO + LOOP;


// ------------------------------------------------------------------ raster prep (CanvasKit)

const ckDir = path.join(path.dirname(require.resolve("canvaskit-wasm/full")));
const CK = await require(path.join(ckDir, "canvaskit.js"))({ locateFile: (f) => path.join(ckDir, f) });

const src = CK.MakeImageFromEncoded(fs.readFileSync(SRC_IMG));
const info = { width: W, height: H, colorType: CK.ColorType.RGBA_8888, alphaType: CK.AlphaType.Unpremul, colorSpace: CK.ColorSpace.SRGB };
const px = new Uint8Array(src.readPixels(0, 0, info));
const at = (x, y) => (y * W + x) * 4;

// 1. connector mask: the violet component that contains the card's pin, dilated to catch AA + glow
const isViolet = (i) => px[i + 3] > 90 && px[i + 2] > 140 && px[i + 2] - px[i + 1] > 60 && px[i + 2] - px[i] > 25;
const core = new Uint8Array(W * H);
{
  const q = [[527, 776]];
  core[776 * W + 527] = 1;
  while (q.length) {
    const [x, y] = q.pop();
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy, k = ny * W + nx;
        if (nx >= 0 && ny >= 0 && nx < W && ny < H && !core[k] && isViolet(k * 4)) { core[k] = 1; q.push([nx, ny]); }
      }
  }
}
// line colour = mean of the brightest 40 % of the core (the plain mean is darkened by AA edges)
const corePx = [];
for (let k = 0; k < W * H; k++) if (core[k]) corePx.push([px[k * 4], px[k * 4 + 1], px[k * 4 + 2]]);
corePx.sort((a, b) => b[0] + b[1] + b[2] - (a[0] + a[1] + a[2]));
const bright = corePx.slice(0, Math.ceil(corePx.length * 0.4));
const LINE_RGB = [0, 1, 2].map((c) => +(bright.reduce((s, p) => s + p[c], 0) / bright.length / 255).toFixed(4)).concat(1);

// arrowhead geometry from the mask (top of the vertical run)
let arrowTop = H, arrowBase = { y: 0, x0: 0, x1: 0 };
for (let y = 600; y < 640; y++) {
  let x0 = W, x1 = -1;
  for (let x = 875; x < 906; x++) if (core[y * W + x]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
  if (x1 >= 0) { arrowTop = Math.min(arrowTop, y); if (x1 - x0 > arrowBase.x1 - arrowBase.x0) arrowBase = { y, x0, x1 }; }
}

const DILATE = 4;
const hole = new Uint8Array(W * H);
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++)
    if (core[y * W + x])
      for (let dy = -DILATE; dy <= DILATE; dy++)
        for (let dx = -DILATE; dx <= DILATE; dx++)
          if (dx * dx + dy * dy <= DILATE * DILATE) {
            const nx = x + dx, ny = y + dy;
            if (nx >= 0 && ny >= 0 && nx < W && ny < H && px[at(nx, ny) + 3] > 0) hole[ny * W + nx] = 1;
          }

// 2. diffusion inpaint (Jacobi) of the hole from its surroundings
{
  const idx = [];
  for (let k = 0; k < W * H; k++) if (hole[k]) idx.push(k);
  const val = new Float32Array(W * H * 3);
  for (let k = 0; k < W * H; k++) for (let c = 0; c < 3; c++) val[k * 3 + c] = hole[k] ? 0 : px[k * 4 + c];
  const known = (k) => !hole[k];
  const next = new Float32Array(idx.length * 3);
  for (let it = 0; it < 220; it++) {
    idx.forEach((k, n) => {
      const nb = [k - 1, k + 1, k - W, k + W];
      for (let c = 0; c < 3; c++) {
        let s = 0, w = 0;
        for (const m of nb) { const wt = known(m) ? 1 : it === 0 ? 0 : 1; s += val[m * 3 + c] * wt; w += wt; }
        next[n * 3 + c] = w ? s / w : 0;
      }
    });
    idx.forEach((k, n) => { for (let c = 0; c < 3; c++) val[k * 3 + c] = next[n * 3 + c]; });
  }
  idx.forEach((k) => { for (let c = 0; c < 3; c++) px[k * 4 + c] = Math.round(val[k * 3 + c]); });
}

function encode(buf, w, h, file) {
  const img = CK.MakeImage({ ...info, width: w, height: h }, buf, w * 4);
  const bytes = img.encodeToBytes(CK.ImageFormat.WEBP, 92) ?? img.encodeToBytes();
  fs.writeFileSync(path.join(OUT_DIR, file), Buffer.from(bytes));
  return bytes.length;
}

fs.mkdirSync(OUT_DIR, { recursive: true });
for (const f of fs.readdirSync(OUT_DIR)) if (/\.(webp|png)$/.test(f)) fs.rmSync(path.join(OUT_DIR, f));

const baseBytes = encode(px, W, H, "base.webp");

// ------------------------------------------------------------------ Lottie helpers

const rgb = (h) => [1, 3, 5].map((i) => +(parseInt(h.slice(i, i + 2), 16) / 255).toFixed(4)).concat(1);
const C = { bg: rgb("#11111A"), accent: rgb("#7484FD"), halo: rgb("#B1BFFF"), core: rgb("#EAEFFF"), ink: rgb("#05050A") };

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

// ------------------------------------------------------------------ vector geometry (measured on iso-1)

// connector centerline: geodesic trace of the violet line, 6 px bins, from the card's pin to the arrow
const RAW = [
  [527.0, 776.0], [541.4, 785.0], [547.3, 788.6], [553.7, 792.6], [559.6, 796.2], [565.6, 800.2],
  [571.4, 803.5], [577.5, 807.5], [583.8, 811.3], [589.5, 814.8], [595.5, 818.5], [601.5, 822.3],
  [607.6, 826.2], [613.4, 829.5], [619.7, 832.8], [625.5, 834.9], [631.6, 836.6], [637.5, 837.6],
  [643.2, 838.3], [649.5, 838.5], [655.8, 838.2], [661.6, 837.3], [667.7, 835.9], [673.5, 834.1],
  [679.5, 831.5], [685.4, 828.5], [691.4, 825.5], [697.6, 822.3], [703.5, 819.0], [709.4, 816.0],
  [715.4, 812.7], [721.5, 809.5], [727.5, 806.5], [733.5, 803.5], [739.4, 800.5], [745.6, 797.1],
  [751.4, 794.2], [757.6, 791.1], [763.5, 788.0], [769.5, 784.9], [775.5, 781.8], [781.5, 778.8],
  [787.4, 775.7], [793.5, 772.5], [799.4, 769.5], [805.6, 766.2], [811.6, 763.1], [817.5, 760.0],
  [823.6, 756.8], [829.5, 753.5], [835.5, 750.5], [841.5, 747.5], [847.5, 744.4], [853.5, 741.4],
  [859.4, 738.3], [865.6, 734.8], [871.5, 731.2], [877.4, 725.7], [882.5, 718.9], [886.0, 712.5],
  [888.5, 706.5], [889.9, 700.2], [890.0, 694.0], [890.0, 688.2], [890.0, 682.5], [890.0, 676.5],
  [890.0, 670.5], [890.0, 664.5], [890.0, 658.5], [890.0, 652.8], [890.0, 646.5], [890.0, 640.5],
  [890.0, 634.5],
];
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
// the line stops at the arrowhead's base; the head is its own shape
const LINE = smooth([...RAW, [890, arrowBase.y]]);
const LINE_BEZ = catmull(LINE);
const lens = [0];
for (let k = 1; k < LINE.length; k++) lens.push(lens[k - 1] + Math.hypot(LINE[k][0] - LINE[k - 1][0], LINE[k][1] - LINE[k - 1][1]));
const fractionAt = ([x, y]) => {
  let best = 0;
  LINE.forEach((p, k) => { if (Math.hypot(p[0] - x, p[1] - y) < Math.hypot(LINE[best][0] - x, LINE[best][1] - y)) best = k; });
  return lens[best] / lens[lens.length - 1];
};

const CTA = { cx: 887.7, cy: 583.9, angle: 29.5, half: 58, r: 17.7 };
function ctaPath(grow = 0) {
  const a = (CTA.angle * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
  const r = CTA.r + grow, L = CTA.half + grow, m = L - r, k = 0.5523 * r;
  const local = [
    [[-m, -r], [-k, 0], [0, 0]],
    [[m, -r], [0, 0], [k, 0]],
    [[L, 0], [0, -k], [0, k]],
    [[m, r], [k, 0], [0, 0]],
    [[-m, r], [0, 0], [-k, 0]],
    [[-L, 0], [0, k], [0, -k]],
  ];
  const lin = ([s, t]) => [s * ca, s * sa + t];
  const r2 = (v) => [+v[0].toFixed(2), +v[1].toFixed(2)];
  return { c: true, v: local.map(([p]) => r2([CTA.cx + lin(p)[0], CTA.cy + lin(p)[1]])), i: local.map(([, i]) => r2(lin(i))), o: local.map(([, , o]) => r2(lin(o))) };
}

const PINS = { start: [527, 776, 9], mid: [890, 695, 4.5], top: [828, 181, 9.5], right: [1216, 372, 8], left: [380, 618, 8.5] };
const CURSOR_TIP = [955, 610];
const ARROW_TIP = [890, arrowTop];
const TOP_DASH = [[828, 194], [828, 330]];

// ------------------------------------------------------------------ timeline

const T = {
  fade: [0, 40], // the whole illustration fades in
  startPin: 44,
  draw: [50, 100], // connector draws on (intro)
};
// interaction beats, intro then loop (relative to each block's start)
const BEATS = [
  { emit: null, head: null, arrive: 100, click: 126, answers: [144, 154, 164], drop: 148 },
  { emit: INTRO + 40, head: [INTRO + 46, INTRO + 128], arrive: INTRO + 124, click: INTRO + 150, answers: [INTRO + 168, INTRO + 178, INTRO + 188], drop: INTRO + 172 },
];
const LAG = 9;
const traceEase = bezierEase(EASE.trace);
const headFrameAt = ([f0, f1], fraction) => {
  for (let f = f0; f <= f1; f++) if (traceEase((f - f0) / (f1 - f0)) >= fraction) return f;
  return f1;
};
const MID_FR = fractionAt(PINS.mid);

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

function ripple(nm, [x, y], times, { from = 8, to = 52, dur = 24, peak = 85 } = {}) {
  return shapeLayer(
    nm,
    [
      group("ring", [
        ell(events([from, from], times, (t) => [[t, [from, from], "out"], [t + dur, [to, to], "hold"], [t + dur + 1, [from, from], "lin"]])),
        stroke(st(C.core), 2, events(0, times, (t) => [[t, 0, "sharp"], [t + 2, peak, "out"], [t + dur, 0, "lin"]])),
        stroke(accent(), 7, events(0, times, (t) => [[t, 0, "sharp"], [t + 2, peak * 0.3, "out"], [t + dur, 0, "lin"]])),
      ]),
    ],
    layerKs({ p: [x, y, 0] }),
  );
}

const ctaFill = (nm, color, opacity, grow = 2) => shapeLayer(nm, [group(nm, [shp("cta", ctaPath(grow)), fill(st(color), opacity)])]);
const clicks = BEATS.map((b) => b.click);
const arrives = BEATS.map((b) => b.arrive);

/** light pulse riding the connector: tail trails the head */
function pulseLayer(nm, windows) {
  return shapeLayer(nm, [
    group("pulse", [
      shp("connector", LINE_BEZ),
      trim(
        kf([[0, 0, "lin"], ...windows.flatMap(([f0, f1]) => [[f0 + LAG, 0, "trace"], [f1 + LAG, 100, "hold"], [f1 + LAG + 1, 0, "lin"]])]),
        kf([[0, 0, "lin"], ...windows.flatMap(([f0, f1]) => [[f0, 0, "trace"], [f1, 100, "hold"], [f1 + LAG + 1, 0, "lin"]])]),
      ),
      stroke(st(C.core), 3.5),
      stroke(accent(), 9, 55),
      stroke(accent(), 20, 16),
    ]),
  ]);
}

/** a vector dot that pops in at `t` and stays */
function popDot(nm, [x, y, r], t, color = LINE_RGB) {
  return shapeLayer(
    nm,
    [group("dot", [ell([r * 2, r * 2]), fill(st(color))], tr({ s: kf([[0, [0, 0], "lin"], [t, [0, 0], "sharp"], [t + 8, [118, 118], "out"], [t + 16, [100, 100]]]) }))],
    layerKs({ p: [x, y, 0] }),
  );
}


const layers = [
  ripple("cursor · ripple outer", CURSOR_TIP, clicks.map((t) => t + 6), { to: 78, dur: 30, peak: 55 }),
  ripple("cursor · ripple", CURSOR_TIP, clicks),

  ctaFill("cta · release flash", C.core, events(0, clicks, (t) => [[t + 6, 0, "sharp"], [t + 10, 42, "out"], [t + 46, 0, "lin"]])),
  ctaFill("cta · press", C.ink, events(0, clicks, (t) => [[t, 0, "sharp"], [t + 4, 30, "lin"], [t + 7, 30, "out"], [t + 13, 0, "lin"]])),
  shapeLayer("cta · halo", [
    group("halo", [shp("cta", ctaPath(4)), stroke(st(C.halo), 2.5), stroke(accent(), 8, 30)], tr({
      p: st([CTA.cx, CTA.cy]),
      a: [CTA.cx, CTA.cy],
      s: events([100, 100], clicks, (t) => [[t + 6, [100, 100], "out"], [t + 44, [126, 126], "hold"], [t + 45, [100, 100], "lin"]]),
      o: events(0, clicks, (t) => [[t + 6, 0, "sharp"], [t + 10, 80, "out"], [t + 44, 0, "lin"]]),
    })),
  ]),
  ctaFill("cta · arrival glow", C.halo, kf([[0, 0, "lin"], ...BEATS.flatMap((b) => [[b.arrive - 2, 0, "sharp"], [b.arrive + 10, 26, "lin"], [b.click, 26, "out"], [b.click + 50, 0, "lin"]])])),

  pulseLayer("connector · pulse", [T.draw, BEATS[1].head]),
  shapeLayer("arrow · arrival", [
    group("arrow", [ell([22, 22], [890, arrowTop + 4]), fill(st(C.halo), events(0, [T.draw[1], BEATS[1].head[1]], (t) => [[t - 6, 0, "sharp"], [t, 60, "out"], [t + 24, 0, "lin"]]))]),
  ]),

  // the connector itself: draws on in the intro, then stays
  shapeLayer("connector · arrowhead", [
    group("head", [
      shp("tri", { c: true, v: [[890, arrowTop - 1], [arrowBase.x1 + 1.5, arrowBase.y + 1], [arrowBase.x0 - 0.5, arrowBase.y + 1]], i: [[0, 0], [0, 0], [0, 0]], o: [[0, 0], [0, 0], [0, 0]] }),
      fill(st(LINE_RGB)),
    ], tr({ p: st([890, arrowBase.y]), a: [890, arrowBase.y], s: kf([[0, [0, 0], "lin"], [T.draw[1] - 2, [0, 0], "sharp"], [T.draw[1] + 6, [125, 125], "out"], [T.draw[1] + 14, [100, 100]]]) })),
  ]),
  popDot("connector · mid pin", PINS.mid, headFrameAt(T.draw, MID_FR)),
  popDot("connector · start pin", PINS.start, T.startPin),
  shapeLayer("connector · line", [
    group("line", [
      shp("connector", LINE_BEZ),
      trim(st(0), kf([[0, 0, "lin"], [T.draw[0], 0, "trace"], [T.draw[1], 100]])),
      stroke(st(LINE_RGB), 3.2),
      stroke(st(LINE_RGB), 7, 22),
    ]),
  ]),

  pinPulse("pin · start", PINS.start, [T.startPin, BEATS[1].emit]),
  pinPulse("pin · mid", PINS.mid, [headFrameAt(T.draw, MID_FR), headFrameAt(BEATS[1].head, MID_FR)], { reach: 12, peak: 60 }),
  pinPulse("pin · top", PINS.top, BEATS.map((b) => b.answers[0])),
  pinPulse("pin · right", PINS.right, BEATS.map((b) => b.answers[1])),
  pinPulse("pin · left", PINS.left, BEATS.map((b) => b.answers[2])),

  shapeLayer("pin · top drop", [
    group("drop", [
      shp("dash", { c: false, v: TOP_DASH, i: [[0, 0], [0, 0]], o: [[0, 0], [0, 0]] }),
      trim(
        kf([[0, 0, "lin"], ...BEATS.flatMap((b) => [[b.drop + 8, 0, "trace"], [b.drop + 40, 100, "hold"], [b.drop + 41, 0, "lin"]])]),
        kf([[0, 0, "lin"], ...BEATS.flatMap((b) => [[b.drop, 0, "trace"], [b.drop + 32, 100, "hold"], [b.drop + 41, 0, "lin"]])]),
      ),
      stroke(st(C.core), 2.5),
      stroke(accent(), 8, 30),
    ]),
  ]),


  imageLayer("base · iso-1 (connector painted out)", "base", layerKs({ o: kf([[T.fade[0], 0, "out"], [T.fade[1], 100]]) })),
  shapeLayer("background", [group("bg", [{ ty: "rc", p: st([W / 2, H / 2]), s: st([W, H]), r: st(0) }, fill(slot("bgColor", C.bg))])]),
].map((layer, k) => ({ ...layer, ind: k + 1 }));

const doc = {
  v: "5.12.0",
  fr: FPS,
  ip: 0,
  op: OP,
  w: W,
  h: H,
  nm: "Mejor 首頁 3-2 · UIUX 等距插圖（淡入開場＋點擊循環）",
  ddd: 0,
  markers: [
    { tm: 0, cm: "intro", dr: INTRO },
    { tm: INTRO, cm: "loop", dr: LOOP },
  ],
  assets: [{ id: "base", w: W, h: H, u: "", p: "base.webp", e: 0 }],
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
const SITE_DIR = "/Users/SingYo/Development/Mejor/梅爵官網/mejor-frontend/public/lottie/iso-1";
fs.mkdirSync(SITE_DIR, { recursive: true });
fs.writeFileSync(path.join(SITE_DIR, "lottie.json"), JSON.stringify({ ...doc, layers: doc.layers.filter((l) => l.nm !== "background") }));
fs.copyFileSync(path.join(OUT_DIR, "base.webp"), path.join(SITE_DIR, "base.webp"));
const kb = (b) => (b / 1024).toFixed(0);
console.log(`wrote ${path.relative(ROOT, OUT_DIR)} · ${layers.length} layers · ${OP} frames (intro ${INTRO} + loop ${LOOP})`);
console.log(`line ${LINE_RGB.map((v) => Math.round(v * 255)).join(",")} · arrow top ${arrowTop} base y${arrowBase.y} x${arrowBase.x0}-${arrowBase.x1}`);
console.log(`base ${kb(baseBytes)}KB · json ${kb(fs.statSync(path.join(OUT_DIR, "lottie.json")).size)}KB`);
