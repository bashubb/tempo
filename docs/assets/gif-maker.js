/* Tempo GIF maker. Decodes and encodes in the browser; the video is never uploaded. */
(function (root) {
  "use strict";

  /* ---------- palette (median cut on 15-bit colours) ---------- */
  function buildPalette(rgba, count) {
    var hist = new Uint32Array(32768), i;
    for (i = 0; i < rgba.length; i += 4) hist[((rgba[i] >> 3) << 10) | ((rgba[i + 1] >> 3) << 5) | (rgba[i + 2] >> 3)]++;
    var colors = [];
    for (i = 0; i < 32768; i++) if (hist[i]) colors.push(i);
    function rc(c) { return ((c >> 10) & 31) << 3 | 4; }
    function gc(c) { return ((c >> 5) & 31) << 3 | 4; }
    function bc(c) { return (c & 31) << 3 | 4; }
    var boxes = [colors];
    while (boxes.length < count) {
      var bi = -1, best = 1;
      boxes.forEach(function (b, k) { if (b.length > best) { best = b.length; bi = k; } });
      if (bi < 0) break;
      var box = boxes[bi], mins = [255, 255, 255], maxs = [0, 0, 0];
      box.forEach(function (c) {
        var v = [rc(c), gc(c), bc(c)];
        for (var k = 0; k < 3; k++) { if (v[k] < mins[k]) mins[k] = v[k]; if (v[k] > maxs[k]) maxs[k] = v[k]; }
      });
      var ch = 0, rg = maxs[0] - mins[0];
      if (maxs[1] - mins[1] > rg) { ch = 1; rg = maxs[1] - mins[1]; }
      if (maxs[2] - mins[2] > rg) { ch = 2; }
      var f = ch === 0 ? rc : ch === 1 ? gc : bc;
      box.sort(function (a, b) { return f(a) - f(b); });
      var total = 0; box.forEach(function (c) { total += hist[c]; });
      var acc = 0, cut = 1;
      for (i = 0; i < box.length - 1; i++) { acc += hist[box[i]]; if (acc >= total / 2) { cut = i + 1; break; } cut = i + 1; }
      boxes.splice(bi, 1, box.slice(0, cut), box.slice(cut));
    }
    return boxes.map(function (b) {
      var r = 0, g = 0, bl = 0, t = 0;
      b.forEach(function (c) { var w = hist[c]; r += rc(c) * w; g += gc(c) * w; bl += bc(c) * w; t += w; });
      return t ? [Math.round(r / t), Math.round(g / t), Math.round(bl / t)] : [0, 0, 0];
    });
  }

  function makeMapper(palette) {
    var cache = new Int16Array(32768).fill(-1);
    return function (r, g, b) {
      var key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3), v = cache[key];
      if (v >= 0) return v;
      var best = 0, bd = 1e9, rr = (r >> 3 << 3) | 4, gg = (g >> 3 << 3) | 4, bb = (b >> 3 << 3) | 4;
      for (var i = 0; i < palette.length; i++) {
        var p = palette[i], d = (p[0] - rr) * (p[0] - rr) * 3 + (p[1] - gg) * (p[1] - gg) * 4 + (p[2] - bb) * (p[2] - bb) * 2;
        if (d < bd) { bd = d; best = i; }
      }
      cache[key] = best; return best;
    };
  }

  /* ---------- LZW ---------- */
  var dict = null;
  function lzw(indices, minCode) {
    if (!dict) dict = new Int32Array(4096 * 256);
    var clear = 1 << minCode, eoi = clear + 1, next = eoi + 1, size = minCode + 1;
    var out = [], cur = 0, bits = 0;
    function emit(code) {
      cur |= code << bits; bits += size;
      while (bits >= 8) { out.push(cur & 255); cur >>>= 8; bits -= 8; }
    }
    dict.fill(-1);
    emit(clear);
    var prefix = indices[0];
    for (var i = 1; i < indices.length; i++) {
      var k = indices[i], key = (prefix << 8) | k, found = dict[key];
      if (found >= 0) { prefix = found; continue; }
      emit(prefix);
      if (next < 4096) {
        dict[key] = next++;
        if (next - 1 === (1 << size) && size < 12) size++;
      } else { emit(clear); dict.fill(-1); next = eoi + 1; size = minCode + 1; }
      prefix = k;
    }
    emit(prefix); emit(eoi);
    if (bits > 0) out.push(cur & 255);
    return out;
  }

  /* ---------- GIF writer ---------- */
  /* frames: [{rgba: Uint8ClampedArray}] , all w*h. delayCs: delay per frame in 1/100 s. */
  function encodeGif(frames, w, h, delayCs, loop, onProgress) {
    var sample = [], step = Math.max(1, Math.floor(frames.length / 12));
    for (var f = 0; f < frames.length; f += step) {
      var d = frames[f].rgba, stride = Math.max(1, Math.floor(d.length / 4 / 20000)) * 4;
      for (var i = 0; i < d.length; i += stride) sample.push(d[i], d[i + 1], d[i + 2], 255);
    }
    var palette = buildPalette(new Uint8ClampedArray(sample), 255), map = makeMapper(palette);
    var out = [], tmp;
    function u16(v) { out.push(v & 255, (v >> 8) & 255); }
    function str(s) { for (var i = 0; i < s.length; i++) out.push(s.charCodeAt(i)); }
    str("GIF89a"); u16(w); u16(h); out.push(0xF7, 0, 0);
    for (var p = 0; p < 256; p++) { var c = palette[p] || [0, 0, 0]; out.push(c[0], c[1], c[2]); }
    if (loop) { out.push(0x21, 0xFF, 11); str("NETSCAPE2.0"); out.push(3, 1, 0, 0, 0); }
    var prev = null;
    for (var n = 0; n < frames.length; n++) {
      var px = frames[n].rgba, idx = new Uint8Array(w * h);
      for (var j = 0, q = 0; j < idx.length; j++, q += 4) idx[j] = map(px[q], px[q + 1], px[q + 2]);
      var x0 = 0, y0 = 0, x1 = w - 1, y1 = h - 1, sub;
      var cropped = idx;
      if (prev) {
        x0 = w; y0 = h; x1 = -1; y1 = -1;
        for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
          if (idx[y * w + x] !== prev[y * w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        }
        if (x1 < 0) { x0 = 0; y0 = 0; x1 = 0; y1 = 0; }
        var cw = x1 - x0 + 1, ch = y1 - y0 + 1;
        cropped = new Uint8Array(cw * ch);
        for (var yy = 0; yy < ch; yy++) for (var xx = 0; xx < cw; xx++) {
          var a = idx[(y0 + yy) * w + x0 + xx], b = prev[(y0 + yy) * w + x0 + xx];
          cropped[yy * cw + xx] = a === b ? 255 : a;
        }
      }
      var fw = x1 - x0 + 1, fh = y1 - y0 + 1;
      out.push(0x21, 0xF9, 4, prev ? 0x05 : 0x04); u16(delayCs); out.push(255, 0);
      out.push(0x2C); u16(x0); u16(y0); u16(fw); u16(fh); out.push(0);
      out.push(8);
      var data = lzw(cropped, 8);
      for (var o = 0; o < data.length; o += 255) { var len = Math.min(255, data.length - o); out.push(len); for (var t = 0; t < len; t++) out.push(data[o + t]); }
      out.push(0);
      prev = idx;
      if (onProgress) onProgress(n + 1, frames.length);
    }
    out.push(0x3B);
    return Uint8Array.from(out);
  }

  function plan(clipSec, speed, fps, maxFrames) {
    var outSec = clipSec / speed, frames = Math.max(1, Math.round(outSec * fps)), capped = false;
    if (frames > maxFrames) { frames = maxFrames; capped = true; }
    return { outSec: outSec, frames: frames, capped: capped, step: clipSec / frames, delayCs: Math.max(2, Math.round(100 / fps)) };
  }

  root.GifMath = { buildPalette: buildPalette, encodeGif: encodeGif, plan: plan, lzw: lzw };
  if (typeof document === "undefined") return;

  /* ---------------- UI ---------------- */
  var MAXSRC = 10;
  var $ = function (id) { return document.getElementById(id); };
  var input = $("file"), drop = $("drop"), video = $("vid"), panel = $("panel"), startEl = $("start"), endEl = $("end"), speedEl = $("speed"),
      loopEl = $("loop"), make = $("make"), cancel = $("cancel"), prog = $("prog"), status = $("status"), meter = $("meter"), meterTxt = $("meter-txt"),
      outWrap = $("out"), outImg = $("outimg"), dl = $("download"), info = $("info"), cta = $("tool-cta"), err = $("err");
  var st = { speed: 1, fps: 10, width: 480 };
  var objUrl = null, gifUrl = null, cancelled = false, working = false;

  function fmtSize(b) { return b >= 1e6 ? (Math.round(b / 1e4) / 100) + " MB" : Math.round(b / 1000) + " KB"; }
  function s1(x) { return (Math.round(x * 10) / 10).toFixed(1); }
  function pressed(group, attr, val) {
    Array.prototype.forEach.call(group.querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", String(b.getAttribute(attr) === String(val))); });
  }

  function refresh(note) {
    if (!video.duration) return;
    var s = Number(startEl.value), e = Number(endEl.value), len = e - s;
    $("start-v").textContent = s1(s) + " s"; $("end-v").textContent = s1(e) + " s";
    meter.style.width = Math.min(100, len / MAXSRC * 100) + "%";
    meterTxt.textContent = s1(len) + " s selected · maximum " + MAXSRC + " s" + (note ? " · " + note : "");
    var w = st.width, h = Math.round(w * video.videoHeight / video.videoWidth), budget = Math.floor(120e6 / (w * h * 4));
    var p = plan(len, st.speed, st.fps, Math.min(400, budget));
    info.textContent = "Your GIF will be about " + s1(p.outSec) + " s long, " + p.frames + " frames, " + w + " × " + h + " px" + (p.capped ? ". Shortened to fit this device's memory; choose a smaller size for the full clip." : ".");
    make.disabled = working || len < 0.1;
    err.textContent = "";
  }

  function load(file) {
    if (objUrl) URL.revokeObjectURL(objUrl);
    objUrl = URL.createObjectURL(file);
    video.onloadedmetadata = function () {
      var d = video.duration;
      startEl.min = endEl.min = "0"; startEl.max = endEl.max = String(d); startEl.step = endEl.step = "0.1";
      startEl.value = "0"; endEl.value = String(Math.min(d, 5));
      panel.hidden = false; outWrap.hidden = true; cta.hidden = true; status.textContent = "";
      $("dur").textContent = s1(d) + " s";
      $("long-note").hidden = d <= MAXSRC;
      st.width = Math.min(st.width, video.videoWidth || st.width); refresh();
    };
    video.onerror = function () { err.textContent = "This video cannot be opened in this browser. iPhone videos (MOV) open in Safari; elsewhere try an MP4."; };
    video.muted = true; video.playsInline = true; video.src = objUrl; video.load();
  }

  startEl.addEventListener("input", function () {
    var s = Number(startEl.value), e = Number(endEl.value), d = video.duration, note = "";
    if (e - s > MAXSRC) { e = Math.min(d, s + MAXSRC); endEl.value = String(e); note = "end moved to keep it at " + MAXSRC + " s"; }
    if (e - s < 0.1) { e = Math.min(d, s + 0.1); if (e - s < 0.1) { s = Math.max(0, e - 0.1); startEl.value = String(s); } endEl.value = String(e); }
    video.currentTime = s; refresh(note);
  });
  endEl.addEventListener("input", function () {
    var s = Number(startEl.value), e = Number(endEl.value), note = "";
    if (e - s > MAXSRC) { e = s + MAXSRC; endEl.value = String(e); note = "that is the maximum"; }
    if (e - s < 0.1) { e = Math.min(video.duration, s + 0.1); endEl.value = String(e); }
    video.currentTime = e; refresh(note);
  });

  function seg(id, attr, key, num) {
    var g = $(id);
    Array.prototype.forEach.call(g.querySelectorAll("button"), function (b) {
      b.addEventListener("click", function () { st[key] = Number(b.getAttribute(attr)); pressed(g, attr, st[key]); if (key === "speed") speedEl.value = ""; refresh(); });
    });
  }
  seg("speed-seg", "data-speed", "speed"); seg("fps-seg", "data-fps", "fps"); seg("size-seg", "data-w", "width");
  speedEl.addEventListener("input", function () {
    var v = Number(String(speedEl.value).replace(",", "."));
    if (isFinite(v) && v >= 0.1 && v <= 10) { st.speed = v; pressed($("speed-seg"), "data-speed", v); err.textContent = ""; refresh(); }
    else if (speedEl.value.trim() !== "") err.textContent = "Speed must be between 0.1 and 10.";
  });

  function seek(t) {
    return new Promise(function (ok) {
      var done = false;
      function fin() { if (done) return; done = true; video.removeEventListener("seeked", fin); ok(); }
      video.addEventListener("seeked", fin); video.currentTime = t; setTimeout(fin, 3000);
    });
  }

  function run() {
    var s = Number(startEl.value), e = Number(endEl.value), w = st.width;
    if (e - s > MAXSRC + 1e-6 || e - s < 0.1) { err.textContent = "Choose between 0.1 and " + MAXSRC + " seconds."; return; }
    var h = Math.round(w * video.videoHeight / video.videoWidth), budget = Math.floor(120e6 / (w * h * 4));
    var p = plan(e - s, st.speed, st.fps, Math.min(400, budget));
    var cv = document.createElement("canvas"); cv.width = w; cv.height = h; var cx = cv.getContext("2d", { willReadFrequently: true });
    var frames = [], i = 0; working = true; cancelled = false; make.disabled = true; cancel.hidden = false; prog.hidden = false; prog.max = p.frames * 2; prog.value = 0; outWrap.hidden = true; cta.hidden = true;
    video.pause();
    function fail(msg) { working = false; cancel.hidden = true; prog.hidden = true; status.textContent = msg; refresh(); }
    (function grab() {
      if (cancelled) return fail("Cancelled.");
      if (i >= p.frames) return encode();
      status.textContent = "Reading frame " + (i + 1) + " of " + p.frames;
      seek(s + i * p.step).then(function () {
        cx.drawImage(video, 0, 0, w, h); frames.push({ rgba: cx.getImageData(0, 0, w, h).data }); i++; prog.value = i; setTimeout(grab, 0);
      });
    })();
    function encode() {
      status.textContent = "Building the GIF…";
      setTimeout(function () {
        try {
          var bytes = encodeGif(frames, w, h, p.delayCs, loopEl.checked, function (n) { prog.value = p.frames + n; });
          if (gifUrl) URL.revokeObjectURL(gifUrl);
          gifUrl = URL.createObjectURL(new Blob([bytes], { type: "image/gif" }));
          outImg.src = gifUrl; dl.href = gifUrl; dl.download = "tempo-clip.gif"; outWrap.hidden = false; cta.hidden = false;
          $("outsize").textContent = fmtSize(bytes.length) + " · " + w + " × " + h + " px · " + p.frames + " frames · " + s1(p.outSec) + " s";
          working = false; cancel.hidden = true; prog.hidden = true; status.textContent = ""; refresh(); outWrap.scrollIntoView({ behavior: "smooth", block: "nearest" });
        } catch (ex) { fail("Something went wrong while building the GIF. Try a smaller size."); }
      }, 20);
    }
  }

  input.addEventListener("change", function () { if (input.files[0]) load(input.files[0]); input.value = ""; });
  ["dragenter", "dragover"].forEach(function (t) { drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.add("over"); }); });
  ["dragleave", "drop"].forEach(function (t) { drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.remove("over"); }); });
  drop.addEventListener("drop", function (e) { var f = e.dataTransfer && e.dataTransfer.files[0]; if (f) load(f); });
  make.addEventListener("click", run);
  cancel.addEventListener("click", function () { cancelled = true; });
})(typeof window !== "undefined" ? window : globalThis);
