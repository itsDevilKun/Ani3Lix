<div align="center">

<img src="public/icon.svg" width="84" height="84" alt="Ani3Lix Logo" />

# Ani3Lix

**Modern Liquid Glass Anime Streaming Web App**

[![Live Demo](https://img.shields.io/badge/Live-ani3lix.up.railway.app-7c3aed?style=for-the-badge)](https://ani3lix.up.railway.app/)
[![GitHub Repo](https://img.shields.io/badge/GitHub-itsDevilKun%2FAni3Lix-181717?style=for-the-badge&logo=github)](https://github.com/itsDevilKun/Ani3Lix)
[![Powered by Anivexa-API](https://img.shields.io/badge/API-Anivexa--API%202.3-4f46e5?style=for-the-badge)](https://github.com/itsDevilKun/Anivexa-API)

</div>

---

## 📸 Screenshots

<div align="center">

| Home & Spotlight | Trending & Seasonal | Custom Glass Player |
| :---: | :---: | :---: |
| <img src="docs/screenshots/home.jpg" width="240" alt="Ani3Lix Home" /> | <img src="docs/screenshots/catalog.jpg" width="240" alt="Ani3Lix Trending" /> | <img src="docs/screenshots/player.jpg" width="240" alt="Ani3Lix Player" /> |

</div>

---

## ✨ Features

- **Liquid Glass UI, 12 Live Themes & Customizer**: Frosted-glass surfaces with adjustable **Glass Blur** (*Minimal / Balanced / Ultra*), toggleable **Ambient Orbs**, 12 preset themes (*Crimson Rose* default, *Violet Night*, *Ocean Cyan*, *Emerald Jade*, *Sunset Gold*, *Sakura Pink*, *Neon Cyber*, *Midnight Cobalt*, *Blood Moon*, *Royal Amethyst*, *Arctic Frost*, *Copper Ember*), plus a **Custom Accent Color Picker**.
- **Custom Frosted-Glass Video Player**:
  - Dynamically code-split `hls.js` playback with quality switching, speed (`0.75x`–`2x`), PiP, **In-App Floating Mini Player** (keeps playing while browsing other pages), **Theater Mode**, **Lights Off** focus mode, **Fit / Fill / Stretch** aspect ratio toggle, **Cinema Glow** ambient lighting, seek-bar hover timestamp preview, desktop volume slider, and `?` **Keyboard Shortcuts Cheat Sheet**.
  - Mobile double-tap seek (`±10s`), **touch swipe gestures** (left-side brightness, right-side volume, horizontal scrub-seek), **long-press `2× Speed` hold gesture**, fullscreen landscape lock, customizable subtitles (`S / M / L`, **Box/Outline**, **Low/Raised**), and 1-tap **"Switch Server / Provider"** error recovery.
  - **AniSkip** intro/outro detection + **Auto-Skip** toggle with **Undo toast** + `+85s Skip OP` quick fallback + **Auto-Next 5s Countdown** overlay.
  - Automatic **Dub** English audio track selection on dual-audio HLS streams + in-player audio track switcher.
  - Automatic server & embed fallback if a source fails.
- **Multi-Provider Aggregation (13 Providers)**:
  - Progressive 2-stage loading prioritizes fast primary providers (`reanime`, `anihq`, `pahenime`, `anizone`) so playback starts immediately while remaining providers load in the background.
  - Sub/Dub switching, **Preferred Provider Memory**, and **Watched Episode Indicators** in both Grid and Detailed List views.
  - **Auto-Synced Upstream API**: GitHub Actions (`.github/workflows/sync-anivexa-api.yml`) checks `itsDevilKun/Anivexa-API` every 6 hours and Railway builds run `scripts/sync-api.mjs` automatically.
- **Built-In Stream & Subtitle Proxy**:
  - Proxies HLS `.m3u8` playlists, segments, MP4s, and subtitles with `Referer`/`Origin` header injection and CORS headers.
  - Decrypts **FlixCloud** playlists and unwraps `HD-2` PNG/WebP image-wrapped segments.
  - Converts `.srt`, `.ass`, and `.ssa` subtitles to WebVTT on the fly and renders them via a reliable HTML overlay.
- **Discovery, Schedule, Cast & Discussion**:
  - **Home**: Hero spotlight carousel, **New Episode Aired** alerts banner, Continue Watching (with progress bars & `New: Ep X` airing badges), **Hot on Ani3Lix Today** (live community views), Latest Airing, Trending, Seasonal, Anime Movies, Popular, and tabbed **Rankings** (*Top Airing*, *Upcoming*, *Top Rated*). Quick-bookmark (`+`/`✓`) directly on every card!
  - **Catalog (`/browse`)**: Search + Genre, Format, Status, **Season**, **Year (1990–2026)**, **Country (JP/CN/KR)**, Sort filters, **A–Z Quick Directory**, filter **Reset**, and **Surprise Me** random picker.
  - **Airing Schedule (`/schedule`)**: 7-day release calendar with airing times, live countdowns, and a **My Watchlist Only** filter.
  - **Watch Page**: **AniZip** episode titles & thumbnails, **Filler** badges + **Skip Fillers** toggle, manual watched toggle & *"Mark 1-X watched"*, **Timestamped Share (`?t=`)**, **Live Episode Vibes/Reactions** (`🔥/❤️/😭/🤯`), **Live Episode Polls** (*Masterpiece/Great/Good/Mid*), **Community Reviews & 1–10 Ratings** (with spoiler masking), live next-episode airing countdown, **Watch Trailer** YouTube modal, **Characters & Voice Actors**, **Seasons & Related**, Recommendations, and **Global Episode Discussion** (Ani3Lix Cloud Comments, Giscus, Disqus, or local notes).
  - **Global Live Chat & Community Pulse**: Floating site-wide **Global Chat Drawer** (with live online count, quick emoji chips, clickable anime episode tags, and **Live Pulse** "Watching Now" feed backed by Upstash Redis).
  - **Profile, Watchlist, Playlists & History (`/profile`)**: View watch stats (Watchlist, History, Episodes Watched, Est. Watch Time), auto-detect **Telegram Mini App** user name/avatar & deep links (`startapp=watch_<id>_<ep>`), sign in to **Ani3Lix Cloud Accounts** (cross-device sync via Upstash Redis), filter Watchlist by status (**Watching**, **Plan to Watch**, **Completed**, **On Hold**), create & manage **Custom Anime Playlists**, connect & sync your **AniList** account, and Export/Import JSON backups.
  - **Release Alerts Notification Bell**: Top-bar **Notifications** dropdown alerts you when shows in your Watchlist or History air new episodes today, alongside **What's New** site updates.
  - **Settings (`/settings`)**: Centralized controls for 12 themes + custom accent picker, Glass Blur, Ambient Orbs, **English / Romaji** title language, default audio (`Sub`/`Dub`), seek step (`5s`–`30s`), Auto-Next, Auto-Skip OP/ED, subtitle size/style/position/color, episode list layout (`Grid`/`List`), preferred provider reset, and JSON **Export / Import** backup.
  - **Live Update Notifications**: Automatic **What's New** modal showing live GitHub commits on every deployment.
  - **PWA & SEO Ready**: Fullscreen web app manifest + Service Worker (`sw.js`), Open Graph / Twitter Card tags, `WebSite` + `TVSeries`/`Movie` JSON-LD structured data, dynamic `/robots.txt`, `/sitemap.xml`, `/llms.txt` (AI discovery), and server-side dynamic OG/SEO meta injection on `/watch/:id` links.
- **Non-Intrusive Monetization**: Env-configurable native/banner ad slots (`AdSlot`), Social Bar script injection, and optional Support link.

---

## 🏗️ Architecture

**Ani3Lix** runs as a single unified Node.js service:

```
Browser / PWA (React + Vite + Tailwind + hls.js + sw.js)
        │
        ▼
Unified Server (server/proxy.js)
 ├── /                  → Serves production Vite bundle (dist/)
 ├── /api/anilist/*     → Cached AniList GraphQL (home, search, detail, schedule) & OAuth sync
 ├── /api/anizip/*      → Cached AniZip episode titles, thumbnails & metadata
 ├── /api/aniskip/*     → Cached AniSkip v2 intro/outro timestamps
 ├── /api/engine/*      → Embedded Anivexa-API 2.3 stream engine (backend/index.js)
 ├── /api/proxy/*       → HLS/MP4/SRT/ASS→VTT proxy & FlixCloud decryptor
 ├── /api/auth/* & /api/cloud/sync & /api/comments/* & /api/reactions/* & /api/trending/live → Cloud accounts, sync, comments, reactions & live views (Upstash Redis)
 ├── /api/updates       → Live GitHub commit feed for What's New notifications
 ├── /api/ping & /api/stats → Active user heartbeat & 3-hour Telegram channel broadcast
 └── /api/config        → Public runtime config (ads, support URL, AniList ID, comments)
```

---

## 🚀 Deploy to Railway (1-Click Unified Service)

1. Push this repository to GitHub.
2. In **[Railway](https://railway.com)**: **New Project → Deploy from GitHub repo** → select `itsDevilKun/Ani3Lix`.
3. Railway uses `railway.json` (`node scripts/sync-api.mjs && pnpm build` → `pnpm start`) automatically.
4. Go to **Settings → Networking → Generate Domain** and set the target port to match `PORT` (default `8080` on Railway).

### Optional Environment Variables
| Variable | Default | Description |
|---|---|---|
| `CACHE_ENABLED` | `true` | Enables Anivexa-API in-memory & disk caching |
| `DATABASE_URL` | — | **Recommended:** Neon PostgreSQL connection string for Cloud Accounts, Chat, Live Pulse, Reviews, Polls & Telegram Bot state (auto-creates tables & migrates existing Upstash keys on first boot if `UPSTASH_*` vars are still set) |
| `UPSTASH_REDIS_REST_URL` | — | Legacy/fallback Upstash Redis REST URL (also used as one-time migration source when `DATABASE_URL` is first added) |
| `UPSTASH_REDIS_REST_TOKEN` | — | Legacy/fallback Upstash Redis token |
| `AUTH_SECRET` | *(auto)* | Optional HMAC secret for signing Cloud Account session tokens |
| `ANILIST_CLIENT_ID` | — | AniList OAuth Client ID for 1-click user login & sync |
| `GISCUS_REPO` | — | GitHub repo (`owner/repo`) for Giscus episode comments |
| `GISCUS_REPO_ID` | — | Giscus repository ID |
| `GISCUS_CATEGORY` | — | Giscus discussion category name |
| `GISCUS_CATEGORY_ID` | — | Giscus discussion category ID |
| `DISQUS_SHORTNAME` | — | Disqus shortname (used if Giscus vars are not set) |
| `AD_ENABLED` | `true` | Set to `false` to disable all ad slots globally |
| `AD_NATIVE_HTML` | — | Native banner HTML/script snippet |
| `AD_BANNER_TOP_HTML` | — | Horizontal banner HTML/script snippet |
| `AD_BANNER_FOOTER_HTML` | — | Footer banner HTML/script snippet |
| `AD_HEAD_SCRIPT` | — | Global `<script>` tag or URL (e.g. Social Bar) |
| `SUPPORT_URL` | — | Optional Ko-fi / Buy Me a Coffee / PayPal / Telegram URL |
| `TELEGRAM_BOT_TOKEN` | — | Bot token from `@BotFather` for 3-hour live user count broadcasts & admin bot |
| `TELEGRAM_CHANNEL_ID` | — | Main Telegram channel (`@channel` or `-100...`) for 3h status broadcasts & automatic fallback episode/sequel posts for anime without a dedicated channel |
| `TELEGRAM_ADMIN_IDS` | — | Comma-separated Telegram user IDs allowed to open the inline admin control panel (`/start`, `/menu`, `/admin`) and run admin commands (`/broadcast`, `/announce`, `/stats`, `/toggleads`, `/clearcache`, plus multi-channel autoposter `/watch`, `/unwatch`, `/watchers`, `/testpost`, `/checkupdates`) |
| `PUBLIC_SITE_URL` | `https://ani3lix.up.railway.app/` | Link included in Telegram status broadcasts |
| `TELEGRAM_CHANNEL_URL` | — | Optional invite link (`https://t.me/...`) shown in Settings → About |
| `ANIVEXA_API_URL` | *(embedded)* | Set only if pointing to an external Anivexa-API instance |

---

## 💻 Local Development

```bash
pnpm install
pnpm dev
```

- **Frontend (Vite)**: `http://localhost:5173`
- **Backend + Stream Proxy**: `http://localhost:4001`

### Production Build & API Sync
```bash
pnpm sync:api
pnpm build
pnpm start
```

---

<div align="center">
Built with React, Tailwind CSS, hls.js, AniList, and Anivexa-API.
</div>
