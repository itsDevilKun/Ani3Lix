# Anivexa Web

An anime streaming website backed by [Anivexa-API](../anivexa-api) and AniList.

## Features
- **Home**: Trending spotlight carousel, Continue Watching, Seasonal, Popular, and Top Rated anime.
- **Browse & Search**: Instant search dropdown + full browse page with genre, format, status, and sort filters.
- **Multi-Provider Streaming**: Queries all 12 Anivexa-API providers (`anizone`, `anihq`, `reanime`, `anikoto`, `pahenime`, `aniwaves`, `animenosub`, `animegg`, `kaa`, `animedunya`, `animeonsen`, `anipm`) with Sub/Dub switching and server selection.
- **Built-in Stream Proxy**:
  - Proxies HLS `.m3u8` playlists, sub-playlists, encryption keys, segments, MP4s, and subtitles with `Referer`/`Origin` header injection and CORS headers.
  - Implements FlixCloud manifest XOR decryption and `HD-2` PNG/WebP image-segment unwrapping.
- **Custom HLS.js Player**: Quality level selector, subtitle track selector, keyboard shortcuts (`Space`/`K`, `F`, `M`, `Left`/`Right`), Auto-Next episode, and Watch History / Watchlist saved in `localStorage`.

## Running Locally

### Start API + Proxy + Frontend together
```bash
pnpm dev:all
```
- Anivexa-API: `http://localhost:4000`
- Proxy Server: `http://localhost:4001`
- Vite Frontend: `http://localhost:5173`

### Production build
```bash
pnpm build
pnpm start
```
Then open `http://localhost:4001` (with `anivexa-api` running on port `4000`).
