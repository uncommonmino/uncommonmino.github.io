/**
 * anime.js extras (v4, loaded from a CDN as an ES module):
 *   1. Hero name: letters rise in one by one, and wave on hover
 *   2. Drawn lines: viewfinder corners on the showreel + a scribble under "performs."
 *   3. Page background: a dot grid that lights up near the mouse and ripples on click
 *   4. Toolkit pills: grab and fling them, they spring back into place
 *   5. Hero rotator: words decode through random glyphs
 *   6. Stats: count up, then a springy bounce
 *   7. Pause-headline button: play ⇄ pause icon morph
 *   8. Wide screens: an orange "edit path" in the left gutter that draws with scroll
 *   9. Section headings: lower-third wipe reveal
 *  10. Page-to-page orange wipe + first-visit film-leader countdown (3·2·1)
 *  11. WhatsApp pill: a little audio waveform that gets louder as the mouse nears
 *  12. Gallery: a calm cross-fade between filters, a sliding filter pill,
 *      3D tilt + shine on video cards, and a live timecode on hover
 *  13. Logo "M": draws itself on load and morphs into a ▶ on hover
 *  14. Theater: the card's cover grows into the player and shrinks back on close
 *  15. Carousel: grab with the mouse, throw, lands exactly on a card
 *  16. 01/02/03 inside a card: the new cover wipes in from the side you clicked
 *  17. "How I Work": clips drop onto their tracks as the playhead reaches them
 * If the CDN can't be reached the page simply keeps its CSS-only animations.
 */

const ANIME_URL = "https://cdn.jsdelivr.net/npm/animejs@4.5.0/+esm";
const root = document.documentElement;
const hooks = (window.axMotion = window.axMotion || {}); // shared with app.js
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

// Wrap every letter of an element in its own span, keeping words together
function splitLetters(el) {
  const label = el.textContent.trim();
  const words = label.split(/\s+/);
  el.setAttribute("aria-label", label);
  el.textContent = "";
  const chars = [];
  words.forEach((word, i) => {
    const w = document.createElement("span");
    w.className = "ax-word";
    w.setAttribute("aria-hidden", "true");
    for (const ch of word) {
      const c = document.createElement("span");
      c.className = "ax-char";
      c.textContent = ch;
      w.appendChild(c);
      chars.push(c);
    }
    el.appendChild(w);
    if (i < words.length - 1) el.appendChild(document.createTextNode(" "));
  });
  return chars;
}

// ----------------------------------------------------------------------------
// 1. HERO NAME
// ----------------------------------------------------------------------------
function initHeroLetters({ animate, stagger }) {
  const parts = Array.from(document.querySelectorAll(".ax-split"));
  if (!parts.length) return;
  root.classList.add("ax-on");
  root.classList.remove("ax-pending");
  if (reduceMotion) return;

  const all = [];
  parts.forEach(p => all.push(...splitLetters(p)));

  animate(all, {
    y: ["115%", "0%"],
    rotate: [14, 0],
    opacity: [0, 1],
    duration: 900,
    delay: stagger(38, { start: 120 }),
    ease: "out(4)"
  });

  // A little wave through the letters on hover
  parts.forEach(p => {
    const chars = Array.from(p.querySelectorAll(".ax-char"));
    let busy = false;
    p.addEventListener("mouseenter", () => {
      if (busy) return;
      busy = true;
      animate(chars, {
        y: [0, "-22%", 0],
        color: ["", "#EB7A25", ""],
        duration: 520,
        delay: stagger(30),
        ease: "inOut(2)",
        onComplete: () => {
          busy = false;
          chars.forEach(c => { c.style.color = ""; });
        }
      });
    });
  });
}

// ----------------------------------------------------------------------------
// 2. DRAWN LINES
// ----------------------------------------------------------------------------
function whenVisible(el, cb, threshold = 0.4) {
  if (typeof IntersectionObserver === "undefined") return cb();
  const io = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    io.disconnect();
    cb();
  }, { threshold });
  io.observe(el);
}

function initDrawnLines({ animate, svg, stagger }) {
  if (reduceMotion) return;

  // Viewfinder corners on the showreel tile
  const finder = document.querySelector(".ax-viewfinder");
  if (finder) {
    const corners = svg.createDrawable(finder.querySelectorAll("path"));
    corners.forEach(c => { c.setAttribute("draw", "0 0"); });
    const draw = (duration = 900) => animate(corners, {
      draw: ["0 0", "0 1"],
      duration,
      delay: stagger(90),
      ease: "inOut(3)"
    });
    whenVisible(finder, () => draw());
    finder.closest("[data-cursor='play']")?.addEventListener("mouseenter", () => draw(550));
  }

  // Hand-drawn scribble under "performs."
  const scribble = document.querySelector(".ax-scribble path");
  if (scribble) {
    const [line] = svg.createDrawable(scribble);
    line.setAttribute("draw", "0 0");
    whenVisible(scribble.closest(".ax-scribble-wrap"), () => animate(line, {
      draw: ["0 0", "0 1"],
      duration: 1100,
      delay: 250,
      ease: "out(3)"
    }), 0.9);
  }
}

// ----------------------------------------------------------------------------
// 3. PAGE BACKGROUND — DOT GRID (canvas behind every card)
//    Dots near the mouse light up; a click/tap sends a ripple across the page.
// ----------------------------------------------------------------------------
const DOT_GAP = 26;
const HOVER_RADIUS = 150;
const RING_WIDTH = 70;
const ORANGE = [235, 122, 37];

function initDotGrid({ animate }) {
  const canvas = document.createElement("canvas");
  canvas.className = "ax-bg-dots";
  canvas.setAttribute("aria-hidden", "true");
  document.body.prepend(canvas);
  const ctx = canvas.getContext("2d");

  let w = 0, h = 0, dpr = 1;
  let mouse = { x: -9999, y: -9999 };
  const ripples = [];
  let queued = false;

  const resize = () => {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    draw();
  };

  function draw() {
    queued = false;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const dark = root.classList.contains("dark");
    const base = dark ? [255, 255, 255] : [17, 17, 17];
    const baseAlpha = dark ? 0.11 : 0.13;
    const ox = (w % DOT_GAP) / 2;
    const oy = (h % DOT_GAP) / 2;

    // Quiet dots go in a single batch; lit ones are drawn one by one
    ctx.fillStyle = `rgba(${base[0]},${base[1]},${base[2]},${baseAlpha})`;
    ctx.beginPath();
    const lit = [];
    for (let y = oy; y <= h; y += DOT_GAP) {
      for (let x = ox; x <= w; x += DOT_GAP) {
        const dm = Math.hypot(x - mouse.x, y - mouse.y);
        let t = Math.max(0, 1 - dm / HOVER_RADIUS) * 0.75;
        for (const r of ripples) {
          const ring = Math.abs(Math.hypot(x - r.x, y - r.y) - r.radius);
          if (ring < RING_WIDTH) t += (1 - ring / RING_WIDTH) * r.strength;
        }
        if (t > 0.02) lit.push(x, y, Math.min(1, t));
        else ctx.rect(x - 0.9, y - 0.9, 1.8, 1.8);
      }
    }
    ctx.fill();

    for (let i = 0; i < lit.length; i += 3) {
      const t = lit[i + 2];
      const c = base.map((v, k) => Math.round(v + (ORANGE[k] - v) * t));
      ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${baseAlpha + (0.9 - baseAlpha) * t})`;
      ctx.beginPath();
      ctx.arc(lit[i], lit[i + 1], 1 + t * 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const requestDraw = () => {
    if (!queued) { queued = true; requestAnimationFrame(draw); }
  };

  const ripple = (x, y) => {
    const r = { x, y, radius: 0, strength: 1 };
    ripples.push(r);
    animate(r, {
      radius: Math.hypot(Math.max(x, w - x), Math.max(y, h - y)) + RING_WIDTH,
      strength: [1, 0],
      duration: 1800,
      ease: "out(2)",
      onUpdate: requestDraw,
      onComplete: () => { ripples.splice(ripples.indexOf(r), 1); requestDraw(); }
    });
  };

  resize();
  window.addEventListener("resize", resize);
  // Repaint when the theme flips (dot colour changes)
  new MutationObserver(requestDraw).observe(root, { attributes: true, attributeFilter: ["class"] });
  if (reduceMotion) return;

  document.addEventListener("pointermove", e => {
    if (e.pointerType !== "mouse") return;
    mouse = { x: e.clientX, y: e.clientY };
    requestDraw();
  }, { passive: true });
  root.addEventListener("mouseleave", () => { mouse = { x: -9999, y: -9999 }; requestDraw(); });
  document.addEventListener("pointerdown", e => ripple(e.clientX, e.clientY), { passive: true });
  setTimeout(() => ripple(w / 2, h * 0.4), 500);
}

// ----------------------------------------------------------------------------
// 4. TOOLKIT PILLS — DRAG & SPRING BACK
// ----------------------------------------------------------------------------
function initSpringPills({ animate, spring, utils }) {
  if (!finePointer) return; // keep touch scrolling untouched on phones
  const pills = document.querySelectorAll(".tool-pill");
  if (!pills.length) return;

  const springBack = spring({ bounce: 0.55, duration: 750 });

  pills.forEach(pill => {
    pill.classList.add("ax-draggable");
    let startX = 0;
    let startY = 0;
    let dragging = false;

    pill.addEventListener("pointerdown", e => {
      if (e.pointerType === "touch" || e.button !== 0) return;
      dragging = true;
      startX = e.clientX;
      startY = e.clientY;
      utils.remove(pill);
      pill.setPointerCapture(e.pointerId);
      pill.classList.add("is-dragging");
      e.preventDefault();
    });

    pill.addEventListener("pointermove", e => {
      if (!dragging) return;
      // Rubber-band: the further you pull, the harder it resists
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      const ease = v => Math.sign(v) * Math.pow(Math.abs(v), 0.82);
      utils.set(pill, { x: ease(dx), y: ease(dy), rotate: Math.max(-12, Math.min(12, dx * 0.06)), scale: 1.04 });
    });

    const release = () => {
      if (!dragging) return;
      dragging = false;
      pill.classList.remove("is-dragging");
      animate(pill, {
        x: 0,
        y: 0,
        rotate: 0,
        scale: 1,
        ease: springBack,
        onComplete: () => { pill.style.transform = ""; }
      });
    };
    pill.addEventListener("pointerup", release);
    pill.addEventListener("pointercancel", release);
    pill.addEventListener("lostpointercapture", release);
  });
}

// ----------------------------------------------------------------------------
// 5. HERO ROTATOR — SCRAMBLE / DECODE
// ----------------------------------------------------------------------------
const GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&*+=/<>_";

function scrambleTo(el, animate) {
  const finalText = el.dataset.text || (el.dataset.text = el.textContent);
  const len = finalText.length;
  const state = { p: 0 };
  animate(state, {
    p: 1,
    duration: 750,
    ease: "linear",
    onUpdate: () => {
      let out = "";
      for (let i = 0; i < len; i++) {
        const ch = finalText[i];
        const settleAt = 0.25 + (i / len) * 0.7; // letters lock in left → right
        out += ch === " " || state.p >= settleAt
          ? ch
          : GLYPHS[(Math.random() * GLYPHS.length) | 0];
      }
      el.textContent = out;
    },
    onComplete: () => { el.textContent = finalText; }
  });
}

function initScrambleRotator({ animate }) {
  if (reduceMotion) return;
  document.addEventListener("hero:rotate", e => {
    const item = e.detail?.item;
    if (item) scrambleTo(item, animate);
  });
}

// ----------------------------------------------------------------------------
// 6. STATS — COUNT UP + SPRING BOUNCE
// ----------------------------------------------------------------------------
function initCountUp({ animate, spring }) {
  const nums = document.querySelectorAll("[data-countup]");
  if (!nums.length || reduceMotion || typeof IntersectionObserver === "undefined") return;

  const run = el => {
    const target = Number(el.dataset.countup) || 0;
    const counter = { v: 0 };
    const stat = el.closest(".stat-number");
    animate(counter, {
      v: target,
      duration: 1300 + Math.min(target, 200) * 3,
      ease: "out(4)",
      onUpdate: () => { el.textContent = String(Math.round(counter.v)); },
      onComplete: () => {
        el.textContent = String(target);
        if (!stat) return;
        animate(stat, { scale: [1.22, 1], ease: spring({ bounce: 0.6, duration: 650 }) });
        animate(el, { color: ["#EB7A25", stat.closest(".stats-tile") ? "#FFFFFF" : "#111111"], duration: 700, ease: "out(2)", onComplete: () => { el.style.color = ""; } });
      }
    });
  };

  nums.forEach(el => { el.textContent = "0"; });
  const io = new IntersectionObserver((entries, obs) => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      obs.unobserve(entry.target);
      run(entry.target);
    });
  }, { threshold: 0.6 });
  nums.forEach(el => io.observe(el));
}

// ----------------------------------------------------------------------------
// 7. PLAY ⇄ PAUSE MORPH (the "Pause headline" button)
// ----------------------------------------------------------------------------
// Both shapes use two 4-point quads, so every number has a partner to tween to
const PAUSE_D = "M6 5L10 5L10 19L6 19Z M14 5L18 5L18 19L14 19Z";
const PLAY_D = "M8 5L13.5 8.18L13.5 15.82L8 19Z M13.5 8.18L19 12L19 12L13.5 15.82Z";

function initPlayMorph({ animate }) {
  const btn = document.getElementById("hero-motion-toggle");
  const svgEl = btn?.querySelector("svg");
  if (!svgEl) return;
  svgEl.innerHTML = `<path d="${PAUSE_D}"/>`;
  const path = svgEl.querySelector("path");
  let showingPlay = false;

  const sync = () => {
    const paused = btn.getAttribute("aria-pressed") === "true";
    if (paused === showingPlay) return;
    showingPlay = paused;
    animate(path, { d: paused ? PLAY_D : PAUSE_D, duration: reduceMotion ? 0 : 420, ease: "inOut(3)" });
    if (!reduceMotion) animate(svgEl, { rotate: [paused ? -90 : 90, 0], duration: 420, ease: "out(3)" });
  };
  new MutationObserver(sync).observe(btn, { attributes: true, attributeFilter: ["aria-pressed"] });
  sync();
}

// ----------------------------------------------------------------------------
// 8. EDIT PATH — an orange line in the left gutter that draws as you scroll
// ----------------------------------------------------------------------------
const PATH_MIN_WIDTH = 1340; // only where there's a real gutter beside the 1152px layout

function initScrollPath() {
  if (reduceMotion) return;
  const NS = "http://www.w3.org/2000/svg";
  const wrap = document.createElementNS(NS, "svg");
  wrap.setAttribute("class", "ax-edit-path");
  wrap.setAttribute("aria-hidden", "true");
  const track = document.createElementNS(NS, "path");
  track.setAttribute("class", "ax-edit-track");
  const line = document.createElementNS(NS, "path");
  line.setAttribute("class", "ax-edit-line");
  const head = document.createElementNS(NS, "circle");
  head.setAttribute("class", "ax-edit-head");
  head.setAttribute("r", "5");
  wrap.append(track, line, head);
  document.body.appendChild(wrap);

  let total = 0, shown = 0, target = 0, raf = null, docH = 0, active = false;

  const build = () => {
    active = window.innerWidth >= PATH_MIN_WIDTH;
    wrap.style.display = active ? "" : "none";
    if (!active) return;
    docH = document.documentElement.scrollHeight;
    const gutter = (window.innerWidth - 1152) / 2;
    const x = Math.max(24, gutter / 2);
    wrap.setAttribute("width", String(x * 2));
    wrap.setAttribute("height", String(docH));
    wrap.setAttribute("viewBox", `0 0 ${x * 2} ${docH}`);
    // A gentle S-curve that sways left/right every ~420px, like a cable on a timeline
    const SEG = 420;
    let d = `M ${x} 0`;
    for (let y = 0, k = 0; y < docH; y += SEG, k++) {
      const sway = (k % 2 ? 1 : -1) * Math.min(18, x * 0.6);
      d += ` C ${x + sway} ${y + SEG * 0.33}, ${x + sway} ${y + SEG * 0.66}, ${x} ${Math.min(docH, y + SEG)}`;
    }
    track.setAttribute("d", d);
    line.setAttribute("d", d);
    total = line.getTotalLength();
    line.style.strokeDasharray = `${total}`;
    update();
  };

  // Path length at the point whose y matches the middle of the viewport
  const lengthAtY = y => {
    let lo = 0, hi = total;
    for (let i = 0; i < 18; i++) {
      const mid = (lo + hi) / 2;
      if (line.getPointAtLength(mid).y < y) lo = mid; else hi = mid;
    }
    return lo;
  };

  const frame = () => {
    shown += (target - shown) * 0.16;
    if (Math.abs(target - shown) < 0.5) shown = target;
    line.style.strokeDashoffset = String(total - shown);
    const pt = line.getPointAtLength(shown);
    head.setAttribute("cx", String(pt.x));
    head.setAttribute("cy", String(pt.y));
    raf = shown === target ? null : requestAnimationFrame(frame);
  };

  const update = () => {
    if (!active || !total) return;
    target = lengthAtY(window.scrollY + window.innerHeight * 0.55);
    if (!raf) raf = requestAnimationFrame(frame);
  };

  build();
  window.addEventListener("scroll", update, { passive: true });
  window.addEventListener("resize", build);
  // The page grows as videos load in: rebuild when the height changes
  if (typeof ResizeObserver !== "undefined") {
    let lastH = 0;
    new ResizeObserver(() => {
      const h = document.documentElement.scrollHeight;
      if (Math.abs(h - lastH) > 40) { lastH = h; build(); }
    }).observe(document.body);
  }
}

// ----------------------------------------------------------------------------
// 9. SECTION HEADINGS — LOWER-THIRD WIPE
// ----------------------------------------------------------------------------
function initLowerThirds({ createTimeline, utils }) {
  if (reduceMotion) return;
  const heads = document.querySelectorAll("main h2:not(.contact-card-headline), main h1[data-lower-third]");
  heads.forEach(h => {
    const inner = document.createElement("span");
    inner.className = "ax-lt";
    const text = document.createElement("span");
    text.className = "ax-lt-text";
    while (h.firstChild) text.appendChild(h.firstChild);
    const bar = document.createElement("span");
    bar.className = "ax-lt-bar";
    bar.setAttribute("aria-hidden", "true");
    inner.append(text, bar);
    h.appendChild(inner);
    utils.set(text, { opacity: 0 });
    utils.set(bar, { scaleX: 0, transformOrigin: "left center" });

    whenVisible(h, () => {
      createTimeline()
        .add(bar, { scaleX: [0, 1], duration: 380, ease: "inOut(3)" })
        .add(text, { opacity: [0, 1], y: ["30%", "0%"], duration: 420, ease: "out(3)" }, "-=40")
        .set(bar, { transformOrigin: "right center" }, "<<")
        .add(bar, { scaleX: [1, 0], duration: 420, ease: "inOut(3)" }, "<<+=40");
    }, 0.8);
  });
}

// ----------------------------------------------------------------------------
// 10a. PAGE-TO-PAGE WIPE (the incoming half is pure CSS: html.ax-wipe-in)
// ----------------------------------------------------------------------------
const PAGE_LABELS = { "videos.html": "THE GALLERY", "index.html": "HOME", "": "HOME" };

function initPageWipe({ animate }) {
  if (reduceMotion) return;
  const overlay = document.createElement("div");
  overlay.className = "ax-wipe";
  overlay.setAttribute("aria-hidden", "true");
  overlay.innerHTML = `<span class="ax-wipe-label"><span class="ax-wipe-dot"></span><span class="ax-wipe-text"></span></span>`;
  document.body.appendChild(overlay);
  const label = overlay.querySelector(".ax-wipe-text");

  document.addEventListener("click", e => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest?.("a[href]");
    if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin || !/\.html$|\/$/.test(url.pathname)) return;
    if (url.pathname === location.pathname) return; // same page (#anchors etc.)
    e.preventDefault();
    const file = url.pathname.split("/").pop();
    label.textContent = `CUT TO — ${PAGE_LABELS[file] || file.replace(".html", "").toUpperCase()}`;
    try { sessionStorage.setItem("ax-wipe", "1"); } catch (err) {}
    animate(overlay, {
      scaleX: [0, 1],
      duration: 480,
      ease: "inOut(4)",
      onBegin: () => { overlay.style.visibility = "visible"; },
      onComplete: () => { location.href = url.href; }
    });
    animate(overlay.querySelector(".ax-wipe-label"), { opacity: [0, 1], x: [-20, 0], duration: 300, delay: 220, ease: "out(3)" });
  });

  // Coming back via the browser's back button restores the page from cache: hide the panel
  window.addEventListener("pageshow", ev => {
    if (!ev.persisted) return;
    overlay.style.visibility = "hidden";
    overlay.style.transform = "scaleX(0)";
    root.classList.remove("ax-wipe-in");
  });
}

// ----------------------------------------------------------------------------
// 10b. FIRST-VISIT FILM-LEADER COUNTDOWN (3 · 2 · 1)
// ----------------------------------------------------------------------------
function runIntro({ animate, svg, createTimeline }) {
  return new Promise(resolve => {
    const el = document.createElement("div");
    el.className = "ax-intro-overlay";
    el.setAttribute("aria-hidden", "true");
    el.innerHTML = `
      <svg viewBox="0 0 300 300" class="ax-leader">
        <line x1="0" y1="150" x2="300" y2="150"/><line x1="150" y1="0" x2="150" y2="300"/>
        <circle class="ax-leader-ring" cx="150" cy="150" r="118"/>
        <circle class="ax-leader-sweep" cx="150" cy="150" r="100"/>
      </svg>
      <span class="ax-leader-num">3</span>
      <span class="ax-leader-skip">click to skip</span>`;
    document.body.appendChild(el);
    const num = el.querySelector(".ax-leader-num");
    const [sweep] = svg.createDrawable(el.querySelector(".ax-leader-sweep"));

    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      try { localStorage.setItem("ax-intro-seen", "1"); } catch (err) {}
      root.classList.remove("ax-intro"); // hero animations start under the fade
      animate(el, {
        opacity: [1, 0],
        scale: [1, 1.08],
        duration: 380,
        ease: "out(2)",
        onComplete: () => el.remove()
      });
      resolve();
    };
    el.addEventListener("pointerdown", finish);
    window.addEventListener("keydown", finish, { once: true });

    const tl = createTimeline({ onComplete: finish });
    ["3", "2", "1"].forEach((n, i) => {
      tl.call(() => { num.textContent = n; }, i * 320)
        .add(num, { scale: [1.35, 1], opacity: [0.3, 1], duration: 300, ease: "out(3)" }, i * 320)
        .add(sweep, { draw: ["0 0", "0 1"], duration: 300, ease: "linear" }, i * 320);
    });
  });
}

// ----------------------------------------------------------------------------
// 11. WHATSAPP WAVEFORM — louder as the mouse comes closer
// ----------------------------------------------------------------------------
const WAVE_BARS = 5;

function initWaveform() {
  if (reduceMotion) return;
  const pills = document.querySelectorAll('a.contact-pill-card[href*="wa.me"]');
  pills.forEach(pill => {
    const badge = pill.querySelector(".contact-action-badge");
    if (!badge) return;
    const wave = document.createElement("span");
    wave.className = "ax-wave";
    wave.setAttribute("aria-hidden", "true");
    wave.innerHTML = "<i></i>".repeat(WAVE_BARS);
    badge.before(wave);
    const bars = Array.from(wave.children);

    let amp = 0.2, targetAmp = 0.2, onScreen = false, raf = null;
    const tick = now => {
      amp += (targetAmp - amp) * 0.08;
      bars.forEach((b, i) => {
        const v = Math.abs(Math.sin(now * 0.008 * (1 + i * 0.29) + i * 1.7));
        b.style.transform = `scaleY(${0.18 + amp * 0.82 * v})`;
      });
      raf = onScreen ? requestAnimationFrame(tick) : null;
    };

    if (typeof IntersectionObserver !== "undefined") {
      new IntersectionObserver(([entry]) => {
        onScreen = entry.isIntersecting;
        if (onScreen && !raf) raf = requestAnimationFrame(tick);
      }).observe(pill);
    }

    window.addEventListener("pointermove", e => {
      if (!onScreen) return;
      const r = pill.getBoundingClientRect();
      const dx = Math.max(r.left - e.clientX, 0, e.clientX - r.right);
      const dy = Math.max(r.top - e.clientY, 0, e.clientY - r.bottom);
      targetAmp = 0.2 + 0.8 * Math.max(0, 1 - Math.hypot(dx, dy) / 260);
    }, { passive: true });
  });
}

// ----------------------------------------------------------------------------
// 12a. GALLERY — one calm cross-fade when you filter; cards never travel
// ----------------------------------------------------------------------------
function initGallerySwap({ waapi }) {
  if (reduceMotion) return;
  let pending = null; // newest commit, if a fade-out is already running

  hooks.swapGallery = (grid, commit) => {
    if (pending) { pending = commit; return; }
    pending = commit;
    waapi.animate(grid, {
      opacity: 0,
      duration: 130,
      ease: "ease-out",
      onComplete: () => {
        const run = pending;
        pending = null;
        run();
        waapi.animate(grid, {
          opacity: [0, 1],
          duration: 320,
          ease: "ease-out",
          onComplete: () => { if (!pending) grid.style.opacity = ""; }
        });
      }
    });
  };
}

// ----------------------------------------------------------------------------
// 12b. FILTER PILLS — the dark "active" pill slides between categories
// ----------------------------------------------------------------------------
function initFilterGlider({ animate, utils }) {
  const box = document.getElementById("category-filters-container");
  if (!box) return;
  const glider = document.createElement("span");
  glider.className = "ax-glider";
  glider.setAttribute("aria-hidden", "true");
  box.prepend(glider);
  root.classList.add("ax-has-glider");

  let first = true;
  const move = () => {
    const active = box.querySelector(".filter-pill.active:not([hidden])");
    if (!active) { glider.style.opacity = "0"; return; }
    glider.style.opacity = "1";
    const to = { x: active.offsetLeft, y: active.offsetTop, width: active.offsetWidth, height: active.offsetHeight };
    if (first || reduceMotion) { utils.set(glider, to); first = false; return; }
    animate(glider, { ...to, duration: 380, ease: "out(4)" });
  };

  new MutationObserver(move).observe(box, { attributes: true, subtree: true, attributeFilter: ["class", "hidden"] });
  window.addEventListener("resize", () => { first = true; move(); });
  move();
}

// ----------------------------------------------------------------------------
// 12c. VIDEO CARDS — 3D tilt + moving shine, and a live timecode on hover
// ----------------------------------------------------------------------------
const VIDEO_CARD = ".bento-card[data-video-id], .bento-card[data-group-id]";

function parseDuration(txt) {
  const parts = (txt || "").trim().split(":").map(Number);
  if (!parts.length || parts.some(n => Number.isNaN(n))) return 0;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}
const fmt = sec => {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
};

function initCardTilt() {
  if (!finePointer || reduceMotion) return;
  let card = null;
  let rx = 0, ry = 0, trx = 0, try_ = 0, raf = null;
  const leaving = new Set();

  const frame = () => {
    rx += (trx - rx) * 0.14;
    ry += (try_ - ry) * 0.14;
    if (card) card.style.transform = `perspective(1000px) translateY(-4px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
    const settled = Math.abs(trx - rx) < 0.02 && Math.abs(try_ - ry) < 0.02;
    raf = settled ? null : requestAnimationFrame(frame);
  };

  const release = el => {
    el.classList.remove("ax-tilting");
    el.style.transition = "transform 0.6s cubic-bezier(0.16, 1, 0.3, 1)";
    el.style.transform = "";
    leaving.add(el);
    setTimeout(() => { if (leaving.delete(el)) el.style.transition = ""; }, 650);
  };

  document.addEventListener("pointermove", e => {
    if (e.pointerType !== "mouse") return;
    const hit = root.classList.contains("ax-dragging") ? null : e.target.closest?.(VIDEO_CARD);
    if (hit !== card) {
      if (card) release(card);
      card = hit;
      rx = ry = 0;
      if (card) {
        leaving.delete(card);
        card.style.transition = "box-shadow 0.28s ease";
        card.classList.add("ax-tilting");
        if (!card.querySelector(":scope > .ax-shine")) {
          const shine = document.createElement("span");
          shine.className = "ax-shine";
          shine.setAttribute("aria-hidden", "true");
          card.appendChild(shine);
        }
      }
    }
    if (!card) return;
    const r = card.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width;
    const py = (e.clientY - r.top) / r.height;
    try_ = (px - 0.5) * 9;
    trx = -(py - 0.5) * 7;
    card.style.setProperty("--mx", `${(px * 100).toFixed(1)}%`);
    card.style.setProperty("--my", `${(py * 100).toFixed(1)}%`);
    if (!raf) raf = requestAnimationFrame(frame);
  }, { passive: true });

  document.documentElement.addEventListener("mouseleave", () => {
    if (card) release(card);
    card = null;
  });
}

function initHoverTimecode() {
  if (!finePointer || reduceMotion) return;
  let current = null;
  let raf = null;

  const stop = () => {
    if (!current) return;
    current.box.classList.remove("ax-playing");
    current = null;
    if (raf) cancelAnimationFrame(raf);
    raf = null;
  };

  const tick = now => {
    if (!current) return;
    const total = parseDuration(current.dur?.textContent) || 30;
    const t = ((now - current.start) / 1000) % total;
    current.live.textContent = fmt(t);
    current.bar.style.transform = `scaleX(${(t / total).toFixed(4)})`;
    raf = requestAnimationFrame(tick);
  };

  // Switching to another video in the series starts its timecode from zero
  document.addEventListener("series:cut", e => {
    if (current?.box === e.detail.box) current.start = performance.now();
  });

  document.addEventListener("mouseover", e => {
    const card = e.target.closest?.(VIDEO_CARD);
    if (card === current?.card) return;
    stop();
    if (!card) return;
    const thumb = card.querySelector(".video-card-thumb");
    const box = thumb?.parentElement;
    if (!box) return;
    let live = box.querySelector(":scope > .ax-live");
    let bar = box.querySelector(":scope > .ax-progress");
    if (!live) {
      live = document.createElement("span");
      live.className = "ax-live";
      live.setAttribute("aria-hidden", "true");
      bar = document.createElement("span");
      bar.className = "ax-progress";
      bar.setAttribute("aria-hidden", "true");
      box.append(live, bar);
    }
    current = { card, box, live, bar, dur: box.querySelector(".ax-duration"), start: performance.now() };
    box.classList.add("ax-playing");
    raf = requestAnimationFrame(tick);
  });
}

// ----------------------------------------------------------------------------
// 13. LOGO "M" — draws itself on load, morphs into ▶ on hover
// ----------------------------------------------------------------------------
// Same 5-point structure for both, so anime.js can tween every coordinate
const LOGO_M = "M4 19L4 5L12 14L20 5L20 19";
const LOGO_PLAY = "M7 19L7 5L13 8.5L19 12L7 19";

function initLogo({ animate, svg }) {
  const path = document.querySelector('header a[title="Mina Magdy"] svg path');
  if (!path) return;
  path.setAttribute("d", LOGO_M);
  const link = path.closest("a");

  if (!reduceMotion) {
    const [drawable] = svg.createDrawable(path);
    animate(drawable, {
      draw: ["0 0", "0 1"],
      duration: 1100,
      delay: 250,
      ease: "inOut(3)",
      onComplete: () => {
        // Hand the path back to plain strokes so the morph isn't dashed
        path.style.strokeDasharray = "";
        path.style.strokeDashoffset = "";
        path.removeAttribute("stroke-dasharray");
        path.removeAttribute("stroke-dashoffset");
      }
    });
  }

  if (!finePointer) return;
  const to = (d, on) => {
    link.classList.toggle("ax-logo-play", on); // colour fades via CSS
    animate(path, { d, duration: 380, ease: "inOut(3)" });
  };
  link.addEventListener("mouseenter", () => to(LOGO_PLAY, true));
  link.addEventListener("mouseleave", () => to(LOGO_M, false));
}

// ----------------------------------------------------------------------------
// 14. THEATER — the card's cover grows into the player, and shrinks back
//     Runs through anime.js' WAAPI layer with plain `transform` strings, so the
//     movement happens on the compositor and a loading video can't make it stutter.
// ----------------------------------------------------------------------------
const MORPH_EASE = "cubic-bezier(0.32, 0.72, 0, 1)";
const OPEN_MS = 560;
const CLOSE_MS = 460;
const STAGE_RADIUS = 16;

function initTheaterMorph({ waapi }) {
  const modal = document.getElementById("theater-modal");
  const content = document.getElementById("theater-content");
  if (!modal || !content || reduceMotion) return;

  let flight = null;    // { ghost, shade, target, anims } while something is moving
  let hiddenBox = null; // the card's media box, empty while its cover is in the player

  const restoreCard = () => {
    if (hiddenBox) hiddenBox.style.visibility = "";
    hiddenBox = null;
  };
  const endFlight = () => {
    if (!flight) return;
    flight.anims.forEach(a => a.cancel());
    flight.ghost.remove();
    flight = null;
  };

  // The part of the page where the cover could be seen (carousel clips its slides)
  const onScreen = (thumb, r) => {
    const clip = thumb.closest(".carousel-stage")?.getBoundingClientRect();
    const left = Math.max(0, clip?.left ?? 0);
    const right = Math.min(window.innerWidth, clip?.right ?? window.innerWidth);
    const w = Math.min(r.right, right) - Math.max(r.left, left);
    const h = Math.min(r.bottom, window.innerHeight) - Math.max(r.top, 0);
    return r.width > 0 && w > r.width * 0.6 && h > r.height * 0.25;
  };

  // Where the ghost (laid out at the player's size) has to sit to look like the card
  const cardPose = (thumb, box, t) => {
    const iw = thumb.naturalWidth || t.width;
    const ih = thumb.naturalHeight || t.height;
    const zoom = Math.max(1, thumb.getBoundingClientRect().width / box.width); // slow hover zoom
    const inCard = Math.max(box.width / iw, box.height / ih) * zoom;
    const inStage = Math.max(t.width / iw, t.height / ih);
    const s = Math.max(inCard / inStage, box.width / t.width, box.height / t.height);
    const cropX = Math.max(0, (t.width - box.width / s) / 2);
    const cropY = Math.max(0, (t.height - box.height / s) / 2);
    const dx = box.left + box.width / 2 - (t.left + t.width / 2);
    const dy = box.top + box.height / 2 - (t.top + t.height / 2);
    return {
      transform: `translate3d(${dx}px, ${dy}px, 0) scale(${s})`,
      clipPath: `inset(${cropY}px ${cropX}px ${cropY}px ${cropX}px round ${STAGE_RADIUS / s}px)`
    };
  };
  const REST = {
    transform: "translate3d(0px, 0px, 0) scale(1)",
    clipPath: `inset(0px 0px 0px 0px round ${STAGE_RADIUS}px)`
  };

  const makeGhost = (src, t) => {
    const ghost = document.createElement("div");
    ghost.className = "ax-ghost";
    ghost.setAttribute("aria-hidden", "true");
    Object.assign(ghost.style, { left: `${t.left}px`, top: `${t.top}px`, width: `${t.width}px`, height: `${t.height}px` });
    const img = document.createElement("img");
    img.decoding = "sync";
    img.alt = "";
    img.src = src;
    const shade = document.createElement("span"); // the card's own dark gradient
    ghost.append(img, shade);
    document.body.appendChild(ghost);
    return { ghost, shade };
  };

  const fly = (parts, target, from, to, shade, duration, onComplete) => {
    Object.assign(parts.ghost.style, from);
    const opts = { duration, ease: MORPH_EASE };
    flight = { ...parts, target, anims: [] };
    flight.anims.push(
      waapi.animate(parts.ghost, { transform: [from.transform, to.transform], ...opts, onComplete }),
      waapi.animate(parts.ghost, { clipPath: [from.clipPath, to.clipPath], ...opts }),
      waapi.animate(parts.shade, { opacity: shade, ...opts })
    );
  };

  hooks.theaterOpen = thumb => {
    endFlight();
    restoreCard();
    const stage = content.querySelector(".theater-embed-stage");
    const boxEl = thumb?.parentElement;
    modal.classList.remove("ax-morph");
    if (!stage || !boxEl) return;
    const box = boxEl.getBoundingClientRect();
    if (!onScreen(thumb, box)) return;

    modal.classList.add("ax-morph"); // the dialog only fades, so the player's spot is final
    const target = stage.getBoundingClientRect();
    if (!target.width || !target.height) return;

    const parts = makeGhost(thumb.currentSrc || thumb.src, target);
    boxEl.style.visibility = "hidden";
    hiddenBox = boxEl;
    stage.style.opacity = "0";
    fly(parts, target, cardPose(thumb, box, target), REST, [1, 0], OPEN_MS, () => {
      stage.style.opacity = "";
      // Leave the ghost up one more frame so the swap to the real player is invisible
      requestAnimationFrame(() => requestAnimationFrame(endFlight));
    });
  };

  // Returns how long the close takes, or 0 to let the plain fade run
  hooks.theaterClose = thumb => {
    const stage = content.querySelector(".theater-embed-stage");
    const boxEl = thumb?.parentElement;
    const box = boxEl?.getBoundingClientRect();
    // Closed mid-opening: carry on from wherever the cover is right now
    let from = REST;
    let target = flight?.target;
    if (flight) {
      const cs = getComputedStyle(flight.ghost);
      from = { transform: cs.transform, clipPath: cs.clipPath };
    } else if (stage) {
      target = stage.getBoundingClientRect();
    }
    endFlight();
    restoreCard();
    if (!stage || !target || !box || !onScreen(thumb, box)) return 0;

    modal.classList.add("ax-morph");
    const parts = makeGhost(thumb.currentSrc || thumb.src, target);
    stage.style.opacity = "0";
    boxEl.style.visibility = "hidden";
    hiddenBox = boxEl;
    fly(parts, target, from, cardPose(thumb, box, target), [0, 1], CLOSE_MS, () => {
      restoreCard();
      requestAnimationFrame(endFlight);
    });
    return CLOSE_MS + 20;
  };
}

// ----------------------------------------------------------------------------
// 15. CAROUSEL — drag with the mouse, throw it, land on a card
//     (touch keeps the native-feeling swipe in app.js)
// ----------------------------------------------------------------------------
function initCarouselDrag({ createDraggable, eases }) {
  if (!finePointer || reduceMotion) return;
  let drag = null;
  let info = null;
  let downX = 0;
  let moved = false;

  const setup = () => {
    info = hooks.carouselInfo?.();
    if (!info?.step) return false;
    const { track } = info;
    track.classList.add("ax-drag-track");
    track.style.transition = "none";
    drag = createDraggable(track, {
      x: { snap: () => hooks.carouselInfo().step },
      y: false,
      container: () => {
        const i = hooks.carouselInfo();
        return [0, 0, 0, -i.step * i.maxIndex];
      },
      containerFriction: 0.7,
      velocityMultiplier: 1.2,
      releaseStiffness: 110,
      releaseDamping: 22,
      dragThreshold: { mouse: 6, touch: 9 },
      cursor: false, // the site draws its own
      onDrag: () => root.classList.add("ax-dragging"),
      onRelease: d => {
        root.classList.remove("ax-dragging");
        const now = hooks.carouselInfo();
        now.onIndex(Math.min(now.maxIndex, Math.max(0, Math.round(-d.destX / now.step))));
      }
    });
    drag.setX(-info.index * info.step, true);
    return true;
  };

  // Arrows, dots and window resizes come through here
  hooks.carouselGoTo = (x, smooth) => {
    if (!drag && !setup()) {
      const track = document.getElementById("featured-videos-grid");
      if (track) track.style.transform = `translateX(${x}px)`;
      return;
    }
    drag.stop();
    drag.refresh();
    if (!smooth) { drag.setX(x, true); return; }
    // Same engine the release throw uses, so grabbing mid-glide just takes over
    drag.destX = x;
    drag.snapped[0] = x;
    drag.animate.translateX(x, 620, eases.out(4));
  };

  const stage = document.querySelector(".carousel-stage");
  if (!stage) { delete hooks.carouselGoTo; return; }
  // A real drag must not open the card it started on; a slightly shaky click still should
  window.addEventListener("pointerdown", e => { downX = e.clientX; moved = false; }, true);
  window.addEventListener("pointermove", e => { if (e.buttons && Math.abs(e.clientX - downX) > 6) moved = true; }, true);
  stage.addEventListener("click", e => {
    if (!moved || !e.detail) return; // e.detail is 0 for keyboard activation
    moved = false;
    e.preventDefault();
    e.stopPropagation();
  }, true);
  stage.addEventListener("dragstart", e => e.preventDefault());
  setup(); // cards may already be there; otherwise the first carouselGoTo does it
}

// ----------------------------------------------------------------------------
// 16. SERIES SWITCH (01 / 02 / 03) — wipe cut from the side you clicked
// ----------------------------------------------------------------------------
function initSeriesWipe({ waapi }) {
  if (reduceMotion) return;
  const running = new WeakMap(); // thumb → finish() of a wipe still on screen

  hooks.swapThumb = (thumb, url, dir) => {
    running.get(thumb)?.();
    const box = thumb.parentElement;
    const next = new Image();
    next.alt = "";
    next.src = url;
    let layer = null;
    let edge = null;
    let done = false;

    const finish = () => {
      if (done) return;
      done = true;
      running.delete(thumb);
      thumb.src = url;
      // Drop the wipe layer only once the real cover has the new picture ready
      const clean = () => { layer?.remove(); edge?.remove(); };
      thumb.decode ? thumb.decode().then(clean, clean) : clean();
    };
    running.set(thumb, finish);

    const start = () => {
      if (done) return;
      layer = document.createElement("span");
      layer.className = "ax-cut";
      layer.style.opacity = getComputedStyle(thumb).opacity;
      next.style.transform = getComputedStyle(thumb).transform; // match the hover zoom
      layer.append(next);
      edge = document.createElement("span");
      edge.className = "ax-cut-edge";
      thumb.after(layer, edge);

      const w = box.clientWidth;
      const opts = { duration: 480, ease: "cubic-bezier(0.65, 0, 0.2, 1)" };
      const hiddenSide = dir > 0 ? "inset(0% 0% 0% 100%)" : "inset(0% 100% 0% 0%)";
      waapi.animate(layer, { clipPath: [hiddenSide, "inset(0% 0% 0% 0%)"], ...opts, onComplete: finish });
      waapi.animate(edge, {
        transform: dir > 0
          ? [`translate3d(${w}px, 0, 0)`, "translate3d(-4px, 0, 0)"]
          : ["translate3d(-4px, 0, 0)", `translate3d(${w}px, 0, 0)`],
        ...opts
      });
      document.dispatchEvent(new CustomEvent("series:cut", { detail: { box } }));
    };

    // Covers are preloaded on hover, so this is normally instant
    Promise.race([
      next.decode().catch(() => { finish(); }),
      new Promise(r => setTimeout(r, 1500))
    ]).then(start);
  };

  hooks.swapText = (el, text, dir) => {
    el.dataset.nextText = text;
    waapi.animate(el, {
      opacity: [1, 0],
      transform: ["translate3d(0px, 0, 0)", `translate3d(${-12 * dir}px, 0, 0)`],
      duration: 130,
      ease: "ease-in",
      onComplete: () => {
        el.textContent = el.dataset.nextText;
        waapi.animate(el, {
          opacity: [0, 1],
          transform: [`translate3d(${22 * dir}px, 0, 0)`, "translate3d(0px, 0, 0)"],
          duration: 380,
          ease: MORPH_EASE,
          onComplete: () => { el.style.opacity = ""; el.style.transform = ""; }
        });
      }
    });
  };
}

// ----------------------------------------------------------------------------
// 17. "HOW I WORK" — clips land on their tracks like a live edit
// ----------------------------------------------------------------------------
function initLiveEdit({ animate }) {
  const panel = document.getElementById("work-timeline");
  if (!panel || reduceMotion) return;
  panel.classList.add("ax-build");

  document.addEventListener("timeline:clip", e => {
    const { clip, placed } = e.detail;
    // Picture drops in from above, sound slides up from below
    const from = /tl-clip-(audio|sfx|music)/.test(clip.className) ? 26 : -30;
    if (placed) {
      clip.classList.remove("ax-landed");
      animate(clip, {
        y: [from, 0],
        scale: [1.06, 1],
        opacity: [0, 1],
        duration: 460,
        ease: "out(4)",
        onComplete: () => {
          clip.style.transform = "";
          clip.style.opacity = "";
          if (clip.classList.contains("is-placed")) clip.classList.add("ax-landed");
        }
      });
    } else {
      clip.classList.remove("ax-landed");
      animate(clip, {
        y: from * 0.6,
        opacity: 0,
        duration: 240,
        ease: "in(2)",
        onComplete: () => { clip.style.transform = ""; clip.style.opacity = ""; }
      });
    }
  });
}

// ----------------------------------------------------------------------------
async function boot() {
  let anime;
  try {
    anime = await import(ANIME_URL);
  } catch (err) {
    root.classList.remove("ax-pending", "ax-intro"); // CDN blocked: fall back to the CSS-only page
    return;
  }
  const run = fn => { try { fn(anime); } catch (err) { console.warn("[motion]", err); } };

  // First visit only: the film-leader countdown plays before the hero animates in
  if (root.classList.contains("ax-intro")) {
    try { await runIntro(anime); } catch (err) { root.classList.remove("ax-intro"); }
  }
  run(initLogo);
  run(initHeroLetters);
  run(initScrambleRotator);
  run(initCountUp);
  run(initPlayMorph);
  run(initScrollPath);
  run(initLowerThirds);
  run(initPageWipe);
  run(initWaveform);
  run(initGallerySwap);
  run(initFilterGlider);
  run(initCardTilt);
  run(initHoverTimecode);
  run(initTheaterMorph);
  run(initCarouselDrag);
  run(initSeriesWipe);
  run(initLiveEdit);
  run(initDrawnLines);
  run(initDotGrid);
  run(initSpringPills);
}

boot();
