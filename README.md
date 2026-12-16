<div align="center">

<img src="./public/og-banner.jpg" alt="Ani3Lix Banner" width="100%" style="border-radius: 16px;" />

# Ani3Lix

**Modern Liquid Glass Anime Streaming Web App**

[![Live Site](https://img.shields.io/badge/Live-ani3lix.cv-e11d48?style=for-the-badge)](https://ani3lix.cv/)
[![Version](https://img.shields.io/badge/Version-2.5.2-18181b?style=for-the-badge)](./src/lib/changelog.js)
[![Node](https://img.shields.io/badge/Node-%3E%3D20-16a34a?style=for-the-badge)](https://nodejs.org/)

</div>

---

## Overview

Ani3Lix is a full-stack, mobile-first anime streaming platform built with React, Tailwind CSS, and a unified Node.js server (`server/proxy.js`). It embeds the `Anivexa-API` 14-provider engine in-process, persists user data and community features in **Neon PostgreSQL**, and ships with a full **Telegram Bot & Channel Autoposter**.

---

## Features

### Streaming & Player
- **14-Provider Multi-Source Fallback:** Stage 1 fast providers + Stage 2 fallback across Sub & Dub with on-the-fly `.ass`/`.ssa` → WebVTT subtitle conversion and HLS/MP4 proxying.
- **Custom Liquid Glass Player:** Double-tap seek, mobile swipe gestures (brightness, volume, scrub), playback speed, S/M/L subtitle sizing, fullscreen landscape lock, and Picture-in-Picture.
- **AniSkip + Undo:** Automatic OP/ED intro/outro skipping with an instant Undo toast.
- **Persistent Mini Player & 85% Preloading:** Floating mini player across pages plus automatic next-episode stream manifest preloading at 85% progress.

### Accounts, Sync & Playlists
- **Ani3Lix Cloud Accounts & AniList OAuth:** Cross-device watchlist, watch history, and automatic AniList episode progress sync.
- **Shareable Public Playlists (`/playlist/:id`):** Create custom playlists in your Profile or Watch page, share a public link, and let anyone import playlists into their own library.
- **JSON Backup & Restore:** Full local export/import for watchlists, history, and playlists.

### Community & Discovery
- **Authenticated Posting:** Global Live Chat, Episode Comments, and spoiler-masked 1–10 Community Reviews (requires sign-in to post).
- **Live Pulse & Episode Polls:** Real-time watching activity and per-episode viewer ratings.
- **Catalog & 7-Day Schedule:** Filter by genre, format, season, year, and country, or track upcoming simulcasts with live countdowns.

### Design, PWA & SEO
- **6 Liquid Glass Themes:** Crimson Rose (default), Violet, Ocean, Emerald, Sunset Gold, and Sakura.
- **PWA Ready:** Install prompt banner for Android/iOS Home Screen + Telegram Mini App support.
- **Technical & AI SEO:** Dynamic `/sitemap.xml`, `/robots.txt`, `/llms.txt`, JSON-LD (`WebSite`, `TVSeries`, `Movie`), and server-side Open Graph previews on `/watch/:id`.

### Telegram Bot & Multi-Channel Autoposter
- **Inline Admin Control Panel (`/start`, `/menu`, `/admin`):** Search & post episodes manually, customize post style/quality lines, manage channel rules, and view live health stats.
- **10-Minute Autoposter & Sequel Alerts:** Automatically posts new episodes and sequel announcements to dedicated subscribed channels, with an optional main-channel fallback feed for unsubscribed airing anime.

---

## Project Structure

```text
anivexa-web/
├── server/
│   ├── proxy.js        # Unified HTTP server, stream/image proxy, SSR SEO, API & Telegram bot
│   └── db.js           # Neon PostgreSQL persistence layer (+ one-time Upstash migration)
├── src/
│   ├── components/     # VideoPlayer, MiniPlayer, GlobalChatDrawer, ReviewsSection, PwaInstallBanner, etc.
│   ├── pages/          # HomePage, BrowsePage, SchedulePage, WatchPage, ProfilePage, PlaylistPage, SettingsPage
│   └── lib/            # api.js, storage.js, cloudSync.js, anilistSync.js, seo.js, changelog.js
├── public/             # og-banner.jpg, icon.svg, manifest.json, robots.txt, llms.txt
├── scripts/
│   └── sync-api.mjs    # Syncs upstream Anivexa-API into backend/ during build
└── railway.json        # Railway build & start configuration
```

---

## Local Development

**Requirements:** Node.js `>= 20` and `pnpm`

```bash
# 1. Install dependencies
pnpm install

# 2. Sync the embedded Anivexa-API router into backend/
pnpm sync:api

# 3. Start backend proxy + Vite dev server
pnpm dev
```

For a production build:

```bash
NODE_OPTIONS="--max-old-space-size=512" pnpm build
pnpm start
```

---

## Deployment (Railway + Neon PostgreSQL)

1. Create a free PostgreSQL database on **[Neon](https://neon.tech)** and copy the connection string (`postgresql://...`).
2. Deploy `itsDevilKun/Ani3Lix` on **[Railway](https://railway.com)** — `railway.json` runs `node scripts/sync-api.mjs && pnpm build` and starts `node server/proxy.js` automatically.
3. Add `DATABASE_URL` (and any optional variables below) in **Railway → Variables**.

### Environment Variables

| Variable | Default | Description |
|---|---|---|
| `DATABASE_URL` | — | **Recommended:** Neon PostgreSQL connection string (auto-creates tables on boot) |
| `PUBLIC_SITE_URL` | `https://ani3lix.cv` | Canonical site URL used in Telegram posts, broadcasts, and SEO routes |
| `INDEXNOW_KEY` | — | Optional IndexNow API key for instant Bing/DuckDuckGo/Yandex indexing (`/<key>.txt`) |
| `AUTH_SECRET` | *(auto)* | Optional HMAC secret for signing Cloud Account session tokens |
| `ANILIST_CLIENT_ID` | — | AniList OAuth Client ID for 1-click user login & progress sync |
| `CACHE_ENABLED` | `true` | Enables Anivexa-API in-memory & disk caching |
| `TELEGRAM_BOT_TOKEN` | — | Bot token from `@BotFather` for admin panel, broadcasts & autoposter |
| `TELEGRAM_CHANNEL_ID` | — | Main Telegram channel (`@channel` or `-100...`) for broadcasts & fallback feed |
| `TELEGRAM_ADMIN_IDS` | — | Comma-separated Telegram user IDs allowed to access `/admin` |
| `TELEGRAM_CHANNEL_URL` | — | Optional invite link (`https://t.me/...`) shown in Settings → About and footer |
| `REDDIT_URL` | `https://www.reddit.com/r/Ani3LixClan` | Official subreddit link shown in the site footer |
| `GISCUS_REPO` / `GISCUS_REPO_ID` / `GISCUS_CATEGORY` / `GISCUS_CATEGORY_ID` | — | Optional GitHub Giscus comments configuration |
| `DISQUS_SHORTNAME` | — | Optional Disqus shortname (fallback when Giscus is not set) |
| `AD_ENABLED` | `true` | Set to `false` to disable all ad slots globally |
| `AD_NATIVE_HTML` / `AD_BANNER_TOP_HTML` / `AD_BANNER_FOOTER_HTML` / `AD_HEAD_SCRIPT` | — | Optional ad slot HTML/script snippets |
| `SITE_ANNOUNCEMENT` | — | Optional fallback Home page announcement banner (`Message \| https://link`); live updates via `/siteannounce` in Telegram bot |
| `SUPPORT_URL` | — | Optional donation/support link in the footer |
| `ANIVEXA_API_URL` | *(embedded)* | Optional external Anivexa-API URL |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | — | Legacy fallback / one-time migration source into Neon on first boot |
