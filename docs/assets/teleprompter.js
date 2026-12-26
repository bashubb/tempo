/* Tempo teleprompter. Scrolls your script in the browser; nothing is sent or stored. */
(function (root) {
  "use strict";
  /* speed level 1..10 -> pixels per second at a 100 px font; scaled by font size */
  function pxPerSec(level, fontPx) { return (12 + level * 14) * (fontPx / 40); }
  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
  root.PrompterMath = { pxPerSec: pxPerSec, clamp: clamp };
  if (typeof document === "undefined") return;

  var $ = function (id) { return document.getElementById(id); };
  var text = $("script"), speed = $("speed"), size = $("size"), mirror = $("mirror"), start = $("start"),
      over = $("over"), scroller = $("scroller"), copy = $("copy"), count = $("count"), cta = $("tool-cta"), err = $("script-err"),
      pause = $("pause"), faster = $("faster"), slower = $("slower"), exit = $("exit"), level = $("level");
  var raf = 0, last = 0, acc = 0, running = false, lock = null, timer = 0;

  function setLevel(v) { speed.value = clamp(v, 1, 10); level.textContent = speed.value; }
  speed.addEventListener("input", function () { level.textContent = speed.value; });

  function tick(t) {
    if (!running) return;
    var dt = Math.min(0.1, (t - last) / 1000); last = t;
    acc += pxPerSec(Number(speed.value), Number(size.value)) * dt;
    var whole = Math.floor(acc);
    if (whole >= 1) { scroller.scrollTop += whole; acc -= whole; }
    if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1) { setRunning(false); pause.textContent = "Restart"; pause.dataset.done = "1"; }
    else raf = requestAnimationFrame(tick);
  }
  function setRunning(r) {
    running = r; pause.dataset.done = r ? "" : pause.dataset.done;
    if (r) { pause.textContent = "Pause"; last = performance.now(); raf = requestAnimationFrame(tick); } else { cancelAnimationFrame(raf); if (!pause.dataset.done) pause.textContent = "Resume"; }
  }

  function open() {
    var t = text.value.trim();
    err.textContent = t ? "" : "Paste or type your script first.";
    text.setAttribute("aria-invalid", t ? "false" : "true");
    if (!t) { text.focus(); return; }
    copy.textContent = t;
    copy.style.fontSize = size.value + "px";
    copy.classList.toggle("mirror", mirror.checked);
    over.hidden = false; document.body.style.overflow = "hidden";
    scroller.scrollTop = 0; acc = 0; pause.dataset.done = "";
    var n = 3; count.hidden = false; count.textContent = n;
    clearInterval(timer);
    timer = setInterval(function () { n--; if (n <= 0) { clearInterval(timer); count.hidden = true; setRunning(true); } else count.textContent = n; }, 1000);
    if (navigator.wakeLock && navigator.wakeLock.request) navigator.wakeLock.request("screen").then(function (l) { lock = l; }).catch(function () {});
    pause.focus();
  }
  function close() {
    clearInterval(timer); setRunning(false); over.hidden = true; document.body.style.overflow = "";
    if (lock) { lock.release().catch(function () {}); lock = null; }
    cta.hidden = false; start.focus();
  }
  start.addEventListener("click", open);
  exit.addEventListener("click", close);
  pause.addEventListener("click", function () {
    if (pause.dataset.done) { scroller.scrollTop = 0; acc = 0; pause.dataset.done = ""; setRunning(true); return; }
    setRunning(!running);
  });
  faster.addEventListener("click", function () { setLevel(Number(speed.value) + 1); });
  slower.addEventListener("click", function () { setLevel(Number(speed.value) - 1); });
  scroller.addEventListener("click", function () { if (!count.hidden) return; if (pause.dataset.done) return; setRunning(!running); });
  document.addEventListener("keydown", function (e) {
    if (over.hidden) return;
    if (e.key === "Escape") close();
    else if (e.key === " ") { e.preventDefault(); pause.click(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); faster.click(); }
    else if (e.key === "ArrowDown") { e.preventDefault(); slower.click(); }
  });
})(typeof window !== "undefined" ? window : globalThis);
