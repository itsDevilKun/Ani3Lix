const DEFAULT_TITLE = "Ani3Lix — Watch HD Anime Online Free (Sub & Dub)";
const DEFAULT_DESC =
  "Watch HD anime online for free on Ani3Lix — stream subbed and dubbed anime, seasonal releases, movies, and simulcasts with AniSkip, Cloud Sync, and Liquid Glass UI.";

function upsertMeta(attrName, attrValue, content) {
  if (typeof document === "undefined" || !content) return;
  let el = document.head.querySelector(`meta[${attrName}="${attrValue}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

function upsertCanonical(url) {
  if (typeof document === "undefined" || !url) return;
  let el = document.head.querySelector('link[rel="canonical"]');
  if (!el) {
    el = document.createElement("link");
    el.setAttribute("rel", "canonical");
    document.head.appendChild(el);
  }
  el.setAttribute("href", url);
}

function upsertJsonLd(data) {
  if (typeof document === "undefined") return;
  const id = "ani3lix-page-jsonld";
  let el = document.getElementById(id);
  if (!data) {
    if (el) el.remove();
    return;
  }
  if (!el) {
    el = document.createElement("script");
    el.id = id;
    el.type = "application/ld+json";
    document.head.appendChild(el);
  }
  el.textContent = JSON.stringify(data);
}

export function updatePageSeo({
  title = DEFAULT_TITLE,
  description = DEFAULT_DESC,
  path = "/",
  image,
  jsonLd = null,
} = {}) {
  if (typeof document === "undefined") return;
  const origin = window.location.origin || "https://ani3lix.up.railway.app";
  const canonicalUrl = `${origin}${path.startsWith("/") ? path : `/${path}`}`;
  const ogImage = image || `${origin}/icon.svg`;

  document.title = title;
  upsertMeta("name", "description", description);
  upsertMeta("property", "og:title", title);
  upsertMeta("property", "og:description", description);
  upsertMeta("property", "og:url", canonicalUrl);
  upsertMeta("property", "og:image", ogImage);
  upsertMeta("name", "twitter:title", title);
  upsertMeta("name", "twitter:description", description);
  upsertMeta("name", "twitter:image", ogImage);
  upsertCanonical(canonicalUrl);
  upsertJsonLd(jsonLd);
}
