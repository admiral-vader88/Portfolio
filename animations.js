/*
 * Project animations.
 *
 * Every <canvas data-scene="name"> on the page is drawn by the matching function
 * in SCENES. No libraries and no video files: each scene is plain canvas code
 * that takes a time in seconds, so it follows the light/dark theme and stays sharp.
 *
 * Only scenes that are on screen run. Visitors who prefer reduced motion get a
 * still frame (the `still` time of each scene) until they press Play.
 */
(function () {
  'use strict';

  const canvases = Array.from(document.querySelectorAll('canvas[data-scene]'));
  if (!canvases.length) return;

  // ---------------------------------------------------------------- helpers

  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, k) => a + (b - a) * k;
  const mix = (p, q, k) => [lerp(p[0], q[0], k), lerp(p[1], q[1], k)];
  // Eased 0 -> 1 while t goes from a to b.
  const ease = (t, a, b) => {
    const k = clamp((t - a) / (b - a), 0, 1);
    return k * k * (3 - 2 * k);
  };
  // Repeatable pseudo-random number in 0..1.
  const rnd = (n) => {
    const s = Math.sin(n * 127.1 + 11.7) * 43758.5453;
    return s - Math.floor(s);
  };

  let P = {}; // current palette, refreshed when the theme changes

  function readPalette() {
    const css = getComputedStyle(document.documentElement);
    const v = (name) => css.getPropertyValue(name).trim();
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    P = {
      bg: v('--bg'), surface: v('--surface'), soft: v('--ink-soft'), navy: v('--navy'),
      accent: v('--accent'), line: v('--line'),
      mute: dark ? '#3A414D' : '#CFCCC3',
      red: dark ? '#EE7A66' : '#C54B36',
      amber: dark ? '#F0B75A' : '#D08A1D',
      blue: dark ? '#74A5F2' : '#3767B8',
      orange: dark ? '#F29A5B' : '#DB7526',
      violet: dark ? '#B08CF0' : '#7250B5',
      pcb: dark ? '#1F5B4B' : '#23614F',
      trace: dark ? '#5FA48F' : '#6FB39E',
      water: dark ? '#13242E' : '#DCEAEE',
      waterLine: dark ? '#24404D' : '#B9D3DA',
      land: dark ? '#2A3130' : '#D8DCCB'
    };
  }

  function rect(c, x, y, w, h, r, fill, stroke, lw) {
    c.beginPath();
    c.roundRect(x, y, w, h, r || 0);
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw || 1.5; c.stroke(); }
  }
  function dot(c, x, y, r, fill, stroke, lw) {
    c.beginPath();
    c.arc(x, y, Math.max(0, r), 0, TAU);
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw || 1.5; c.stroke(); }
  }
  function line(c, pts, color, w, dash) {
    c.beginPath();
    pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
    c.strokeStyle = color;
    c.lineWidth = w || 1.5;
    c.lineCap = c.lineJoin = 'round';
    c.setLineDash(dash || []);
    c.stroke();
    c.setLineDash([]);
  }
  function poly(c, pts, fill) {
    c.beginPath();
    pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
    c.closePath();
    c.fillStyle = fill;
    c.fill();
  }
  function text(c, s, x, y, color, align, size, weight) {
    c.font = `${weight || 500} ${size || 10}px "IBM Plex Mono", monospace`;
    c.textAlign = align || 'left';
    c.textBaseline = 'alphabetic';
    c.fillStyle = color || P.soft;
    c.fillText(s, x, y);
  }
  function tick(c, x, y, s, color) {
    line(c, [[x - s, y], [x - s * 0.25, y + s * 0.7], [x + s, y - s * 0.7]], color, 2);
  }
  // Viewfinder corners, same motif as the hero photo. k = 0..1 locks it on.
  function bracket(c, x, y, w, h, color, label, k) {
    k = k === undefined ? 1 : k;
    if (k <= 0) return;
    const g = (1 - k) * 12;
    x -= g; y -= g; w += 2 * g; h += 2 * g;
    const n = Math.min(9, w / 3, h / 3);
    c.globalAlpha *= k;
    line(c, [[x, y + n], [x, y], [x + n, y]], color, 2);
    line(c, [[x + w - n, y], [x + w, y], [x + w, y + n]], color, 2);
    line(c, [[x + w, y + h - n], [x + w, y + h], [x + w - n, y + h]], color, 2);
    line(c, [[x + n, y + h], [x, y + h], [x, y + h - n]], color, 2);
    if (label) text(c, label, x, y - 5, color);
    c.globalAlpha /= k;
  }
  function withAlpha(c, a, fn) {
    if (a <= 0) return;
    c.save();
    c.globalAlpha *= clamp(a, 0, 1);
    fn();
    c.restore();
  }

  // 21-point hand in MediaPipe order. ext = how far each finger is extended,
  // [thumb, index, middle, ring, pinky], 0 (curled) to 1 (straight).
  const BONES = [
    [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12],
    [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]
  ];
  function handPoints(ext) {
    const pts = [[0, 0], [11, -8], [20, -18]];
    pts.push(mix([18, -28], [30, -23], ext[0]), mix([9, -30], [40, -26], ext[0]));
    [[12, -38, 9, 1], [3, -41, 0, 1.1], [-6, -39, -8, 1], [-14, -34, -19, 0.8]].forEach((f, i) => {
      const a = (f[2] * Math.PI) / 180;
      const e = ext[i + 1];
      pts.push([f[0], f[1]]);
      let d = 0;
      [[17, -8], [11, 1], [9, 8]].forEach((s) => {
        d += s[0] * f[3];
        const straight = [f[0] + Math.sin(a) * d, f[1] - Math.cos(a) * d];
        pts.push(mix([f[0] + 1, f[1] + s[1]], straight, e));
      });
    });
    return pts;
  }
  function drawHand(c, x, y, s, ext) {
    const pts = handPoints(ext).map((p) => [x + p[0] * s, y + p[1] * s]);
    poly(c, [0, 1, 2, 5, 9, 13, 17].map((i) => pts[i]), P.line);
    BONES.forEach((b) => line(c, [pts[b[0]], pts[b[1]]], P.navy, 2));
    pts.forEach((p) => dot(c, p[0], p[1], 2.8, P.accent, P.surface, 1));
    return pts;
  }
  function bounds(pts, pad) {
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const x = Math.min(...xs) - pad;
    const y = Math.min(...ys) - pad;
    return [x, y, Math.max(...xs) + pad - x, Math.max(...ys) + pad - y];
  }

  const SCENES = {};

  // ------------------------------------------------------------------- ASV
  // Top-down channel on the left (LiDAR returns are ray-cast against the buoys
  // and banks). On wide cards, the right side is the same scene projected
  // through a pinhole camera mounted on the boat.
  SCENES.asv = {
    still: 3.4,
    draw(c, t, W, H) {
      const GAP = 62;
      const mid = (x) => 16 * Math.sin((x / (GAP * 8)) * TAU);
      const bank = (x, side) => mid(x) + side * (62 + 5 * Math.sin(x / 23 + side) + 3 * Math.sin(x / 9));
      const bx = t * 26;
      const by = mid(bx);
      const yaw = Math.atan2(mid(bx + 2) - mid(bx - 2), 4);
      const wide = W > 460;
      const mapW = wide ? Math.round(W * 0.6) : W;
      const ox = mapW * 0.3;
      const sx = (x) => x - bx + ox;
      const sy = (y) => y + H / 2;

      const buoys = [];
      for (let i = Math.floor((bx - 140) / GAP); i <= Math.ceil((bx + mapW) / GAP); i++) {
        buoys.push({ x: i * GAP, y: mid(i * GAP) - 27, col: P.red });
        buoys.push({ x: i * GAP, y: mid(i * GAP) + 27, col: P.accent });
      }

      c.save();
      c.beginPath(); c.rect(0, 0, mapW, H); c.clip();
      rect(c, 0, 0, mapW, H, 0, P.water);
      for (let i = 0; i < 70; i++) {
        const span = mapW + 40;
        const x = ((((rnd(i) * span - bx) % span) + span) % span) - 20;
        const y = rnd(i + 90) * H + Math.sin(t * 1.3 + i) * 1.5;
        line(c, [[x, y], [x + 7, y]], P.waterLine, 1.3);
      }
      [-1, 1].forEach((side) => {
        const edge = [];
        for (let x = 0; x <= mapW + 6; x += 6) edge.push([x, sy(bank(x - ox + bx, side))]);
        poly(c, edge.concat([[mapW + 6, side < 0 ? -20 : H + 20], [0, side < 0 ? -20 : H + 20]]), P.land);
        line(c, edge, P.waterLine, 2);
      });

      // camera field of view
      const R = 118;
      c.beginPath();
      c.moveTo(sx(bx), sy(by));
      c.arc(sx(bx), sy(by), R, yaw - 0.55, yaw + 0.55);
      c.closePath();
      withAlpha(c, 0.13, () => { c.fillStyle = P.blue; c.fill(); });

      // LiDAR
      const sweep = (t * 3.4) % TAU;
      const N = 120;
      for (let i = 0; i < N; i++) {
        const a = (i / N) * TAU;
        let hit = 0;
        for (let r = 10; r < R; r += 2) {
          const x = bx + Math.cos(a) * r;
          const y = by + Math.sin(a) * r;
          if (Math.abs(y - mid(x)) > 50 && (y < bank(x, -1) || y > bank(x, 1))) { hit = r; break; }
          if (buoys.some((b) => (b.x - x) ** 2 + (b.y - y) ** 2 < 20)) { hit = r; break; }
        }
        const age = ((sweep - a + TAU) % TAU) / TAU;
        if (age < 0.12) {
          withAlpha(c, 0.4 * (1 - age / 0.12), () => line(c, [[sx(bx), sy(by)],
            [sx(bx + Math.cos(a) * (hit || R)), sy(by + Math.sin(a) * (hit || R))]], P.accent, 1));
        }
        if (hit) {
          withAlpha(c, 1 - age * 0.7, () =>
            dot(c, sx(bx + Math.cos(a) * hit), sy(by + Math.sin(a) * hit), 1.9, P.navy));
        }
      }

      // planned route, then buoys
      const route = [];
      for (let x = bx + 16; x < bx + mapW; x += 6) route.push([sx(x), sy(mid(x))]);
      line(c, route, P.accent, 1.8, [5, 5]);
      buoys.forEach((b) => dot(c, sx(b.x), sy(b.y), 4.5, b.col, P.surface, 1.5));

      // twin-hull boat and wake
      c.save();
      c.translate(sx(bx), sy(by));
      c.rotate(yaw);
      for (let i = 0; i < 5; i++) {
        const k = (i + ((t * 2) % 1)) / 5;
        withAlpha(c, 0.7 * (1 - k), () => {
          line(c, [[-16 - k * 40, -5 - k * 9], [-22 - k * 40, -6 - k * 10]], P.surface, 2);
          line(c, [[-16 - k * 40, 5 + k * 9], [-22 - k * 40, 6 + k * 10]], P.surface, 2);
        });
      }
      [-7, 7].forEach((y) => {
        c.beginPath();
        c.moveTo(-14, y - 3); c.lineTo(9, y - 3);
        c.quadraticCurveTo(17, y - 1, 18, y);
        c.quadraticCurveTo(17, y + 1, 9, y + 3);
        c.lineTo(-14, y + 3); c.closePath();
        c.fillStyle = P.navy; c.fill();
      });
      rect(c, -9, -7, 16, 14, 2, P.surface, P.navy, 1.5);
      dot(c, 0, 0, 3.4, P.accent);
      c.restore();
      rect(c, 6, H - 21, 39, 15, 3, P.surface);
      text(c, 'lidar', 10, H - 10, P.soft);
      c.restore();

      if (!wide) return;

      // camera view: pinhole projection of the same buoys
      const cw = W - mapW;
      const cx = mapW + cw / 2;
      const hor = 70 + Math.sin(t * 1.4) * 1.2;
      const f = cw * 0.62;
      c.save();
      c.beginPath(); c.rect(mapW, 0, cw, H); c.clip();
      rect(c, mapW, 0, cw, H, 0, P.surface);
      const project = (x, y, z) => {
        const dx = x - bx;
        const dy = y - by;
        const fwd = dx * Math.cos(yaw) + dy * Math.sin(yaw);
        const lat = -dx * Math.sin(yaw) + dy * Math.cos(yaw);
        return [cx + (f * lat) / fwd, hor + (f * (11 - z)) / fwd, fwd];
      };
      rect(c, mapW, hor, cw, H, 0, P.water);
      [-1, 1].forEach((side) => {
        const low = [];
        const high = [];
        for (let d = 24; d < 700; d *= 1.12) {
          const x = bx + d;
          low.push(project(x, bank(x, side), 0));
          high.unshift(project(x, bank(x, side) + side * 12, 13));
        }
        poly(c, low.concat(high, [[side < 0 ? mapW - 400 : W + 400, hor - 60]]), P.land);
      });
      for (let i = 0; i < 26; i++) {
        const d = 16 + ((((i * 17 - bx) % 442) + 442) % 442) * 0.6;
        const p = project(bx + d, by + (rnd(i) - 0.5) * 80, 0);
        line(c, [[p[0], p[1]], [p[0] + 260 / d, p[1]]], P.waterLine, 1.3);
      }
      buoys.map((b) => ({ b, p: project(b.x, b.y, 0), q: project(b.x, b.y, 15) }))
        .filter((o) => o.p[2] > 26 && o.p[2] < 330)
        .sort((m, n) => n.p[2] - m.p[2])
        .forEach(({ b, p, q }) => {
          const h = p[1] - q[1];
          const w = h * 0.42;
          poly(c, [[p[0] - w, p[1]], [p[0] - w * 0.45, q[1]], [p[0] + w * 0.45, q[1]], [p[0] + w, p[1]]], b.col);
          line(c, [[p[0] - w * 1.3, p[1]], [p[0] + w * 1.3, p[1]]], P.navy, 1.5);
          if (p[2] < 150) {
            bracket(c, p[0] - w - 4, q[1] - 4, 2 * w + 8, h + 8, P.navy,
              p[2] < 110 ? `${(p[2] / 8).toFixed(1)} m` : '', ease(p[2], 150, 138));
          }
        });
      text(c, 'rgb-d', mapW + 10, H - 10, P.soft);
      line(c, [[mapW, 0], [mapW, H]], P.line, 2);
      c.restore();
    }
  };

  // ---------------------------------------------------------------- ArmLab
  // UFactory Lite 6 in side view, drawn from its DH lengths (mm). Joint angles
  // come from the closed-form inverse kinematics in our ROB 550 report.
  const LITE6 = { d1: 243.3, a2: 200, a3: 87, d4: 227.6, d6: 61.5, tcp: 85 };
  function lite6(rho, zTcp) {
    const A = LITE6;
    const zw = zTcp + A.tcp + A.d6; // top-down grasp: wrist sits straight above the block
    const L = Math.hypot(A.a3, A.d4);
    const beta = Math.atan2(A.d4, A.a3);
    const s = zw - A.d1;
    const D = Math.hypot(rho, s);
    const gamma = Math.acos(clamp((A.a2 * A.a2 + L * L - D * D) / (2 * A.a2 * L), -1, 1));
    const psi = Math.acos(clamp((A.a2 * A.a2 + D * D - L * L) / (2 * A.a2 * D), -1, 1));
    const q3 = beta + gamma - Math.PI / 2;
    const q2 = Math.PI / 2 - Math.atan2(s, rho) - psi;
    const j3 = [A.a2 * Math.sin(q2), A.d1 + A.a2 * Math.cos(q2)];
    const a = q2 - q3;
    const bend = [j3[0] + A.a3 * Math.cos(a), j3[1] - A.a3 * Math.sin(a)];
    return { q2, q3, q5: q3 - q2, j3, bend, wrist: [rho, zw] };
  }

  SCENES.armlab = {
    still: 8.35,
    draw(c, t, W, H) {
      const MM = 0.29;
      const G = 158;
      const X0 = 78;
      const B = 38; // large block, mm
      const at = (p) => [X0 + p[0] * MM, G - p[1] * MM];
      const cols = [P.red, P.orange, P.amber, P.accent, P.blue, P.violet];
      const names = ['red', 'orange', 'yellow', 'green', 'blue', 'violet'];
      const spot = [3, 0, 5, 1, 4, 2].map((n) => 212 + n * 44); // where each color starts
      const tower = 158;
      const STEP = 2.1;
      const T = t % (STEP * 6 + 2.2);
      const m = Math.min(5, Math.floor(T / STEP));
      const u = T - m * STEP;
      const done = T >= STEP * 6;
      const travel = B * (m + 1) + 62;

      const from = spot[m];
      const next = m < 5 ? spot[m + 1] : spot[0];
      const zPick = B / 2;
      const zPlace = B * m + B / 2;
      let rho = lerp(from, tower, ease(u, 0.75, 1.2));
      let z = lerp(travel, zPick, ease(u, 0.1, 0.42));
      if (u > 0.55) z = lerp(zPick, travel, ease(u, 0.55, 0.85));
      if (u > 1.15) z = lerp(travel, zPlace, ease(u, 1.15, 1.45));
      if (u > 1.58) z = lerp(zPlace, travel + (m < 5 ? B : 0), ease(u, 1.58, 1.85));
      if (u > 1.75) rho = lerp(tower, next, ease(u, 1.75, STEP));
      const grip = ease(u, 0.42, 0.52) * (1 - ease(u, 1.47, 1.57));
      const held = u > 0.5 && u < 1.52;
      const k = lite6(rho, z);

      // overhead RGB-D camera
      withAlpha(c, 0.1, () => poly(c, [[186, 19], [250, G], [104, G]], P.accent));
      line(c, [[0, G], [W, G]], P.navy, 2);
      for (let i = 0; i < 24; i++) line(c, [[i * 14 + 6, G + 5], [i * 14, G + 11]], P.mute, 1.2);
      rect(c, 173, 5, 26, 11, 3, P.navy);
      dot(c, 186, 17, 3.2, P.accent);

      const S = B * MM;
      const fade = Math.min(ease(T, 0, 0.35), 1 - ease(T, STEP * 6 + 1.8, STEP * 6 + 2.2));
      withAlpha(c, fade, () => cols.forEach((col, i) => {
        let p = [spot[i], 0];
        if (i < m || done || (i === m && u >= 1.52)) p = [tower, B * i];
        else if (i === m && held) p = [rho, z - B / 2];
        const s = at(p);
        rect(c, s[0] - S / 2, s[1] - S, S, S - 0.6, 1.5, col);
      }));
      if (!done && u < 0.5) {
        const s = at([from, 0]);
        bracket(c, s[0] - S / 2 - 4, s[1] - S - 4, S + 8, S + 7, P.navy, '', ease(u, 0, 0.2));
        text(c, names[m], s[0], G + 18, P.navy, 'center');
      }

      const j2 = at([0, LITE6.d1]);
      const j3 = at(k.j3);
      const bend = at(k.bend);
      const wrist = at(k.wrist);
      const flange = at([rho, z + LITE6.tcp]);
      rect(c, X0 - 17, G - 9, 34, 9, 2.5, P.navy);
      line(c, [[X0, G - 8], j2], P.navy, 15);
      line(c, [j2, j3], P.navy, 11.5);
      line(c, [j3, bend, wrist], P.navy, 9.5);
      line(c, [wrist, flange], P.navy, 8);
      [j2, j3, wrist].forEach((p, i) => dot(c, p[0], p[1], 4.8 - i * 0.5, P.accent, P.surface, 1.5));
      const g = lerp(S / 2 + 4.5, S / 2 + 1.2, grip);
      const tip = at([rho, z])[1] + 3;
      line(c, [[rho * MM + X0 - g, tip], [rho * MM + X0 - g, flange[1] + 9], [rho * MM + X0 + g, flange[1] + 9],
        [rho * MM + X0 + g, tip]], P.navy, 2.6);
      line(c, [flange, [flange[0], flange[1] + 9]], P.navy, 5);

      const deg = (r) => `${Math.round((r * 180) / Math.PI)}°`.padStart(5);
      text(c, `q2${deg(k.q2)}`, W - 12, 20, P.soft, 'right');
      text(c, `q3${deg(k.q3)}`, W - 12, 34, P.soft, 'right');
      text(c, `q5${deg(k.q5)}`, W - 12, 48, P.soft, 'right');
    }
  };

  // ---------------------------------------------------------------- BotLab
  // First half: the SLAM map our team recorded (2 cm cells, run-length encoded:
  // U unknown, F free, W wall, counts in base 36). The route was computed on that
  // map with frontier exploration and A*, using the clearance settings in our report.
  // It is a simulated drive, not a log. Second half: the forklift stacking a crate.
  const maze = (function () {
    const DATA = {
      w: 186, h: 106, home: 92, goals: [16, 31, 47, 64, 77, 92],
      path: [[13.5,50.5],[16.5,50.0],[19.5,49.7],[22.5,49.5],[25.5,49.5],[28.5,49.5],[31.5,49.2],[34.5,48.5],[37.5,47.2],[40.3,45.1],[42.7,42.4],[44.5,39.5],[45.9,36.5],[46.7,33.5],[47.2,30.5],[47.7,27.7],[48.5,25.5],[50.2,24.2],[52.6,23.6],[55.5,23.5],[58.5,23.5],[61.5,23.5],[64.5,23.8],[67.5,24.6],[70.5,26.3],[73.1,28.7],[75.3,31.5],[76.8,34.5],[77.7,37.5],[78.2,40.5],[78.3,43.5],[78.1,46.5],[77.7,49.5],[77.3,52.5],[76.9,55.5],[76.6,58.5],[76.5,61.5],[76.6,64.5],[76.8,67.5],[77.3,70.5],[78.1,73.5],[79.4,76.5],[81.3,79.5],[83.2,82.5],[84.9,85.5],[86.3,88.5],[87.5,91.0],[88.6,92.4],[89.8,92.1],[91.5,90.3],[93.7,87.5],[96.5,84.5],[99.5,81.5],[102.4,78.5],[104.8,75.5],[106.5,72.5],[107.3,69.5],[107.5,66.5],[107.5,63.5],[107.5,60.5],[107.5,57.5],[107.5,54.5],[107.5,51.5],[107.6,48.5],[107.8,45.5],[108.4,42.5],[109.3,39.5],[110.5,36.5],[112.3,33.5],[114.7,30.9],[117.5,29.0],[120.5,27.9],[123.5,27.6],[126.5,27.7],[129.5,28.5],[132.5,30.2],[135.4,32.6],[137.8,35.5],[139.6,38.5],[140.7,41.5],[141.3,44.5],[141.9,47.5],[143.0,50.5],[144.9,53.1],[147.5,55.0],[150.5,56.1],[153.5,56.5],[156.5,56.5],[159.5,56.5],[162.5,56.5],[165.5,56.4],[168.0,56.2],[169.4,55.9],[169.1,55.7],[167.3,55.7],[164.5,56.0],[161.5,56.6],[158.5,57.1],[155.5,57.4],[152.5,57.3],[149.5,56.5],[146.6,54.8],[144.2,52.4],[142.5,49.5],[141.7,46.5],[141.4,43.5],[141.2,40.5],[140.8,37.5],[140.2,34.5],[139.0,31.6],[137.1,29.0],[134.5,27.1],[131.5,26.0],[128.5,25.6],[125.5,25.5],[122.5,25.9],[119.5,27.0],[116.5,28.9],[113.9,31.5],[111.7,34.5],[110.4,37.5],[109.7,40.5],[109.5,43.5],[109.5,46.5],[109.5,49.5],[109.5,52.5],[109.5,55.5],[109.5,58.5],[109.5,61.5],[109.2,64.5],[108.7,67.5],[107.8,70.5],[106.3,73.5],[104.1,76.3],[101.5,78.7],[98.5,80.4],[95.5,81.2],[92.5,81.5],[89.5,81.3],[86.5,80.5],[83.5,78.8],[80.9,76.4],[78.9,73.5],[77.6,70.5],[76.9,67.5],[76.6,64.5],[76.5,61.5],[76.5,58.5],[76.6,55.5],[77.0,52.5],[77.5,49.5],[78.0,46.5],[78.3,43.5],[78.3,40.5],[77.8,37.5],[76.9,34.5],[75.4,31.5],[73.1,28.7],[70.5,26.5],[67.5,25.2],[64.5,24.6],[61.5,24.6],[58.5,25.0],[55.5,26.1],[52.6,28.0],[50.0,30.6],[48.0,33.5],[46.3,36.5],[44.8,39.5],[42.8,42.4],[40.3,45.1],[37.5,47.2],[34.5,48.5],[31.5,49.2],[28.5,49.5],[25.5,49.5],[22.5,49.6],[19.5,49.8],[16.5,50.1],[13.5,50.5],[13.5,50.5]],
      map: 'UwWpU4hW2F4W1F1WjU5W1U2WmU3kW3FnW1F1U3WsU6W1U3bW3FoW3U2W3FmW3U5W7U35W2FqW7FoW4U2W3F1WbU2yW2FtW3FqW7FaWeU2nW2F1nW5FjW8U4W4U2dW2F1nW3FrW2U3WjU1zW2F1nW3FrW7F9WgU1sW1F1nW3FsW5FoW3U1qW2F1nW3F1mW2U1rW1F1oW2F1mW4U1pW1F1oW2F1nW4U1oW1F1oW2F1pW1U1pW1F1oW2F1pW1U1pW1F1oW2F1pW1U1pW1F1oW2F1pW1U1pW1F1oW2F1pW1U1pW1F1oW2F1pW1U1pW1F1oW2F1pW1U1pW1F1oW2F1pW1U1pW1F1oW2F1pW1U1pW1F1oW2F1pW1U1pW1F1oW2F1pW1U1pW1F1oW2F1pW1U1pW1F1oW2F1pW1U1pW1F1oW2F1pW1U1pW1F1oW2F1pW1U1pW2F1nW2F1pW1U1qW3F1lW2F1pW1U1gW7U4W2F1jW7F1mW1U16WcF4W2U3W1F1kW2U3W2F1mW2UwWcFdW1U4W1F1kW2U3W2F1mW2UwW1F1W1FmW6F1kW2U4W1F1mW2UwW1FsW2F1lW1U4W1F1mW2UvW2F2fW6F1mW2UuW3F2gW5F1mW2UuW1F2jW2F1mW3UvW1F1nW6FqW2F1mW2UwW1F1mW7FqW2FzW1FmW2U4WnU5W1F1mW2U3W3FpW2FtW7FmW2U4FgW9U3W1F1mW2U3W2FqW2FtW2U3W2FmW2U4FoW2U2W1F1nW1U3W2FqW1FuW2U3W2FnW6FoW2U1W2F1lW2U1W4FqW1FvW1U3W2FnW1FuW3F1nW1F1W3FrW1FvW3F1W2F1jW2F1pW2FsW1FvW6F1jW3F1oW1FtW1FwW3F1lW3F1oW1FtW1FxW2F1lW3F1oW1FtW1FxW2F1lW3F1nW2FsW2FxW2F1lW3F1nW2FsW2FwW2F1mW3F1nW2FsW2FwW2F1mW3F1nW2FsW2FwW2F1mW3F1nW2FsW2FwW2F1mW3F1nW2FsW2FwW2F1mW3F1nW2FsW2FwW2F1mW3F1nW2FsW2FwW2F1mW3F1nW2FsW2FwW2F1mW3F1nW2FsW2FwW2F1mW3F1nW2FsW2FwW1F1nW3F1nW2FsW2FwW1F1nW4F1mW2FqW4FwW1F1nW4F1mW2FqW1U2W3FuW1F1nW1U1W3F1lW2FqW1U3W2FtW2F1nW1U2W2F1lW2FqW1U3W2FtW2F1nW1U2W4F1jW2FpW2U3W2FtW2F1nW1U2W7F1gW2FqW6FtW2F1nW1U6W7F1cW2FuW2FtW2F1nW1UbW7F9W7FrW2F1pW2F1mW2UfW8F5W1U3W2FpW4F1pW2F1mW2UkW9U4WgFaW6F1lW5F1kW2UrW2U6WqU3W2F1lW6FpW1FrW4U1kW4U3W2F1mW2U2W2FoW7FdWdU1sW1F1mW1U3W3FnW2U3W1F5WjU1uW2F1mW1U4WrU4F1WcU23W4F1mW2U9WkU5W4U2cW1F1pW3U3dW1F1rW2U3cW1F1rW2U3cW1F1rW2U3cW1F1rW2U3cW1F1rW2U3cW1F1rW2U3cW1F1rW2U3cW1F1rW1U3dW1F1rW1U3dW1F1rW1U3dW2F1qW1U3dW1F1rW1U3dW2F1pW2U3dW2F1qW1U3dW2F1pW2U3dW2F1pW2U3dW2F1pW2U3dW2F1pW2U3dW2F1pW2U3dW2F1pW1U3eW2F1pW1U3fW1F1pW1U3fW2F1nW2U3eW4F1lW3U3fW5FnW7FpW3U3hW3FoW6FoW3U3iWcFaW1F1W4U3WbF1W1FcW2U3lWqU5WqU3sWfUxW1U1u'
    };
    let cache = null;
    function build() {
      const { w, h, path } = DATA;
      const grid = new Uint8Array(w * h);
      let n = 0;
      DATA.map.replace(/([UFW])([0-9a-z]+)/g, (all, type, count) => {
        const end = n + parseInt(count, 36);
        grid.fill('UFW'.indexOf(type), n, end);
        n = end;
        return all;
      });
      const dist = [0];
      for (let i = 1; i < path.length; i++) {
        dist.push(dist[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
      }
      const total = dist[dist.length - 1];
      const at = (s) => {
        s = clamp(s, 0, total);
        let i = 1;
        while (i < dist.length - 1 && dist[i] < s) i++;
        return mix(path[i - 1], path[i], (s - dist[i - 1]) / (dist[i] - dist[i - 1] || 1));
      };
      const pose = (s) => {
        const a = at(s - 2.5);
        const b = at(s + 2.5);
        return [...at(s), Math.atan2(b[1] - a[1], b[0] - a[0])];
      };
      const cast = (x, y, a, visit) => {
        const dx = Math.cos(a) * 0.8;
        const dy = Math.sin(a) * 0.8;
        for (let r = 0; r < 62; r++) {
          x += dx; y += dy;
          const q = Math.floor(y) * w + Math.floor(x);
          if (!grid[q]) return null;
          if (visit) visit(q);
          if (grid[q] === 2) return [x, y];
        }
        return null;
      };
      const seen = new Float32Array(w * h).fill(1e9);
      for (let s = 0; s <= total; s += 3) {
        const p = at(s);
        for (let k = 0; k < 300; k++) cast(p[0], p[1], (k / 300) * TAU, (q) => { if (s < seen[q]) seen[q] = s; });
      }
      const img = document.createElement('canvas');
      img.width = w;
      img.height = h;
      const g = img.getContext('2d');
      const px = g.createImageData(w, h);
      const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
      const map = (s) => {
        const col = [rgb(P.line), rgb(P.surface), rgb(P.navy)];
        for (let i = 0; i < grid.length; i++) {
          const v = col[seen[i] <= s ? grid[i] : 0];
          px.data[i * 4] = v[0]; px.data[i * 4 + 1] = v[1]; px.data[i * 4 + 2] = v[2]; px.data[i * 4 + 3] = 255;
        }
        g.putImageData(px, 0, 0);
        return img;
      };
      return { w, h, path, dist, total, pose, cast, map, home: dist[DATA.home], goals: DATA.goals.map((i) => [path[i], dist[i]]) };
    }
    return () => cache || (cache = build());
  })();

  function drawExplore(c, s, W, H) {
    const M = maze();
    const K = W / M.w;
    const p = M.pose(s);
    const sc = (q) => [q[0] * K, q[1] * K];
    c.imageSmoothingEnabled = false;
    c.drawImage(M.map(s), 0, 0, W, M.h * K);

    const driven = M.path.filter((q, i) => M.dist[i] <= s).map(sc);
    if (driven.length > 1) line(c, driven, P.accent, 2);
    const goal = M.goals.find((g) => g[1] > s);
    const end = goal ? goal[1] : M.total;
    withAlpha(c, 0.8, () => line(c, [sc(p)].concat(M.path.filter((q, i) => M.dist[i] > s && M.dist[i] <= end).map(sc)), P.accent, 1.6, [3, 5]));
    if (goal) { const q = sc(goal[0]); dot(c, q[0], q[1], 5, null, P.red, 2); dot(c, q[0], q[1], 1.8, P.red); }

    for (let k = 0; k < 60; k++) {
      const hit = M.cast(p[0], p[1], (k / 60) * TAU);
      if (!hit) continue;
      withAlpha(c, 0.2, () => line(c, [sc(p), sc(hit)], P.accent, 1));
      const q = sc(hit);
      dot(c, q[0], q[1], 1.5, P.red);
    }
    const q = sc(p);
    c.save();
    c.translate(q[0], q[1]);
    c.rotate(p[2]);
    line(c, [[6, -3], [14, -3]], P.soft, 1.8);
    line(c, [[6, 3], [14, 3]], P.soft, 1.8);
    rect(c, -5, -8.5, 8, 3, 1, P.soft);
    rect(c, -5, 5.5, 8, 3, 1, P.soft);
    rect(c, -8, -6, 15, 12, 3.5, P.navy);
    dot(c, -1, 0, 3, P.accent);
    c.restore();
    text(c, s < M.home ? 'exploring' : 'returning home', W - 10, H - 9, P.navy, 'right');
  }

  const STACK_TIME = 7.4;
  function drawStack(c, u, W) {
    const G = 146;
    const S = 40; // crate size
    const red = 268;
    const pick = 150;
    // chassis position; the crate rides 56 px ahead of it
    let x = lerp(30, pick - 56, ease(u, 0.2, 1.4));
    if (u > 1.9) x = lerp(pick - 56, 158, ease(u, 1.9, 2.9));
    if (u > 3.9) x = lerp(158, red - 56, ease(u, 3.9, 4.7));
    if (u > 5.2) x = lerp(red - 56, 150, ease(u, 5.2, 6.2));
    let lift = ease(u, 1.45, 1.8) * 6;
    if (u > 2.9) lift = lerp(6, S + 8, ease(u, 2.9, 3.8));
    if (u > 4.75) lift = lerp(S + 8, S - 2, ease(u, 4.75, 5.15));
    const carried = u > 1.45 && u < 5.0;
    const crate = (cx, base, col) => {
      rect(c, cx - S / 2, base - S, S, S - 7, 2, col);
      [[-S / 2, 6], [-3, 6], [S / 2 - 6, 6]].forEach((q) => rect(c, cx + q[0], base - 8, q[1], 8, 0, col));
      rect(c, cx - 9, base - S + 7, 18, 18, 1, '#FFFFFF');
      rect(c, cx - 7, base - S + 9, 14, 14, 0, '#16181D');
      [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2], [1, 2]].forEach((q) =>
        rect(c, cx - 4.5 + q[0] * 3, base - S + 11.5 + q[1] * 3, 3, 3, 0, '#FFFFFF'));
    };

    line(c, [[0, G], [W, G]], P.navy, 2);
    for (let i = 0; i < 24; i++) line(c, [[i * 14 + 6, G + 5], [i * 14, G + 11]], P.mute, 1.2);
    crate(red, G, P.red);
    const cx = carried ? x + 56 : u >= 5.0 ? red : pick;
    const cb = carried ? G - lift : u >= 5.0 ? G - S : G;

    // forks, mast, carriage
    const f = G - 3 - Math.max(0, lift - 1);
    line(c, [[x + 27, f], [x + 74, f]], P.soft, 3.4);
    crate(cx, Math.min(cb, G), P.accent);
    rect(c, x + 21, G - 82, 5, 74, 1, P.soft);
    for (let i = 0; i < 12; i++) line(c, [[x + 26, G - 78 + i * 6], [x + 28, G - 78 + i * 6]], P.soft, 1.4);
    rect(c, x + 19, f - 17, 11, 19, 2, P.navy);
    dot(c, x + 24.5, f - 9, 3, P.accent);

    // robot: two decks, lidar, wheel, caster, rear counterweight
    rect(c, x - 33, G - 34, 9, 16, 2, P.soft);
    rect(c, x - 25, G - 18, 46, 6, 2, P.navy);
    rect(c, x - 25, G - 38, 46, 5, 2, P.navy);
    [-19, 13].forEach((o) => line(c, [[x + o, G - 34], [x + o, G - 18]], P.navy, 2));
    rect(c, x - 12, G - 31, 20, 9, 1.5, P.accent);
    rect(c, x - 9, G - 49, 18, 11, 3, P.navy);
    dot(c, x - 18, G - 5, 4.5, P.soft);
    dot(c, x + 7, G - 11, 11, P.navy);
    line(c, [[x + 7 - 7 * Math.cos(x / 11), G - 11 - 7 * Math.sin(x / 11)],
      [x + 7 + 7 * Math.cos(x / 11), G - 11 + 7 * Math.sin(x / 11)]], P.surface, 1.8);
    dot(c, x + 7, G - 11, 3, P.surface);

    // tag lock on the next target
    const lock = u < 1.4 ? [pick, ease(u, 0.3, 0.6) * (1 - ease(u, 1.2, 1.4))] : [red, ease(u, 2.0, 2.3) * (1 - ease(u, 3.9, 4.2))];
    bracket(c, lock[0] - 13, G - S + 3, 26, 26, P.navy, '', lock[1]);
    text(c, u < 1.45 ? 'find tag' : u < 3.85 ? 'lift' : u < 5.2 ? 'stack' : 'done', 12, 22, P.navy);
  }

  SCENES.botlab = {
    still: 9.2,
    draw(c, t, W, H) {
      const V = 42; // map cells per second
      const drive = maze().total / V;
      const first = drive + 0.9;
      const T = t % (first + STACK_TIME);
      if (T < first) {
        withAlpha(c, Math.min(ease(T, 0, 0.35), 1 - ease(T, first - 0.35, first)), () => drawExplore(c, Math.min(T, drive) * V, W, H));
      } else {
        const u = T - first;
        withAlpha(c, Math.min(ease(u, 0, 0.35), 1 - ease(u, STACK_TIME - 0.35, STACK_TIME)), () => drawStack(c, u, W));
      }
    }
  };

  // ---------------------------------------------------------- Digital twin
  SCENES.twin = {
    still: 2.2,
    draw(c, t, W, H) {
      const G = 142;
      const joints = (T) => [
        -1.75 + 0.42 * Math.sin(T * 0.9),
        -0.1 + 0.5 * Math.sin(T * 0.9 + 1.1),
        1.0 + 0.6 * Math.sin(T * 1.8)
      ];
      function arm(bx, q, ghost) {
        const p0 = [bx, G - 30];
        const p1 = [p0[0] + 50 * Math.cos(q[0]), p0[1] + 50 * Math.sin(q[0])];
        const p2 = [p1[0] + 46 * Math.cos(q[1]), p1[1] + 46 * Math.sin(q[1])];
        const p3 = [p2[0] + 17 * Math.cos(q[2]), p2[1] + 17 * Math.sin(q[2])];
        if (!ghost) {
          poly(c, [[bx - 20, G], [bx - 11, G - 26], [bx + 11, G - 26], [bx + 20, G]], P.navy);
          line(c, [p0, p1], P.amber, 14);
          line(c, [p1, p2], P.amber, 11);
          line(c, [p2, p3], P.navy, 7);
          [p0, p1, p2].forEach((p) => dot(c, p[0], p[1], 5, P.navy));
        } else {
          line(c, [[bx - 20, G], [bx - 11, G - 26], [bx + 11, G - 26], [bx + 20, G], [bx - 20, G]], P.accent, 1.5);
          line(c, [[bx - 20, G], [bx + 11, G - 26]], P.accent, 0.8);
          line(c, [[bx + 20, G], [bx - 11, G - 26]], P.accent, 0.8);
          [[p0, p1, 7], [p1, p2, 5.5], [p2, p3, 3.5]].forEach(([a, b, w]) => {
            const an = Math.atan2(b[1] - a[1], b[0] - a[0]);
            const n = [-Math.sin(an) * w, Math.cos(an) * w];
            const pts = [[a[0] + n[0], a[1] + n[1]], [b[0] + n[0], b[1] + n[1]],
              [b[0] - n[0], b[1] - n[1]], [a[0] - n[0], a[1] - n[1]]];
            line(c, pts.concat([pts[0], pts[2]]), P.accent, 1.3);
            line(c, [pts[1], pts[3]], P.accent, 0.8);
          });
          [p0, p1, p2].forEach((p) => dot(c, p[0], p[1], 4.5, P.surface, P.accent, 1.5));
        }
      }
      for (let i = 0; i <= 8; i++) {
        line(c, [[178 + i * 17, G], [150 + i * 24, H]], P.line, 1);
      }
      [G, G + 11, G + 25].forEach((y) => line(c, [[172 - (y - G), y], [W, y]], P.line, 1));
      line(c, [[0, G], [150, G]], P.navy, 2);

      const q = joints(t);
      const lag = joints(t - 0.18);
      arm(58, q, false);
      arm(216, lag, true);

      // joint states streaming from the robot to the simulation
      line(c, [[132, 74], [182, 74]], P.mute, 1.5, [2, 5]);
      for (let i = 0; i < 4; i++) {
        const k = (t * 0.8 + i / 4) % 1;
        withAlpha(c, Math.sin(k * Math.PI), () => rect(c, 128 + k * 50, 70.5, 8, 7, 1.5, P.accent));
      }
      text(c, 'OPC UA', 157, 62, P.soft, 'center');
      text(c, 'robot', 58, H - 12, P.soft, 'center');
      text(c, 'isaac sim', 216, H - 12, P.accent, 'center');
    }
  };

  // ----------------------------------------------------------------- Coral
  // One reef drawn twice: camera image and class mask, split at the scan line.
  // Works at any width: the reef continues to the right on wide cards.
  SCENES.coral = {
    still: 2.3,
    draw(c, t, W, H) {
      const dark = document.documentElement.getAttribute('data-theme') === 'dark';
      const reef = (k) => {
        const sway = Math.sin(t * 1.1) * 0.05;
        const ground = (x) => 148 + 6 * Math.sin(x / 31) + 3 * Math.sin(x / 13);
        const back = [[0, H]];
        for (let x = 0; x <= W + 8; x += 8) back.push([x, 126 + 11 * Math.sin(x / 47 + 1) + 4 * Math.sin(x / 17)]);
        back.push([W + 8, H]);
        withAlpha(c, 0.45, () => poly(c, back, k.sand));
        const floor = [[0, H]];
        for (let x = 0; x <= W + 8; x += 8) floor.push([x, ground(x)]);
        floor.push([W + 8, H]);
        poly(c, floor, k.sand);

        const branch = (x, y, a, len, w) => {
          const e = [x + Math.cos(a) * len, y + Math.sin(a) * len];
          line(c, [[x, y], e], k.a, w);
          if (len < 9) return;
          branch(e[0], e[1], a - 0.42 + sway, len * 0.76, w * 0.75);
          branch(e[0], e[1], a + 0.38 + sway, len * 0.72, w * 0.75);
        };
        const dome = (x, r) => {
          const y = ground(x) + 5;
          c.beginPath(); c.arc(x, y, r, Math.PI, 0); c.fillStyle = k.b; c.fill();
          if (!k.detail) return;
          for (let i = 1; i < 4; i++) {
            c.beginPath(); c.arc(x, y, r * (i / 4), Math.PI * 1.1, -0.3);
            c.strokeStyle = k.detail; c.lineWidth = 1.5; c.stroke();
          }
        };
        const tubes = (x) => [[0, 34], [11, 26], [19, 18]].forEach((s) => {
          const y = ground(x) + 4;
          line(c, [[x + s[0], y], [x + s[0] + sway * 60, y - s[1]]], k.c, 9);
          if (k.detail) c.beginPath(), c.ellipse(x + s[0] + sway * 60, y - s[1] - 2, 3, 1.6, 0, 0, TAU), c.fillStyle = k.detail, c.fill();
        });
        const fan = (x, r) => {
          const y = ground(x) + 3;
          for (let i = -4; i <= 4; i++) {
            const a = -Math.PI / 2 + i * 0.2 + sway * 2;
            line(c, [[x, y], [x + Math.cos(a) * r, y + Math.sin(a) * r]], k.c, 2.4);
          }
          [0.55, 0.8, 1].forEach((q) => {
            c.beginPath(); c.arc(x, y, r * q, -Math.PI / 2 - 0.8 + sway * 2, -Math.PI / 2 + 0.8 + sway * 2);
            c.strokeStyle = k.c; c.lineWidth = 2; c.stroke();
          });
        };
        for (let o = 0; o < W; o += 340) {
          branch(o + 50, ground(o + 50) + 4, -1.6, 27, 8);
          dome(o + 112, 27); dome(o + 141, 18);
          branch(o + 194, ground(o + 194) + 4, -1.5, 22, 7);
          tubes(o + 230);
          dome(o + 287, 29);
          fan(o + 326, 30);
        }
      };

      // camera image
      const sea = c.createLinearGradient(0, 0, 0, H);
      sea.addColorStop(0, dark ? '#1B5160' : '#A5D0D3');
      sea.addColorStop(1, dark ? '#0C2831' : '#6FA3AD');
      rect(c, 0, 0, W, H, 0, sea);
      for (let i = 0; i * 95 < W + 60; i++) {
        const x = i * 95 + 14 * Math.sin(t * 0.4 + i);
        withAlpha(c, 0.07, () => poly(c, [[x, 0], [x + 24, 0], [x - 22, H], [x - 78, H]], '#FFFFFF'));
      }
      reef(dark
        ? { sand: '#2A4A4C', a: '#5F8074', b: '#6B8069', c: '#5D7583', detail: '#4A5F4E' }
        : { sand: '#A9C2B4', a: '#6F9382', b: '#869D7C', c: '#718B98', detail: '#6C8466' });
      for (let i = 0; i < 9; i++) {
        const x = ((t * 13 + (i % 3) * 13 + Math.floor(i / 3) * 210 + rnd(i) * 9) % (W + 60)) - 30;
        const y = 62 + Math.floor(i / 3) * 15 + (i % 3) * 8 + Math.sin(t * 1.5 + i) * 3;
        const f = Math.sin(t * 9 + i) * 1.4;
        c.beginPath(); c.ellipse(x, y, 5.5, 2.5, 0, 0, TAU); c.fillStyle = dark ? '#C9DDDA' : '#3F6672'; c.fill();
        poly(c, [[x - 4.5, y], [x - 9, y - 2.8 + f], [x - 9, y + 2.8 + f]], dark ? '#C9DDDA' : '#3F6672');
      }
      for (let i = 0; i < W / 12; i++) {
        withAlpha(c, 0.3, () => dot(c, (rnd(i) * W + t * 5) % W, (rnd(i + 40) * 140 + t * 3) % 140, 1, '#FFFFFF'));
      }

      // class mask, revealed behind the scan line
      const x = W / 2 + Math.sin(t * 0.55 - 1.2) * (W / 2 - 36);
      c.save();
      c.beginPath(); c.rect(0, 0, x, H); c.clip();
      rect(c, 0, 0, W, H, 0, P.water);
      reef({ sand: P.mute, a: P.red, b: P.amber, c: P.blue });
      c.restore();
      line(c, [[x, 34], [x, H]], '#FFFFFF', 1.6);

      // ROV carrying the camera
      const y = Math.sin(t * 1.3) * 1.5;
      withAlpha(c, 0.18, () => poly(c, [[x - 7, 36 + y], [x + 7, 36 + y], [x + 36, 150], [x - 36, 150]], '#FFFFFF'));
      line(c, [[x, 15 + y], [x + 5, 8], [x - 3, 0]], P.navy, 1.2);
      rect(c, x - 18, 14 + y, 36, 9, 4, P.amber);
      rect(c, x - 15, 23 + y, 30, 11, 2, dark ? '#0F1216' : P.navy);
      dot(c, x, 29 + y, 3.2, '#FFFFFF');
      dot(c, x, 29 + y, 1.5, P.accent);
      [-21, 21].forEach((o) => rect(c, x + o - 3, 17 + y, 6, 11, 2, dark ? '#0F1216' : P.navy));
      if (x > 66) text(c, 'mask', 10, 18, P.navy);
      if (x < W - 76) text(c, 'camera', W - 10, 18, dark ? '#CFE3E6' : '#16323A', 'right');
    }
  };

  // ---------------------------------------------------------- Firefighting
  SCENES.fire = {
    still: 3.35,
    draw(c, t, W, H) {
      const G = 148;
      const T = t % 8;
      const rx = lerp(-50, 74, ease(T, 0, 1.9)) + lerp(0, 330, ease(T, 6.3, 8));
      const FX = 250;
      const land = 4.0;
      const alive = 1 - ease(T, land, land + 0.7);

      line(c, [[0, G], [W, G]], P.navy, 2);
      for (let i = 0; i < 24; i++) line(c, [[i * 14 + 6, G + 5], [i * 14, G + 11]], P.mute, 1.2);
      rect(c, FX - 24, G - 8, 48, 8, 1, P.mute);

      // fire
      if (alive > 0) {
        [[0, 46, 17, P.red], [-11, 30, 10, P.red], [12, 32, 10, P.red], [1, 28, 10, P.amber]].forEach((f, i) => {
          const h = f[1] * alive * (1 + 0.14 * Math.sin(t * 11 + i * 2));
          const w = f[2] * alive;
          const x = FX + f[0];
          const lean = Math.sin(t * 7 + i) * 4;
          c.beginPath();
          c.moveTo(x - w, G - 8);
          c.bezierCurveTo(x - w * 1.2, G - 8 - h * 0.5, x + lean - 3, G - 8 - h * 0.6, x + lean, G - 8 - h);
          c.bezierCurveTo(x + lean + 4, G - 8 - h * 0.6, x + w * 1.2, G - 8 - h * 0.5, x + w, G - 8);
          c.fillStyle = f[3];
          c.fill();
        });
      }

      // lidar sweep, then thermal/vision lock
      const bx = rx + 17;
      if (T > 0.5 && T < 2.3) {
        for (let i = 0; i < 3; i++) {
          const r = 24 + ((T * 70 + i * 34) % 102);
          c.beginPath();
          c.arc(bx, 108, r, -0.45, 0.45);
          withAlpha(c, 0.7 * (1 - r / 126), () => { c.strokeStyle = P.accent; c.lineWidth = 2; c.stroke(); });
        }
      }
      withAlpha(c, 1 - ease(T, land, land + 0.4), () =>
        bracket(c, FX - 29, G - 68, 58, 66, P.navy, 'fire', ease(T, 2.0, 2.4)));

      // projectile: launch speed solved so the ball lands on the target
      const release = 3.0;
      const pivot = [rx - 6, 108];
      const swing = -ease(T, 2.55, 2.82) * 0.35 + ease(T, 2.82, release) * 1.6 - ease(T, 3.4, 4.2) * 1.25;
      const aa = Math.PI + 0.55 + swing;
      const tip = (a) => [pivot[0] + 34 * Math.cos(a), pivot[1] + 34 * Math.sin(a)];
      const hand = tip(aa);
      const relPose = tip(Math.PI + 0.55 + 1.25);
      const D = land - release;
      const g = 260;
      const vx = (FX - relPose[0]) / D;
      const vy = (G - 24 - relPose[1] - 0.5 * g * D * D) / D;
      const fly = (s) => [relPose[0] + vx * s, relPose[1] + vy * s + 0.5 * g * s * s];

      // robot
      line(c, [pivot, hand], P.navy, 5);
      dot(c, pivot[0], pivot[1], 5, P.accent);
      rect(c, rx - 30, 110, 60, 20, 5, P.red);
      rect(c, bx - 7, 99, 14, 11, 2, P.navy);
      dot(c, bx + 4, 104, 2.4, P.accent);
      [-18, 18].forEach((o) => {
        dot(c, rx + o, G - 12, 12, P.navy);
        const a = rx / 12;
        line(c, [[rx + o - 7 * Math.cos(a), G - 12 - 7 * Math.sin(a)],
          [rx + o + 7 * Math.cos(a), G - 12 + 7 * Math.sin(a)]], P.surface, 1.8);
        dot(c, rx + o, G - 12, 3, P.surface);
      });

      if (T < release) dot(c, hand[0], hand[1], 6.5, P.blue, P.surface, 1.5);
      else if (T < land) {
        const trail = [];
        for (let s = 0; s <= T - release; s += 0.04) trail.push(fly(s));
        if (trail.length > 1) line(c, trail, P.blue, 1.5, [2, 5]);
        const b = fly(T - release);
        dot(c, b[0], b[1], 6.5, P.blue, P.surface, 1.5);
      }
      // suppressant cloud
      if (T > land && T < 6.6) {
        for (let i = 0; i < 16; i++) {
          const k = ease(T, land, land + 1.5 + rnd(i));
          const a = -rnd(i + 5) * Math.PI;
          const d = 12 + 42 * rnd(i + 9);
          withAlpha(c, 0.75 * (1 - ease(T, 5.0, 6.6)), () =>
            dot(c, FX + Math.cos(a) * d * k, G - 14 + Math.sin(a) * d * k, 4 + 9 * k * rnd(i + 2), P.mute));
        }
      }
    }
  };

  // ----------------------------------------------------------- GestureSync
  SCENES.gesture = {
    still: 1.2,
    draw(c, t, W, H) {
      const T = t % 9;
      // open palm = play, fist = pause, thumb-index distance = volume
      const fist = ease(T, 2.6, 3.0) * (1 - ease(T, 4.4, 4.8));
      const vol = ease(T, 4.8, 5.2) * (1 - ease(T, 8.5, 9));
      const wave = 0.5 + 0.5 * Math.cos((T - 5.2) * 2.4);
      const other = (1 - fist) * (1 - vol * 0.95);
      const ext = [Math.max(1 - fist - vol * (1 - wave), 0), clamp(1 - fist - vol * 0.55 * (1 - wave), 0, 1), other, other, other];
      const volume = vol > 0.5 ? 0.15 + 0.85 * wave : lerp(1, 0.15 + 0.85 * wave, vol);
      const playing = 1 - fist;

      rect(c, 14, 14, 128, 152, 8, P.surface, P.line, 1.5);
      const pts = drawHand(c, 76, 150, 1.45, ext);
      if (vol > 0.4) withAlpha(c, vol, () => line(c, [pts[4], pts[8]], P.red, 2, [3, 4]));

      const X = 162;
      rect(c, X, 14, W - X - 14, 152, 8, P.surface, P.line, 1.5);
      const label = fist > 0.5 ? 'pause' : vol > 0.5 ? 'volume' : 'play';
      text(c, label, X + 14, 35, P.accent, 'left', 11);
      // equaliser: phase only advances while playing
      const played = T < 2.8 ? T : T < 4.6 ? 2.8 : T - 1.8;
      for (let i = 0; i < 12; i++) {
        const h = 5 + 40 * volume * playing * Math.abs(Math.sin(played * (2.2 + rnd(i) * 2.5) + i * 1.7));
        rect(c, X + 14 + i * 9.6, 98 - h, 6, h, 2, P.accent);
      }
      const bw = W - X - 42;
      rect(c, X + 14, 110, bw, 4, 2, P.line);
      rect(c, X + 14, 110, bw * (0.15 + played * 0.09), 4, 2, P.navy);
      const mx = X + 26;
      dot(c, mx, 140, 12, P.navy);
      if (fist > 0.5) {
        rect(c, mx - 4.5, 135, 3, 10, 0.5, P.surface);
        rect(c, mx + 1.5, 135, 3, 10, 0.5, P.surface);
      } else poly(c, [[mx - 3, 134.5], [mx + 6, 140], [mx - 3, 145.5]], P.surface);
      poly(c, [[X + 54, 137], [X + 58, 137], [X + 63, 133], [X + 63, 147], [X + 58, 143], [X + 54, 143]], P.soft);
      const vw = W - X - 14 - 72 - 12;
      rect(c, X + 72, 138, vw, 4, 2, P.line);
      rect(c, X + 72, 138, vw * volume, 4, 2, P.accent);
      dot(c, X + 72 + vw * volume, 140, 5, P.accent, P.surface, 1.5);
    }
  };

  // --------------------------------------------------------- Sign language
  // ASL letters I, L, Y (together: "I love you").
  SCENES.sign = {
    still: 4.9,
    draw(c, t, W, H) {
      const letters = [
        ['I', [0, 0, 0, 0, 1]],
        ['L', [1, 1, 0, 0, 0]],
        ['Y', [1, 0, 0, 0, 1]]
      ];
      const STEP = 1.9;
      const T = t % (STEP * 3 + 1.6);
      const i = Math.min(2, Math.floor(T / STEP));
      const u = T - i * STEP;
      const prev = i ? letters[i - 1][1] : T < STEP ? letters[2][1] : letters[i][1];
      const k = ease(u, 0, 0.45);
      const ext = letters[i][1].map((v, n) => lerp(prev[n], v, k));

      rect(c, 14, 14, 158, 152, 8, P.surface, P.line, 1.5);
      const pts = drawHand(c, 88, 148 + Math.sin(t * 1.6) * 1.5, 1.4, ext);
      const b = bounds(pts, 9);
      bracket(c, b[0], b[1], b[2], b[3], P.accent, '', ease(u, 0.35, 0.65));

      const cx = (172 + W) / 2;
      withAlpha(c, ease(u, 0.6, 0.8), () => text(c, letters[i][0], cx, 98, P.navy, 'center', 62, 500));
      letters.forEach((l, n) => {
        const x = cx + (n - 1) * 34;
        const done = n < i || (n === i && u > 0.9);
        rect(c, x - 13, 124, 26, 28, 5, done ? P.accent : P.surface, done ? P.accent : P.line, 1.5);
        if (done) text(c, l[0], x, 143, P.surface, 'center', 14, 500);
      });
    }
  };

  // ------------------------------------------------------------------- PPE
  SCENES.ppe = {
    still: 3.9,
    draw(c, t, W, H) {
      const G = 160;
      const T = t % 8;
      const x = lerp(-30, 82, ease(T, 0, 1.2)) + lerp(0, 290, ease(T, 5.4, 7.6));
      const walking = (T < 1.2 || T > 5.4) ? 1 : 0;
      const step = Math.sin(t * 9) * 7 * walking;
      const y = 40 + Math.abs(Math.sin(t * 9)) * -1.5 * walking;
      const open = ease(T, 4.5, 5.2) * (1 - ease(T, 7.4, 7.9));

      line(c, [[0, G], [W, G]], P.navy, 2);

      // worker
      line(c, [[x - 6, y + 74], [x - 6 + step, G - 2]], P.navy, 9);
      line(c, [[x + 6, y + 74], [x + 6 - step, G - 2]], P.navy, 9);
      line(c, [[x - 17, y + 38], [x - 20 - step * 0.6, y + 68]], P.soft, 7);
      line(c, [[x + 17, y + 38], [x + 20 + step * 0.6, y + 68]], P.soft, 7);
      dot(c, x, y + 11, 14, '#C99772');
      rect(c, x - 16, y + 29, 32, 48, 6, P.amber);
      rect(c, x - 3, y + 29, 6, 48, 0, P.surface);
      rect(c, x - 16, y + 54, 32, 5, 0, P.surface);
      c.beginPath();
      c.arc(x, y + 6, 16, Math.PI, 0);
      c.fillStyle = P.blue; c.fill();
      rect(c, x - 20, y + 4, 40, 4, 2, P.blue);
      rect(c, x - 11, y + 9, 22, 6, 3, P.surface, P.navy, 1.5);
      rect(c, x - 9, y + 16.5, 18, 9, 4, P.surface, P.navy, 1);

      // detections, one after the other
      const items = [
        ['helmet', -22, -13, 44, 21], ['goggles', -15, 6, 30, 12],
        ['mask', -13, 13, 26, 15], ['vest', -21, 27, 42, 53]
      ];
      items.forEach((it, i) => {
        const s = 1.4 + i * 0.7;
        const k = ease(T, s, s + 0.25) * (1 - ease(T, 5.2, 5.4));
        if (T < s + 0.7 || i === 3) bracket(c, x + it[1], y + it[2], it[3], it[4], P.accent, '', k);
        const ok = T > s + 0.3 && T < 7.7;
        const ly = 32 + i * 21;
        dot(c, 140, ly - 3.5, 6.5, ok ? P.accent : P.surface, ok ? P.accent : P.mute, 1.5);
        if (ok) tick(c, 140, ly - 3.5, 3.4, P.surface);
        text(c, it[0], 153, ly, ok ? P.navy : P.soft, 'left', 11);
      });

      // servo gate
      const gx = 226;
      const a = -open * 1.45;
      line(c, [[gx, 118], [gx + 74 * Math.cos(a), 118 + 74 * Math.sin(a)]], open > 0.5 ? P.accent : P.red, 6);
      rect(c, gx - 9, 108, 18, G - 108, 3, P.navy);
      dot(c, gx, 118, 5, P.surface);
    }
  };

  // ------------------------------------------------------------ Attendance
  // Two builds, shown in turn: face recognition (Raspberry Pi) and RFID (ESP32 PCB).
  function roster(c, people, title, ticks) {
    text(c, title, 196, 32, P.soft, 'left', 11);
    people.forEach((p, n) => {
      const y = 60 + n * 38;
      dot(c, 206, y, 9, p.top);
      rect(c, 222, y - 6, 50 - n * 7, 5, 2.5, P.mute);
      rect(c, 222, y + 3, 34, 4, 2, P.line);
      dot(c, 296, y, 9, null, P.mute, 1.5);
      withAlpha(c, ticks[n], () => { dot(c, 296, y, 9.5, P.accent); tick(c, 296, y, 4.4, P.surface); });
    });
  }

  function drawRfid(c, T, people) {
    rect(c, 10, 14, 170, 152, 8, P.surface, P.line, 1.5);
    // custom board: ESP32 module, reader coil, traces, status LED
    rect(c, 24, 74, 142, 78, 5, P.pcb);
    [[30, 80], [160, 80], [30, 146], [160, 146]].forEach((p) => dot(c, p[0], p[1], 2.4, P.surface));
    [0, 1, 2, 3].forEach((i) => line(c, [[76, 98 + i * 9], [88 + i * 3, 98 + i * 9], [94 + i * 3, 104 + i * 6], [106, 104 + i * 6]], P.trace, 1.4));
    rect(c, 38, 90, 38, 46, 2, '#1D222B');
    rect(c, 42, 101, 30, 31, 1.5, '#AEB6C2');
    line(c, [[43, 97], [43, 93], [49, 93], [49, 97], [55, 97], [55, 93], [61, 93], [61, 97], [67, 97], [67, 93]], P.trace, 1.4);
    text(c, 'ESP32', 57, 120, '#1D222B', 'center', 8);
    [20, 15, 10].forEach((r) => rect(c, 131 - r, 113 - r, 2 * r, 2 * r, 4, null, P.trace, 1.5));

    const i = clamp(Math.floor((T - 0.2) / 1.7), 0, 2);
    const u = T - 0.2 - i * 1.7;
    const y = lerp(-46, 34, ease(u, 0.05, 0.55)) - 90 * ease(u, 1.2, 1.65);
    const read = ease(u, 0.6, 0.7) * (1 - ease(u, 1.1, 1.25));
    dot(c, 90, 142, 3.4, read > 0.5 ? '#7DF0C8' : P.trace);
    c.save();
    c.beginPath(); c.roundRect(10, 14, 170, 152, 8); c.clip();
    if (read > 0) {
      for (let n = 0; n < 3; n++) {
        const k = ((u - 0.6) * 1.8 + n / 3) % 1;
        c.beginPath(); c.arc(131, 113, 12 + k * 34, -Math.PI * 0.8, -Math.PI * 0.2);
        withAlpha(c, (1 - k) * read, () => { c.strokeStyle = P.accent; c.lineWidth = 2; c.stroke(); });
      }
    }
    if (u < 1.68) {
      rect(c, 98, y, 66, 42, 5, people[i].top, P.surface, 1.5);
      dot(c, 113, y + 17, 7, P.surface);
      rect(c, 126, y + 11, 28, 4.5, 2, P.surface);
      rect(c, 126, y + 20, 19, 4.5, 2, P.surface);
    }
    c.restore();
    roster(c, people, 'rfid log', people.map((p, n) => ease(T, 0.2 + n * 1.7 + 0.75, 0.2 + n * 1.7 + 0.95)));
  }

  SCENES.attendance = {
    still: 3.6,
    draw(c, t, W, H) {
      const cycle = t % 13.2;
      const T = Math.min(cycle, 7.5);
      const people = [
        { x: 40, skin: '#C99772', hair: '#1F2B45', top: P.blue },
        { x: 95, skin: '#8D5F43', hair: '#2B211D', top: P.amber },
        { x: 150, skin: '#E2B793', hair: '#7A4A2B', top: P.red }
      ];
      if (cycle >= 7.5) {
        const u = cycle - 7.5;
        withAlpha(c, Math.min(ease(u, 0, 0.3), 1 - ease(u, 5.4, 5.7)), () => drawRfid(c, u, people));
        return;
      }
      c.save();
      c.globalAlpha *= Math.max(0, Math.min(ease(T, 0, 0.3), 1 - ease(T, 7.2, 7.5)));
      rect(c, 10, 14, 170, 152, 8, P.surface, P.line, 1.5);
      c.save();
      c.beginPath(); c.roundRect(10, 14, 170, 152, 8); c.clip();
      people.forEach((p, i) => {
        const y = 82 + Math.sin(t * 1.4 + i * 2) * 1.5;
        rect(c, p.x - 25, y + 32, 50, 80, 18, p.top);
        rect(c, p.x - 6, y + 14, 12, 24, 4, p.skin);
        c.beginPath(); c.ellipse(p.x, y - 3, 19, 22, 0, Math.PI, 0); c.fillStyle = p.hair; c.fill();
        c.beginPath(); c.ellipse(p.x, y + 2, 16, 20, 0, 0, TAU); c.fillStyle = p.skin; c.fill();
        c.beginPath(); c.ellipse(p.x, y - 9, 17, 12, 0, Math.PI, 0); c.fillStyle = p.hair; c.fill();
        const blink = (t + i * 1.3) % 3.1 < 0.12 ? 0.3 : 2;
        [-6, 6].forEach((o) => { c.beginPath(); c.ellipse(p.x + o, y + 1, 1.8, blink, 0, 0, TAU); c.fillStyle = '#1B1B1F'; c.fill(); });
        c.beginPath(); c.arc(p.x, y + 7, 5, 0.3, Math.PI - 0.3); c.strokeStyle = '#1B1B1F'; c.lineWidth = 1.4; c.stroke();
      });
      const i = clamp(Math.floor((T - 0.4) / 1.8), 0, 2);
      const at = people[i].x;
      const before = people[Math.max(0, i - 1)].x;
      const u = T - 0.4 - i * 1.8;
      const x = lerp(before, at, ease(u, 0, 0.4));
      const show = ease(T, 0.1, 0.5) * (1 - ease(T, 6.6, 7));
      bracket(c, x - 24, 53, 48, 56, P.accent, '', show);
      if (u > 0.45 && u < 1.25) {
        const ly = 55 + 52 * ease(u, 0.45, 1.2);
        line(c, [[x - 20, ly], [x + 20, ly]], P.accent, 2);
      }
      c.restore();

      roster(c, people, 'face id', people.map((p, n) => ease(T, 0.4 + n * 1.8 + 1.25, 0.4 + n * 1.8 + 1.5)));
      c.restore();
    }
  };

  // ---------------------------------------------------------- StellarCycle
  SCENES.debris = {
    still: 6.1,
    draw(c, t, W, H) {
      rect(c, 0, 0, W, H, 0, '#0E1524');
      for (let i = 0; i < 60; i++) {
        withAlpha(c, 0.35 + 0.35 * Math.sin(t * 1.5 + i * 3), () => dot(c, rnd(i) * W, rnd(i + 70) * H, 0.9, '#FFFFFF'));
      }
      dot(c, 70, 330, 196, '#1F4B63');
      dot(c, 70, 334, 190, '#2F7288');
      const GREEN = '#52C4AC';
      const RED = '#EE7A66';
      // scanner gate
      const X = 138;
      withAlpha(c, 0.16, () => rect(c, X - 15, 22, 30, 136, 4, GREEN));
      bracket(c, X - 15, 22, 30, 136, GREEN);
      const sy = 90 + Math.sin(t * 3) * 62;
      line(c, [[X - 12, sy], [X + 12, sy]], GREEN, 1.8);

      const shapes = [
        () => { rect(c, -7, -6, 14, 12, 2, '#C9D2DE'); rect(c, -24, -5, 14, 10, 1, '#5B8DE0'); rect(c, 10, -5, 14, 10, 1, '#5B8DE0'); },
        () => poly(c, [[-12, -5], [-3, -12], [10, -8], [13, 4], [2, 11], [-10, 7]], '#8A8F99'),
        () => { rect(c, -15, -7, 26, 14, 6, '#D9DEE6'); poly(c, [[11, -4], [18, -8], [18, 8], [11, 4]], '#9AA5B5'); },
        () => { line(c, [[-12, 6], [-3, -7], [4, 5], [13, -6]], '#A8968A', 5); }
      ];
      const N = 4;
      const SPACING = 2.2;
      for (let i = 0; i < N; i++) {
        const u = (t + i * SPACING) % (N * SPACING);
        const x = -30 + u * 48;
        const good = i % 2 === 0;
        const k = ease(x, X + 14, X + 92);
        const y = 90 + Math.sin(u * 1.7 + i) * 5 * (1 - k) + (good ? -44 : 44) * k;
        if (x > W + 40) continue;
        c.save();
        c.translate(x, y);
        c.rotate(t * (0.5 + 0.25 * i) * (good ? 1 : -1));
        shapes[i]();
        c.restore();
        const lock = ease(x, X - 4, X + 16);
        bracket(c, x - 27, y - 20, 54, 40, good ? GREEN : RED, '', lock);
      }
      text(c, 'recyclable', W - 12, 18, GREEN, 'right');
      text(c, 'non-recyclable', W - 12, H - 10, RED, 'right');
    }
  };

  // ------------------------------------------------ Earlier projects (short)
  SCENES.avoid = {
    still: 3.1,
    draw(c, t, W, H) {
      const boxes = [[92, 74, 34, 30], [178, 26, 34, 30], [262, 76, 34, 30]];
      const path = (x) => 58 - 27 * Math.sin(((x - 49) / 172) * TAU);
      const x = ((t * 52) % (W + 80)) - 40;
      const y = path(x);
      const a = Math.atan2(path(x + 3) - path(x - 3), 6);
      for (let i = 0; i < 12; i++) for (let j = 0; j < 5; j++) dot(c, 14 + i * 27, 14 + j * 23, 1, P.mute);
      const trail = [];
      for (let q = -40; q < x - 14; q += 5) trail.push([q, path(q)]);
      if (trail.length > 1) line(c, trail, P.accent, 1.8, [4, 5]);
      boxes.forEach((b) => {
        const near = 1 - clamp((Math.hypot(b[0] - x, b[1] - y) - 42) / 34, 0, 1);
        const ahead = b[0] > x - 6 ? near : 0;
        rect(c, b[0] - b[2] / 2, b[1] - b[3] / 2, b[2], b[3], 3, P.mute);
        withAlpha(c, ahead, () => rect(c, b[0] - b[2] / 2, b[1] - b[3] / 2, b[2], b[3], 3, null, P.red, 2));
      });
      c.save();
      c.translate(x, y);
      c.rotate(a);
      for (let i = 0; i < 3; i++) {
        const k = (t * 1.6 + i / 3) % 1;
        c.beginPath(); c.arc(8, 0, 6 + k * 40, -0.5, 0.5);
        withAlpha(c, 0.85 * (1 - k), () => { c.strokeStyle = P.accent; c.lineWidth = 1.8; c.stroke(); });
      }
      rect(c, -11, -12, 11, 4, 1.5, P.soft); rect(c, -11, 8, 11, 4, 1.5, P.soft);
      rect(c, -14, -8, 26, 16, 4, P.navy);
      dot(c, 11, -4, 2.8, P.surface); dot(c, 11, 4, 2.8, P.surface);
      c.restore();
    }
  };

  SCENES.detect = {
    still: 2.6,
    draw(c, t, W, H) {
      const G = 92;
      const span = W + 120;
      line(c, [[0, G], [W, G]], P.navy, 2);
      for (let i = 0; i < 8; i++) {
        const h = 22 + rnd(i) * 40;
        rect(c, i * 42 + 4, G - 1 - h, 34, h, 1, P.line);
      }
      const px = ((t * 17 + 60) % span) - 60;
      const cx = W + 60 - ((t * 46 + 40) % span);
      const bx = ((t * 34 + 250) % span) - 60;
      // person
      const s = Math.sin(t * 5) * 5;
      line(c, [[px, G - 20], [px + s, G - 1]], P.navy, 4.5);
      line(c, [[px, G - 20], [px - s, G - 1]], P.navy, 4.5);
      rect(c, px - 6, G - 40, 12, 23, 5, P.red);
      dot(c, px, G - 46, 5.5, '#C99772');
      bracket(c, px - 13, G - 56, 26, 58, P.red, 'person');
      // bicycle
      [-12, 12].forEach((o) => dot(c, bx + o, G - 10, 9, null, P.navy, 2));
      line(c, [[bx - 12, G - 10], [bx - 4, G - 24], [bx + 9, G - 24], [bx, G - 10], [bx - 12, G - 10]], P.amber, 2.4);
      line(c, [[bx + 12, G - 10], [bx + 8, G - 29], [bx + 13, G - 30]], P.amber, 2.4);
      line(c, [[bx - 8, G - 27], [bx, G - 27]], P.navy, 3);
      bracket(c, bx - 25, G - 35, 50, 37, P.amber, 'bicycle');
      // car
      poly(c, [[cx - 17, G - 19], [cx - 9, G - 32], [cx + 12, G - 32], [cx + 20, G - 19]], P.navy);
      poly(c, [[cx - 11, G - 20], [cx - 6, G - 29], [cx + 1, G - 29], [cx + 1, G - 20]], P.surface);
      rect(c, cx - 28, G - 20, 56, 14, 5, P.blue);
      [-16, 16].forEach((o) => dot(c, cx + o, G - 6, 6, P.navy, P.surface, 1.5));
      bracket(c, cx - 34, G - 39, 68, 41, P.blue, 'car');
    }
  };

  // Separating line settles into the widest margin, then new points get classified.
  SCENES.svm = {
    still: 5,
    draw(c, t, W, H) {
      const T = t % 9;
      const cx = W / 2;
      const cy = H / 2;
      const dir = -1.02; // best boundary direction
      const n = [Math.cos(dir + Math.PI / 2), Math.sin(dir + Math.PI / 2)];
      const d = [Math.cos(dir), Math.sin(dir)];
      const place = (along, off) => [cx + d[0] * along + n[0] * off, cy + d[1] * along + n[1] * off];
      const margin = 24;
      const pts = [];
      for (let i = 0; i < 30; i++) {
        const side = i % 2 ? 1 : -1;
        const sv = i < 4;
        const p = place(sv ? (i < 2 ? -22 : 24) : (rnd(i) - 0.5) * 130, side * (sv ? margin : margin + 8 + rnd(i + 31) * 82));
        if (p[1] > 6 && p[1] < H - 6) pts.push({ p, side, sv });
      }
      const wob = (1 - ease(T, 0, 3)) * (0.9 * Math.cos(T * 2.6));
      const a = dir + wob;
      const ld = [Math.cos(a) * 110, Math.sin(a) * 110];
      const shift = (1 - ease(T, 0, 3)) * 16 * Math.sin(T * 3);
      const seg = (o) => {
        const q = [cx + n[0] * o, cy + n[1] * o];
        return [[q[0] - ld[0], q[1] - ld[1]], [q[0] + ld[0], q[1] + ld[1]]];
      };
      withAlpha(c, ease(T, 2.7, 3.3), () => {
        const m1 = seg(-margin);
        const m2 = seg(margin);
        withAlpha(c, 0.14, () => poly(c, [m1[0], m1[1], m2[1], m2[0]], P.accent));
        line(c, m1, P.accent, 1.3, [4, 4]);
        line(c, m2, P.accent, 1.3, [4, 4]);
      });
      line(c, seg(shift), P.navy, 2.4);
      const mark = (p, side, s) => (side > 0
        ? dot(c, p[0], p[1], s, P.red)
        : rect(c, p[0] - s, p[1] - s, 2 * s, 2 * s, 1, P.blue));
      pts.forEach((q) => {
        mark(q.p, q.side, 3.6);
        if (q.sv) withAlpha(c, ease(T, 3, 3.4), () => dot(c, q.p[0], q.p[1], 7.5, null, P.navy, 1.5));
      });
      [[30, 1, 62, 4], [-34, -1, 50, 5], [-12, 1, 88, 6]].forEach((q) => {
        const k = ease(T, q[3], q[3] + 0.35) * (1 - ease(T, 8.5, 9));
        const p = place(q[0], q[1] * q[2]);
        withAlpha(c, k, () => {
          mark(p, q[1], 5.2);
          dot(c, p[0], p[1], 8 + 14 * ease(T, q[3], q[3] + 0.8), null, q[1] > 0 ? P.red : P.blue, 1.5 * (1 - ease(T, q[3], q[3] + 0.8)) + 0.01);
        });
      });
    }
  };

  SCENES.sneaker = {
    still: 1.1,
    draw(c, t, W, H) {
      const cols = [P.red, P.blue, P.amber, P.accent];
      const shoe = (x, y, s, col) => {
        c.save();
        c.translate(x, y);
        c.scale(s, s);
        c.beginPath();
        c.moveTo(-26, 8); c.lineTo(-27, -12);
        c.quadraticCurveTo(-20, -9, -14, -14);
        c.lineTo(-7, -16);
        c.quadraticCurveTo(3, -3, 15, -2);
        c.quadraticCurveTo(28, 0, 27, 8);
        c.closePath();
        c.fillStyle = col; c.fill();
        [[-4, -10], [1, -6], [7, -3.4]].forEach((p) => line(c, [[p[0] - 3, p[1] + 5], [p[0] + 2, p[1]]], P.surface, 1.8));
        rect(c, -28, 7, 56, 6, 3, P.navy);
        c.restore();
      };
      const STEP = 2.4;
      const n = Math.floor(t / STEP);
      const u = t % STEP;
      const slide = ease(u, 1.5, 2.2);
      const gap = 78;
      for (let i = -1; i < 4; i++) {
        const x = 46 + (i - slide) * gap;
        const col = cols[(((n + i) % 4) + 4) % 4];
        withAlpha(c, 1 - ease(x, 180, 225), () => {
          rect(c, x - 34, 18, 68, 78, 6, P.surface, P.line, 1.5);
          shoe(x, 48, 0.95, col);
          rect(c, x - 24, 74, 28, 4.5, 2, P.mute);
          rect(c, x - 24, 83, 18, 4.5, 2, P.line);
        });
      }
      // cart
      const X = 268;
      const bump = 1 + 0.12 * Math.sin(ease(u, 1.15, 1.5) * Math.PI);
      c.save();
      c.translate(X, 66);
      c.scale(bump, bump);
      line(c, [[-31, -20], [-23, -20], [-14, 13], [17, 13], [24, -12], [-20.5, -12]], P.navy, 3);
      dot(c, -10, 22, 4, P.navy); dot(c, 13, 22, 4, P.navy);
      dot(c, 25, -23, 10, P.accent);
      text(c, String(((n + (u > 1.2 ? 1 : 0)) % 9) + 1), 25, -19, P.surface, 'center', 11, 500);
      c.restore();
      // chosen pair hops into the cart
      if (u > 0.4 && u < 1.25) {
        const k = ease(u, 0.4, 1.25);
        shoe(lerp(46, X, k), lerp(48, 60, k) - 52 * Math.sin(k * Math.PI) * 0.75, lerp(0.95, 0.45, k), cols[n % 4]);
      }
    }
  };

  SCENES.weather = {
    still: 4,
    draw(c, t, W, H) {
      const T = t % 7;
      rect(c, 14, 12, W - 28, H - 24, 7, '#141920');
      ['#EE7A66', '#F0B75A', '#52C4AC'].forEach((k, i) => dot(c, 26 + i * 10, 22, 2.8, k));
      const cmd = 'python pyweather.py';
      const typed = cmd.slice(0, Math.floor(clamp((T - 0.3) / 1.4, 0, 1) * cmd.length));
      text(c, '$', 26, 46, '#52C4AC', 'left', 11);
      text(c, typed, 38, 46, '#EDEFF2', 'left', 11);
      if (T < 2.2 && (T * 2.5) % 1 < 0.6) rect(c, 39 + typed.length * 6.62, 37, 6, 11, 0, '#9AA2B1');
      withAlpha(c, ease(T, 2.3, 2.6), () => {
        // sun, cloud, rain
        const x = 236;
        const y = 58;
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU + t * 0.5;
          line(c, [[x + 14 + 15 * Math.cos(a), y - 12 + 15 * Math.sin(a)], [x + 14 + 19 * Math.cos(a), y - 12 + 19 * Math.sin(a)]], '#F0B75A', 2);
        }
        dot(c, x + 14, y - 12, 10.5, '#F0B75A');
        [[-14, 4, 9], [-2, -3, 13], [12, 3, 10]].forEach((b) => dot(c, x + b[0], y + b[1], b[2], '#C9D2DE'));
        rect(c, x - 22, y + 2, 44, 11, 5.5, '#C9D2DE');
        for (let i = 0; i < 4; i++) {
          const k = (t * 1.3 + i * 0.37) % 1;
          withAlpha(c, Math.sin(k * Math.PI), () => line(c, [[x - 14 + i * 10, y + 16 + k * 12], [x - 16 + i * 10, y + 21 + k * 12]], '#74A5F2', 2));
        }
      });
      [['temp', 0.62], ['humidity', 0.8], ['wind', 0.38]].forEach((r, i) => {
        const k = ease(T, 2.4 + i * 0.35, 2.9 + i * 0.35);
        withAlpha(c, k, () => {
          text(c, r[0], 26, 64 + i * 13, '#9AA2B1');
          rect(c, 82, 58 + i * 13, 96, 5, 2.5, '#2B303A');
          rect(c, 82, 58 + i * 13, 96 * r[1] * k, 5, 2.5, '#52C4AC');
        });
      });
    }
  };

  SCENES.chat = {
    still: 5.4,
    draw(c, t, W, H) {
      const T = t % 9;
      // [start, from the user, line widths]
      const msgs = [[0.2, 1, [92]], [1.0, 0, [150, 112]], [4.0, 1, [116]], [4.8, 0, [138, 154, 74]]];
      const tall = (m) => 13 + m[2].length * 10;
      let y = 12;
      const tops = msgs.map((m) => { const v = y; y += tall(m) + 8; return v; });
      const scroll = 58 * ease(T, 4.6, 5.1);
      withAlpha(c, 1 - ease(T, 8.5, 9), () => msgs.forEach((m, i) => {
        const k = ease(T, m[0], m[0] + 0.3);
        if (!k) return;
        const w = Math.max(...m[2]) + 22;
        const x = m[1] ? W - 16 - w : 40;
        const top = tops[i] - scroll + (1 - k) * 8;
        withAlpha(c, k, () => {
          if (!m[1]) {
            // four-point spark avatar
            const s = 8 + Math.sin(t * 3) * 0.8;
            c.beginPath();
            for (let q = 0; q < 8; q++) {
              const a = (q / 8) * TAU;
              const r = q % 2 ? s * 0.38 : s;
              c.lineTo(24 + Math.cos(a) * r, top + 11 + Math.sin(a) * r);
            }
            c.closePath();
            c.fillStyle = P.accent; c.fill();
          }
          const thinking = !m[1] && T < m[0] + 1.1;
          rect(c, x, top, thinking ? 46 : w, thinking ? 23 : tall(m), 9, m[1] ? P.navy : P.surface, m[1] ? P.navy : P.line, 1.5);
          if (thinking) {
            for (let q = 0; q < 3; q++) dot(c, x + 13 + q * 10, top + 11.5 - 2.5 * Math.max(0, Math.sin(t * 7 - q)), 2.7, P.accent);
          } else {
            let left = m[1] ? 1e3 : (T - m[0] - 1.1) * 210;
            m[2].forEach((lw, q) => {
              const on = clamp(left, 0, lw);
              left -= lw;
              if (on > 2) rect(c, x + 11, top + 9 + q * 10, on, 5, 2.5, m[1] ? P.surface : P.mute);
            });
          }
        });
      }));
    }
  };

  // ----------------------------------------------------------------- runner

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const button = document.getElementById('motion-toggle');
  let playing = !reduce.matches;
  let raf = 0;
  let last = 0;

  const items = canvases
    .filter((el) => SCENES[el.dataset.scene])
    .map((el) => ({ el, ctx: el.getContext('2d'), scene: SCENES[el.dataset.scene], t: 0, visible: false, w: 0, h: 0 }));

  function resize(it) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    it.w = it.el.clientWidth;
    it.h = it.el.clientHeight;
    it.el.width = Math.round(it.w * dpr);
    it.el.height = Math.round(it.h * dpr);
  }

  function paint(it) {
    if (!it.w || !it.h) return;
    const H = it.el.classList.contains('scene-compact') ? 110 : 180;
    const k = it.el.height / H;
    it.ctx.setTransform(k, 0, 0, k, 0, 0);
    const W = it.el.width / k;
    it.ctx.clearRect(0, 0, W, H);
    // Scenes are composed 320 units wide; only the ASV and coral scenes adapt to the full width.
    if (it.el.dataset.scene === 'asv' || it.el.dataset.scene === 'coral') it.scene.draw(it.ctx, it.t, W, H);
    else {
      it.ctx.scale(W / 320, 1);
      it.scene.draw(it.ctx, it.t, 320, H);
    }
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    // The first frame's timestamp can be slightly earlier than `last`.
    const dt = clamp((now - last) / 1000, 0, 0.05);
    last = now;
    items.forEach((it) => { if (it.visible) { it.t += dt; paint(it); } });
  }

  function update() {
    const run = playing && !document.hidden && items.some((it) => it.visible);
    if (run && !raf) {
      last = performance.now();
      raf = requestAnimationFrame(frame);
    } else if (!run && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
    if (button) button.textContent = playing ? 'Pause animations' : 'Play animations';
  }

  function paintAll() {
    readPalette();
    items.forEach(paint);
  }

  readPalette();
  items.forEach((it) => {
    if (!playing) it.t = it.scene.still;
    resize(it);
    paint(it);
  });

  const seen = new IntersectionObserver((entries) => {
    entries.forEach((e) => { items.find((it) => it.el === e.target).visible = e.isIntersecting; });
    update();
  }, { rootMargin: '60px' });

  const sized = new ResizeObserver((entries) => {
    entries.forEach((e) => {
      const it = items.find((o) => o.el === e.target);
      if (it.el.clientWidth !== it.w || it.el.clientHeight !== it.h) { resize(it); paint(it); }
    });
  });
  items.forEach((it) => { seen.observe(it.el); sized.observe(it.el); });

  new MutationObserver(paintAll).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  document.addEventListener('visibilitychange', update);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(paintAll);

  if (button) {
    button.hidden = false;
    button.addEventListener('click', () => { playing = !playing; update(); });
  }
  reduce.addEventListener('change', () => { playing = !reduce.matches; update(); });

  // Lets a test (or the console) draw any scene at a chosen time.
  window.projectScenes = { items, paint, names: Object.keys(SCENES) };
}());
