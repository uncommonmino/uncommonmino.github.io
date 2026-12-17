/**
 * Main Frontend Application Controller for Landing Page & Video Gallery
 * Features Native Client Series Bento Card Grouping & Theater Modal Playlist
 */

import { 
  db, 
  collection, 
  getDocs, 
  query, 
  where, 
  orderBy, 
  isConfigured, 
  DEFAULT_SAMPLE_VIDEOS 
} from "./firebase-config.js?v=3.9.8";

import { parseVideoUrl, createTheaterEmbed } from "./videoParser.js?v=3.9.8";
import {
  getVideoCategories,
  videoHasCategory,
  getSubCategory,
  cardCategoryLabel,
  fullCategoryLabel
} from "./categories.js?v=3.9.8";

// State
let allVideos = [];
let currentCategory = "All";
let currentSubCategory = "All";
export let clientGroupsMap = {};
export let currentGroupedItems = [];
let currentModalGroup = null;
let currentModalIndex = 0;
let currentModalProjectIndex = 0;
let currentActiveVideoId = null;

// Optional animation hooks, filled in by motion.js. Every caller falls back to
// the plain behaviour when a hook is missing (CDN blocked, reduced motion).
const fxHooks = (window.axMotion = window.axMotion || {});

// DOM Elements
const featuredContainer = document.getElementById("featured-videos-grid");
const galleryContainer = document.getElementById("gallery-videos-grid");
const theaterModal = document.getElementById("theater-modal");
const theaterContent = document.getElementById("theater-content");
const modalTitle = document.getElementById("modal-video-title");
const modalCategory = document.getElementById("modal-video-category");
const modalCloseBtn = document.getElementById("modal-close-btn");
const theaterPlaylistContainer = document.getElementById("theater-playlist-container");

// ============================================================================
// DYNAMIC VIDEO COUNTS SYNCHRONIZATION
// ============================================================================
export function updateDynamicCounts(totalVideos) {
  const count = typeof totalVideos === "number" && totalVideos > 0 ? totalVideos : 24;
  const cutsStr = `${count}+ Cuts`;
  const exploreStr = `Explore ${count}+ Cuts`;
  const videosStr = `• ${count} Videos`;

  document.querySelectorAll('[data-count-badge="cuts"]').forEach(el => {
    el.textContent = cutsStr;
  });
  document.querySelectorAll('[data-count-badge="cuts-explore"]').forEach(el => {
    el.textContent = exploreStr;
  });
  document.querySelectorAll('[data-count-badge="videos"]').forEach(el => {
    el.textContent = videosStr;
  });
  document.querySelectorAll('[data-count-badge="num"]').forEach(el => {
    el.textContent = `${count}+`;
  });
}

// Paint the last known count immediately so badges never flash a stale number
// while Firestore is still loading.
try {
  const cachedVideos = JSON.parse(localStorage.getItem("mina_portfolio_videos_cache") || "[]");
  if (Array.isArray(cachedVideos) && cachedVideos.length) {
    updateDynamicCounts(cachedVideos.filter(v => v.isVisible !== false).length);
  }
} catch (e) {}

// Per-category counts for the stats + services tiles (data-count-cat="reels|ads|podcasts")
const CATEGORY_MATCHERS = {
  reels: c => /reel|short|9:16/i.test(c),
  ads: c => /commercial|\bads?\b/i.test(c),
  podcasts: c => /podcast|long-form/i.test(c),
  ai: c => /^ai\b|generative/i.test(c)
};
export function updateCategoryCounts(videos) {
  if (!Array.isArray(videos) || !videos.length) return;
  Object.entries(CATEGORY_MATCHERS).forEach(([key, test]) => {
    const n = videos.filter(v => getVideoCategories(v).some(c => test(c))).length;
    document.querySelectorAll(`[data-count-cat="${key}"]`).forEach(el => {
      el.textContent = String(n);
    });
  });
}

// ============================================================================
// 1. DATA FETCHING (FIRESTORE, LOCAL CACHE, OR SEED FALLBACK)
// ============================================================================
export async function loadVideos() {
  const CACHE_KEY = "mina_portfolio_videos_cache";

  if (isConfigured && db) {
    try {
      const q = query(collection(db, "videos"));
      const snapshot = await getDocs(q);
      const docs = [];
      snapshot.forEach(docSnap => {
        docs.push({ id: docSnap.id, ...docSnap.data() });
      });

      // Exclude drafts / hidden videos from public portfolio
      const publicDocs = docs.filter(v => v.isVisible !== false);
      publicDocs.sort((a, b) => (Number(a.order) || 99) - (Number(b.order) || 99));
      allVideos = publicDocs;

      // Update localStorage cache for instant offline / subsequent loads
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(publicDocs));
      } catch (e) {}

      updateDynamicCounts(allVideos.length);
      return allVideos;
    } catch (err) {
      console.warn("Firestore fetch notice, trying local cache:", err.message);
    }
  }

  // 1. Try local cache if Firestore was unreachable or not yet ready
  try {
    const cached = localStorage.getItem(CACHE_KEY);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (Array.isArray(parsed) && parsed.length > 0) {
        allVideos = parsed.filter(v => v.isVisible !== false);
        updateDynamicCounts(allVideos.length);
        return allVideos;
      }
    }
  } catch (e) {}

  // 2. Fallback to default curated videos
  allVideos = (DEFAULT_SAMPLE_VIDEOS || []).filter(v => v.isVisible !== false);
  updateDynamicCounts(allVideos.length);
  return allVideos;
}

// ============================================================================
// 2. CLIENT SERIES GROUPING ENGINE
// ============================================================================
export function groupVideos(videosList) {
  clientGroupsMap = {};
  const standaloneItems = [];
  const groupsByClient = new Map();

  videosList.forEach(v => {
    const rawClient = (v.clientName || v.client || "").trim();
    if (rawClient) {
      const key = rawClient.toLowerCase();
      if (!groupsByClient.has(key)) {
        const groupId = "cg-" + key.replace(/[^a-z0-9]/g, "-");
        groupsByClient.set(key, {
          isGroup: true,
          groupId: groupId,
          clientName: rawClient,
          category: v.category || "Commercials & Ads",
          aspectRatio: v.aspectRatio || "16:9",
          videos: [],
          isFeatured: false,
          order: Number(v.order) || 99
        });
      }
      const group = groupsByClient.get(key);
      group.videos.push(v);
      if (v.isFeatured === true || v.isFeatured === "true") {
        group.isFeatured = true;
        const fOrder = Number(v.featuredOrder);
        if (!isNaN(fOrder) && fOrder > 0) {
          group.featuredOrder = group.featuredOrder !== undefined ? Math.min(group.featuredOrder, fOrder) : fOrder;
        }
      }
      group.order = Math.min(group.order, Number(v.order) || 99);
    } else {
      const isFeatured = v.isFeatured === true || v.isFeatured === "true";
      const fOrder = Number(v.featuredOrder);
      standaloneItems.push({
        isGroup: false,
        ...v,
        isFeatured,
        featuredOrder: (isFeatured && !isNaN(fOrder) && fOrder > 0) ? fOrder : (isFeatured ? 99 : 999)
      });
    }
  });

  // Sort videos within each group by clientOrder ascending
  const groupedItems = [];
  groupsByClient.forEach(group => {
    if (group.isFeatured && group.featuredOrder === undefined) {
      group.featuredOrder = 99;
    }
    group.videos.sort((a, b) => (Number(a.clientOrder) || 1) - (Number(b.clientOrder) || 1));

    // A pinned episode becomes the card's cover: the card opens on it instead of 01.
    // With several pinned episodes, the one with the best carousel rank wins.
    let pinnedIndex = -1;
    let bestRank = Infinity;
    group.videos.forEach((v, i) => {
      if (v.isFeatured === true || v.isFeatured === "true") {
        const rank = Number(v.featuredOrder) > 0 ? Number(v.featuredOrder) : 99;
        if (rank < bestRank) {
          bestRank = rank;
          pinnedIndex = i;
        }
      }
    });
    group.pinnedIndex = pinnedIndex;
    group.activeIndex = pinnedIndex >= 0 ? pinnedIndex : 0;
    clientGroupsMap[group.groupId] = group;
    groupedItems.push(group);
  });

  // Combine and sort by order ascending
  const allItems = [...groupedItems, ...standaloneItems];
  allItems.sort((a, b) => (Number(a.order) || 99) - (Number(b.order) || 99));
  currentGroupedItems = allItems;
  return allItems;
}

// ============================================================================
// 3. CARD BUILDERS (STANDALONE & CLIENT SERIES BENTO CARDS)
// ============================================================================

export function buildStandaloneVideoCard(video, eager = false) {
  const parsed = parseVideoUrl(video.videoUrl, video.aspectRatio);
  const isVertical = (video.aspectRatio === "9:16" || parsed.aspectRatio === "9:16");
  const thumbUrl = video.thumbnailUrl || parsed.thumbnailUrl || parsed.fallbackThumb || "https://images.unsplash.com/photo-1574717024653-61fd2cf4d44d?auto=format&fit=crop&w=800&q=80";
  const categoryClean = cardCategoryLabel(video, currentCategory);
  const subCat = getSubCategory(video);

  return `
    <div class="bento-card bento-card-hover p-4 sm:p-5 flex flex-col h-full group cursor-pointer"
         data-video-id="${video.id}"
         onclick="window.appOpenTheater('${video.id}')">
      
      <!-- Card Header: Micro Pill & Aspect Indicator -->
      <div class="h-7 flex items-center justify-between mb-3.5">
        <span class="micro-pill max-w-[155px] truncate">
          <span class="w-1.5 h-1.5 rounded-full ${isVertical ? 'bg-orange-500' : 'bg-neutral-400'} shrink-0"></span>
          <span class="truncate">${categoryClean}</span>
        </span>
        <span class="text-[11px] font-medium text-neutral-500 tracking-wide shrink-0">
          1 Video • ${isVertical ? '9:16 Reel' : '16:9'}
        </span>
      </div>

      <!-- Thumbnail Stage Wrapper: Vertically Centers 16:9 while 9:16 fills stage -->
      <div class="thumbnail-stage-wrapper flex-1 flex flex-col justify-center min-h-0 mb-3.5">
        <!-- Video Media Box with Play Overlay -->
        <div class="relative w-full ${isVertical ? 'aspect-[9/16] max-h-[420px]' : 'aspect-16-9'} rounded-2xl overflow-hidden bg-neutral-900 shadow-sm">
          <img 
            src="${thumbUrl}" 
            alt="${video.title}" 
            width="${isVertical ? 1080 : 1920}" height="${isVertical ? 1920 : 1080}"
            loading="${eager ? 'eager' : 'lazy'}" decoding="async"
            onerror="this.src='https://images.unsplash.com/photo-1536240478700-b869070f9279?auto=format&fit=crop&w=800&q=80'"
            class="video-card-thumb w-full h-full object-cover opacity-90 group-hover:opacity-100 transition-opacity duration-300" />
          
          <div class="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/10 pointer-events-none"></div>

          <div class="play-button-overlay absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-12 h-12 rounded-full bg-white/90 backdrop-blur-md text-neutral-900 flex items-center justify-center shadow-lg pointer-events-none">
            <svg class="w-5 h-5 ml-0.5" fill="currentColor" viewBox="0 0 24 24">
              <path d="M8 5v14l11-7z"/>
            </svg>
          </div>

          ${video.duration ? `
            <div class="ax-duration absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-md bg-black/70 backdrop-blur-sm text-[11px] font-medium text-white tracking-wide">
              ${video.duration}
            </div>
          ` : ''}
        </div>
      </div>

      <!-- Bottom Group: Title, Description & Bottom Footer Bar -->
      <div class="video-card-bottom-group mt-auto flex flex-col">
        <!-- Video Title & Details -->
        <div class="video-card-details">
          ${subCat ? `<span class="sub-cat-tag"><span class="truncate">${subCat}</span></span>` : ''}
          <h3 class="text-base font-semibold text-neutral-900 group-hover:text-[#EB7A25] transition-colors line-clamp-2 leading-snug">
            ${video.title}
          </h3>
          <p class="text-xs text-neutral-500 mt-2 line-clamp-2 leading-relaxed">
            ${video.description || 'High-impact pacing, dynamic cuts, and cinematic sound design.'}
          </p>
        </div>

        <!-- Consistent Bottom Footer Bar -->
        <div class="pt-3 mt-2 border-t border-neutral-100 flex items-center justify-between gap-2">
          <span class="text-[10px] font-semibold text-neutral-500 uppercase tracking-wider">
            Single Cut
          </span>
          <div class="flex items-center gap-1.5 flex-wrap">
            <button 
              type="button" 
              class="step-tab active text-xs px-3 py-1.5 min-h-[44px] min-w-[44px] inline-flex items-center justify-center"
              title="${video.title}">
              01
            </button>
          </div>
        </div>
      </div>

    </div>
  `;
}

export function buildClientSeriesCard(group, eager = false) {
  // When a filter is active, open the card on the first matching video
  const startIndex = (group.activeIndex >= 0 && group.videos[group.activeIndex]) ? group.activeIndex : 0;
  const activeVideo = group.videos[startIndex];
  const matchSet = group.matchIndexes ? new Set(group.matchIndexes) : null;
  const subCat = getSubCategory(activeVideo);
  const parsed = parseVideoUrl(activeVideo.videoUrl, activeVideo.aspectRatio);
  const isVertical = (activeVideo.aspectRatio === "9:16" || parsed.aspectRatio === "9:16");
  const thumbUrl = activeVideo.thumbnailUrl || parsed.thumbnailUrl || parsed.fallbackThumb || "https://images.unsplash.com/photo-1574717024653-61fd2cf4d44d?auto=format&fit=crop&w=800&q=80";
  const videoCountText = group.videos.length === 1 ? '1 Video' : `${group.videos.length} Videos`;
  const categoryClean = cardCategoryLabel(activeVideo, currentCategory);

  // Normalize client names (e.g. Wagdy's W1) for clean single-line header fit
  let clientDisplayName = group.clientName;
  if (/wagdy.*(?:wave\s*one|w1)/i.test(clientDisplayName)) {
    clientDisplayName = "Wagdy’s W1";
  } else if (/wagdy.*(?:wave\s*two|w2)/i.test(clientDisplayName)) {
    clientDisplayName = "Wagdy’s W2";
  }

  return `
    <div class="bento-card bento-card-hover p-4 sm:p-5 flex flex-col h-full group cursor-pointer"
         id="client-card-${group.groupId}"
         data-group-id="${group.groupId}"
         data-active-index="${startIndex}"
         onclick="window.appOpenClientTheater('${group.groupId}')">
      
      <!-- Card Header: Micro Pill Client Brand + Video Count -->
      <div class="h-7 flex items-center justify-between mb-3.5">
        <span class="micro-pill max-w-[155px] truncate">
          <span class="w-1.5 h-1.5 rounded-full bg-[#EB7A25] shrink-0"></span>
          <span class="truncate">${clientDisplayName}</span>
        </span>
        <span class="text-[11px] font-medium text-neutral-500 tracking-wide shrink-0">
          ${videoCountText} • <span id="client-cat-${group.groupId}">${categoryClean}</span>
        </span>
      </div>

      <!-- Thumbnail Stage Wrapper: Vertically Centers 16:9 while 9:16 fills stage -->
      <div class="thumbnail-stage-wrapper flex-1 flex flex-col justify-center min-h-0 mb-3.5">
        <!-- Video Media Box with Play Overlay (Opens Theater Modal) -->
        <div class="relative w-full ${isVertical ? 'aspect-[9/16] max-h-[420px]' : 'aspect-16-9'} rounded-2xl overflow-hidden bg-neutral-900 shadow-sm cursor-pointer"
             onclick="window.appOpenClientTheater('${group.groupId}')">
          <img 
            id="client-thumb-${group.groupId}"
            src="${thumbUrl}" 
            alt="${activeVideo.title}" 
            width="${isVertical ? 1080 : 1920}" height="${isVertical ? 1920 : 1080}"
            loading="${eager ? 'eager' : 'lazy'}" decoding="async"
            onerror="this.src='https://images.unsplash.com/photo-1536240478700-b869070f9279?auto=format&fit=crop&w=800&q=80'"
            class="video-card-thumb w-full h-full object-cover opacity-90 group-hover:opacity-100 transition-opacity duration-300" />
          
          <div class="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/10 pointer-events-none"></div>

          <div class="play-button-overlay absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-12 h-12 rounded-full bg-white/90 backdrop-blur-md text-neutral-900 flex items-center justify-center shadow-lg pointer-events-none">
            <svg class="w-5 h-5 ml-0.5" fill="currentColor" viewBox="0 0 24 24">
              <path d="M8 5v14l11-7z"/>
            </svg>
          </div>

          <div id="client-dur-${group.groupId}" class="ax-duration absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-md bg-black/70 backdrop-blur-sm text-[11px] font-medium text-white tracking-wide ${activeVideo.duration ? '' : 'hidden'}">
            ${activeVideo.duration || ''}
          </div>
        </div>
      </div>

      <!-- Bottom Group: Title, Description & Bottom Footer Bar -->
      <div class="video-card-bottom-group mt-auto flex flex-col">
        <!-- Video Title & Details -->
        <div class="video-card-details cursor-pointer" onclick="window.appOpenClientTheater('${group.groupId}')">
          <span id="client-sub-${group.groupId}" class="sub-cat-tag ${subCat ? '' : 'hidden'}"><span class="truncate">${subCat}</span></span>
          <h3 id="client-title-${group.groupId}" class="text-base font-semibold text-neutral-900 group-hover:text-[#EB7A25] transition-colors line-clamp-2 leading-snug">
            ${activeVideo.title}
          </h3>
          <p id="client-desc-${group.groupId}" class="text-xs text-neutral-500 mt-2 line-clamp-2 leading-relaxed">
            ${activeVideo.description || ('Campaign series for ' + group.clientName)}
          </p>
        </div>

        <!-- In-Card Sequence Switcher (Consistent across ALL cards) -->
        <div class="pt-3 mt-2 border-t border-neutral-100 flex items-center justify-between gap-2">
          <span class="text-[10px] font-semibold text-neutral-500 uppercase tracking-wider">
            ${group.videos.length > 1 ? 'Series' : 'Single Cut'}
          </span>
          <div class="flex items-center gap-1.5 flex-wrap">
            ${group.videos.map((v, idx) => `
              <button 
                type="button" 
                id="tab-${group.groupId}-${idx}"
                onclick="event.stopPropagation(); window.appSwitchClientVideo('${group.groupId}', ${idx});"
                class="step-tab text-xs px-3 py-1.5 min-h-[44px] min-w-[44px] inline-flex items-center justify-center ${idx === startIndex ? 'active' : ''} ${matchSet ? (matchSet.has(idx) ? 'filter-match' : 'filter-miss') : ''}"
                title="${v.title}${matchSet && matchSet.has(idx) ? ' — matches your filter' : ''}">
                ${String(idx + 1).padStart(2, '0')}
              </button>
            `).join('')}
          </div>
        </div>
      </div>

    </div>
  `;
}

export function renderCard(item, eager = false) {
  if (item.isGroup) {
    return buildClientSeriesCard(item, eager);
  }
  return buildStandaloneVideoCard(item, eager);
}

// ============================================================================
// 4. IN-CARD SWITCHING LOGIC (01, 02, 03... PILLS)
// ============================================================================
function videoThumbUrl(v) {
  const parsed = parseVideoUrl(v.videoUrl, v.aspectRatio);
  return v.thumbnailUrl || parsed.thumbnailUrl || parsed.fallbackThumb || "https://images.unsplash.com/photo-1574717024653-61fd2cf4d44d?auto=format&fit=crop&w=800&q=80";
}

// Fetch a series' other covers as soon as the visitor reaches for the card,
// so switching between 01 / 02 / 03 never waits for the network
const preloadedGroups = new Set();
document.addEventListener("pointerover", e => {
  const groupId = e.target.closest?.("[data-group-id]")?.dataset.groupId;
  if (!groupId || preloadedGroups.has(groupId) || !clientGroupsMap[groupId]) return;
  preloadedGroups.add(groupId);
  clientGroupsMap[groupId].videos.forEach(v => { new Image().src = videoThumbUrl(v); });
}, { passive: true });

export function switchClientVideo(groupId, index, instant = false) {
  const group = clientGroupsMap[groupId];
  if (!group || !group.videos[index]) return;

  const card = document.getElementById(`client-card-${groupId}`);
  const previous = Number(card?.getAttribute("data-active-index")) || 0;
  if (card && previous === index) return; // already showing it
  if (card) card.setAttribute("data-active-index", index);

  const v = group.videos[index];
  const thumbUrl = videoThumbUrl(v);
  const direction = index > previous ? 1 : -1; // which side the new cut comes from

  const thumbEl = document.getElementById(`client-thumb-${groupId}`);
  if (thumbEl) {
    if (instant || !fxHooks.swapThumb) thumbEl.src = thumbUrl;
    else fxHooks.swapThumb(thumbEl, thumbUrl, direction);
  }

  const titleEl = document.getElementById(`client-title-${groupId}`);
  if (titleEl) {
    if (instant || !fxHooks.swapText) titleEl.textContent = v.title;
    else fxHooks.swapText(titleEl, v.title, direction);
  }

  const descEl = document.getElementById(`client-desc-${groupId}`);
  if (descEl) {
    descEl.textContent = v.description || ('Campaign series for ' + group.clientName);
  }

  const catEl = document.getElementById(`client-cat-${groupId}`);
  if (catEl) catEl.textContent = cardCategoryLabel(v, currentCategory);

  const subEl = document.getElementById(`client-sub-${groupId}`);
  if (subEl) {
    const sub = getSubCategory(v);
    subEl.innerHTML = `<span class="truncate">${sub}</span>`;
    subEl.classList.toggle("hidden", !sub);
  }

  const durEl = document.getElementById(`client-dur-${groupId}`);
  if (durEl) {
    if (v.duration) {
      durEl.textContent = v.duration;
      durEl.classList.remove("hidden");
    } else {
      durEl.classList.add("hidden");
    }
  }

  // Update tabs
  group.videos.forEach((_, i) => {
    const tab = document.getElementById(`tab-${groupId}-${i}`);
    if (tab) {
      if (i === index) {
        tab.classList.add("active");
      } else {
        tab.classList.remove("active");
      }
    }
  });
}

// ============================================================================
// 5. LANDING PAGE: TOP FEATURED CRISP GRID-ALIGNED CAROUSEL
// ============================================================================
let featuredCarouselIndex = 0;
let carouselEventListenersAttached = false;

export function renderFeaturedVideos(videos) {
  if (!featuredContainer) return;

  if (!videos || videos.length === 0) {
    featuredContainer.innerHTML = `
      <div class="bento-card p-12 w-full text-center space-y-2">
        <div class="w-10 h-10 rounded-2xl bg-neutral-100 border border-black/5 flex items-center justify-center mx-auto text-neutral-500 mb-3">
          <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z"/>
          </svg>
        </div>
        <p class="text-sm font-semibold text-neutral-800">No Featured Videos Yet</p>
        <p class="text-xs text-neutral-500 max-w-sm mx-auto">Curated showcase videos will appear here once added in the Admin Dashboard.</p>
      </div>
    `;
    return;
  }

  const groupedItems = groupVideos(videos);

  // In index.html featured carousel, include only top 9:16 vertical projects:
  // Siran, Sclinic, Wagdy's W1, Huwa, Wagdy's W2, Jaz Store (keep 16:9 like Re-edited in videos.html)
  const verticalItems = groupedItems.filter(item => {
    if (item.isGroup && item.videos && item.videos.length > 0) {
      const v = item.videos[item.activeIndex] || item.videos[0];
      return v.aspectRatio === "9:16" || item.aspectRatio === "9:16";
    }
    return item.aspectRatio === "9:16";
  });

  const featured = verticalItems.filter(item => item.isFeatured === true || item.isFeatured === "true");
  const remaining = verticalItems.filter(item => !(item.isFeatured === true || item.isFeatured === "true"));
  
  // Sort pinned/featured productions by assigned carousel rank ascending (1, 2, 3...)
  featured.sort((a, b) => (Number(a.featuredOrder) || 99) - (Number(b.featuredOrder) || 99));

  // Sort remaining vertical productions by standard sort order ascending
  remaining.sort((a, b) => (Number(a.order) || 99) - (Number(b.order) || 99));

  // Showcase all featured 9:16 productions followed smoothly by remaining 9:16 cuts
  const displayList = [...featured, ...remaining];

  if (displayList.length === 0) {
    featuredContainer.innerHTML = `
      <div class="bento-card p-12 w-full text-center space-y-2">
        <p class="text-sm font-semibold text-neutral-800">No Featured Videos Yet</p>
      </div>
    `;
    return;
  }

  // Render each item wrapped in a carousel-slide container
  featuredContainer.innerHTML = displayList.map((item, idx) => `
    <div class="carousel-slide flex-shrink-0 flex flex-col" data-slide-index="${idx}">
      ${renderCard(item, true)}
    </div>
  `).join("");

  // Initialize crisp grid-aligned carousel
  initFeaturedCarousel(displayList.length);
  initInteractiveCards();
}

export function initFeaturedCarousel(totalSlides) {
  if (!featuredContainer || totalSlides <= 0) return;

  const prevBtn = document.getElementById("featured-prev-btn");
  const nextBtn = document.getElementById("featured-next-btn");
  const dotsContainer = document.getElementById("featured-carousel-dots");
  const stage = document.querySelector(".carousel-stage");

  function getVisibleCount() {
    if (window.innerWidth > 1024) return 3;
    if (window.innerWidth > 768) return 2;
    return 1;
  }

  function getGap() {
    return window.innerWidth <= 768 ? 20 : 24;
  }

  function slideStep() {
    const first = featuredContainer.querySelector(".carousel-slide");
    return first ? first.getBoundingClientRect().width + getGap() : 0;
  }

  function maxSlideIndex() {
    return Math.max(0, totalSlides - getVisibleCount());
  }

  // motion.js drives the track with anime.js (mouse drag + momentum) and asks
  // for these instead of measuring the layout on its own
  fxHooks.carouselInfo = () => ({
    track: featuredContainer,
    step: slideStep(),
    maxIndex: maxSlideIndex(),
    index: featuredCarouselIndex,
    onIndex(i) {
      if (i === featuredCarouselIndex) return;
      featuredCarouselIndex = i;
      updateCarouselControls();
    }
  });

  function updateCarousel(animate = true) {
    const visibleCount = getVisibleCount();
    const maxIndex = Math.max(0, totalSlides - visibleCount);
    featuredCarouselIndex = Math.max(0, Math.min(featuredCarouselIndex, maxIndex));

    const slides = featuredContainer.querySelectorAll(".carousel-slide");
    if (!slides.length) return;

    const offset = featuredCarouselIndex * slideStep();

    if (fxHooks.carouselGoTo) {
      fxHooks.carouselGoTo(-offset, animate);
    } else {
      featuredContainer.style.transition = animate ? "transform 450ms cubic-bezier(0.22, 1, 0.36, 1)" : "none";
      featuredContainer.style.transform = `translateX(-${offset}px)`;
    }

    // Keep all visible cards 100% sharp, full-opacity, and unclipped (clean grid alignment)
    slides.forEach((slide) => {
      slide.style.transform = "none";
      slide.style.opacity = "1";
      slide.style.filter = "none";
    });

    updateCarouselControls();
  }

  function updateCarouselControls() {
    const maxIndex = maxSlideIndex();
    if (prevBtn) {
      prevBtn.disabled = featuredCarouselIndex === 0;
    }
    if (nextBtn) {
      nextBtn.disabled = featuredCarouselIndex >= maxIndex;
    }

    // Update pagination dots (1 dot per exact full-card snap state)
    if (dotsContainer) {
      const numDots = maxIndex + 1;
      dotsContainer.innerHTML = Array.from({ length: numDots }).map((_, i) => `
        <button type="button" 
          class="carousel-dot" 
          data-index="${i}" 
          aria-label="Go to carousel slide ${i + 1}"
          aria-current="${i === featuredCarouselIndex ? 'true' : 'false'}">
          <span class="${i === featuredCarouselIndex ? 'w-6 bg-[#EB7A25]' : 'w-2 bg-neutral-400 group-hover:bg-neutral-500'}"></span>
        </button>
      `).join("");

      dotsContainer.querySelectorAll(".carousel-dot").forEach(dot => {
        dot.onclick = () => {
          const idx = parseInt(dot.getAttribute("data-index"), 10);
          if (!isNaN(idx)) {
            featuredCarouselIndex = idx;
            updateCarousel(true);
          }
        };
      });
    }
  }

  // Button clicks
  if (prevBtn) {
    prevBtn.onclick = () => {
      if (featuredCarouselIndex > 0) {
        featuredCarouselIndex--;
        updateCarousel(true);
      }
    };
  }

  if (nextBtn) {
    nextBtn.onclick = () => {
      const visibleCount = getVisibleCount();
      const maxIndex = Math.max(0, totalSlides - visibleCount);
      if (featuredCarouselIndex < maxIndex) {
        featuredCarouselIndex++;
        updateCarousel(true);
      }
    };
  }

  // Touch Swipe & Mouse Drag Handling (attach only once)
  if (stage && !carouselEventListenersAttached) {
    carouselEventListenersAttached = true;
    let touchStartX = 0;
    let touchStartY = 0;
    let touchDiffX = 0;
    let touchDiffY = 0;
    let isTouching = false;
    let isHorizontalGesture = false;
    let wasSwiped = false;

    // Passive touch listeners for mobile swipe
    stage.addEventListener("touchstart", (e) => {
      if (e.touches && e.touches.length === 1) {
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
        touchDiffX = 0;
        touchDiffY = 0;
        isTouching = true;
        isHorizontalGesture = false;
        wasSwiped = false;
      }
    }, { passive: true });

    stage.addEventListener("touchmove", (e) => {
      if (!isTouching || !e.touches || e.touches.length !== 1) return;
      touchDiffX = e.touches[0].clientX - touchStartX;
      touchDiffY = e.touches[0].clientY - touchStartY;

      // Distinguish horizontal swipe vs vertical scroll
      if (!isHorizontalGesture) {
        if (Math.abs(touchDiffX) > 10 && Math.abs(touchDiffX) > Math.abs(touchDiffY)) {
          isHorizontalGesture = true;
        } else if (Math.abs(touchDiffY) > 10) {
          // Vertical scroll: cancel carousel touch tracking
          isTouching = false;
        }
      }
    }, { passive: true });

    stage.addEventListener("touchend", () => {
      if (!isTouching) return;
      isTouching = false;

      // ONLY trigger carousel slide update if an intentional horizontal swipe occurred
      if (isHorizontalGesture && Math.abs(touchDiffX) >= 40) {
        wasSwiped = true;
        const visibleCount = getVisibleCount();
        const maxIndex = Math.max(0, totalSlides - visibleCount);

        if (touchDiffX < -40 && featuredCarouselIndex < maxIndex) {
          featuredCarouselIndex++;
          updateCarousel(true);
        } else if (touchDiffX > 40 && featuredCarouselIndex > 0) {
          featuredCarouselIndex--;
          updateCarousel(true);
        }
        setTimeout(() => { wasSwiped = false; }, 250);
      }
      // CRITICAL: If Math.abs(touchDiffX) < 40, this was a tap!
      // We DO NOT call updateCarousel(true), DO NOT touch track styles,
      // and allow the native click event to bubble cleanly to open the modal!
    }, { passive: true });

    // Desktop mouse drag support
    let mouseStartX = 0;
    let mouseDiffX = 0;
    let isMouseDown = false;

    stage.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      if (e.target.closest("button") || e.target.closest("a") || e.target.closest(".step-tab")) return;
      mouseStartX = e.clientX;
      mouseDiffX = 0;
      isMouseDown = true;
    });

    window.addEventListener("mousemove", (e) => {
      if (!isMouseDown) return;
      mouseDiffX = e.clientX - mouseStartX;
    });

    window.addEventListener("mouseup", () => {
      if (!isMouseDown) return;
      isMouseDown = false;

      if (Math.abs(mouseDiffX) >= 50) {
        wasSwiped = true;
        const visibleCount = getVisibleCount();
        const maxIndex = Math.max(0, totalSlides - visibleCount);

        if (mouseDiffX < -50 && featuredCarouselIndex < maxIndex) {
          featuredCarouselIndex++;
          updateCarousel(true);
        } else if (mouseDiffX > 50 && featuredCarouselIndex > 0) {
          featuredCarouselIndex--;
          updateCarousel(true);
        }
        setTimeout(() => { wasSwiped = false; }, 250);
      }
    });

    // A swipe must not also open the card underneath. (Cards open themselves
    // through their own onclick; opening here too loaded every video twice.)
    featuredContainer.addEventListener("click", (e) => {
      if (!wasSwiped) return;
      e.preventDefault();
      e.stopPropagation();
    }, true);

    // Resize handling
    window.addEventListener("resize", () => {
      updateCarousel(false);
    });
  }

  // Initial render
  setTimeout(() => {
    updateCarousel(false);
  }, 50);
}

// ============================================================================
// 6. GALLERY PAGE: FULL GRID & CATEGORY FILTERING
// ============================================================================
function videoMatchesSearch(v, queryText) {
  if (!queryText) return true;
  const hay = [
    v.title, v.description, v.clientName, v.client, getSubCategory(v), ...getVideoCategories(v)
  ].filter(Boolean).join(" ").toLowerCase();
  return hay.includes(queryText);
}

function videoMatchesFilters(v, category, subCategory, queryText) {
  return videoHasCategory(v, category) &&
    (subCategory === "All" || getSubCategory(v) === subCategory) &&
    videoMatchesSearch(v, queryText);
}

/**
 * Gallery rendering. Series cards keep ALL their episodes (so numbering 01–04
 * stays the same), but a card only shows up if at least one episode matches,
 * and it opens directly on the first matching episode.
 */
export function renderGallery(videos, category = "All") {
  if (!galleryContainer) return;

  const allList = videos || [];
  const queryText = (document.getElementById("gallery-search-input")?.value || "").toLowerCase().trim();
  const subCategory = currentSubCategory;
  const filtering = category !== "All" || subCategory !== "All" || Boolean(queryText);
  const matches = v => videoMatchesFilters(v, category, subCategory, queryText);

  const activeVideos = allList.filter(matches);
  const grouped = groupVideos(allList);
  const items = [];
  grouped.forEach(item => {
    if (!item.isGroup) {
      if (matches(item)) items.push(item);
      return;
    }
    const matchIndexes = [];
    item.videos.forEach((v, i) => { if (matches(v)) matchIndexes.push(i); });
    if (!matchIndexes.length) return;
    // Keep the pinned cover when it matches the filter, otherwise jump to the first match
    if (!matchIndexes.includes(item.activeIndex)) item.activeIndex = matchIndexes[0];
    item.matchIndexes = filtering && matchIndexes.length < item.videos.length ? matchIndexes : null;
    items.push(item);
  });
  currentGroupedItems = items;

  const counterEl = document.getElementById("gallery-count");
  if (counterEl) {
    const totalCount = activeVideos.length;
    const where = category === 'All' ? 'all categories' : category;
    const subTxt = subCategory !== 'All' ? ` › ${subCategory}` : '';
    counterEl.textContent = filtering
      ? `${totalCount} matching video${totalCount === 1 ? '' : 's'} in ${items.length} card${items.length === 1 ? '' : 's'} — ${where}${subTxt}`
      : `Showing ${items.length} cards (${totalCount} videos) in all categories`;
  }

  let html;
  if (items.length === 0) {
    const searchTerm = (document.getElementById("gallery-search-input")?.value || "").trim();
    html = `
      <div class="bento-card p-14 col-span-full text-center space-y-2">
        <div class="w-10 h-10 rounded-2xl bg-neutral-100 border border-black/5 flex items-center justify-center mx-auto text-neutral-500 mb-3">
          <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M7 4v16M17 4v16M3 8h4m10 0h4M3 12h18M3 16h4m10 0h4M4 20h16a1 1 0 001-1V5a1 1 0 00-1-1H4a1 1 0 00-1 1v14a1 1 0 001 1z"/>
          </svg>
        </div>
        <p class="text-sm font-semibold text-neutral-800">No Videos Found</p>
        <p class="text-xs text-neutral-500 max-w-sm mx-auto">
          ${searchTerm ? `Nothing matches “${escapeHtml(searchTerm)}”. Try a client name like Sclinic or Huwa.` : (category === 'All' ? 'Portfolio videos will appear here once published in the Admin Dashboard.' : `No videos published under "${category}" yet.`)}
        </p>
      </div>
    `;
  } else {
    // Covers load lazily on first paint, but right away once someone is filtering
    html = items.map(item => renderCard(item, galleryHtml !== null)).join("");
  }
  if (html === galleryHtml) return; // same result (e.g. typing more of a search)
  const firstRender = galleryHtml === null;
  galleryHtml = html;

  // motion.js fades the grid out, calls commit, and fades it back in
  const commit = () => commitGallery(html);
  if (!firstRender && fxHooks.swapGallery) fxHooks.swapGallery(galleryContainer, commit);
  else commit();
}

let galleryHtml = null;

// Swap the cards in, but carry over the cover images that are already loaded:
// re-creating them made every filter click flash
function commitGallery(html) {
  const loaded = new Map();
  galleryContainer.querySelectorAll(".video-card-thumb").forEach(img => {
    if (img.complete && img.naturalWidth) loaded.set(img.src, img);
  });
  const next = document.createElement("template");
  next.innerHTML = html;
  next.content.querySelectorAll(".video-card-thumb").forEach(img => {
    const old = loaded.get(img.src);
    if (!old) return;
    loaded.delete(img.src);
    old.id = img.id;
    old.alt = img.alt;
    old.removeAttribute("style");
    img.replaceWith(old);
  });
  galleryContainer.replaceChildren(next.content);
  initInteractiveCards();
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// Show a video count on each filter pill and hide categories that have no videos
export function annotateFilterPills(videos) {
  const list = Array.isArray(videos) ? videos : [];
  document.querySelectorAll(".filter-pill").forEach(pill => {
    const cat = pill.getAttribute("data-category");
    const n = cat === "All" ? list.length : list.filter(v => videoHasCategory(v, cat)).length;
    let badge = pill.querySelector(".filter-count");
    if (!badge) {
      badge = document.createElement("span");
      badge.className = "filter-count";
      pill.appendChild(badge);
    }
    badge.textContent = String(n);
    pill.hidden = cat !== "All" && n === 0 && list.length > 0;
  });
}

// Second row of pills: sub categories inside the selected category
export function renderSubCategoryPills() {
  const wrap = document.getElementById("subcategory-filters");
  if (!wrap) return;
  const inCategory = allVideos.filter(v => videoHasCategory(v, currentCategory));
  const counts = new Map();
  inCategory.forEach(v => {
    const sub = getSubCategory(v);
    if (sub) counts.set(sub, (counts.get(sub) || 0) + 1);
  });
  if (!counts.size) {
    // Keep the row's height while any other category uses it, so switching
    // filters never pushes the cards up or down
    const usedElsewhere = allVideos.some(v => getSubCategory(v));
    wrap.innerHTML = usedElsewhere ? `<span class="sub-filter-pill">All</span>` : "";
    wrap.classList.toggle("hidden", !usedElsewhere);
    wrap.style.visibility = "hidden";
    return;
  }
  wrap.style.visibility = "";
  const subs = Array.from(counts.keys()).sort((a, b) => a.localeCompare(b));
  const pill = (value, label, n) => `
    <button type="button" class="sub-filter-pill ${currentSubCategory === value ? 'active' : ''}"
      data-sub="${escapeHtml(value)}" aria-pressed="${currentSubCategory === value}">
      ${escapeHtml(label)}${n !== null ? ` <span class="filter-count">${n}</span>` : ''}
    </button>`;
  wrap.innerHTML = `<span class="text-[11px] font-semibold uppercase tracking-wider text-neutral-500 mr-1">Type</span>` +
    pill("All", "All", null) + subs.map(sub => pill(sub, sub, counts.get(sub))).join("");
  wrap.classList.remove("hidden");
  wrap.querySelectorAll(".sub-filter-pill").forEach(btn => {
    btn.addEventListener("click", () => {
      currentSubCategory = btn.getAttribute("data-sub");
      renderSubCategoryPills();
      renderGallery(allVideos, currentCategory);
    });
  });
}

// Open the gallery pre-filtered from a link like videos.html?cat=AI,Motion%20Graphics
// (comma = fallbacks: the first category that has videos wins; none -> stay on All)
function applyCategoryFromUrl() {
  const raw = new URLSearchParams(window.location.search).get("cat");
  if (!raw) return;
  const wanted = raw.split(",").map(c => c.trim()).filter(Boolean);
  const pills = Array.from(document.querySelectorAll(".filter-pill"));
  for (const cat of wanted) {
    const pill = pills.find(p => p.getAttribute("data-category") === cat);
    if (pill && !pill.hidden) {
      pill.click();
      pill.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
      return;
    }
  }
}

// Filter pills click handling
export function initGalleryFilters() {
  const filterPills = document.querySelectorAll(".filter-pill");
  if (!filterPills.length) return;

  filterPills.forEach(pill => {
    pill.setAttribute("aria-pressed", pill.classList.contains("active") ? "true" : "false");
    pill.addEventListener("click", () => {
      filterPills.forEach(p => {
        const isActive = p === pill;
        p.classList.toggle("active", isActive);
        p.setAttribute("aria-pressed", isActive ? "true" : "false");
      });

      currentCategory = pill.getAttribute("data-category");
      currentSubCategory = "All";
      renderSubCategoryPills();
      renderGallery(allVideos, currentCategory);
    });
  });

  // Search input support
  const searchInput = document.getElementById("gallery-search-input");
  if (searchInput) {
    searchInput.addEventListener("input", () => {
      renderGallery(allVideos, currentCategory);
    });
  }

  // Mobile horizontal scroll hint mask handling
  const filtersContainer = document.getElementById("category-filters-container");
  if (filtersContainer) {
    const updateScrollMask = () => {
      const isAtEnd = (filtersContainer.scrollLeft + filtersContainer.clientWidth) >= (filtersContainer.scrollWidth - 8);
      if (isAtEnd) {
        filtersContainer.classList.add("scroll-mask-none");
        filtersContainer.classList.remove("scroll-mask-hint");
      } else {
        filtersContainer.classList.remove("scroll-mask-none");
        filtersContainer.classList.add("scroll-mask-hint");
      }
    };
    filtersContainer.addEventListener("scroll", updateScrollMask, { passive: true });
    updateScrollMask();
  }
}

// ============================================================================
// 7. THEATER MODAL (FULLSCREEN VIDEO VIEWER & CLIENT PLAYLIST)
// ============================================================================
let lastFocusedElement = null;
let theaterCloseTimer = null;

// The cover image of the card whose video is in the player right now
function activeCardThumb() {
  if (currentModalGroup) return document.getElementById(`client-thumb-${currentModalGroup}`);
  if (!currentActiveVideoId) return null;
  return document.querySelector(`[data-video-id="${CSS.escape(currentActiveVideoId)}"] .video-card-thumb`);
}

// Cover over the player while the embed gets ready:
//   spinner → ▶ (the player accepts clicks now, and they pass straight through) → gone
// Google Drive reports "loaded" a moment before its controls work, and never plays by
// itself; its own still is often just a black first frame. So with a mouse our cover
// stays until play is pressed. Phones don't reliably tell us about that press, so
// there it leaves on a timer.
const PLAYER_READY_MS = 500;
const PLAYER_PICTURE_MS = 1300;

function addTheaterPoster(video) {
  const stage = theaterContent.querySelector(".theater-embed-stage");
  const player = stage?.querySelector("iframe, video");
  if (!player) return;
  const cover = document.createElement("div");
  cover.className = "theater-poster";
  cover.innerHTML = `<img alt="" decoding="sync"><span class="theater-spinner" role="status" aria-label="Loading video"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg></span>`;
  const img = cover.querySelector("img");
  img.onerror = () => img.remove();
  img.src = videoThumbUrl(video);
  stage.appendChild(cover);

  let watch = null;
  const remove = () => {
    clearInterval(watch);
    cover.classList.add("is-done");
    setTimeout(() => cover.remove(), 180);
  };
  // Focus moving into the iframe means the visitor pressed play: get out of the way
  watch = setInterval(() => {
    if (!cover.isConnected) clearInterval(watch);
    else if (document.activeElement === player) remove();
  }, 60);

  const drive = isDriveVideo(video);
  const waitForPlay = drive && window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  player.addEventListener(player.tagName === "VIDEO" ? "loadeddata" : "load", () => {
    if (!drive) { remove(); return; } // these start playing on their own
    setTimeout(() => {
      cover.classList.add("is-ready");
      cover.querySelector(".theater-spinner")?.setAttribute("aria-label", "Video ready");
    }, PLAYER_READY_MS);
    if (!waitForPlay) setTimeout(remove, PLAYER_PICTURE_MS);
  }, { once: true });
  // If the embed never reports back, show whatever it has rather than spin forever
  setTimeout(() => { if (!cover.classList.contains("is-ready")) remove(); }, 6000);
}

let mountedVideoId = null;

// Put a video's player into the theater (no-op when it is already in there)
function mountPlayer(video) {
  if (mountedVideoId === video.id && theaterContent.firstElementChild) return;
  mountedVideoId = video.id;
  theaterContent.innerHTML = createTheaterEmbed(video);
  theaterModal.querySelectorAll(".play-button-overlay").forEach(el => el.remove());

  // Enforce Mobile Iframe Scaling Directly in DOM for Google Drive embeds
  const isMobile = window.innerWidth <= 768;
  const iframe = theaterContent.querySelector("iframe");
  if (iframe) {
    if (isMobile && isDriveVideo(video)) {
      iframe.style.cssText = "width: 250% !important; height: 250% !important; transform: scale(0.4) !important; transform-origin: top left !important; position: absolute !important; top: 0 !important; left: 0 !important; border: 0 !important;";
    } else {
      iframe.style.cssText = "width: 100%; height: 100%; border: 0;";
    }
  }
  addTheaterPoster(video);
}

function isDriveVideo(video) {
  return Boolean(video.videoUrl && String(video.videoUrl).includes("drive.google.com"));
}

// Drive needs about two seconds before it shows anything. Start it, invisibly and
// in its final place, as soon as the mouse rests on a card, so most of that wait
// is over by the time the visitor clicks. Drive never autoplays, so it stays silent.
const HOVER_INTENT_MS = 140;
let warmTimer = null;

function videoOfCard(card) {
  const group = clientGroupsMap[card.dataset.groupId];
  if (group) return group.videos[Number(card.dataset.activeIndex) || 0];
  return allVideos.find(v => v.id === card.dataset.videoId);
}

function initPlayerWarmup() {
  if (!theaterModal || !theaterContent || navigator.connection?.saveData) return;
  document.addEventListener("pointerover", e => {
    if (e.pointerType !== "mouse") return;
    clearTimeout(warmTimer);
    const card = e.target.closest?.("[data-group-id], [data-video-id]");
    if (!card || currentActiveVideoId) return;
    warmTimer = setTimeout(() => {
      const video = videoOfCard(card);
      const closing = document.body.style.overflow === "hidden";
      if (!video || currentActiveVideoId || closing || !isDriveVideo(video)) return;
      theaterModal.classList.remove("hidden"); // laid out, but still invisible (CSS)
      theaterModal.classList.add("flex");
      mountPlayer(video);
    }, HOVER_INTENT_MS);
  }, { passive: true });
}

// Hiding the scrollbar must not shift the page sideways behind the player
function lockPageScroll(locked) {
  const bar = window.innerWidth - document.documentElement.clientWidth;
  if (locked && document.body.style.overflow !== "hidden") {
    document.body.style.paddingRight = bar > 0 ? `${bar}px` : "";
    document.body.style.overflow = "hidden";
  } else if (!locked) {
    document.body.style.overflow = "";
    document.body.style.paddingRight = "";
  }
}

function showTheater() {
  if (!theaterModal) return;
  const wasOpen = theaterModal.classList.contains("theater-modal-active");
  clearTimeout(theaterCloseTimer);
  // Remember the trigger only when the dialog is opening fresh
  if (!wasOpen) {
    lastFocusedElement = document.activeElement;
  }
  theaterModal.classList.remove("hidden");
  theaterModal.classList.add("flex");
  theaterModal.setAttribute("aria-hidden", "false");
  lockPageScroll(true);
  // The card's cover grows into the player (motion.js); otherwise the CSS fade
  if (!wasOpen) fxHooks.theaterOpen?.(activeCardThumb());
  requestAnimationFrame(() => {
    if (currentActiveVideoId) theaterModal.classList.add("theater-modal-active");
  });
  const closeBtn = document.getElementById("modal-close-btn");
  if (closeBtn) {
    setTimeout(() => closeBtn.focus({ preventScroll: true }), 60);
  }
}

export function openTheater(videoId) {
  const video = allVideos.find(v => v.id === videoId);
  if (!video || !theaterModal || !theaterContent) return;

  currentModalGroup = null;
  currentModalIndex = 0;
  currentActiveVideoId = video.id;

  if (currentGroupedItems && currentGroupedItems.length) {
    const idx = currentGroupedItems.findIndex(item => !item.isGroup && item.id === videoId);
    if (idx !== -1) currentModalProjectIndex = idx;
  }

  // Deep-link state update
  try {
    const url = new URL(window.location.href);
    url.searchParams.set("v", video.id);
    window.history.replaceState(null, "", url.toString());
  } catch (e) {}

  if (modalTitle) modalTitle.textContent = video.title;
  if (modalCategory) modalCategory.textContent = fullCategoryLabel(video);

  mountPlayer(video);

  if (theaterPlaylistContainer) {
    theaterPlaylistContainer.innerHTML = "";
    theaterPlaylistContainer.classList.add("hidden");
  }

  showTheater();
}

export function openClientTheater(groupId, specificIndex = null) {
  const group = clientGroupsMap[groupId];
  if (!group || !theaterModal || !theaterContent) return;

  const card = document.getElementById(`client-card-${groupId}`);
  const activeIdx = specificIndex !== null ? specificIndex : (Number(card?.getAttribute("data-active-index")) || 0);
  const video = group.videos[activeIdx] || group.videos[0];

  currentModalGroup = groupId;
  currentModalIndex = activeIdx;
  currentActiveVideoId = video.id;

  if (currentGroupedItems && currentGroupedItems.length) {
    const idx = currentGroupedItems.findIndex(item => item.isGroup && item.groupId === groupId);
    if (idx !== -1) currentModalProjectIndex = idx;
  }

  // Deep-link state update
  try {
    const url = new URL(window.location.href);
    url.searchParams.set("v", video.id);
    window.history.replaceState(null, "", url.toString());
  } catch (e) {}

  // Sync background card if it exists
  if (card) {
    switchClientVideo(groupId, activeIdx, true);
  }

  if (modalTitle) modalTitle.textContent = `${group.clientName} — ${video.title}`;
  if (modalCategory) modalCategory.textContent = `${fullCategoryLabel(video)} • Episode ${String(activeIdx + 1).padStart(2, '0')} of ${String(group.videos.length).padStart(2, '0')}`;

  mountPlayer(video);

  if (theaterPlaylistContainer) {
    if (group.videos.length > 1) {
      theaterPlaylistContainer.innerHTML = `
        <div class="pt-3 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <!-- Left: Client Series Info + Compact Numbered Pills -->
          <div class="flex items-center gap-3 flex-wrap">
            <span class="text-neutral-200 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap">
              <span class="w-2 h-2 rounded-full bg-[#EB7A25]"></span>
              ${group.clientName} Series (${group.videos.length})
            </span>

            <div class="flex items-center gap-1.5 flex-wrap">
              ${group.videos.map((vid, i) => `
                <button 
                  type="button" 
                  onclick="window.appOpenClientTheater('${groupId}', ${i})"
                  class="modal-playlist-pill ${i === activeIdx ? 'active' : ''}"
                  title="${vid.title} (${vid.duration || 'Video'})">
                  ${String(i + 1).padStart(2, '0')}
                </button>
              `).join('')}
            </div>
          </div>

          <!-- Right: Prev / Next Quick Switcher Buttons -->
          <div class="flex items-center gap-2 flex-shrink-0 self-end sm:self-center">
            <button 
              type="button" 
              onclick="window.appStepModalClientVideo(-1)"
              class="modal-nav-pill flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-full transition-all cursor-pointer"
              title="Previous Video (Left Arrow)">
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M15 19l-7-7 7-7"/></svg>
              <span>Prev</span>
            </button>
            <button 
              type="button" 
              onclick="window.appStepModalClientVideo(1)"
              class="modal-nav-pill flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-full transition-all cursor-pointer"
              title="Next Video (Right Arrow)">
              <span>Next</span>
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M9 5l7 7-7 7"/></svg>
            </button>
          </div>
        </div>
      `;
      theaterPlaylistContainer.classList.remove("hidden");
    } else {
      theaterPlaylistContainer.innerHTML = "";
      theaterPlaylistContainer.classList.add("hidden");
    }
  }

  showTheater();
}

export function stepModalProject(direction) {
  if (!currentGroupedItems || !currentGroupedItems.length) {
    if (allVideos.length) {
      currentGroupedItems = groupVideos(allVideos);
    }
  }
  if (!currentGroupedItems || !currentGroupedItems.length) return;

  let nextIdx = currentModalProjectIndex + direction;
  if (nextIdx < 0) nextIdx = currentGroupedItems.length - 1;
  else if (nextIdx >= currentGroupedItems.length) nextIdx = 0;

  currentModalProjectIndex = nextIdx;
  const target = currentGroupedItems[nextIdx];
  if (!target) return;

  if (target.isGroup) {
    const vidIdx = direction === -1 ? (target.videos.length - 1) : 0;
    openClientTheater(target.groupId, vidIdx);
  } else {
    openTheater(target.id);
  }
}

export function stepModalClientVideo(direction) {
  if (!currentModalGroup) {
    stepModalProject(direction);
    return;
  }
  const group = clientGroupsMap[currentModalGroup];
  if (!group || !group.videos.length) {
    stepModalProject(direction);
    return;
  }

  const total = group.videos.length;
  let nextIdx = currentModalIndex + direction;
  if (nextIdx < 0 || nextIdx >= total) {
    stepModalProject(direction);
    return;
  }

  openClientTheater(currentModalGroup, nextIdx);
}

export function closeTheater() {
  if (!theaterModal || !theaterContent || !currentActiveVideoId) return;
  // Shrink back into the card when it's on screen; returns how long that takes
  const closeTime = fxHooks.theaterClose?.(activeCardThumb()) || 220;
  currentModalGroup = null;
  currentModalIndex = 0;
  currentActiveVideoId = null;

  try {
    const url = new URL(window.location.href);
    url.searchParams.delete("v");
    url.searchParams.delete("video");
    window.history.replaceState(null, "", url.pathname + (url.hash || ""));
  } catch (e) {}

  theaterModal.classList.remove("theater-modal-active");
  theaterModal.setAttribute("aria-hidden", "true");
  clearTimeout(theaterCloseTimer);
  theaterCloseTimer = setTimeout(() => {
    if (!currentActiveVideoId) {
      theaterContent.innerHTML = "";
      mountedVideoId = null;
      if (theaterPlaylistContainer) {
        theaterPlaylistContainer.innerHTML = "";
        theaterPlaylistContainer.classList.add("hidden");
      }
      theaterModal.classList.add("hidden");
      theaterModal.classList.remove("flex");
      lockPageScroll(false);
      if (lastFocusedElement && typeof lastFocusedElement.focus === "function") {
        lastFocusedElement.focus({ preventScroll: true });
      }
      lastFocusedElement = null;
    }
  }, closeTime);
}

// Modal Share Link Handling
export function initModalShare() {
  const shareBtn = document.getElementById("modal-share-btn");
  if (!shareBtn) return;

  shareBtn.addEventListener("click", async () => {
    if (!currentActiveVideoId) return;

    try {
      const shareUrl = new URL(window.location.href);
      shareUrl.searchParams.set("v", currentActiveVideoId);

      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(shareUrl.toString());
      } else {
        const input = document.createElement("input");
        input.value = shareUrl.toString();
        document.body.appendChild(input);
        input.select();
        document.execCommand("copy");
        document.body.removeChild(input);
      }

      const label = shareBtn.querySelector(".modal-share-label");
      const originalText = label ? label.textContent : "Copy Link";
      if (label) label.textContent = "Copied!";
      shareBtn.classList.add("bg-emerald-500/20", "text-emerald-300");

      setTimeout(() => {
        if (label) label.textContent = originalText;
        shareBtn.classList.remove("bg-emerald-500/20", "text-emerald-300");
      }, 2000);
    } catch (err) {
      console.warn("Share link copy notice:", err);
    }
  });
}

// Deep-linking (?v=slug-or-id) handling
export function handleDeepLinkParam() {
  const params = new URLSearchParams(window.location.search);
  const target = params.get("v") || params.get("video");
  if (!target) return;

  const targetLower = target.toLowerCase().trim();

  // 1. Try matching video by exact ID
  const directVid = allVideos.find(v => v.id && v.id.toLowerCase() === targetLower);
  if (directVid) {
    const clientName = (directVid.clientName || directVid.client || "").trim().toLowerCase();
    if (clientName) {
      const group = Object.values(clientGroupsMap).find(g => (g.clientName || "").toLowerCase() === clientName);
      if (group) {
        const idx = group.videos.findIndex(v => v.id === directVid.id);
        openClientTheater(group.groupId, idx >= 0 ? idx : 0);
        return;
      }
    }
    openTheater(directVid.id);
    return;
  }

  // 2. Try matching client group by name or groupId
  const matchedGroup = Object.values(clientGroupsMap).find(g => 
    g.groupId.toLowerCase() === targetLower ||
    (g.clientName || "").toLowerCase() === targetLower ||
    (g.clientName || "").toLowerCase().replace(/[^a-z0-9]/g, "-") === targetLower
  );
  if (matchedGroup) {
    openClientTheater(matchedGroup.groupId, 0);
    return;
  }

  // 3. Try matching by slug in title
  const titleMatched = allVideos.find(v => (v.title || "").toLowerCase().replace(/[^a-z0-9]/g, "-").includes(targetLower));
  if (titleMatched) {
    openTheater(titleMatched.id);
  }
}

// Scroll-driven Staggered Bento Reveal
export function initScrollReveal() {
  const revealElements = document.querySelectorAll(".bento-reveal");
  if (!revealElements.length) return;

  if (typeof IntersectionObserver === "undefined") {
    revealElements.forEach(el => el.classList.add("in-view"));
    return;
  }

  const observer = new IntersectionObserver((entries, obs) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add("in-view");
        obs.unobserve(entry.target);
      }
    });
  }, {
    rootMargin: "0px 0px -30px 0px",
    threshold: 0.05
  });

  revealElements.forEach((el, index) => {
    const delay = (index % 3) * 60;
    if (delay > 0) {
      el.style.transitionDelay = `${delay}ms`;
    }
    observer.observe(el);
  });
}

// Make div-based clickable cards reachable and operable from the keyboard
export function initInteractiveCards() {
  document.querySelectorAll(".bento-card[onclick]").forEach(card => {
    if (card.tagName === "A" || card.tagName === "BUTTON") return;

    if (!card.hasAttribute("role")) card.setAttribute("role", "button");
    if (!card.hasAttribute("tabindex")) card.setAttribute("tabindex", "0");

    if (!card.getAttribute("aria-label")) {
      const title = card.querySelector("h3")?.textContent?.trim();
      if (title) {
        card.setAttribute("aria-label", `Open video: ${title}`);
      }
    }

    if (card.dataset.kbBound === "true") return;
    card.dataset.kbBound = "true";

    card.addEventListener("keydown", (e) => {
      if (e.target !== card) return;
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        card.click();
      }
    });
  });
}

// Attach to window so inline onclick handlers in generated cards work
window.appOpenTheater = openTheater;
window.appOpenClientTheater = openClientTheater;
window.appStepModalClientVideo = stepModalClientVideo;
window.appStepModalProject = stepModalProject;
window.appSwitchClientVideo = switchClientVideo;
window.appCloseTheater = closeTheater;
window.closeModal = closeTheater;
window.closeTheater = closeTheater;

// 8. "HOW I WORK" timeline now lives in js/fx.js (scroll-driven playhead).

// ============================================================================
// 9. FLOATING BENTO MENU POPOVER & SHORTCUTS
// ============================================================================
export function initFloatingMenu() {
  const menuBtn = document.getElementById("mobile-menu-btn");
  const popover = document.getElementById("nav-floating-popover");
  const adminLink = document.getElementById("nav-admin-link");

  // Check if admin is signed in (discreetly unhide link only for site owner)
  if (adminLink && localStorage.getItem("admin_auth_active") === "1") {
    adminLink.classList.remove("hidden");
    adminLink.classList.add("flex");
  }

  // Keyboard shortcut Alt + M (Option + M on Mac) to open the admin page.
  // Uses e.code so it works with any keyboard layout (Arabic, English, Mac µ).
  document.addEventListener("keydown", (e) => {
    if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.code === "KeyM") {
      e.preventDefault();
      window.location.href = "admin.html";
    }
  });

  if (!menuBtn || !popover) return;

  menuBtn.setAttribute("aria-expanded", menuBtn.getAttribute("aria-expanded") || "false");

  function toggleMenu(e) {
    if (e) e.stopPropagation();
    const isOpen = popover.classList.contains("popover-open");
    if (isOpen) {
      closeMenu();
    } else {
      openMenu();
    }
  }

  function openMenu() {
    popover.classList.add("popover-open");
    menuBtn.classList.add("is-active");
    menuBtn.setAttribute("aria-expanded", "true");
  }

  function closeMenu() {
    popover.classList.remove("popover-open");
    menuBtn.classList.remove("is-active");
    menuBtn.setAttribute("aria-expanded", "false");
  }

  menuBtn.addEventListener("click", toggleMenu);

  // Close on outside click
  document.addEventListener("click", (e) => {
    if (!popover.contains(e.target) && !menuBtn.contains(e.target)) {
      closeMenu();
    }
  });

  // Close on Escape
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeMenu();
    }
  });

  // Close menu and handle internal anchors inside popover
  popover.querySelectorAll("a").forEach(link => {
    link.addEventListener("click", (e) => {
      closeMenu();
      const href = link.getAttribute("href");
      if (href === "#contact") {
        e.preventDefault();
        scrollToContact(true);
      }
    });
  });
}

// ============================================================================
// 10. CONTACT BENTO PILLS (1-CLICK COPY & MAILTO) & SMOOTH SCROLLING
// ============================================================================
export function scrollToContact(triggerPulse = true) {
  const contactSection = document.getElementById("contact");
  if (!contactSection) return;

  contactSection.scrollIntoView({ behavior: "smooth", block: "start" });

  if (triggerPulse) {
    const bentoCard = contactSection.querySelector(".bento-card") || contactSection;
    bentoCard.classList.remove("contact-pulse-glow");
    void bentoCard.offsetWidth; // Force layout reflow
    bentoCard.classList.add("contact-pulse-glow");
    setTimeout(() => {
      bentoCard.classList.remove("contact-pulse-glow");
    }, 1200);
  }
}

window.scrollToContact = scrollToContact;

export function initContactPills() {
  const emailPill = document.getElementById("email-contact-pill");
  const copyBtn = document.getElementById("copy-email-action-btn");
  const copyLabel = document.getElementById("copy-email-label");

  if (!emailPill) return;

  emailPill.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      emailPill.click();
    }
  });

  emailPill.addEventListener("click", (e) => {
    e.preventDefault();
    const email = "uncommonmino@gmail.com";

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(email).then(() => {
        if (copyLabel) copyLabel.textContent = "Copied! ✓";
        if (copyBtn) {
          copyBtn.classList.add("bg-emerald-50", "text-emerald-700", "border-emerald-200");
        }
        setTimeout(() => {
          if (copyLabel) copyLabel.textContent = "Copy & Mail";
          if (copyBtn) {
            copyBtn.classList.remove("bg-emerald-50", "text-emerald-700", "border-emerald-200");
          }
        }, 2500);
      }).catch(() => {});
    }

    setTimeout(() => {
      window.location.href = `mailto:${email}?subject=Project%20Inquiry%20-%20Video%20Production`;
    }, 150);
  });
}

// ============================================================================
// 10B. HERO HEADLINE ROTATOR & AMBIENT ANIMATIONS
// ============================================================================
export function initHeroTitleRotator() {
  const rotatorContainer = document.getElementById("hero-title-rotator");
  if (!rotatorContainer) return;

  const items = Array.from(rotatorContainer.querySelectorAll(".hero-rotator-item"));
  if (items.length <= 1) return;

  const ampersand = document.querySelector(".hero-ampersand");
  const pauseBtn = document.getElementById("hero-motion-toggle");
  const pauseLabel = document.getElementById("hero-motion-toggle-label");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let currentIndex = 0;
  let intervalId = null;
  let userPaused = false;
  const ROTATE_INTERVAL = 3000;

  function rotateTitle() {
    const outgoingItem = items[currentIndex];
    currentIndex = (currentIndex + 1) % items.length;
    const incomingItem = items[currentIndex];

    // Trigger synchronized micro-pulse on ampersand
    if (ampersand) {
      ampersand.classList.remove("pulse");
      void ampersand.offsetWidth; // Force CSS reflow
      ampersand.classList.add("pulse");
    }

    // Step 1: Outgoing item slides up with blur
    outgoingItem.classList.remove("active");
    outgoingItem.classList.add("exit-up");
    outgoingItem.setAttribute("aria-hidden", "true");

    // Step 2: Incoming item slides up from bottom
    incomingItem.classList.remove("exit-up");
    incomingItem.classList.add("active");
    incomingItem.setAttribute("aria-hidden", "false");
    // motion.js scrambles the incoming words in
    document.dispatchEvent(new CustomEvent("hero:rotate", { detail: { item: incomingItem } }));

    // Step 3: Clean up outgoing item after transition
    setTimeout(() => {
      outgoingItem.style.transition = "none";
      outgoingItem.classList.remove("exit-up");
      void outgoingItem.offsetWidth;
      outgoingItem.style.transition = "";
    }, 550);
  }

  function shouldRotate() {
    return !reduceMotion.matches && !userPaused && !document.hidden && !rotatorContainer.matches(":hover");
  }

  function startRotation() {
    if (intervalId) clearInterval(intervalId);
    intervalId = null;
    if (!shouldRotate()) return;
    intervalId = setInterval(rotateTitle, ROTATE_INTERVAL);
  }

  function stopRotation() {
    if (intervalId) {
      clearInterval(intervalId);
      intervalId = null;
    }
  }

  function updatePauseUI() {
    if (!pauseBtn) return;
    pauseBtn.setAttribute("aria-pressed", userPaused ? "true" : "false");
    pauseBtn.hidden = reduceMotion.matches;
    pauseBtn.disabled = reduceMotion.matches;
    if (pauseLabel) {
      pauseLabel.textContent = userPaused ? "Resume headline" : "Pause headline";
    }
  }

  if (pauseBtn) {
    pauseBtn.addEventListener("click", () => {
      userPaused = !userPaused;
      updatePauseUI();
      if (userPaused) {
        stopRotation();
      } else {
        startRotation();
      }
    });
  }

  // Respect the OS reduced-motion setting live, not just at load
  const onMotionPreferenceChange = () => {
    updatePauseUI();
    if (reduceMotion.matches) {
      stopRotation();
    } else {
      startRotation();
    }
  };
  if (typeof reduceMotion.addEventListener === "function") {
    reduceMotion.addEventListener("change", onMotionPreferenceChange);
  }

  // Pause when browser tab is inactive, resume when active
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      stopRotation();
    } else {
      startRotation();
    }
  });

  // Pause on hover/focus over the rotator
  rotatorContainer.addEventListener("mouseenter", stopRotation);
  rotatorContainer.addEventListener("mouseleave", startRotation);
  rotatorContainer.addEventListener("focusin", stopRotation);
  rotatorContainer.addEventListener("focusout", startRotation);

  updatePauseUI();
  startRotation();
}

// ============================================================================
// 10C. LIVE CAIRO TIME TICKER (GMT+2)
// ============================================================================
export function initCairoClock() {
  const timeEl = document.getElementById("cairo-live-time");
  if (!timeEl) return;

  function updateTime() {
    try {
      const formatter = new Intl.DateTimeFormat("en-US", {
        timeZone: "Africa/Cairo",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true
      });
      const formatted = formatter.format(new Date());
      timeEl.textContent = `${formatted} (GMT+2)`;
    } catch (e) {
      timeEl.textContent = "GMT+2 Active";
    }
  }

  updateTime();
  setInterval(updateTime, 10000);
}

// ============================================================================
// 11. INITIALIZE PAGE
// ============================================================================
async function bootstrapApp() {
  if (modalCloseBtn) modalCloseBtn.addEventListener("click", closeTheater);
  if (theaterModal) {
    theaterModal.addEventListener("click", (e) => {
      if (e.target === theaterModal) closeTheater();
    });
  }
  document.addEventListener("keydown", (e) => {
    if (!theaterModal || !theaterModal.classList.contains("theater-modal-active")) return;

    if (e.key === "Escape") {
      closeTheater();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      stepModalClientVideo(-1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      stepModalClientVideo(1);
    }
  });

  initFloatingMenu();
  initContactPills();
  initHeroTitleRotator();
  initCairoClock();
  initModalShare();
  initPlayerWarmup();
  initScrollReveal();
  initInteractiveCards();

  // Modal "Inquire about a video project →" link: closes player & glides to contact
  const modalInquireLink = document.getElementById("modal-inquire-link");
  if (modalInquireLink) {
    modalInquireLink.addEventListener("click", (e) => {
      e.preventDefault();
      closeTheater();
      setTimeout(() => {
        scrollToContact(true);
      }, 480); // after the player has shrunk back into its card
    });
  }

  // Hero "Book a call" CTA button
  const heroBookCallBtn = document.getElementById("hero-book-call-btn");
  if (heroBookCallBtn) {
    heroBookCallBtn.addEventListener("click", (e) => {
      e.preventDefault();
      scrollToContact(true);
    });
  }

  // Footer "Contact" links + header "Hire me"
  document.querySelectorAll('footer a[href="#contact"], a[data-scroll-contact]').forEach(link => {
    link.addEventListener("click", (e) => {
      e.preventDefault();
      scrollToContact(true);
    });
  });

  const videos = await loadVideos();
  updateCategoryCounts(videos);

  if (featuredContainer) {
    renderFeaturedVideos(videos);
  }

  if (galleryContainer) {
    initGalleryFilters();
    annotateFilterPills(videos);
    renderSubCategoryPills();
    renderGallery(videos, "All");
    applyCategoryFromUrl();
  }

  // Check for direct video deep-link (?v=...)
  handleDeepLinkParam();

  // Re-check scroll reveal elements after dynamic video cards render
  setTimeout(() => {
    initScrollReveal();
  }, 100);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootstrapApp);
} else {
  bootstrapApp();
}
