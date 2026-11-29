import { createContext, useContext } from "react";

export const DEFAULT_SITE_CONFIG = {
  adEnabled: false,
  bannerTopHtml: "",
  bannerFooterHtml: "",
  nativeHtml: "",
  headScript: "",
  supportUrl: "",
};

export const SiteConfigContext = createContext(DEFAULT_SITE_CONFIG);

export function useSiteConfig() {
  return useContext(SiteConfigContext);
}
