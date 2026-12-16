import { createContext, useContext } from "react";

export const DEFAULT_SITE_CONFIG = {
  adEnabled: false,
  announcement: null,
  bannerTopHtml: "",
  bannerFooterHtml: "",
  nativeHtml: "",
  headScript: "",
  supportUrl: "",
  telegramChannelUrl: "",
  redditUrl: "https://www.reddit.com/r/Ani3LixClan",
  cloudEnabled: false,
  anilistClientId: "",
  disqusShortname: "",
  giscusRepo: "",
  giscusRepoId: "",
  giscusCategory: "",
  giscusCategoryId: "",
};

export const SiteConfigContext = createContext(DEFAULT_SITE_CONFIG);

export function useSiteConfig() {
  return useContext(SiteConfigContext);
}

export function isSafeHttpUrl(raw) {
  if (!raw || typeof raw !== "string") return false;
  try {
    const u = new URL(raw, window.location.origin);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}
