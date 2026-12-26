/* Tempo script timer and length fitter. Everything is calculated in the browser. */
(function (root) {
  "use strict";

  function parseTime(s, allowZero) {
    s = String(s == null ? "" : s).trim();
    if (s === "") return allowZero ? { ok: true, value: 0 } : { ok: false, error: "Enter a time." };
    var v;
    if (/^\d+(\.\d+)?$/.test(s)) v = parseFloat(s);
    else {
      var m = /^(?:(\d+):)?(\d+):(\d{2}(?:\.\d+)?)$/.exec(s);
      if (!m) return { ok: false, error: "Use seconds (90) or minutes:seconds (1:30)." };
      var h = m[1] === undefined ? 0 : parseInt(m[1], 10), mi = parseInt(m[2], 10), se = parseFloat(m[3]);
      if (se >= 60 || (m[1] !== undefined && mi >= 60)) return { ok: false, error: "Seconds must be below 60, for example 1:30." };
      v = h * 3600 + mi * 60 + se;
    }
    if (!isFinite(v)) return { ok: false, error: "Enter a valid time." };
    if (v === 0 && !allowZero) return { ok: false, error: "Time must be above zero." };
    return { ok: true, value: v };
  }

  function fmtTime(sec) {
    var s = Math.round(sec), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
    return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(r).padStart(2, "0");
  }

  /* segments: [{name, seconds, keep}] ; target in seconds. */
  function plan(segments, target) {
    var total = 0, kept = 0;
    segments.forEach(function (s) { total += s.seconds; if (s.keep) kept += s.seconds; });
    var flex = total - kept;
    var res = { total: total, kept: kept, flex: flex, target: target, multiplier: 1, status: "ok", rows: [] };
    if (flex <= 1e-9) {
      res.status = Math.abs(target - total) < 1e-9 ? "same" : "locked";
    } else if (target - kept <= 1e-9) {
      res.status = "conflict";
    } else {
      res.multiplier = flex / (target - kept);
      if (Math.abs(res.multiplier - 1) < 1e-9) res.status = "same";
    }
    var mult = res.status === "ok" || res.status === "same" ? res.multiplier : 1;
    segments.forEach(function (s) {
      var m = s.keep ? 1 : mult;
      res.rows.push({ name: s.name, before: s.seconds, after: s.seconds / m, speed: m, keep: s.keep });
    });
    res.after = res.rows.reduce(function (a, r) { return a + r.after; }, 0);
    return res;
  }

  function speedText(x) {
    var r = Math.round(x * 100) / 100;
    return (Math.abs(r - Math.round(r)) < 1e-9 ? String(Math.round(r)) : r.toFixed(2).replace(/0$/, "")) + "×";
  }

  function words(text) {
    var t = String(text || "").trim();
    return t ? t.split(/\s+/).length : 0;
  }

  root.TempoMath = { parseTime: parseTime, fmtTime: fmtTime, plan: plan, speedText: speedText, words: words };
  if (typeof document === "undefined") return;

  var $ = function (id) { return document.getElementById(id); };
  var segs = [];

  /* ---- Script timer ---- */
  var text = $("script"), wpm = $("wpm"), sOut = $("script-out"), sErr = $("wpm-err");
  function scriptUpdate() {
    var n = words(text.value), pace = parseFloat(wpm.value);
    var bad = !(pace >= 40 && pace <= 400);
    wpm.setAttribute("aria-invalid", bad ? "true" : "false");
    sErr.textContent = bad ? "Enter a pace between 40 and 400 words per minute." : "";
    if (bad || n === 0) { sOut.hidden = true; return; }
    sOut.hidden = false;
    var sec = n / pace * 60;
    $("script-words").textContent = n + (n === 1 ? " word" : " words");
    $("script-time").textContent = fmtTime(sec);
    sOut.dataset.seconds = String(sec);
  }
  text.addEventListener("input", scriptUpdate);
  wpm.addEventListener("input", scriptUpdate);
  $("to-planner").addEventListener("click", function () {
    var sec = parseFloat(sOut.dataset.seconds);
    if (sec > 0) { segs.push({ name: "Spoken script", seconds: sec, keep: true }); render(); $("planner").scrollIntoView({ behavior: "smooth" }); }
  });

  /* ---- Planner ---- */
  var nameEl = $("seg-name"), timeEl = $("seg-time"), keepEl = $("seg-keep"), segErr = $("seg-err"),
      targetEl = $("target"), targetErr = $("target-err"), rows = $("rows"), res = $("plan-out"), cta = $("tool-cta"), copyMsg = $("copy-msg");

  function cell(t, cls) { var c = document.createElement("td"); c.textContent = t; if (cls) c.className = cls; return c; }

  function render() {
    rows.replaceChildren();
    segs.forEach(function (s, i) {
      var tr = document.createElement("tr");
      var first = cell(s.name);
      var sub = document.createElement("div"); sub.className = "muted"; sub.style.fontSize = "14px"; sub.textContent = s.keep ? "Keep at 1×" : "Speed adjusted";
      first.appendChild(sub); tr.appendChild(first); tr.appendChild(cell(fmtTime(s.seconds), "num"));
      var c = document.createElement("td"); c.className = "num";
      var b = document.createElement("button"); b.type = "button"; b.textContent = "Remove"; b.setAttribute("aria-label", "Remove " + s.name);
      b.onclick = function () { segs.splice(i, 1); render(); };
      c.appendChild(b); tr.appendChild(c); rows.appendChild(tr);
    });
    $("seg-table").hidden = segs.length === 0;
    result();
  }

  var lastText = "";
  function result() {
    var t = parseTime(targetEl.value, false);
    targetEl.setAttribute("aria-invalid", t.ok || targetEl.value.trim() === "" ? "false" : "true");
    targetErr.textContent = (!t.ok && targetEl.value.trim() !== "") ? t.error : "";
    if (!segs.length || !t.ok) { res.hidden = true; cta.hidden = true; return; }
    var p = plan(segs, t.value);
    res.hidden = false;
    var head = $("plan-head"), note = $("plan-note"), tb = $("plan-rows");
    tb.replaceChildren();
    var showCta = false;
    if (p.status === "conflict") {
      head.textContent = "That target is too short";
      note.textContent = "The parts you keep at 1× already take " + fmtTime(p.kept) + ", which is as long as or longer than " + fmtTime(p.target) + ". Raise the target or let more parts change speed.";
    } else if (p.status === "locked") {
      head.textContent = "Everything is kept at 1×";
      note.textContent = "With every part kept at normal speed, the only possible length is the original " + fmtTime(p.total) + ".";
    } else if (p.status === "same") {
      head.textContent = "No speed change needed";
      note.textContent = "The video already fits " + fmtTime(p.target) + ".";
    } else {
      head.textContent = "Play the other parts at " + speedText(p.multiplier);
      note.textContent = p.multiplier > 1 ? "That speeds them up to reach " + fmtTime(p.target) + "." : "That slows them down to reach " + fmtTime(p.target) + ".";
      showCta = true;
    }
    var lines = ["Plan: " + fmtTime(p.total) + " → " + fmtTime(p.target)];
    if (p.status === "ok" || p.status === "same") {
      p.rows.forEach(function (r) {
        var tr = document.createElement("tr");
        tr.appendChild(cell(r.name)); tr.appendChild(cell(fmtTime(r.before), "num")); tr.appendChild(cell(speedText(r.speed), "num")); tr.appendChild(cell(fmtTime(r.after), "num"));
        tb.appendChild(tr);
        lines.push(r.name + ": " + fmtTime(r.before) + " at " + speedText(r.speed) + " = " + fmtTime(r.after));
      });
      lines.push("Total: " + fmtTime(p.after));
      $("plan-total-before").textContent = fmtTime(p.total);
      $("plan-total-after").textContent = fmtTime(p.after);
    }
    $("plan-table").hidden = !(p.status === "ok" || p.status === "same");
    $("copy").hidden = !(p.status === "ok" || p.status === "same");
    lastText = lines.join("\n");
    cta.hidden = !showCta;
  }

  $("seg-add").addEventListener("click", function () {
    var name = nameEl.value.trim() || "Part " + (segs.length + 1);
    var t = parseTime(timeEl.value, false);
    if (!t.ok) { segErr.textContent = t.error; timeEl.setAttribute("aria-invalid", "true"); timeEl.focus(); return; }
    segErr.textContent = ""; timeEl.setAttribute("aria-invalid", "false");
    segs.push({ name: name, seconds: t.value, keep: keepEl.checked });
    nameEl.value = ""; timeEl.value = ""; keepEl.checked = false;
    render(); nameEl.focus();
  });
  timeEl.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); $("seg-add").click(); } });
  targetEl.addEventListener("input", result);
  $("reset").addEventListener("click", function () { segs = []; targetEl.value = ""; targetErr.textContent = ""; segErr.textContent = ""; copyMsg.textContent = ""; render(); });
  $("copy").addEventListener("click", function () {
    function ok() { copyMsg.textContent = "Copied."; }
    function fail() {
      var ta = document.createElement("textarea"); ta.value = lastText; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      try { copyMsg.textContent = document.execCommand("copy") ? "Copied." : "Select the plan above and copy it."; } catch (e) { copyMsg.textContent = "Select the plan above and copy it."; }
      document.body.removeChild(ta);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(lastText).then(ok, fail); else fail();
  });
  render();
})(typeof window !== "undefined" ? window : globalThis);
