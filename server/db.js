import pg from "pg";

const { Pool } = pg;

const DATABASE_URL = (process.env.DATABASE_URL || process.env.NEON_DATABASE_URL || "").trim();
const UPSTASH_URL = (process.env.UPSTASH_REDIS_REST_URL || "").replace(/\/+$/, "");
const UPSTASH_TOKEN = (process.env.UPSTASH_REDIS_REST_TOKEN || "").trim();

export const DB_BACKEND = DATABASE_URL ? "neon" : UPSTASH_URL && UPSTASH_TOKEN ? "upstash" : "none";
export const CLOUD_ENABLED = DB_BACKEND !== "none";

let pool = null;
let initPromise = null;

function getPool() {
  if (!DATABASE_URL) return null;
  if (!pool) {
    const isLocal = /localhost|127\.0\.0\.1/i.test(DATABASE_URL);
    pool = new Pool({
      connectionString: DATABASE_URL,
      max: 5,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 15_000,
      ssl: isLocal ? false : { rejectUnauthorized: false },
    });
    pool.on("error", (err) => {
      console.warn("[db] Postgres pool error:", err?.message || err);
    });
  }
  return pool;
}

export async function upstashCmd(command) {
  if (!UPSTASH_URL || !UPSTASH_TOKEN) return null;
  try {
    const res = await fetch(UPSTASH_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${UPSTASH_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(command),
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json?.result ?? null;
  } catch {
    return null;
  }
}

async function upstashPipeline(commands) {
  if (!UPSTASH_URL || !UPSTASH_TOKEN || !commands.length) return [];
  try {
    const res = await fetch(`${UPSTASH_URL}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${UPSTASH_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(commands),
    });
    if (!res.ok) return [];
    const json = await res.json();
    return Array.isArray(json) ? json.map((item) => item?.result ?? null) : [];
  } catch {
    return [];
  }
}

async function migrateFromUpstashIfNeeded(db) {
  if (!UPSTASH_URL || !UPSTASH_TOKEN) return;
  try {
    const check = await db.query(
      "SELECT value FROM ani3lix_kv WHERE key = 'ani3lix:migrated_from_upstash'"
    );
    if (check.rowCount > 0) return;

    console.log("[db] Checking Upstash Redis for one-time migration to Neon PostgreSQL...");
    const allKeys = [];
    let cursor = "0";
    for (let page = 0; page < 50; page++) {
      const scanRes = await upstashCmd(["SCAN", cursor, "MATCH", "ani3lix:*", "COUNT", "200"]);
      if (!Array.isArray(scanRes) || scanRes.length < 2) break;
      cursor = String(scanRes[0] ?? "0");
      const batch = Array.isArray(scanRes[1]) ? scanRes[1] : [];
      for (const k of batch) {
        if (
          typeof k === "string" &&
          !k.startsWith("ani3lix:cache:") &&
          !k.startsWith("ani3lix:rl:")
        ) {
          allKeys.push(k);
        }
      }
      if (cursor === "0") break;
    }

    if (allKeys.length === 0) {
      await db.query(
        "INSERT INTO ani3lix_kv (key, value) VALUES ('ani3lix:migrated_from_upstash', $1) ON CONFLICT (key) DO NOTHING",
        [new Date().toISOString()]
      );
      console.log("[db] No persistent Upstash keys found; marked migration complete.");
      return;
    }

    const types = await upstashPipeline(allKeys.map((k) => ["TYPE", k]));
    let migrated = 0;

    for (let i = 0; i < allKeys.length; i++) {
      const key = allKeys[i];
      const kind = types[i];
      if (kind === "string") {
        const val = await upstashCmd(["GET", key]);
        if (val !== null && val !== undefined) {
          await db.query(
            "INSERT INTO ani3lix_kv (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING",
            [key, String(val)]
          );
          migrated++;
        }
      } else if (kind === "list") {
        const items = await upstashCmd(["LRANGE", key, 0, -1]);
        if (Array.isArray(items) && items.length > 0) {
          // Insert oldest-first so highest seq = newest (head of list)
          for (let j = items.length - 1; j >= 0; j--) {
            await db.query("INSERT INTO ani3lix_lists (key, value) VALUES ($1, $2)", [
              key,
              String(items[j]),
            ]);
          }
          migrated++;
        }
      } else if (kind === "hash") {
        const arr = await upstashCmd(["HGETALL", key]);
        if (Array.isArray(arr) && arr.length >= 2) {
          for (let j = 0; j < arr.length; j += 2) {
            await db.query(
              "INSERT INTO ani3lix_hashes (key, field, value) VALUES ($1, $2, $3) ON CONFLICT (key, field) DO NOTHING",
              [key, String(arr[j]), Number(arr[j + 1]) || 0]
            );
          }
          migrated++;
        }
      } else if (kind === "zset") {
        const arr = await upstashCmd(["ZRANGE", key, 0, -1, "WITHSCORES"]);
        if (Array.isArray(arr) && arr.length >= 2) {
          for (let j = 0; j < arr.length; j += 2) {
            await db.query(
              "INSERT INTO ani3lix_zsets (key, member, score) VALUES ($1, $2, $3) ON CONFLICT (key, member) DO NOTHING",
              [key, String(arr[j]), Number(arr[j + 1]) || 0]
            );
          }
          migrated++;
        }
      }
    }

    await db.query(
      "INSERT INTO ani3lix_kv (key, value) VALUES ('ani3lix:migrated_from_upstash', $1) ON CONFLICT (key) DO NOTHING",
      [new Date().toISOString()]
    );
    console.log(`[db] Migrated ${migrated} keys from Upstash Redis to Neon PostgreSQL.`);
  } catch (err) {
    console.warn("[db] Upstash -> Neon migration warning:", err?.message || err);
  }
}

export async function initDatabase() {
  if (DB_BACKEND !== "neon") return;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const db = getPool();
    await db.query(`
      CREATE TABLE IF NOT EXISTS ani3lix_kv (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        expires_at TIMESTAMPTZ
      );
      CREATE TABLE IF NOT EXISTS ani3lix_lists (
        key TEXT NOT NULL,
        seq BIGSERIAL,
        value TEXT NOT NULL,
        PRIMARY KEY (key, seq)
      );
      CREATE TABLE IF NOT EXISTS ani3lix_hashes (
        key TEXT NOT NULL,
        field TEXT NOT NULL,
        value BIGINT NOT NULL DEFAULT 0,
        PRIMARY KEY (key, field)
      );
      CREATE TABLE IF NOT EXISTS ani3lix_zsets (
        key TEXT NOT NULL,
        member TEXT NOT NULL,
        score DOUBLE PRECISION NOT NULL DEFAULT 0,
        expires_at TIMESTAMPTZ,
        PRIMARY KEY (key, member)
      );
    `);
    await migrateFromUpstashIfNeeded(db);
  })().catch((err) => {
    initPromise = null;
    throw err;
  });

  return initPromise;
}

export async function redisCmd(command) {
  if (!Array.isArray(command) || command.length === 0) return null;
  if (DB_BACKEND === "upstash") return upstashCmd(command);
  if (DB_BACKEND !== "neon") return null;

  const op = String(command[0] || "").toUpperCase();

  try {
    await initDatabase();
    const db = getPool();
    if (op === "GET") {
      const key = String(command[1]);
      const res = await db.query("SELECT value, expires_at FROM ani3lix_kv WHERE key = $1", [key]);
      if (res.rowCount === 0) return null;
      const row = res.rows[0];
      if (row.expires_at && new Date(row.expires_at).getTime() <= Date.now()) {
        await db.query("DELETE FROM ani3lix_kv WHERE key = $1", [key]);
        return null;
      }
      return row.value;
    }

    if (op === "SET") {
      const key = String(command[1]);
      const val = String(command[2] ?? "");
      let nx = false;
      let expiresAt = null;
      for (let i = 3; i < command.length; i++) {
        const flag = String(command[i]).toUpperCase();
        if (flag === "NX") {
          nx = true;
        } else if (flag === "EX" && command[i + 1] !== undefined) {
          const sec = Number(command[++i]);
          if (Number.isFinite(sec) && sec > 0) expiresAt = new Date(Date.now() + sec * 1000);
        } else if (flag === "PX" && command[i + 1] !== undefined) {
          const ms = Number(command[++i]);
          if (Number.isFinite(ms) && ms > 0) expiresAt = new Date(Date.now() + ms);
        }
      }

      if (nx) {
        await db.query(
          "DELETE FROM ani3lix_kv WHERE key = $1 AND expires_at IS NOT NULL AND expires_at <= NOW()",
          [key]
        );
        const res = await db.query(
          "INSERT INTO ani3lix_kv (key, value, expires_at) VALUES ($1, $2, $3) ON CONFLICT (key) DO NOTHING RETURNING key",
          [key, val, expiresAt]
        );
        return res.rowCount > 0 ? "OK" : null;
      }

      await db.query(
        "INSERT INTO ani3lix_kv (key, value, expires_at) VALUES ($1, $2, $3) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, expires_at = EXCLUDED.expires_at",
        [key, val, expiresAt]
      );
      return "OK";
    }

    if (op === "DEL") {
      const key = String(command[1]);
      await db.query("DELETE FROM ani3lix_kv WHERE key = $1", [key]);
      await db.query("DELETE FROM ani3lix_lists WHERE key = $1", [key]);
      await db.query("DELETE FROM ani3lix_hashes WHERE key = $1", [key]);
      await db.query("DELETE FROM ani3lix_zsets WHERE key = $1", [key]);
      return 1;
    }

    if (op === "LPUSH") {
      const key = String(command[1]);
      const val = String(command[2] ?? "");
      await db.query("INSERT INTO ani3lix_lists (key, value) VALUES ($1, $2)", [key, val]);
      return 1;
    }

    if (op === "LTRIM") {
      const key = String(command[1]);
      const start = Math.max(0, Number(command[2]) || 0);
      const stop = Number(command[3]);
      const keep = Number.isFinite(stop) && stop >= start ? stop - start + 1 : 100;
      await db.query(
        "DELETE FROM ani3lix_lists WHERE key = $1 AND seq NOT IN (SELECT seq FROM ani3lix_lists WHERE key = $1 ORDER BY seq DESC LIMIT $2)",
        [key, keep]
      );
      return "OK";
    }

    if (op === "LRANGE") {
      const key = String(command[1]);
      const start = Math.max(0, Number(command[2]) || 0);
      const stop = Number(command[3]);
      const limit = Number.isFinite(stop) && stop >= 0 ? Math.max(0, stop - start + 1) : 1000;
      const res = await db.query(
        "SELECT value FROM ani3lix_lists WHERE key = $1 ORDER BY seq DESC LIMIT $2 OFFSET $3",
        [key, limit, start]
      );
      return res.rows.map((r) => r.value);
    }

    if (op === "HGETALL") {
      const key = String(command[1]);
      const res = await db.query("SELECT field, value FROM ani3lix_hashes WHERE key = $1", [key]);
      const flat = [];
      for (const r of res.rows) {
        flat.push(r.field, String(r.value));
      }
      return flat;
    }

    if (op === "HINCRBY") {
      const key = String(command[1]);
      const field = String(command[2]);
      const inc = Math.trunc(Number(command[3]) || 0);
      const res = await db.query(
        "INSERT INTO ani3lix_hashes (key, field, value) VALUES ($1, $2, $3) ON CONFLICT (key, field) DO UPDATE SET value = ani3lix_hashes.value + EXCLUDED.value RETURNING value",
        [key, field, inc]
      );
      return Number(res.rows[0]?.value || 0);
    }

    if (op === "ZINCRBY") {
      const key = String(command[1]);
      const inc = Number(command[2]) || 0;
      const member = String(command[3]);
      await db.query(
        "DELETE FROM ani3lix_zsets WHERE key = $1 AND expires_at IS NOT NULL AND expires_at <= NOW()",
        [key]
      );
      const res = await db.query(
        "INSERT INTO ani3lix_zsets (key, member, score) VALUES ($1, $2, $3) ON CONFLICT (key, member) DO UPDATE SET score = ani3lix_zsets.score + EXCLUDED.score RETURNING score",
        [key, member, inc]
      );
      return String(res.rows[0]?.score ?? 0);
    }

    if (op === "ZREVRANGE") {
      const key = String(command[1]);
      const start = Math.max(0, Number(command[2]) || 0);
      const stop = Number(command[3]);
      const withScores = String(command[4] || "").toUpperCase() === "WITHSCORES";
      const limit = Number.isFinite(stop) && stop >= 0 ? Math.max(0, stop - start + 1) : 1000;
      await db.query(
        "DELETE FROM ani3lix_zsets WHERE key = $1 AND expires_at IS NOT NULL AND expires_at <= NOW()",
        [key]
      );
      const res = await db.query(
        "SELECT member, score FROM ani3lix_zsets WHERE key = $1 ORDER BY score DESC LIMIT $2 OFFSET $3",
        [key, limit, start]
      );
      if (!withScores) return res.rows.map((r) => r.member);
      const flat = [];
      for (const r of res.rows) {
        flat.push(r.member, String(r.score));
      }
      return flat;
    }

    if (op === "EXPIRE") {
      const key = String(command[1]);
      const sec = Number(command[2]) || 0;
      const expiresAt = new Date(Date.now() + sec * 1000);
      await db.query("UPDATE ani3lix_kv SET expires_at = $2 WHERE key = $1", [key, expiresAt]);
      await db.query("UPDATE ani3lix_zsets SET expires_at = $2 WHERE key = $1", [key, expiresAt]);
      return 1;
    }

    return null;
  } catch (err) {
    console.warn(`[db] ${op} failed:`, err?.message || err);
    return null;
  }
}
