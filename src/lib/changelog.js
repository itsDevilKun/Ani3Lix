const SEEN_VERSION_KEY = "ani3lix_seen_version_v1";
const SEEN_SHA_KEY = "ani3lix_seen_sha_v1";

export const APP_VERSION = "2.6.1";

export const CHANGELOG = [
  {
    version: "2.6.1",
    date: "2026-12-17",
    title: "Faster Player Auto-Hide, Custom Avatars & Bulk AniList Push",
    changes: [
      { type: "Improved", text: "Video player controls overlay now auto-hides in 1.6s (down from 3.2s) with a lighter gradient tint so it doesn't obscure dark scenes." },
      { type: "Added", text: "Profile Picture customization in Profile → Edit Profile / Change Avatar (upload & auto-resize photo, paste image URL, or reset to default)." },
      { type: "Added", text: "Bulk 'Push Watched' button in Profile → AniList Account Sync to push all locally watched episode progress to AniList at once." },
    ],
  },
  {
    version: "2.6.0",
    date: "2026-12-16",
    title: "Christmas Noel & Winter Frost Themes + Snowfall",
    changes: [
      { type: "Added", text: "Added Christmas Noel 🎄 (holly red, evergreen pine & fireplace gold) and Winter Frost ❄️ themes in Settings → Appearance & Theme." },
      { type: "Added", text: "Added lightweight Winter Snowfall ❄️ overlay (auto-enabled with winter themes and toggleable anytime in Settings)." },
    ],
  },
  {
    version: "2.5.2",
    date: "2026-12-16",
    title: "Persistent Ads Toggle, Episode Deep-Link & Auto-Next Stability",
    changes: [
      { type: "Fixed", text: "Persisted Telegram /toggleads state in Neon PostgreSQL so ad overrides survive deploys and restarts." },
      { type: "Fixed", text: "Fixed WatchPage ?ep= deep-linking when switching episodes of the same anime and cleaned up nested state updates." },
      { type: "Fixed", text: "Prevented Auto-Next 5-second countdown timer from resetting during video re-renders." },
    ],
  },
  {
    version: "2.5.1",
    date: "2026-12-16",
    title: "Persistent Daily Peak Active User Counter",
    changes: [
      { type: "Fixed", text: "Persisted daily peak active users in Neon PostgreSQL so Peak Today no longer resets across Railway deploys or restarts." },
    ],
  },
  {
    version: "2.5.0",
    date: "2026-12-16",
    title: "Edit, Delete, @Mentions, Replies & Reactions in Chat, Comments & Reviews",
    changes: [
      { type: "Added", text: "Edit & Delete support on your own Global Chat messages, Episode Comments, and Reviews (with rating/spoiler editing)." },
      { type: "Added", text: "Reply-to quote previews and clickable @username mentions across Global Chat, Comments, and Reviews." },
      { type: "Added", text: "Emoji reactions (❤️ 🔥 😂 👍) in Global Chat and Helpful likes on Episode Comments and Reviews." },
      { type: "Improved", text: "Increased character limits: 600 chars in Global Chat, 800 in Comments, and 1500 in Reviews." },
    ],
  },
  {
    version: "2.4.2",
    date: "2026-12-16",
    title: "Player Overlay Auto-Hide & Live Chat UX Fixes",
    changes: [
      { type: "Fixed", text: "Fixed video controls overlay staying visible after keyboard/seek skips by reading live video playback state instead of stale closure state." },
      { type: "Improved", text: "Global Chat drawer now auto-closes when clicking outside or starting video playback, and clarifies the live online user badge." },
    ],
  },
  {
    version: "2.4.1",
    date: "2026-12-16",
    title: "Footer Reddit & Telegram Community Links",
    changes: [
      { type: "Added", text: "Added Official Reddit (r/Ani3LixClan) link to the site footer and fixed Telegram channel link binding." },
    ],
  },
  {
    version: "2.4.0",
    date: "2026-12-16",
    title: "Home Announcement Banner & Telegram Site Banner Controls",
    changes: [
      { type: "Added", text: "Dismissible Announcement banner at the top of the Home page with optional CTA link." },
      { type: "Added", text: "Manage live site announcements via Telegram Admin Bot (/siteannounce & /admin → Broadcast → Site Banner) persisted in Neon PostgreSQL, with SITE_ANNOUNCEMENT env var fallback." },
    ],
  },
  {
    version: "2.3.9",
    date: "2026-12-15",
    title: "Cloudflare Edge Caching Headers",
    changes: [
      { type: "Improved", text: "Added immutable 1-year Cache-Control headers for hashed /assets/* bundles and 24h caching for icons/banners to maximize Cloudflare CDN offloading." },
    ],
  },
  {
    version: "2.3.8",
    date: "2026-12-15",
    title: "Fix Reanime & Fernbucket Subtitle Referer (404 Fix)",
    changes: [
      { type: "Fixed", text: "Attached required flixcloud.cc Referer/Origin headers to Reanime & fernbucket.cc subtitle requests so .ass/.srt/.vtt subtitles load instead of returning 404." },
    ],
  },
  {
    version: "2.3.7",
    date: "2026-12-15",
    title: "Chrome/Safari Subtitle Fix & Liquid Glass Toggle",
    changes: [
      { type: "Fixed", text: "Fixed subtitle overlay z-index (z-25 -> z-20), added direct browser subtitle fetch fallback for Cloudflare-protected CDNs, and added WebVTT Blob <track> fallback for iOS Safari native fullscreen." },
      { type: "Added", text: "Added a 'Liquid Glass UI' toggle in Settings so users can switch to a clean Flat Dark theme anytime." },
    ],
  },
  {
    version: "2.3.6",
    date: "2026-12-14",
    title: "Fix Neon DB Cold-Start Recovery for Chat & Live Pulse",
    changes: [
      { type: "Fixed", text: "Cleared rejected Neon initPromise on transient boot timeouts and moved DB init inside redisCmd error handling so Global Chat, Live Pulse, Reactions, and Cloud Sync recover automatically." },
    ],
  },
  {
    version: "2.3.5",
    date: "2026-12-14",
    title: "SSR SEO Reach, Route Meta & IndexNow Support",
    changes: [
      { type: "Added", text: "Server-side <h1>, canonical, and meta tags for /browse, /schedule, /about, /faq, /dmca, /privacy, /terms, /watch/:id, and /playlist/:id." },
      { type: "Added", text: "IndexNow verification key route (/<INDEXNOW_KEY>.txt) and helper for instant Bing/DuckDuckGo indexing." },
      { type: "Improved", text: "Expanded /sitemap.xml with popular genre, trending, and movie catalog discovery pages." },
    ],
  },
  {
    version: "2.3.4",
    date: "2026-12-13",
    title: "Fix React Error #31 on Episode Titles",
    changes: [
      { type: "Fixed", text: "Safely unwrapped localized { en } episode title objects in WatchPage, Ani.pm, and Reanime so episode lists never crash with React Error #31." },
    ],
  },
  {
    version: "2.3.3",
    date: "2026-12-13",
    title: "HLS/ASS Subtitle Fix & Provider Cleanup",
    changes: [
      { type: "Fixed", text: "Added HLS subtitle playlist (.m3u8) segment fetching, ASS/SSA subtitle parsing, and Referer header forwarding so Ani.pm & all subtitle tracks render reliably." },
      { type: "Removed", text: "Removed Pahenime provider from the active provider list." },
    ],
  },
  {
    version: "2.3.2",
    date: "2026-12-13",
    title: "Pahenime HLS Stream Fix & Player Stability",
    changes: [
      { type: "Fixed", text: "Rewrote internal engine /stream/ URLs to same-origin /api/engine/stream/ so Pahenime & AnimeSalt HLS streams play without SSRF/iframe blocks." },
      { type: "Fixed", text: "Removed broken Pahenime iframe embed fallback and fixed WatchPage minimize ReferenceError." },
      { type: "Improved", text: "Added diagnostic error details to PageErrorBoundary for faster issue reporting." },
    ],
  },
  {
    version: "2.3.1",
    date: "2026-12-13",
    title: "SEO H1 Tag & Bing Webmaster Fix",
    changes: [
      { type: "Fixed", text: "Added semantic <h1> tag to initial HTML shell and HomePage for Bingbot & search engine indexing." },
    ],
  },
  {
    version: "2.3.0",
    date: "2026-12-13",
    title: "Playlist Rich Link Previews & Sitemap Expansion",
    changes: [
      { type: "Added", text: "Server-side Open Graph previews for shared /playlist/:id links on Telegram, Discord, and X." },
      { type: "Improved", text: "Expanded /sitemap.xml to include About, FAQ, DMCA, Privacy, and Terms pages." },
    ],
  },
  {
    version: "2.2.0",
    date: "2026-12-13",
    title: "Legal Footer, Copyright Disclaimer & Info Pages",
    changes: [
      { type: "Added", text: "Mobile & desktop site footer with © 2026 Ani3Lix rights notice and quick navigation." },
      { type: "Added", text: "Dedicated DMCA & Copyright Disclaimer, Privacy Policy, Terms of Service, About, and FAQ pages." },
    ],
  },
  {
    version: "2.1.0",
    date: "2026-12-13",
    title: "Public Playlists, PWA Install, Subtitle Sync & Polish",
    changes: [
      { type: "Added", text: "Shareable Public Playlists (/playlist/:id) with 1-click Copy Link and Save to My Playlists." },
      { type: "Added", text: "Subtle PWA Install prompt for Android & iOS Home Screen." },
      { type: "Added", text: "Next-episode stream manifest preloading at 85% progress for instant binge-watching." },
      { type: "Added", text: "Subtitle Sync offset (-0.5s / +0.5s), desktop Watch hotkeys (N/P/T/L), and 1-click Resume banner." },
      { type: "Improved", text: "High-contrast Notifications & Card badges, plus What's New now opens only from Notifications." },
    ],
  },
  {
    version: "2.0.0",
    date: "2026-12-09",
    title: "Neon Cloud DB, Safer Community & Stream Reliability",
    changes: [
      { type: "Improved", text: "Upgraded cloud persistence to Neon PostgreSQL with in-memory caching for faster loads." },
      { type: "Improved", text: "Sign-in is now required to post in Global Chat, Episode Comments, and Community Reviews." },
      { type: "Improved", text: "Added mmani and promoted reliable stream providers to Stage 1 for faster episode loading." },
      { type: "Added", text: "Full technical & AI SEO metadata, dynamic sitemap, and SSR Open Graph previews for shared episodes." },
    ],
  },
  {
    version: "1.5.0",
    date: "2026-12-06",
    title: "Mini Player, Live Pulse, Playlists & Touch Gestures",
    changes: [
      { type: "Added", text: "Floating Liquid Glass Mini Player that keeps playing while you browse." },
      { type: "Added", text: "Mobile player swipe gestures (brightness, volume, seek) and AniSkip Auto-Skip Undo." },
      { type: "Added", text: "Global Chat, Live Pulse watching activity, Episode Polls, and spoiler-masked Reviews." },
      { type: "Added", text: "Custom Playlists in Profile/Watch and Release Alerts dropdown in the Navbar." },
    ],
  },
  {
    version: "1.4.0",
    date: "2026-11-29",
    title: "Schedule, Player Controls, Backup & What's New",
    changes: [
      { type: "Added", text: "Airing Schedule page (/schedule) with 7-day release calendar and countdowns." },
      { type: "Added", text: "Seasons & Related Anime row on Watch pages for quick sequel/prequel switching." },
      { type: "Added", text: "Auto-Skip Intro/Outro toggle, desktop Volume slider, S/M/L subtitle sizing, and mobile fullscreen landscape lock." },
      { type: "Added", text: "Surprise Me random anime button in Browse and JSON Export/Import backup in Watchlist." },
      { type: "Added", text: "What's New update notifications so you always see what changed after a deploy." },
    ],
  },
  {
    version: "1.3.0",
    date: "2026-11-28",
    title: "6 Liquid Glass Themes & Custom Player",
    changes: [
      { type: "Added", text: "6 Liquid Glass themes (Violet, Crimson, Ocean, Emerald, Sunset Gold, Sakura) with navbar switcher." },
      { type: "Added", text: "Custom frosted-glass video player with double-tap seek, playback speed, and +85s Skip OP." },
      { type: "Added", text: "AniSkip intro/outro detection, next-episode pre-fetch, and preferred-provider memory." },
    ],
  },
  {
    version: "1.2.0",
    date: "2026-11-28",
    title: "ASS Subtitles, PWA & Speed",
    changes: [
      { type: "Added", text: "On-the-fly .ass/.ssa to WebVTT subtitle conversion in the stream proxy." },
      { type: "Added", text: "PWA manifest & icon for Add to Home Screen installation." },
      { type: "Improved", text: "Progressive provider loading and route code-splitting for faster mobile startup." },
    ],
  },
];

export function hasUnseenUpdate() {
  try {
    return localStorage.getItem(SEEN_VERSION_KEY) !== APP_VERSION;
  } catch {
    return false;
  }
}

export function markUpdateSeen(latestSha) {
  try {
    localStorage.setItem(SEEN_VERSION_KEY, APP_VERSION);
    if (latestSha) localStorage.setItem(SEEN_SHA_KEY, latestSha);
  } catch {
    // ignore storage errors
  }
}

export function isNewCommit(latestSha) {
  if (!latestSha || latestSha === "unknown") return false;
  try {
    return localStorage.getItem(SEEN_SHA_KEY) !== latestSha;
  } catch {
    return false;
  }
}
