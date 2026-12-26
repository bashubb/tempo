/* Slow Gate: rearrange speed sections so every bullet reaches the runner while he leans back. Own code, no libraries. */
(function (root) {
  "use strict";
  var LEVELS = [
    { name: "Warm-up", speeds: [0.25, 1, 2], D: 1.2, bullets: [0], windows: [[1.3, 1.7]], hint: "One bullet. Swap the blocks so it reaches the runner while the green band is open." },
    { name: "Four blocks", speeds: [0.25, 1, 2, 4], D: 2.5, bullets: [0], windows: [[1.9, 2.2]], hint: "A longer run and a faster block. Watch the marker on the timeline." },
    { name: "Two bullets", speeds: [0.25, 0.5, 1, 2, 4], D: 1.5, bullets: [0, 1], windows: [[1.9, 2.12], [3.0, 3.2]], hint: "The second bullet is fired one second later. Both must land in their own band." }
  ];
  var SEG = 1; /* seconds of real time per block */

  /* distance the bullet fired at `start` has covered at real time t, under block order `order` (array of speeds) */
  function dist(order, start, t) {
    var x = 0, a = 0, i, b, s0, e;
    for (i = 0; i < order.length; i++) {
      b = a + SEG; s0 = Math.max(a, start); e = Math.min(b, t);
      if (e > s0) x += (e - s0) * order[i];
      a = b;
    }
    if (t > a) x += (t - Math.max(a, start)) * order[order.length - 1];
    return x;
  }
  /* real time at which the bullet has covered D; null if never inside the timeline */
  function arrival(order, start, D) {
    var x = 0, a = 0, i, b, s0, d;
    for (i = 0; i < order.length; i++) {
      b = a + SEG; s0 = Math.max(a, start);
      if (b > s0) { d = (b - s0) * order[i]; if (x + d >= D - 1e-9) return s0 + (D - x) / order[i]; x += d; }
      a = b;
    }
    return null;
  }
  function check(level, order) {
    return level.bullets.map(function (st, i) {
      var t = arrival(order, st, level.D), w = level.windows[i];
      return { t: t, ok: t !== null && t >= w[0] && t <= w[1] };
    });
  }
  function ease(x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }
  /* 0 standing .. 1 fully leaned back, for the dodge windows */
  function lean(level, t) {
    var m = 0;
    level.windows.forEach(function (w) { m = Math.max(m, ease((t - (w[0] - 0.25)) / 0.25) * (1 - ease((t - w[1]) / 0.25))); });
    return m;
  }
  function speedAt(order, t) { var i = Math.floor(t / SEG); return order[Math.max(0, Math.min(order.length - 1, i))]; }

  var api = { LEVELS: LEVELS, dist: dist, arrival: arrival, check: check, lean: lean, speedAt: speedAt, SEG: SEG };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof document === "undefined") return;

  /* ---------------- 3D (tiny perspective renderer on canvas 2D, no libraries) ---------------- */
  var cv = $id("sg-cv"), cx = cv.getContext("2d");
  function $id(i) { return document.getElementById(i); }
  var W = 600, H = 300, dpr = 1, FP = 400;
  var EYE = [3.1, 2.7, 6.6], TGT = [2.7, 0.95, 0];
  function norm(v) { var l = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]); return [v[0] / l, v[1] / l, v[2] / l]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  var FWD = norm([TGT[0] - EYE[0], TGT[1] - EYE[1], TGT[2] - EYE[2]]), RIGHT = norm(cross(FWD, [0, 1, 0])), UP = cross(RIGHT, FWD);
  function proj(p) {
    var d = [p[0] - EYE[0], p[1] - EYE[1], p[2] - EYE[2]];
    var x = d[0] * RIGHT[0] + d[1] * RIGHT[1] + d[2] * RIGHT[2], y = d[0] * UP[0] + d[1] * UP[1] + d[2] * UP[2], z = d[0] * FWD[0] + d[1] * FWD[1] + d[2] * FWD[2];
    return { x: W / 2 + FP * x / z, y: H * 0.5 - FP * y / z, z: z };
  }
  var LIGHT = norm([-0.4, 0.9, 0.6]);
  function rgb(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
  var FACES = [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [0, 3, 7, 4], [1, 2, 6, 5]];
  /* box centre c, half-size s (local), xf maps local -> world */
  function addBox(list, c, s, color, xf) {
    var pts = [], i, sg = [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]];
    for (i = 0; i < 8; i++) pts.push(xf([c[0] + sg[i][0] * s[0], c[1] + sg[i][1] * s[1], c[2] + sg[i][2] * s[2]]));
    var col = rgb(color);
    FACES.forEach(function (f) {
      var a = pts[f[0]], b = pts[f[1]], d = pts[f[3]];
      var u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], n = norm(cross(u, v));
      var mid = [0, 0, 0]; f.forEach(function (k) { mid[0] += pts[k][0] / 4; mid[1] += pts[k][1] / 4; mid[2] += pts[k][2] / 4; });
      var cen = [(pts[0][0] + pts[6][0]) / 2, (pts[0][1] + pts[6][1]) / 2, (pts[0][2] + pts[6][2]) / 2];
      if ((mid[0] - cen[0]) * n[0] + (mid[1] - cen[1]) * n[1] + (mid[2] - cen[2]) * n[2] < 0) n = [-n[0], -n[1], -n[2]];
      if (n[0] * (EYE[0] - mid[0]) + n[1] * (EYE[1] - mid[1]) + n[2] * (EYE[2] - mid[2]) <= 0) return;
      var sh = 0.4 + 0.6 * Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
      list.push({ p: f.map(function (k) { return proj(pts[k]); }), depth: proj(mid).z, fill: "rgb(" + Math.round(col[0] * sh) + "," + Math.round(col[1] * sh) + "," + Math.round(col[2] * sh) + ")" });
    });
  }
  function flush(list, edge) {
    list.sort(function (a, b) { return b.depth - a.depth; });
    list.forEach(function (f) {
      cx.beginPath(); f.p.forEach(function (q, i) { i ? cx.lineTo(q.x, q.y) : cx.moveTo(q.x, q.y); }); cx.closePath();
      cx.fillStyle = f.fill; cx.fill(); cx.strokeStyle = edge; cx.lineWidth = 1; cx.stroke();
    });
  }
  var HX = 0.3, MX = 6.9; /* runner front x, launcher x */
  function bulletX(f) { return MX - 0.5 - f * (MX - 0.5 - HX); }

  function size() {
    var w = cv.parentNode.clientWidth; dpr = Math.min(2, window.devicePixelRatio || 1);
    W = w; H = Math.max(210, Math.round(w * 0.52)); FP = (W / 2) / 0.8;
    cv.style.height = H + "px"; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw(playing ? (performance.now() - t0) / 1000 : -1);
  }

  function draw(t) {
    var L = lv(), k = lean(L, t < 0 ? 0 : t), order = curOrder();
    cx.clearRect(0, 0, W, H);
    var g = cx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#14170d"); g.addColorStop(1, "#080906"); cx.fillStyle = g; cx.fillRect(0, 0, W, H);
    /* floor grid */
    var i, a, b;
    for (i = -6; i <= 14; i++) { a = proj([i * 0.8 - 2, 0, -5]); b = proj([i * 0.8 - 2, 0, 5]); cx.strokeStyle = "rgba(215,234,82,.13)"; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(a.x, a.y); cx.lineTo(b.x, b.y); cx.stroke(); }
    for (i = -5; i <= 5; i++) { a = proj([-4, 0, i]); b = proj([9, 0, i]); cx.strokeStyle = "rgba(215,234,82," + (i === 0 ? 0.35 : 0.12) + ")"; cx.beginPath(); cx.moveTo(a.x, a.y); cx.lineTo(b.x, b.y); cx.stroke(); }
    /* firing line */
    a = proj([MX - 0.6, 1.15, 0]); b = proj([HX, 1.15, 0]); cx.setLineDash([4, 6]); cx.strokeStyle = "rgba(215,234,82,.28)"; cx.beginPath(); cx.moveTo(a.x, a.y); cx.lineTo(b.x, b.y); cx.stroke(); cx.setLineDash([]);
    var list = [], ident = function (p) { return p; };
    /* launcher */
    addBox(list, [MX, 1.15, 0], [0.55, 0.3, 0.3], "#3b4130", ident); addBox(list, [MX, 0.45, 0], [0.4, 0.45, 0.35], "#262a1d", ident);
    addBox(list, [MX - 0.62, 1.15, 0], [0.12, 0.12, 0.12], "#d7ea52", ident);
    /* runner */
    var th = k * 0.78, c = Math.cos(th), s = Math.sin(th);
    var xf = function (p) { return [p[0] * c - p[1] * s, p[0] * s + p[1] * c, p[2]]; };
    var missed = result && result.some(function (r) { return !r.ok && t >= (r.t === null ? 1e9 : r.t); });
    var coat = missed ? "#c9453a" : "#4a5238", skin = missed ? "#e07a6e" : "#d9dccb", dark = missed ? "#7a2a24" : "#1b1e14";
    addBox(list, [0, 0.45, -0.11], [0.1, 0.45, 0.09], dark, xf); addBox(list, [0, 0.45, 0.11], [0.1, 0.45, 0.09], dark, xf); /* legs */
    addBox(list, [0, 1.15, 0], [0.2, 0.6, 0.3], coat, xf); /* coat */
    addBox(list, [0, 0.8, 0], [0.26, 0.35, 0.28], coat, xf); /* coat skirt */
    addBox(list, [0.04, 1.2, -0.38], [0.08, 0.38, 0.08], coat, xf); addBox(list, [0.04, 1.2, 0.38], [0.08, 0.38, 0.08], coat, xf); /* arms */
    addBox(list, [0.02, 1.95, 0], [0.16, 0.18, 0.16], skin, xf); /* head */
    addBox(list, [0.17, 1.98, 0], [0.02, 0.05, 0.15], "#050505", xf); /* shades */
    /* bullets */
    var hitPt = null;
    L.bullets.forEach(function (st, bi) {
      if (t < st) return;
      var f = dist(order, st, t) / L.D, x = bulletX(f);
      if (x < -3) return;
      var cur = speedAt(order, t), p0 = proj([x, 1.15, 0]), p1 = proj([x + 0.35 + cur * 0.55, 1.15, 0]);
      var gr = cx.createLinearGradient(p0.x, p0.y, p1.x, p1.y); gr.addColorStop(0, "rgba(215,234,82,.95)"); gr.addColorStop(1, "rgba(215,234,82,0)");
      cx.strokeStyle = gr; cx.lineWidth = Math.max(2, 0.07 * FP / p0.z * 1.4); cx.lineCap = "round"; cx.beginPath(); cx.moveTo(p0.x, p0.y); cx.lineTo(p1.x, p1.y); cx.stroke();
      var sh = proj([x, 0, 0]); cx.fillStyle = "rgba(0,0,0,.45)"; cx.beginPath(); cx.ellipse(sh.x, sh.y, 8 * 6 / p0.z, 2.5 * 6 / p0.z, 0, 0, 6.3); cx.fill();
      addBox(list, [x, 1.15, 0], [0.16, 0.06, 0.06], "#ffffff", ident);
      if (t < st + 0.15) { var m = proj([MX - 0.7, 1.15, 0]); cx.fillStyle = "rgba(215,234,82," + (1 - (t - st) / 0.15) + ")"; cx.beginPath(); cx.arc(m.x, m.y, 16 * 6.5 / m.z, 0, 6.3); cx.fill(); }
      if (result && !result[bi].ok && result[bi].t !== null && t >= result[bi].t && t < result[bi].t + 0.25) hitPt = proj([HX, 1.15, 0]);
    });
    flush(list, "rgba(0,0,0,.35)");
    cx.lineCap = "butt";
    if (hitPt) { cx.fillStyle = "rgba(255,90,77,.85)"; cx.beginPath(); cx.arc(hitPt.x, hitPt.y, 18, 0, 6.3); cx.fill(); }
    if (k > 0.5 && t >= 0) { var lab = proj([0, 0, 0.9]); cx.fillStyle = "rgba(215,234,82,.95)"; cx.font = "800 " + Math.round(Math.max(13, H * 0.06)) + "px system-ui,sans-serif"; cx.textAlign = "center"; cx.fillText("dodge", lab.x, lab.y + 4); }
  }

  /* ---------------- UI: slots + palette ---------------- */
  var slotsEl = $id("sg-slots"), palEl = $id("sg-pal"), axis = $id("sg-axis"), status = $id("sg-status"), lvTitle = $id("sg-level"), hint = $id("sg-hint");
  var playBtn = $id("sg-play"), resetBtn = $id("sg-reset"), nextBtn = $id("sg-next"), cta = $id("tool-cta"), speedTxt = $id("sg-speed"), fillNote = $id("sg-fill");
  var li = 0, blocks = [], playing = false, t0 = 0, raf = 0, result = null, drag = null;
  var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  function fmt(x) { return (Math.round(x * 100) / 100) + "×"; }
  function lv() { return LEVELS[li]; }
  function slotCount() { return blocks.length; }
  function full() { return blocks.every(function (b) { return b.where !== "pal"; }); }
  function curOrder() {
    var o = []; blocks.forEach(function (b) { if (b.where !== "pal") o[b.where] = b.sp; });
    for (var i = 0; i < blocks.length; i++) if (o[i] === undefined) o[i] = 1; /* empty slot behaves as normal speed in the preview */
    return o;
  }
  function el(sp, id, cls) {
    var b = document.createElement("div"); b.className = "blk " + cls; b.dataset.id = id; b.setAttribute("role", "button"); b.tabIndex = 0;
    b.style.setProperty("--heat", Math.min(1, Math.log(sp * 4) / Math.log(16)).toFixed(2));
    b.setAttribute("aria-label", fmt(sp) + (sp < 1 ? " slow" : sp > 1 ? " fast" : " normal") + " block");
    b.innerHTML = "<b>" + fmt(sp) + "</b><span>" + (sp < 1 ? "slow" : sp > 1 ? "fast" : "normal") + "</span>";
    return b;
  }
  function render() {
    var n = slotCount(); slotsEl.style.setProperty("--n", n); palEl.style.setProperty("--n", n);
    slotsEl.innerHTML = ""; palEl.innerHTML = "";
    for (var i = 0; i < n; i++) {
      var s = document.createElement("div"); s.className = "slot"; s.dataset.slot = i; s.innerHTML = "<small>" + (i + 1) + " s</small>";
      var bl = blocks.filter(function (b) { return b.where === i; })[0];
      if (bl) { s.classList.add("has"); s.appendChild(el(bl.sp, bl.id, "in")); }
      slotsEl.appendChild(s);
      var pc = document.createElement("div"); pc.className = "palcell"; pc.dataset.pal = i;
      var pb = blocks[i]; if (pb.where === "pal") pc.appendChild(el(pb.sp, pb.id, "out")); else pc.classList.add("gone");
      palEl.appendChild(pc);
    }
    var ok = full(); playBtn.disabled = playing || !ok; fillNote.hidden = ok || playing;
    fillNote.textContent = "Add all " + n + " blocks to the timeline, then press Play.";
    renderAxis();
  }
  function renderAxis() {
    var L = lv(), T = blocks.length * SEG, html = "", c = full() ? check(L, curOrder()) : [];
    L.windows.forEach(function (w, i) { html += '<i class="band" style="left:' + (w[0] / T * 100) + '%;width:' + ((w[1] - w[0]) / T * 100) + '%"><em>' + (L.bullets.length > 1 ? (i + 1) : "dodge") + '</em></i>'; });
    c.forEach(function (r, i) { if (r.t === null) return; html += '<i class="tick' + (r.ok ? " ok" : "") + '" style="left:' + (r.t / T * 100) + '%"><em>' + (L.bullets.length > 1 ? (i + 1) + " · " : "") + (Math.round(r.t * 100) / 100) + ' s</em></i>'; });
    html += '<i class="head" id="sg-head" style="left:0"></i>'; axis.innerHTML = html;
  }
  function byId(id) { return blocks.filter(function (b) { return String(b.id) === String(id); })[0]; }
  function firstFree() { for (var i = 0; i < blocks.length; i++) if (!blocks.some(function (b) { return b.where === i; })) return i; return -1; }
  function changed() { result = null; nextBtn.hidden = true; status.textContent = ""; render(); draw(-1); }
  function dropTo(b, target) {
    if (target === null || target === "pal") { b.where = "pal"; return; }
    var occ = blocks.filter(function (x) { return x.where === target && x !== b; })[0], from = b.where;
    if (occ) occ.where = from === "pal" ? "pal" : from;
    b.where = target;
  }
  function tap(b) { if (b.where === "pal") { var f = firstFree(); if (f >= 0) b.where = f; } else b.where = "pal"; changed(); }

  /* pointer drag with tap fallback */
  function onDown(e) {
    if (playing) return; var t = e.target.closest(".blk"); if (!t) return;
    var b = byId(t.dataset.id); if (!b) return;
    drag = { b: b, node: t, x: e.clientX, y: e.clientY, on: false, ghost: null, id: e.pointerId };
    try { t.setPointerCapture(e.pointerId); } catch (x) {}
  }
  function onMove(e) {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.on && Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) > 8) {
      drag.on = true; var r = drag.node.getBoundingClientRect(); var g = drag.node.cloneNode(true); g.classList.add("ghost"); g.style.width = r.width + "px"; g.style.height = r.height + "px"; document.body.appendChild(g); drag.ghost = g; drag.node.classList.add("lifted");
    }
    if (drag.on) { e.preventDefault(); drag.ghost.style.transform = "translate(" + (e.clientX - drag.ghost.offsetWidth / 2) + "px," + (e.clientY - drag.ghost.offsetHeight / 2) + "px)"; }
  }
  function onUp(e) {
    if (!drag || e.pointerId !== drag.id) return; var d = drag; drag = null;
    if (!d.on) { tap(d.b); return; }
    d.ghost.style.display = "none"; var under = document.elementFromPoint(e.clientX, e.clientY); d.ghost.remove();
    var slot = under && under.closest(".slot"), pal = under && under.closest(".palette");
    if (slot) dropTo(d.b, Number(slot.dataset.slot)); else if (pal || true) dropTo(d.b, "pal");
    changed();
  }
  [slotsEl, palEl].forEach(function (z) { z.addEventListener("pointerdown", onDown); z.addEventListener("pointermove", onMove); z.addEventListener("pointerup", onUp); z.addEventListener("pointercancel", function () { if (drag && drag.ghost) drag.ghost.remove(); drag = null; render(); });
    z.addEventListener("keydown", function (e) { if ((e.key === "Enter" || e.key === " ") && e.target.closest(".blk")) { e.preventDefault(); var b = byId(e.target.closest(".blk").dataset.id); if (b) { tap(b); } } }); });

  function load(n) {
    li = n; blocks = lv().speeds.map(function (sp, i) { return { id: i, sp: sp, where: "pal" }; }); result = null; playing = false; cancelAnimationFrame(raf);
    lvTitle.textContent = "Level " + (n + 1) + " of " + LEVELS.length + " · " + lv().name; hint.textContent = lv().hint;
    status.textContent = ""; nextBtn.hidden = true; cta.hidden = true; speedTxt.textContent = ""; resetBtn.disabled = false; render(); draw(-1);
  }

  function play() {
    if (playing || !full()) return; playing = true; var order = curOrder(); result = check(lv(), order); t0 = performance.now(); status.textContent = ""; nextBtn.hidden = true; cta.hidden = true;
    resetBtn.disabled = true; render();
    var tot = blocks.length * SEG, T = Math.max.apply(null, result.map(function (r) { return r.t === null ? tot : r.t; })) + 0.9, head = $id("sg-head");
    (function frame(now) {
      var t = (now - t0) / 1000; if (reduce) t = Math.min(t, T);
      draw(t); speedTxt.textContent = fmt(speedAt(order, Math.min(t, tot - 0.001)));
      head.style.left = Math.min(100, t / tot * 100) + "%";
      if (t < T) { raf = requestAnimationFrame(frame); return; }
      playing = false; resetBtn.disabled = false; speedTxt.textContent = ""; render();
      var ok = result.every(function (r) { return r.ok; });
      if (ok) { status.textContent = li < LEVELS.length - 1 ? "Dodged. Next level unlocked." : "Dodged them all."; if (li < LEVELS.length - 1) nextBtn.hidden = false; else cta.hidden = false; }
      else {
        var bad = result.map(function (r, i) { return r.ok ? null : (r.t === null ? "Bullet " + (i + 1) + " never reached the runner" : "Bullet " + (i + 1) + " arrived at " + (Math.round(r.t * 100) / 100) + " s, outside the green band"); }).filter(Boolean);
        status.textContent = "Hit. " + bad.join(". ") + ". Move the blocks and try again.";
      }
    })(performance.now());
  }
  playBtn.addEventListener("click", play);
  resetBtn.addEventListener("click", function () { if (!playing) load(li); });
  nextBtn.addEventListener("click", function () { load(li + 1); });
  window.addEventListener("resize", size);
  load(0); size();
})(typeof window !== "undefined" ? window : globalThis);
