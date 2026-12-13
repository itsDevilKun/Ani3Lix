import { Shield, FileText, Scale, Info, HelpCircle, ArrowLeft, ExternalLink } from "lucide-react";
import { useSiteConfig, isSafeHttpUrl } from "../lib/config";

const TABS = [
  { id: "dmca", path: "/dmca", label: "DMCA & Disclaimer", icon: Scale },
  { id: "privacy", path: "/privacy", label: "Privacy Policy", icon: Shield },
  { id: "terms", path: "/terms", label: "Terms of Service", icon: FileText },
  { id: "about", path: "/about", label: "About", icon: Info },
  { id: "faq", path: "/faq", label: "FAQ", icon: HelpCircle },
];

export default function LegalPage({ tab = "dmca", navigate }) {
  const siteConfig = useSiteConfig();
  const activeTab = TABS.some((t) => t.id === tab) ? tab : "dmca";

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate("/")}
          className="inline-flex items-center gap-1.5 rounded-full glass-pill px-3.5 py-1.5 text-xs font-semibold text-zinc-200 hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Home
        </button>

        <div className="flex flex-wrap gap-1.5">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = t.id === activeTab;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => navigate(t.path)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                  active ? "glass-pill-active text-white" : "glass-pill text-zinc-300 hover:text-white"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      <article className="rounded-3xl glass-panel p-5 sm:p-7 space-y-5 text-sm leading-relaxed text-zinc-300">
        {activeTab === "dmca" && (
          <>
            <header className="space-y-1 border-b border-white/10 pb-4">
              <h1 className="text-xl sm:text-2xl font-extrabold text-white">
                Copyright &amp; DMCA Disclaimer
              </h1>
              <p className="text-xs text-zinc-400">
                Ani3Lix (ani3lix.cv) · Effective 2026
              </p>
            </header>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-white">1. No Media Hosting</h2>
              <p>
                Ani3Lix does <strong>not</strong> host, store, upload, or distribute any video, audio, or
                subtitle files on its own servers. All media streams are indexed and fetched dynamically
                from independent third-party providers that are publicly accessible on the internet.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-white">2. Metadata &amp; Trademarks</h2>
              <p>
                Anime titles, synopses, cover artwork, banners, and airing schedules are sourced from
                publicly available metadata APIs (such as AniList and AniZip). All trademarks,
                characters, and copyrighted works belong to their respective studios, licensors, and
                rights holders.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-white">3. Site Design &amp; Original Code</h2>
              <p>
                The Ani3Lix name, logo, Liquid Glass UI design, and original application code are
                &copy; 2026 Ani3Lix. All rights reserved.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-white">4. Content Removal / Contact</h2>
              <p>
                Because Ani3Lix does not host media files, copyright owners should direct takedown
                requests to the respective third-party video host. If you believe any metadata or
                index link on Ani3Lix requires attention, reach out via our official channel.
              </p>
              {isSafeHttpUrl(siteConfig.telegramUrl) && (
                <a
                  href={siteConfig.telegramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full glass-pill-active px-4 py-1.5 text-xs font-bold text-white"
                >
                  Official Telegram Channel <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </section>
          </>
        )}

        {activeTab === "privacy" && (
          <>
            <header className="space-y-1 border-b border-white/10 pb-4">
              <h1 className="text-xl sm:text-2xl font-extrabold text-white">Privacy Policy</h1>
              <p className="text-xs text-zinc-400">Ani3Lix (ani3lix.cv) · Last updated 2026</p>
            </header>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-white">1. Local Storage &amp; Preferences</h2>
              <p>
                Your watchlist, watch history, playlists, theme selection, and player preferences are
                stored locally in your browser&apos;s <code className="text-violet-300">localStorage</code>{" "}
                so Ani3Lix works without requiring an account.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-white">2. Optional Cloud Accounts &amp; AniList Sync</h2>
              <p>
                If you register an Ani3Lix Cloud Account or connect AniList OAuth, we store your
                username, salted password hash, and synced watchlist/history data in Neon PostgreSQL.
                You can export or clear your local data at any time from your Profile or Settings.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-white">3. Community Features &amp; Security</h2>
              <p>
                Messages posted in Global Chat, Episode Comments, Reviews, or Shared Playlists are
                publicly visible. IP addresses may be processed temporarily in server memory for
                rate-limiting and abuse prevention.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-white">4. Third-Party Services &amp; Ads</h2>
              <p>
                Ani3Lix may display third-party advertisements and load stream/metadata requests from
                external providers. Third-party ad networks may use standard cookies or local storage
                according to their own privacy policies.
              </p>
            </section>
          </>
        )}

        {activeTab === "terms" && (
          <>
            <header className="space-y-1 border-b border-white/10 pb-4">
              <h1 className="text-xl sm:text-2xl font-extrabold text-white">Terms of Service</h1>
              <p className="text-xs text-zinc-400">Ani3Lix (ani3lix.cv) · Effective 2026</p>
            </header>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-white">1. Acceptance of Terms</h2>
              <p>
                By accessing or using Ani3Lix (<strong>ani3lix.cv</strong>), you agree to these
                Terms of Service. If you do not agree, please discontinue use of the site.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-white">2. Service Provided &ldquo;As Is&rdquo;</h2>
              <p>
                Ani3Lix is provided on an &ldquo;as-is&rdquo; and &ldquo;as-available&rdquo; basis.
                Because streams rely on third-party sources, availability, video quality, and
                subtitle accuracy may vary without notice.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-white">3. Community Conduct</h2>
              <p>
                When using Global Chat, Episode Comments, Reviews, or Shared Playlists, you agree not
                to post spam, malicious links, hate speech, harassment, or illegal content. Accounts
                violating these rules may be restricted or removed.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-white">4. Intellectual Property</h2>
              <p>
                Site design, branding, and custom software components belong to Ani3Lix (&copy; 2026
                Ani3Lix). Automated scraping, DDoS attempts, or abuse of proxy endpoints is strictly
                prohibited.
              </p>
            </section>
          </>
        )}

        {activeTab === "about" && (
          <>
            <header className="space-y-1 border-b border-white/10 pb-4">
              <h1 className="text-xl sm:text-2xl font-extrabold text-white">About Ani3Lix</h1>
              <p className="text-xs text-zinc-400">Liquid Glass Anime Streaming Experience</p>
            </header>
            <p>
              Ani3Lix is a fast, mobile-first anime streaming and tracking web app featuring
              14-provider multi-source fallback, AniSkip intro/outro skipping, subtitle sync
              controls, AniList OAuth &amp; Cloud Sync, shareable playlists, and a 7-day airing
              schedule.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              {isSafeHttpUrl(siteConfig.telegramUrl) && (
                <a
                  href={siteConfig.telegramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full glass-pill-active px-4 py-2 text-xs font-bold text-white"
                >
                  Join Telegram Channel <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
              {isSafeHttpUrl(siteConfig.supportUrl) && (
                <a
                  href={siteConfig.supportUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full glass-pill px-4 py-2 text-xs font-semibold text-violet-300 hover:text-white"
                >
                  Support Ani3Lix <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
          </>
        )}

        {activeTab === "faq" && (
          <>
            <header className="space-y-1 border-b border-white/10 pb-4">
              <h1 className="text-xl sm:text-2xl font-extrabold text-white">
                Frequently Asked Questions
              </h1>
              <p className="text-xs text-zinc-400">Quick answers for Ani3Lix users</p>
            </header>

            <div className="space-y-4">
              <div>
                <h2 className="font-bold text-white">Why is a stream buffering or not loading?</h2>
                <p className="text-zinc-400">
                  Switch to another provider in the provider selector below the player, or toggle
                  between Sub and Dub. Ani3Lix checks multiple providers automatically.
                </p>
              </div>
              <div>
                <h2 className="font-bold text-white">How do I sync my watchlist across devices?</h2>
                <p className="text-zinc-400">
                  Open Profile to create/sign into an Ani3Lix Cloud Account, connect your AniList
                  account, or export/import a JSON backup anytime.
                </p>
              </div>
              <div>
                <h2 className="font-bold text-white">Why can&apos;t I post in Chat, Comments, or Reviews?</h2>
                <p className="text-zinc-400">
                  Posting in community spaces requires signing into an Ani3Lix Cloud Account on the
                  Profile page to prevent spam.
                </p>
              </div>
              <div>
                <h2 className="font-bold text-white">Can I install Ani3Lix as an app?</h2>
                <p className="text-zinc-400">
                  Yes — on Android Chrome tap Install when prompted (or browser menu → Add to Home
                  Screen). On iOS Safari tap Share → Add to Home Screen.
                </p>
              </div>
            </div>
          </>
        )}
      </article>
    </div>
  );
}
