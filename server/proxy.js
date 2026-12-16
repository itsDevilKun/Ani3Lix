import "dotenv/config";
import http from "node:http";
import { Readable } from "node:stream";
import { readFileSync, existsSync, statSync } from "node:fs";
import { dirname, join, extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { lookup as dnsLookup } from "node:dns/promises";
import { isIP } from "node:net";
import { randomBytes, scryptSync, timingSafeEqual, createHmac } from "node:crypto";
import { CLOUD_ENABLED, DB_BACKEND, initDatabase, redisCmd } from "./db.js";

// Enable in-memory + disk caching in Anivexa-API by default unless explicitly disabled
if (!process.env.CACHE_ENABLED) {
  process.env.CACHE_ENABLED = "true";
}
const { default: anivexaWorker } = await import("../backend/index.js");

const __dir = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = join(__dir, "..");
const DIST_DIR = resolve(ROOT_DIR, "dist");

const PORT = Number(process.env.PORT) || 4001;
const INDEXNOW_KEY = (process.env.INDEXNOW_KEY || "").trim();
const ANIVEXA_API_URL = process.env.ANIVEXA_API_URL
  ? process.env.ANIVEXA_API_URL.replace(/\/+$/, "")
  : null;
const ANILIST_ENDPOINT = "https://graphql.anilist.co";
const DEFAULT_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

// Active user session tracking (5-minute active window) & Telegram 3-hour stats broadcast
const ACTIVE_WINDOW_MS = 5 * 60_000;
const MAX_ACTIVE_SESSIONS = 10_000;
const activeSessions = new Map();
let peakActiveToday = 0;
let peakDayKey = new Date().toISOString().slice(0, 10);
const SERVER_START_MS = Date.now();

function getClientIp(req) {
  const realIp = req.headers["cf-connecting-ip"] || req.headers["x-real-ip"];
  if (typeof realIp === "string" && realIp.trim()) return realIp.trim();
  const xff = req.headers["x-forwarded-for"];
  if (typeof xff === "string" && xff.trim()) {
    const parts = xff.split(",").map((s) => s.trim()).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  return req.socket?.remoteAddress || "anon";
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

let peakLoadedDay = "";

async function syncPeakTodayFromDb(dayKey = peakDayKey) {
  if (!CLOUD_ENABLED || peakLoadedDay === dayKey) return;
  peakLoadedDay = dayKey;
  try {
    const raw = await redisCmd(["GET", `ani3lix:stats:peak:${dayKey}`]);
    const saved = Number(raw) || 0;
    if (dayKey === peakDayKey && saved > peakActiveToday) {
      peakActiveToday = saved;
    }
  } catch {}
}

function persistPeakToday(dayKey, val) {
  if (!CLOUD_ENABLED) return;
  redisCmd(["SET", `ani3lix:stats:peak:${dayKey}`, String(val), "EX", 172800]).catch(() => {});
}

function pruneAndCountActiveUsers() {
  const now = Date.now();
  const todayKey = new Date(now).toISOString().slice(0, 10);
  if (todayKey !== peakDayKey) {
    peakDayKey = todayKey;
    peakActiveToday = 0;
    syncPeakTodayFromDb(todayKey);
  } else if (peakLoadedDay !== todayKey) {
    syncPeakTodayFromDb(todayKey);
  }
  for (const [sid, ts] of activeSessions.entries()) {
    if (now - ts > ACTIVE_WINDOW_MS) activeSessions.delete(sid);
  }
  const count = activeSessions.size;
  if (count > peakActiveToday) {
    peakActiveToday = count;
    persistPeakToday(peakDayKey, peakActiveToday);
  }
  return count;
}

function recordSessionPing(req, sid) {
  const ip = getClientIp(req);
  const cleanSid = typeof sid === "string" ? sid.trim().slice(0, 64) : "";
  const key = cleanSid ? `${ip}:${cleanSid}` : `${ip}:${(req.headers["user-agent"] || "").slice(0, 40)}`;
  if (!activeSessions.has(key) && activeSessions.size >= MAX_ACTIVE_SESSIONS) {
    pruneAndCountActiveUsers();
    if (activeSessions.size >= MAX_ACTIVE_SESSIONS) {
      const oldest = activeSessions.keys().next().value;
      if (oldest) activeSessions.delete(oldest);
    }
  }
  activeSessions.set(key, Date.now());
  return pruneAndCountActiveUsers();
}

// In-memory sliding-window rate limiter (zero DB/Redis overhead on high-volume streams)
const rateBuckets = new Map();

function checkMemoryRateLimit(bucket, ip, maxRequests, windowMs) {
  const now = Date.now();
  const key = `${bucket}:${ip}`;
  if (rateBuckets.size > 20_000) {
    for (const [k, v] of rateBuckets.entries()) {
      if (now > v.resetAt) rateBuckets.delete(k);
    }
  }
  let entry = rateBuckets.get(key);
  if (!entry || now > entry.resetAt) {
    entry = { count: 0, resetAt: now + windowMs };
    rateBuckets.set(key, entry);
  }
  entry.count += 1;
  return entry.count <= maxRequests;
}

async function checkRateLimit(bucket, req, maxRequests, windowMs = 60_000) {
  return checkMemoryRateLimit(bucket, getClientIp(req), maxRequests, windowMs);
}

async function sendTelegramStatsBroadcast() {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const channelId = process.env.TELEGRAM_CHANNEL_ID;
  if (!botToken || !channelId) return;

  const activeUsers = pruneAndCountActiveUsers();
  const uptimeHrs = Math.max(0.1, (Date.now() - SERVER_START_MS) / 3600_000).toFixed(1);
  const rawSiteUrl = process.env.PUBLIC_SITE_URL || "https://ani3lix.cv/";
  const safeSiteUrl = /^https?:\/\//i.test(rawSiteUrl) ? escapeHtml(rawSiteUrl) : "https://ani3lix.cv/";
  const text = [
    `📊 <b>Ani3Lix Live Status</b>`,
    ``,
    `👥 <b>Currently Watching / Online:</b> ${activeUsers} user${activeUsers === 1 ? "" : "s"}`,
    `🔥 <b>Peak Today:</b> ${peakActiveToday} user${peakActiveToday === 1 ? "" : "s"}`,
    `⏱️ <b>Uptime:</b> ${uptimeHrs}h`,
    ``,
    `🔗 <a href="${safeSiteUrl}">Open Ani3Lix</a>`,
  ].join("\n");

  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: channelId,
        text,
        parse_mode: "HTML",
        disable_web_page_preview: true,
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.error("[telegram] Broadcast failed:", res.status, errText.slice(0, 200));
    } else {
      console.log(`[telegram] Broadcast sent (active: ${activeUsers}, peak: ${peakActiveToday})`);
    }
  } catch (err) {
    console.error("[telegram] Broadcast error:", err.message);
    return false;
  }
  return true;
}

let runtimeAdsOverride; // undefined = not loaded, null = use env, boolean = override
const ADS_OVERRIDE_KEY = "ani3lix:runtime:ads_enabled";

async function getAdsEnabled() {
  if (runtimeAdsOverride === undefined) {
    if (CLOUD_ENABLED) {
      try {
        const raw = await redisCmd(["GET", ADS_OVERRIDE_KEY]);
        if (raw === "true") runtimeAdsOverride = true;
        else if (raw === "false") runtimeAdsOverride = false;
        else runtimeAdsOverride = null;
      } catch {
        runtimeAdsOverride = null;
      }
    } else {
      runtimeAdsOverride = null;
    }
  }
  return runtimeAdsOverride !== null ? runtimeAdsOverride : process.env.AD_ENABLED !== "false";
}

async function setAdsEnabled(val) {
  runtimeAdsOverride = Boolean(val);
  if (CLOUD_ENABLED) {
    try {
      await redisCmd(["SET", ADS_OVERRIDE_KEY, runtimeAdsOverride ? "true" : "false"]);
    } catch {}
  }
  return runtimeAdsOverride;
}
const SITE_ANNOUNCEMENT_KEY = "ani3lix:site_announcement";
let siteAnnouncementCache; // undefined = not loaded, null = none, object = active

function parseAnnouncementInput(rawText) {
  const clean = String(rawText || "").trim();
  if (!clean || /^(clear|off|none|remove)$/i.test(clean)) return null;
  const parts = clean.split("|").map((s) => s.trim());
  const text = (parts[0] || "").slice(0, 280);
  const linkRaw = parts[1] || "";
  const link = /^https?:\/\//i.test(linkRaw) ? linkRaw.slice(0, 300) : "";
  if (!text) return null;
  return {
    id: `${Date.now()}`,
    text,
    link,
    updatedAt: Date.now(),
  };
}

async function getSiteAnnouncement() {
  if (siteAnnouncementCache !== undefined) return siteAnnouncementCache;
  if (CLOUD_ENABLED) {
    try {
      const raw = await redisCmd(["GET", SITE_ANNOUNCEMENT_KEY]);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.text) {
          siteAnnouncementCache = parsed;
          return siteAnnouncementCache;
        }
      }
    } catch {}
  }
  const envVal = (process.env.SITE_ANNOUNCEMENT || "").trim();
  if (envVal) {
    const parsed = parseAnnouncementInput(envVal);
    if (parsed) {
      parsed.id = `env:${envVal.slice(0, 40)}`;
      siteAnnouncementCache = parsed;
      return siteAnnouncementCache;
    }
  }
  siteAnnouncementCache = null;
  return null;
}

async function setSiteAnnouncement(rawText) {
  const next = parseAnnouncementInput(rawText);
  siteAnnouncementCache = next;
  if (CLOUD_ENABLED) {
    await redisCmd([
      "SET",
      SITE_ANNOUNCEMENT_KEY,
      next ? JSON.stringify(next) : "",
    ]);
  }
  return next;
}

async function tgCall(botToken, method, body) {
  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(12_000),
    });
    return await res.json().catch(() => null);
  } catch (err) {
    console.warn(`[telegram] ${method} failed:`, err?.message || err);
    return null;
  }
}

let autopostRulesMem = {};
const autopostPostedEpMem = new Map();
const autopostSequelsMem = new Map();

function getPublicSiteUrl() {
  const raw = process.env.PUBLIC_SITE_URL || "https://ani3lix.cv";
  return /^https?:\/\//i.test(raw) ? raw.replace(/\/+$/, "") : "https://ani3lix.cv";
}

let autopostRulesLoaded = false;
let botSettingsLoaded = false;
let mainFeedLoaded = false;

async function getAutopostRules() {
  if (!autopostRulesLoaded && CLOUD_ENABLED) {
    const raw = await redisCmd(["GET", "ani3lix:tg:watchers"]);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          autopostRulesMem = parsed;
        }
      } catch {}
    }
    autopostRulesLoaded = true;
  }
  return autopostRulesMem;
}

async function saveAutopostRules(rules) {
  autopostRulesMem = rules;
  autopostRulesLoaded = true;
  if (CLOUD_ENABLED) {
    await redisCmd(["SET", "ani3lix:tg:watchers", JSON.stringify(rules)]);
  }
}

async function getPostedEp(channelId, animeId) {
  const key = `${channelId}:${animeId}`;
  if (autopostPostedEpMem.has(key)) {
    return autopostPostedEpMem.get(key) || 0;
  }
  if (CLOUD_ENABLED) {
    const val = await redisCmd(["GET", `ani3lix:tg:posted:${key}`]);
    const ep = val !== null && val !== undefined ? Number(val) || 0 : 0;
    autopostPostedEpMem.set(key, ep);
    return ep;
  }
  return 0;
}

async function setPostedEp(channelId, animeId, ep) {
  const key = `${channelId}:${animeId}`;
  autopostPostedEpMem.set(key, ep);
  if (CLOUD_ENABLED) {
    await redisCmd(["SET", `ani3lix:tg:posted:${key}`, String(ep)]);
  }
}

async function getKnownSequels(animeId) {
  const k = String(animeId);
  if (autopostSequelsMem.has(k)) {
    return autopostSequelsMem.get(k);
  }
  if (CLOUD_ENABLED) {
    const raw = await redisCmd(["GET", `ani3lix:tg:sequels:${animeId}`]);
    if (raw) {
      try {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          const ids = arr.map(Number);
          autopostSequelsMem.set(k, ids);
          return ids;
        }
      } catch {}
    }
    autopostSequelsMem.set(k, null);
  }
  return null;
}

let botSettingsMem = {
  postStyle: "clean", // "clean" | "detailed" | "hype"
  includeEpTitle: true,
  sequelAlerts: true,
  qualityLine: "Sub & Dub · 1080p HD",
};

async function getBotSettings() {
  if (!botSettingsLoaded && CLOUD_ENABLED) {
    const raw = await redisCmd(["GET", "ani3lix:tg:settings"]);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          botSettingsMem = { ...botSettingsMem, ...parsed };
        }
      } catch {}
    }
    botSettingsLoaded = true;
  }
  return botSettingsMem;
}

async function saveBotSettings(patch) {
  const cur = await getBotSettings();
  const next = { ...cur, ...patch };
  botSettingsMem = next;
  botSettingsLoaded = true;
  if (CLOUD_ENABLED) {
    await redisCmd(["SET", "ani3lix:tg:settings", JSON.stringify(next)]);
  }
  return next;
}

async function setKnownSequels(animeId, ids) {
  const clean = [...new Set(ids.map(Number).filter(Boolean))];
  autopostSequelsMem.set(String(animeId), clean);
  if (CLOUD_ENABLED) {
    await redisCmd(["SET", `ani3lix:tg:sequels:${animeId}`, JSON.stringify(clean)]);
  }
}

async function fetchAniListAnimeForAutopost(idOrQuery) {
  const isId = /^\d+$/.test(String(idOrQuery).trim());
  const fields = `id title { english romaji } description(asHtml: false) coverImage { extraLarge large } bannerImage format status episodes averageScore genres nextAiringEpisode { episode airingAt } relations { edges { relationType node { id type status format title { english romaji } coverImage { extraLarge large } } } }`;
  const query = isId
    ? `query ($id: Int) { Media(id: $id, type: ANIME) { ${fields} } }`
    : `query ($search: String) { Media(search: $search, type: ANIME, sort: POPULARITY_DESC) { ${fields} } }`;
  const variables = isId ? { id: Number(idOrQuery) } : { search: String(idOrQuery).trim() };
  const r = await fetch(ANILIST_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) return null;
  const j = await r.json().catch(() => null);
  return j?.data?.Media || null;
}

async function searchAniListAnimeList(search) {
  const query = `query ($search: String) { Page(page: 1, perPage: 4) { media(search: $search, type: ANIME, sort: POPULARITY_DESC) { id title { english romaji } format status episodes averageScore seasonYear } } }`;
  const r = await fetch(ANILIST_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ query, variables: { search: String(search).trim() } }),
    signal: AbortSignal.timeout(6000),
  });
  if (!r.ok) return [];
  const j = await r.json().catch(() => null);
  return j?.data?.Page?.media || [];
}

function normalizeTelegramChannel(ch) {
  let s = String(ch || "").trim();
  const tmeMatch = s.match(/^(?:https?:\/\/)?(?:t\.me|telegram\.me)\/([a-zA-Z0-9_]{4,})/i);
  if (tmeMatch) s = `@${tmeMatch[1]}`;
  if (s && !s.startsWith("@") && !/^-?\d+$/.test(s)) {
    s = `@${s}`;
  }
  return s;
}

async function fetchAniZipEpisodeTitle(animeId, epNumber) {
  const key = `anizip:${animeId}`;
  let data = await getCachedPersistent(key, 60 * 60_000);
  if (!data) {
    try {
      const r = await fetch(`https://api.ani.zip/mappings?anilist_id=${animeId}`, {
        signal: AbortSignal.timeout(2500),
      });
      if (r.ok) {
        data = await r.json();
        setCached(key, data, 60 * 60_000);
      }
    } catch {
      return "";
    }
  }
  const ep = data?.episodes?.[String(epNumber)];
  const raw = ep?.title?.en || ep?.title?.["x-jat"] || "";
  return raw && !/^episode\s+\d+$/i.test(raw.trim()) ? raw.trim() : "";
}

async function sendChannelPhotoPost(botToken, channelId, photoUrl, caption, buttonText, buttonUrl) {
  const targetChatId = normalizeTelegramChannel(channelId);
  const reply_markup = {
    inline_keyboard: [[{ text: buttonText, url: buttonUrl }]],
  };
  if (photoUrl && /^https?:\/\//i.test(photoUrl)) {
    const res = await tgCall(botToken, "sendPhoto", {
      chat_id: targetChatId,
      photo: photoUrl,
      caption,
      parse_mode: "HTML",
      reply_markup,
    });
    if (res?.ok) return res;
  }
  return tgCall(botToken, "sendMessage", {
    chat_id: targetChatId,
    text: caption,
    parse_mode: "HTML",
    disable_web_page_preview: false,
    reply_markup,
  });
}

async function postAnimeEpisodeToChannel(botToken, channelId, media, epNumber) {
  const siteUrl = getPublicSiteUrl();
  const settings = await getBotSettings();
  const title = media.title?.english || media.title?.romaji || `Anime #${media.id}`;
  const epTitle = settings.includeEpTitle ? await fetchAniZipEpisodeTitle(media.id, epNumber) : "";
  const lines = [];

  if (settings.postStyle === "hype") {
    lines.push(`🔥 <b>NEW EPISODE OUT NOW!</b>`);
    lines.push(`🎬 <b>${escapeHtml(title)} — Episode ${epNumber}</b>`);
  } else {
    lines.push(`<b>${escapeHtml(title)} — Episode ${epNumber}</b>`);
  }
  if (epTitle) lines.push(`<i>"${escapeHtml(epTitle)}"</i>`);

  if (settings.postStyle === "detailed") {
    const meta = [
      media.averageScore ? `⭐ ${media.averageScore}%` : "",
      media.format || "TV",
      Array.isArray(media.genres) && media.genres.length ? media.genres.slice(0, 3).join(", ") : "",
    ].filter(Boolean);
    if (meta.length) lines.push(escapeHtml(meta.join(" · ")));
  }

  if (settings.qualityLine && settings.qualityLine !== "Off") {
    lines.push(``);
    lines.push(`🎙 <b>Audio:</b> ${escapeHtml(settings.qualityLine)}`);
  }

  const caption = lines.join("\n");
  const photo = media.coverImage?.extraLarge || media.coverImage?.large || media.bannerImage || "";
  return sendChannelPhotoPost(
    botToken,
    channelId,
    photo,
    caption,
    `▶ Watch Episode ${epNumber}`,
    `${siteUrl}/watch/${media.id}?ep=${epNumber}`
  );
}

async function postSequelToChannel(botToken, channelId, parentTitle, sequelNode) {
  const siteUrl = getPublicSiteUrl();
  const seqTitle = sequelNode.title?.english || sequelNode.title?.romaji || `Anime #${sequelNode.id}`;
  const statusLabel = String(sequelNode.status || "ANNOUNCED").replace(/_/g, " ");
  const caption = [
    `🚨 <b>New Sequel: ${escapeHtml(seqTitle)}</b>`,
    `Sequel to <b>${escapeHtml(parentTitle)}</b> · ${escapeHtml(statusLabel)} (${escapeHtml(sequelNode.format || "TV")})`,
  ].join("\n");
  const photo = sequelNode.coverImage?.extraLarge || sequelNode.coverImage?.large || "";
  return sendChannelPhotoPost(
    botToken,
    channelId,
    photo,
    caption,
    `🔗 Open on Ani3Lix`,
    `${siteUrl}/watch/${sequelNode.id}`
  );
}

let mainFeedEnabledMem = true;

async function isMainFeedEnabled() {
  if (!process.env.TELEGRAM_CHANNEL_ID) return false;
  if (!mainFeedLoaded && CLOUD_ENABLED) {
    const val = await redisCmd(["GET", "ani3lix:tg:main_feed"]);
    if (val === "0" || val === "false") mainFeedEnabledMem = false;
    else if (val === "1" || val === "true") mainFeedEnabledMem = true;
    mainFeedLoaded = true;
  }
  return mainFeedEnabledMem;
}

async function setMainFeedEnabled(enabled) {
  mainFeedEnabledMem = Boolean(enabled);
  mainFeedLoaded = true;
  if (CLOUD_ENABLED) {
    await redisCmd(["SET", "ani3lix:tg:main_feed", enabled ? "1" : "0"]);
  }
}

async function fetchRecentlyAiredEpisodes() {
  const nowSec = Math.floor(Date.now() / 1000);
  const query = `query ($from: Int, $to: Int) { Page(page: 1, perPage: 25) { airingSchedules(airingAt_greater: $from, airingAt_lesser: $to, sort: TIME_DESC) { episode airingAt media { id type isAdult format status episodes averageScore title { english romaji } coverImage { extraLarge large } bannerImage relations { edges { relationType node { id type status format title { english romaji } coverImage { extraLarge large } } } } } } } }`;
  try {
    const r = await fetch(ANILIST_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ query, variables: { from: nowSec - 3600, to: nowSec } }),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) return [];
    const j = await r.json().catch(() => null);
    return j?.data?.Page?.airingSchedules || [];
  } catch {
    return [];
  }
}

async function runMainFeedCheck(botToken, rules) {
  const mainChannel = process.env.TELEGRAM_CHANNEL_ID;
  if (!mainChannel || !botToken) return { scanned: 0, posted: 0 };
  const settings = await getBotSettings();
  const schedules = await fetchRecentlyAiredEpisodes();
  let mainPosted = 0;

  for (const slot of schedules) {
    if (mainPosted >= 5) break;
    const m = slot?.media;
    const ep = Number(slot?.episode) || 0;
    if (!m?.id || !ep || m.type !== "ANIME" || m.isAdult) continue;
    const idKey = String(m.id);
    if (rules[idKey]?.channels?.length > 0) continue;

    const prevEp = await getPostedEp(mainChannel, idKey);
    if (ep > prevEp) {
      const res = await postAnimeEpisodeToChannel(botToken, mainChannel, m, ep);
      if (res?.ok) {
        await setPostedEp(mainChannel, idKey, ep);
        mainPosted++;
        await new Promise((r) => setTimeout(r, 600));
      }
    }

    if (settings.sequelAlerts) {
      const sequelEdges = (m.relations?.edges || []).filter(
        (e) => e?.relationType === "SEQUEL" && e?.node?.type === "ANIME" && e?.node?.id
      );
      const currentSequelIds = sequelEdges.map((e) => Number(e.node.id));
      const known = await getKnownSequels(idKey);
      if (known === null) {
        await setKnownSequels(idKey, currentSequelIds);
      } else {
        const newSequels = sequelEdges.filter((e) => !known.includes(Number(e.node.id)));
        if (newSequels.length > 0) {
          const title = m.title?.english || m.title?.romaji || `Anime #${idKey}`;
          for (const edge of newSequels) {
            const res = await postSequelToChannel(botToken, mainChannel, title, edge.node);
            if (res?.ok) mainPosted++;
          }
          await setKnownSequels(idKey, currentSequelIds);
        }
      }
    }
  }
  return { scanned: schedules.length, posted: mainPosted };
}

async function runTelegramAutopostCheck() {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken) return { checked: 0, posted: 0 };
  const rules = await getAutopostRules();
  const settings = await getBotSettings();
  const entries = Object.entries(rules);

  let posted = 0;
  for (const [animeId, rule] of entries) {
    const channels = Array.isArray(rule?.channels) ? rule.channels : [];
    if (channels.length === 0) continue;
    try {
      const media = await fetchAniListAnimeForAutopost(animeId);
      if (!media) continue;
      const title = media.title?.english || media.title?.romaji || rule.title || `Anime #${animeId}`;
      const latestEp = media.nextAiringEpisode?.episode
        ? Math.max(0, Number(media.nextAiringEpisode.episode) - 1)
        : Number(media.episodes) || 0;

      if (latestEp > 0) {
        for (const ch of channels) {
          const prevEp = await getPostedEp(ch, animeId);
          if (latestEp > prevEp) {
            const res = await postAnimeEpisodeToChannel(botToken, ch, media, latestEp);
            if (res?.ok) {
              await setPostedEp(ch, animeId, latestEp);
              posted++;
            }
          }
        }
      }

      if (settings.sequelAlerts) {
        const sequelEdges = (media.relations?.edges || []).filter(
          (e) => e?.relationType === "SEQUEL" && e?.node?.type === "ANIME" && e?.node?.id
        );
        const currentSequelIds = sequelEdges.map((e) => Number(e.node.id));
        const known = await getKnownSequels(animeId);
        if (known === null) {
          await setKnownSequels(animeId, currentSequelIds);
        } else {
          const newSequels = sequelEdges.filter((e) => !known.includes(Number(e.node.id)));
          if (newSequels.length > 0) {
            for (const edge of newSequels) {
              for (const ch of channels) {
                const res = await postSequelToChannel(botToken, ch, title, edge.node);
                if (res?.ok) posted++;
              }
            }
            await setKnownSequels(animeId, currentSequelIds);
          }
        }
      }
    } catch (err) {
      console.error(`[telegram autopost] error for ${animeId}:`, err.message);
    }
  }

  if (process.env.TELEGRAM_CHANNEL_ID && (await isMainFeedEnabled())) {
    try {
      const mainRes = await runMainFeedCheck(botToken, rules);
      posted += mainRes.posted;
    } catch (err) {
      console.error("[telegram main feed] error:", err?.message || err);
    }
  }

  return { checked: entries.length, posted };
}

const pendingAdminInputs = new Map();

async function subscribeAnimeToChannel(queryOrId, rawChannel) {
  const targetChannel = normalizeTelegramChannel(rawChannel);
  const media = await fetchAniListAnimeForAutopost(queryOrId);
  if (!media) return { ok: false, error: `Could not find anime matching "${queryOrId}".` };
  const rules = await getAutopostRules();
  const idKey = String(media.id);
  const title = media.title?.english || media.title?.romaji || `Anime #${media.id}`;
  const existing = rules[idKey] || { title, channels: [] };
  if (!existing.channels.includes(targetChannel)) {
    existing.channels.push(targetChannel);
  }
  existing.title = title;
  rules[idKey] = existing;
  await saveAutopostRules(rules);

  const latestEp = media.nextAiringEpisode?.episode
    ? Math.max(0, Number(media.nextAiringEpisode.episode) - 1)
    : Number(media.episodes) || 0;
  if (latestEp > 0 && (await getPostedEp(targetChannel, idKey)) === 0) {
    await setPostedEp(targetChannel, idKey, latestEp);
  }
  const seqIds = (media.relations?.edges || [])
    .filter((e) => e?.relationType === "SEQUEL" && e?.node?.id)
    .map((e) => Number(e.node.id));
  if ((await getKnownSequels(idKey)) === null) {
    await setKnownSequels(idKey, seqIds);
  }
  return { ok: true, idKey, title, latestEp, targetChannel };
}

async function postAnnouncementToChannel(botToken, channelId, argText) {
  let tgRes = await tgCall(botToken, "sendMessage", {
    chat_id: channelId,
    text: argText,
    parse_mode: "HTML",
    disable_web_page_preview: false,
  });
  if (!tgRes?.ok) {
    tgRes = await tgCall(botToken, "sendMessage", {
      chat_id: channelId,
      text: argText,
      disable_web_page_preview: false,
    });
  }
  return tgRes;
}

async function buildAdminPanelView(view = "main", note = "") {
  const activeUsers = pruneAndCountActiveUsers();
  const uptimeHrs = ((Date.now() - SERVER_START_MS) / 3600_000).toFixed(2);
  const adsOn = await getAdsEnabled();
  const rules = await getAutopostRules();
  const ruleEntries = Object.entries(rules);
  const divider = "━━━━━━━━━━━━━━━━━━━━";
  const footerNote = note ? `\n\n${note}` : "";

  if (view === "stats") {
    return {
      text: [
        `📊 <b>Live Pulse &amp; Server Health</b>`,
        divider,
        `🟢 <b>Active Viewers:</b> ${activeUsers}`,
        `🔥 <b>Peak Today:</b> ${peakActiveToday}`,
        `⏱️ <b>Uptime:</b> ${uptimeHrs}h`,
        `📡 <b>Tracked Shows:</b> ${ruleEntries.length}`,
        `💰 <b>Ads:</b> ${adsOn ? "🟢 Enabled" : "🔴 Paused"}`,
        `🗄️ <b>Cache:</b> ${cache.size} items${footerNote}`,
      ].join("\n"),
      reply_markup: {
        inline_keyboard: [
          [
            { text: "🔄 Refresh", callback_data: "adm:stats" },
            { text: "🆔 My Admin ID", callback_data: "adm:myid" },
          ],
          [{ text: "⬅️ Back to Menu", callback_data: "adm:main" }],
        ],
      },
    };
  }

  if (view === "autopost") {
    const mainFeedOn = await isMainFeedEnabled();
    const listLines = ruleEntries.slice(0, 12).map(([id, r]) => {
      const chs = (r.channels || []).map((c) => escapeHtml(normalizeTelegramChannel(c))).join(", ");
      return `• <b>${escapeHtml(r.title || id)}</b> → ${chs}`;
    });
    return {
      text: [
        `📡 <b>Channel Autoposter</b>`,
        divider,
        `Auto-posts new episodes &amp; sequels every 10m.`,
        `🌐 <b>Main Channel Fallback:</b> ${
          process.env.TELEGRAM_CHANNEL_ID
            ? mainFeedOn
              ? "🟢 ON (unsubscribed anime post to main)"
              : "🔴 OFF"
            : "⚪ Set TELEGRAM_CHANNEL_ID"
        }`,
        ``,
        listLines.length ? listLines.join("\n") : "<i>No dedicated channels yet. Tap ➕ Subscribe to add one!</i>",
        footerNote ? footerNote.trimStart() : "",
      ]
        .filter(Boolean)
        .join("\n"),
      reply_markup: {
        inline_keyboard: [
          [
            { text: "➕ Subscribe Anime", callback_data: "adm:prompt_watch" },
            { text: "🔄 Check Now", callback_data: "adm:ap_check" },
          ],
          [
            { text: "🧪 Send Test Post", callback_data: "adm:ap_test_menu" },
            { text: "🗑️ Remove", callback_data: "adm:ap_unwatch_menu" },
          ],
          ...(process.env.TELEGRAM_CHANNEL_ID
            ? [
                [
                  { text: mainFeedOn ? "🌐 Main Feed: ON" : "🌐 Main Feed: OFF", callback_data: "adm:toggle_mainfeed" },
                  { text: "🔄 Refresh Main Feed", callback_data: "adm:ap_refresh_main" },
                ],
              ]
            : []),
          [
            { text: "🎨 Customise Bot", callback_data: "adm:customize" },
            { text: "⬅️ Back to Menu", callback_data: "adm:main" },
          ],
        ],
      },
    };
  }

  if (view === "customize") {
    const s = await getBotSettings();
    const styleLabel = s.postStyle === "hype" ? "🔥 Hype" : s.postStyle === "detailed" ? "📋 Detailed" : "✨ Clean";
    return {
      text: [
        `🎨 <b>Bot Customisation</b>`,
        divider,
        `• <b>Post Style:</b> ${styleLabel}`,
        `• <b>AniZip Ep Title:</b> ${s.includeEpTitle ? "🟢 ON" : "🔴 OFF"}`,
        `• <b>Sequel Alerts:</b> ${s.sequelAlerts ? "🟢 ON" : "🔴 OFF"}`,
        `• <b>Audio/Quality Line:</b> ${escapeHtml(s.qualityLine)}${footerNote}`,
      ].join("\n"),
      reply_markup: {
        inline_keyboard: [
          [
            { text: `🎨 Style: ${styleLabel}`, callback_data: "adm:cfg_style" },
            { text: `🏷️ Ep Title: ${s.includeEpTitle ? "ON" : "OFF"}`, callback_data: "adm:cfg_eptitle" },
          ],
          [
            { text: `🚨 Sequels: ${s.sequelAlerts ? "ON" : "OFF"}`, callback_data: "adm:cfg_sequels" },
            { text: `🎙️ Tag: ${s.qualityLine === "Off" ? "OFF" : "ON"}`, callback_data: "adm:cfg_quality" },
          ],
          [
            { text: "📡 Autoposter", callback_data: "adm:autopost" },
            { text: "⬅️ Back to Menu", callback_data: "adm:main" },
          ],
        ],
      },
    };
  }

  if (view === "ap_unwatch_menu") {
    const buttons = [];
    for (const [id, r] of ruleEntries.slice(0, 15)) {
      for (const ch of r.channels || []) {
        buttons.push([
          {
            text: `❌ ${(r.title || id).slice(0, 20)} (${normalizeTelegramChannel(ch)})`,
            callback_data: `adm:rm:${id}:${ch}`.slice(0, 64),
          },
        ]);
      }
    }
    buttons.push([{ text: "⬅️ Back to Autoposter", callback_data: "adm:autopost" }]);
    return {
      text: `🗑️ <b>Remove Channel Subscription</b>\nTap any item below to stop auto-posting:${footerNote}`,
      reply_markup: { inline_keyboard: buttons },
    };
  }

  if (view === "ap_test_menu") {
    const buttons = [];
    for (const [id, r] of ruleEntries.slice(0, 15)) {
      for (const ch of r.channels || []) {
        buttons.push([
          {
            text: `🧪 ${(r.title || id).slice(0, 20)} → ${normalizeTelegramChannel(ch)}`,
            callback_data: `adm:tp:${id}:${ch}`.slice(0, 64),
          },
        ]);
      }
    }
    buttons.push([{ text: "⬅️ Back to Autoposter", callback_data: "adm:autopost" }]);
    return {
      text: `🧪 <b>Send Live Test Post</b>\nPick a channel below to preview how your post looks:${footerNote}`,
      reply_markup: { inline_keyboard: buttons },
    };
  }

  if (view === "ads") {
    return {
      text: [
        `💰 <b>Ads &amp; Monetization</b>`,
        divider,
        `Status: <b>${adsOn ? "🟢 ENABLED" : "🔴 PAUSED"}</b>${footerNote}`,
      ].join("\n"),
      reply_markup: {
        inline_keyboard: [
          [{ text: adsOn ? "⏸️ Pause Ads Live" : "▶️ Enable Ads Live", callback_data: "adm:toggleads" }],
          [{ text: "⬅️ Back to Menu", callback_data: "adm:main" }],
        ],
      },
    };
  }

  if (view === "broadcast") {
    return {
      text: [
        `📣 <b>Broadcast &amp; Announce</b>`,
        divider,
        `Main Channel: <code>${escapeHtml(process.env.TELEGRAM_CHANNEL_ID || "Not Set")}</code>${footerNote}`,
      ].join("\n"),
      reply_markup: {
        inline_keyboard: [
          [
            { text: "📊 Post Live Stats", callback_data: "adm:bc_stats" },
            { text: "📝 Channel Announce", callback_data: "adm:prompt_announce" },
          ],
          [
            { text: "📢 Site Banner", callback_data: "adm:prompt_siteannounce" },
            { text: "🗑 Clear Site Banner", callback_data: "adm:clear_siteannounce" },
          ],
          [{ text: "⬅️ Back to Menu", callback_data: "adm:main" }],
        ],
      },
    };
  }

  if (view === "system") {
    return {
      text: [
        `⚡ <b>System &amp; Cache</b>`,
        divider,
        `• <b>Memory Cache:</b> ${cache.size} entries`,
        `• <b>Cloud DB:</b> ${CLOUD_ENABLED ? `🟢 Connected (${DB_BACKEND === "neon" ? "Neon PostgreSQL" : "Upstash Redis"})` : "🔴 Not configured"}${footerNote}`,
      ].join("\n"),
      reply_markup: {
        inline_keyboard: [
          [{ text: "🧹 Clear Memory Cache", callback_data: "adm:clearcache" }],
          [{ text: "⬅️ Back to Menu", callback_data: "adm:main" }],
        ],
      },
    };
  }

  return {
    text: [
      `✨ <b>Ani3Lix Command Center</b>`,
      divider,
      `🟢 <b>Online:</b> ${activeUsers}  •  🔥 <b>Peak:</b> ${peakActiveToday}`,
      `📡 <b>Autoposter:</b> ${ruleEntries.length} show${ruleEntries.length === 1 ? "" : "s"}  •  💰 <b>Ads:</b> ${adsOn ? "ON" : "OFF"}`,
      ``,
      `Choose a tool below:${footerNote}`,
    ].join("\n"),
    reply_markup: {
      inline_keyboard: [
        [
          { text: "📊 Live Pulse", callback_data: "adm:stats" },
          { text: "📡 Autoposter", callback_data: "adm:autopost" },
        ],
        [
          { text: "🎬 Search & Post", callback_data: "adm:prompt_search" },
          { text: "📣 Broadcast", callback_data: "adm:broadcast" },
        ],
        [
          { text: adsOn ? "💰 Ads: ON" : "💰 Ads: OFF", callback_data: "adm:ads" },
          { text: "🎨 Customise", callback_data: "adm:customize" },
        ],
        [
          { text: "⚡ System", callback_data: "adm:system" },
          { text: "🆔 My Admin ID", callback_data: "adm:myid" },
        ],
      ],
    },
  };
}

async function handleTelegramCallbackQuery(botToken, cb) {
  if (!cb?.id || !cb?.from?.id) return;
  const userId = String(cb.from.id);
  const data = String(cb.data || "");
  const chatId = cb.message?.chat?.id;
  const messageId = cb.message?.message_id;

  // Public subscriber button: Trending Now
  if (data === "pub:trending") {
    tgCall(botToken, "answerCallbackQuery", { callback_query_id: cb.id }).catch(() => {});
    const home = await getCachedPersistent("anilist:home", 10 * 60_000);
    const items = (home?.trending || []).slice(0, 6);
    const siteUrl = getPublicSiteUrl();
    const lines = items.map(
      (m, i) => `${i + 1}. <a href="${siteUrl}/watch/${m.id}">${escapeHtml(m.title?.english || m.title?.romaji || "Anime")}</a> ${m.averageScore ? `(⭐ ${m.averageScore}%)` : ""}`
    );
    if (chatId) {
      await tgCall(botToken, "sendMessage", {
        chat_id: chatId,
        parse_mode: "HTML",
        disable_web_page_preview: true,
        text: lines.length
          ? `🔥 <b>Trending on Ani3Lix</b>\n\n${lines.join("\n")}`
          : `🔥 Open <a href="${siteUrl}">Ani3Lix</a> to see what's trending right now!`,
      });
    }
    return;
  }

  const admins = getTelegramAdminSet();
  if (!admins.has(userId)) {
    await tgCall(botToken, "answerCallbackQuery", {
      callback_query_id: cb.id,
      text: "⛔ Admins only.",
      show_alert: true,
    });
    return;
  }

  if (!chatId || !messageId) {
    tgCall(botToken, "answerCallbackQuery", { callback_query_id: cb.id }).catch(() => {});
    return;
  }

  // Acknowledge immediately so Telegram stops the button spinner right away!
  tgCall(botToken, "answerCallbackQuery", { callback_query_id: cb.id }).catch(() => {});

  let view = "main";
  let note = "";

  if (data === "adm:main") {
    pendingAdminInputs.delete(userId);
    view = "main";
  } else if (data === "adm:stats") {
    view = "stats";
  } else if (data === "adm:myid") {
    view = "stats";
    note = `🆔 Your Admin User ID: <code>${userId}</code>`;
  } else if (data === "adm:autopost") {
    view = "autopost";
  } else if (data === "adm:toggle_mainfeed") {
    const cur = await isMainFeedEnabled();
    await setMainFeedEnabled(!cur);
    view = "autopost";
    note = `🌐 Main Channel Fallback is now <b>${!cur ? "🟢 ON" : "🔴 OFF"}</b>.`;
  } else if (data === "adm:ap_refresh_main") {
    if (!process.env.TELEGRAM_CHANNEL_ID) {
      view = "autopost";
      note = "⚠️ TELEGRAM_CHANNEL_ID is not set.";
    } else {
      await tgCall(botToken, "editMessageText", {
        chat_id: chatId,
        message_id: messageId,
        parse_mode: "HTML",
        text: "🔄 <b>Refreshing Main Channel Feed from AniList...</b>",
      });
      const rules = await getAutopostRules();
      const res = await runMainFeedCheck(botToken, rules);
      view = "autopost";
      note = `🔄 Scanned <b>${res.scanned}</b> recent releases — posted <b>${res.posted}</b> new episode(s) to main channel.`;
    }
  } else if (data === "adm:customize") {
    view = "customize";
  } else if (data === "adm:cfg_style") {
    const s = await getBotSettings();
    const order = ["clean", "detailed", "hype"];
    const nextStyle = order[(order.indexOf(s.postStyle) + 1) % order.length];
    await saveBotSettings({ postStyle: nextStyle });
    view = "customize";
  } else if (data === "adm:cfg_eptitle") {
    const s = await getBotSettings();
    await saveBotSettings({ includeEpTitle: !s.includeEpTitle });
    view = "customize";
  } else if (data === "adm:cfg_sequels") {
    const s = await getBotSettings();
    await saveBotSettings({ sequelAlerts: !s.sequelAlerts });
    view = "customize";
  } else if (data === "adm:cfg_quality") {
    const s = await getBotSettings();
    const order = ["Sub & Dub · 1080p HD", "Sub & Dub", "Off"];
    const nextTag = order[(order.indexOf(s.qualityLine) + 1) % order.length];
    await saveBotSettings({ qualityLine: nextTag });
    view = "customize";
  } else if (data === "adm:ap_unwatch_menu") {
    view = "ap_unwatch_menu";
  } else if (data === "adm:ap_test_menu") {
    view = "ap_test_menu";
  } else if (data === "adm:ap_check") {
    await tgCall(botToken, "editMessageText", {
      chat_id: chatId,
      message_id: messageId,
      parse_mode: "HTML",
      text: "⏳ <b>Checking AniList for new episodes &amp; sequels...</b>",
    });
    const stats = await runTelegramAutopostCheck();
    view = "autopost";
    note = `✅ Checked <b>${stats.checked}</b> show(s) — posted <b>${stats.posted}</b> new update(s).`;
  } else if (data.startsWith("adm:rm:")) {
    const parts = data.slice(7).split(":");
    const idKey = parts[0];
    const ch = parts.slice(1).join(":");
    const rules = await getAutopostRules();
    if (rules[idKey]) {
      rules[idKey].channels = (rules[idKey].channels || []).filter((c) => c !== ch);
      if (rules[idKey].channels.length === 0) delete rules[idKey];
      await saveAutopostRules(rules);
    }
    view = "ap_unwatch_menu";
    note = `🗑️ Removed <code>${escapeHtml(normalizeTelegramChannel(ch))}</code>.`;
  } else if (data.startsWith("adm:tp:")) {
    const parts = data.slice(7).split(":");
    const idKey = parts[0];
    const ch = parts.slice(1).join(":");
    const media = await fetchAniListAnimeForAutopost(idKey);
    if (media) {
      const latestEp = media.nextAiringEpisode?.episode
        ? Math.max(1, Number(media.nextAiringEpisode.episode) - 1)
        : Number(media.episodes) || 1;
      const res = await postAnimeEpisodeToChannel(botToken, ch, media, latestEp);
      note = res?.ok
        ? `✅ Test post sent to <code>${escapeHtml(normalizeTelegramChannel(ch))}</code>!`
        : `❌ Failed: ${escapeHtml(res?.description || "Make sure bot is Admin in that channel")}`;
    } else {
      note = `❌ Anime ${escapeHtml(idKey)} not found.`;
    }
    view = "ap_test_menu";
  } else if (data.startsWith("adm:pick:")) {
    const idKey = data.slice(9);
    const media = await fetchAniListAnimeForAutopost(idKey);
    if (!media) {
      view = "main";
      note = "❌ Anime not found.";
    } else {
      const title = media.title?.english || media.title?.romaji || `Anime #${idKey}`;
      const latestEp = media.nextAiringEpisode?.episode
        ? Math.max(1, Number(media.nextAiringEpisode.episode) - 1)
        : Number(media.episodes) || 1;
      const siteUrl = getPublicSiteUrl();
      pendingAdminInputs.set(userId, { action: "subscribe_id", animeId: idKey, expiresAt: Date.now() + 120_000 });
      await tgCall(botToken, "editMessageText", {
        chat_id: chatId,
        message_id: messageId,
        parse_mode: "HTML",
        text: [
          `🎬 <b>${escapeHtml(title)}</b> (<code>${idKey}</code>)`,
          `📺 Latest Ep: <b>${latestEp}</b> • ⭐ ${media.averageScore || "?"}% • ${escapeHtml(media.format || "TV")}`,
          ``,
          `Reply with a <b>@channel</b> to subscribe it, or tap below:`,
        ].join("\n"),
        reply_markup: {
          inline_keyboard: [
            [{ text: `▶ Watch Ep ${latestEp} on Ani3Lix`, url: `${siteUrl}/watch/${idKey}?ep=${latestEp}` }],
            ...(process.env.TELEGRAM_CHANNEL_ID
              ? [[{ text: "📣 Post Now to Main Channel", callback_data: `adm:tp:${idKey}:${process.env.TELEGRAM_CHANNEL_ID}`.slice(0, 64) }]]
              : []),
            [{ text: "⬅️ Back to Menu", callback_data: "adm:main" }],
          ],
        },
      });
      return;
    }
  } else if (data === "adm:ads") {
    view = "ads";
  } else if (data === "adm:toggleads") {
    const current = await getAdsEnabled();
    const next = await setAdsEnabled(!current);
    view = "ads";
    note = `Ads switched to <b>${next ? "🟢 ENABLED" : "🔴 PAUSED"}</b>.`;
  } else if (data === "adm:broadcast") {
    view = "broadcast";
  } else if (data === "adm:bc_stats") {
    if (!process.env.TELEGRAM_CHANNEL_ID) {
      note = "⚠️ TELEGRAM_CHANNEL_ID is not set.";
    } else {
      const ok = await sendTelegramStatsBroadcast();
      note = ok ? "✅ Live stats posted to channel!" : "❌ Failed to send broadcast.";
    }
    view = "broadcast";
  } else if (data === "adm:prompt_search") {
    pendingAdminInputs.set(userId, { action: "search", expiresAt: Date.now() + 120_000 });
    await tgCall(botToken, "editMessageText", {
      chat_id: chatId,
      message_id: messageId,
      parse_mode: "HTML",
      text: `🎬 <b>Search Anime</b>\n\nType any anime title (e.g. <code>Solo Leveling</code>) to preview, post, or subscribe it to a channel.`,
      reply_markup: { inline_keyboard: [[{ text: "❌ Cancel", callback_data: "adm:main" }]] },
    });
    return;
  } else if (data === "adm:prompt_watch") {
    pendingAdminInputs.set(userId, { action: "watch", expiresAt: Date.now() + 120_000 });
    await tgCall(botToken, "editMessageText", {
      chat_id: chatId,
      message_id: messageId,
      parse_mode: "HTML",
      text: `➕ <b>Subscribe Anime to Channel</b>\n\nReply with: <code>&lt;anime name or ID&gt; &lt;@channel&gt;</code>\nExample: <code>Solo Leveling @MyChannel</code>`,
      reply_markup: { inline_keyboard: [[{ text: "❌ Cancel", callback_data: "adm:main" }]] },
    });
    return;
  } else if (data === "adm:prompt_announce") {
    if (!process.env.TELEGRAM_CHANNEL_ID) {
      view = "broadcast";
      note = "⚠️ TELEGRAM_CHANNEL_ID is not set.";
    } else {
      pendingAdminInputs.set(userId, { action: "announce", expiresAt: Date.now() + 120_000 });
      await tgCall(botToken, "editMessageText", {
        chat_id: chatId,
        message_id: messageId,
        parse_mode: "HTML",
        text: `📝 <b>Post Announcement</b>\n\nSend your announcement text now (HTML supported) to post to <code>${escapeHtml(process.env.TELEGRAM_CHANNEL_ID)}</code>.`,
        reply_markup: { inline_keyboard: [[{ text: "❌ Cancel", callback_data: "adm:main" }]] },
      });
      return;
    }
  } else if (data === "adm:prompt_siteannounce") {
    pendingAdminInputs.set(userId, { action: "siteannounce", expiresAt: Date.now() + 120_000 });
    await tgCall(botToken, "editMessageText", {
      chat_id: chatId,
      message_id: messageId,
      parse_mode: "HTML",
      text: `📢 <b>Set Website Announcement</b>\n\nSend the banner text to show on the Ani3Lix Home page.\nOptional link format: <code>Message text | https://link</code>`,
      reply_markup: { inline_keyboard: [[{ text: "❌ Cancel", callback_data: "adm:main" }]] },
    });
    return;
  } else if (data === "adm:clear_siteannounce") {
    await setSiteAnnouncement("clear");
    view = "broadcast";
    note = "🗑 Website announcement banner cleared.";
  } else if (data === "adm:system") {
    view = "system";
  } else if (data === "adm:clearcache") {
    const prev = cache.size;
    cache.clear();
    view = "system";
    note = `🧹 Cleared <b>${prev}</b> cached entries.`;
  }

  const payload = await buildAdminPanelView(view, note);
  await tgCall(botToken, "editMessageText", {
    chat_id: chatId,
    message_id: messageId,
    parse_mode: "HTML",
    ...payload,
  });
}

function getTelegramAdminSet() {
  return new Set(
    String(process.env.TELEGRAM_ADMIN_IDS || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
  );
}

async function handleTelegramAdminCommand(botToken, msg) {
  if (!msg?.text || !msg?.from?.id) return;
  const chatId = msg.chat?.id;
  const userId = String(msg.from.id);
  const text = msg.text.trim();
  const admins = getTelegramAdminSet();

  if (text === "/myid") {
    if (admins.size === 0 || admins.has(userId)) {
      await tgCall(botToken, "sendMessage", {
        chat_id: chatId,
        text: `Your Telegram User ID: <code>${userId}</code>`,
        parse_mode: "HTML",
      });
    }
    return;
  }

  if (!admins.has(userId)) {
    if (msg.chat?.type === "private") {
      const siteUrl = getPublicSiteUrl();
      await tgCall(botToken, "sendMessage", {
        chat_id: chatId,
        parse_mode: "HTML",
        text: [
          `✨ <b>Welcome to Ani3Lix!</b>`,
          ``,
          `Stream HD subbed &amp; dubbed anime with zero popups, AniSkip, and Cloud Sync.`,
        ].join("\n"),
        reply_markup: {
          inline_keyboard: [
            [{ text: "▶ Open Ani3Lix", url: siteUrl }],
            [{ text: "🔥 Trending Now", callback_data: "pub:trending" }],
          ],
        },
      });
    }
    return;
  }

  const pending = pendingAdminInputs.get(userId);
  if (pending && pending.expiresAt > Date.now() && !text.startsWith("/")) {
    pendingAdminInputs.delete(userId);
    if (pending.action === "search") {
      const matches = await searchAniListAnimeList(text);
      if (!matches.length) {
        await tgCall(botToken, "sendMessage", {
          chat_id: chatId,
          text: `❌ No anime found for "${text}".`,
        });
        return;
      }
      await tgCall(botToken, "sendMessage", {
        chat_id: chatId,
        parse_mode: "HTML",
        text: `🎬 <b>Search Results for "${escapeHtml(text)}"</b>\nTap an anime below:`,
        reply_markup: {
          inline_keyboard: [
            ...matches.map((m) => [
              {
                text: `${m.title?.english || m.title?.romaji} (${m.format || "TV"} · ${m.averageScore || "?"}%)`,
                callback_data: `adm:pick:${m.id}`,
              },
            ]),
            [{ text: "⬅️ Main Menu", callback_data: "adm:main" }],
          ],
        },
      });
      return;
    }
    if (pending.action === "subscribe_id" && pending.animeId) {
      const res = await subscribeAnimeToChannel(pending.animeId, text.split(/\s+/)[0]);
      await tgCall(botToken, "sendMessage", {
        chat_id: chatId,
        parse_mode: "HTML",
        text: res.ok
          ? `✅ Subscribed <code>${escapeHtml(res.targetChannel)}</code> to <b>${escapeHtml(res.title)}</b> (Ep ${res.latestEp}).`
          : `❌ ${escapeHtml(res.error)}`,
      });
      return;
    }
    if (pending.action === "watch") {
      const parts = text.split(/\s+/);
      if (parts.length < 2) {
        await tgCall(botToken, "sendMessage", {
          chat_id: chatId,
          text: "❌ Format: <anime name or ID> <@channel>",
        });
        return;
      }
      const targetChannel = parts[parts.length - 1];
      const queryOrId = parts.slice(0, -1).join(" ");
      const res = await subscribeAnimeToChannel(queryOrId, targetChannel);
      await tgCall(botToken, "sendMessage", {
        chat_id: chatId,
        parse_mode: "HTML",
        text: res.ok
          ? `✅ Subscribed <code>${escapeHtml(res.targetChannel)}</code> to <b>${escapeHtml(res.title)}</b> (ID: <code>${res.idKey}</code>, baseline Ep ${res.latestEp}).`
          : `❌ ${escapeHtml(res.error)}`,
      });
      return;
    }
    if (pending.action === "announce") {
      const ch = process.env.TELEGRAM_CHANNEL_ID;
      if (!ch) {
        await tgCall(botToken, "sendMessage", { chat_id: chatId, text: "⚠️ TELEGRAM_CHANNEL_ID is not set." });
        return;
      }
      const tgRes = await postAnnouncementToChannel(botToken, ch, text);
      await tgCall(botToken, "sendMessage", {
        chat_id: chatId,
        text: tgRes?.ok ? "✅ Announcement posted to channel." : "❌ Failed to post announcement.",
      });
      return;
    }
    if (pending.action === "siteannounce") {
      const saved = await setSiteAnnouncement(text);
      await tgCall(botToken, "sendMessage", {
        chat_id: chatId,
        text: saved
          ? `📢 Website announcement is now live:\n\n${saved.text}`
          : "🗑 Website announcement cleared.",
      });
      return;
    }
  }

  const [cmd, ...rest] = text.split(/\s+/);
  const command = cmd.split("@")[0].toLowerCase();
  const argText = text.slice(cmd.length).trim();
  const channelId = process.env.TELEGRAM_CHANNEL_ID;

  if (command === "/start" || command === "/help" || command === "/menu" || command === "/admin") {
    const panel = await buildAdminPanelView("main");
    await tgCall(botToken, "sendMessage", {
      chat_id: chatId,
      parse_mode: "HTML",
      ...panel,
    });
    return;
  }

  if (command === "/stats") {
    const activeUsers = pruneAndCountActiveUsers();
    const uptimeHrs = ((Date.now() - SERVER_START_MS) / 3600_000).toFixed(2);
    const adsOn = await getAdsEnabled();
    await tgCall(botToken, "sendMessage", {
      chat_id: chatId,
      parse_mode: "HTML",
      text: [
        `📊 <b>Ani3Lix Server Stats</b>`,
        `👥 <b>Active Now:</b> ${activeUsers}`,
        `🔥 <b>Peak Today:</b> ${peakActiveToday}`,
        `⏱️ <b>Uptime:</b> ${uptimeHrs}h`,
        `💰 <b>Ads:</b> ${adsOn ? "Enabled" : "Paused"}`,
        `🗄️ <b>Cached Entries:</b> ${cache.size}`,
      ].join("\n"),
    });
    return;
  }

  if (command === "/broadcast") {
    if (!channelId) {
      await tgCall(botToken, "sendMessage", {
        chat_id: chatId,
        text: "⚠️ TELEGRAM_CHANNEL_ID is not set in Railway Variables.",
      });
      return;
    }
    const ok = await sendTelegramStatsBroadcast();
    await tgCall(botToken, "sendMessage", {
      chat_id: chatId,
      text: ok ? "✅ Live stats broadcast sent to channel." : "❌ Failed to send broadcast.",
    });
    return;
  }

  if (command === "/announce") {
    if (!channelId) {
      await tgCall(botToken, "sendMessage", {
        chat_id: chatId,
        text: "⚠️ TELEGRAM_CHANNEL_ID is not set in Railway Variables.",
      });
      return;
    }
    if (!argText) {
      await tgCall(botToken, "sendMessage", {
        chat_id: chatId,
        text: "Usage: /announce Your announcement text here",
      });
      return;
    }
    const tgRes = await postAnnouncementToChannel(botToken, channelId, argText);
    await tgCall(botToken, "sendMessage", {
      chat_id: chatId,
      text: tgRes?.ok ? "✅ Announcement posted to channel." : "❌ Failed to post announcement.",
    });
    return;
  }

  if (command === "/siteannounce") {
    if (!argText) {
      const current = await getSiteAnnouncement();
      await tgCall(botToken, "sendMessage", {
        chat_id: chatId,
        text: current
          ? `📢 Current site banner:\n${current.text}\n\nSend /siteannounce clear to remove it, or /siteannounce <new message>`
          : "Usage: /siteannounce Your website banner text (optional: | https://link)\nOr: /siteannounce clear",
      });
      return;
    }
    const saved = await setSiteAnnouncement(argText);
    await tgCall(botToken, "sendMessage", {
      chat_id: chatId,
      text: saved
        ? `📢 Website announcement updated:\n\n${saved.text}`
        : "🗑 Website announcement cleared.",
    });
    return;
  }

  if (command === "/toggleads") {
    const current = await getAdsEnabled();
    const next = await setAdsEnabled(!current);
    await tgCall(botToken, "sendMessage", {
      chat_id: chatId,
      text: `💰 Ads are now ${next ? "ENABLED" : "PAUSED"} (saved).`,
    });
    return;
  }

  if (command === "/clearcache") {
    const prev = cache.size;
    cache.clear();
    await tgCall(botToken, "sendMessage", {
      chat_id: chatId,
      text: `🧹 Cleared ${prev} cached entries.`,
    });
    return;
  }

  if (command === "/watch") {
    if (rest.length < 2) {
      await tgCall(botToken, "sendMessage", {
        chat_id: chatId,
        text: "Usage: /watch <anime name or AniList ID> <@channel or -100chatId>\nExample: /watch Solo Leveling @SoloLevelingChannel",
      });
      return;
    }
    const targetChannel = rest[rest.length - 1];
    const queryOrId = rest.slice(0, -1).join(" ");
    const res = await subscribeAnimeToChannel(queryOrId, targetChannel);
    if (!res.ok) {
      await tgCall(botToken, "sendMessage", { chat_id: chatId, text: `❌ ${res.error}` });
      return;
    }

    await tgCall(botToken, "sendMessage", {
      chat_id: chatId,
      parse_mode: "HTML",
      text: `✅ Subscribed <code>${escapeHtml(res.targetChannel)}</code> to <b>${escapeHtml(res.title)}</b> (ID: <code>${res.idKey}</code>, baseline Ep ${res.latestEp}).\n\nMake sure the bot is an <b>Admin</b> in that channel! Send /testpost ${res.idKey} ${escapeHtml(res.targetChannel)} to test.`,
    });
    return;
  }

  if (command === "/unwatch") {
    const [idKey, targetChannel] = rest;
    if (!idKey || !targetChannel) {
      await tgCall(botToken, "sendMessage", {
        chat_id: chatId,
        text: "Usage: /unwatch <animeId> <@channel or -100chatId>",
      });
      return;
    }
    const rules = await getAutopostRules();
    if (!rules[idKey]) {
      await tgCall(botToken, "sendMessage", {
        chat_id: chatId,
        text: `No subscription found for ID ${idKey}.`,
      });
      return;
    }
    rules[idKey].channels = (rules[idKey].channels || []).filter((c) => c !== targetChannel);
    if (rules[idKey].channels.length === 0) delete rules[idKey];
    await saveAutopostRules(rules);
    await tgCall(botToken, "sendMessage", {
      chat_id: chatId,
      text: `🗑️ Removed ${targetChannel} from anime ${idKey}.`,
    });
    return;
  }

  if (command === "/watchers") {
    const rules = await getAutopostRules();
    const lines = Object.entries(rules).map(
      ([id, r]) => `• <b>${escapeHtml(r.title || id)}</b> (<code>${id}</code>) → ${(r.channels || []).map(escapeHtml).join(", ")}`
    );
    await tgCall(botToken, "sendMessage", {
      chat_id: chatId,
      parse_mode: "HTML",
      text: lines.length
        ? `📢 <b>Active Channel Subscriptions</b>\n\n${lines.join("\n")}`
        : "No active channel subscriptions yet. Use /watch &lt;anime&gt; &lt;@channel&gt;.",
    });
    return;
  }

  if (command === "/testpost") {
    const [idKey, targetChannel] = rest;
    if (!idKey || !targetChannel) {
      await tgCall(botToken, "sendMessage", {
        chat_id: chatId,
        text: "Usage: /testpost <animeId> <@channel or -100chatId>",
      });
      return;
    }
    const media = await fetchAniListAnimeForAutopost(idKey);
    if (!media) {
      await tgCall(botToken, "sendMessage", { chat_id: chatId, text: `❌ Anime ${idKey} not found.` });
      return;
    }
    const latestEp = media.nextAiringEpisode?.episode
      ? Math.max(1, Number(media.nextAiringEpisode.episode) - 1)
      : Number(media.episodes) || 1;
    const res = await postAnimeEpisodeToChannel(botToken, targetChannel, media, latestEp);
    await tgCall(botToken, "sendMessage", {
      chat_id: chatId,
      text: res?.ok
        ? `✅ Test post sent to ${targetChannel}!`
        : `❌ Failed (${res?.description || "check that the bot is Admin in that channel"}).`,
    });
    return;
  }

  if (command === "/checkupdates") {
    const stats = await runTelegramAutopostCheck();
    await tgCall(botToken, "sendMessage", {
      chat_id: chatId,
      text: `🔄 Checked ${stats.checked} subscribed anime — posted ${stats.posted} new update(s).`,
    });
    return;
  }

  await tgCall(botToken, "sendMessage", {
    chat_id: chatId,
    text: `Unknown command "${command}". Send /help to see admin commands.`,
  });
}

function startTelegramBotPolling() {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken) return;
  let offset = 0;

  const poll = async () => {
    try {
      const allowed = encodeURIComponent(JSON.stringify(["message", "callback_query"]));
      const res = await fetch(
        `https://api.telegram.org/bot${botToken}/getUpdates?timeout=25&offset=${offset}&allowed_updates=${allowed}`,
        { signal: AbortSignal.timeout(35_000) }
      );
      if (res.status === 409) {
        await new Promise((r) => setTimeout(r, 10_000));
      } else if (res.ok) {
        const data = await res.json();
        for (const upd of data?.result || []) {
          offset = upd.update_id + 1;
          if (upd.callback_query) {
            await handleTelegramCallbackQuery(botToken, upd.callback_query);
          } else if (upd.message) {
            await handleTelegramAdminCommand(botToken, upd.message);
          }
        }
      }
    } catch {
      await new Promise((r) => setTimeout(r, 3000));
    }
    setTimeout(poll, 500);
  };

  console.log("Telegram admin bot polling started.");
  poll();
}

// Auth signing secret derived from configured DB secret (or ephemeral fallback)
const AUTH_SECRET_SEED =
  process.env.DATABASE_URL ||
  process.env.NEON_DATABASE_URL ||
  process.env.UPSTASH_REDIS_REST_TOKEN ||
  "";
const AUTH_SECRET =
  process.env.AUTH_SECRET ||
  (AUTH_SECRET_SEED
    ? createHmac("sha256", "ani3lix-auth-v1").update(AUTH_SECRET_SEED).digest("hex")
    : randomBytes(32).toString("hex"));

// In-memory TTL cache for AniList/AniZip/AniSkip & hot community reads (zero DB writes)
const cache = new Map();
function getCached(key) {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    cache.delete(key);
    return null;
  }
  return hit.data;
}
async function getCachedPersistent(key) {
  return getCached(key);
}
function setCached(key, data, ttlMs) {
  if (cache.size > 1500) {
    const oldest = cache.keys().next().value;
    cache.delete(oldest);
  }
  cache.set(key, { data, expiresAt: Date.now() + ttlMs });
}

function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

function verifyPassword(password, stored) {
  const [salt, hash] = String(stored || "").split(":");
  if (!salt || !hash) return false;
  const derived = scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, "hex");
  if (derived.length !== expected.length) return false;
  return timingSafeEqual(derived, expected);
}

function signAuthToken(username) {
  const payload = Buffer.from(
    JSON.stringify({ u: username, exp: Date.now() + 30 * 86400_000 })
  ).toString("base64url");
  const sig = createHmac("sha256", AUTH_SECRET).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

function verifyAuthToken(authHeader) {
  const token = String(authHeader || "").replace(/^Bearer\s+/i, "").trim();
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = createHmac("sha256", AUTH_SECRET).update(payload).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!parsed?.u || Date.now() > Number(parsed.exp || 0)) return null;
    return String(parsed.u);
  } catch {
    return null;
  }
}

const BASE_SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

function applySecurityHeaders(headers = {}, isHtml = false) {
  const out = { ...BASE_SECURITY_HEADERS, ...headers };
  if (isHtml) {
    out["Content-Security-Policy"] =
      "frame-ancestors 'self' https://web.telegram.org https://*.telegram.org";
  }
  return out;
}

function sendJson(res, status, data, { cors = false } = {}) {
  const body = JSON.stringify(data);
  const headers = applySecurityHeaders({
    "Content-Type": "application/json; charset=utf-8",
  });
  if (cors) {
    headers["Access-Control-Allow-Origin"] = "*";
    headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization";
  }
  res.writeHead(status, headers);
  res.end(body);
}

async function queryAniList(query, variables = {}) {
  const res = await fetch(ANILIST_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "User-Agent": DEFAULT_UA,
    },
    body: JSON.stringify({ query, variables }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`AniList HTTP ${res.status}: ${text.slice(0, 200)}`);
  }
  const json = await res.json();
  if (json.errors?.length) {
    throw new Error(json.errors[0].message || "AniList GraphQL error");
  }
  return json.data;
}

const MEDIA_CARD_FIELDS = `
  id
  idMal
  title { romaji english native }
  coverImage { extraLarge large color }
  bannerImage
  format
  episodes
  duration
  status
  season
  seasonYear
  averageScore
  popularity
  genres
  description(asHtml: false)
  nextAiringEpisode { episode airingAt timeUntilAiring }
`;

function currentAnimeSeason() {
  const now = new Date();
  const month = now.getMonth() + 1;
  const year = now.getFullYear();
  if (month <= 3) return { season: "WINTER", year };
  if (month <= 6) return { season: "SPRING", year };
  if (month <= 9) return { season: "SUMMER", year };
  return { season: "FALL", year };
}

async function handleAniListHome(res) {
  const cached = await getCachedPersistent("anilist:home", 10 * 60_000);
  if (cached) return sendJson(res, 200, cached);

  const { season, year } = currentAnimeSeason();
  const nowSec = Math.floor(Date.now() / 1000);
  const query = `
    query ($season: MediaSeason, $year: Int, $airStart: Int, $airEnd: Int) {
      latestAiring: Page(page: 1, perPage: 28) {
        airingSchedules(airingAt_greater: $airStart, airingAt_lesser: $airEnd, sort: TIME_DESC) {
          episode
          airingAt
          media {
            ${MEDIA_CARD_FIELDS}
            isAdult
          }
        }
      }
      trending: Page(page: 1, perPage: 16) {
        media(type: ANIME, sort: TRENDING_DESC, isAdult: false) {
          ${MEDIA_CARD_FIELDS}
        }
      }
      season: Page(page: 1, perPage: 16) {
        media(type: ANIME, season: $season, seasonYear: $year, sort: POPULARITY_DESC, isAdult: false) {
          ${MEDIA_CARD_FIELDS}
        }
      }
      movies: Page(page: 1, perPage: 16) {
        media(type: ANIME, format: MOVIE, sort: POPULARITY_DESC, isAdult: false) {
          ${MEDIA_CARD_FIELDS}
        }
      }
      topAiring: Page(page: 1, perPage: 12) {
        media(type: ANIME, status: RELEASING, sort: SCORE_DESC, isAdult: false) {
          ${MEDIA_CARD_FIELDS}
        }
      }
      upcoming: Page(page: 1, perPage: 12) {
        media(type: ANIME, status: NOT_YET_RELEASED, sort: POPULARITY_DESC, isAdult: false) {
          ${MEDIA_CARD_FIELDS}
        }
      }
      popular: Page(page: 1, perPage: 16) {
        media(type: ANIME, sort: POPULARITY_DESC, isAdult: false) {
          ${MEDIA_CARD_FIELDS}
        }
      }
      topRated: Page(page: 1, perPage: 16) {
        media(type: ANIME, sort: SCORE_DESC, isAdult: false) {
          ${MEDIA_CARD_FIELDS}
        }
      }
    }
  `;

  const data = await queryAniList(query, {
    season,
    year,
    airStart: nowSec - 48 * 3600,
    airEnd: nowSec,
  });

  const seenAiring = new Set();
  const latestAiring = [];
  for (const s of data.latestAiring?.airingSchedules ?? []) {
    const m = s?.media;
    if (!m || m.isAdult || seenAiring.has(m.id)) continue;
    seenAiring.add(m.id);
    latestAiring.push({ ...m, _airedEp: s.episode });
    if (latestAiring.length >= 16) break;
  }

  const payload = {
    season: { season, year },
    latestAiring,
    trending: data.trending?.media ?? [],
    seasonal: data.season?.media ?? [],
    movies: data.movies?.media ?? [],
    topAiring: data.topAiring?.media ?? [],
    upcoming: data.upcoming?.media ?? [],
    popular: data.popular?.media ?? [],
    topRated: data.topRated?.media ?? [],
  };
  setCached("anilist:home", payload, 10 * 60_000);
  sendJson(res, 200, payload);
}

async function handleAniListSearch(urlObj, res) {
  const q = urlObj.searchParams.get("q")?.trim() || undefined;
  const genre = urlObj.searchParams.get("genre")?.trim() || undefined;
  const format = urlObj.searchParams.get("format")?.trim() || undefined;
  const status = urlObj.searchParams.get("status")?.trim() || undefined;
  const season = urlObj.searchParams.get("season")?.trim() || undefined;
  const seasonYearParam = urlObj.searchParams.get("year")?.trim();
  const seasonYear = seasonYearParam ? Number(seasonYearParam) : undefined;
  const country = urlObj.searchParams.get("country")?.trim() || undefined;
  const sortParam = urlObj.searchParams.get("sort")?.trim() || (q ? "SEARCH_MATCH" : "TRENDING_DESC");
  const page = Math.max(1, Number(urlObj.searchParams.get("page")) || 1);
  const perPage = Math.min(30, Math.max(1, Number(urlObj.searchParams.get("perPage")) || 24));

  const cacheKey = `anilist:search:${JSON.stringify({ q, genre, format, status, season, seasonYear, country, sortParam, page, perPage })}`;
  const cached = getCached(cacheKey);
  if (cached) return sendJson(res, 200, cached);

  const query = `
    query (
      $page: Int,
      $perPage: Int,
      $search: String,
      $genre: String,
      $format: MediaFormat,
      $status: MediaStatus,
      $season: MediaSeason,
      $seasonYear: Int,
      $country: CountryCode,
      $sort: [MediaSort]
    ) {
      Page(page: $page, perPage: $perPage) {
        pageInfo {
          total
          currentPage
          lastPage
          hasNextPage
        }
        media(
          type: ANIME,
          isAdult: false,
          search: $search,
          genre: $genre,
          format: $format,
          status: $status,
          season: $season,
          seasonYear: $seasonYear,
          countryOfOrigin: $country,
          sort: $sort
        ) {
          ${MEDIA_CARD_FIELDS}
        }
      }
    }
  `;

  const data = await queryAniList(query, {
    page,
    perPage,
    search: q,
    genre,
    format,
    status,
    season,
    seasonYear,
    country,
    sort: [sortParam],
  });

  const payload = {
    pageInfo: data.Page?.pageInfo ?? { currentPage: page, hasNextPage: false },
    media: data.Page?.media ?? [],
  };
  setCached(cacheKey, payload, 5 * 60_000);
  sendJson(res, 200, payload);
}

async function handleAniListDetail(id, res) {
  const cacheKey = `anilist:detail:${id}`;
  const cached = await getCachedPersistent(cacheKey, 15 * 60_000);
  if (cached) return sendJson(res, 200, cached);

  const query = `
    query ($id: Int) {
      Media(id: $id, type: ANIME) {
        ${MEDIA_CARD_FIELDS}
        synonyms
        source
        countryOfOrigin
        trailer { id site thumbnail }
        studios(isMain: true) {
          nodes { id name }
        }
        characters(page: 1, perPage: 12, sort: [ROLE, RELEVANCE]) {
          edges {
            role
            node {
              id
              name { full }
              image { medium large }
            }
            voiceActors(language: JAPANESE, sort: RELEVANCE) {
              id
              name { full }
              image { medium }
            }
          }
        }
        relations {
          edges {
            relationType
            node {
              id
              title { romaji english }
              coverImage { large }
              format
              type
              status
            }
          }
        }
        recommendations(page: 1, perPage: 10, sort: RATING_DESC) {
          nodes {
            mediaRecommendation {
              ${MEDIA_CARD_FIELDS}
            }
          }
        }
      }
    }
  `;

  const data = await queryAniList(query, { id: Number(id) });
  if (!data?.Media) return sendJson(res, 404, { error: "Anime not found" });

  setCached(cacheKey, data.Media, 15 * 60_000);
  sendJson(res, 200, data.Media);
}

async function handleAniZip(id, res) {
  const cacheKey = `anizip:${id}`;
  const cached = await getCachedPersistent(cacheKey, 30 * 60_000);
  if (cached) return sendJson(res, 200, cached);

  try {
    const upstream = await fetch(`https://api.ani.zip/mappings?anilist_id=${id}`, {
      headers: { Accept: "application/json", "User-Agent": DEFAULT_UA },
    });
    if (!upstream.ok) {
      return sendJson(res, 200, { episodes: {} });
    }
    const json = await upstream.json();
    const rawEps = json?.episodes || {};
    const episodes = {};
    for (const [k, ep] of Object.entries(rawEps)) {
      if (!ep || typeof ep !== "object") continue;
      episodes[k] = {
        title: ep.title?.en || ep.title?.["x-jat"] || ep.title?.ja || "",
        image: ep.image || "",
        overview: ep.overview || "",
        airdate: ep.airDate || ep.airdate || "",
        length: ep.length || null,
      };
    }
    const payload = { episodes };
    setCached(cacheKey, payload, 30 * 60_000);
    sendJson(res, 200, payload);
  } catch {
    sendJson(res, 200, { episodes: {} });
  }
}

async function handleAniListSchedule(res) {
  const cached = await getCachedPersistent("anilist:schedule", 10 * 60_000);
  if (cached) return sendJson(res, 200, cached);

  const nowSec = Math.floor(Date.now() / 1000);
  const start = nowSec - 12 * 3600;
  const end = nowSec + 7 * 86400;

  const query = `
    query ($page: Int, $start: Int, $end: Int) {
      Page(page: $page, perPage: 50) {
        airingSchedules(airingAt_greater: $start, airingAt_lesser: $end, sort: TIME) {
          id
          airingAt
          timeUntilAiring
          episode
          media {
            id
            idMal
            title { romaji english native }
            coverImage { large extraLarge }
            format
            episodes
            averageScore
            isAdult
          }
        }
      }
    }
  `;

  const [p1, p2] = await Promise.all([
    queryAniList(query, { page: 1, start, end }),
    queryAniList(query, { page: 2, start, end }).catch(() => ({ Page: { airingSchedules: [] } })),
  ]);

  const combined = [
    ...(p1?.Page?.airingSchedules ?? []),
    ...(p2?.Page?.airingSchedules ?? []),
  ].filter((item) => item?.media && !item.media.isAdult);

  const payload = { schedules: combined, generatedAt: Date.now() };
  setCached("anilist:schedule", payload, 10 * 60_000);
  sendJson(res, 200, payload);
}

async function handleUpdates(res) {
  const cached = getCached("github:updates");
  if (cached) return sendJson(res, 200, cached);

  const envSha = process.env.RAILWAY_GIT_COMMIT_SHA || "";
  try {
    const upstream = await fetch(
      "https://api.github.com/repos/itsDevilKun/Ani3Lix/commits?per_page=15",
      {
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": "Ani3Lix-Server",
        },
      }
    );
    if (!upstream.ok) {
      return sendJson(res, 200, {
        latestSha: envSha || "unknown",
        commits: [],
      });
    }
    const raw = await upstream.json();
    const commits = Array.isArray(raw)
      ? raw.map((c) => ({
          sha: c.sha,
          shortSha: c.sha?.slice(0, 7),
          message: String(c.commit?.message || "").split("\n")[0],
          date: c.commit?.author?.date || c.commit?.committer?.date || null,
          url: c.html_url,
        }))
      : [];
    const payload = {
      latestSha: envSha || commits[0]?.sha || "unknown",
      commits,
    };
    setCached("github:updates", payload, 5 * 60_000);
    sendJson(res, 200, payload);
  } catch {
    sendJson(res, 200, {
      latestSha: envSha || "unknown",
      commits: [],
    });
  }
}

async function handleAniSkip(malId, ep, res) {
  const cacheKey = `aniskip:${malId}:${ep}`;
  const cached = await getCachedPersistent(cacheKey, 60 * 60_000);
  if (cached) return sendJson(res, 200, cached);

  try {
    const url = `https://api.aniskip.com/v2/skip-times/${malId}/${ep}?types[]=op&types[]=ed&episodeLength=0`;
    const upstream = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": DEFAULT_UA },
    });
    if (!upstream.ok) {
      const empty = { intro: null, outro: null };
      setCached(cacheKey, empty, 15 * 60_000);
      return sendJson(res, 200, empty);
    }
    const json = await upstream.json();
    let intro = null;
    let outro = null;
    if (json?.found && Array.isArray(json.results)) {
      for (const item of json.results) {
        if (item.skipType === "op" && item.interval) {
          intro = { start: item.interval.startTime, end: item.interval.endTime };
        } else if (item.skipType === "ed" && item.interval) {
          outro = { start: item.interval.startTime, end: item.interval.endTime };
        }
      }
    }
    const payload = { intro, outro };
    setCached(cacheKey, payload, 60 * 60_000);
    sendJson(res, 200, payload);
  } catch {
    sendJson(res, 200, { intro: null, outro: null });
  }
}

// --- FlixCloud helpers (from Anivexa-API README) ---
const FLIX_IMAGE_XOR_KEY = Uint8Array.from([
  157, 42, 241, 71, 179, 142, 92, 112,
  166, 25, 228, 59, 216, 98, 15, 197,
]);

function decryptFlixManifest(rawBuffer, playlistKey) {
  const trimmed = Buffer.from(rawBuffer).toString("utf8").trim();
  if (trimmed.startsWith("#EXTM3U")) return trimmed;

  const key = Buffer.from(playlistKey, "base64");
  const payload = Buffer.from(trimmed, "base64");
  const out = Buffer.alloc(payload.length);
  for (let i = 0; i < payload.length; i++) {
    out[i] = payload[i] ^ key[i % key.length];
  }
  const text = out.toString("utf8").trim();
  if (!text.startsWith("#EXTM3U")) {
    throw new Error("FlixCloud manifest decrypt failed");
  }
  return text;
}

function unwrapFlixImageSegment(bodyBuffer) {
  const body = Buffer.isBuffer(bodyBuffer) ? bodyBuffer : Buffer.from(bodyBuffer);
  let offset = 0;
  let needsXor = false;

  const isWebp =
    body.length > 12 &&
    body[0] === 0x52 && body[1] === 0x49 && body[2] === 0x46 && body[3] === 0x46 &&
    body[8] === 0x57 && body[9] === 0x45 && body[10] === 0x42 && body[11] === 0x50;

  const isPng =
    body.length > 8 &&
    body[0] === 0x89 && body[1] === 0x50 && body[2] === 0x4e && body[3] === 0x47 &&
    body[4] === 0x0d && body[5] === 0x0a && body[6] === 0x1a && body[7] === 0x0a;

  if (isWebp) {
    offset = 12;
    needsXor = body[offset] !== 0x47;
  } else if (isPng) {
    offset = 8;
    needsXor = body[offset] !== 0x47;
  }

  if (!offset) return body;

  const out = Buffer.from(body.subarray(offset));
  if (needsXor) {
    for (let i = 0; i < out.length; i++) {
      out[i] ^= FLIX_IMAGE_XOR_KEY[i % FLIX_IMAGE_XOR_KEY.length];
    }
  }
  return out;
}

function sanitizeHeaderUrl(raw) {
  if (!raw || typeof raw !== "string") return "";
  const cleaned = raw.replace(/[\r\n]/g, "").trim();
  if (!cleaned) return "";
  try {
    const u = new URL(cleaned);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    return u.toString();
  } catch {
    return "";
  }
}

function buildProxyHeaders(referer, origin, rangeHeader) {
  const headers = {
    "User-Agent": DEFAULT_UA,
    Accept: "*/*",
  };
  const safeRef = sanitizeHeaderUrl(referer);
  const safeOrig = sanitizeHeaderUrl(origin);
  if (safeRef) headers.Referer = safeRef;
  if (safeOrig) headers.Origin = new URL(safeOrig).origin;
  if (rangeHeader && typeof rangeHeader === "string" && !/[\r\n]/.test(rangeHeader)) {
    headers.Range = rangeHeader;
  }
  return headers;
}

function makeProxyUrl(route, targetUrl, referer, origin, extra = {}) {
  const params = new URLSearchParams({ url: targetUrl });
  if (referer) params.set("referer", referer);
  if (origin) params.set("origin", origin);
  for (const [k, v] of Object.entries(extra)) {
    if (v !== undefined && v !== null && v !== "") params.set(k, String(v));
  }
  return `${route}?${params.toString()}`;
}

function rewriteM3u8(text, baseUrl, referer, origin, route = "/api/proxy/stream", segRoute = "/api/proxy/stream", extra = {}) {
  return text
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;

      if (trimmed.startsWith("#")) {
        // Rewrite URI="..." inside EXT-X-KEY, EXT-X-MAP, EXT-X-MEDIA, etc.
        return line.replace(/URI="([^"]+)"/g, (_m, uri) => {
          try {
            const abs = new URL(uri, baseUrl).toString();
            const isPlaylist = /\.m3u8(\?|$)/i.test(abs);
            const targetRoute = isPlaylist ? route : segRoute;
            return `URI="${makeProxyUrl(targetRoute, abs, referer, origin, isPlaylist ? extra : {})}"`;
          } catch {
            return `URI="${uri}"`;
          }
        });
      }

      try {
        const abs = new URL(trimmed, baseUrl).toString();
        const isPlaylist = /\.m3u8(\?|$)/i.test(abs);
        const targetRoute = isPlaylist ? route : segRoute;
        return makeProxyUrl(targetRoute, abs, referer, origin, isPlaylist ? extra : {});
      } catch {
        return line;
      }
    })
    .join("\n");
}

function assTimeToVtt(t) {
  const m = String(t).trim().match(/^(\d+):(\d{2}):(\d{2})\.(\d{2,3})$/);
  if (!m) return "00:00:00.000";
  const hh = m[1].padStart(2, "0");
  const mm = m[2];
  const ss = m[3];
  const ms = m[4].length === 2 ? `${m[4]}0` : m[4];
  return `${hh}:${mm}:${ss}.${ms}`;
}

function convertAssToVtt(assText) {
  const lines = assText.split(/\r?\n/);
  const cues = ["WEBVTT", ""];
  let formatFields = ["Layer", "Start", "End", "Style", "Name", "MarginL", "MarginR", "MarginV", "Effect", "Text"];

  for (const raw of lines) {
    const line = raw.trim();
    if (line.startsWith("Format:")) {
      formatFields = line.slice(7).split(",").map((s) => s.trim());
      continue;
    }
    if (!line.startsWith("Dialogue:")) continue;

    const rest = line.slice(9).trimStart();
    const parts = [];
    let idx = 0;
    for (let i = 0; i < formatFields.length - 1; i++) {
      const comma = rest.indexOf(",", idx);
      if (comma === -1) break;
      parts.push(rest.slice(idx, comma).trim());
      idx = comma + 1;
    }
    parts.push(rest.slice(idx));

    const startIdx = formatFields.indexOf("Start");
    const endIdx = formatFields.indexOf("End");
    const textIdx = formatFields.length - 1;
    if (startIdx < 0 || endIdx < 0 || parts.length <= textIdx) continue;

    const start = assTimeToVtt(parts[startIdx]);
    const end = assTimeToVtt(parts[endIdx]);
    const text = parts[textIdx]
      .replace(/\{[^}]*\}/g, "")
      .replace(/\\N|\\n/g, "\n")
      .replace(/\\h/g, " ")
      .trim();

    if (!text) continue;
    cues.push(`${start} --> ${end}`);
    cues.push(text);
    cues.push("");
  }

  return cues.join("\n");
}

function convertSrtToVtt(srtText) {
  const normalized = srtText
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, "$1.$2");
  return `WEBVTT\n\n${normalized.trim()}\n`;
}

const MAX_PROXY_BUFFER_BYTES = 16 * 1024 * 1024;
const MAX_SYNC_BODY_BYTES = 64 * 1024;

function isPrivateIpv4(ip) {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [o0, o1] = parts;
  if (o0 === 0 || o0 === 10 || o0 === 127) return true;
  if (o0 === 100 && o1 >= 64 && o1 <= 127) return true; // CGNAT
  if (o0 === 169 && o1 === 254) return true; // Link-local / cloud metadata
  if (o0 === 172 && o1 >= 16 && o1 <= 31) return true;
  if (o0 === 192 && o1 === 168) return true;
  if (o0 === 198 && (o1 === 18 || o1 === 19)) return true; // Benchmark
  if (o0 >= 224) return true; // Multicast & reserved
  return false;
}

function isPrivateOrReservedIp(rawIp) {
  const ip = String(rawIp || "").trim().toLowerCase().split("%")[0];
  const ver = isIP(ip);
  if (ver === 4) return isPrivateIpv4(ip);
  if (ver !== 6) return true;

  if (ip === "::" || ip === "::1") return true;

  // IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1)
  if (ip.startsWith("::ffff:")) {
    const rest = ip.slice(7);
    if (rest.includes(".")) return isPrivateIpv4(rest);
    const hexParts = rest.split(":");
    if (hexParts.length === 2) {
      const hi = parseInt(hexParts[0], 16);
      const lo = parseInt(hexParts[1], 16);
      if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
        const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
        return isPrivateIpv4(ipv4);
      }
    }
  }

  // Normalize leading hextet for prefix checks
  const firstGroup = ip.split(":")[0];
  const h0 = parseInt(firstGroup || "0", 16);
  if (!Number.isNaN(h0)) {
    if ((h0 & 0xfe00) === 0xfc00) return true; // fc00::/7 ULA
    if (h0 >= 0xfe80 && h0 <= 0xfebf) return true; // fe80::/10 link-local
    if (h0 >= 0xfec0 && h0 <= 0xfeff) return true; // fec0::/10 site-local
    if (h0 >= 0xff00) return true; // ff00::/8 multicast
  }
  return false;
}

async function assertSafePublicUrl(raw) {
  const parsed = new URL(raw);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only http/https URLs are allowed");
  }
  const host = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".arpa")
  ) {
    throw new Error("Blocked internal hostname");
  }

  if (isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error("Blocked private or reserved IP address");
    }
    return parsed.toString();
  }

  const addrs = await dnsLookup(host, { all: true });
  if (!addrs.length || addrs.some((a) => isPrivateOrReservedIp(a.address))) {
    throw new Error("URL resolves to a blocked or internal IP address");
  }
  return parsed.toString();
}

async function safeFetchWithRedirects(rawUrl, options = {}, maxRedirects = 5) {
  let currentUrl = await assertSafePublicUrl(rawUrl);
  for (let i = 0; i <= maxRedirects; i++) {
    const upstream = await fetch(currentUrl, {
      ...options,
      redirect: "manual",
      signal: options.signal || AbortSignal.timeout(15_000),
    });
    if (upstream.status >= 300 && upstream.status < 400) {
      const location = upstream.headers.get("location");
      await upstream.body?.cancel().catch(() => {});
      if (!location || i === maxRedirects) {
        throw new Error("Upstream redirect limit reached or invalid redirect");
      }
      const nextUrl = new URL(location, currentUrl).toString();
      currentUrl = await assertSafePublicUrl(nextUrl);
      continue;
    }
    return { upstream, finalUrl: currentUrl };
  }
  throw new Error("Too many upstream redirects");
}

async function readResponseBufferWithLimit(upstream, maxBytes = MAX_PROXY_BUFFER_BYTES) {
  const cl = Number(upstream.headers.get("content-length") || 0);
  if (cl > maxBytes) {
    await upstream.body?.cancel().catch(() => {});
    const err = new Error("Upstream response exceeds maximum allowed size");
    err.statusCode = 413;
    throw err;
  }
  if (!upstream.body) return Buffer.alloc(0);
  const reader = upstream.body.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      const err = new Error("Upstream response exceeds maximum allowed size");
      err.statusCode = 413;
      throw err;
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks, total);
}

async function handleStreamProxy(req, res, urlObj) {
  const rawUrl = urlObj.searchParams.get("url");
  if (!rawUrl) return sendJson(res, 400, { error: "Missing url parameter" });

  let referer = urlObj.searchParams.get("referer") || "";
  let origin = urlObj.searchParams.get("origin") || "";
  if (!referer && /^https?:\/\/([^/]+\.)?fernbucket\.cc\//i.test(rawUrl)) {
    referer = "https://flixcloud.cc/";
    if (!origin) origin = "https://flixcloud.cc";
  }

  let upstream, finalUrl;
  try {
    ({ upstream, finalUrl } = await safeFetchWithRedirects(rawUrl, {
      headers: buildProxyHeaders(referer, origin, req.headers.range),
    }));
  } catch (err) {
    return sendJson(res, 400, { error: err.message });
  }

  if (!upstream.ok && upstream.status !== 206) {
    return sendJson(res, upstream.status, { error: `Upstream HTTP ${upstream.status}` });
  }

  const targetUrl = finalUrl || rawUrl;
  const contentType = upstream.headers.get("content-type") || "";
  const isDefinitelyM3u8 =
    /mpegurl|m3u8/i.test(contentType) ||
    /\.m3u8(\?|$)/i.test(targetUrl);
  const isLikelyBinaryMedia =
    /video\/|audio\/|mp2t|mp4|webm|octet-stream/i.test(contentType) &&
    !/\.m3u8(\?|$)/i.test(targetUrl) &&
    !/\.png(\?|$)/i.test(targetUrl) &&
    !/\.(ass|ssa|vtt|srt)(\?|$)/i.test(targetUrl);

  if (!isDefinitelyM3u8 && isLikelyBinaryMedia && upstream.body) {
    const headers = applySecurityHeaders({
      "Content-Type": contentType || "application/octet-stream",
      "Accept-Ranges": upstream.headers.get("accept-ranges") || "bytes",
    });
    const contentRange = upstream.headers.get("content-range");
    const contentLength = upstream.headers.get("content-length");
    if (contentRange) headers["Content-Range"] = contentRange;
    if (contentLength) headers["Content-Length"] = contentLength;

    res.writeHead(upstream.status, headers);
    const nodeStream = Readable.fromWeb(upstream.body);
    nodeStream.on("error", () => {
      if (!res.writableEnded) res.destroy();
    });
    res.on("close", () => {
      if (!nodeStream.destroyed) nodeStream.destroy();
    });
    return nodeStream.pipe(res);
  }

  let buf;
  try {
    buf = await readResponseBufferWithLimit(upstream);
  } catch (err) {
    return sendJson(res, err.statusCode || 502, { error: err.message });
  }
  const headText = buf.subarray(0, 64).toString("utf8").trimStart();
  const looksLikeM3u8 = isDefinitelyM3u8 || headText.startsWith("#EXTM3U");

  if (looksLikeM3u8) {
    const rewritten = rewriteM3u8(buf.toString("utf8"), targetUrl, referer, origin);
    res.writeHead(
      200,
      applySecurityHeaders({
        "Content-Type": "application/vnd.apple.mpegurl; charset=utf-8",
        "Cache-Control": "no-cache",
      })
    );
    return res.end(rewritten);
  }

  const looksLikeAss =
    /\.(ass|ssa)(\?|$)/i.test(targetUrl) ||
    headText.startsWith("[Script Info]");

  if (looksLikeAss) {
    const vtt = convertAssToVtt(buf.toString("utf8"));
    res.writeHead(
      200,
      applySecurityHeaders({
        "Content-Type": "text/vtt; charset=utf-8",
        "Cache-Control": "public, max-age=3600",
      })
    );
    return res.end(vtt);
  }

  const looksLikeSrt =
    /\.srt(\?|$)/i.test(targetUrl) ||
    /^\uFEFF?\d+\s*\r?\n\d{2}:\d{2}:\d{2},\d{3}\s*-->/.test(headText);

  if (looksLikeSrt) {
    const vtt = convertSrtToVtt(buf.toString("utf8"));
    res.writeHead(
      200,
      applySecurityHeaders({
        "Content-Type": "text/vtt; charset=utf-8",
        "Cache-Control": "public, max-age=3600",
      })
    );
    return res.end(vtt);
  }

  const looksLikeVtt =
    /\.vtt(\?|$)/i.test(targetUrl) ||
    headText.startsWith("WEBVTT");

  if (looksLikeVtt) {
    res.writeHead(
      200,
      applySecurityHeaders({
        "Content-Type": "text/vtt; charset=utf-8",
        "Cache-Control": "public, max-age=3600",
      })
    );
    return res.end(buf);
  }

  const headers = applySecurityHeaders({
    "Content-Type": contentType || "application/octet-stream",
    "Accept-Ranges": upstream.headers.get("accept-ranges") || "bytes",
  });
  const contentRange = upstream.headers.get("content-range");
  if (contentRange) headers["Content-Range"] = contentRange;
  headers["Content-Length"] = String(buf.length);

  res.writeHead(upstream.status, headers);
  res.end(buf);
}

async function handleFlixManifestProxy(res, urlObj) {
  const rawUrl = urlObj.searchParams.get("url");
  const playlistKey = urlObj.searchParams.get("key") || "";
  if (!rawUrl) return sendJson(res, 400, { error: "Missing url parameter" });

  const referer = urlObj.searchParams.get("referer") || "https://flixcloud.cc/";
  const origin = urlObj.searchParams.get("origin") || "https://flixcloud.cc";

  let upstream, finalUrl;
  try {
    ({ upstream, finalUrl } = await safeFetchWithRedirects(rawUrl, {
      headers: buildProxyHeaders(referer, origin),
    }));
  } catch (err) {
    return sendJson(res, 400, { error: err.message });
  }

  if (!upstream.ok) {
    return sendJson(res, upstream.status, { error: `Flix manifest HTTP ${upstream.status}` });
  }

  let rawBuf;
  try {
    rawBuf = await readResponseBufferWithLimit(upstream, 4 * 1024 * 1024);
  } catch (err) {
    return sendJson(res, err.statusCode || 502, { error: err.message });
  }
  const plainText = playlistKey ? decryptFlixManifest(rawBuf, playlistKey) : rawBuf.toString("utf8");
  const rewritten = rewriteM3u8(
    plainText,
    finalUrl || rawUrl,
    referer,
    origin,
    "/api/proxy/flix",
    "/api/proxy/flix-seg",
    { key: playlistKey }
  );

  res.writeHead(
    200,
    applySecurityHeaders({
      "Content-Type": "application/vnd.apple.mpegurl; charset=utf-8",
      "Cache-Control": "no-cache",
    })
  );
  res.end(rewritten);
}

async function handleFlixSegmentProxy(res, urlObj) {
  const rawUrl = urlObj.searchParams.get("url");
  if (!rawUrl) return sendJson(res, 400, { error: "Missing url parameter" });

  const referer = urlObj.searchParams.get("referer") || "https://flixcloud.cc/";
  const origin = urlObj.searchParams.get("origin") || "https://flixcloud.cc";

  let upstream;
  try {
    ({ upstream } = await safeFetchWithRedirects(rawUrl, {
      headers: buildProxyHeaders(referer, origin),
    }));
  } catch (err) {
    return sendJson(res, 400, { error: err.message });
  }

  if (!upstream.ok) {
    return sendJson(res, upstream.status, { error: `Flix segment HTTP ${upstream.status}` });
  }

  let rawBuf;
  try {
    rawBuf = await readResponseBufferWithLimit(upstream);
  } catch (err) {
    return sendJson(res, err.statusCode || 502, { error: err.message });
  }
  const unwrapped = unwrapFlixImageSegment(rawBuf);

  res.writeHead(
    200,
    applySecurityHeaders({
      "Content-Type": "video/mp2t",
      "Content-Length": String(unwrapped.length),
    })
  );
  res.end(unwrapped);
}

async function readRequestBodyWithLimit(req, maxBytes = MAX_SYNC_BODY_BYTES) {
  const chunks = [];
  let total = 0;
  for await (const c of req) {
    total += c.length;
    if (total > maxBytes) {
      const err = new Error("Request body too large");
      err.statusCode = 413;
      throw err;
    }
    chunks.push(c);
  }
  return Buffer.concat(chunks, total).toString("utf8");
}

async function handleAnivexaForward(req, res, pathname, search) {
  const targetPath = pathname.replace(/^\/api\/(?:engine|anivexa)/, "") || "/";

  if (!ANIVEXA_API_URL) {
    try {
      const requestUrl = `http://localhost:${PORT}${targetPath}${search}`;
      const request = new Request(requestUrl, {
        method: req.method,
        headers: req.headers,
      });
      const response = await anivexaWorker.fetch(request, { API_VERSION: "2.3" });
      res.statusCode = response.status;
      for (const [k, v] of response.headers) {
        if (k.toLowerCase() !== "access-control-allow-origin") {
          res.setHeader(k, v);
        }
      }
      for (const [k, v] of Object.entries(BASE_SECURITY_HEADERS)) {
        res.setHeader(k, v);
      }
      const ct = (response.headers.get("content-type") || "").toLowerCase();
      const rawBuf = Buffer.from(await response.arrayBuffer());
      if (ct.includes("application/json") || ct.includes("mpegurl") || ct.includes("text/plain")) {
        const localPrefixRe = new RegExp(`https?://(?:localhost|127\\.0\\.0\\.1):${PORT}/stream/`, "g");
        const rewritten = rawBuf.toString("utf8").replace(localPrefixRe, "/api/engine/stream/");
        res.removeHeader("content-length");
        return res.end(rewritten);
      }
      return res.end(rawBuf);
    } catch (err) {
      return sendJson(res, 500, {
        error: "Embedded stream engine error",
      });
    }
  }

  const targetUrl = `${ANIVEXA_API_URL}${targetPath}${search}`;
  try {
    const upstream = await fetch(targetUrl, {
      method: req.method,
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(20_000),
    });
    const text = await upstream.text();
    res.writeHead(
      upstream.status,
      applySecurityHeaders({
        "Content-Type": upstream.headers.get("content-type") || "application/json; charset=utf-8",
      })
    );
    res.end(text);
  } catch (err) {
    sendJson(res, 502, {
      error: "Unable to reach stream engine",
    });
  }
}

function getRequestOrigin(req) {
  const host = req?.headers?.["x-forwarded-host"] || req?.headers?.host;
  const proto = req?.headers?.["x-forwarded-proto"] || (host && !host.startsWith("localhost") ? "https" : "http");
  if (host) return `${String(proto).split(",")[0].trim()}://${String(host).split(",")[0].trim()}`;
  return "https://ani3lix.cv";
}

function escapeAttr(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

async function fetchAnimeSeoMeta(animeId) {
  const key = `seo:anime:${animeId}`;
  const cached = await getCachedPersistent(key, 6 * 3600_000);
  if (cached) return cached;
  try {
    const query = `query ($id: Int) { Media(id: $id, type: ANIME) { id title { english romaji } description(asHtml: false) bannerImage coverImage { extraLarge large } format episodes } }`;
    const r = await fetch(ANILIST_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ query, variables: { id: Number(animeId) } }),
      signal: AbortSignal.timeout(1500),
    });
    if (!r.ok) return null;
    const j = await r.json();
    const m = j?.data?.Media;
    if (!m) return null;
    const meta = {
      title: m.title?.english || m.title?.romaji || `Anime #${animeId}`,
      description: String(m.description || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 160),
      image: m.bannerImage || m.coverImage?.extraLarge || m.coverImage?.large || "",
      format: m.format || "TV",
      episodes: m.episodes || null,
    };
    setCached(key, meta, 6 * 3600_000);
    return meta;
  } catch {
    return null;
  }
}

async function serveStaticDist(res, pathname, req) {
  if (!existsSync(DIST_DIR)) return false;
  const relPath = (pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "")).replace(/\.\./g, "");
  let filePath = resolve(DIST_DIR, relPath);
  if (!filePath.startsWith(DIST_DIR + sep) && filePath !== resolve(DIST_DIR, "index.html")) {
    return false;
  }

  if (!existsSync(filePath) || statSync(filePath).isDirectory()) {
    filePath = resolve(DIST_DIR, "index.html");
  }
  if (!existsSync(filePath)) return false;

  const ext = extname(filePath);
  let content = readFileSync(filePath);

function injectSeoMeta(html, { title, description, url, image, h1Text, bodySummary }) {
  const t = escapeAttr(title);
  const d = escapeAttr(description);
  const u = escapeAttr(url);
  const img = escapeAttr(image);
  const h1 = escapeHtml(h1Text || title);
  const srStyle =
    "position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0";
  const summaryHtml = bodySummary
    ? `\n      <p style="${srStyle}">${escapeHtml(bodySummary)}</p>`
    : "";
  return html
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${t}</title>`)
    .replace(/(<meta\s+name="description"\s+content=")[^"]*(")/i, `$1${d}$2`)
    .replace(/(<link\s+rel="canonical"\s+href=")[^"]*(")/i, `$1${u}$2`)
    .replace(/(<meta\s+property="og:title"\s+content=")[^"]*(")/i, `$1${t}$2`)
    .replace(/(<meta\s+property="og:description"\s+content=")[^"]*(")/i, `$1${d}$2`)
    .replace(/(<meta\s+property="og:url"\s+content=")[^"]*(")/i, `$1${u}$2`)
    .replace(/(<meta\s+property="og:image"\s+content=")[^"]*(")/i, `$1${img}$2`)
    .replace(/(<meta\s+name="twitter:title"\s+content=")[^"]*(")/i, `$1${t}$2`)
    .replace(/(<meta\s+name="twitter:description"\s+content=")[^"]*(")/i, `$1${d}$2`)
    .replace(/(<meta\s+name="twitter:image"\s+content=")[^"]*(")/i, `$1${img}$2`)
    .replace(
      /<h1\b[^>]*>[\s\S]*?<\/h1>/i,
      `<h1 style="${srStyle}">${h1}</h1>${summaryHtml}`
    );
}

const STATIC_ROUTE_SEO = {
  "/browse": {
    title: "Browse & Filter Anime Catalog — Ani3Lix",
    description: "Search and filter thousands of subbed and dubbed anime, seasonal hits, and movies by genre, year, and format on Ani3Lix.",
    h1Text: "Browse & Filter HD Anime Catalog — Ani3Lix",
  },
  "/schedule": {
    title: "7-Day Anime Airing Schedule — Ani3Lix",
    description: "Live countdowns and weekly airing times for currently airing seasonal anime episodes on Ani3Lix.",
    h1Text: "7-Day Anime Airing Schedule & Countdowns — Ani3Lix",
  },
  "/about": {
    title: "About Ani3Lix — Modern Anime Streaming",
    description: "Learn about Ani3Lix features: 13-provider multi-source fallback, AniSkip, AniList OAuth sync, and Liquid Glass UI.",
    h1Text: "About Ani3Lix — Liquid Glass Anime Streaming",
  },
  "/faq": {
    title: "Frequently Asked Questions (FAQ) — Ani3Lix",
    description: "Answers to common questions about Ani3Lix streaming, providers, AniList sync, subtitles, and PWA installation.",
    h1Text: "Ani3Lix Frequently Asked Questions (FAQ)",
  },
  "/dmca": {
    title: "DMCA & Copyright Disclaimer — Ani3Lix",
    description: "DMCA notice and copyright compliance information for Ani3Lix.",
    h1Text: "DMCA & Copyright Disclaimer — Ani3Lix",
  },
  "/privacy": {
    title: "Privacy Policy — Ani3Lix",
    description: "Privacy Policy detailing how Ani3Lix handles local storage, AniList OAuth, and optional cloud sync.",
    h1Text: "Privacy Policy — Ani3Lix",
  },
  "/terms": {
    title: "Terms of Service — Ani3Lix",
    description: "Terms of Service for using the Ani3Lix web application.",
    h1Text: "Terms of Service — Ani3Lix",
  },
};

async function notifyIndexNow(paths = []) {
  if (!INDEXNOW_KEY || !paths.length) return;
  const origin = (process.env.PUBLIC_SITE_URL || "https://ani3lix.cv").replace(/\/+$/, "");
  const host = new URL(origin).host;
  const urlList = [...new Set(paths)].slice(0, 100).map((p) => (p.startsWith("http") ? p : `${origin}${p}`));
  try {
    await fetch("https://api.indexnow.org/indexnow", {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({
        host,
        key: INDEXNOW_KEY,
        keyLocation: `${origin}/${INDEXNOW_KEY}.txt`,
        urlList,
      }),
      signal: AbortSignal.timeout(8_000),
    });
  } catch {}
}

  if (ext === ".html") {
    const origin = getRequestOrigin(req);
    const cleanPath = pathname.replace(/\/+$/, "") || "/";
    const watchSeoMatch = pathname.match(/^\/(?:watch|anime)\/(\d+)\/?$/);
    const playlistSeoMatch = pathname.match(/^\/playlist\/([a-zA-Z0-9_-]{4,24})\/?$/);
    if (watchSeoMatch) {
      const meta = await fetchAnimeSeoMeta(watchSeoMatch[1]);
      if (meta) {
        const desc = meta.description || `Watch ${meta.title} in HD Sub & Dub on Ani3Lix.`;
        content = Buffer.from(
          injectSeoMeta(content.toString("utf8"), {
            title: `Watch ${meta.title} — Ani3Lix`,
            description: desc,
            url: `${origin}/watch/${watchSeoMatch[1]}`,
            image: meta.image || `${origin}/og-banner.jpg`,
            h1Text: `Watch ${meta.title} Online Free (Sub & Dub) — Ani3Lix`,
            bodySummary: desc,
          }),
          "utf8"
        );
      }
    } else if (playlistSeoMatch && CLOUD_ENABLED) {
      const plId = playlistSeoMatch[1];
      let pl = getCached(`playlist:${plId}`);
      if (!pl) {
        const raw = await redisCmd(["GET", `ani3lix:playlist:${plId}`]);
        if (raw) {
          try {
            pl = JSON.parse(raw);
            setCached(`playlist:${plId}`, pl, 300_000);
          } catch {}
        }
      }
      if (pl?.name) {
        const firstCover =
          pl.items?.[0]?.coverImage?.extraLarge ||
          pl.items?.[0]?.coverImage?.large ||
          `${origin}/og-banner.jpg`;
        const desc = `${pl.items?.length || 0} anime curated by ${pl.author || "Ani3Lix User"} on Ani3Lix.`;
        content = Buffer.from(
          injectSeoMeta(content.toString("utf8"), {
            title: `${pl.name} — Ani3Lix Playlist`,
            description: desc,
            url: `${origin}/playlist/${plId}`,
            image: firstCover,
            h1Text: `${pl.name} — Curated Anime Playlist on Ani3Lix`,
            bodySummary: desc,
          }),
          "utf8"
        );
      }
    } else if (STATIC_ROUTE_SEO[cleanPath]) {
      const seo = STATIC_ROUTE_SEO[cleanPath];
      content = Buffer.from(
        injectSeoMeta(content.toString("utf8"), {
          title: seo.title,
          description: seo.description,
          url: `${origin}${cleanPath}`,
          image: `${origin}/og-banner.jpg`,
          h1Text: seo.h1Text,
          bodySummary: seo.description,
        }),
        "utf8"
      );
    }
  }

  const cacheControl =
    ext === ".html"
      ? "no-cache"
      : pathname.startsWith("/assets/")
      ? "public, max-age=31536000, immutable"
      : "public, max-age=86400";

  res.writeHead(
    200,
    applySecurityHeaders(
      {
        "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
        "Cache-Control": cacheControl,
      },
      ext === ".html"
    )
  );
  res.end(content);
  return true;
}

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(
      204,
      applySecurityHeaders({
        "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization",
      })
    );
    return res.end();
  }

  const urlObj = new URL(req.url, `http://localhost:${PORT}`);
  const { pathname, search } = urlObj;

  try {
    if (pathname === "/api/health") {
      return sendJson(res, 200, {
        ok: true,
        mode: ANIVEXA_API_URL ? "external" : "embedded",
        engine: ANIVEXA_API_URL ? "external" : "in-process",
        activeUsers: pruneAndCountActiveUsers(),
      });
    }
    if (pathname === "/api/ping") {
      if (!(await checkRateLimit("ping", req, 30, 60_000))) {
        return sendJson(res, 429, { error: "Rate limit exceeded" });
      }
      const sid = urlObj.searchParams.get("sid") || "";
      const activeUsers = recordSessionPing(req, sid);
      return sendJson(res, 200, { ok: true, activeUsers });
    }
    if (pathname === "/api/stats") {
      return sendJson(res, 200, {
        activeUsers: pruneAndCountActiveUsers(),
        peakToday: peakActiveToday,
        uptimeHours: Number(((Date.now() - SERVER_START_MS) / 3600_000).toFixed(2)),
      });
    }
    if (pathname === "/api/config") {
      const adEnabled = await getAdsEnabled();
      const announcement = await getSiteAnnouncement();
      return sendJson(res, 200, {
        adEnabled,
        announcement,
        bannerTopHtml: adEnabled ? process.env.AD_BANNER_TOP_HTML || "" : "",
        bannerFooterHtml: adEnabled ? process.env.AD_BANNER_FOOTER_HTML || "" : "",
        nativeHtml: adEnabled ? process.env.AD_NATIVE_HTML || "" : "",
        headScript: adEnabled ? process.env.AD_HEAD_SCRIPT || "" : "",
        supportUrl: process.env.SUPPORT_URL || "",
        telegramChannelUrl: process.env.TELEGRAM_CHANNEL_URL || "",
        redditUrl: process.env.REDDIT_URL || "https://www.reddit.com/r/Ani3LixClan",
        cloudEnabled: CLOUD_ENABLED,
        anilistClientId: process.env.ANILIST_CLIENT_ID || "",
        disqusShortname: process.env.DISQUS_SHORTNAME || "",
        giscusRepo: process.env.GISCUS_REPO || "",
        giscusRepoId: process.env.GISCUS_REPO_ID || "",
        giscusCategory: process.env.GISCUS_CATEGORY || "",
        giscusCategoryId: process.env.GISCUS_CATEGORY_ID || "",
      });
    }
    if (pathname === "/api/auth/register" && req.method === "POST") {
      if (!CLOUD_ENABLED) {
        return sendJson(res, 503, { error: "Cloud accounts require UPSTASH_REDIS_REST_URL & UPSTASH_REDIS_REST_TOKEN" });
      }
      if (!(await checkRateLimit("auth", req, 15, 60_000))) {
        return sendJson(res, 429, { error: "Too many auth requests, try again in a minute" });
      }
      const raw = await readRequestBodyWithLimit(req, 256 * 1024);
      let body;
      try { body = JSON.parse(raw); } catch { return sendJson(res, 400, { error: "Invalid JSON" }); }
      const username = String(body?.username || "").trim();
      const password = String(body?.password || "");
      if (!/^[a-zA-Z0-9_]{3,24}$/.test(username)) {
        return sendJson(res, 400, { error: "Username must be 3-24 letters, numbers, or _" });
      }
      if (password.length < 6 || password.length > 128) {
        return sendJson(res, 400, { error: "Password must be 6-128 characters" });
      }
      const uname = username.toLowerCase();
      const userRecord = {
        username,
        passwordHash: hashPassword(password),
        createdAt: Date.now(),
      };
      const created = await redisCmd(["SET", `ani3lix:user:${uname}`, JSON.stringify(userRecord), "NX"]);
      if (created !== "OK") {
        return sendJson(res, 409, { error: "Username already taken" });
      }
      const initialSync = body?.syncData && typeof body.syncData === "object"
        ? { ...body.syncData, updatedAt: Date.now() }
        : { watchlist: [], history: [], watchedEps: {}, updatedAt: Date.now() };
      await redisCmd(["SET", `ani3lix:sync:${uname}`, JSON.stringify(initialSync)]);
      const token = signAuthToken(uname);
      return sendJson(res, 201, { token, user: { username }, syncData: initialSync });
    }
    if (pathname === "/api/auth/login" && req.method === "POST") {
      if (!CLOUD_ENABLED) {
        return sendJson(res, 503, { error: "Cloud accounts require UPSTASH_REDIS_REST_URL & UPSTASH_REDIS_REST_TOKEN" });
      }
      if (!(await checkRateLimit("auth", req, 20, 60_000))) {
        return sendJson(res, 429, { error: "Too many login attempts, try again in a minute" });
      }
      const raw = await readRequestBodyWithLimit(req, MAX_SYNC_BODY_BYTES);
      let body;
      try { body = JSON.parse(raw); } catch { return sendJson(res, 400, { error: "Invalid JSON" }); }
      const uname = String(body?.username || "").trim().toLowerCase();
      const password = String(body?.password || "");
      const rawUser = await redisCmd(["GET", `ani3lix:user:${uname}`]);
      if (!rawUser) {
        return sendJson(res, 401, { error: "Invalid username or password" });
      }
      const user = JSON.parse(rawUser);
      if (!verifyPassword(password, user.passwordHash)) {
        return sendJson(res, 401, { error: "Invalid username or password" });
      }
      const rawSync = await redisCmd(["GET", `ani3lix:sync:${uname}`]);
      const syncData = rawSync ? JSON.parse(rawSync) : { watchlist: [], history: [], watchedEps: {} };
      const token = signAuthToken(uname);
      return sendJson(res, 200, { token, user: { username: user.username }, syncData });
    }
    if (pathname === "/api/auth/me") {
      const uname = verifyAuthToken(req.headers.authorization);
      if (!uname) return sendJson(res, 401, { error: "Unauthorized" });
      return sendJson(res, 200, { user: { username: uname } });
    }
    if (pathname === "/api/cloud/sync") {
      if (!CLOUD_ENABLED) {
        return sendJson(res, 503, { error: "Cloud sync not configured" });
      }
      const uname = verifyAuthToken(req.headers.authorization);
      if (!uname) return sendJson(res, 401, { error: "Unauthorized" });
      if (req.method === "GET") {
        const rawSync = await redisCmd(["GET", `ani3lix:sync:${uname}`]);
        const syncData = rawSync ? JSON.parse(rawSync) : { watchlist: [], history: [], watchedEps: {} };
        return sendJson(res, 200, { syncData });
      }
      if (req.method === "POST") {
        if (!(await checkRateLimit("cloudsync", req, 60, 60_000))) {
          return sendJson(res, 429, { error: "Rate limit exceeded" });
        }
        const raw = await readRequestBodyWithLimit(req, 256 * 1024);
        let body;
        try { body = JSON.parse(raw); } catch { return sendJson(res, 400, { error: "Invalid JSON" }); }
        const syncData = {
          watchlist: Array.isArray(body?.watchlist) ? body.watchlist.slice(0, 500) : [],
          history: Array.isArray(body?.history) ? body.history.slice(0, 40) : [],
          watchedEps: body?.watchedEps && typeof body.watchedEps === "object" ? body.watchedEps : {},
          preferredProvider: typeof body?.preferredProvider === "string" ? body.preferredProvider.slice(0, 32) : "",
          playerPrefs: body?.playerPrefs && typeof body.playerPrefs === "object" ? body.playerPrefs : {},
          localProfile: body?.localProfile && typeof body.localProfile === "object" ? body.localProfile : {},
          updatedAt: Date.now(),
        };
        await redisCmd(["SET", `ani3lix:sync:${uname}`, JSON.stringify(syncData)]);
        return sendJson(res, 200, { ok: true, updatedAt: syncData.updatedAt });
      }
    }
    const mutateListById = async (redisKey, targetId, mutator) => {
      const rawItems = await redisCmd(["LRANGE", redisKey, 0, 199]);
      const items = parseRedisJsonList(rawItems);
      const idx = items.findIndex((item) => String(item?.id) === String(targetId));
      if (idx === -1) return { found: false, items };
      const updated = mutator(items[idx]);
      if (updated === null) {
        items.splice(idx, 1);
      } else {
        items[idx] = updated;
      }
      await redisCmd(["DEL", redisKey]);
      for (let i = items.length - 1; i >= 0; i--) {
        await redisCmd(["LPUSH", redisKey, JSON.stringify(items[i])]);
      }
      return { found: true, item: updated, items };
    };

    const commentsMatch = pathname.match(/^\/api\/comments\/(\d+)\/(\d+(?:\.\d+)?)$/);
    if (commentsMatch) {
      const [, cAnimeId, cEp] = commentsMatch;
      const listKey = `ani3lix:comments:${cAnimeId}:${cEp}`;
      if (req.method === "GET") {
        if (!CLOUD_ENABLED) {
          return sendJson(res, 200, { comments: [], cloudEnabled: false });
        }
        const rawItems = await redisCmd(["LRANGE", listKey, 0, 99]);
        const comments = parseRedisJsonList(rawItems);
        return sendJson(res, 200, { comments, cloudEnabled: true });
      }
      if (req.method === "POST") {
        if (!CLOUD_ENABLED) {
          return sendJson(res, 503, { error: "Cloud comments require Cloud DB" });
        }
        if (!(await checkRateLimit("comments", req, 15, 60_000))) {
          return sendJson(res, 429, { error: "Posting too fast — wait a moment" });
        }
        const raw = await readRequestBodyWithLimit(req, 8 * 1024);
        let body;
        try {
          body = JSON.parse(raw);
        } catch {
          return sendJson(res, 400, { error: "Invalid JSON" });
        }
        const text = String(body?.text || "").trim();
        if (!text || text.length > 800) {
          return sendJson(res, 400, { error: "Comment must be 1-800 characters" });
        }
        const verifiedUser = verifyAuthToken(req.headers.authorization);
        if (!verifiedUser) {
          return sendJson(res, 401, { error: "Sign in to post a comment" });
        }
        const author = `@${verifiedUser}`;
        const replyTo =
          body?.replyTo && body.replyTo.author
            ? {
                id: String(body.replyTo.id || "").slice(0, 40),
                author: String(body.replyTo.author || "").slice(0, 40),
                preview: String(body.replyTo.preview || "").slice(0, 80),
              }
            : null;
        const comment = {
          id: `${Date.now()}-${randomBytes(3).toString("hex")}`,
          author,
          verified: Boolean(verifiedUser),
          text,
          replyTo,
          likes: [],
          createdAt: Date.now(),
        };
        await redisCmd(["LPUSH", listKey, JSON.stringify(comment)]);
        await redisCmd(["LTRIM", listKey, 0, 99]);
        return sendJson(res, 201, { comment });
      }
    }
    const commentItemMatch = pathname.match(/^\/api\/comments\/(\d+)\/(\d+(?:\.\d+)?)\/([a-zA-Z0-9_-]+)(?:\/(like))?$/);
    if (commentItemMatch) {
      const [, cAnimeId, cEp, cId, action] = commentItemMatch;
      if (!CLOUD_ENABLED) return sendJson(res, 503, { error: "Cloud DB required" });
      const verifiedUser = verifyAuthToken(req.headers.authorization);
      if (!verifiedUser) return sendJson(res, 401, { error: "Sign in required" });
      const listKey = `ani3lix:comments:${cAnimeId}:${cEp}`;
      const actor = `@${verifiedUser}`.toLowerCase();

      if (action === "like" && req.method === "POST") {
        const result = await mutateListById(listKey, cId, (item) => {
          const likes = Array.isArray(item.likes) ? [...item.likes] : [];
          const has = likes.includes(actor);
          return {
            ...item,
            likes: has ? likes.filter((u) => u !== actor) : [...likes, actor],
          };
        });
        if (!result.found) return sendJson(res, 404, { error: "Comment not found" });
        return sendJson(res, 200, { comment: result.item });
      }
      if (req.method === "PATCH") {
        const raw = await readRequestBodyWithLimit(req, 8 * 1024);
        let body;
        try {
          body = JSON.parse(raw);
        } catch {
          return sendJson(res, 400, { error: "Invalid JSON" });
        }
        const nextText = String(body?.text || "").trim();
        if (!nextText || nextText.length > 800) {
          return sendJson(res, 400, { error: "Comment must be 1-800 characters" });
        }
        let forbidden = false;
        const result = await mutateListById(listKey, cId, (item) => {
          if (String(item.author || "").toLowerCase() !== actor) {
            forbidden = true;
            return item;
          }
          return { ...item, text: nextText, editedAt: Date.now() };
        });
        if (!result.found) return sendJson(res, 404, { error: "Comment not found" });
        if (forbidden) return sendJson(res, 403, { error: "You can only edit your own comment" });
        return sendJson(res, 200, { comment: result.item });
      }
      if (req.method === "DELETE") {
        let forbidden = false;
        const result = await mutateListById(listKey, cId, (item) => {
          if (String(item.author || "").toLowerCase() !== actor) {
            forbidden = true;
            return item;
          }
          return null;
        });
        if (!result.found) return sendJson(res, 404, { error: "Comment not found" });
        if (forbidden) return sendJson(res, 403, { error: "You can only delete your own comment" });
        return sendJson(res, 200, { ok: true, id: cId });
      }
    }
    const reactMatch = pathname.match(/^\/api\/reactions\/(\d+)\/(\d+(?:\.\d+)?)$/);
    if (reactMatch) {
      const [, rAnimeId, rEp] = reactMatch;
      const reactKey = `ani3lix:react:${rAnimeId}:${rEp}`;
      const parseCounts = (arr) => {
        const counts = { fire: 0, love: 0, feels: 0, peak: 0 };
        if (Array.isArray(arr)) {
          for (let i = 0; i < arr.length; i += 2) {
            if (arr[i] in counts) counts[arr[i]] = Number(arr[i + 1]) || 0;
          }
        }
        return counts;
      };
      if (req.method === "GET") {
        if (!CLOUD_ENABLED) return sendJson(res, 200, { counts: { fire: 0, love: 0, feels: 0, peak: 0 } });
        const rawArr = await redisCmd(["HGETALL", reactKey]);
        return sendJson(res, 200, { counts: parseCounts(rawArr) });
      }
      if (req.method === "POST") {
        if (!CLOUD_ENABLED) return sendJson(res, 503, { error: "Cloud reactions require Upstash Redis" });
        if (!(await checkRateLimit("reactions", req, 40, 60_000))) {
          return sendJson(res, 429, { error: "Slow down a bit!" });
        }
        const raw = await readRequestBodyWithLimit(req, 1024);
        let body;
        try { body = JSON.parse(raw); } catch { return sendJson(res, 400, { error: "Invalid JSON" }); }
        const type = String(body?.type || "");
        if (!["fire", "love", "feels", "peak"].includes(type)) {
          return sendJson(res, 400, { error: "Invalid reaction type" });
        }
        await redisCmd(["HINCRBY", reactKey, type, 1]);
        const rawArr = await redisCmd(["HGETALL", reactKey]);
        return sendJson(res, 200, { counts: parseCounts(rawArr) });
      }
    }
    const viewMatch = pathname.match(/^\/api\/view\/(\d+)$/);
    if (viewMatch && req.method === "POST") {
      if (!CLOUD_ENABLED) return sendJson(res, 200, { ok: false });
      if (!(await checkRateLimit("view", req, 30, 60_000))) {
        return sendJson(res, 429, { error: "Rate limit exceeded" });
      }
      const vId = viewMatch[1];
      const dayKey = new Date().toISOString().slice(0, 10);
      const zKey = `ani3lix:views:${dayKey}`;
      const raw = await readRequestBodyWithLimit(req, 4096).catch(() => "");
      if (raw) {
        try {
          const card = JSON.parse(raw);
          if (card && Number(card.id) === Number(vId)) {
            await redisCmd([
              "SET",
              `ani3lix:card:${vId}`,
              JSON.stringify({
                id: Number(vId),
                title: card.title,
                coverImage: card.coverImage,
                format: card.format,
                episodes: card.episodes,
                averageScore: card.averageScore,
              }),
              "EX",
              7 * 86400,
            ]);
          }
        } catch {}
      }
      await redisCmd(["ZINCRBY", zKey, 1, vId]);
      await redisCmd(["EXPIRE", zKey, 48 * 3600]);
      return sendJson(res, 200, { ok: true });
    }
    if (pathname === "/api/trending/live") {
      if (!CLOUD_ENABLED) return sendJson(res, 200, { items: [] });
      const cached = getCached("trending:live");
      if (cached) return sendJson(res, 200, cached);
      const dayKey = new Date().toISOString().slice(0, 10);
      const zKey = `ani3lix:views:${dayKey}`;
      const pairs = await redisCmd(["ZREVRANGE", zKey, 0, 11, "WITHSCORES"]);
      const items = [];
      if (Array.isArray(pairs)) {
        for (let i = 0; i < pairs.length; i += 2) {
          const id = pairs[i];
          const views = Number(pairs[i + 1]) || 0;
          const rawCard = await redisCmd(["GET", `ani3lix:card:${id}`]);
          if (!rawCard) continue;
          try {
            items.push({ ...JSON.parse(rawCard), _viewsToday: views });
          } catch {}
        }
      }
      const payload = { items };
      setCached("trending:live", payload, 60_000);
      return sendJson(res, 200, payload);
    }
    const parseRedisJsonList = (arr) =>
      Array.isArray(arr)
        ? arr
            .map((s) => {
              try {
                return JSON.parse(s);
              } catch {
                return null;
              }
            })
            .filter(Boolean)
        : [];
    if (pathname === "/api/chat") {
      const chatKey = "ani3lix:global_chat";
      if (req.method === "GET") {
        const activeUsers = pruneAndCountActiveUsers();
        if (!CLOUD_ENABLED) {
          return sendJson(res, 200, { messages: [], activeUsers, cloudEnabled: false });
        }
        const cached = getCached("community:chat");
        if (cached) {
          return sendJson(res, 200, { messages: cached, activeUsers, cloudEnabled: true });
        }
        const rawItems = await redisCmd(["LRANGE", chatKey, 0, 59]);
        const messages = parseRedisJsonList(rawItems).reverse();
        setCached("community:chat", messages, 30_000);
        return sendJson(res, 200, { messages, activeUsers, cloudEnabled: true });
      }
      if (req.method === "POST") {
        if (!CLOUD_ENABLED) {
          return sendJson(res, 503, { error: "Global chat requires Cloud DB (DATABASE_URL or Upstash)" });
        }
        if (!(await checkRateLimit("chat", req, 20, 60_000))) {
          return sendJson(res, 429, { error: "Sending too fast — wait a moment" });
        }
        const raw = await readRequestBodyWithLimit(req, 4 * 1024);
        let body;
        try {
          body = JSON.parse(raw);
        } catch {
          return sendJson(res, 400, { error: "Invalid JSON" });
        }
        const text = String(body?.text || "").trim();
        if (!text || text.length > 600) {
          return sendJson(res, 400, { error: "Message must be 1-600 characters" });
        }
        const verifiedUser = verifyAuthToken(req.headers.authorization);
        if (!verifiedUser) {
          return sendJson(res, 401, { error: "Sign in to chat" });
        }
        const author = `@${verifiedUser}`;
        let animeTag = null;
        if (body?.animeTag && Number(body.animeTag.id) > 0) {
          animeTag = {
            id: Number(body.animeTag.id),
            title: String(body.animeTag.title || "Anime").slice(0, 80),
            ep: Number(body.animeTag.ep) > 0 ? Number(body.animeTag.ep) : null,
          };
        }
        const replyTo =
          body?.replyTo && body.replyTo.author
            ? {
                id: String(body.replyTo.id || "").slice(0, 40),
                author: String(body.replyTo.author || "").slice(0, 40),
                preview: String(body.replyTo.preview || "").slice(0, 80),
              }
            : null;
        const msg = {
          id: `${Date.now()}-${randomBytes(3).toString("hex")}`,
          author,
          verified: Boolean(verifiedUser),
          text,
          animeTag,
          replyTo,
          reactions: {},
          createdAt: Date.now(),
        };
        await redisCmd(["LPUSH", chatKey, JSON.stringify(msg)]);
        await redisCmd(["LTRIM", chatKey, 0, 79]);
        cache.delete("community:chat");
        return sendJson(res, 201, { message: msg });
      }
    }
    const chatItemMatch = pathname.match(/^\/api\/chat\/([a-zA-Z0-9_-]+)(?:\/(react))?$/);
    if (chatItemMatch) {
      const [, chatId, action] = chatItemMatch;
      if (!CLOUD_ENABLED) return sendJson(res, 503, { error: "Cloud DB required" });
      const verifiedUser = verifyAuthToken(req.headers.authorization);
      if (!verifiedUser) return sendJson(res, 401, { error: "Sign in required" });
      const chatKey = "ani3lix:global_chat";
      const actor = `@${verifiedUser}`.toLowerCase();

      if (action === "react" && req.method === "POST") {
        const raw = await readRequestBodyWithLimit(req, 1024);
        let body;
        try {
          body = JSON.parse(raw);
        } catch {
          return sendJson(res, 400, { error: "Invalid JSON" });
        }
        const emoji = String(body?.emoji || "").trim();
        if (!["❤️", "🔥", "😂", "👍"].includes(emoji)) {
          return sendJson(res, 400, { error: "Invalid reaction" });
        }
        const result = await mutateListById(chatKey, chatId, (item) => {
          const reactions = { ...(item.reactions || {}) };
          const list = Array.isArray(reactions[emoji]) ? [...reactions[emoji]] : [];
          reactions[emoji] = list.includes(actor)
            ? list.filter((u) => u !== actor)
            : [...list, actor];
          return { ...item, reactions };
        });
        if (!result.found) return sendJson(res, 404, { error: "Message not found" });
        cache.delete("community:chat");
        return sendJson(res, 200, { message: result.item });
      }
      if (req.method === "PATCH") {
        const raw = await readRequestBodyWithLimit(req, 4 * 1024);
        let body;
        try {
          body = JSON.parse(raw);
        } catch {
          return sendJson(res, 400, { error: "Invalid JSON" });
        }
        const nextText = String(body?.text || "").trim();
        if (!nextText || nextText.length > 600) {
          return sendJson(res, 400, { error: "Message must be 1-600 characters" });
        }
        let forbidden = false;
        const result = await mutateListById(chatKey, chatId, (item) => {
          if (String(item.author || "").toLowerCase() !== actor) {
            forbidden = true;
            return item;
          }
          return { ...item, text: nextText, editedAt: Date.now() };
        });
        if (!result.found) return sendJson(res, 404, { error: "Message not found" });
        if (forbidden) return sendJson(res, 403, { error: "You can only edit your own message" });
        cache.delete("community:chat");
        return sendJson(res, 200, { message: result.item });
      }
      if (req.method === "DELETE") {
        let forbidden = false;
        const result = await mutateListById(chatKey, chatId, (item) => {
          if (String(item.author || "").toLowerCase() !== actor) {
            forbidden = true;
            return item;
          }
          return null;
        });
        if (!result.found) return sendJson(res, 404, { error: "Message not found" });
        if (forbidden) return sendJson(res, 403, { error: "You can only delete your own message" });
        cache.delete("community:chat");
        return sendJson(res, 200, { ok: true, id: chatId });
      }
    }
    const reviewsMatch = pathname.match(/^\/api\/reviews\/(\d+)$/);
    if (reviewsMatch) {
      const rAnimeId = reviewsMatch[1];
      const reviewKey = `ani3lix:reviews:${rAnimeId}`;
      if (req.method === "GET") {
        if (!CLOUD_ENABLED) {
          return sendJson(res, 200, { reviews: [], avgRating: 0, count: 0, cloudEnabled: false });
        }
        const rawItems = await redisCmd(["LRANGE", reviewKey, 0, 49]);
        const reviews = parseRedisJsonList(rawItems);
        const count = reviews.length;
        const avgRating =
          count > 0
            ? Number((reviews.reduce((sum, r) => sum + (Number(r.rating) || 0), 0) / count).toFixed(1))
            : 0;
        return sendJson(res, 200, { reviews, avgRating, count, cloudEnabled: true });
      }
      if (req.method === "POST") {
        if (!CLOUD_ENABLED) {
          return sendJson(res, 503, { error: "Community reviews require Upstash Redis" });
        }
        if (!(await checkRateLimit("reviews", req, 10, 60_000))) {
          return sendJson(res, 429, { error: "Posting too fast — wait a moment" });
        }
        const raw = await readRequestBodyWithLimit(req, 8 * 1024);
        let body;
        try {
          body = JSON.parse(raw);
        } catch {
          return sendJson(res, 400, { error: "Invalid JSON" });
        }
        const rating = Math.round(Number(body?.rating));
        const text = String(body?.text || "").trim();
        if (!Number.isFinite(rating) || rating < 1 || rating > 10) {
          return sendJson(res, 400, { error: "Rating must be between 1 and 10" });
        }
        if (text.length < 5 || text.length > 1500) {
          return sendJson(res, 400, { error: "Review must be 5-1500 characters" });
        }
        const verifiedUser = verifyAuthToken(req.headers.authorization);
        if (!verifiedUser) {
          return sendJson(res, 401, { error: "Sign in to chat" });
        }
        const author = `@${verifiedUser}`;
        const review = {
          id: `${Date.now()}-${randomBytes(3).toString("hex")}`,
          author,
          verified: Boolean(verifiedUser),
          rating,
          spoiler: Boolean(body?.spoiler),
          text,
          likes: [],
          createdAt: Date.now(),
        };
        await redisCmd(["LPUSH", reviewKey, JSON.stringify(review)]);
        await redisCmd(["LTRIM", reviewKey, 0, 49]);
        return sendJson(res, 201, { review });
      }
    }
    const reviewItemMatch = pathname.match(/^\/api\/reviews\/(\d+)\/([a-zA-Z0-9_-]+)(?:\/(like))?$/);
    if (reviewItemMatch) {
      const [, rAnimeId, rId, action] = reviewItemMatch;
      if (!CLOUD_ENABLED) return sendJson(res, 503, { error: "Cloud DB required" });
      const verifiedUser = verifyAuthToken(req.headers.authorization);
      if (!verifiedUser) return sendJson(res, 401, { error: "Sign in required" });
      const reviewKey = `ani3lix:reviews:${rAnimeId}`;
      const actor = `@${verifiedUser}`.toLowerCase();

      if (action === "like" && req.method === "POST") {
        const result = await mutateListById(reviewKey, rId, (item) => {
          const likes = Array.isArray(item.likes) ? [...item.likes] : [];
          return {
            ...item,
            likes: likes.includes(actor) ? likes.filter((u) => u !== actor) : [...likes, actor],
          };
        });
        if (!result.found) return sendJson(res, 404, { error: "Review not found" });
        return sendJson(res, 200, { review: result.item });
      }
      if (req.method === "PATCH") {
        const raw = await readRequestBodyWithLimit(req, 8 * 1024);
        let body;
        try {
          body = JSON.parse(raw);
        } catch {
          return sendJson(res, 400, { error: "Invalid JSON" });
        }
        const nextText = String(body?.text || "").trim();
        const nextRating = body?.rating !== undefined ? Math.round(Number(body.rating)) : undefined;
        if (nextText.length < 5 || nextText.length > 1500) {
          return sendJson(res, 400, { error: "Review must be 5-1500 characters" });
        }
        if (nextRating !== undefined && (!Number.isFinite(nextRating) || nextRating < 1 || nextRating > 10)) {
          return sendJson(res, 400, { error: "Rating must be between 1 and 10" });
        }
        let forbidden = false;
        const result = await mutateListById(reviewKey, rId, (item) => {
          if (String(item.author || "").toLowerCase() !== actor) {
            forbidden = true;
            return item;
          }
          return {
            ...item,
            text: nextText,
            rating: nextRating !== undefined ? nextRating : item.rating,
            spoiler: body?.spoiler !== undefined ? Boolean(body.spoiler) : item.spoiler,
            editedAt: Date.now(),
          };
        });
        if (!result.found) return sendJson(res, 404, { error: "Review not found" });
        if (forbidden) return sendJson(res, 403, { error: "You can only edit your own review" });
        return sendJson(res, 200, { review: result.item });
      }
      if (req.method === "DELETE") {
        let forbidden = false;
        const result = await mutateListById(reviewKey, rId, (item) => {
          if (String(item.author || "").toLowerCase() !== actor) {
            forbidden = true;
            return item;
          }
          return null;
        });
        if (!result.found) return sendJson(res, 404, { error: "Review not found" });
        if (forbidden) return sendJson(res, 403, { error: "You can only delete your own review" });
        return sendJson(res, 200, { ok: true, id: rId });
      }
    }
    const pollMatch = pathname.match(/^\/api\/poll\/(\d+)\/(\d+(?:\.\d+)?)$/);
    if (pollMatch) {
      const [, pAnimeId, pEp] = pollMatch;
      const pollKey = `ani3lix:poll:${pAnimeId}:${pEp}`;
      const parsePoll = (arr) => {
        const counts = { masterpiece: 0, great: 0, good: 0, mid: 0 };
        if (Array.isArray(arr)) {
          for (let i = 0; i < arr.length; i += 2) {
            if (arr[i] in counts) counts[arr[i]] = Number(arr[i + 1]) || 0;
          }
        }
        return counts;
      };
      if (req.method === "GET") {
        if (!CLOUD_ENABLED) {
          return sendJson(res, 200, { counts: { masterpiece: 0, great: 0, good: 0, mid: 0 } });
        }
        const rawArr = await redisCmd(["HGETALL", pollKey]);
        return sendJson(res, 200, { counts: parsePoll(rawArr) });
      }
      if (req.method === "POST") {
        if (!CLOUD_ENABLED) return sendJson(res, 503, { error: "Polls require Upstash Redis" });
        if (!(await checkRateLimit("poll", req, 20, 60_000))) {
          return sendJson(res, 429, { error: "Slow down a bit!" });
        }
        const raw = await readRequestBodyWithLimit(req, 1024);
        let body;
        try {
          body = JSON.parse(raw);
        } catch {
          return sendJson(res, 400, { error: "Invalid JSON" });
        }
        const choice = String(body?.choice || "");
        if (!["masterpiece", "great", "good", "mid"].includes(choice)) {
          return sendJson(res, 400, { error: "Invalid poll choice" });
        }
        await redisCmd(["HINCRBY", pollKey, choice, 1]);
        const rawArr = await redisCmd(["HGETALL", pollKey]);
        return sendJson(res, 200, { counts: parsePoll(rawArr) });
      }
    }
    if (pathname === "/api/pulse") {
      const pulseKey = "ani3lix:pulse";
      if (req.method === "GET") {
        const activeUsers = pruneAndCountActiveUsers();
        if (!CLOUD_ENABLED) return sendJson(res, 200, { items: [], activeUsers });
        const cached = getCached("community:pulse");
        if (cached) return sendJson(res, 200, { ...cached, activeUsers });
        const rawItems = await redisCmd(["LRANGE", pulseKey, 0, 29]);
        const nowMs = Date.now();
        const maxAgeMs = 6 * 3600_000;
        const seen = new Set();
        const items = [];
        for (const entry of parseRedisJsonList(rawItems)) {
          if (!entry?.animeId) continue;
          if (entry.updatedAt && nowMs - Number(entry.updatedAt) > maxAgeMs) continue;
          const dedupeKey = `${entry.animeId}:${entry.author || "Viewer"}`;
          if (seen.has(dedupeKey)) continue;
          seen.add(dedupeKey);
          items.push(entry);
          if (items.length >= 12) break;
        }
        setCached("community:pulse", { items }, 5_000);
        return sendJson(res, 200, { items, activeUsers });
      }
      if (req.method === "POST") {
        if (!CLOUD_ENABLED) return sendJson(res, 200, { ok: false });
        if (!(await checkRateLimit("pulse", req, 20, 60_000))) {
          return sendJson(res, 429, { error: "Rate limit exceeded" });
        }
        const raw = await readRequestBodyWithLimit(req, 2048);
        let body;
        try {
          body = JSON.parse(raw);
        } catch {
          return sendJson(res, 400, { error: "Invalid JSON" });
        }
        const animeId = Number(body?.animeId);
        const ep = Number(body?.episodeNumber);
        if (!animeId || !ep) return sendJson(res, 400, { error: "Invalid pulse" });
        const verifiedUser = verifyAuthToken(req.headers.authorization);
        const author = verifiedUser
          ? `@${verifiedUser}`
          : String(body?.author || "").trim().slice(0, 24) || "Viewer";
        const item = {
          animeId,
          title: String(body?.title || "Anime").slice(0, 80),
          coverImage: typeof body?.coverImage === "string" ? body.coverImage.slice(0, 300) : "",
          episodeNumber: ep,
          author,
          updatedAt: Date.now(),
        };
        await redisCmd(["LPUSH", pulseKey, JSON.stringify(item)]);
        await redisCmd(["LTRIM", pulseKey, 0, 29]);
        cache.delete("community:pulse");
        return sendJson(res, 200, { ok: true });
      }
    }
    if (pathname === "/api/playlists" && req.method === "POST") {
      if (!CLOUD_ENABLED) {
        return sendJson(res, 503, { error: "Public playlists require Cloud DB" });
      }
      if (!(await checkRateLimit("playlist", req, 15, 60_000))) {
        return sendJson(res, 429, { error: "Sharing too fast — wait a moment" });
      }
      const raw = await readRequestBodyWithLimit(req, 64 * 1024);
      let body;
      try {
        body = JSON.parse(raw);
      } catch {
        return sendJson(res, 400, { error: "Invalid JSON" });
      }
      const name = String(body?.name || "").trim().slice(0, 60);
      const rawItems = Array.isArray(body?.items) ? body.items : [];
      if (!name) return sendJson(res, 400, { error: "Playlist name is required" });
      if (rawItems.length === 0) return sendJson(res, 400, { error: "Playlist is empty" });
      const items = rawItems
        .slice(0, 100)
        .filter((it) => Number(it?.id) > 0)
        .map((it) => ({
          id: Number(it.id),
          title: it.title || { romaji: "Anime" },
          coverImage: it.coverImage || {},
          format: it.format || "TV",
          episodes: it.episodes || null,
          averageScore: it.averageScore || null,
        }));
      if (items.length === 0) return sendJson(res, 400, { error: "No valid anime items" });
      const verifiedUser = verifyAuthToken(req.headers.authorization);
      const author = verifiedUser
        ? `@${verifiedUser}`
        : String(body?.author || "").trim().slice(0, 24) || "Ani3Lix User";
      const shareId = randomBytes(5).toString("base64url");
      const playlist = {
        id: shareId,
        name,
        author,
        verified: Boolean(verifiedUser),
        items,
        createdAt: Date.now(),
      };
      await redisCmd(["SET", `ani3lix:playlist:${shareId}`, JSON.stringify(playlist)]);
      setCached(`playlist:${shareId}`, playlist, 300_000);
      return sendJson(res, 201, { id: shareId, url: `/playlist/${shareId}`, playlist });
    }
    const playlistMatch = pathname.match(/^\/api\/playlists\/([a-zA-Z0-9_-]{4,24})$/);
    if (playlistMatch && req.method === "GET") {
      if (!CLOUD_ENABLED) return sendJson(res, 404, { error: "Playlist not found" });
      const plId = playlistMatch[1];
      const cached = getCached(`playlist:${plId}`);
      if (cached) return sendJson(res, 200, { playlist: cached });
      const raw = await redisCmd(["GET", `ani3lix:playlist:${plId}`]);
      if (!raw) return sendJson(res, 404, { error: "Playlist not found" });
      try {
        const playlist = JSON.parse(raw);
        setCached(`playlist:${plId}`, playlist, 300_000);
        return sendJson(res, 200, { playlist });
      } catch {
        return sendJson(res, 404, { error: "Playlist not found" });
      }
    }
    if (pathname === "/api/anilist/home") {
      return await handleAniListHome(res);
    }
    if (pathname === "/api/anilist/search") {
      return await handleAniListSearch(urlObj, res);
    }
    if (pathname === "/api/anilist/schedule") {
      return await handleAniListSchedule(res);
    }
    if (pathname === "/api/anilist/sync" && req.method === "POST") {
      if (!(await checkRateLimit("sync", req, 60, 60_000))) {
        return sendJson(res, 429, { error: "Rate limit exceeded" });
      }
      const auth = req.headers.authorization || "";
      if (!auth.startsWith("Bearer ")) {
        return sendJson(res, 401, { error: "Missing Bearer token" });
      }
      let bodyStr;
      try {
        bodyStr = await readRequestBodyWithLimit(req, MAX_SYNC_BODY_BYTES);
      } catch (err) {
        return sendJson(res, err.statusCode || 400, { error: err.message });
      }
      const upstream = await fetch(ANILIST_ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          Authorization: auth,
          "User-Agent": DEFAULT_UA,
        },
        body: bodyStr,
        signal: AbortSignal.timeout(15_000),
      });
      const txt = await upstream.text();
      res.writeHead(
        upstream.status,
        applySecurityHeaders({
          "Content-Type": "application/json; charset=utf-8",
        })
      );
      return res.end(txt);
    }
    if (pathname === "/api/updates") {
      return await handleUpdates(res);
    }
    const detailMatch = pathname.match(/^\/api\/anilist\/anime\/(\d+)$/);
    if (detailMatch) {
      return await handleAniListDetail(detailMatch[1], res);
    }
    const anizipMatch = pathname.match(/^\/api\/anizip\/(\d+)$/);
    if (anizipMatch) {
      return await handleAniZip(anizipMatch[1], res);
    }
    const skipMatch = pathname.match(/^\/api\/aniskip\/(\d+)\/(\d+(?:\.\d+)?)$/);
    if (skipMatch) {
      return await handleAniSkip(skipMatch[1], skipMatch[2], res);
    }
    if (pathname.startsWith("/api/engine") || pathname.startsWith("/api/anivexa")) {
      if (!(await checkRateLimit("engine", req, 90, 60_000))) {
        return sendJson(res, 429, { error: "Rate limit exceeded" });
      }
      return await handleAnivexaForward(req, res, pathname, search);
    }
    if (pathname === "/api/proxy/stream") {
      if (!(await checkRateLimit("proxy", req, 360, 60_000))) {
        return sendJson(res, 429, { error: "Rate limit exceeded" });
      }
      return await handleStreamProxy(req, res, urlObj);
    }
    if (pathname === "/api/proxy/flix") {
      if (!(await checkRateLimit("proxy", req, 360, 60_000))) {
        return sendJson(res, 429, { error: "Rate limit exceeded" });
      }
      return await handleFlixManifestProxy(res, urlObj);
    }
    if (pathname === "/api/proxy/flix-seg") {
      if (!(await checkRateLimit("proxy", req, 360, 60_000))) {
        return sendJson(res, 429, { error: "Rate limit exceeded" });
      }
      return await handleFlixSegmentProxy(res, urlObj);
    }

    if (pathname === "/robots.txt") {
      const origin = getRequestOrigin(req);
      const body = [
        "User-agent: *",
        "Allow: /",
        "Disallow: /api/",
        "Disallow: /settings",
        "",
        `Sitemap: ${origin}/sitemap.xml`,
      ].join("\n");
      res.writeHead(200, applySecurityHeaders({ "Content-Type": "text/plain; charset=utf-8" }));
      return res.end(body);
    }
    if (pathname === "/llms.txt") {
      const origin = getRequestOrigin(req);
      const body = [
        "# Ani3Lix",
        "",
        "> Ani3Lix is a modern Liquid Glass anime streaming web application offering HD subbed and dubbed anime, seasonal simulcasts, anime movies, airing schedules, AniSkip intro/outro detection, cloud account sync, global live chat, and community reviews.",
        "",
        "## Main Pages",
        `- [Home](${origin}/): Trending, latest airing, seasonal highlights, anime movies, and rankings.`,
        `- [Catalog](${origin}/browse): Search and filter anime by genre, format, status, season, year, and country.`,
        `- [Airing Schedule](${origin}/schedule): 7-day anime release calendar with live countdowns.`,
        `- [Profile & Playlists](${origin}/profile): Watchlist, watch history, custom playlists, AniList sync, and cloud backup.`,
        "",
        "## Machine-Readable Endpoints",
        `- [XML Sitemap](${origin}/sitemap.xml)`,
        `- [Robots.txt](${origin}/robots.txt)`,
      ].join("\n");
      res.writeHead(200, applySecurityHeaders({ "Content-Type": "text/plain; charset=utf-8" }));
      return res.end(body);
    }
    if (INDEXNOW_KEY && pathname === `/${INDEXNOW_KEY}.txt`) {
      res.writeHead(200, applySecurityHeaders({ "Content-Type": "text/plain; charset=utf-8" }));
      return res.end(INDEXNOW_KEY);
    }
    if (pathname === "/sitemap.xml") {
      const origin = getRequestOrigin(req);
      const cachedXml = getCached(`sitemap:${origin}`);
      if (cachedXml) {
        res.writeHead(200, applySecurityHeaders({ "Content-Type": "application/xml; charset=utf-8" }));
        return res.end(cachedXml);
      }
      const urls = new Set([
        "/",
        "/browse",
        "/browse?sort=TRENDING_DESC",
        "/browse?format=MOVIE",
        "/browse?genre=Action",
        "/browse?genre=Romance",
        "/browse?genre=Fantasy",
        "/browse?genre=Comedy",
        "/browse?genre=Adventure",
        "/schedule",
        "/about",
        "/faq",
        "/dmca",
        "/privacy",
        "/terms",
      ]);
      const homeData = await getCachedPersistent("anilist:home", 60 * 60_000);
      if (homeData) {
        for (const list of [
          homeData.latestAiring,
          homeData.trending,
          homeData.seasonal,
          homeData.movies,
          homeData.popular,
          homeData.topAiring,
          homeData.topRated,
        ]) {
          for (const m of list || []) {
            if (m?.id) urls.add(`/watch/${m.id}`);
          }
        }
      }
      const today = new Date().toISOString().slice(0, 10);
      const xml = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        ...[...urls].map(
          (u) =>
            `  <url><loc>${escapeAttr(origin + u)}</loc><lastmod>${today}</lastmod><changefreq>${
              u === "/" || u === "/schedule" ? "hourly" : "daily"
            }</changefreq></url>`
        ),
        "</urlset>",
      ].join("\n");
      setCached(`sitemap:${origin}`, xml, 3600_000);
      res.writeHead(200, applySecurityHeaders({ "Content-Type": "application/xml; charset=utf-8" }));
      return res.end(xml);
    }

    if (await serveStaticDist(res, pathname, req)) return;

    sendJson(res, 404, { error: "Not found" });
  } catch (err) {
    console.error(`[proxy error] ${pathname}:`, err);
    if (!res.headersSent) {
      sendJson(res, 500, { error: "Internal server error" });
    } else {
      res.end();
    }
  }
});

process.on("unhandledRejection", (err) => {
  console.error("[unhandledRejection]", err?.message || err);
});
process.on("uncaughtException", (err) => {
  console.error("[uncaughtException]", err?.message || err);
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(
    `Ani3Lix Web Server → http://0.0.0.0:${PORT} (Engine: ${ANIVEXA_API_URL ? "external" : "embedded in-process"}, DB: ${DB_BACKEND})`
  );
  initDatabase().catch((err) => {
    console.warn("[db] Init failed:", err?.message || err);
  });
  if (process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHANNEL_ID) {
    console.log("Telegram 3-hour active-user broadcast enabled.");
    setInterval(sendTelegramStatsBroadcast, 3 * 3600_000);
  }
  if (process.env.TELEGRAM_BOT_TOKEN) {
    startTelegramBotPolling();
    setTimeout(runTelegramAutopostCheck, 30_000);
    setInterval(runTelegramAutopostCheck, 10 * 60_000);
    console.log("Telegram multi-channel anime autoposter enabled (10m interval).");
  }
});
