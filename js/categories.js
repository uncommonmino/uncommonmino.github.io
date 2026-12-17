/**
 * Shared category helpers for the public site and the admin dashboard.
 *
 * A video can belong to several categories (`categories` array) and has an
 * optional free-text `subCategory`. Older videos only have the single
 * `category` string, so every reader goes through getVideoCategories().
 */

// Order here = order of the admin checkboxes and of the "main" category on a card.
export const CATEGORIES = [
  { value: "Reels & Shorts (9:16)", label: "Reels & Shorts" },
  { value: "Commercials & Ads", label: "Commercials & Ads" },
  { value: "Podcasts & Long-form", label: "Podcasts & Long-form" },
  { value: "Motion Graphics", label: "Motion Graphics" },
  { value: "AI", label: "AI" },
  { value: "Documentary", label: "Documentary" }
];

export const CATEGORY_VALUES = CATEGORIES.map(c => c.value);

/** All categories of a video, main one first, without duplicates. */
export function getVideoCategories(v) {
  if (!v) return [];
  const list = Array.isArray(v.categories) && v.categories.length
    ? v.categories
    : (v.category ? [v.category] : []);
  const clean = [];
  list.forEach(c => {
    const s = String(c || "").trim();
    if (s && !clean.includes(s)) clean.push(s);
  });
  return clean;
}

export function videoHasCategory(v, category) {
  if (!category || category === "All") return true;
  return getVideoCategories(v).includes(category);
}

export function getSubCategory(v) {
  return String((v && v.subCategory) || "").trim();
}

/** "Reels & Shorts (9:16)" -> "Reels & Shorts" */
export function cleanCategoryLabel(category) {
  return String(category || "Production").replace(/\s*\([^)]*\)/g, "").trim() || "Production";
}

/**
 * Short label for a card header. When a filter is active and the video is in
 * that category, show it first so the card explains why it is in the results.
 */
export function cardCategoryLabel(v, preferred = "All") {
  const cats = getVideoCategories(v);
  if (!cats.length) return "Production";
  const main = (preferred && preferred !== "All" && cats.includes(preferred)) ? preferred : cats[0];
  const extra = cats.length - 1;
  return cleanCategoryLabel(main) + (extra > 0 ? ` +${extra}` : "");
}

/** Full readable list, e.g. for the video player header. */
export function fullCategoryLabel(v) {
  const cats = getVideoCategories(v).map(cleanCategoryLabel);
  const sub = getSubCategory(v);
  const base = cats.length ? cats.join(" · ") : "Production";
  return sub ? `${base} — ${sub}` : base;
}
