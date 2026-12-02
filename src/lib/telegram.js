export function getTelegramWebApp() {
  if (typeof window === "undefined") return null;
  const wa = window.Telegram?.WebApp;
  return wa && typeof wa.ready === "function" ? wa : null;
}

export function initTelegramMiniApp() {
  const wa = getTelegramWebApp();
  if (!wa) return null;
  try {
    wa.ready();
    wa.expand();
    if (typeof wa.setHeaderColor === "function") wa.setHeaderColor("#0a0b0f");
    if (typeof wa.setBackgroundColor === "function") wa.setBackgroundColor("#0a0b0f");
  } catch {}

  const startParam = wa.initDataUnsafe?.start_param;
  if (typeof startParam === "string" && startParam) {
    const m = startParam.match(/^watch[_-](\d+)(?:[_-](\d+))?$/i);
    if (m) {
      return m[2] ? `/watch/${m[1]}?ep=${m[2]}` : `/watch/${m[1]}`;
    }
  }
  return null;
}

export function getTelegramUser() {
  const wa = getTelegramWebApp();
  const u = wa?.initDataUnsafe?.user;
  if (!u || !u.id) return null;
  const fullName = [u.first_name, u.last_name].filter(Boolean).join(" ").trim();
  return {
    id: u.id,
    name: fullName || u.username || `User ${u.id}`,
    username: u.username || "",
    photoUrl: typeof u.photo_url === "string" ? u.photo_url : "",
  };
}
