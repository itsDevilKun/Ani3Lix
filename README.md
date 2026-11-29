<div align="center">

<img src="public/icon.svg" width="84" height="84" alt="Ani3Lix Logo" />

# Ani3Lix

**Modern Liquid Glass Anime Streaming Web App**

[![Live Demo](https://img.shields.io/badge/Live-ani3lix.up.railway.app-7c3aed?style=for-the-badge)](https://ani3lix.up.railway.app/)
[![GitHub Repo](https://img.shields.io/badge/GitHub-itsDevilKun%2FAni3Lix-181717?style=for-the-badge&logo=github)](https://github.com/itsDevilKun/Ani3Lix)
[![Powered by Anivexa-API](https://img.shields.io/badge/API-Anivexa--API%202.3-4f46e5?style=for-the-badge)](https://github.com/itsDevilKun/Anivexa-API)

</div>

---

## ✨ Features

- **Liquid Glass UI & 6 Live Themes**: Frosted-glass surfaces with ambient backdrop refraction and 6 switchable themes (*Violet Night*, *Crimson Rose*, *Ocean Cyan*, *Emerald Jade*, *Sunset Gold*, *Sakura Pink*).
- **Custom Frosted-Glass Video Player**:
  - Built on `hls.js` with quality level switching, playback speed (`0.75x`–`2x`), PiP, and desktop volume slider.
  - Mobile double-tap seek (`±10s`), fullscreen landscape orientation lock, and `S / M / L` subtitle sizing.
  - **AniSkip** intro/outro detection + **Auto-Skip** toggle + `+85s Skip OP` quick fallback.
  - Automatic server & embed fallback if a source fails.
- **Multi-Provider Aggregation (12 Providers)**:
  - Progressive 2-stage loading prioritizes fast primary providers (`reanime`, `anihq`, `pahenime`, `anizone`) so playback starts immediately while remaining providers load in the background.
  - Sub/Dub switching and **Preferred Provider Memory** saved in `localStorage`.
- **Built-In Stream & Subtitle Proxy**:
  - Proxies HLS `.m3u8` playlists, segments, MP4s, and subtitles with `Referer`/`Origin` header injection and CORS headers.
  - Decrypts **FlixCloud** playlists and unwraps `HD-2` PNG/WebP image-wrapped segments.
  - Converts `.ass` / `.ssa` subtitles to WebVTT on the fly.
- **Discovery, Schedule & Portability**:
  - **Home**: Hero spotlight carousel, Continue Watching, Trending, Seasonal, Popular, and Top Rated.
  - **Catalog (`/browse`)**: Search + Genre, Format, Status, Sort filters, and **Surprise Me** random picker.
  - **Airing Schedule (`/schedule`)**: 7-day release calendar with airing times and live countdowns.
  - **Watch Page**: **Seasons & Related** row, Recommendations, and cross-platform IDs (`AniList`, `MAL`, `Kitsu`, `AniDB`, `TMDB`).
  - **Watchlist & Backup (`/mylist`)**: Watchlist, Watch History, and JSON **Export / Import** backup.
  - **What's New Notifications**: Automatic release-notes modal on new deployments + navbar Bell history.
  - **PWA Ready**: Installable to mobile home screens for full-screen playback.

---

## 🏗️ Architecture

**Ani3Lix** runs as a single unified Node.js service:

```
Browser / PWA (React + Vite + Tailwind + hls.js)
        │
        ▼
Unified Server (server/proxy.js)
 ├── /                  → Serves production Vite bundle (dist/)
 ├── /api/anilist/*     → Cached AniList GraphQL (home, search, detail, schedule)
 ├── /api/aniskip/*     → Cached AniSkip v2 intro/outro timestamps
 ├── /api/anivexa/*     → Embedded Anivexa-API 2.3 (backend/index.js)
 └── /api/proxy/*       → HLS/MP4/ASS→VTT proxy & FlixCloud decryptor
```

---

## 🚀 Deploy to Railway (1-Click Unified Service)

1. Push this repository to GitHub.
2. In **[Railway](https://railway.com)**: **New Project → Deploy from GitHub repo** → select `itsDevilKun/Ani3Lix`.
3. Railway uses `railway.json` (`pnpm build` → `pnpm start`) automatically.
4. Go to **Settings → Networking → Generate Domain** and set the target port to match `PORT` (default `8080` on Railway).

### Optional Environment Variables
| Variable | Default | Description |
|---|---|---|
| `CACHE_ENABLED` | `true` | Enables Anivexa-API in-memory & disk caching |
| `UPSTASH_REDIS_REST_URL` | — | Optional Upstash Redis URL for persistent cache across deploys |
| `UPSTASH_REDIS_REST_TOKEN` | — | Optional Upstash Redis token |
| `ANIVEXA_API_URL` | *(embedded)* | Set only if pointing to an external Anivexa-API instance |

---

## 💻 Local Development

```bash
pnpm install
pnpm dev
```

- **Frontend (Vite)**: `http://localhost:5173`
- **Backend + Stream Proxy**: `http://localhost:4001`

### Production Build
```bash
pnpm build
pnpm start
```

---

<div align="center">
Built with React, Tailwind CSS, hls.js, AniList, and Anivexa-API.
</div>
