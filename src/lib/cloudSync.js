import { exportBackupData, importBackupData } from "./storage";

const CLOUD_AUTH_KEY = "ani3lix_cloud_auth_v1";
let syncTimer = null;

export function getCloudAuth() {
  try {
    const raw = localStorage.getItem(CLOUD_AUTH_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveCloudAuth(auth) {
  try {
    if (!auth) localStorage.removeItem(CLOUD_AUTH_KEY);
    else localStorage.setItem(CLOUD_AUTH_KEY, JSON.stringify(auth));
  } catch {}
}

export async function registerCloudAccount(username, password) {
  const syncData = exportBackupData();
  const res = await fetch("/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password, syncData }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `Registration failed (${res.status})`);
  const auth = { token: json.token, user: json.user, connectedAt: Date.now() };
  saveCloudAuth(auth);
  return auth;
}

export async function loginCloudAccount(username, password) {
  const res = await fetch("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `Login failed (${res.status})`);
  const auth = { token: json.token, user: json.user, connectedAt: Date.now() };
  saveCloudAuth(auth);
  if (json.syncData) {
    importBackupData(json.syncData);
  }
  return auth;
}

export async function pullCloudSync() {
  const auth = getCloudAuth();
  if (!auth?.token) return null;
  const res = await fetch("/api/cloud/sync", {
    headers: { Authorization: `Bearer ${auth.token}` },
  });
  if (res.status === 401) {
    saveCloudAuth(null);
    return null;
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `Cloud sync failed (${res.status})`);
  if (json.syncData) {
    importBackupData(json.syncData);
  }
  return json.syncData;
}

export async function pushCloudSyncNow() {
  const auth = getCloudAuth();
  if (!auth?.token) return false;
  const payload = exportBackupData();
  const res = await fetch("/api/cloud/sync", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${auth.token}`,
    },
    body: JSON.stringify(payload),
  });
  if (res.status === 401) {
    saveCloudAuth(null);
    return false;
  }
  return res.ok;
}

export function scheduleCloudSync() {
  const auth = getCloudAuth();
  if (!auth?.token) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    pushCloudSyncNow().catch(() => {});
  }, 1500);
}
