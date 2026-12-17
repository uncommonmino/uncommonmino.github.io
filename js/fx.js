/**
 * Visual extras: theme toggle, stat count-up, Premiere-style "How I Work"
 * timeline with a scroll-driven playhead, and the orange play cursor.
 * Standalone module, so app.js stays focused on video data.
 */

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

// ============================================================================
// 1. LIGHT / DARK THEME
// ============================================================================
const THEME_KEY = "mina_theme";

function applyTheme(isDark) {
  document.documentElement.classList.toggle("dark", isDark);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", isDark ? "#0E0E10" : "#EB7A25");
  document.querySelectorAll("[data-theme-toggle]").forEach(btn => {
    btn.setAttribute("aria-pressed", isDark ? "true" : "false");
    btn.setAttribute("aria-label", isDark ? "Switch to light mode" : "Switch to dark mode");
  });
}

function initThemeToggle() {
  applyTheme(document.documentElement.classList.contains("dark"));

  document.querySelectorAll("[data-theme-toggle]").forEach(btn => {
    btn.addEventListener("click", () => {
      const next = !document.documentElement.classList.contains("dark");
      document.documentElement.classList.add("theme-anim");
      applyTheme(next);
      try { localStorage.setItem(THEME_KEY, next ? "dark" : "light"); } catch (e) {}
      setTimeout(() => document.documentElement.classList.remove("theme-anim"), 450);
    });
  });

  // Follow the OS setting until the visitor picks a theme themselves
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  media.addEventListener?.("change", e => {
    let saved = null;
    try { saved = localStorage.getItem(THEME_KEY); } catch (err) {}
    if (!saved) applyTheme(e.matches);
  });
}

// ============================================================================
// 2. STAT COUNT-UP — now lives in motion.js (anime.js). If that module can't
//    load, the numbers simply keep their final values from the HTML.
// ============================================================================

// ============================================================================
// 3. "HOW I WORK" — PREMIERE TIMELINE
// ============================================================================
const WORK_STEPS = {
  1: {
    title: "01 Discovery & Creative Brief",
    text: "In the first stage, we dive deep into your raw footage, target audience psychology, pacing benchmarks, and target platforms to build a bulletproof narrative structure.",
    tags: ["Hook Strategy", "Audience Psychology", "Pacing Benchmarks"]
  },
  2: {
    title: "02 Assembly & Story Structure",
    text: "We construct the narrative backbone: selecting prime takes, crafting the rough cut timeline, eliminating filler, and locking the emotional rhythm and pacing before adding motion or audio effects.",
    tags: ["A-Roll Selects", "Narrative Pacing", "Rough Cut Timeline"]
  },
  3: {
    title: "03 Dynamic Sound Design & Foley",
    text: "Video is 50% sound. We build high-impact audio layers featuring crisp dialogue leveling, bespoke sound effects (whooshes, risers, textures), and precision musical beat synchronization.",
    tags: ["Dialogue Leveling", "Bespoke Foley & SFX", "Beat Synchronization"]
  },
  4: {
    title: "04 Color Grading & Motion Design",
    text: "Elevating visual production value: custom color grading, contrast balancing, animated kinetic typography, modern lower thirds, and seamless motion graphics inside After Effects.",
    tags: ["Cinematic Color LUTs", "Kinetic Typography", "After Effects VFX"]
  },
  5: {
    title: "05 Polish, Revisions & Multi-Format Delivery",
    text: "Frame-accurate revisions, client review cycles via Frame.io, and optimized exports for 16:9 YouTube 4K master files, 9:16 high-retention social reels, and full master project archives.",
    tags: ["Frame.io Review", "4K YouTube 16:9", "High-Retention 9:16"]
  }
};

const STEP_COUNT = 5;
const SEQUENCE_SECONDS = 30;
const FPS = 25;

function initWorkTimeline() {
  const card = document.getElementById("how-i-work");
  const panel = document.getElementById("work-timeline");
  const playhead = document.getElementById("tl-playhead");
  const timecode = document.getElementById("tl-timecode");
  const titleEl = document.getElementById("step-display-title");
  const textEl = document.getElementById("step-display-text");
  const tagsEl = document.getElementById("step-deliverables-container");
  if (!card || !panel || !playhead || !titleEl || !textEl) return;

  const markers = Array.from(panel.querySelectorAll(".tl-marker"));
  const clips = Array.from(panel.querySelectorAll(".tl-clip"));

  // A clip is "placed" once the playhead has reached its in-point. motion.js
  // listens and drops it onto (or lifts it off) its track.
  const clipStarts = clips.map(c => (parseFloat(c.style.left) || 0) / 100 + 0.004);
  function updateClips(p) {
    clips.forEach((clip, i) => {
      const placed = p >= clipStarts[i];
      if (placed === clip.classList.contains("is-placed")) return;
      clip.classList.toggle("is-placed", placed);
      document.dispatchEvent(new CustomEvent("timeline:clip", { detail: { clip, placed } }));
    });
  }

  let activeStep = 1;
  let shown = 0;        // playhead position actually drawn (0..1)
  let target = 0;       // position the playhead is gliding to
  let velocity = 0;     // spring velocity, so the playhead overshoots and settles
  let manualUntil = 0;  // after a marker click, ignore scroll briefly
  let rafId = null;
  let swapTimer = null;

  function renderStep(step) {
    if (step === activeStep && titleEl.dataset.ready) return;
    activeStep = step;
    titleEl.dataset.ready = "1";
    panel.dataset.step = String(step);

    markers.forEach(m => {
      const on = Number(m.dataset.step) === step;
      m.classList.toggle("active", on);
      m.setAttribute("aria-pressed", on ? "true" : "false");
    });
    clips.forEach(c => {
      const s = Number(c.dataset.step);
      c.classList.toggle("is-ghost", s > step);
      c.classList.toggle("is-live", s === step);
    });

    const data = WORK_STEPS[step];
    titleEl.style.opacity = "0";
    textEl.style.opacity = "0";
    if (tagsEl) tagsEl.style.opacity = "0";
    clearTimeout(swapTimer);
    swapTimer = setTimeout(() => {
      titleEl.textContent = data.title;
      textEl.textContent = data.text;
      if (tagsEl) {
        tagsEl.innerHTML = data.tags.map(tag => `
          <span class="deliverable-tag px-2.5 py-1 rounded-lg bg-neutral-100 text-neutral-600 text-xs font-medium border border-neutral-200/60 inline-flex items-center gap-1.5">
            <span class="w-1.5 h-1.5 rounded-full bg-[#EB7A25]"></span>
            ${tag}
          </span>`).join("");
      }
      titleEl.style.opacity = "1";
      textEl.style.opacity = "1";
      if (tagsEl) tagsEl.style.opacity = "1";
    }, 150);
  }

  function formatTimecode(p) {
    const totalFrames = Math.round(p * SEQUENCE_SECONDS * FPS);
    const f = totalFrames % FPS;
    const sec = Math.floor(totalFrames / FPS);
    const pad = n => String(n).padStart(2, "0");
    return `00:00:${pad(sec)}:${pad(f)}`;
  }

  function draw(p) {
    playhead.style.left = `${(p * 100).toFixed(3)}%`;
    if (timecode) timecode.textContent = formatTimecode(p);
    updateClips(p);
    const step = Math.min(STEP_COUNT, Math.max(1, Math.floor(p * STEP_COUNT) + 1));
    if (step !== activeStep) {
      renderStep(step);
      // A small "snap" jolt each time the playhead crosses into a new step
      playhead.classList.remove("is-snap");
      void playhead.offsetWidth;
      playhead.classList.add("is-snap");
    }
  }

  // Damped spring: pulls toward the target, overshoots a touch, then settles
  const STIFFNESS = 0.06;
  const DAMPING = 0.78;
  function animate() {
    const diff = target - shown;
    if (reduceMotion.matches || (Math.abs(diff) < 0.0004 && Math.abs(velocity) < 0.0004)) {
      shown = target;
      velocity = 0;
    } else {
      velocity = (velocity + diff * STIFFNESS) * DAMPING;
      shown += velocity;
    }
    draw(Math.max(0, Math.min(0.999, shown)));
    rafId = shown === target ? null : requestAnimationFrame(animate);
  }

  function glideTo(p) {
    target = Math.max(0, Math.min(0.999, p));
    if (!rafId) rafId = requestAnimationFrame(animate);
  }

  // Scroll → playhead: starts as the card rises into view, ends near the top
  function progressFromScroll() {
    const rect = card.getBoundingClientRect();
    const vh = window.innerHeight || 800;
    const startY = vh * 0.85;
    const distance = rect.height + vh * 0.35;
    return (startY - rect.top) / distance;
  }

  function onScroll() {
    if (performance.now() < manualUntil) return;
    glideTo(progressFromScroll());
  }

  markers.forEach(m => {
    m.addEventListener("click", () => {
      const step = Number(m.dataset.step);
      manualUntil = performance.now() + 1200;
      glideTo((step - 1) / STEP_COUNT + 0.1);
    });
  });

  // Clicking empty timeline space scrubs the playhead there
  const area = panel.querySelector(".tl-tracks");
  area?.addEventListener("click", e => {
    const r = area.getBoundingClientRect();
    manualUntil = performance.now() + 1200;
    glideTo((e.clientX - r.left) / r.width);
  });

  renderStep(1);
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll);
  onScroll();
}

// ============================================================================
// 4. ORANGE PLAY CURSOR (mouse / trackpad only)
// ============================================================================
const PLAY_TARGETS = ".thumbnail-stage-wrapper, [data-cursor='play'], .gallery-thumb";
const HOVER_TARGETS = "a, button, [role='button'], .step-tab, .tool-pill, input, select, textarea, label";

function initCursor() {
  if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
  if (reduceMotion.matches) return;

  const ring = document.createElement("div");
  ring.className = "fx-cursor";
  ring.setAttribute("aria-hidden", "true");
  ring.innerHTML = `<span class="fx-cursor-label"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>Play</span>`;
  const dot = document.createElement("div");
  dot.className = "fx-cursor-dot";
  dot.setAttribute("aria-hidden", "true");
  // A short comet tail behind the dot, only visible while the mouse moves fast
  const TRAIL = 7;
  const trail = Array.from({ length: TRAIL }, (_, i) => {
    const t = document.createElement("div");
    t.className = "fx-cursor-trail";
    t.setAttribute("aria-hidden", "true");
    t.style.setProperty("--i", String(i));
    return t;
  });
  document.body.append(...trail, ring, dot);
  document.documentElement.classList.add("has-fx-cursor");

  let x = -100, y = -100, rx = -100, ry = -100;
  let visible = false;
  const tp = trail.map(() => ({ x: -100, y: -100 }));
  let speed = 0;
  let lastX = x, lastY = y;

  const hide = () => {
    visible = false;
    ring.classList.remove("is-down");
    document.documentElement.classList.remove("fx-cursor-on");
  };
  // Embedded players (Drive/YouTube iframes) keep the mouse to themselves and show
  // their own cursor, so ours steps aside instead of freezing at the player's edge
  const isPlayer = el => el instanceof HTMLIFrameElement;
  let frameCount = 0;

  const loop = () => {
    // A player can also open under a mouse that isn't moving (no event fires then)
    // and a dialog can cover a card, so re-check what is really below the cursor
    if (visible && ++frameCount % 10 === 0) {
      const under = document.elementFromPoint(x, y);
      if (isPlayer(under)) hide(); else updateState(under);
    }

    rx += (x - rx) * 0.2;
    ry += (y - ry) * 0.2;
    ring.style.transform = `translate3d(${rx}px, ${ry}px, 0)`;
    dot.style.transform = `translate3d(${x}px, ${y}px, 0)`;

    // Each trail dot chases the one ahead of it; fade with mouse speed
    speed += (Math.hypot(x - lastX, y - lastY) - speed) * 0.25;
    lastX = x; lastY = y;
    const strength = Math.min(1, speed / 28);
    tp.forEach((p, i) => {
      const lead = i === 0 ? { x, y } : tp[i - 1];
      p.x += (lead.x - p.x) * 0.45;
      p.y += (lead.y - p.y) * 0.45;
      const el = trail[i];
      el.style.transform = `translate3d(${p.x}px, ${p.y}px, 0) scale(${1 - i / TRAIL})`;
      el.style.opacity = String(strength * (1 - i / TRAIL) * 0.55);
    });
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);

  const updateState = el => {
    const onPlay = !!el?.closest(PLAY_TARGETS);
    const onHover = !onPlay && !!el?.closest(HOVER_TARGETS);
    ring.classList.toggle("is-play", onPlay);
    ring.classList.toggle("is-hover", onHover);
    dot.classList.toggle("is-hidden", onPlay);
  };

  document.addEventListener("pointermove", e => {
    if (e.pointerType !== "mouse") return;
    x = e.clientX; y = e.clientY;
    if (isPlayer(e.target)) { hide(); return; }
    if (!visible) {
      visible = true;
      rx = x; ry = y;
      lastX = x; lastY = y;
      tp.forEach(p => { p.x = x; p.y = y; });
      document.documentElement.classList.add("fx-cursor-on");
    }
    updateState(e.target instanceof Element ? e.target : null);
  }, { passive: true });

  // Content moves under a still mouse while scrolling: re-check what's below it
  window.addEventListener("scroll", () => {
    if (visible) updateState(document.elementFromPoint(x, y));
  }, { passive: true });

  document.addEventListener("pointerdown", () => ring.classList.add("is-down"));
  document.addEventListener("pointerup", () => ring.classList.remove("is-down"));
  document.documentElement.addEventListener("mouseleave", hide);
}

// ============================================================================
// 5. MAGNETIC BUTTONS — pulled gently toward the mouse
// ============================================================================
function initMagnetic() {
  if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
  if (reduceMotion.matches) return;

  document.querySelectorAll("[data-magnetic]").forEach(el => {
    const STRENGTH = 0.32;   // how far it follows (share of the mouse offset)
    const RANGE = 60;        // px outside the button where the pull starts
    const MAX_X = 12;        // px — furthest it can travel
    const MAX_Y = 8;
    let raf = null;

    const reset = () => {
      el.classList.remove("is-magnetized");
      el.style.transform = "";
    };

    const onMove = e => {
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      const inside = Math.abs(dx) < r.width / 2 + RANGE && Math.abs(dy) < r.height / 2 + RANGE;
      if (raf) cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        if (!inside) return reset();
        el.classList.add("is-magnetized");
        // Capped so it never slides over the buttons next to it
        const mx = Math.max(-MAX_X, Math.min(MAX_X, dx * STRENGTH));
        const my = Math.max(-MAX_Y, Math.min(MAX_Y, dy * STRENGTH));
        el.style.transform = `translate3d(${mx}px, ${my}px, 0)`;
      });
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    el.addEventListener("pointerleave", () => setTimeout(reset, 40));
    window.addEventListener("scroll", reset, { passive: true });
  });
}

// ============================================================================
// 6. SCROLL PROGRESS — a thin orange "render bar" + running timecode
// ============================================================================
function initScrollProgress() {
  const bar = document.createElement("div");
  bar.className = "scroll-render";
  bar.setAttribute("aria-hidden", "true");
  bar.innerHTML = `<span class="scroll-render-fill"></span><span class="scroll-render-tc">00:00:00:00</span>`;
  document.body.appendChild(bar);

  const fill = bar.querySelector(".scroll-render-fill");
  const tc = bar.querySelector(".scroll-render-tc");
  const pad = n => String(n).padStart(2, "0");
  let ticking = false;

  const update = () => {
    ticking = false;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const p = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
    fill.style.transform = `scaleX(${p})`;
    // One full page = a 60-second sequence at 25 fps
    const frames = Math.round(p * 60 * 25);
    tc.textContent = `00:00:${pad(Math.floor(frames / 25))}:${pad(frames % 25)}`;
    tc.style.left = `${p * 100}%`;
    bar.classList.toggle("is-active", window.scrollY > 40);
    bar.classList.toggle("is-done", p > 0.995);
  };

  window.addEventListener("scroll", () => {
    if (!ticking) { ticking = true; requestAnimationFrame(update); }
  }, { passive: true });
  window.addEventListener("resize", update);
  update();
}

// ============================================================================
// 7. FLOATING WHATSAPP (mobile) — appears once the hero is scrolled past
// ============================================================================
const WHATSAPP_URL = "https://wa.me/201007268003";

function initFloatingWhatsApp() {
  const fab = document.createElement("a");
  fab.className = "wa-fab";
  fab.href = WHATSAPP_URL;
  fab.target = "_blank";
  fab.rel = "noopener noreferrer";
  fab.setAttribute("aria-label", "Message me on WhatsApp");
  fab.innerHTML = `
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2zm5.8 14.02c-.24.68-1.42 1.3-1.96 1.38-.5.08-1.14.11-1.84-.12-.42-.13-.97-.31-1.66-.61-2.92-1.26-4.83-4.2-4.98-4.4-.15-.19-1.19-1.58-1.19-3.01 0-1.43.75-2.14 1.02-2.43.27-.29.58-.36.78-.36l.56.01c.18.01.42-.07.65.5.24.58.82 2.01.89 2.16.07.15.12.32.02.51-.1.19-.15.31-.29.48l-.44.51c-.15.15-.3.31-.13.6.17.29.75 1.24 1.62 2.01 1.11.99 2.05 1.3 2.34 1.44.29.15.46.12.63-.07.17-.19.73-.85.92-1.14.19-.29.39-.24.65-.15.27.1 1.7.8 1.99.95.29.15.48.22.56.34.07.12.07.7-.17 1.38z"/></svg>
    <span class="wa-fab-label">Let’s talk</span>`;
  document.body.appendChild(fab);

  // Hide it while the page's own contact section is on screen (no double CTA)
  const hero = document.querySelector("main section");
  const contact = document.getElementById("contact");
  let pastHero = false;
  let contactVisible = false;
  const sync = () => fab.classList.toggle("is-visible", pastHero && !contactVisible);

  if (typeof IntersectionObserver === "undefined") {
    pastHero = true; sync(); return;
  }
  if (hero) {
    new IntersectionObserver(([entry]) => {
      pastHero = !entry.isIntersecting && entry.boundingClientRect.top < 0;
      sync();
    }).observe(hero);
  } else {
    pastHero = true;
  }
  if (contact) {
    new IntersectionObserver(([entry]) => {
      contactVisible = entry.isIntersecting;
      sync();
    }, { threshold: 0.25 }).observe(contact);
  }
  sync();
}

// ============================================================================
initThemeToggle();
initMagnetic();
initScrollProgress();
initFloatingWhatsApp();
initWorkTimeline();
initCursor();
