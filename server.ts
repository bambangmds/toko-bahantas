import express from 'express';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
import ExcelJS from 'exceljs';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

dotenv.config({ override: true });

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '15mb' }));

// MySQL Connection Pool Configuration (strictly via Environment Variables)
const isVercel = Boolean(process.env.VERCEL);
const cleanEnv = (val?: string) => val?.trim().replace(/^["']|["']$/g, '') || '';

const activeDbConfig = {
  host: cleanEnv(process.env.DB_HOST),
  port: Number(cleanEnv(process.env.DB_PORT)) || 3306,
  user: cleanEnv(process.env.DB_USER),
  password: cleanEnv(process.env.DB_PASSWORD),
  database: cleanEnv(process.env.DB_NAME),
};

const isDbConfigured = Boolean(
  activeDbConfig.host &&
    activeDbConfig.user &&
    activeDbConfig.database &&
    activeDbConfig.password &&
    activeDbConfig.password !== 'your_password_here'
);

const createMysqlPool = (config: typeof activeDbConfig) =>
  mysql.createPool({
    ...config,
    waitForConnections: true,
    connectionLimit: isVercel ? 3 : 10,
    maxIdle: isVercel ? 2 : 5,
    idleTimeout: isVercel ? 20000 : 60000,
    queueLimit: 0,
    enableKeepAlive: true,
    keepAliveInitialDelay: 10000,
    connectTimeout: 10000,
    decimalNumbers: true,
    dateStrings: true,
  });

let pool: mysql.Pool | null = isDbConfigured ? createMysqlPool(activeDbConfig) : null;

let poolReadyPromise: Promise<void> | null = null;

const NO_INTERNET_MESSAGE = 'Tidak Ada Sambungan Internet';

class HttpError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function isStalePooledConnectionError(err: any): boolean {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '');
  return (
    code === 'PROTOCOL_CONNECTION_LOST' ||
    code === 'ECONNRESET' ||
    code === 'EPIPE' ||
    msg.includes('closed state') ||
    msg.includes('Connection lost') ||
    msg.includes('packets out of order')
  );
}

function isNetworkConnectivityError(err: any): boolean {
  if (!err) return false;
  if (err instanceof HttpError && err.code === 'NO_INTERNET') return true;
  const code = String(err.code || '');
  const msg = String(err.message || '');
  return (
    isStalePooledConnectionError(err) ||
    code === 'ETIMEDOUT' ||
    code === 'ECONNREFUSED' ||
    code === 'ENOTFOUND' ||
    code === 'EHOSTUNREACH' ||
    code === 'ENETUNREACH' ||
    code === 'ENETDOWN' ||
    code === 'EAI_AGAIN' ||
    code === 'ECONNABORTED' ||
    code === 'ER_SERVER_SHUTDOWN' ||
    code === 'PROTOCOL_ENQUEUE_AFTER_FATAL_ERROR' ||
    code === 'PROTOCOL_ENQUEUE_AFTER_QUIT' ||
    msg.includes('ETIMEDOUT') ||
    msg.includes('ECONNREFUSED') ||
    msg.includes('ENOTFOUND') ||
    msg.includes('EHOSTUNREACH') ||
    msg.includes('ENETUNREACH') ||
    msg.includes('getaddrinfo') ||
    msg.includes('connect timeout') ||
    msg.includes(NO_INTERNET_MESSAGE)
  );
}

function sendApiError(res: express.Response, err: any, fallbackMessage?: string) {
  if (isNetworkConnectivityError(err)) {
    return res.status(503).json({
      connected: false,
      code: 'NO_INTERNET',
      error: NO_INTERNET_MESSAGE,
    });
  }
  const status = err instanceof HttpError ? err.status : 500;
  return res.status(status).json({
    error: err?.message || fallbackMessage || 'Terjadi kesalahan pada database MySQL',
  });
}

function ensureWorkingPool(): Promise<void> {
  if (!isDbConfigured || !pool) {
    return Promise.reject(
      new HttpError(
        503,
        'Konfigurasi database MySQL belum diatur di Environment Variables (DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME).',
        'DB_NOT_CONFIGURED'
      )
    );
  }
  if (!poolReadyPromise) {
    poolReadyPromise = (async () => {
      try {
        await pool!.query('SELECT 1');
      } catch (err: any) {
        poolReadyPromise = null;
        throw err;
      }
    })();
  }
  return poolReadyPromise;
}

function describeDbDiagnosticError(err: any): { status: number; code: string; error: string } {
  const errCode = String(err?.code || '');
  if (errCode === 'DB_NOT_CONFIGURED') {
    return {
      status: 503,
      code: 'DB_NOT_CONFIGURED',
      error:
        err?.message ||
        'Konfigurasi database MySQL belum diatur di Environment Variables (DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME).',
    };
  }
  if (errCode === 'ER_ACCESS_DENIED_ERROR') {
    return {
      status: 500,
      code: 'ER_ACCESS_DENIED_ERROR',
      error:
        "Akses MySQL ditolak (ER_ACCESS_DENIED_ERROR). Periksa DB_USER, DB_PASSWORD, dan pastikan user MySQL mengizinkan host '%'.",
    };
  }
  if (errCode === 'ER_BAD_DB_ERROR') {
    return {
      status: 500,
      code: 'ER_BAD_DB_ERROR',
      error: `Database '${activeDbConfig.database}' tidak ditemukan di server MySQL (ER_BAD_DB_ERROR). Periksa nilai DB_NAME di Environment Variables.`,
    };
  }
  if (isNetworkConnectivityError(err)) {
    const detailCode = errCode && errCode !== 'NO_INTERNET' ? ` (${errCode})` : '';
    return {
      status: 503,
      code: 'NO_INTERNET',
      error: isVercel
        ? `Gagal terhubung ke MySQL VPS${detailCode}. Pastikan DB_HOST/DB_PORT benar dan firewall port 3306 VPS terbuka untuk koneksi dari Vercel.`
        : NO_INTERNET_MESSAGE,
    };
  }
  return {
    status: err instanceof HttpError ? err.status : 500,
    code: errCode || 'DB_ERROR',
    error: err?.message || 'Terjadi kesalahan saat menghubungkan ke database MySQL.',
  };
}

async function queryPool<T = any>(sql: string, params?: any[]): Promise<[T, any]> {
  await ensureWorkingPool();
  try {
    return (await pool!.query(sql, params)) as [T, any];
  } catch (err: any) {
    if (isStalePooledConnectionError(err)) {
      console.warn('[MySQL] Stale connection detected on queryPool, retrying with fresh connection...');
      try {
        return (await pool!.query(sql, params)) as [T, any];
      } catch (retryErr: any) {
        if (isNetworkConnectivityError(retryErr)) {
          poolReadyPromise = null;
          const diag = describeDbDiagnosticError(retryErr);
          throw new HttpError(diag.status, diag.error, diag.code);
        }
        throw retryErr;
      }
    }
    if (isNetworkConnectivityError(err)) {
      poolReadyPromise = null;
      const diag = describeDbDiagnosticError(err);
      throw new HttpError(diag.status, diag.error, diag.code);
    }
    throw err;
  }
}

async function getHealthyConnection(): Promise<mysql.PoolConnection> {
  try {
    await ensureWorkingPool();
  } catch (err: any) {
    if (isNetworkConnectivityError(err)) {
      poolReadyPromise = null;
      throw new HttpError(503, NO_INTERNET_MESSAGE, 'NO_INTERNET');
    }
    throw err;
  }

  let lastErr: any;
  for (let attempt = 1; attempt <= 2; attempt++) {
    let conn: mysql.PoolConnection;
    try {
      conn = await pool!.getConnection();
    } catch (err: any) {
      if (isNetworkConnectivityError(err)) {
        poolReadyPromise = null;
        throw new HttpError(503, NO_INTERNET_MESSAGE, 'NO_INTERNET');
      }
      throw err;
    }
    try {
      await conn.ping();
      return conn;
    } catch (err: any) {
      lastErr = err;
      console.warn(`[MySQL] Dead pooled connection discarded (attempt ${attempt}/2):`, err?.message || err);
      try {
        conn.destroy();
      } catch {
        // ignore destroy error
      }
      if (!isStalePooledConnectionError(err)) {
        break;
      }
    }
  }
  if (isNetworkConnectivityError(lastErr)) {
    poolReadyPromise = null;
    throw new HttpError(503, NO_INTERNET_MESSAGE, 'NO_INTERNET');
  }
  throw lastErr || new HttpError(503, NO_INTERNET_MESSAGE, 'NO_INTERNET');
}

async function withTransaction<T>(fn: (conn: mysql.PoolConnection) => Promise<T>, attempt = 1): Promise<T> {
  const conn = await getHealthyConnection();
  let hadConnectionError = false;
  let committed = false;
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    committed = true;
    return result;
  } catch (err: any) {
    if (isNetworkConnectivityError(err)) {
      hadConnectionError = true;
    }
    try {
      await conn.rollback();
    } catch (rollbackErr: any) {
      console.warn('[MySQL] Rollback skipped (connection already closed):', rollbackErr?.message || rollbackErr);
      hadConnectionError = true;
    }
    if (!committed && attempt < 2 && isStalePooledConnectionError(err)) {
      console.warn('[MySQL] Retrying transaction once with a fresh connection after connection drop...');
      return await withTransaction(fn, attempt + 1);
    }
    if (isNetworkConnectivityError(err)) {
      poolReadyPromise = null;
      throw new HttpError(503, NO_INTERNET_MESSAGE, 'NO_INTERNET');
    }
    throw err;
  } finally {
    if (hadConnectionError) {
      try {
        conn.destroy();
      } catch {
        // ignore destroy error
      }
    } else {
      try {
        conn.release();
      } catch {
        try {
          conn.destroy();
        } catch {
          // ignore
        }
      }
    }
  }
}

// Database Status & Diagnostics
app.get('/api/db/status', async (_req, res) => {
  try {
    const [result]: any = await queryPool('SELECT 1 as ping, DATABASE() as db, VERSION() as version');
    const [salesCount]: any = await queryPool('SELECT COUNT(*) as count FROM sale_transactions');
    const [productsCount]: any = await queryPool('SELECT COUNT(*) as count FROM products');
    const [customersCount]: any = await queryPool('SELECT COUNT(*) as count FROM customers');

    res.json({
      connected: true,
      host: activeDbConfig.host,
      database: result[0]?.db || activeDbConfig.database,
      version: result[0]?.version,
      stats: {
        sales: salesCount[0]?.count || 0,
        products: productsCount[0]?.count || 0,
        customers: customersCount[0]?.count || 0,
      }
    });
  } catch (err: any) {
    const diag = describeDbDiagnosticError(err);
    res.status(diag.status).json({
      connected: false,
      code: diag.code,
      error: diag.error,
      host: activeDbConfig.host || '(belum diatur)',
    });
  }
});

// ==========================================
// Authentication & Account Management (MySQL)
// ==========================================
const SESSION_TTL_HOURS = 12;
const LOGIN_RATE_LIMIT_MAX = 10;
const LOGIN_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const loginAttemptsMap = new Map<string, { count: number; resetAt: number }>();

let authTablesInitialized = false;
let userAvatarColumnReady = false;

function hashPassword(plainPassword: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(plainPassword, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
  return `scrypt$${salt}$${derivedKey}`;
}

function verifyPassword(plainPassword: string, storedHash: string): boolean {
  if (!storedHash || typeof storedHash !== 'string') return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, originalHex] = parts;
  if (!salt || !originalHex) return false;
  try {
    const derivedBuf = crypto.scryptSync(plainPassword, salt, 64, { N: 16384, r: 8, p: 1 });
    const originalBuf = Buffer.from(originalHex, 'hex');
    if (derivedBuf.length !== originalBuf.length) return false;
    return crypto.timingSafeEqual(derivedBuf, originalBuf);
  } catch {
    return false;
  }
}

function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function getClientIp(req: express.Request): string {
  const fwd = req.headers['x-forwarded-for'];
  const raw = Array.isArray(fwd) ? fwd[0] : (typeof fwd === 'string' ? fwd.split(',')[0] : req.ip || '');
  return String(raw || '').trim().slice(0, 64) || 'unknown';
}

function getClientUserAgent(req: express.Request): string {
  return String(req.headers['user-agent'] || '').trim().slice(0, 255) || 'unknown';
}

function formatMysqlDatetime(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`;
}

function mapAuthUserRow(r: any) {
  return {
    id: r.id,
    fullName: r.full_name,
    username: r.username,
    email: r.email,
    phone: r.phone || '',
    avatarUrl: r.avatar_url || '',
    role: r.role || 'kasir',
    isActive: Boolean(Number(r.is_active ?? 1)),
    lastLoginAt: r.last_login_at ? new Date(r.last_login_at).toISOString() : undefined,
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : undefined,
  };
}

async function ensureUserAvatarColumn(): Promise<boolean> {
  if (userAvatarColumnReady) return true;
  try {
    const [cols]: any = await queryPool(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'avatar_url'
       LIMIT 1`
    );
    if (cols && cols.length > 0) {
      userAvatarColumnReady = true;
      return true;
    }
    await queryPool('ALTER TABLE `users` ADD COLUMN `avatar_url` MEDIUMTEXT NULL AFTER `phone`');
    userAvatarColumnReady = true;
    return true;
  } catch (err: any) {
    if (err?.code === 'ER_DUP_FIELDNAME') {
      userAvatarColumnReady = true;
      return true;
    }
    console.warn('[Auth] Unable to auto-ensure users.avatar_url column:', err?.message || err);
    return false;
  }
}

function getRateLimitKey(req: express.Request, identifier: string): string {
  return `${getClientIp(req)}::${identifier.toLowerCase()}`;
}

function checkLoginRateLimit(key: string): { allowed: boolean; retryAfterMinutes: number } {
  const now = Date.now();
  const entry = loginAttemptsMap.get(key);
  if (!entry) return { allowed: true, retryAfterMinutes: 0 };
  if (now >= entry.resetAt) {
    loginAttemptsMap.delete(key);
    return { allowed: true, retryAfterMinutes: 0 };
  }
  if (entry.count >= LOGIN_RATE_LIMIT_MAX) {
    return { allowed: false, retryAfterMinutes: Math.max(1, Math.ceil((entry.resetAt - now) / 60000)) };
  }
  return { allowed: true, retryAfterMinutes: 0 };
}

function recordFailedLogin(key: string): void {
  const now = Date.now();
  const entry = loginAttemptsMap.get(key);
  if (!entry || now >= entry.resetAt) {
    loginAttemptsMap.set(key, { count: 1, resetAt: now + LOGIN_RATE_LIMIT_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function clearLoginAttempts(key: string): void {
  loginAttemptsMap.delete(key);
}

async function ensureAuthTables(): Promise<boolean> {
  if (authTablesInitialized) return true;
  // Verify DB configuration, authentication, and database existence first.
  // Any config/auth/network/bad-db error must propagate instead of being misreported as missing tables.
  await queryPool('SELECT 1');

  try {
    await queryPool(`
      CREATE TABLE IF NOT EXISTS \`users\` (
        \`id\` VARCHAR(50) NOT NULL,
        \`full_name\` VARCHAR(120) NOT NULL,
        \`username\` VARCHAR(50) NOT NULL,
        \`email\` VARCHAR(150) NOT NULL,
        \`phone\` VARCHAR(30) DEFAULT NULL,
        \`avatar_url\` MEDIUMTEXT DEFAULT NULL,
        \`password_hash\` VARCHAR(255) NOT NULL,
        \`role\` ENUM('owner', 'admin', 'kasir', 'gudang') NOT NULL DEFAULT 'kasir',
        \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
        \`last_login_at\` DATETIME DEFAULT NULL,
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_users_username\` (\`username\`),
        UNIQUE KEY \`uq_users_email\` (\`email\`),
        KEY \`idx_users_role\` (\`role\`),
        KEY \`idx_users_is_active\` (\`is_active\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await queryPool(`
      CREATE TABLE IF NOT EXISTS \`user_sessions\` (
        \`id\` VARCHAR(50) NOT NULL,
        \`user_id\` VARCHAR(50) NOT NULL,
        \`token_hash\` CHAR(64) NOT NULL,
        \`user_agent\` VARCHAR(255) DEFAULT NULL,
        \`ip_address\` VARCHAR(64) DEFAULT NULL,
        \`expires_at\` DATETIME NOT NULL,
        \`revoked_at\` DATETIME DEFAULT NULL,
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_user_sessions_token_hash\` (\`token_hash\`),
        KEY \`idx_user_sessions_user_id\` (\`user_id\`),
        KEY \`idx_user_sessions_expires_at\` (\`expires_at\`),
        CONSTRAINT \`fk_user_sessions_user\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await queryPool(`
      CREATE TABLE IF NOT EXISTS \`auth_login_logs\` (
        \`id\` BIGINT AUTO_INCREMENT NOT NULL,
        \`user_id\` VARCHAR(50) DEFAULT NULL,
        \`identifier\` VARCHAR(150) NOT NULL,
        \`event_type\` ENUM('login_success', 'login_failed', 'register', 'logout') NOT NULL,
        \`ip_address\` VARCHAR(64) DEFAULT NULL,
        \`user_agent\` VARCHAR(255) DEFAULT NULL,
        \`notes\` VARCHAR(255) DEFAULT NULL,
        \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`),
        KEY \`idx_auth_logs_user_id\` (\`user_id\`),
        KEY \`idx_auth_logs_event_type\` (\`event_type\`),
        KEY \`idx_auth_logs_created_at\` (\`created_at\`),
        CONSTRAINT \`fk_auth_logs_user\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\` (\`id\`) ON DELETE SET NULL ON UPDATE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    authTablesInitialized = true;
    return true;
  } catch (err: any) {
    if (
      isNetworkConnectivityError(err) ||
      err?.code === 'DB_NOT_CONFIGURED' ||
      err?.code === 'ER_ACCESS_DENIED_ERROR' ||
      err?.code === 'ER_BAD_DB_ERROR'
    ) {
      throw err;
    }
    // Check whether tables already exist (e.g., user ran SQL manually with limited DB privileges)
    try {
      await queryPool('SELECT 1 FROM users LIMIT 1');
      await queryPool('SELECT 1 FROM user_sessions LIMIT 1');
      authTablesInitialized = true;
      return true;
    } catch (checkErr: any) {
      if (isNetworkConnectivityError(checkErr) || checkErr?.code === 'DB_NOT_CONFIGURED') {
        throw checkErr;
      }
      console.warn('[Auth] Auth tables not yet created in MySQL:', err?.message || err);
      return false;
    }
  }
}

async function logAuthEvent(
  userId: string | null,
  identifier: string,
  eventType: 'login_success' | 'login_failed' | 'register' | 'logout',
  req: express.Request,
  notes?: string
): Promise<void> {
  try {
    await queryPool(
      `INSERT INTO auth_login_logs (user_id, identifier, event_type, ip_address, user_agent, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, NOW())`,
      [
        userId,
        identifier.slice(0, 150),
        eventType,
        getClientIp(req),
        getClientUserAgent(req),
        notes ? notes.slice(0, 255) : null,
      ]
    );
  } catch {
    // Non-blocking audit log write
  }
}

function extractBearerToken(req: express.Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || typeof authHeader !== 'string') return null;
  const match = authHeader.match(/^Bearer\s+([A-Za-z0-9._-]+)$/i);
  return match ? match[1] : null;
}

async function resolveSessionUser(token: string) {
  const hasAvatarCol = await ensureUserAvatarColumn();
  const avatarSelect = hasAvatarCol ? 'u.avatar_url,' : "'' AS avatar_url,";
  const tokenHash = hashSessionToken(token);
  const [rows]: any = await queryPool(
    `SELECT u.id, u.full_name, u.username, u.email, u.phone, ${avatarSelect} u.role, u.is_active, u.last_login_at, u.created_at,
            s.id AS session_id, s.expires_at
     FROM user_sessions s
     INNER JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?
       AND s.revoked_at IS NULL
       AND s.expires_at > UTC_TIMESTAMP()
     LIMIT 1`,
    [tokenHash]
  );

  if (!rows || rows.length === 0) {
    return null;
  }

  const row = rows[0];
  if (!Boolean(Number(row.is_active ?? 1))) {
    return null;
  }

  return {
    sessionId: row.session_id as string,
    expiresAt: row.expires_at,
    user: mapAuthUserRow(row),
  };
}

const DEFAULT_STORE_SETTINGS = {
  storeName: 'Toko Bahan Tas',
  shortName: 'Toko Bahan Tas',
  tagline: 'Pemasok Kain Cordura, Kulit Sintetis, Webbing, Resleting & Aksesoris Tas',
  sidebarSubtitle: 'Bahan & Aksesoris Tas',
  address: 'Jl. Gg. Masjid An-Nur No.115, Sukamaju Baru, Kec. Tapos, Kota Depok, Jawa Barat 16455',
  cashierSignatureName: 'Toko Bahan Tas',
};

let storeBrandingMigrated = false;

async function ensureBagStoreSettingsDefaults(): Promise<void> {
  if (storeBrandingMigrated) return;
  try {
    const [rows]: any = await queryPool(
      `SELECT id, store_name, short_name, tagline, sidebar_subtitle, address, cashier_signature_name
       FROM store_settings
       ORDER BY CASE WHEN id = 'default' THEN 0 ELSE 1 END, updated_at DESC
       LIMIT 1`
    );

    if (!rows || rows.length === 0) {
      await queryPool(
        `INSERT INTO store_settings
         (id, store_name, short_name, tagline, sidebar_subtitle, address, phone, default_invoice_notes, invoice_footer, cashier_signature_name, created_at, updated_at)
         VALUES ('default', ?, ?, ?, ?, ?, NULL, NULL, 'Terima kasih telah berbelanja di Toko Bahan Tas!', ?, NOW(), NOW())`,
        [
          DEFAULT_STORE_SETTINGS.storeName,
          DEFAULT_STORE_SETTINGS.shortName,
          DEFAULT_STORE_SETTINGS.tagline,
          DEFAULT_STORE_SETTINGS.sidebarSubtitle,
          DEFAULT_STORE_SETTINGS.address,
          DEFAULT_STORE_SETTINGS.cashierSignatureName,
        ]
      );
      storeBrandingMigrated = true;
    } else {
      const row = rows[0];
      const currentStoreName = String(row.store_name || '');
      const currentAddress = String(row.address || '');
      const hasLegacyHardwareBranding =
        /toko\s*besi|cakar\s*ayam/i.test(currentStoreName) ||
        /grafika\s*raya|miftahul\s*jannah/i.test(currentAddress);

      if (hasLegacyHardwareBranding) {
        await queryPool(
          `UPDATE store_settings
           SET store_name = ?,
               short_name = ?,
               tagline = ?,
               sidebar_subtitle = ?,
               address = ?,
               cashier_signature_name = ?,
               updated_at = NOW()
           WHERE id = ?`,
          [
            DEFAULT_STORE_SETTINGS.storeName,
            DEFAULT_STORE_SETTINGS.shortName,
            DEFAULT_STORE_SETTINGS.tagline,
            DEFAULT_STORE_SETTINGS.sidebarSubtitle,
            DEFAULT_STORE_SETTINGS.address,
            DEFAULT_STORE_SETTINGS.cashierSignatureName,
            row.id,
          ]
        );
      }
      storeBrandingMigrated = true;
    }
  } catch {
    // Non-blocking if store_settings table does not exist yet
  }

  // Seed default bag-material categories, units, and expense categories only when tables are completely empty
  try {
    const [catCountRows]: any = await queryPool('SELECT COUNT(*) AS cnt FROM product_categories');
    if (Number(catCountRows?.[0]?.cnt || 0) === 0) {
      const defaultCategories = [
        ['cat-1', 'Kain & Kanvas', 1],
        ['cat-2', 'Kulit Sintetis', 2],
        ['cat-3', 'Webbing & Tali', 3],
        ['cat-4', 'Resleting & Zipper', 4],
        ['cat-5', 'Aksesoris Logam & Plastik', 5],
        ['cat-6', 'Busa & Pelapis', 6],
        ['cat-7', 'Benang & Lem', 7],
        ['cat-8', 'Lain-lain', 8],
      ];
      for (const [id, name, sortOrder] of defaultCategories) {
        await queryPool(
          `INSERT IGNORE INTO product_categories (id, name, sort_order, is_active, created_at, updated_at)
           VALUES (?, ?, ?, 1, NOW(), NOW())`,
          [id, name, sortOrder]
        );
      }
    }
  } catch {
    // Optional table
  }

  try {
    const [unitCountRows]: any = await queryPool('SELECT COUNT(*) AS cnt FROM product_units');
    if (Number(unitCountRows?.[0]?.cnt || 0) === 0) {
      const defaultUnits = [
        ['unit-1', 'Roll', 1],
        ['unit-2', 'Yard', 2],
        ['unit-3', 'Meter', 3],
        ['unit-4', 'Lembar', 4],
        ['unit-5', 'Pcs', 5],
        ['unit-6', 'Lusin', 6],
        ['unit-7', 'Pack', 7],
        ['unit-8', 'Kg', 8],
        ['unit-9', 'Set', 9],
      ];
      for (const [id, name, sortOrder] of defaultUnits) {
        await queryPool(
          `INSERT IGNORE INTO product_units (id, name, sort_order, is_active, created_at, updated_at)
           VALUES (?, ?, ?, 1, NOW(), NOW())`,
          [id, name, sortOrder]
        );
      }
    }
  } catch {
    // Optional table
  }

  try {
    const [expCountRows]: any = await queryPool('SELECT COUNT(*) AS cnt FROM expense_categories');
    if (Number(expCountRows?.[0]?.cnt || 0) === 0) {
      const defaultExpenses = [
        ['expcat-1', 'Gaji Pegawai', 1],
        ['expcat-2', 'Ongkir & Transport', 2],
        ['expcat-3', 'Listrik & Air', 3],
        ['expcat-4', 'Sewa Tempat', 4],
        ['expcat-5', 'Perlengkapan Toko', 5],
        ['expcat-6', 'Lain-lain', 6],
      ];
      for (const [id, name, sortOrder] of defaultExpenses) {
        await queryPool(
          `INSERT IGNORE INTO expense_categories (id, name, sort_order, is_active, created_at, updated_at)
           VALUES (?, ?, ?, 1, NOW(), NOW())`,
          [id, name, sortOrder]
        );
      }
    }
  } catch {
    // Optional table
  }
}

// Public: Auth & Database readiness status for Login page
app.get('/api/auth/status', async (_req, res) => {
  try {
    const tablesReady = await ensureAuthTables();
    await ensureBagStoreSettingsDefaults();
    let userCount = 0;

    if (tablesReady) {
      const [countRows]: any = await queryPool('SELECT COUNT(*) AS total FROM users');
      userCount = Number(countRows?.[0]?.total) || 0;
    }

    let storeName = DEFAULT_STORE_SETTINGS.storeName;
    let storeTagline = 'Sistem Manajemen & Kasir Toko Bahan Tas';
    try {
      const [storeRows]: any = await queryPool(
        `SELECT store_name, tagline FROM store_settings ORDER BY CASE WHEN id = 'default' THEN 0 ELSE 1 END, updated_at DESC LIMIT 1`
      );
      if (storeRows && storeRows.length > 0) {
        if (storeRows[0].store_name) storeName = storeRows[0].store_name;
        if (storeRows[0].tagline) storeTagline = storeRows[0].tagline;
      }
    } catch {
      // Optional branding lookup
    }

    res.json({
      connected: true,
      tablesReady,
      hasUsers: userCount > 0,
      userCount,
      storeName,
      storeTagline,
    });
  } catch (err: any) {
    const diag = describeDbDiagnosticError(err);
    return res.status(diag.status).json({
      connected: false,
      tablesReady: false,
      hasUsers: false,
      userCount: 0,
      code: diag.code,
      error: diag.error,
    });
  }
});

// Public: Register new account (Buat Akun)
app.post('/api/auth/register', async (req, res) => {
  try {
    const tablesReady = await ensureAuthTables();
    if (!tablesReady) {
      return res.status(503).json({
        error: 'Tabel autentikasi (users & user_sessions) belum dibuat di MySQL. Jalankan Script SQL Login terlebih dahulu.',
      });
    }

    const body = req.body || {};
    const fullName = String(body.fullName ?? '').trim();
    const username = String(body.username ?? '').trim().toLowerCase();
    const email = String(body.email ?? '').trim().toLowerCase();
    const phone = String(body.phone ?? '').trim();
    const password = String(body.password ?? '');
    const confirmPassword = String(body.confirmPassword ?? '');

    if (!fullName || fullName.length < 2 || fullName.length > 120) {
      return res.status(400).json({ error: 'Nama lengkap wajib diisi (2–120 karakter).' });
    }
    if (!/^[a-z0-9._-]{3,40}$/.test(username)) {
      return res.status(400).json({
        error: 'Username harus 3–40 karakter (huruf kecil, angka, titik, garis bawah, atau tanda hubung).',
      });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 150) {
      return res.status(400).json({ error: 'Format alamat email tidak valid.' });
    }
    if (phone && phone.length > 30) {
      return res.status(400).json({ error: 'Nomor HP/WhatsApp maksimal 30 karakter.' });
    }
    if (password.length < 8 || password.length > 128) {
      return res.status(400).json({ error: 'Password minimal 8 karakter dan maksimal 128 karakter.' });
    }
    if (confirmPassword !== '' && password !== confirmPassword) {
      return res.status(400).json({ error: 'Konfirmasi password tidak cocok.' });
    }

    const passwordHash = hashPassword(password);
    const rawToken = generateSessionToken();
    const tokenHash = hashSessionToken(rawToken);
    const expiresDate = new Date(Date.now() + SESSION_TTL_HOURS * 60 * 60 * 1000);
    const expiresSql = formatMysqlDatetime(expiresDate);
    const ipAddress = getClientIp(req);
    const userAgent = getClientUserAgent(req);

    const created = await withTransaction(async (conn) => {
      // Lock existing users count to assign 'owner' atomically to the very first account only
      const [countRows]: any = await conn.query('SELECT COUNT(*) AS total FROM users FOR UPDATE');
      const existingCount = Number(countRows?.[0]?.total) || 0;
      const assignedRole = existingCount === 0 ? 'owner' : 'kasir';

      const [dupRows]: any = await conn.query(
        'SELECT username, email FROM users WHERE username = ? OR email = ? LIMIT 1',
        [username, email]
      );
      if (dupRows.length > 0) {
        if (String(dupRows[0].username).toLowerCase() === username) {
          throw new HttpError(409, `Username "${username}" sudah digunakan. Silakan pilih username lain.`);
        }
        throw new HttpError(409, `Email "${email}" sudah terdaftar. Silakan gunakan email lain atau langsung Masuk.`);
      }

      const userId = `usr-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
      const sessionId = `ses-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;

      await conn.query(
        `INSERT INTO users (id, full_name, username, email, phone, password_hash, role, is_active, last_login_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, NOW(), NOW(), NOW())`,
        [userId, fullName, username, email, phone || null, passwordHash, assignedRole]
      );

      await conn.query(
        `INSERT INTO user_sessions (id, user_id, token_hash, user_agent, ip_address, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, NOW())`,
        [sessionId, userId, tokenHash, userAgent, ipAddress, expiresSql]
      );

      const [userRows]: any = await conn.query(
        `SELECT id, full_name, username, email, phone, ${userAvatarColumnReady ? 'avatar_url,' : "'' AS avatar_url,"} role, is_active, last_login_at, created_at FROM users WHERE id = ? LIMIT 1`,
        [userId]
      );

      return mapAuthUserRow(userRows[0]);
    });

    await logAuthEvent(created.id, username, 'register', req, `Registrasi akun baru (${created.role})`);

    res.status(201).json({
      success: true,
      token: rawToken,
      expiresAt: expiresDate.toISOString(),
      user: created,
    });
  } catch (err: any) {
    if (err?.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Username atau email sudah terdaftar.' });
    }
    console.error('Error registering user:', err);
    sendApiError(res, err, 'Gagal membuat akun baru di database MySQL');
  }
});

// Public: Login with username or email + password
app.post('/api/auth/login', async (req, res) => {
  try {
    const tablesReady = await ensureAuthTables();
    if (!tablesReady) {
      return res.status(503).json({
        error: 'Tabel autentikasi (users & user_sessions) belum dibuat di MySQL. Jalankan Script SQL Login terlebih dahulu.',
      });
    }

    const body = req.body || {};
    const identifier = String(body.identifier ?? '').trim().toLowerCase();
    const password = String(body.password ?? '');

    if (!identifier || !password) {
      return res.status(400).json({ error: 'Username/Email dan password wajib diisi.' });
    }

    const rateKey = getRateLimitKey(req, identifier);
    const rateCheck = checkLoginRateLimit(rateKey);
    if (!rateCheck.allowed) {
      return res.status(429).json({
        error: `Terlalu banyak percobaan login gagal. Coba lagi dalam ${rateCheck.retryAfterMinutes} menit.`,
      });
    }

    const hasAvatarCol = await ensureUserAvatarColumn();
    const avatarSelect = hasAvatarCol ? 'avatar_url,' : "'' AS avatar_url,";
    const [rows]: any = await queryPool(
      `SELECT id, full_name, username, email, phone, ${avatarSelect} password_hash, role, is_active, last_login_at, created_at
       FROM users
       WHERE username = ? OR email = ?
       LIMIT 1`,
      [identifier, identifier]
    );

    if (!rows || rows.length === 0) {
      recordFailedLogin(rateKey);
      await logAuthEvent(null, identifier, 'login_failed', req, 'Akun tidak ditemukan');
      return res.status(401).json({ error: 'Username/Email atau password salah.' });
    }

    const userRow = rows[0];
    if (!Boolean(Number(userRow.is_active ?? 1))) {
      recordFailedLogin(rateKey);
      await logAuthEvent(userRow.id, identifier, 'login_failed', req, 'Akun nonaktif');
      return res.status(403).json({ error: 'Akun Anda sedang dinonaktifkan. Hubungi Owner/Admin toko.' });
    }

    const passwordValid = verifyPassword(password, userRow.password_hash);
    if (!passwordValid) {
      recordFailedLogin(rateKey);
      await logAuthEvent(userRow.id, identifier, 'login_failed', req, 'Password salah');
      return res.status(401).json({ error: 'Username/Email atau password salah.' });
    }

    clearLoginAttempts(rateKey);

    const rawToken = generateSessionToken();
    const tokenHash = hashSessionToken(rawToken);
    const expiresDate = new Date(Date.now() + SESSION_TTL_HOURS * 60 * 60 * 1000);
    const expiresSql = formatMysqlDatetime(expiresDate);
    const sessionId = `ses-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;

    await withTransaction(async (conn) => {
      await conn.query('UPDATE users SET last_login_at = NOW(), updated_at = NOW() WHERE id = ?', [userRow.id]);
      await conn.query(
        `INSERT INTO user_sessions (id, user_id, token_hash, user_agent, ip_address, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, NOW())`,
        [sessionId, userRow.id, tokenHash, getClientUserAgent(req), getClientIp(req), expiresSql]
      );
      // Clean up expired sessions for this user
      await conn.query(
        'DELETE FROM user_sessions WHERE user_id = ? AND expires_at < UTC_TIMESTAMP()',
        [userRow.id]
      );
    });

    await logAuthEvent(userRow.id, identifier, 'login_success', req, 'Login berhasil');

    const mappedUser = mapAuthUserRow({
      ...userRow,
      last_login_at: new Date().toISOString(),
    });

    res.json({
      success: true,
      token: rawToken,
      expiresAt: expiresDate.toISOString(),
      user: mappedUser,
    });
  } catch (err: any) {
    console.error('Error during login:', err);
    sendApiError(res, err, 'Gagal memproses login ke database MySQL');
  }
});

// Middleware: Require valid server-verified Bearer token for all protected /api/* routes
const requireAuth: express.RequestHandler = async (req, res, next) => {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({ error: 'Sesi login diperlukan. Silakan masuk terlebih dahulu.' });
    }

    const session = await resolveSessionUser(token);
    if (!session) {
      return res.status(401).json({ error: 'Sesi login telah berakhir atau tidak valid. Silakan masuk kembali.' });
    }

    (req as any).authUser = session.user;
    (req as any).authSessionId = session.sessionId;
    (req as any).authToken = token;
    next();
  } catch (err: any) {
    sendApiError(res, err, 'Gagal memverifikasi sesi login');
  }
};

// Apply authentication gate to all subsequent /api routes
app.use('/api', requireAuth);

// Protected: Current authenticated user profile
app.get('/api/auth/me', (req, res) => {
  res.json({
    success: true,
    user: (req as any).authUser,
  });
});

// Protected: Update current user's profile avatar photo in MySQL
app.put('/api/auth/avatar', async (req, res) => {
  try {
    const authUser = (req as any).authUser;
    if (!authUser?.id) {
      return res.status(401).json({ error: 'Sesi login tidak valid.' });
    }

    const colReady = await ensureUserAvatarColumn();
    if (!colReady) {
      return res.status(500).json({
        error: 'Kolom avatar_url pada tabel users belum tersedia dan tidak dapat ditambahkan otomatis. Periksa hak akses ALTER TABLE user MySQL Anda.',
      });
    }

    const rawAvatar = req.body?.avatarUrl;
    let cleanAvatar: string | null = null;
    if (typeof rawAvatar === 'string' && rawAvatar.trim().length > 0) {
      const trimmed = rawAvatar.trim();
      if (!/^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
        return res.status(400).json({ error: 'Format gambar tidak valid. Gunakan JPG, PNG, atau WebP.' });
      }
      if (trimmed.length > 600_000) {
        return res.status(400).json({ error: 'Ukuran gambar terlalu besar setelah kompresi. Pilih gambar yang lebih kecil.' });
      }
      cleanAvatar = trimmed;
    }

    await queryPool(
      'UPDATE users SET avatar_url = ?, updated_at = NOW() WHERE id = ?',
      [cleanAvatar, authUser.id]
    );

    const [rows]: any = await queryPool(
      'SELECT id, full_name, username, email, phone, avatar_url, role, is_active, last_login_at, created_at FROM users WHERE id = ? LIMIT 1',
      [authUser.id]
    );

    if (!rows || rows.length === 0) {
      return res.status(404).json({ error: 'Akun pengguna tidak ditemukan.' });
    }

    res.json({
      success: true,
      user: mapAuthUserRow(rows[0]),
    });
  } catch (err: any) {
    console.error('Error updating user avatar:', err);
    sendApiError(res, err, 'Gagal menyimpan foto profil ke database MySQL');
  }
});

// Protected: Logout (revoke active session token in MySQL)
app.post('/api/auth/logout', async (req, res) => {
  try {
    const token = (req as any).authToken as string | undefined;
    const authUser = (req as any).authUser;
    if (token) {
      await queryPool(
        'UPDATE user_sessions SET revoked_at = NOW() WHERE token_hash = ?',
        [hashSessionToken(token)]
      );
    }
    if (authUser) {
      await logAuthEvent(authUser.id, authUser.username, 'logout', req, 'Logout oleh pengguna');
    }
    res.json({ success: true, message: 'Berhasil keluar dari sesi.' });
  } catch (err: any) {
    console.error('Error during logout:', err);
    sendApiError(res, err, 'Gagal memproses logout');
  }
});

// GET Products
app.get('/api/products', async (_req, res) => {
  try {
    const [rows]: any = await queryPool(`
      SELECT p.*, s.name as supplier_name 
      FROM products p 
      LEFT JOIN suppliers s ON p.supplier_id = s.id 
      ORDER BY p.name ASC
    `);

    const products = rows.map((r: any) => ({
      id: r.id,
      sku: r.sku,
      name: r.name,
      category: r.category,
      unit: r.unit,
      buyPrice: Number(r.buy_price) || 0,
      sellPrice: Number(r.sell_price) || 0,
      stock: Number(r.stock) || 0,
      minStock: Number(r.min_stock) || 0,
      supplierId: r.supplier_id || '',
      supplierName: r.supplier_name || 'Supplier Utama',
      location: r.location || '',
      description: r.description || '',
      barcode: r.barcode || '',
      updatedAt: r.updated_at || r.created_at || new Date().toISOString()
    }));

    res.json(products);
  } catch (err: any) {
    console.error('Error fetching products:', err);
    sendApiError(res, err);
  }
});

// POST Product (Insert or Update in products table)
app.post('/api/products', async (req, res) => {
  try {
    const p = req.body || {};
    const id = String(p.id || `prod-${Date.now()}`).trim();
    const sku = String(p.sku || `SKU-${Date.now()}`).trim();
    const name = String(p.name || '').trim();
    const barcode = p.barcode && String(p.barcode).trim() !== '' ? String(p.barcode).trim() : null;
    const category = String(p.category || 'Lain-lain').trim() || 'Lain-lain';
    const unit = String(p.unit || 'Pcs').trim() || 'Pcs';
    const buyPrice = Number(p.buyPrice ?? 0);
    const sellPrice = Number(p.sellPrice ?? 0);
    const stock = Math.round(Number(p.stock ?? 0));
    const minStock = Math.max(0, Math.round(Number(p.minStock ?? 10)));
    const supplierId = p.supplierId && String(p.supplierId).trim() !== '' ? String(p.supplierId).trim() : null;
    const location = String(p.location || 'Gudang Utama').trim() || 'Gudang Utama';
    const description = p.description && String(p.description).trim() !== '' ? String(p.description).trim() : null;

    if (!name) {
      return res.status(400).json({ error: 'Nama bahan / barang wajib diisi.' });
    }
    if (!sku) {
      return res.status(400).json({ error: 'Kode SKU barang wajib diisi.' });
    }
    if (!Number.isFinite(buyPrice) || buyPrice < 0 || !Number.isFinite(sellPrice) || sellPrice < 0) {
      return res.status(400).json({ error: 'Harga beli dan harga jual harus berupa angka yang valid (>= 0).' });
    }
    if (!Number.isFinite(stock) || stock < 0 || !Number.isFinite(minStock) || minStock < 0) {
      return res.status(400).json({ error: 'Stok dan batas minimal stok harus berupa angka >= 0.' });
    }

    // Prevent accidental collision/overwrite on duplicate SKU or Barcode from another product row
    const [dupSkuRows]: any = await queryPool(
      'SELECT id, name FROM products WHERE sku = ? AND id <> ? LIMIT 1',
      [sku, id]
    );
    if (dupSkuRows.length > 0) {
      return res.status(409).json({
        error: `Kode SKU "${sku}" sudah digunakan oleh barang "${dupSkuRows[0].name}".`,
      });
    }

    if (barcode) {
      const [dupBarcodeRows]: any = await queryPool(
        'SELECT id, name FROM products WHERE barcode = ? AND id <> ? LIMIT 1',
        [barcode, id]
      );
      if (dupBarcodeRows.length > 0) {
        return res.status(409).json({
          error: `Kode Barcode "${barcode}" sudah digunakan oleh barang "${dupBarcodeRows[0].name}".`,
        });
      }
    }

    let resolvedSupplierId = supplierId;
    let resolvedSupplierName = 'Supplier Utama';
    if (resolvedSupplierId) {
      const [supRows]: any = await queryPool(
        'SELECT id, name FROM suppliers WHERE id = ? LIMIT 1',
        [resolvedSupplierId]
      );
      if (supRows.length > 0) {
        resolvedSupplierName = supRows[0].name;
      } else {
        resolvedSupplierId = null;
      }
    }

    await queryPool(
      `INSERT INTO products 
       (id, sku, barcode, name, category, unit, buy_price, sell_price, stock, min_stock, supplier_id, location, description, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
       ON DUPLICATE KEY UPDATE 
         sku = VALUES(sku),
         barcode = VALUES(barcode),
         name = VALUES(name),
         category = VALUES(category),
         unit = VALUES(unit),
         buy_price = VALUES(buy_price),
         sell_price = VALUES(sell_price),
         stock = VALUES(stock),
         min_stock = VALUES(min_stock),
         supplier_id = VALUES(supplier_id),
         location = VALUES(location),
         description = VALUES(description),
         updated_at = NOW()`,
      [
        id,
        sku,
        barcode,
        name,
        category,
        unit,
        buyPrice,
        sellPrice,
        stock,
        minStock,
        resolvedSupplierId,
        location,
        description,
      ]
    );

    res.json({
      success: true,
      product: {
        id,
        sku,
        barcode: barcode || '',
        name,
        category,
        unit,
        buyPrice,
        sellPrice,
        stock,
        minStock,
        supplierId: resolvedSupplierId || '',
        supplierName: resolvedSupplierName,
        location,
        description: description || '',
        updatedAt: new Date().toISOString(),
      },
    });
  } catch (err: any) {
    console.error('Error saving product to MySQL:', err);
    if (err?.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Kode SKU atau Barcode sudah terdaftar pada barang lain.' });
    }
    sendApiError(res, err, 'Gagal menyimpan barang ke database MySQL.');
  }
});

// DELETE Product from products table
app.delete('/api/products/:id', async (req, res) => {
  try {
    const { id } = req.params;
    await queryPool('DELETE FROM products WHERE id = ?', [id]);
    res.json({ success: true, message: 'Barang berhasil dihapus dari tabel products' });
  } catch (err: any) {
    console.error('Error deleting product from MySQL:', err);
    if (err?.code === 'ER_ROW_IS_REFERENCED_2') {
      return res.status(409).json({
        error: 'Material tidak dapat dihapus karena sudah pernah digunakan dalam riwayat transaksi penjualan atau pembelian.',
      });
    }
    sendApiError(res, err);
  }
});

let customerActiveColumnReady = false;

async function ensureCustomerActiveColumn(): Promise<boolean> {
  if (customerActiveColumnReady) return true;
  try {
    const [cols]: any = await queryPool("SHOW COLUMNS FROM customers LIKE 'is_active'");
    if (Array.isArray(cols) && cols.length > 0) {
      customerActiveColumnReady = true;
      return true;
    }
    await queryPool(
      'ALTER TABLE customers ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 1 AFTER debt_balance'
    );
    customerActiveColumnReady = true;
    return true;
  } catch (err: any) {
    if (err?.code === 'ER_DUP_FIELDNAME' || err?.errno === 1060) {
      customerActiveColumnReady = true;
      return true;
    }
    console.error('Warning: unable to ensure customers.is_active column:', err?.message || err);
    return false;
  }
}

// GET Customers
app.get('/api/customers', async (_req, res) => {
  try {
    const hasActiveCol = await ensureCustomerActiveColumn();
    const orderClause = hasActiveCol ? 'ORDER BY is_active DESC, name ASC' : 'ORDER BY name ASC';
    const [rows]: any = await queryPool(`SELECT * FROM customers ${orderClause}`);
    const customers = rows.map((r: any) => ({
      id: r.id,
      name: r.name,
      phone: r.phone || '-',
      address: r.address || '-',
      debtBalance: Number(r.debt_balance) || 0,
      isActive: r.is_active === undefined || r.is_active === null ? true : Boolean(Number(r.is_active)),
    }));
    res.json(customers);
  } catch (err: any) {
    console.error('Error fetching customers:', err);
    sendApiError(res, err);
  }
});

// POST/PUT Customer
app.post('/api/customers', async (req, res) => {
  try {
    const hasActiveCol = await ensureCustomerActiveColumn();
    const c = req.body;
    const id = c.id || `cust-${Date.now()}`;
    const isActiveVal = c.isActive === false ? 0 : 1;
    if (hasActiveCol) {
      await queryPool(
        `INSERT INTO customers (id, name, phone, address, debt_balance, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())
         ON DUPLICATE KEY UPDATE name = VALUES(name), phone = VALUES(phone), address = VALUES(address), is_active = VALUES(is_active), updated_at = NOW()`,
        [id, c.name, c.phone || '-', c.address || '-', c.debtBalance || 0, isActiveVal]
      );
    } else {
      await queryPool(
        `INSERT INTO customers (id, name, phone, address, debt_balance, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, NOW(), NOW())
         ON DUPLICATE KEY UPDATE name = VALUES(name), phone = VALUES(phone), address = VALUES(address), updated_at = NOW()`,
        [id, c.name, c.phone || '-', c.address || '-', c.debtBalance || 0]
      );
    }
    res.json({ success: true, customer: { ...c, id, isActive: isActiveVal === 1 } });
  } catch (err: any) {
    console.error('Error saving customer:', err);
    sendApiError(res, err);
  }
});

app.put('/api/customers/:id', async (req, res) => {
  try {
    const hasActiveCol = await ensureCustomerActiveColumn();
    const { id } = req.params;
    const c = req.body;
    const isActiveVal = c.isActive === false ? 0 : 1;
    if (hasActiveCol && typeof c.isActive === 'boolean') {
      await queryPool(
        `UPDATE customers SET name = ?, phone = ?, address = ?, debt_balance = ?, is_active = ?, updated_at = NOW() WHERE id = ?`,
        [c.name, c.phone, c.address, c.debtBalance, isActiveVal, id]
      );
    } else {
      await queryPool(
        `UPDATE customers SET name = ?, phone = ?, address = ?, debt_balance = ?, updated_at = NOW() WHERE id = ?`,
        [c.name, c.phone, c.address, c.debtBalance, id]
      );
    }
    res.json({ success: true, customer: { ...c, id, isActive: c.isActive !== false } });
  } catch (err: any) {
    console.error('Error updating customer:', err);
    sendApiError(res, err);
  }
});

app.patch('/api/customers/:id/status', async (req, res) => {
  try {
    const hasActiveCol = await ensureCustomerActiveColumn();
    if (!hasActiveCol) {
      return res.status(500).json({
        error: 'Kolom is_active pada tabel customers belum tersedia dan tidak dapat ditambahkan otomatis. Jalankan ALTER TABLE customers ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 1.',
      });
    }

    const { id } = req.params;
    const isActive = Boolean(req.body?.isActive);

    const [custRows]: any = await queryPool(
      'SELECT id, name, debt_balance FROM customers WHERE id = ? LIMIT 1',
      [id]
    );
    if (!custRows || custRows.length === 0) {
      return res.status(404).json({ error: 'Data pelanggan tidak ditemukan di database.' });
    }

    const customer = custRows[0];
    const debtBalance = Number(customer.debt_balance) || 0;

    if (!isActive && debtBalance > 0) {
      return res.status(409).json({
        error: `Pelanggan Tidak Bisa diHapus atau dinonaktifkan karena masih memiliki saldo piutang sebesar Rp ${debtBalance.toLocaleString('id-ID')}. Harap lunasi saldo piutang hingga Rp 0 terlebih dahulu.`,
      });
    }

    const [result]: any = await queryPool(
      'UPDATE customers SET is_active = ?, updated_at = NOW() WHERE id = ?',
      [isActive ? 1 : 0, id]
    );
    if (!result || result.affectedRows === 0) {
      return res.status(404).json({ error: 'Data pelanggan tidak ditemukan di database.' });
    }

    res.json({ success: true, isActive });
  } catch (err: any) {
    console.error('Error updating customer status:', err);
    sendApiError(res, err);
  }
});

app.delete('/api/customers/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const [custRows]: any = await queryPool(
      'SELECT id, name, debt_balance FROM customers WHERE id = ? LIMIT 1',
      [id]
    );
    if (!custRows || custRows.length === 0) {
      return res.status(404).json({ error: 'Data pelanggan tidak ditemukan di database.' });
    }

    const customer = custRows[0];
    const debtBalance = Number(customer.debt_balance) || 0;

    if (debtBalance > 0) {
      return res.status(409).json({
        error: `Pelanggan Tidak Bisa diHapus karena masih memiliki saldo piutang sebesar Rp ${debtBalance.toLocaleString('id-ID')}. Harap lunasi saldo piutang hingga Rp 0 terlebih dahulu.`,
      });
    }

    const [result]: any = await queryPool('DELETE FROM customers WHERE id = ?', [id]);
    if (!result || result.affectedRows === 0) {
      return res.status(404).json({ error: 'Data pelanggan tidak ditemukan di database.' });
    }
    res.json({ success: true });
  } catch (err: any) {
    if (err?.code === 'ER_ROW_IS_REFERENCED_2' || err?.errno === 1451) {
      return res.status(409).json({
        error: 'Pelanggan tidak bisa dihapus permanen karena masih terhubung dengan riwayat transaksi di database. Gunakan opsi "Nonaktifkan Saja" agar riwayat tetap terjaga.',
      });
    }
    console.error('Error deleting customer:', err);
    sendApiError(res, err);
  }
});

// GET Suppliers
app.get('/api/suppliers', async (_req, res) => {
  try {
    const [rows]: any = await queryPool('SELECT * FROM suppliers ORDER BY name ASC');
    const suppliers = rows.map((r: any) => ({
      id: r.id,
      name: r.name,
      phone: r.phone || '-',
      address: r.address || '-',
      contactPerson: r.contact_person || '-',
      notes: r.notes || ''
    }));
    res.json(suppliers);
  } catch (err: any) {
    console.error('Error fetching suppliers:', err);
    sendApiError(res, err);
  }
});

// POST/PUT Supplier
app.post('/api/suppliers', async (req, res) => {
  try {
    const s = req.body;
    const id = s.id || `sup-${Date.now()}`;
    await queryPool(
      `INSERT INTO suppliers (id, name, phone, address, contact_person, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())
       ON DUPLICATE KEY UPDATE name = VALUES(name), phone = VALUES(phone), address = VALUES(address), contact_person = VALUES(contact_person), notes = VALUES(notes), updated_at = NOW()`,
      [id, s.name, s.phone || '-', s.address || '-', s.contactPerson || '-', s.notes || '']
    );
    res.json({ success: true, supplier: { ...s, id } });
  } catch (err: any) {
    console.error('Error saving supplier:', err);
    sendApiError(res, err);
  }
});

app.put('/api/suppliers/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const s = req.body;
    await queryPool(
      `UPDATE suppliers SET name = ?, phone = ?, address = ?, contact_person = ?, notes = ?, updated_at = NOW() WHERE id = ?`,
      [s.name, s.phone, s.address, s.contactPerson, s.notes, id]
    );
    res.json({ success: true, supplier: s });
  } catch (err: any) {
    console.error('Error updating supplier:', err);
    sendApiError(res, err);
  }
});

app.delete('/api/suppliers/:id', async (req, res) => {
  try {
    const { id } = req.params;
    await queryPool('DELETE FROM suppliers WHERE id = ?', [id]);
    res.json({ success: true });
  } catch (err: any) {
    console.error('Error deleting supplier:', err);
    sendApiError(res, err);
  }
});

// GET Sales Transactions with Items
app.get('/api/sales', async (_req, res) => {
  try {
    const [salesRows]: any = await queryPool('SELECT * FROM sale_transactions ORDER BY date DESC, created_at DESC');
    const [itemsRows]: any = await queryPool('SELECT * FROM sale_items ORDER BY id ASC');

    const itemsBySaleId: Record<string, any[]> = {};
    for (const item of itemsRows) {
      if (!itemsBySaleId[item.sale_id]) {
        itemsBySaleId[item.sale_id] = [];
      }
      itemsBySaleId[item.sale_id].push({
        productId: item.product_id,
        productSku: item.product_sku,
        productName: item.product_name,
        unit: item.unit,
        buyPrice: Number(item.buy_price) || 0,
        sellPrice: Number(item.sell_price) || 0,
        qty: Number(item.qty) || 0,
        discountPerUnit: Number(item.discount_per_unit) || 0,
        subtotal: Number(item.subtotal) || 0,
      });
    }

    const sales = salesRows.map((r: any) => ({
      id: r.id,
      invoiceNo: r.invoice_no,
      date: r.date ? (typeof r.date === 'string' ? r.date.slice(0, 10) : new Date(r.date).toISOString().slice(0, 10)) : new Date().toISOString().slice(0, 10),
      customerName: r.customer_name,
      customerId: r.customer_id || undefined,
      customerPhone: r.customer_phone || undefined,
      items: itemsBySaleId[r.id] || [],
      subtotal: Number(r.subtotal) || 0,
      discountTotal: Number(r.discount_total) || 0,
      tax: Number(r.tax) || 0,
      total: Number(r.total) || 0,
      paidAmount: Number(r.paid_amount) || 0,
      changeAmount: Number(r.change_amount) || 0,
      paymentMethod: r.payment_method,
      paymentStatus: r.payment_status,
      dueDate: r.due_date ? (typeof r.due_date === 'string' ? r.due_date.slice(0, 10) : new Date(r.due_date).toISOString().slice(0, 10)) : undefined,
      notes: r.notes || undefined,
      createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString()
    }));

    res.json(sales);
  } catch (err: any) {
    console.error('Error fetching sales:', err);
    sendApiError(res, err);
  }
});

// POST Sale Transaction (Core POS Checkout -> Live MySQL VPS)
app.post('/api/sales', async (req, res) => {
  const sale = req.body;
  if (!sale || !sale.invoiceNo || !sale.items || sale.items.length === 0) {
    return res.status(400).json({ error: 'Data transaksi penjualan tidak valid atau keranjang kosong' });
  }

  try {
    const createdSale = await withTransaction(async (conn) => {
      const saleId = sale.id || `sale-${Date.now()}`;
      const saleDate = sale.date || new Date().toISOString().slice(0, 10);

      // 1. Insert into sale_transactions
      await conn.query(
        `INSERT INTO sale_transactions 
         (id, invoice_no, date, customer_id, customer_name, customer_phone, subtotal, discount_total, tax, total, paid_amount, change_amount, payment_method, payment_status, due_date, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
        [
          saleId,
          sale.invoiceNo,
          saleDate,
          sale.customerId || null,
          sale.customerName || 'Pelanggan Umum',
          sale.customerPhone || null,
          sale.subtotal || 0,
          sale.discountTotal || 0,
          sale.tax || 0,
          sale.total || 0,
          sale.paidAmount || 0,
          sale.changeAmount || 0,
          sale.paymentMethod || 'Tunai',
          sale.paymentStatus || 'Lunas',
          sale.dueDate || null,
          sale.notes || null,
        ]
      );

      // 2. Insert items and update stock & stock_mutations
      for (const item of sale.items) {
        await conn.query(
          `INSERT INTO sale_items 
           (sale_id, product_id, product_sku, product_name, unit, buy_price, sell_price, qty, discount_per_unit, subtotal)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            saleId,
            item.productId,
            item.productSku || '',
            item.productName,
            item.unit,
            item.buyPrice || 0,
            item.sellPrice || 0,
            item.qty || 1,
            item.discountPerUnit || 0,
            item.subtotal || 0
          ]
        );

        // Fetch current stock
        const [prodRows]: any = await conn.query('SELECT id, name, unit, stock FROM products WHERE id = ? FOR UPDATE', [item.productId]);
        const currentStock = prodRows.length > 0 ? Number(prodRows[0].stock) : 0;
        const newStock = Math.max(0, currentStock - (item.qty || 1));

        // Deduct stock in products table
        await conn.query(
          'UPDATE products SET stock = ?, updated_at = NOW() WHERE id = ?',
          [newStock, item.productId]
        );

        // Insert into stock_mutations audit log
        const mutationId = `mut-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
        await conn.query(
          `INSERT INTO stock_mutations
           (id, date, product_id, product_name, unit, type, qty, stock_before, stock_after, reference_no, notes, created_at)
           VALUES (?, ?, ?, ?, ?, 'keluar', ?, ?, ?, ?, ?, NOW())`,
          [
            mutationId,
            saleDate,
            item.productId,
            item.productName,
            item.unit,
            item.qty || 1,
            currentStock,
            newStock,
            sale.invoiceNo,
            `Penjualan Kasir ke ${sale.customerName || 'Pelanggan'}`
          ]
        );
      }

      // 3. Update customer's debt balance if Tempo (Piutang)
      if (sale.paymentStatus === 'Piutang' && sale.customerId) {
        await conn.query(
          'UPDATE customers SET debt_balance = debt_balance + ?, updated_at = NOW() WHERE id = ?',
          [sale.total, sale.customerId]
        );
      }

      return {
        ...sale,
        id: saleId,
        date: saleDate,
        createdAt: new Date().toISOString()
      };
    });

    res.json({
      success: true,
      message: 'Transaksi penjualan berhasil disimpan ke MySQL database',
      sale: createdSale
    });
  } catch (err: any) {
    console.error('Transaction error on POST /api/sales:', err);
    sendApiError(res, err, 'Gagal menyimpan transaksi ke database MySQL');
  }
});

function sanitizeSpreadsheetCell(val: unknown): string {
  const s = String(val ?? '');
  if (/^[=+\-@\t\r]/.test(s)) {
    return `'${s}`;
  }
  return s;
}

function parseCsvText(rawText: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, '');
  const firstLine = text.split(/\r?\n/).find((l) => l.trim().length > 0) || '';

  // Auto-detect delimiter outside quotes (, vs ; vs \t)
  const counts: Record<string, number> = { ',': 0, ';': 0, '\t': 0 };
  let inQ = false;
  for (let i = 0; i < firstLine.length; i++) {
    const ch = firstLine[i];
    if (ch === '"') {
      inQ = !inQ;
    } else if (!inQ && (ch === ',' || ch === ';' || ch === '\t')) {
      counts[ch]++;
    }
  }
  let delimiter = ',';
  if (counts[';'] > counts[','] && counts[';'] >= counts['\t']) delimiter = ';';
  else if (counts['\t'] > counts[','] && counts['\t'] > counts[';']) delimiter = '\t';

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((c) => c.length > 0)) rows.push(row);
  }

  return rows;
}

function normalizeExcelCellValue(val: any): string {
  if (val === null || val === undefined) return '';
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const yyyy = val.getFullYear();
    const mm = String(val.getMonth() + 1).padStart(2, '0');
    const dd = String(val.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }
  if (typeof val === 'object') {
    if (Array.isArray(val.richText)) {
      return val.richText.map((part: any) => String(part?.text || '')).join('').trim();
    }
    if (val.result !== undefined) {
      return normalizeExcelCellValue(val.result);
    }
    if (val.text !== undefined) {
      return String(val.text).trim();
    }
  }
  return String(val).trim();
}

function detectMarketplaceColumns(headers: string[], fileName: string) {
  const normalized = headers.map((h) => h.toLowerCase().trim());

  const findHeader = (candidates: string[]): string => {
    for (const cand of candidates) {
      const exactIdx = normalized.findIndex((h) => h === cand);
      if (exactIdx !== -1) return headers[exactIdx];
    }
    for (const cand of candidates) {
      const partialIdx = normalized.findIndex((h) => h.includes(cand));
      if (partialIdx !== -1) return headers[partialIdx];
    }
    return '';
  };

  let detectedChannel: 'TikTok Shop' | 'Shopee' | 'Tokopedia' | 'Lazada' | 'Umum' = 'Umum';
  const joined = `${normalized.join(' | ')} ${fileName.toLowerCase()}`;
  if (
    joined.includes('tiktok') ||
    normalized.includes('seller sku') ||
    normalized.includes('sku unit original price') ||
    normalized.includes('sku subtotal after discount')
  ) {
    detectedChannel = 'TikTok Shop';
  } else if (
    joined.includes('shopee') ||
    normalized.includes('nomor referensi sku') ||
    normalized.includes('sku induk') ||
    normalized.includes('no. pesanan')
  ) {
    detectedChannel = 'Shopee';
  } else if (joined.includes('tokopedia')) {
    detectedChannel = 'Tokopedia';
  } else if (joined.includes('lazada')) {
    detectedChannel = 'Lazada';
  }

  return {
    detectedChannel,
    suggestedMapping: {
      channel: findHeader(['channel', 'marketplace', 'sumber', 'platform', 'toko']),
      orderNo: findHeader([
        'no. pesanan',
        'order id',
        'id pesanan',
        'no pesanan',
        'nomor pesanan',
        'order_id',
        'invoice',
      ]),
      date: findHeader([
        'tanggal (yyyy-mm-dd)',
        'tanggal pesanan',
        'waktu pesanan dibuat',
        'created time',
        'paid time',
        'tanggal pembayaran',
        'waktu pembayaran dilakukan',
        'order date',
        'tanggal',
        'date',
      ]),
      status: findHeader([
        'status pesanan',
        'order status',
        'status order',
        'status',
      ]),
      sku: findHeader([
        'sku produk',
        'seller sku',
        'nomor referensi sku',
        'sku reference no.',
        'sku reference',
        'sku penjual',
        'variasi sku',
        'sku induk',
        'parent sku',
        'sku',
      ]),
      productName: findHeader([
        'nama produk',
        'product name',
        'nama barang',
        'variation',
        'nama variasi',
      ]),
      qty: findHeader(['qty', 'quantity', 'jumlah', 'jumlah produk']),
      unitPrice: findHeader([
        'harga satuan',
        'harga setelah diskon',
        'sku unit original price',
        'harga produk',
        'harga awal',
        'deal price',
        'price',
        'harga',
      ]),
      subtotal: findHeader([
        'sku subtotal after discount',
        'total harga produk',
        'subtotal',
        'total harga',
        'order amount',
      ]),
      discountPerUnit: findHeader([
        'diskon per item',
        'diskon',
        'discount',
        'potongan',
      ]),
      buyerName: findHeader([
        'nama pembeli',
        'nama penerima',
        'recipient',
        'buyer username',
        'username (pembeli)',
        'pembeli',
      ]),
      buyerPhone: findHeader([
        'no. hp',
        'phone #',
        'no. telepon',
        'telepon',
        'phone',
        'hp',
      ]),
      notes: findHeader([
        'catatan',
        'catatan dari pembeli',
        'buyer message',
        'note',
        'notes',
        'opsi pengiriman',
        'kurir',
      ]),
    },
  };
}

// GET Download Template Import Order Marketplace (Excel .xlsx or CSV)
app.get('/api/sales/marketplace-template', async (req, res) => {
  try {
    const format = String(req.query.format || 'xlsx').toLowerCase() === 'csv' ? 'csv' : 'xlsx';
    const [prodRows]: any = await queryPool(
      'SELECT sku, name, unit, sell_price, stock FROM products ORDER BY name ASC LIMIT 200'
    );

    const sampleProducts =
      prodRows && prodRows.length > 0
        ? prodRows.slice(0, 3)
        : [
            { sku: 'TAS-1001', name: 'Kain Cordura 1000D Hitam', unit: 'Yard', sell_price: 35000, stock: 50 },
            { sku: 'TAS-1002', name: 'Resleting YKK No.5', unit: 'Meter', sell_price: 12000, stock: 100 },
          ];

    const todayStr = new Date().toISOString().slice(0, 10);
    const sampleRows = [
      {
        channel: 'TikTok Shop',
        orderNo: 'TT-5791002201',
        date: todayStr,
        status: 'Selesai',
        sku: sampleProducts[0].sku,
        productName: sampleProducts[0].name,
        qty: 2,
        unitPrice: Number(sampleProducts[0].sell_price) || 35000,
        discountPerUnit: 0,
        buyerName: 'Pembeli TikTok 1',
        buyerPhone: '081200001111',
        notes: 'Contoh order TikTok Shop',
      },
      {
        channel: 'Shopee',
        orderNo: 'SHP-241210ABC1',
        date: todayStr,
        status: 'Perlu Dikirim',
        sku: (sampleProducts[1] || sampleProducts[0]).sku,
        productName: (sampleProducts[1] || sampleProducts[0]).name,
        qty: 3,
        unitPrice: Number((sampleProducts[1] || sampleProducts[0]).sell_price) || 12000,
        discountPerUnit: 0,
        buyerName: 'Pembeli Shopee 1',
        buyerPhone: '081300002222',
        notes: 'Contoh order Shopee',
      },
    ];

    if (format === 'csv') {
      const headers = [
        'Channel',
        'No. Pesanan',
        'Tanggal (YYYY-MM-DD)',
        'Status Pesanan',
        'SKU Produk',
        'Nama Produk',
        'Qty',
        'Harga Satuan',
        'Diskon per Item',
        'Nama Pembeli',
        'No. HP',
        'Catatan',
      ];
      const csvEscape = (v: unknown) => {
        const s = sanitizeSpreadsheetCell(v).replace(/"/g, '""');
        return `"${s}"`;
      };
      const lines = [
        headers.map(csvEscape).join(','),
        ...sampleRows.map((r) =>
          [
            r.channel,
            r.orderNo,
            r.date,
            r.status,
            r.sku,
            r.productName,
            r.qty,
            r.unitPrice,
            r.discountPerUnit,
            r.buyerName,
            r.buyerPhone,
            r.notes,
          ]
            .map(csvEscape)
            .join(',')
        ),
      ];
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="template_import_order_marketplace.csv"'
      );
      return res.send('\uFEFF' + lines.join('\r\n'));
    }

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Toko Bahan Tas';
    workbook.created = new Date();

    const sheet = workbook.addWorksheet('Template Order');
    sheet.columns = [
      { header: 'Channel', key: 'channel', width: 16 },
      { header: 'No. Pesanan', key: 'orderNo', width: 22 },
      { header: 'Tanggal (YYYY-MM-DD)', key: 'date', width: 20 },
      { header: 'Status Pesanan', key: 'status', width: 16 },
      { header: 'SKU Produk', key: 'sku', width: 18 },
      { header: 'Nama Produk', key: 'productName', width: 34 },
      { header: 'Qty', key: 'qty', width: 10 },
      { header: 'Harga Satuan', key: 'unitPrice', width: 16 },
      { header: 'Diskon per Item', key: 'discountPerUnit', width: 16 },
      { header: 'Nama Pembeli', key: 'buyerName', width: 22 },
      { header: 'No. HP', key: 'buyerPhone', width: 16 },
      { header: 'Catatan', key: 'notes', width: 26 },
    ];

    const headerRow = sheet.getRow(1);
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    headerRow.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF0F766E' },
    };
    headerRow.alignment = { vertical: 'middle' };

    for (const r of sampleRows) {
      sheet.addRow({
        ...r,
        channel: sanitizeSpreadsheetCell(r.channel),
        orderNo: sanitizeSpreadsheetCell(r.orderNo),
        sku: sanitizeSpreadsheetCell(r.sku),
        productName: sanitizeSpreadsheetCell(r.productName),
        buyerName: sanitizeSpreadsheetCell(r.buyerName),
        notes: sanitizeSpreadsheetCell(r.notes),
      });
    }

    // Sheet 2: Active Warehouse SKU Reference
    const skuSheet = workbook.addWorksheet('Daftar SKU Gudang');
    skuSheet.columns = [
      { header: 'SKU Produk', key: 'sku', width: 20 },
      { header: 'Nama Bahan / Barang', key: 'name', width: 40 },
      { header: 'Satuan', key: 'unit', width: 12 },
      { header: 'Stok Gudang', key: 'stock', width: 14 },
      { header: 'Harga Jual', key: 'sellPrice', width: 16 },
    ];
    const skuHeader = skuSheet.getRow(1);
    skuHeader.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    skuHeader.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1E293B' },
    };
    for (const p of prodRows || []) {
      skuSheet.addRow({
        sku: sanitizeSpreadsheetCell(p.sku),
        name: sanitizeSpreadsheetCell(p.name),
        unit: sanitizeSpreadsheetCell(p.unit),
        stock: Number(p.stock) || 0,
        sellPrice: Number(p.sell_price) || 0,
      });
    }

    const buffer = await workbook.xlsx.writeBuffer();
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="template_import_order_marketplace.xlsx"'
    );
    res.send(Buffer.from(buffer));
  } catch (err: any) {
    console.error('Error creating marketplace template:', err);
    sendApiError(res, err, 'Gagal membuat file template order marketplace');
  }
});

// POST Parse Uploaded Marketplace Excel (.xlsx) or CSV (.csv) File
app.post('/api/sales/parse-marketplace-file', async (req, res) => {
  try {
    const fileName = String(req.body?.fileName || '').trim();
    const fileBase64 = String(req.body?.fileBase64 || '').trim();

    if (!fileName || !fileBase64) {
      return res.status(400).json({ error: 'File order marketplace wajib dipilih.' });
    }

    const ext = path.extname(fileName).toLowerCase();
    if (ext === '.xls') {
      return res.status(400).json({
        error:
          'Format lama (.xls) belum didukung langsung. Silakan simpan ulang di Excel sebagai .xlsx atau .csv lalu unggah kembali.',
      });
    }
    if (ext !== '.xlsx' && ext !== '.csv' && ext !== '.txt') {
      return res.status(400).json({
        error: 'Format file tidak didukung. Gunakan file .xlsx atau .csv hasil ekspor Seller Center.',
      });
    }

    const cleanBase64 = fileBase64.includes(',') ? fileBase64.split(',').pop() || '' : fileBase64;
    const buffer = Buffer.from(cleanBase64, 'base64');
    if (!buffer || buffer.length === 0) {
      return res.status(400).json({ error: 'Isi file kosong atau tidak dapat dibaca.' });
    }
    if (buffer.length > 10 * 1024 * 1024) {
      return res.status(400).json({ error: 'Ukuran file maksimal 10 MB.' });
    }

    let rawGrid: string[][] = [];
    let sheetName = 'CSV';

    if (ext === '.csv' || ext === '.txt') {
      const text = buffer.toString('utf8');
      rawGrid = parseCsvText(text);
    } else {
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(buffer as any);
      const targetSheet =
        workbook.worksheets.find(
          (ws) =>
            ws.rowCount > 0 &&
            !ws.name.toLowerCase().includes('daftar sku') &&
            !ws.name.toLowerCase().includes('panduan')
        ) || workbook.worksheets[0];

      if (!targetSheet) {
        return res.status(400).json({ error: 'File Excel tidak memiliki worksheet yang dapat dibaca.' });
      }
      sheetName = targetSheet.name;

      targetSheet.eachRow({ includeEmpty: false }, (excelRow) => {
        const vals: string[] = [];
        const colCount = Math.max(excelRow.cellCount, targetSheet.columnCount);
        for (let c = 1; c <= colCount; c++) {
          vals.push(normalizeExcelCellValue(excelRow.getCell(c).value));
        }
        if (vals.some((v) => v.length > 0)) {
          rawGrid.push(vals);
        }
      });
    }

    if (rawGrid.length < 2) {
      return res.status(400).json({
        error: 'File tidak memiliki baris data transaksi (minimal harus ada baris judul kolom dan 1 baris order).',
      });
    }

    // Find actual header row (handles Shopee/TikTok exports that sometimes have title rows)
    let headerIdx = 0;
    const headerKeywords = [
      'order id',
      'no. pesanan',
      'id pesanan',
      'seller sku',
      'nomor referensi sku',
      'sku produk',
      'nama produk',
      'product name',
      'quantity',
      'qty',
      'jumlah',
    ];
    for (let i = 0; i < Math.min(rawGrid.length, 6); i++) {
      const rowLower = rawGrid[i].map((c) => c.toLowerCase());
      const score = rowLower.filter((c) => headerKeywords.some((kw) => c === kw || c.includes(kw))).length;
      if (score >= 2) {
        headerIdx = i;
        break;
      }
    }

    const rawHeaders = rawGrid[headerIdx];
    const usedHeaders = new Map<string, number>();
    const headers: string[] = rawHeaders.map((h, idx) => {
      const base = h.trim() || `Kolom_${idx + 1}`;
      const count = usedHeaders.get(base) || 0;
      usedHeaders.set(base, count + 1);
      return count > 0 ? `${base} (${count + 1})` : base;
    });

    // Skip TikTok Shop description sub-header row if present right beneath header row
    let dataStartIdx = headerIdx + 1;
    if (dataStartIdx < rawGrid.length) {
      const secondRowJoined = rawGrid[dataStartIdx].join(' ').toLowerCase();
      if (
        secondRowJoined.includes('platform unique order id') ||
        secondRowJoined.includes('sku id assigned by seller') ||
        secondRowJoined.includes('panduan kolom')
      ) {
        dataStartIdx++;
      }
    }

    const maxRows = 2000;
    const slicedRows = rawGrid.slice(dataStartIdx, dataStartIdx + maxRows);
    const rows: Record<string, string>[] = slicedRows
      .filter((r) => r.some((cell) => cell.length > 0))
      .map((r) => {
        const obj: Record<string, string> = {};
        headers.forEach((h, idx) => {
          obj[h] = r[idx] ?? '';
        });
        return obj;
      });

    if (rows.length === 0) {
      return res.status(400).json({ error: 'Tidak ada baris order yang ditemukan di dalam file.' });
    }

    const { detectedChannel, suggestedMapping } = detectMarketplaceColumns(headers, fileName);

    res.json({
      success: true,
      fileName,
      sheetName,
      detectedChannel,
      headers,
      rows,
      totalRows: rows.length,
      truncated: rawGrid.length - dataStartIdx > maxRows,
      suggestedMapping,
    });
  } catch (err: any) {
    console.error('Error parsing marketplace file:', err);
    sendApiError(res, err, 'Gagal membaca file Excel/CSV order marketplace');
  }
});

// POST Import Batch Marketplace Orders Atomically into MySQL & Deduct Warehouse Stock
app.post('/api/sales/import-marketplace', async (req, res) => {
  const ordersInput = Array.isArray(req.body?.orders) ? req.body.orders : [];
  const allowInsufficientStock = Boolean(req.body?.allowInsufficientStock);

  if (ordersInput.length === 0) {
    return res.status(400).json({ error: 'Tidak ada pesanan yang dipilih untuk diimpor.' });
  }
  if (ordersInput.length > 500) {
    return res.status(400).json({ error: 'Maksimal 500 pesanan per sekali impor.' });
  }

  try {
    const result = await withTransaction(async (conn) => {
      const importedSales: any[] = [];
      const skippedDuplicates: Array<{ invoiceNo: string; orderNo: string }> = [];
      const failedOrders: Array<{ invoiceNo: string; orderNo: string; reason: string }> = [];

      for (let i = 0; i < ordersInput.length; i++) {
        const ord = ordersInput[i] || {};
        const channel = String(ord.channel || 'Marketplace').trim().slice(0, 40) || 'Marketplace';
        const orderNo = String(ord.orderNo || '').trim();
        const invoiceNo = String(ord.invoiceNo || orderNo || '').trim().slice(0, 50);
        const rawDate = String(ord.date || '').trim();
        const saleDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
          ? rawDate
          : new Date().toISOString().slice(0, 10);
        const customerName = String(ord.customerName || `Pelanggan ${channel}`)
          .trim()
          .slice(0, 150);
        const customerPhone = String(ord.customerPhone || '').trim().slice(0, 30) || null;
        const rawNotes = String(ord.notes || '').trim();
        const items = Array.isArray(ord.items) ? ord.items : [];

        if (!invoiceNo) {
          failedOrders.push({
            invoiceNo: '-',
            orderNo: orderNo || `Baris #${i + 1}`,
            reason: 'Nomor pesanan / invoice kosong.',
          });
          continue;
        }

        if (items.length === 0) {
          failedOrders.push({
            invoiceNo,
            orderNo: orderNo || invoiceNo,
            reason: 'Pesanan tidak memiliki item produk yang valid.',
          });
          continue;
        }

        const [dupRows]: any = await conn.query(
          'SELECT id FROM sale_transactions WHERE invoice_no = ? LIMIT 1',
          [invoiceNo]
        );
        if (dupRows.length > 0) {
          skippedDuplicates.push({ invoiceNo, orderNo: orderNo || invoiceNo });
          continue;
        }

        const savepointName = `sp_mp_${i}`;
        await conn.query(`SAVEPOINT ${savepointName}`);

        try {
          const saleId = `sale-mp-${Date.now()}-${i}-${Math.random().toString(36).substring(2, 6)}`;
          const resolvedItems: any[] = [];
          let subtotal = 0;
          let discountTotal = 0;

          for (const reqItem of items) {
            const productId = String(reqItem?.productId || '').trim();
            const qty = Math.round(Number(reqItem?.qty) || 0);
            if (!productId || qty <= 0) {
              throw new Error('Item produk tidak valid atau Qty <= 0.');
            }

            const [prodRows]: any = await conn.query(
              'SELECT id, sku, name, unit, buy_price, sell_price, stock FROM products WHERE id = ? FOR UPDATE',
              [productId]
            );
            if (!prodRows || prodRows.length === 0) {
              throw new Error(`Produk ID "${productId}" tidak ditemukan di Master Barang.`);
            }

            const prod = prodRows[0];
            const currentStock = Number(prod.stock) || 0;
            if (!allowInsufficientStock && currentStock < qty) {
              throw new Error(
                `Stok "${prod.name}" tidak cukup (gudang: ${currentStock} ${prod.unit}, order: ${qty}).`
              );
            }

            const newStock = Math.max(0, currentStock - qty);
            const unitSellPrice =
              reqItem?.sellPrice !== undefined && Number(reqItem.sellPrice) > 0
                ? Number(reqItem.sellPrice)
                : Number(prod.sell_price) || 0;
            const discountPerUnit = Math.max(0, Number(reqItem?.discountPerUnit) || 0);
            const lineSubtotal = unitSellPrice * qty;
            const lineDiscount = discountPerUnit * qty;

            subtotal += lineSubtotal;
            discountTotal += lineDiscount;

            resolvedItems.push({
              productId: prod.id,
              productSku: prod.sku,
              productName: prod.name,
              unit: prod.unit,
              buyPrice: Number(prod.buy_price) || 0,
              sellPrice: unitSellPrice,
              qty,
              discountPerUnit,
              subtotal: lineSubtotal,
              stockBefore: currentStock,
              stockAfter: newStock,
            });
          }

          const total = Math.max(0, subtotal - discountTotal);
          const mergedNotes = [
            `[Import ${channel}] Order: ${orderNo || invoiceNo}`,
            rawNotes || null,
          ]
            .filter(Boolean)
            .join(' | ');

          await conn.query(
            `INSERT INTO sale_transactions
             (id, invoice_no, date, customer_id, customer_name, customer_phone, subtotal, discount_total, tax, total, paid_amount, change_amount, payment_method, payment_status, due_date, notes, created_at)
             VALUES (?, ?, ?, NULL, ?, ?, ?, ?, 0, ?, ?, 0, 'Transfer Bank', 'Lunas', NULL, ?, NOW())`,
            [
              saleId,
              invoiceNo,
              saleDate,
              customerName,
              customerPhone,
              subtotal,
              discountTotal,
              total,
              total,
              mergedNotes,
            ]
          );

          for (const item of resolvedItems) {
            await conn.query(
              `INSERT INTO sale_items
               (sale_id, product_id, product_sku, product_name, unit, buy_price, sell_price, qty, discount_per_unit, subtotal)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                saleId,
                item.productId,
                item.productSku,
                item.productName,
                item.unit,
                item.buyPrice,
                item.sellPrice,
                item.qty,
                item.discountPerUnit,
                item.subtotal,
              ]
            );

            await conn.query(
              'UPDATE products SET stock = ?, updated_at = NOW() WHERE id = ?',
              [item.stockAfter, item.productId]
            );

            const mutationId = `mut-mp-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
            await conn.query(
              `INSERT INTO stock_mutations
               (id, date, product_id, product_name, unit, type, qty, stock_before, stock_after, reference_no, notes, created_at)
               VALUES (?, ?, ?, ?, ?, 'keluar', ?, ?, ?, ?, ?, NOW())`,
              [
                mutationId,
                saleDate,
                item.productId,
                item.productName,
                item.unit,
                item.qty,
                item.stockBefore,
                item.stockAfter,
                invoiceNo,
                `Import ${channel} (${orderNo || invoiceNo}) - ${customerName}`,
              ]
            );
          }

          await conn.query(`RELEASE SAVEPOINT ${savepointName}`);

          importedSales.push({
            id: saleId,
            invoiceNo,
            date: saleDate,
            customerName,
            customerPhone: customerPhone || undefined,
            items: resolvedItems.map((it) => ({
              productId: it.productId,
              productSku: it.productSku,
              productName: it.productName,
              unit: it.unit,
              buyPrice: it.buyPrice,
              sellPrice: it.sellPrice,
              qty: it.qty,
              discountPerUnit: it.discountPerUnit,
              subtotal: it.subtotal,
            })),
            subtotal,
            discountTotal,
            tax: 0,
            total,
            paidAmount: total,
            changeAmount: 0,
            paymentMethod: 'Transfer Bank',
            paymentStatus: 'Lunas',
            notes: mergedNotes,
            createdAt: new Date().toISOString(),
          });
        } catch (orderErr: any) {
          await conn.query(`ROLLBACK TO SAVEPOINT ${savepointName}`);
          await conn.query(`RELEASE SAVEPOINT ${savepointName}`);
          failedOrders.push({
            invoiceNo,
            orderNo: orderNo || invoiceNo,
            reason: orderErr?.message || 'Gagal memproses pesanan.',
          });
        }
      }

      return {
        success: true,
        importedCount: importedSales.length,
        skippedDuplicates,
        failedOrders,
        importedSales,
      };
    });

    res.json(result);
  } catch (err: any) {
    console.error('Error importing marketplace orders:', err);
    sendApiError(res, err, 'Gagal mengimpor order marketplace ke MySQL');
  }
});

// PATCH Mark Piutang Lunas
app.patch('/api/sales/:id/lunas', async (req, res) => {
  const { id } = req.params;
  try {
    const result = await withTransaction(async (conn) => {
      const [saleRows]: any = await conn.query('SELECT * FROM sale_transactions WHERE id = ? FOR UPDATE', [id]);
      if (saleRows.length === 0) {
        throw new HttpError(404, 'Nota transaksi tidak ditemukan');
      }

      const sale = saleRows[0];
      if (sale.payment_status === 'Lunas') {
        return { success: true, message: 'Nota sudah lunas sebelumnya' };
      }

      await conn.query(
        "UPDATE sale_transactions SET payment_status = 'Lunas', paid_amount = total WHERE id = ?",
        [id]
      );

      if (sale.customer_id) {
        await conn.query(
          'UPDATE customers SET debt_balance = GREATEST(0, debt_balance - ?), updated_at = NOW() WHERE id = ?',
          [sale.total, sale.customer_id]
        );
      }

      return { success: true, message: 'Status piutang berhasil diubah menjadi Lunas' };
    });

    res.json(result);
  } catch (err: any) {
    console.error('Error updating sale status:', err);
    sendApiError(res, err, 'Gagal mengubah status piutang');
  }
});

// GET Stock Mutations
app.get('/api/mutations', async (_req, res) => {
  try {
    const [rows]: any = await queryPool('SELECT * FROM stock_mutations ORDER BY date DESC, created_at DESC LIMIT 200');
    const mutations = rows.map((r: any) => ({
      id: r.id,
      date: r.date ? (typeof r.date === 'string' ? r.date.slice(0, 10) : new Date(r.date).toISOString().slice(0, 10)) : new Date().toISOString().slice(0, 10),
      productId: r.product_id,
      productName: r.product_name,
      unit: r.unit,
      type: r.type,
      qty: Number(r.qty) || 0,
      stockBefore: Number(r.stock_before) || 0,
      stockAfter: Number(r.stock_after) || 0,
      referenceNo: r.reference_no,
      notes: r.notes || '',
      createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString()
    }));
    res.json(mutations);
  } catch (err: any) {
    console.error('Error fetching mutations:', err);
    sendApiError(res, err);
  }
});

// POST Stock Opname (Update product stock & record mutation atomically in MySQL)
app.post('/api/stock-opname', async (req, res) => {
  const { productId, physicalStock, reason, notes } = req.body || {};

  if (!productId || typeof productId !== 'string') {
    return res.status(400).json({ error: 'ID barang tidak valid' });
  }

  const parsedStock = Number(physicalStock);
  if (physicalStock === '' || physicalStock === null || physicalStock === undefined || !Number.isFinite(parsedStock) || parsedStock < 0) {
    return res.status(400).json({ error: 'Jumlah stok fisik harus berupa angka 0 atau lebih' });
  }

  const targetStock = Math.max(0, Math.round(parsedStock));

  try {
    const result = await withTransaction(async (conn) => {
      const [prodRows]: any = await conn.query(
        'SELECT id, name, unit, stock FROM products WHERE id = ? FOR UPDATE',
        [productId]
      );

      if (prodRows.length === 0) {
        throw new HttpError(404, 'Material tidak ditemukan di database MySQL');
      }

      const prod = prodRows[0];
      const stockBefore = Number(prod.stock) || 0;
      const stockAfter = targetStock;
      const diff = stockAfter - stockBefore;

      if (diff === 0) {
        return {
          success: true,
          unchanged: true,
          productId,
          stockBefore,
          stockAfter,
          mutation: null,
        };
      }

      await conn.query(
        'UPDATE products SET stock = ?, updated_at = NOW() WHERE id = ?',
        [stockAfter, productId]
      );

      const todayStr = new Date().toISOString().slice(0, 10);
      const mutId = `mut-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
      const referenceNo = `OPN-${Date.now().toString().slice(-6)}`;
      const baseReason = (typeof reason === 'string' && reason.trim()) ? reason.trim() : 'Stock Opname Rutin';
      const extraNotes = (typeof notes === 'string' && notes.trim()) ? ` - ${notes.trim()}` : '';
      const finalNotes = `${baseReason}${extraNotes} (Selisih: ${diff > 0 ? '+' : ''}${diff} ${prod.unit})`;

      await conn.query(
        `INSERT INTO stock_mutations
         (id, date, product_id, product_name, unit, type, qty, stock_before, stock_after, reference_no, notes, created_at)
         VALUES (?, ?, ?, ?, ?, 'penyesuaian', ?, ?, ?, ?, ?, NOW())`,
        [
          mutId,
          todayStr,
          productId,
          prod.name,
          prod.unit,
          Math.abs(diff),
          stockBefore,
          stockAfter,
          referenceNo,
          finalNotes,
        ]
      );

      return {
        success: true,
        unchanged: false,
        productId,
        stockBefore,
        stockAfter,
        mutation: {
          id: mutId,
          date: todayStr,
          productId,
          productName: prod.name,
          unit: prod.unit,
          type: 'penyesuaian' as const,
          qty: Math.abs(diff),
          stockBefore,
          stockAfter,
          referenceNo,
          notes: finalNotes,
          createdAt: new Date().toISOString(),
        },
      };
    });

    res.json(result);
  } catch (err: any) {
    console.error('Error saving stock opname:', err);
    sendApiError(res, err, 'Gagal menyimpan hasil Stock Opname ke MySQL');
  }
});

// POST Batch Stock Opname (Massal / Awal Tahun -> Atomic update products + stock_mutations)
app.post('/api/stock-opname/batch', async (req, res) => {
  const { date, referenceNo, reason, notes, items } = req.body || {};

  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Daftar barang stock opname tidak boleh kosong' });
  }

  const resolvedDate =
    typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date.trim())
      ? date.trim()
      : new Date().toISOString().slice(0, 10);

  const resolvedRefNo =
    typeof referenceNo === 'string' && referenceNo.trim()
      ? referenceNo.trim().slice(0, 50)
      : `OPN-${resolvedDate.replace(/-/g, '')}-${Date.now().toString().slice(-4)}`;

  const baseReason =
    typeof reason === 'string' && reason.trim()
      ? reason.trim()
      : 'Stock Opname Massal';

  const globalNotes =
    typeof notes === 'string' && notes.trim()
      ? notes.trim()
      : '';

  // Deduplicate and validate items
  const normalizedMap = new Map<string, { productId: string; physicalStock: number; itemNotes: string }>();
  for (const raw of items) {
    if (!raw || typeof raw.productId !== 'string' || !raw.productId.trim()) {
      return res.status(400).json({ error: 'Terdapat ID barang yang tidak valid pada daftar opname' });
    }
    const parsedStock = Number(raw.physicalStock);
    if (
      raw.physicalStock === '' ||
      raw.physicalStock === null ||
      raw.physicalStock === undefined ||
      !Number.isFinite(parsedStock) ||
      parsedStock < 0
    ) {
      return res.status(400).json({ error: 'Jumlah stok fisik setiap barang harus berupa angka 0 atau lebih' });
    }
    normalizedMap.set(raw.productId.trim(), {
      productId: raw.productId.trim(),
      physicalStock: Math.max(0, Math.round(parsedStock)),
      itemNotes: typeof raw.itemNotes === 'string' ? raw.itemNotes.trim() : '',
    });
  }

  const normalizedItems = Array.from(normalizedMap.values());

  try {
    const result = await withTransaction(async (conn) => {
      const updatedProducts: Array<{
        productId: string;
        productName: string;
        unit: string;
        stockBefore: number;
        stockAfter: number;
        diff: number;
        buyPrice: number;
        diffValue: number;
      }> = [];
      const createdMutations: any[] = [];
      let unchangedCount = 0;
      const nowIso = new Date().toISOString();

      for (let i = 0; i < normalizedItems.length; i++) {
        const entry = normalizedItems[i];
        const [prodRows]: any = await conn.query(
          'SELECT id, name, unit, stock, buy_price FROM products WHERE id = ? FOR UPDATE',
          [entry.productId]
        );

        if (prodRows.length === 0) {
          throw new HttpError(404, `Material dengan ID "${entry.productId}" tidak ditemukan di database MySQL`);
        }

        const prod = prodRows[0];
        const stockBefore = Number(prod.stock) || 0;
        const stockAfter = entry.physicalStock;
        const diff = stockAfter - stockBefore;
        const buyPrice = Number(prod.buy_price) || 0;

        if (diff === 0) {
          unchangedCount++;
          continue;
        }

        await conn.query(
          'UPDATE products SET stock = ?, updated_at = NOW() WHERE id = ?',
          [stockAfter, entry.productId]
        );

        const mutId = `mut-${Date.now()}-${i}-${Math.random().toString(36).substring(2, 6)}`;
        const remarkParts = [baseReason];
        if (globalNotes) remarkParts.push(globalNotes);
        if (entry.itemNotes) remarkParts.push(entry.itemNotes);
        const finalNotes = `${remarkParts.join(' - ')} (Selisih: ${diff > 0 ? '+' : ''}${diff} ${prod.unit})`;

        await conn.query(
          `INSERT INTO stock_mutations
           (id, date, product_id, product_name, unit, type, qty, stock_before, stock_after, reference_no, notes, created_at)
           VALUES (?, ?, ?, ?, ?, 'penyesuaian', ?, ?, ?, ?, ?, NOW())`,
          [
            mutId,
            resolvedDate,
            entry.productId,
            prod.name,
            prod.unit,
            Math.abs(diff),
            stockBefore,
            stockAfter,
            resolvedRefNo,
            finalNotes,
          ]
        );

        updatedProducts.push({
          productId: entry.productId,
          productName: prod.name,
          unit: prod.unit,
          stockBefore,
          stockAfter,
          diff,
          buyPrice,
          diffValue: diff * buyPrice,
        });

        createdMutations.push({
          id: mutId,
          date: resolvedDate,
          productId: entry.productId,
          productName: prod.name,
          unit: prod.unit,
          type: 'penyesuaian' as const,
          qty: Math.abs(diff),
          stockBefore,
          stockAfter,
          referenceNo: resolvedRefNo,
          notes: finalNotes,
          createdAt: nowIso,
        });
      }

      return {
        success: true,
        referenceNo: resolvedRefNo,
        date: resolvedDate,
        reason: baseReason,
        notes: globalNotes,
        updatedCount: updatedProducts.length,
        unchangedCount,
        updatedProducts,
        mutations: createdMutations,
      };
    });

    res.json(result);
  } catch (err: any) {
    console.error('Error saving batch stock opname:', err);
    sendApiError(res, err, 'Gagal menyimpan Stock Opname Massal ke MySQL');
  }
});

const CANCEL_META_PREFIX = '[[CANCEL_META:';
const CANCEL_META_SUFFIX = ']]';
const PAY_META_PREFIX = '[[PAY_META:';
const PAY_META_SUFFIX = ']]';

interface PurchasePaymentMeta {
  dueDate?: string;
  payments?: Array<{
    id: string;
    paidAt: string;
    amount: number;
    method: string;
    referenceNo?: string;
    notes?: string;
    createdAt: string;
  }>;
}

function extractMetaBlock(
  raw: string,
  prefix: string,
  suffix: string
): { remaining: string; jsonStr: string | null } {
  const startIdx = raw.indexOf(prefix);
  if (startIdx === -1) return { remaining: raw, jsonStr: null };
  const endIdx = raw.indexOf(suffix, startIdx + prefix.length);
  if (endIdx === -1) return { remaining: raw, jsonStr: null };
  const jsonStr = raw.slice(startIdx + prefix.length, endIdx);
  const remaining = (raw.slice(0, startIdx) + raw.slice(endIdx + suffix.length)).trim();
  return { remaining, jsonStr };
}

function parsePurchaseNotes(rawNotes: string | null | undefined): {
  cleanNotes: string | undefined;
  cancellations: any[];
  dueDate: string | undefined;
  payments: NonNullable<PurchasePaymentMeta['payments']>;
} {
  if (!rawNotes) {
    return { cleanNotes: undefined, cancellations: [], dueDate: undefined, payments: [] };
  }

  let working = rawNotes;
  let cancellations: any[] = [];
  let dueDate: string | undefined;
  let payments: NonNullable<PurchasePaymentMeta['payments']> = [];

  const cancelExtracted = extractMetaBlock(working, CANCEL_META_PREFIX, CANCEL_META_SUFFIX);
  if (cancelExtracted.jsonStr !== null) {
    try {
      const parsed = JSON.parse(cancelExtracted.jsonStr);
      cancellations = Array.isArray(parsed) ? parsed : [];
      working = cancelExtracted.remaining;
    } catch {
      // ignore malformed meta
    }
  }

  const payExtracted = extractMetaBlock(working, PAY_META_PREFIX, PAY_META_SUFFIX);
  if (payExtracted.jsonStr !== null) {
    try {
      const parsed = JSON.parse(payExtracted.jsonStr);
      if (parsed && typeof parsed === 'object') {
        if (typeof parsed.dueDate === 'string' && parsed.dueDate.trim()) {
          dueDate = parsed.dueDate.trim().slice(0, 10);
        }
        if (Array.isArray(parsed.payments)) {
          payments = parsed.payments;
        }
      }
      working = payExtracted.remaining;
    } catch {
      // ignore malformed meta
    }
  }

  return {
    cleanNotes: working.trim() || undefined,
    cancellations,
    dueDate,
    payments,
  };
}

function serializePurchaseNotes(
  cleanNotes: string | undefined,
  cancellations: any[],
  paymentMeta?: PurchasePaymentMeta
): string | null {
  const parts: string[] = [];
  const base = (cleanNotes || '').trim();
  if (base) parts.push(base);

  if (cancellations && cancellations.length > 0) {
    parts.push(`${CANCEL_META_PREFIX}${JSON.stringify(cancellations)}${CANCEL_META_SUFFIX}`);
  }

  const cleanDue = paymentMeta?.dueDate?.trim() || undefined;
  const cleanPayments = Array.isArray(paymentMeta?.payments) ? paymentMeta.payments : [];
  if (cleanDue || cleanPayments.length > 0) {
    const payload: PurchasePaymentMeta = {};
    if (cleanDue) payload.dueDate = cleanDue;
    if (cleanPayments.length > 0) payload.payments = cleanPayments;
    parts.push(`${PAY_META_PREFIX}${JSON.stringify(payload)}${PAY_META_SUFFIX}`);
  }

  return parts.length > 0 ? parts.join('\n') : null;
}

function computePurchasePaidAmount(
  paymentStatus: string,
  total: number,
  payments: NonNullable<PurchasePaymentMeta['payments']>
): number {
  if (payments.length > 0) {
    return payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  }
  return paymentStatus === 'Lunas' ? total : 0;
}

function mapPurchaseRow(r: any, items: any[]) {
  const { cleanNotes, cancellations, dueDate, payments } = parsePurchaseNotes(r.notes);
  const total = Number(r.total) || 0;
  const paidAmount = computePurchasePaidAmount(r.payment_status, total, payments);
  return {
    id: r.id,
    purchaseNo: r.purchase_no,
    date: r.date ? (typeof r.date === 'string' ? r.date.slice(0, 10) : new Date(r.date).toISOString().slice(0, 10)) : new Date().toISOString().slice(0, 10),
    supplierId: r.supplier_id,
    supplierName: r.supplier_name,
    items,
    subtotal: Number(r.subtotal) || 0,
    shippingCost: Number(r.shipping_cost) || 0,
    total,
    paymentStatus: r.payment_status,
    status: r.status,
    dueDate,
    paidAmount,
    payments,
    notes: cleanNotes,
    cancellations,
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString()
  };
}

// GET Purchases
app.get('/api/purchases', async (_req, res) => {
  try {
    const [purchaseRows]: any = await queryPool('SELECT * FROM purchase_transactions ORDER BY date DESC, created_at DESC');
    const [itemsRows]: any = await queryPool('SELECT * FROM purchase_items ORDER BY id ASC');

    const itemsByPurchaseId: Record<string, any[]> = {};
    for (const item of itemsRows) {
      if (!itemsByPurchaseId[item.purchase_id]) {
        itemsByPurchaseId[item.purchase_id] = [];
      }
      itemsByPurchaseId[item.purchase_id].push({
        productId: item.product_id,
        productSku: item.product_sku,
        productName: item.product_name,
        unit: item.unit,
        buyPrice: Number(item.buy_price) || 0,
        qty: Number(item.qty) || 0,
        subtotal: Number(item.subtotal) || 0,
      });
    }

    const purchases = purchaseRows.map((r: any) => mapPurchaseRow(r, itemsByPurchaseId[r.id] || []));

    res.json(purchases);
  } catch (err: any) {
    console.error('Error fetching purchases:', err);
    sendApiError(res, err);
  }
});

// POST Purchase Transaction (Kulakan -> Live MySQL VPS)
app.post('/api/purchases', async (req, res) => {
  const purchase = req.body;
  try {
    const savedPurchase = await withTransaction(async (conn) => {
      const purchaseId = purchase.id || `po-${Date.now()}`;
      const purchaseDate = purchase.date || new Date().toISOString().slice(0, 10);
      const total = Number(purchase.total) || 0;
      const initialPayments = Array.isArray(purchase.payments)
        ? purchase.payments.filter((p: any) => Number(p?.amount) > 0)
        : [];
      const paidSum = initialPayments.reduce((s: number, p: any) => s + (Number(p.amount) || 0), 0);
      const resolvedPaymentStatus =
        purchase.paymentStatus === 'Utang'
          ? (paidSum >= total && total > 0 ? 'Lunas' : 'Utang')
          : 'Lunas';
      const resolvedDueDate = resolvedPaymentStatus === 'Utang' && purchase.dueDate
        ? String(purchase.dueDate).slice(0, 10)
        : undefined;
      const serializedNotes = serializePurchaseNotes(purchase.notes, [], {
        dueDate: resolvedDueDate,
        payments: initialPayments,
      });

      await conn.query(
        `INSERT INTO purchase_transactions
         (id, purchase_no, date, supplier_id, supplier_name, subtotal, shipping_cost, total, payment_status, status, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
        [
          purchaseId,
          purchase.purchaseNo,
          purchaseDate,
          purchase.supplierId,
          purchase.supplierName,
          purchase.subtotal || 0,
          purchase.shippingCost || 0,
          total,
          resolvedPaymentStatus,
          purchase.status || 'Selesai',
          serializedNotes
        ]
      );

      for (const item of purchase.items || []) {
        await conn.query(
          `INSERT INTO purchase_items
           (purchase_id, product_id, product_sku, product_name, unit, buy_price, qty, subtotal)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            purchaseId,
            item.productId,
            item.productSku || '',
            item.productName,
            item.unit,
            item.buyPrice || 0,
            item.qty || 1,
            item.subtotal || 0
          ]
        );

        // Increment stock
        const [prodRows]: any = await conn.query('SELECT stock FROM products WHERE id = ? FOR UPDATE', [item.productId]);
        const currentStock = prodRows.length > 0 ? Number(prodRows[0].stock) : 0;
        const newStock = currentStock + (item.qty || 1);

        await conn.query(
          'UPDATE products SET stock = ?, buy_price = ?, updated_at = NOW() WHERE id = ?',
          [newStock, item.buyPrice || 0, item.productId]
        );

        // Mutation audit
        const mutId = `mut-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
        await conn.query(
          `INSERT INTO stock_mutations
           (id, date, product_id, product_name, unit, type, qty, stock_before, stock_after, reference_no, notes, created_at)
           VALUES (?, ?, ?, ?, ?, 'masuk', ?, ?, ?, ?, ?, NOW())`,
          [
            mutId,
            purchaseDate,
            item.productId,
            item.productName,
            item.unit,
            item.qty || 1,
            currentStock,
            newStock,
            purchase.purchaseNo,
            `Pembelian dari ${purchase.supplierName}`
          ]
        );
      }

      return {
        ...purchase,
        id: purchaseId,
        paymentStatus: resolvedPaymentStatus,
        dueDate: resolvedDueDate,
        paidAmount: computePurchasePaidAmount(resolvedPaymentStatus, total, initialPayments),
        payments: initialPayments,
      };
    });

    res.json({ success: true, purchase: savedPurchase });
  } catch (err: any) {
    console.error('Error creating purchase:', err);
    sendApiError(res, err, 'Gagal menyimpan transaksi pembelian');
  }
});

// GET Operational Expenses
app.get('/api/expenses', async (_req, res) => {
  try {
    const [rows]: any = await queryPool('SELECT * FROM operational_expenses ORDER BY date DESC, created_at DESC');
    const expenses = rows.map((r: any) => ({
      id: r.id,
      date: r.date ? (typeof r.date === 'string' ? r.date.slice(0, 10) : new Date(r.date).toISOString().slice(0, 10)) : new Date().toISOString().slice(0, 10),
      category: r.category,
      amount: Number(r.amount) || 0,
      description: r.description,
      createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString()
    }));
    res.json(expenses);
  } catch (err: any) {
    console.error('Error fetching expenses:', err);
    sendApiError(res, err);
  }
});

// POST Operational Expense
app.post('/api/expenses', async (req, res) => {
  try {
    const exp = req.body;
    const id = exp.id || `exp-${Date.now()}`;
    await queryPool(
      `INSERT INTO operational_expenses (id, date, category, amount, description, created_at)
       VALUES (?, ?, ?, ?, ?, NOW())`,
      [id, exp.date || new Date().toISOString().slice(0, 10), exp.category, exp.amount || 0, exp.description || '']
    );
    res.json({ success: true, expense: { ...exp, id } });
  } catch (err: any) {
    console.error('Error saving expense:', err);
    sendApiError(res, err);
  }
});

app.put('/api/expenses/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const exp = req.body;
    await queryPool(
      `UPDATE operational_expenses SET date = ?, category = ?, amount = ?, description = ? WHERE id = ?`,
      [exp.date, exp.category, exp.amount, exp.description, id]
    );
    res.json({ success: true, expense: exp });
  } catch (err: any) {
    console.error('Error updating expense:', err);
    sendApiError(res, err);
  }
});

app.delete('/api/expenses/:id', async (req, res) => {
  try {
    const { id } = req.params;
    await queryPool('DELETE FROM operational_expenses WHERE id = ?', [id]);
    res.json({ success: true });
  } catch (err: any) {
    console.error('Error deleting expense:', err);
    sendApiError(res, err);
  }
});

// ==========================================
// Store Inventories (Inventaris Toko) Endpoints
// ==========================================
let inventoriesTableReady = false;
const VALID_INVENTORY_CONDITIONS = new Set([
  'Baik',
  'Rusak Ringan',
  'Rusak Berat',
  'Perbaikan',
  'Hilang / Afkir',
]);

function normalizeIsoDateOrNull(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().slice(0, 10);
  if (!trimmed) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
  return trimmed;
}

function mapInventoryRow(r: any) {
  return {
    id: r.id,
    code: r.code,
    name: r.name,
    category: r.category || 'Peralatan Toko',
    brandModel: r.brand_model || '',
    serialNo: r.serial_no || '',
    qty: Number(r.qty) || 0,
    unit: r.unit || 'Unit',
    conditionStatus: r.condition_status || 'Baik',
    location: r.location || 'Area Toko',
    picName: r.pic_name || '',
    purchaseDate: r.purchase_date
      ? typeof r.purchase_date === 'string'
        ? r.purchase_date.slice(0, 10)
        : new Date(r.purchase_date).toISOString().slice(0, 10)
      : '',
    lastOpnameDate: r.last_opname_date
      ? typeof r.last_opname_date === 'string'
        ? r.last_opname_date.slice(0, 10)
        : new Date(r.last_opname_date).toISOString().slice(0, 10)
      : '',
    acquisitionPrice: Number(r.acquisition_price) || 0,
    sourceOpnameRef: r.source_opname_ref || '',
    notes: r.notes || '',
    createdBy: r.created_by || '',
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : undefined,
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : undefined,
  };
}

async function ensureInventoriesTable(): Promise<void> {
  if (inventoriesTableReady) return;
  await queryPool(`
    CREATE TABLE IF NOT EXISTS \`inventories\` (
      \`id\` VARCHAR(50) NOT NULL,
      \`code\` VARCHAR(50) NOT NULL,
      \`name\` VARCHAR(200) NOT NULL,
      \`category\` VARCHAR(100) NOT NULL DEFAULT 'Peralatan Toko',
      \`brand_model\` VARCHAR(150) DEFAULT NULL,
      \`serial_no\` VARCHAR(100) DEFAULT NULL,
      \`qty\` INT NOT NULL DEFAULT 1,
      \`unit\` VARCHAR(50) NOT NULL DEFAULT 'Unit',
      \`condition_status\` ENUM('Baik', 'Rusak Ringan', 'Rusak Berat', 'Perbaikan', 'Hilang / Afkir') NOT NULL DEFAULT 'Baik',
      \`location\` VARCHAR(120) DEFAULT 'Area Toko',
      \`pic_name\` VARCHAR(100) DEFAULT NULL,
      \`purchase_date\` DATE DEFAULT NULL,
      \`last_opname_date\` DATE DEFAULT NULL,
      \`acquisition_price\` DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
      \`source_opname_ref\` VARCHAR(80) DEFAULT NULL,
      \`notes\` TEXT DEFAULT NULL,
      \`created_by\` VARCHAR(100) DEFAULT NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_inventories_code\` (\`code\`),
      KEY \`idx_inventories_category\` (\`category\`),
      KEY \`idx_inventories_condition\` (\`condition_status\`),
      KEY \`idx_inventories_opname_date\` (\`last_opname_date\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  inventoriesTableReady = true;
}

function validateInventoryPayload(raw: any, indexLabel?: string) {
  const prefix = indexLabel ? `${indexLabel}: ` : '';
  const code = String(raw?.code ?? '').trim();
  const name = String(raw?.name ?? '').trim();
  const category = String(raw?.category ?? 'Peralatan Toko').trim().slice(0, 100) || 'Peralatan Toko';
  const brandModel = String(raw?.brandModel ?? '').trim().slice(0, 150) || null;
  const serialNo = String(raw?.serialNo ?? '').trim().slice(0, 100) || null;
  const unit = String(raw?.unit ?? 'Unit').trim().slice(0, 50) || 'Unit';
  const conditionStatus = String(raw?.conditionStatus ?? 'Baik').trim();
  const location = String(raw?.location ?? 'Area Toko').trim().slice(0, 120) || 'Area Toko';
  const picName = String(raw?.picName ?? '').trim().slice(0, 100) || null;
  const purchaseDate = normalizeIsoDateOrNull(raw?.purchaseDate);
  const lastOpnameDate = normalizeIsoDateOrNull(raw?.lastOpnameDate);
  const sourceOpnameRef = String(raw?.sourceOpnameRef ?? '').trim().slice(0, 80) || null;
  const notes = String(raw?.notes ?? '').trim().slice(0, 2000) || null;
  const qtyNum = Math.round(Number(raw?.qty ?? 1));
  const acquisitionPriceNum = Number(raw?.acquisitionPrice ?? 0);

  if (!code || code.length > 50) {
    throw new HttpError(400, `${prefix}Kode inventaris wajib diisi (maksimal 50 karakter).`);
  }
  if (!name || name.length > 200) {
    throw new HttpError(400, `${prefix}Nama barang inventaris wajib diisi (maksimal 200 karakter).`);
  }
  if (!Number.isFinite(qtyNum) || qtyNum < 0) {
    throw new HttpError(400, `${prefix}Jumlah unit inventaris harus berupa angka >= 0.`);
  }
  if (!Number.isFinite(acquisitionPriceNum) || acquisitionPriceNum < 0) {
    throw new HttpError(400, `${prefix}Nilai / harga perolehan per unit harus berupa angka >= 0.`);
  }
  if (!VALID_INVENTORY_CONDITIONS.has(conditionStatus)) {
    throw new HttpError(400, `${prefix}Status kondisi inventaris tidak valid.`);
  }

  return {
    code,
    name,
    category,
    brandModel,
    serialNo,
    qty: qtyNum,
    unit,
    conditionStatus,
    location,
    picName,
    purchaseDate,
    lastOpnameDate,
    acquisitionPrice: acquisitionPriceNum,
    sourceOpnameRef,
    notes,
  };
}

// GET All Store Inventories
app.get('/api/inventories', async (_req, res) => {
  try {
    await ensureInventoriesTable();
    const [rows]: any = await queryPool(
      'SELECT * FROM inventories ORDER BY updated_at DESC, created_at DESC, name ASC'
    );
    res.json(rows.map(mapInventoryRow));
  } catch (err: any) {
    console.error('Error fetching inventories:', err);
    sendApiError(res, err, 'Gagal mengambil data inventaris toko dari MySQL');
  }
});

// POST Create Single Store Inventory
app.post('/api/inventories', async (req, res) => {
  try {
    await ensureInventoriesTable();
    const authUser = (req as any).authUser;
    const createdBy = String(authUser?.fullName || authUser?.username || '').trim().slice(0, 100) || null;
    const data = validateInventoryPayload(req.body);
    const id = String(req.body?.id || '').trim() || `inv-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;

    const [dupRows]: any = await queryPool(
      'SELECT id, name FROM inventories WHERE code = ? LIMIT 1',
      [data.code]
    );
    if (dupRows.length > 0) {
      return res.status(409).json({
        error: `Kode inventaris "${data.code}" sudah digunakan oleh "${dupRows[0].name}".`,
      });
    }

    await queryPool(
      `INSERT INTO inventories
       (id, code, name, category, brand_model, serial_no, qty, unit, condition_status, location, pic_name, purchase_date, last_opname_date, acquisition_price, source_opname_ref, notes, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
      [
        id,
        data.code,
        data.name,
        data.category,
        data.brandModel,
        data.serialNo,
        data.qty,
        data.unit,
        data.conditionStatus,
        data.location,
        data.picName,
        data.purchaseDate,
        data.lastOpnameDate,
        data.acquisitionPrice,
        data.sourceOpnameRef,
        data.notes,
        createdBy,
      ]
    );

    const [rows]: any = await queryPool('SELECT * FROM inventories WHERE id = ? LIMIT 1', [id]);
    res.status(201).json({ success: true, item: mapInventoryRow(rows[0]) });
  } catch (err: any) {
    if (err?.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Kode inventaris sudah terdaftar.' });
    }
    console.error('Error creating inventory item:', err);
    sendApiError(res, err, 'Gagal mencatat inventaris ke database MySQL');
  }
});

// POST Batch Create Store Inventories (e.g., multiple items found after Stock Opname)
app.post('/api/inventories/batch', async (req, res) => {
  try {
    await ensureInventoriesTable();
    const authUser = (req as any).authUser;
    const createdBy = String(authUser?.fullName || authUser?.username || '').trim().slice(0, 100) || null;
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    const defaultOpnameDate = normalizeIsoDateOrNull(req.body?.defaultOpnameDate);
    const defaultSourceRef = String(req.body?.defaultSourceRef ?? '').trim().slice(0, 80) || null;

    if (rawItems.length === 0) {
      return res.status(400).json({ error: 'Tambahkan minimal 1 baris inventaris untuk disimpan.' });
    }
    if (rawItems.length > 100) {
      return res.status(400).json({ error: 'Maksimal 100 baris inventaris per penyimpanan massal.' });
    }

    const validatedItems = rawItems.map((row: any, idx: number) =>
      validateInventoryPayload(
        {
          ...row,
          lastOpnameDate: row?.lastOpnameDate || defaultOpnameDate,
          sourceOpnameRef: row?.sourceOpnameRef || defaultSourceRef,
        },
        `Baris ${idx + 1}`
      )
    );

    const seenCodes = new Set<string>();
    for (let i = 0; i < validatedItems.length; i++) {
      const codeKey = validatedItems[i].code.toLowerCase();
      if (seenCodes.has(codeKey)) {
        return res.status(400).json({
          error: `Baris ${i + 1}: Kode inventaris "${validatedItems[i].code}" duplikat di dalam daftar input.`,
        });
      }
      seenCodes.add(codeKey);
    }

    const createdItems = await withTransaction(async (conn) => {
      const insertedIds: string[] = [];
      for (let i = 0; i < validatedItems.length; i++) {
        const item = validatedItems[i];
        const [dupRows]: any = await conn.query(
          'SELECT id, name FROM inventories WHERE code = ? LIMIT 1',
          [item.code]
        );
        if (dupRows.length > 0) {
          throw new HttpError(
            409,
            `Baris ${i + 1}: Kode inventaris "${item.code}" sudah dipakai oleh "${dupRows[0].name}".`
          );
        }

        const id = `inv-${Date.now()}-${i}-${crypto.randomBytes(2).toString('hex')}`;
        await conn.query(
          `INSERT INTO inventories
           (id, code, name, category, brand_model, serial_no, qty, unit, condition_status, location, pic_name, purchase_date, last_opname_date, acquisition_price, source_opname_ref, notes, created_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
          [
            id,
            item.code,
            item.name,
            item.category,
            item.brandModel,
            item.serialNo,
            item.qty,
            item.unit,
            item.conditionStatus,
            item.location,
            item.picName,
            item.purchaseDate,
            item.lastOpnameDate,
            item.acquisitionPrice,
            item.sourceOpnameRef,
            item.notes,
            createdBy,
          ]
        );
        insertedIds.push(id);
      }

      const placeholders = insertedIds.map(() => '?').join(',');
      const [rows]: any = await conn.query(
        `SELECT * FROM inventories WHERE id IN (${placeholders}) ORDER BY created_at DESC`,
        insertedIds
      );
      return rows.map(mapInventoryRow);
    });

    res.status(201).json({
      success: true,
      count: createdItems.length,
      items: createdItems,
    });
  } catch (err: any) {
    if (err?.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Ada kode inventaris yang sudah terdaftar di database.' });
    }
    console.error('Error batch creating inventory items:', err);
    sendApiError(res, err, 'Gagal menyimpan daftar inventaris ke MySQL');
  }
});

// PUT Update Store Inventory
app.put('/api/inventories/:id', async (req, res) => {
  try {
    await ensureInventoriesTable();
    const { id } = req.params;
    const data = validateInventoryPayload(req.body);

    const [existingRows]: any = await queryPool('SELECT id FROM inventories WHERE id = ? LIMIT 1', [id]);
    if (existingRows.length === 0) {
      return res.status(404).json({ error: 'Data inventaris tidak ditemukan di MySQL.' });
    }

    const [dupRows]: any = await queryPool(
      'SELECT id, name FROM inventories WHERE code = ? AND id <> ? LIMIT 1',
      [data.code, id]
    );
    if (dupRows.length > 0) {
      return res.status(409).json({
        error: `Kode inventaris "${data.code}" sudah digunakan oleh "${dupRows[0].name}".`,
      });
    }

    await queryPool(
      `UPDATE inventories
       SET code = ?,
           name = ?,
           category = ?,
           brand_model = ?,
           serial_no = ?,
           qty = ?,
           unit = ?,
           condition_status = ?,
           location = ?,
           pic_name = ?,
           purchase_date = ?,
           last_opname_date = ?,
           acquisition_price = ?,
           source_opname_ref = ?,
           notes = ?,
           updated_at = NOW()
       WHERE id = ?`,
      [
        data.code,
        data.name,
        data.category,
        data.brandModel,
        data.serialNo,
        data.qty,
        data.unit,
        data.conditionStatus,
        data.location,
        data.picName,
        data.purchaseDate,
        data.lastOpnameDate,
        data.acquisitionPrice,
        data.sourceOpnameRef,
        data.notes,
        id,
      ]
    );

    const [rows]: any = await queryPool('SELECT * FROM inventories WHERE id = ? LIMIT 1', [id]);
    res.json({ success: true, item: mapInventoryRow(rows[0]) });
  } catch (err: any) {
    if (err?.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Kode inventaris sudah digunakan oleh item lain.' });
    }
    console.error('Error updating inventory item:', err);
    sendApiError(res, err, 'Gagal memperbarui data inventaris di MySQL');
  }
});

// PATCH Quick Opname / Condition Check on an Inventory Item
app.patch('/api/inventories/:id/opname-check', async (req, res) => {
  try {
    await ensureInventoriesTable();
    const { id } = req.params;
    const body = req.body || {};

    const [existingRows]: any = await queryPool('SELECT * FROM inventories WHERE id = ? LIMIT 1', [id]);
    if (existingRows.length === 0) {
      return res.status(404).json({ error: 'Data inventaris tidak ditemukan di MySQL.' });
    }

    const qtyNum = Math.round(Number(body.qty ?? existingRows[0].qty));
    const conditionStatus = String(body.conditionStatus ?? existingRows[0].condition_status).trim();
    const location = String(body.location ?? existingRows[0].location ?? 'Area Toko').trim().slice(0, 120) || 'Area Toko';
    const lastOpnameDate =
      normalizeIsoDateOrNull(body.lastOpnameDate) || new Date().toISOString().slice(0, 10);
    const sourceOpnameRef = String(body.sourceOpnameRef ?? existingRows[0].source_opname_ref ?? '').trim().slice(0, 80) || null;
    const notes = String(body.notes ?? existingRows[0].notes ?? '').trim().slice(0, 2000) || null;

    if (!Number.isFinite(qtyNum) || qtyNum < 0) {
      return res.status(400).json({ error: 'Jumlah unit harus berupa angka >= 0.' });
    }
    if (!VALID_INVENTORY_CONDITIONS.has(conditionStatus)) {
      return res.status(400).json({ error: 'Status kondisi inventaris tidak valid.' });
    }

    await queryPool(
      `UPDATE inventories
       SET qty = ?,
           condition_status = ?,
           location = ?,
           last_opname_date = ?,
           source_opname_ref = ?,
           notes = ?,
           updated_at = NOW()
       WHERE id = ?`,
      [qtyNum, conditionStatus, location, lastOpnameDate, sourceOpnameRef, notes, id]
    );

    const [rows]: any = await queryPool('SELECT * FROM inventories WHERE id = ? LIMIT 1', [id]);
    res.json({ success: true, item: mapInventoryRow(rows[0]) });
  } catch (err: any) {
    console.error('Error updating inventory opname check:', err);
    sendApiError(res, err, 'Gagal menyimpan hasil pengecekan inventaris');
  }
});

// DELETE Store Inventory
app.delete('/api/inventories/:id', async (req, res) => {
  try {
    await ensureInventoriesTable();
    const { id } = req.params;
    const [result]: any = await queryPool('DELETE FROM inventories WHERE id = ?', [id]);
    if (!result || Number(result.affectedRows) === 0) {
      return res.status(404).json({ error: 'Data inventaris tidak ditemukan di MySQL.' });
    }
    res.json({ success: true });
  } catch (err: any) {
    console.error('Error deleting inventory item:', err);
    sendApiError(res, err, 'Gagal menghapus inventaris dari database MySQL');
  }
});

// ==========================================
// Store Settings & Master Reference Endpoints
// ==========================================
function mapStoreSettingsRow(r: any) {
  return {
    id: r.id,
    storeName: r.store_name || '',
    shortName: r.short_name || '',
    tagline: r.tagline || '',
    sidebarSubtitle: r.sidebar_subtitle || '',
    address: r.address || '',
    phone: r.phone || '',
    defaultInvoiceNotes: r.default_invoice_notes || '',
    invoiceFooter: r.invoice_footer || '',
    cashierSignatureName: r.cashier_signature_name || '',
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : undefined,
  };
}

app.get('/api/settings', async (_req, res) => {
  try {
    await ensureBagStoreSettingsDefaults();
    const [rows]: any = await queryPool(
      `SELECT * FROM store_settings ORDER BY CASE WHEN id = 'default' THEN 0 ELSE 1 END, updated_at DESC LIMIT 1`
    );
    if (!rows || rows.length === 0) {
      return res.json({
        id: 'default',
        storeName: DEFAULT_STORE_SETTINGS.storeName,
        shortName: DEFAULT_STORE_SETTINGS.shortName,
        tagline: DEFAULT_STORE_SETTINGS.tagline,
        sidebarSubtitle: DEFAULT_STORE_SETTINGS.sidebarSubtitle,
        address: DEFAULT_STORE_SETTINGS.address,
        phone: '',
        defaultInvoiceNotes: '',
        invoiceFooter: '',
        cashierSignatureName: DEFAULT_STORE_SETTINGS.cashierSignatureName,
      });
    }
    res.json(mapStoreSettingsRow(rows[0]));
  } catch (err: any) {
    console.error('Error fetching store settings:', err);
    sendApiError(res, err);
  }
});

app.put('/api/settings', async (req, res) => {
  try {
    const s = req.body || {};
    const id = (typeof s.id === 'string' && s.id.trim()) || 'default';
    const storeName = String(s.storeName ?? '').trim();
    const shortName = String(s.shortName ?? '').trim();

    if (!storeName) {
      return res.status(400).json({ error: 'Nama toko wajib diisi.' });
    }

    await queryPool(
      `INSERT INTO store_settings
       (id, store_name, short_name, tagline, sidebar_subtitle, address, phone, default_invoice_notes, invoice_footer, cashier_signature_name, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
       ON DUPLICATE KEY UPDATE
         store_name = VALUES(store_name),
         short_name = VALUES(short_name),
         tagline = VALUES(tagline),
         sidebar_subtitle = VALUES(sidebar_subtitle),
         address = VALUES(address),
         phone = VALUES(phone),
         default_invoice_notes = VALUES(default_invoice_notes),
         invoice_footer = VALUES(invoice_footer),
         cashier_signature_name = VALUES(cashier_signature_name),
         updated_at = NOW()`,
      [
        id,
        storeName,
        shortName || storeName,
        String(s.tagline ?? '').trim() || null,
        String(s.sidebarSubtitle ?? '').trim() || null,
        String(s.address ?? '').trim() || null,
        String(s.phone ?? '').trim() || null,
        String(s.defaultInvoiceNotes ?? '').trim() || null,
        String(s.invoiceFooter ?? '').trim() || null,
        String(s.cashierSignatureName ?? '').trim() || null,
      ]
    );

    const [rows]: any = await queryPool('SELECT * FROM store_settings WHERE id = ?', [id]);
    res.json({ success: true, settings: mapStoreSettingsRow(rows[0]) });
  } catch (err: any) {
    console.error('Error updating store settings:', err);
    sendApiError(res, err);
  }
});

function registerMasterOptionRoutes(config: {
  routeBase: string;
  table: string;
  idPrefix: string;
  entityLabel: string;
  refTable: string;
  refColumn: string;
  refLabel: string;
  maxNameLength?: number;
}) {
  const { routeBase, table, idPrefix, entityLabel, refTable, refColumn, refLabel, maxNameLength = 100 } = config;

  const mapRow = (r: any) => ({
    id: r.id,
    name: r.name,
    sortOrder: Number(r.sort_order) || 0,
    isActive: Boolean(Number(r.is_active ?? 1)),
    usageCount: Number(r.usage_count ?? 0),
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : undefined,
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : undefined,
  });

  const selectWithUsageSql = `
    SELECT t.*, COALESCE(u.cnt, 0) AS usage_count
    FROM \`${table}\` t
    LEFT JOIN (
      SELECT \`${refColumn}\` AS ref_val, COUNT(*) AS cnt
      FROM \`${refTable}\`
      GROUP BY \`${refColumn}\`
    ) u ON u.ref_val = t.name
  `;

  app.get(routeBase, async (_req, res) => {
    try {
      const [rows]: any = await queryPool(`${selectWithUsageSql} ORDER BY t.sort_order ASC, t.name ASC`);
      res.json(rows.map(mapRow));
    } catch (err: any) {
      console.error(`Error fetching ${table}:`, err);
      sendApiError(res, err);
    }
  });

  app.post(routeBase, async (req, res) => {
    try {
      const body = req.body || {};
      const name = String(body.name ?? '').trim();
      if (!name) {
        return res.status(400).json({ error: `Nama ${entityLabel} wajib diisi.` });
      }
      if (name.length > maxNameLength) {
        return res.status(400).json({ error: `Nama ${entityLabel} maksimal ${maxNameLength} karakter.` });
      }
      const id = (typeof body.id === 'string' && body.id.trim()) || `${idPrefix}-${Date.now()}`;
      const isActive = body.isActive === false ? 0 : 1;

      let sortOrder = Number(body.sortOrder);
      if (!Number.isFinite(sortOrder) || sortOrder <= 0) {
        const [maxRows]: any = await queryPool(`SELECT COALESCE(MAX(sort_order), 0) AS max_order FROM \`${table}\``);
        sortOrder = (Number(maxRows?.[0]?.max_order) || 0) + 1;
      }

      await queryPool(
        `INSERT INTO \`${table}\` (id, name, sort_order, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, NOW(), NOW())`,
        [id, name, sortOrder, isActive]
      );

      const [rows]: any = await queryPool(`${selectWithUsageSql} WHERE t.id = ?`, [id]);
      res.json({ success: true, item: mapRow(rows[0]) });
    } catch (err: any) {
      if (err?.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({ error: `${entityLabel} dengan nama tersebut sudah ada di MySQL.` });
      }
      console.error(`Error creating ${table}:`, err);
      sendApiError(res, err);
    }
  });

  app.put(`${routeBase}/:id`, async (req, res) => {
    const { id } = req.params;
    try {
      const body = req.body || {};
      const name = String(body.name ?? '').trim();
      if (!name) {
        return res.status(400).json({ error: `Nama ${entityLabel} wajib diisi.` });
      }
      if (name.length > maxNameLength) {
        return res.status(400).json({ error: `Nama ${entityLabel} maksimal ${maxNameLength} karakter.` });
      }

      const updatedItem = await withTransaction(async (conn) => {
        const [existingRows]: any = await conn.query(`SELECT * FROM \`${table}\` WHERE id = ? FOR UPDATE`, [id]);
        if (existingRows.length === 0) {
          throw new HttpError(404, `${entityLabel} tidak ditemukan di MySQL.`);
        }
        const existing = existingRows[0];
        const oldName = existing.name;
        const parsedOrder = Number(body.sortOrder);
        const sortOrder =
          body.sortOrder !== undefined && body.sortOrder !== '' && Number.isFinite(parsedOrder) && parsedOrder >= 0
            ? Math.round(parsedOrder)
            : Number(existing.sort_order) || 0;
        const isActive =
          body.isActive === undefined
            ? Number(existing.is_active ?? 1)
            : body.isActive === false
              ? 0
              : 1;

        await conn.query(
          `UPDATE \`${table}\` SET name = ?, sort_order = ?, is_active = ?, updated_at = NOW() WHERE id = ?`,
          [name, sortOrder, isActive, id]
        );

        if (oldName && oldName !== name) {
          await conn.query(
            `UPDATE \`${refTable}\` SET \`${refColumn}\` = ? WHERE \`${refColumn}\` = ?`,
            [name, oldName]
          );
        }

        const [rows]: any = await conn.query(`${selectWithUsageSql} WHERE t.id = ?`, [id]);
        return mapRow(rows[0]);
      });

      res.json({ success: true, item: updatedItem });
    } catch (err: any) {
      if (err?.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({ error: `${entityLabel} dengan nama tersebut sudah ada di MySQL.` });
      }
      console.error(`Error updating ${table}:`, err);
      sendApiError(res, err);
    }
  });

  app.delete(`${routeBase}/:id`, async (req, res) => {
    const { id } = req.params;
    try {
      await withTransaction(async (conn) => {
        const [existingRows]: any = await conn.query(`SELECT * FROM \`${table}\` WHERE id = ? FOR UPDATE`, [id]);
        if (existingRows.length === 0) {
          throw new HttpError(404, `${entityLabel} tidak ditemukan di MySQL.`);
        }
        const itemName = existingRows[0].name;

        const [usageRows]: any = await conn.query(
          `SELECT COUNT(*) AS total FROM \`${refTable}\` WHERE \`${refColumn}\` = ?`,
          [itemName]
        );
        const usageCount = Number(usageRows?.[0]?.total) || 0;
        if (usageCount > 0) {
          throw new HttpError(
            409,
            `${entityLabel} "${itemName}" masih dipakai oleh ${usageCount} ${refLabel}. Ubah data terkait atau nonaktifkan saja.`
          );
        }

        await conn.query(`DELETE FROM \`${table}\` WHERE id = ?`, [id]);
      });

      res.json({ success: true });
    } catch (err: any) {
      console.error(`Error deleting ${table}:`, err);
      sendApiError(res, err);
    }
  });
}

registerMasterOptionRoutes({
  routeBase: '/api/product-categories',
  table: 'product_categories',
  idPrefix: 'cat',
  entityLabel: 'Kategori Barang',
  refTable: 'products',
  refColumn: 'category',
  refLabel: 'produk',
  maxNameLength: 100,
});

registerMasterOptionRoutes({
  routeBase: '/api/product-units',
  table: 'product_units',
  idPrefix: 'unit',
  entityLabel: 'Satuan Barang',
  refTable: 'products',
  refColumn: 'unit',
  refLabel: 'produk',
  maxNameLength: 50,
});

registerMasterOptionRoutes({
  routeBase: '/api/expense-categories',
  table: 'expense_categories',
  idPrefix: 'expcat',
  entityLabel: 'Kategori Pengeluaran',
  refTable: 'operational_expenses',
  refColumn: 'category',
  refLabel: 'catatan pengeluaran',
});

// DELETE Sale (Void -> Rollback Stock, Customer Debt, & Record Mutation in MySQL)
app.delete('/api/sales/:id', async (req, res) => {
  const { id } = req.params;
  try {
    await withTransaction(async (conn) => {
      const [saleRows]: any = await conn.query('SELECT * FROM sale_transactions WHERE id = ? FOR UPDATE', [id]);
      if (saleRows.length === 0) {
        throw new HttpError(404, 'Transaksi penjualan tidak ditemukan');
      }
      const sale = saleRows[0];

      const [saleItems]: any = await conn.query('SELECT * FROM sale_items WHERE sale_id = ? ORDER BY id ASC', [id]);
      const todayStr = new Date().toISOString().slice(0, 10);

      for (const item of saleItems) {
        const [prodRows]: any = await conn.query('SELECT stock FROM products WHERE id = ? FOR UPDATE', [item.product_id]);
        if (prodRows.length > 0) {
          const currentStock = Number(prodRows[0].stock) || 0;
          const qty = Number(item.qty) || 0;
          const newStock = currentStock + qty;

          await conn.query('UPDATE products SET stock = ?, updated_at = NOW() WHERE id = ?', [newStock, item.product_id]);

          const mutId = `mut-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
          await conn.query(
            `INSERT INTO stock_mutations
             (id, date, product_id, product_name, unit, type, qty, stock_before, stock_after, reference_no, notes, created_at)
             VALUES (?, ?, ?, ?, ?, 'masuk', ?, ?, ?, ?, ?, NOW())`,
            [
              mutId,
              todayStr,
              item.product_id,
              item.product_name,
              item.unit,
              qty,
              currentStock,
              newStock,
              `VOID-${sale.invoice_no}`,
              `PEMBATALAN/VOID Nota ${sale.invoice_no}`
            ]
          );
        }
      }

      if (sale.payment_status === 'Piutang' && sale.customer_id) {
        await conn.query(
          'UPDATE customers SET debt_balance = GREATEST(0, debt_balance - ?), updated_at = NOW() WHERE id = ?',
          [Number(sale.total) || 0, sale.customer_id]
        );
      }

      // 1. Delete from sale_items first (FK constraint)
      await conn.query('DELETE FROM sale_items WHERE sale_id = ?', [id]);
      // 2. Delete from sale_transactions
      await conn.query('DELETE FROM sale_transactions WHERE id = ?', [id]);
    });
    res.json({ success: true });
  } catch (err: any) {
    console.error('Error deleting sale:', err);
    sendApiError(res, err, 'Gagal menghapus transaksi penjualan');
  }
});

// POST Cancel / Partial Retur Purchase (Full or Partial, with Lunas Refund tracking)
app.post('/api/purchases/:id/cancel', async (req, res) => {
  const { id } = req.params;
  const {
    mode = 'full',
    itemsToCancel = [],
    cancelShippingAmount = 0,
    reason = 'Pembatalan Order Supplier',
    settlement = 'Menunggu Refund'
  } = req.body || {};

  try {
    const updatedPurchase = await withTransaction(async (conn) => {
      const [poRows]: any = await conn.query('SELECT * FROM purchase_transactions WHERE id = ? FOR UPDATE', [id]);
      if (poRows.length === 0) {
        throw new HttpError(404, 'Transaksi pembelian tidak ditemukan');
      }

      const po = poRows[0];
      if (po.status === 'Batal') {
        throw new HttpError(400, 'Transaksi pembelian ini sudah berstatus Batal');
      }

      const [dbItems]: any = await conn.query('SELECT * FROM purchase_items WHERE purchase_id = ? ORDER BY id ASC', [id]);
      const { cleanNotes, cancellations, dueDate, payments } = parsePurchaseNotes(po.notes);

      const cancelQtyMap: Record<string, number> = {};
      if (mode === 'full') {
        for (const item of dbItems) {
          cancelQtyMap[item.product_id] = Number(item.qty) || 0;
        }
      } else {
        for (const reqItem of itemsToCancel) {
          const q = Number(reqItem.cancelQty) || 0;
          if (q > 0) {
            cancelQtyMap[reqItem.productId] = (cancelQtyMap[reqItem.productId] || 0) + q;
          }
        }
      }

      const cancelledItemsRecord: any[] = [];
      const remainingItems: any[] = [];
      let cancelledItemsSubtotal = 0;
      let remainingSubtotal = 0;
      const todayStr = new Date().toISOString().slice(0, 10);

      for (const item of dbItems) {
        const origQty = Number(item.qty) || 0;
        const buyPrice = Number(item.buy_price) || 0;
        const requestedCancel = mode === 'full' ? origQty : Math.min(origQty, Math.max(0, cancelQtyMap[item.product_id] || 0));
        const remainingQty = Math.max(0, origQty - requestedCancel);

        if (requestedCancel > 0) {
          const refundSub = requestedCancel * buyPrice;
          cancelledItemsSubtotal += refundSub;
          cancelledItemsRecord.push({
            productId: item.product_id,
            productSku: item.product_sku,
            productName: item.product_name,
            unit: item.unit,
            cancelledQty: requestedCancel,
            buyPrice,
            refundSubtotal: refundSub
          });

          // Rollback product stock for cancelled qty only
          const [prodRows]: any = await conn.query('SELECT stock FROM products WHERE id = ? FOR UPDATE', [item.product_id]);
          if (prodRows.length > 0) {
            const currentStock = Number(prodRows[0].stock) || 0;
            const newStock = Math.max(0, currentStock - requestedCancel);
            await conn.query('UPDATE products SET stock = ?, updated_at = NOW() WHERE id = ?', [newStock, item.product_id]);

            const mutId = `mut-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
            await conn.query(
              `INSERT INTO stock_mutations
               (id, date, product_id, product_name, unit, type, qty, stock_before, stock_after, reference_no, notes, created_at)
               VALUES (?, ?, ?, ?, ?, 'keluar', ?, ?, ?, ?, ?, NOW())`,
              [
                mutId,
                todayStr,
                item.product_id,
                item.product_name,
                item.unit,
                requestedCancel,
                currentStock,
                newStock,
                `${mode === 'full' ? 'BATAL' : 'RETUR'}-${po.purchase_no}`,
                `${mode === 'full' ? 'Pembatalan Penuh' : 'Batal Sebagian / Retur'} PO ${po.purchase_no}: ${reason}`
              ]
            );
          }

          if (remainingQty <= 0) {
            await conn.query('DELETE FROM purchase_items WHERE id = ?', [item.id]);
          } else {
            const newSub = remainingQty * buyPrice;
            await conn.query('UPDATE purchase_items SET qty = ?, subtotal = ? WHERE id = ?', [remainingQty, newSub, item.id]);
            remainingSubtotal += newSub;
            remainingItems.push({
              productId: item.product_id,
              productSku: item.product_sku,
              productName: item.product_name,
              unit: item.unit,
              buyPrice,
              qty: remainingQty,
              subtotal: newSub
            });
          }
        } else {
          remainingSubtotal += Number(item.subtotal) || (origQty * buyPrice);
          remainingItems.push({
            productId: item.product_id,
            productSku: item.product_sku,
            productName: item.product_name,
            unit: item.unit,
            buyPrice,
            qty: origQty,
            subtotal: Number(item.subtotal) || (origQty * buyPrice)
          });
        }
      }

      const oldShipping = Number(po.shipping_cost) || 0;
      const cancelledShipping = mode === 'full'
        ? oldShipping
        : Math.min(oldShipping, Math.max(0, Number(cancelShippingAmount) || 0));

      if (cancelledItemsRecord.length === 0 && cancelledShipping <= 0) {
        throw new HttpError(400, 'Tidak ada item atau nominal yang dipilih untuk dibatalkan');
      }

      const newShipping = Math.max(0, oldShipping - cancelledShipping);
      const newTotal = remainingSubtotal + newShipping;
      const isNowFullyCancelled = mode === 'full' || remainingItems.length === 0;
      const newStatus = isNowFullyCancelled ? 'Batal' : po.status;
      const originalTotal = Number(po.total) || 0;
      const totalPaidSoFar = computePurchasePaidAmount(po.payment_status, originalTotal, payments);
      const refundAmount =
        po.payment_status === 'Lunas'
          ? (cancelledItemsSubtotal + cancelledShipping)
          : Math.max(0, totalPaidSoFar - newTotal);
      const updatedPaymentStatus =
        !isNowFullyCancelled && po.payment_status === 'Utang' && totalPaidSoFar >= newTotal && newTotal > 0
          ? 'Lunas'
          : po.payment_status;

      const record = {
        cancelledAt: new Date().toISOString(),
        type: isNowFullyCancelled ? 'Batal Semua' : 'Batal Sebagian',
        reason: reason || (isNowFullyCancelled ? 'Pembatalan Penuh' : 'Retur / Batal Sebagian'),
        originalTotal,
        cancelledShipping,
        refundAmount,
        settlement: refundAmount > 0 ? settlement : 'Refund Tunai/Transfer',
        items: cancelledItemsRecord
      };

      const updatedCancellations = [...cancellations, record];
      const serializedNotes = serializePurchaseNotes(cleanNotes, updatedCancellations, {
        dueDate,
        payments,
      });

      await conn.query(
        'UPDATE purchase_transactions SET subtotal = ?, shipping_cost = ?, total = ?, payment_status = ?, status = ?, notes = ? WHERE id = ?',
        [remainingSubtotal, newShipping, newTotal, updatedPaymentStatus, newStatus, serializedNotes, id]
      );

      return {
        id: po.id,
        purchaseNo: po.purchase_no,
        date: po.date ? (typeof po.date === 'string' ? po.date.slice(0, 10) : new Date(po.date).toISOString().slice(0, 10)) : todayStr,
        supplierId: po.supplier_id,
        supplierName: po.supplier_name,
        items: remainingItems,
        subtotal: remainingSubtotal,
        shippingCost: newShipping,
        total: newTotal,
        paymentStatus: updatedPaymentStatus,
        status: newStatus,
        dueDate,
        paidAmount: computePurchasePaidAmount(updatedPaymentStatus, newTotal, payments),
        payments,
        notes: cleanNotes,
        cancellations: updatedCancellations,
        createdAt: po.created_at ? new Date(po.created_at).toISOString() : new Date().toISOString()
      };
    });

    res.json({ success: true, purchase: updatedPurchase });
  } catch (err: any) {
    console.error('Error cancelling purchase:', err);
    sendApiError(res, err, 'Gagal memproses pembatalan pembelian');
  }
});

// POST Record Payment / Settlement for Purchase Debt (Bayar Cicilan / Set Lunas Hutang PO)
app.post('/api/purchases/:id/payments', async (req, res) => {
  const { id } = req.params;
  const {
    amount,
    paidAt,
    method = 'Transfer Bank',
    referenceNo = '',
    notes = '',
  } = req.body || {};

  try {
    const result = await withTransaction(async (conn) => {
      const [poRows]: any = await conn.query('SELECT * FROM purchase_transactions WHERE id = ? FOR UPDATE', [id]);
      if (poRows.length === 0) {
        throw new HttpError(404, 'Transaksi pembelian tidak ditemukan');
      }
      const po = poRows[0];
      if (po.status === 'Batal') {
        throw new HttpError(400, 'Transaksi pembelian yang sudah Batal tidak dapat dibayar');
      }

      const total = Number(po.total) || 0;
      const { cleanNotes, cancellations, dueDate, payments } = parsePurchaseNotes(po.notes);
      const currentPaid = computePurchasePaidAmount(po.payment_status, total, payments);
      const remaining = Math.max(0, total - currentPaid);

      if (po.payment_status === 'Lunas' || remaining <= 0) {
        throw new HttpError(400, 'Transaksi pembelian ini sudah berstatus Lunas');
      }

      const payAmount = Math.round(Number(amount) || 0);
      if (payAmount <= 0) {
        throw new HttpError(400, 'Nominal pembayaran harus lebih besar dari Rp 0');
      }
      if (payAmount > remaining) {
        throw new HttpError(
          400,
          `Nominal pembayaran (Rp ${payAmount.toLocaleString('id-ID')}) melebihi sisa hutang (Rp ${remaining.toLocaleString('id-ID')})`
        );
      }

      const newPayment = {
        id: `pay-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        paidAt: (paidAt && String(paidAt).slice(0, 10)) || new Date().toISOString().slice(0, 10),
        amount: payAmount,
        method: String(method || 'Transfer Bank').trim(),
        referenceNo: String(referenceNo || '').trim() || undefined,
        notes: String(notes || '').trim() || undefined,
        createdAt: new Date().toISOString(),
      };

      const updatedPayments = [...payments, newPayment];
      const newPaidAmount = currentPaid + payAmount;
      const newPaymentStatus = newPaidAmount >= total ? 'Lunas' : 'Utang';
      const serializedNotes = serializePurchaseNotes(cleanNotes, cancellations, {
        dueDate,
        payments: updatedPayments,
      });

      await conn.query(
        'UPDATE purchase_transactions SET payment_status = ?, notes = ? WHERE id = ?',
        [newPaymentStatus, serializedNotes, id]
      );

      const [dbItems]: any = await conn.query('SELECT * FROM purchase_items WHERE purchase_id = ? ORDER BY id ASC', [id]);
      const items = dbItems.map((item: any) => ({
        productId: item.product_id,
        productSku: item.product_sku,
        productName: item.product_name,
        unit: item.unit,
        buyPrice: Number(item.buy_price) || 0,
        qty: Number(item.qty) || 0,
        subtotal: Number(item.subtotal) || 0,
      }));

      const updatedPurchase = mapPurchaseRow(
        { ...po, payment_status: newPaymentStatus, notes: serializedNotes },
        items
      );

      return {
        purchase: updatedPurchase,
        payment: newPayment,
        isFullyPaid: newPaymentStatus === 'Lunas',
      };
    });

    res.json({ success: true, ...result });
  } catch (err: any) {
    console.error('Error recording purchase payment:', err);
    sendApiError(res, err, 'Gagal mencatat pembayaran hutang pembelian');
  }
});

// DELETE Reverse / Remove a specific Purchase Payment Record
app.delete('/api/purchases/:id/payments/:paymentId', async (req, res) => {
  const { id, paymentId } = req.params;
  try {
    const updatedPurchase = await withTransaction(async (conn) => {
      const [poRows]: any = await conn.query('SELECT * FROM purchase_transactions WHERE id = ? FOR UPDATE', [id]);
      if (poRows.length === 0) {
        throw new HttpError(404, 'Transaksi pembelian tidak ditemukan');
      }
      const po = poRows[0];
      const total = Number(po.total) || 0;
      const { cleanNotes, cancellations, dueDate, payments } = parsePurchaseNotes(po.notes);

      const targetIdx = payments.findIndex((p) => p.id === paymentId);
      if (targetIdx === -1) {
        throw new HttpError(404, 'Data pembayaran hutang tidak ditemukan');
      }

      const updatedPayments = payments.filter((p) => p.id !== paymentId);
      const newPaidAmount = updatedPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
      const newPaymentStatus = newPaidAmount >= total && total > 0 ? 'Lunas' : 'Utang';
      const serializedNotes = serializePurchaseNotes(cleanNotes, cancellations, {
        dueDate,
        payments: updatedPayments,
      });

      await conn.query(
        'UPDATE purchase_transactions SET payment_status = ?, notes = ? WHERE id = ?',
        [newPaymentStatus, serializedNotes, id]
      );

      const [dbItems]: any = await conn.query('SELECT * FROM purchase_items WHERE purchase_id = ? ORDER BY id ASC', [id]);
      const items = dbItems.map((item: any) => ({
        productId: item.product_id,
        productSku: item.product_sku,
        productName: item.product_name,
        unit: item.unit,
        buyPrice: Number(item.buy_price) || 0,
        qty: Number(item.qty) || 0,
        subtotal: Number(item.subtotal) || 0,
      }));

      return mapPurchaseRow(
        { ...po, payment_status: newPaymentStatus, notes: serializedNotes },
        items
      );
    });

    res.json({ success: true, purchase: updatedPurchase });
  } catch (err: any) {
    console.error('Error deleting purchase payment:', err);
    sendApiError(res, err, 'Gagal membatalkan catatan pembayaran hutang');
  }
});

// PATCH Update Refund Settlement Status on a cancelled/partially-cancelled Purchase
app.patch('/api/purchases/:id/refund-settlement', async (req, res) => {
  const { id } = req.params;
  const { index, settlement } = req.body || {};
  try {
    const [poRows]: any = await queryPool('SELECT notes FROM purchase_transactions WHERE id = ?', [id]);
    if (poRows.length === 0) {
      return res.status(404).json({ error: 'Transaksi pembelian tidak ditemukan' });
    }
    const { cleanNotes, cancellations, dueDate, payments } = parsePurchaseNotes(poRows[0].notes);
    if (!cancellations[index]) {
      return res.status(400).json({ error: 'Data riwayat pembatalan tidak ditemukan' });
    }
    cancellations[index].settlement = settlement;
    const serialized = serializePurchaseNotes(cleanNotes, cancellations, { dueDate, payments });
    await queryPool('UPDATE purchase_transactions SET notes = ? WHERE id = ?', [serialized, id]);
    res.json({ success: true, cancellations });
  } catch (err: any) {
    console.error('Error updating refund settlement:', err);
    sendApiError(res, err);
  }
});

// DELETE Purchase (Permanent delete -> Rollback remaining items stock & record mutation in MySQL)
app.delete('/api/purchases/:id', async (req, res) => {
  const { id } = req.params;
  try {
    await withTransaction(async (conn) => {
      const [poRows]: any = await conn.query('SELECT * FROM purchase_transactions WHERE id = ? FOR UPDATE', [id]);
      if (poRows.length === 0) {
        throw new HttpError(404, 'Transaksi pembelian tidak ditemukan');
      }
      const po = poRows[0];

      const [poItems]: any = await conn.query('SELECT * FROM purchase_items WHERE purchase_id = ? ORDER BY id ASC', [id]);
      const todayStr = new Date().toISOString().slice(0, 10);

      for (const item of poItems) {
        const [prodRows]: any = await conn.query('SELECT stock FROM products WHERE id = ? FOR UPDATE', [item.product_id]);
        if (prodRows.length > 0) {
          const currentStock = Number(prodRows[0].stock) || 0;
          const qty = Number(item.qty) || 0;
          const newStock = Math.max(0, currentStock - qty);

          await conn.query('UPDATE products SET stock = ?, updated_at = NOW() WHERE id = ?', [newStock, item.product_id]);

          const mutId = `mut-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
          await conn.query(
            `INSERT INTO stock_mutations
             (id, date, product_id, product_name, unit, type, qty, stock_before, stock_after, reference_no, notes, created_at)
             VALUES (?, ?, ?, ?, ?, 'keluar', ?, ?, ?, ?, ?, NOW())`,
            [
              mutId,
              todayStr,
              item.product_id,
              item.product_name,
              item.unit,
              qty,
              currentStock,
              newStock,
              `VOID-${po.purchase_no}`,
              `HAPUS PERMANEN PEMBELIAN ${po.purchase_no}`
            ]
          );
        }
      }

      // 1. Delete from purchase_items first
      await conn.query('DELETE FROM purchase_items WHERE purchase_id = ?', [id]);
      // 2. Delete from purchase_transactions
      await conn.query('DELETE FROM purchase_transactions WHERE id = ?', [id]);
    });
    res.json({ success: true });
  } catch (err: any) {
    console.error('Error deleting purchase:', err);
    sendApiError(res, err, 'Gagal menghapus transaksi pembelian');
  }
});

// ==========================================
// Gemini AI Server-Side Endpoints
// ==========================================
const GEMINI_MODEL = 'gemini-4-hydrogen';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new HttpError(
      503,
      'API Key Gemini belum dikonfigurasi. Silakan periksa API Key di panel Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function mapGeminiError(err: any): HttpError {
  if (err instanceof HttpError) return err;
  const status = Number(err?.status || err?.code || 0);
  const msg = String(err?.message || err || '');
  const upper = msg.toUpperCase();

  if (
    status === 403 ||
    upper.includes('PERMISSION_DENIED') ||
    upper.includes('API_KEY_INVALID') ||
    (status === 400 && upper.includes('API KEY'))
  ) {
    return new HttpError(
      403,
      'API Key Gemini tidak valid atau ditolak. Silakan periksa API Key pada panel Settings > Secrets.'
    );
  }

  if (status === 429 || upper.includes('RESOURCE_EXHAUSTED') || upper.includes('QUOTA')) {
    return new HttpError(
      429,
      'Batas kuota / permintaan Gemini API sedang tercapai (429). Silakan coba lagi sebentar atau periksa API Key di panel Settings > Secrets.'
    );
  }

  if (status === 404 || upper.includes('NOT_FOUND')) {
    return new HttpError(
      404,
      `Model AI (${GEMINI_MODEL}) tidak ditemukan atau belum tersedia pada endpoint.`
    );
  }

  return new HttpError(502, `Gagal memproses permintaan Gemini AI: ${msg || 'Terjadi gangguan jaringan'}`);
}

async function generateGeminiText(prompt: string, systemInstruction: string): Promise<string> {
  const ai = getGeminiClient();
  let lastErr: any;

  for (let attempt = 1; attempt <= 2; attempt++) {
    const startedAt = Date.now();
    try {
      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: prompt,
        config: {
          systemInstruction,
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.LOW,
          },
        },
      });

      const text = (response.text ?? '').trim();
      console.log(`[Gemini AI] ${GEMINI_MODEL} responded in ${Date.now() - startedAt}ms (${text.length} chars)`);
      if (!text) {
        throw new HttpError(502, 'Gemini AI tidak mengembalikan respons teks.');
      }
      return text;
    } catch (err: any) {
      lastErr = err;
      const mapped = mapGeminiError(err);
      const isRetryable =
        mapped.status >= 500 &&
        !(err instanceof HttpError && err.status === 503);

      console.warn(`[Gemini AI] Error after ${Date.now() - startedAt}ms (attempt ${attempt}/2):`, err?.message || err);
      if (!isRetryable || attempt === 2) {
        throw mapped;
      }

      const delayMs = 500 * attempt;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }

  throw mapGeminiError(lastErr);
}

app.post('/api/ai/stock-advice', async (req, res) => {
  try {
    let products: any[] = Array.isArray(req.body?.products) ? req.body.products : [];
    const sales: any[] = Array.isArray(req.body?.sales) ? req.body.sales : [];

    // Always load from live MySQL if client sent empty list
    if (products.length === 0) {
      const [rows]: any = await queryPool(
        `SELECT p.*, s.name as supplier_name FROM products p LEFT JOIN suppliers s ON p.supplier_id = s.id ORDER BY p.stock ASC`
      );
      products = rows.map((r: any) => ({
        id: r.id,
        sku: r.sku,
        name: r.name,
        category: r.category,
        unit: r.unit,
        buyPrice: Number(r.buy_price) || 0,
        sellPrice: Number(r.sell_price) || 0,
        stock: Number(r.stock) || 0,
        minStock: Number(r.min_stock) || 0,
        supplierName: r.supplier_name || 'Supplier Utama',
      }));
    }

    if (products.length === 0) {
      throw new HttpError(400, 'Belum ada data bahan tas untuk dianalisis. Tambahkan barang di Master Barang terlebih dahulu.');
    }

    // Aggregate sales velocity by product
    const salesVelocityMap = new Map<string, { name: string; unit: string; qtySold: number; revenue: number }>();
    for (const sale of sales.slice(0, 150)) {
      const items = Array.isArray(sale?.items) ? sale.items : [];
      for (const item of items) {
        const key = String(item.productId || item.productName || '');
        if (!key) continue;
        const prev = salesVelocityMap.get(key) || {
          name: String(item.productName || key),
          unit: String(item.unit || ''),
          qtySold: 0,
          revenue: 0,
        };
        prev.qtySold += Number(item.qty) || 0;
        prev.revenue += Number(item.subtotal) || 0;
        salesVelocityMap.set(key, prev);
      }
    }

    const topSelling = Array.from(salesVelocityMap.values())
      .sort((a, b) => b.qtySold - a.qtySold)
      .slice(0, 12);

    const outOfStock = products.filter((p) => (Number(p.stock) || 0) <= 0);
    const lowStock = products
      .filter((p) => (Number(p.stock) || 0) > 0 && (Number(p.stock) || 0) <= (Number(p.minStock) || 0))
      .sort((a, b) => (Number(a.stock) || 0) - (Number(b.stock) || 0));

    const healthySample = products
      .filter((p) => (Number(p.stock) || 0) > (Number(p.minStock) || 0))
      .slice(0, 20);

    const formatProd = (p: any) => ({
      sku: p.sku,
      nama: p.name,
      stok: Number(p.stock) || 0,
      min: Number(p.minStock) || 0,
      satuan: p.unit,
      beli: Number(p.buyPrice) || 0,
      supplier: p.supplierName || '-',
    });

    const prompt = `Analisis kebutuhan restock Toko Bahan Tas.
Ringkasan: Total ${products.length} SKU | Habis: ${outOfStock.length} | Menipis: ${lowStock.length} | Nota: ${sales.length}
Stok Habis/Menipis: ${JSON.stringify([...outOfStock, ...lowStock].slice(0, 30).map(formatProd))}
Terlaris: ${JSON.stringify(topSelling)}
Stok Aman (sampel): ${JSON.stringify(healthySample.map(formatProd))}

Berikan 3 bagian singkat:
1. Prioritas Restock Mendesak (item, saran jumlah order, estimasi modal Rp, supplier).
2. Bahan Tas Terlaris & Perputaran Cepat (jika ada data penjualan).
3. Saran Efisiensi Stok & Modal (2-3 poin singkat).`;

    const systemInstruction =
      'Anda konsultan operasional Toko Bahan Tas. Jawab dalam Bahasa Indonesia yang ringkas, padat, langsung pada poin penting (maksimal 250 kata) menggunakan Markdown rapi.';

    const text = await generateGeminiText(prompt, systemInstruction);
    res.json({ text });
  } catch (err: any) {
    console.error('[AI Stock Advice Error]', err);
    if (isNetworkConnectivityError(err)) {
      return sendApiError(res, err);
    }
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

app.post('/api/ai/estimate-project', async (req, res) => {
  try {
    const projectDescription = String(req.body?.projectDescription || '').trim();
    let products: any[] = Array.isArray(req.body?.products) ? req.body.products : [];

    if (!projectDescription) {
      throw new HttpError(400, 'Deskripsi model dan jumlah produksi tas harus diisi terlebih dahulu.');
    }

    if (products.length === 0) {
      const [rows]: any = await queryPool('SELECT * FROM products ORDER BY name ASC');
      products = rows.map((r: any) => ({
        id: r.id,
        sku: r.sku,
        name: r.name,
        category: r.category,
        unit: r.unit,
        sellPrice: Number(r.sell_price) || 0,
        stock: Number(r.stock) || 0,
        description: r.description || '',
      }));
    }

    const catalog = products.slice(0, 80).map((p) => ({
      nama: p.name,
      satuan: p.unit,
      harga: Number(p.sellPrice) || 0,
      stok: Number(p.stock) || 0,
    }));

    const prompt = `Order produksi tas pelanggan: "${projectDescription}"
Katalog toko: ${JSON.stringify(catalog)}

Tugas:
1. Hitung kebutuhan bahan pembuatan tas realistis (kain utama, furing, busa, webbing, resleting, ring/aksesoris, benang).
2. Cocokkan dengan katalog toko (nama, qty, satuan, harga satuan, subtotal Rp). Tandai jika item tidak ada di katalog.
3. Hitung **Total Perkiraan Biaya Bahan** + 2 catatan teknis produksi singkat.
4. Tutup dengan kontak Toko Bahan Tas: Jl. Gg. Masjid An-Nur No.115, Sukamaju Baru, Kec. Tapos, Kota Depok, Jawa Barat 16455.`;

    const systemInstruction =
      'Anda ahli taksir kebutuhan bahan produksi tas di Toko Bahan Tas. Jawab dalam Bahasa Indonesia yang ringkas, padat, akurat, dan terstruktur dalam Markdown (maksimal 280 kata).';

    const text = await generateGeminiText(prompt, systemInstruction);
    res.json({ text });
  } catch (err: any) {
    console.error('[AI Estimate Project Error]', err);
    if (isNetworkConnectivityError(err)) {
      return sendApiError(res, err);
    }
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// =========================================================================
// DATABASE BACKUP, RESTORE & EXCEL EXPORT ENDPOINTS
// =========================================================================

interface TableMetaPreset {
  label: string;
  group: 'Master Data' | 'Transaksi' | 'Pengaturan' | 'Keamanan & Akun' | 'Lainnya';
  description: string;
  isAuthTable?: boolean;
  isSessionTable?: boolean;
  defaultBackup?: boolean;
  defaultExport?: boolean;
}

const DB_TABLE_PRESETS: Record<string, TableMetaPreset> = {
  products: {
    label: 'Master Barang / Bahan Tas',
    group: 'Master Data',
    description: 'Daftar produk bahan tas, SKU, harga beli/jual, stok, dan lokasi rak',
    defaultBackup: true,
    defaultExport: true,
  },
  customers: {
    label: 'Master Pelanggan',
    group: 'Master Data',
    description: 'Data pelanggan toko beserta saldo piutang',
    defaultBackup: true,
    defaultExport: true,
  },
  suppliers: {
    label: 'Master Supplier',
    group: 'Master Data',
    description: 'Data pemasok bahan tas, kontak, dan alamat',
    defaultBackup: true,
    defaultExport: true,
  },
  inventories: {
    label: 'Inventaris & Aset Toko',
    group: 'Master Data',
    description: 'Daftar aset, peralatan, mesin, rak, dan kondisi hasil pengecekan/opname toko',
    defaultBackup: true,
    defaultExport: true,
  },
  sale_transactions: {
    label: 'Transaksi Penjualan',
    group: 'Transaksi',
    description: 'Header nota penjualan, metode bayar, status lunas/piutang',
    defaultBackup: true,
    defaultExport: true,
  },
  sale_items: {
    label: 'Item Detail Penjualan',
    group: 'Transaksi',
    description: 'Rincian barang terjual per nota penjualan',
    defaultBackup: true,
    defaultExport: true,
  },
  purchase_transactions: {
    label: 'Transaksi Pembelian',
    group: 'Transaksi',
    description: 'Header pembelian stok ke supplier dan status utang',
    defaultBackup: true,
    defaultExport: true,
  },
  purchase_items: {
    label: 'Item Detail Pembelian',
    group: 'Transaksi',
    description: 'Rincian bahan tas yang dibeli dari supplier',
    defaultBackup: true,
    defaultExport: true,
  },
  purchase_payments: {
    label: 'Pembayaran Hutang Pembelian',
    group: 'Transaksi',
    description: 'Riwayat pelunasan/cicilan hutang pembelian ke supplier',
    defaultBackup: true,
    defaultExport: true,
  },
  purchase_cancellations: {
    label: 'Pembatalan Pembelian',
    group: 'Transaksi',
    description: 'Catatan retur atau pembatalan transaksi pembelian',
    defaultBackup: true,
    defaultExport: true,
  },
  stock_mutations: {
    label: 'Riwayat Mutasi Stok',
    group: 'Transaksi',
    description: 'Log keluar masuk barang dan hasil stock opname',
    defaultBackup: true,
    defaultExport: true,
  },
  operational_expenses: {
    label: 'Pengeluaran Operasional',
    group: 'Transaksi',
    description: 'Biaya operasional toko seperti listrik, transport, gaji, dll.',
    defaultBackup: true,
    defaultExport: true,
  },
  store_settings: {
    label: 'Pengaturan Profil Toko',
    group: 'Pengaturan',
    description: 'Identitas toko, alamat, nomor WA, dan teks nota',
    defaultBackup: true,
    defaultExport: true,
  },
  product_categories: {
    label: 'Kategori Barang',
    group: 'Pengaturan',
    description: 'Master referensi kategori produk',
    defaultBackup: true,
    defaultExport: true,
  },
  product_units: {
    label: 'Satuan Barang',
    group: 'Pengaturan',
    description: 'Master referensi satuan produk (Roll, Yard, Meter, Pcs, dll.)',
    defaultBackup: true,
    defaultExport: true,
  },
  expense_categories: {
    label: 'Kategori Pengeluaran',
    group: 'Pengaturan',
    description: 'Master referensi jenis biaya operasional',
    defaultBackup: true,
    defaultExport: true,
  },
  users: {
    label: 'Akun Pengguna',
    group: 'Keamanan & Akun',
    description: 'Data akun login, nama lengkap, email, dan peran pengguna',
    isAuthTable: true,
    defaultBackup: true,
    defaultExport: false,
  },
  auth_login_logs: {
    label: 'Riwayat Log Login',
    group: 'Keamanan & Akun',
    description: 'Catatan audit aktivitas login berhasil & gagal',
    isAuthTable: true,
    defaultBackup: false,
    defaultExport: false,
  },
  user_sessions: {
    label: 'Sesi Login Aktif',
    group: 'Keamanan & Akun',
    description: 'Token sesi login aktif sementara (otomatis dikecualikan saat restore)',
    isAuthTable: true,
    isSessionTable: true,
    defaultBackup: false,
    defaultExport: false,
  },
};

const DB_GROUP_ORDER: Record<string, number> = {
  'Master Data': 1,
  Transaksi: 2,
  Pengaturan: 3,
  'Keamanan & Akun': 4,
  Lainnya: 5,
};

const SAFE_SQL_IDENTIFIER = /^[a-zA-Z0-9_]+$/;
const EXCEL_REDACTED_COLUMNS = new Set(['password_hash', 'token_hash']);
const BACKUP_FORMAT_ID = 'tb-mysql-backup-v1';

interface LiveTableSchema {
  name: string;
  label: string;
  group: 'Master Data' | 'Transaksi' | 'Pengaturan' | 'Keamanan & Akun' | 'Lainnya';
  description: string;
  rowCount: number;
  columnCount: number;
  columns: Array<{
    name: string;
    dataType: string;
    isPrimaryKey: boolean;
    isGenerated: boolean;
  }>;
  isAuthTable: boolean;
  isSessionTable: boolean;
  defaultBackup: boolean;
  defaultExport: boolean;
}

function isAdminUser(req: express.Request): boolean {
  const role = String((req as any).authUser?.role || '').toLowerCase();
  return role === 'owner' || role === 'admin';
}

function formatFilenameTimestamp(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

async function getLiveDatabaseSchema(): Promise<{ database: string; tables: LiveTableSchema[] }> {
  const [dbRows]: any = await queryPool('SELECT DATABASE() AS dbName');
  const database = String(dbRows?.[0]?.dbName || activeDbConfig.database || 'mysql');

  const [tableRows]: any = await queryPool(
    `SELECT TABLE_NAME AS tableName
     FROM INFORMATION_SCHEMA.TABLES
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE'
     ORDER BY TABLE_NAME ASC`
  );

  const [columnRows]: any = await queryPool(
    `SELECT TABLE_NAME AS tableName,
            COLUMN_NAME AS columnName,
            DATA_TYPE AS dataType,
            COLUMN_KEY AS columnKey,
            EXTRA AS extra
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
     ORDER BY TABLE_NAME ASC, ORDINAL_POSITION ASC`
  );

  const columnsByTable = new Map<string, LiveTableSchema['columns']>();
  for (const col of columnRows || []) {
    const tName = String(col.tableName || '');
    const cName = String(col.columnName || '');
    if (!SAFE_SQL_IDENTIFIER.test(tName) || !SAFE_SQL_IDENTIFIER.test(cName)) continue;
    const list = columnsByTable.get(tName) || [];
    const extraStr = String(col.extra || '').toUpperCase();
    list.push({
      name: cName,
      dataType: String(col.dataType || '').toLowerCase(),
      isPrimaryKey: String(col.columnKey || '').toUpperCase() === 'PRI',
      isGenerated: extraStr.includes('GENERATED'),
    });
    columnsByTable.set(tName, list);
  }

  const tables: LiveTableSchema[] = [];
  for (const row of tableRows || []) {
    const name = String(row.tableName || '');
    if (!SAFE_SQL_IDENTIFIER.test(name)) continue;

    let rowCount = 0;
    try {
      const [countRows]: any = await queryPool(`SELECT COUNT(*) AS cnt FROM \`${name}\``);
      rowCount = Number(countRows?.[0]?.cnt || 0);
    } catch {
      rowCount = 0;
    }

    const preset = DB_TABLE_PRESETS[name];
    const cols = columnsByTable.get(name) || [];

    tables.push({
      name,
      label: preset?.label || name.replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase()),
      group: preset?.group || 'Lainnya',
      description: preset?.description || `Tabel database MySQL (${name})`,
      rowCount,
      columnCount: cols.length,
      columns: cols,
      isAuthTable: Boolean(preset?.isAuthTable),
      isSessionTable: Boolean(preset?.isSessionTable),
      defaultBackup: preset ? Boolean(preset.defaultBackup) : true,
      defaultExport: preset ? Boolean(preset.defaultExport) : true,
    });
  }

  tables.sort((a, b) => {
    const groupDiff = (DB_GROUP_ORDER[a.group] || 99) - (DB_GROUP_ORDER[b.group] || 99);
    if (groupDiff !== 0) return groupDiff;
    return a.name.localeCompare(b.name);
  });

  return { database, tables };
}

function normalizeMysqlValueForRestore(value: any, dataType: string): any {
  if (value === undefined || value === null) return null;

  if (dataType === 'json') {
    if (typeof value === 'string') return value;
    try {
      return JSON.stringify(value);
    } catch {
      return null;
    }
  }

  if (typeof value === 'object') {
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
      return value.toISOString().slice(0, 19).replace('T', ' ');
    }
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }

  if (typeof value === 'string') {
    if ((dataType === 'datetime' || dataType === 'timestamp') && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(value)) {
      return value.slice(0, 19).replace('T', ' ');
    }
    if (dataType === 'date' && /^\d{4}-\d{2}-\d{2}T/.test(value)) {
      return value.slice(0, 10);
    }
  }

  if (typeof value === 'boolean') {
    return value ? 1 : 0;
  }

  return value;
}

function sanitizeExcelCellValue(colName: string, rawValue: any): string | number | boolean | null {
  if (rawValue === null || rawValue === undefined) return '';

  if (colName === 'avatar_url' && typeof rawValue === 'string') {
    return rawValue.startsWith('data:image/') ? '[Foto Profil Tersimpan]' : rawValue.slice(0, 120);
  }

  if (typeof rawValue === 'number') {
    return Number.isFinite(rawValue) ? rawValue : '';
  }

  if (typeof rawValue === 'boolean') {
    return rawValue;
  }

  let str = '';
  if (rawValue instanceof Date) {
    str = Number.isNaN(rawValue.getTime()) ? '' : rawValue.toISOString().slice(0, 19).replace('T', ' ');
  } else if (typeof rawValue === 'object') {
    try {
      str = JSON.stringify(rawValue);
    } catch {
      str = String(rawValue);
    }
  } else {
    str = String(rawValue);
  }

  // Neutralize Excel formula injection on string values (allow pure numeric strings handled as text safely)
  if (/^[=+\-@\t\r]/.test(str) && !/^-\d+(\.\d+)?$/.test(str.trim())) {
    return `'${str}`;
  }

  // Prevent Excel cell 32,767 char hard limit overflow
  if (str.length > 32000) {
    return `${str.slice(0, 32000)}... [dipotong]`;
  }

  return str;
}

function makeUniqueExcelSheetName(rawName: string, usedNames: Set<string>): string {
  const cleaned = rawName.replace(/[\\/*?:[\]]/g, ' ').trim() || 'Sheet';
  let candidate = cleaned.slice(0, 31).trim() || 'Sheet';
  let suffix = 2;
  while (usedNames.has(candidate.toLowerCase())) {
    const tag = ` (${suffix})`;
    candidate = `${cleaned.slice(0, Math.max(1, 31 - tag.length)).trim()}${tag}`;
    suffix += 1;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

// Protected: List live MySQL tables with row counts and metadata
app.get('/api/database/tables', async (req, res) => {
  try {
    const admin = isAdminUser(req);
    const { database, tables } = await getLiveDatabaseSchema();

    const visibleTables = tables
      .filter((t) => (admin ? true : !t.isAuthTable))
      .map((t) => ({
        name: t.name,
        label: t.label,
        group: t.group,
        description: t.description,
        rowCount: t.rowCount,
        columnCount: t.columnCount,
        isAuthTable: t.isAuthTable,
        isSessionTable: t.isSessionTable,
        defaultBackup: t.defaultBackup,
        defaultExport: t.defaultExport,
        exportableToExcel: !t.isSessionTable && (admin || !t.isAuthTable),
      }));

    res.json({
      database,
      canManageBackupRestore: admin,
      tables: visibleTables,
    });
  } catch (err: any) {
    console.error('Error listing database tables:', err);
    sendApiError(res, err, 'Gagal membaca daftar tabel database MySQL');
  }
});

// Protected (Owner/Admin only): Download MySQL backup in structured JSON (for Restore) or SQL dump
app.post('/api/database/backup', async (req, res) => {
  try {
    if (!isAdminUser(req)) {
      return res.status(403).json({
        error: 'Akses ditolak. Hanya pengguna dengan peran Owner atau Admin yang dapat membuat backup database.',
      });
    }

    const format = req.body?.format === 'sql' ? 'sql' : 'json';
    const requestedTables = Array.isArray(req.body?.tables) ? req.body.tables : null;

    const { database, tables } = await getLiveDatabaseSchema();
    const tableMap = new Map(tables.map((t) => [t.name, t]));

    let selectedTables: LiveTableSchema[];
    if (requestedTables && requestedTables.length > 0) {
      const uniqueNames: string[] = Array.from(
        new Set<string>(
          requestedTables
            .map((t: unknown) => String(t || '').trim())
            .filter((t: string): t is string => Boolean(t))
        )
      );
      selectedTables = [];
      for (const name of uniqueNames) {
        const schema = tableMap.get(name);
        if (!schema) {
          return res.status(400).json({ error: `Tabel '${name}' tidak ditemukan di database MySQL.` });
        }
        selectedTables.push(schema);
      }
    } else {
      selectedTables = tables.filter((t) => t.defaultBackup && !t.isSessionTable);
    }

    if (selectedTables.length === 0) {
      return res.status(400).json({ error: 'Pilih minimal satu tabel untuk di-backup.' });
    }

    const exportedAt = new Date().toISOString();
    const exportedBy = String((req as any).authUser?.username || (req as any).authUser?.fullName || 'admin');
    const safeDbSlug = database.replace(/[^a-zA-Z0-9_-]/g, '_');
    const stamp = formatFilenameTimestamp();

    if (format === 'json') {
      const backupTables: Record<
        string,
        {
          columns: string[];
          primaryKeys: string[];
          rowCount: number;
          rows: Record<string, any>[];
        }
      > = {};
      let totalRows = 0;

      for (const table of selectedTables) {
        const [rows]: any = await queryPool(`SELECT * FROM \`${table.name}\``);
        const safeRows = Array.isArray(rows) ? rows : [];
        totalRows += safeRows.length;
        backupTables[table.name] = {
          columns: table.columns.filter((c) => !c.isGenerated).map((c) => c.name),
          primaryKeys: table.columns.filter((c) => c.isPrimaryKey).map((c) => c.name),
          rowCount: safeRows.length,
          rows: safeRows,
        };
      }

      const payload = {
        format: BACKUP_FORMAT_ID,
        version: 1,
        database,
        exportedAt,
        exportedBy,
        tableCount: selectedTables.length,
        totalRows,
        tables: backupTables,
      };

      const filename = `backup-mysql-${safeDbSlug}-${stamp}.json`;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('X-Backup-Filename', filename);
      return res.send(JSON.stringify(payload, null, 2));
    }

    // format === 'sql' (safe server-generated dump using mysql.escape for phpMyAdmin / CLI)
    const sqlLines: string[] = [
      `-- ==============================================================`,
      `-- Backup Database MySQL: ${database}`,
      `-- Waktu Export : ${exportedAt}`,
      `-- Dibuat Oleh  : ${exportedBy}`,
      `-- Jumlah Tabel : ${selectedTables.length}`,
      `-- ==============================================================`,
      '',
      'SET NAMES utf8mb4;',
      'SET FOREIGN_KEY_CHECKS = 0;',
      '',
    ];

    for (const table of selectedTables) {
      sqlLines.push(`-- --------------------------------------------------------------`);
      sqlLines.push(`-- Tabel: \`${table.name}\``);
      sqlLines.push(`-- --------------------------------------------------------------`);

      try {
        const [createRows]: any = await queryPool(`SHOW CREATE TABLE \`${table.name}\``);
        const createSql = createRows?.[0]?.['Create Table'];
        if (typeof createSql === 'string' && createSql.trim()) {
          sqlLines.push(`DROP TABLE IF EXISTS \`${table.name}\`;`);
          sqlLines.push(`${createSql};`);
          sqlLines.push('');
        }
      } catch {
        // Fallback if SHOW CREATE TABLE is restricted
        sqlLines.push(`DELETE FROM \`${table.name}\`;`);
      }

      const writableCols = table.columns.filter((c) => !c.isGenerated);
      if (writableCols.length === 0) continue;

      const [rows]: any = await queryPool(`SELECT * FROM \`${table.name}\``);
      const safeRows = Array.isArray(rows) ? rows : [];
      if (safeRows.length === 0) {
        sqlLines.push(`-- (Tabel kosong: 0 baris)`);
        sqlLines.push('');
        continue;
      }

      const colListSql = writableCols.map((c) => `\`${c.name}\``).join(', ');
      const batchSize = 100;
      for (let i = 0; i < safeRows.length; i += batchSize) {
        const batch = safeRows.slice(i, i + batchSize);
        const valueTuples = batch.map((r: Record<string, any>) => {
          const vals = writableCols.map((col) => {
            const normalized = normalizeMysqlValueForRestore(r[col.name], col.dataType);
            return mysql.escape(normalized);
          });
          return `(${vals.join(', ')})`;
        });
        sqlLines.push(`INSERT INTO \`${table.name}\` (${colListSql}) VALUES`);
        sqlLines.push(`${valueTuples.join(',\n')};`);
      }
      sqlLines.push('');
    }

    sqlLines.push('SET FOREIGN_KEY_CHECKS = 1;');
    sqlLines.push('');

    const filename = `backup-mysql-${safeDbSlug}-${stamp}.sql`;
    res.setHeader('Content-Type', 'application/sql; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('X-Backup-Filename', filename);
    return res.send(sqlLines.join('\n'));
  } catch (err: any) {
    console.error('Error creating MySQL backup:', err);
    sendApiError(res, err, 'Gagal membuat file backup database MySQL');
  }
});

// Protected (Owner/Admin only): Safely restore structured JSON backup inside a single MySQL transaction
app.post('/api/database/restore', async (req, res) => {
  try {
    if (!isAdminUser(req)) {
      return res.status(403).json({
        error: 'Akses ditolak. Hanya pengguna dengan peran Owner atau Admin yang dapat melakukan restore database.',
      });
    }

    const backup = req.body?.backup;
    const mode = req.body?.mode === 'upsert' ? 'upsert' : 'replace';
    const requestedTables = Array.isArray(req.body?.selectedTables) ? req.body.selectedTables : null;

    if (!backup || typeof backup !== 'object' || backup.format !== BACKUP_FORMAT_ID) {
      return res.status(400).json({
        error: 'Format file backup tidak valid. Gunakan file backup JSON yang dihasilkan dari menu Backup aplikasi ini.',
      });
    }

    if (!backup.tables || typeof backup.tables !== 'object' || Array.isArray(backup.tables)) {
      return res.status(400).json({ error: 'Struktur data tabel pada file backup tidak ditemukan.' });
    }

    const { tables: liveTables } = await getLiveDatabaseSchema();
    const liveTableMap = new Map(liveTables.map((t) => [t.name, t]));

    const backupTableNames = Object.keys(backup.tables);
    const candidateNames: string[] =
      requestedTables && requestedTables.length > 0
        ? Array.from(
            new Set<string>(
              requestedTables
                .map((t: unknown) => String(t || '').trim())
                .filter((t: string): t is string => Boolean(t))
            )
          )
        : backupTableNames;

    const skippedTables: Array<{ table: string; reason: string }> = [];
    const tablesToRestore: Array<{ schema: LiveTableSchema; rows: Record<string, any>[] }> = [];

    for (const name of candidateNames) {
      if (!SAFE_SQL_IDENTIFIER.test(name)) {
        skippedTables.push({ table: name, reason: 'Nama tabel tidak valid' });
        continue;
      }
      if (name === 'user_sessions') {
        skippedTables.push({ table: name, reason: 'Dikecualikan otomatis agar sesi login aktif tetap aman' });
        continue;
      }
      const liveSchema = liveTableMap.get(name);
      if (!liveSchema) {
        skippedTables.push({ table: name, reason: 'Tabel tidak ditemukan di database MySQL saat ini' });
        continue;
      }
      const backupEntry = backup.tables[name];
      if (!backupEntry || !Array.isArray(backupEntry.rows)) {
        skippedTables.push({ table: name, reason: 'Data baris pada file backup tidak valid' });
        continue;
      }
      tablesToRestore.push({ schema: liveSchema, rows: backupEntry.rows });
    }

    if (tablesToRestore.length === 0) {
      return res.status(400).json({
        error: 'Tidak ada tabel valid yang dapat dipulihkan dari file backup ini.',
        skippedTables,
      });
    }

    const restoredSummary = await withTransaction(async (conn) => {
      const results: Array<{ table: string; label: string; restoredRows: number }> = [];
      let totalRows = 0;

      await conn.query('SET FOREIGN_KEY_CHECKS = 0');
      try {
        for (const { schema, rows } of tablesToRestore) {
          const writableCols = schema.columns.filter((c) => !c.isGenerated);
          const colTypeMap = new Map(writableCols.map((c) => [c.name, c.dataType]));

          if (mode === 'replace') {
            await conn.query(`DELETE FROM \`${schema.name}\``);
          }

          if (rows.length === 0) {
            results.push({ table: schema.name, label: schema.label, restoredRows: 0 });
            continue;
          }

          // Determine intersection of keys present in backup rows & live writable columns
          const presentKeySet = new Set<string>();
          for (const row of rows) {
            if (row && typeof row === 'object') {
              for (const k of Object.keys(row)) {
                if (colTypeMap.has(k)) {
                  presentKeySet.add(k);
                }
              }
            }
          }

          const targetCols = writableCols.filter((c) => presentKeySet.has(c.name));
          if (targetCols.length === 0) {
            results.push({ table: schema.name, label: schema.label, restoredRows: 0 });
            continue;
          }

          const colNamesSql = targetCols.map((c) => `\`${c.name}\``).join(', ');
          const rowPlaceholder = `(${targetCols.map(() => '?').join(', ')})`;

          const nonPkCols = targetCols.filter((c) => !c.isPrimaryKey);
          const upsertClause =
            mode === 'upsert'
              ? nonPkCols.length > 0
                ? ` ON DUPLICATE KEY UPDATE ${nonPkCols.map((c) => `\`${c.name}\` = VALUES(\`${c.name}\`)`).join(', ')}`
                : ` ON DUPLICATE KEY UPDATE \`${targetCols[0].name}\` = \`${targetCols[0].name}\``
              : '';

          const batchSize = 150;
          let insertedCount = 0;
          for (let i = 0; i < rows.length; i += batchSize) {
            const batch = rows.slice(i, i + batchSize).filter((r) => r && typeof r === 'object');
            if (batch.length === 0) continue;

            const placeholders = batch.map(() => rowPlaceholder).join(', ');
            const params: any[] = [];
            for (const row of batch) {
              for (const col of targetCols) {
                params.push(normalizeMysqlValueForRestore(row[col.name], col.dataType));
              }
            }

            await conn.query(
              `INSERT INTO \`${schema.name}\` (${colNamesSql}) VALUES ${placeholders}${upsertClause}`,
              params
            );
            insertedCount += batch.length;
          }

          totalRows += insertedCount;
          results.push({ table: schema.name, label: schema.label, restoredRows: insertedCount });
        }
      } finally {
        await conn.query('SET FOREIGN_KEY_CHECKS = 1');
      }

      return { results, totalRows };
    });

    res.json({
      success: true,
      mode,
      restoredAt: new Date().toISOString(),
      restoredTables: restoredSummary.results,
      skippedTables,
      totalRows: restoredSummary.totalRows,
    });
  } catch (err: any) {
    console.error('Error restoring MySQL backup:', err);
    sendApiError(res, err, 'Gagal memulihkan data backup ke MySQL (semua perubahan otomatis dibatalkan/rollback)');
  }
});

// Protected: Export selected MySQL tables to multi-sheet .xlsx Excel workbook
app.post('/api/database/export-excel', async (req, res) => {
  try {
    const admin = isAdminUser(req);
    const requestedTables = Array.isArray(req.body?.tables) ? req.body.tables : [];

    if (requestedTables.length === 0) {
      return res.status(400).json({ error: 'Pilih minimal satu tabel untuk diekspor ke Excel.' });
    }

    const { database, tables } = await getLiveDatabaseSchema();
    const tableMap = new Map(tables.map((t) => [t.name, t]));
    const uniqueNames: string[] = Array.from(
      new Set<string>(
        requestedTables
          .map((t: unknown) => String(t || '').trim())
          .filter((t: string): t is string => Boolean(t))
      )
    );

    const selectedTables: LiveTableSchema[] = [];
    for (const name of uniqueNames) {
      const schema = tableMap.get(name);
      if (!schema) {
        return res.status(400).json({ error: `Tabel '${name}' tidak ditemukan di database MySQL.` });
      }
      if (schema.isSessionTable) {
        return res.status(403).json({ error: 'Tabel sesi login aktif tidak dapat diekspor ke Excel demi keamanan.' });
      }
      if (schema.isAuthTable && !admin) {
        return res.status(403).json({
          error: `Tabel '${name}' hanya dapat diekspor oleh pengguna Owner atau Admin.`,
        });
      }
      selectedTables.push(schema);
    }

    const exportedAt = new Date();
    const exportedBy = String((req as any).authUser?.fullName || (req as any).authUser?.username || 'Pengguna');

    const workbook = new ExcelJS.Workbook();
    workbook.creator = exportedBy;
    workbook.created = exportedAt;
    workbook.modified = exportedAt;

    const usedSheetNames = new Set<string>();
    const summarySheetName = makeUniqueExcelSheetName('Ringkasan Ekspor', usedSheetNames);
    const summarySheet = workbook.addWorksheet(summarySheetName);

    summarySheet.columns = [
      { header: 'No', key: 'no', width: 8 },
      { header: 'Nama Tabel MySQL', key: 'table', width: 28 },
      { header: 'Label Data', key: 'label', width: 30 },
      { header: 'Kategori', key: 'group', width: 20 },
      { header: 'Jumlah Baris', key: 'rows', width: 16 },
      { header: 'Nama Sheet', key: 'sheet', width: 28 },
    ];

    // Summary title block
    summarySheet.spliceRows(1, 0, [
      `LAPORAN EKSPOR DATABASE MYSQL (${database})`,
    ]);
    summarySheet.spliceRows(2, 0, [
      `Diekspor oleh: ${exportedBy} | Waktu: ${exportedAt.toLocaleString('id-ID')}`,
    ]);
    summarySheet.spliceRows(3, 0, []);

    summarySheet.mergeCells('A1:F1');
    summarySheet.mergeCells('A2:F2');
    summarySheet.getCell('A1').font = { bold: true, size: 13, color: { argb: 'FF0F172A' } };
    summarySheet.getCell('A2').font = { italic: true, size: 10, color: { argb: 'FF475569' } };

    const summaryHeaderRow = summarySheet.getRow(4);
    summaryHeaderRow.height = 24;
    summaryHeaderRow.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
      cell.alignment = { vertical: 'middle', horizontal: 'left' };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FF334155' } },
        bottom: { style: 'thin', color: { argb: 'FF334155' } },
        left: { style: 'thin', color: { argb: 'FF334155' } },
        right: { style: 'thin', color: { argb: 'FF334155' } },
      };
    });

    for (let idx = 0; idx < selectedTables.length; idx += 1) {
      const table = selectedTables[idx];
      const exportCols = table.columns.filter((c) => !EXCEL_REDACTED_COLUMNS.has(c.name));
      const selectSql = exportCols.map((c) => `\`${c.name}\``).join(', ');

      const [rows]: any =
        exportCols.length > 0 ? await queryPool(`SELECT ${selectSql} FROM \`${table.name}\``) : [[]];
      const safeRows: Record<string, any>[] = Array.isArray(rows) ? rows : [];

      const sheetName = makeUniqueExcelSheetName(table.label || table.name, usedSheetNames);
      const ws = workbook.addWorksheet(sheetName, {
        views: [{ state: 'frozen', ySplit: 1 }],
      });

      const colWidths = exportCols.map((c) => Math.max(12, Math.min(36, c.name.length + 4)));

      // Add header row
      ws.addRow(exportCols.map((c) => c.name));
      const headerRow = ws.getRow(1);
      headerRow.height = 24;
      headerRow.eachCell((cell) => {
        cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FF334155' } },
          bottom: { style: 'thin', color: { argb: 'FF334155' } },
          left: { style: 'thin', color: { argb: 'FF334155' } },
          right: { style: 'thin', color: { argb: 'FF334155' } },
        };
      });

      // Add data rows
      for (let rIdx = 0; rIdx < safeRows.length; rIdx += 1) {
        const record = safeRows[rIdx];
        const values = exportCols.map((col, cIdx) => {
          const val = sanitizeExcelCellValue(col.name, record[col.name]);
          const textLen = String(val ?? '').length;
          if (textLen + 3 > colWidths[cIdx]) {
            colWidths[cIdx] = Math.min(45, textLen + 3);
          }
          return val;
        });
        const excelRow = ws.addRow(values);
        const isEven = rIdx % 2 === 1;
        excelRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
          cell.font = { size: 10, color: { argb: 'FF0F172A' } };
          if (isEven) {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
          }
          cell.border = {
            bottom: { style: 'hair', color: { argb: 'FFE2E8F0' } },
            left: { style: 'hair', color: { argb: 'FFE2E8F0' } },
            right: { style: 'hair', color: { argb: 'FFE2E8F0' } },
          };
          const colMeta = exportCols[colNumber - 1];
          if (
            colMeta &&
            typeof cell.value === 'number' &&
            ['decimal', 'double', 'float', 'int', 'bigint', 'mediumint', 'smallint'].includes(colMeta.dataType)
          ) {
            cell.alignment = { horizontal: 'right', vertical: 'middle' };
          } else {
            cell.alignment = { horizontal: 'left', vertical: 'middle' };
          }
        });
      }

      exportCols.forEach((_col, i) => {
        ws.getColumn(i + 1).width = colWidths[i];
      });

      if (exportCols.length > 0) {
        ws.autoFilter = {
          from: { row: 1, column: 1 },
          to: { row: Math.max(1, safeRows.length + 1), column: exportCols.length },
        };
      }

      const sRow = summarySheet.addRow([
        idx + 1,
        table.name,
        table.label,
        table.group,
        safeRows.length,
        sheetName,
      ]);
      sRow.eachCell((cell) => {
        cell.font = { size: 10, color: { argb: 'FF0F172A' } };
        cell.border = {
          bottom: { style: 'hair', color: { argb: 'FFCBD5E1' } },
          left: { style: 'hair', color: { argb: 'FFCBD5E1' } },
          right: { style: 'hair', color: { argb: 'FFCBD5E1' } },
        };
      });
    }

    const buffer = await workbook.xlsx.writeBuffer();
    const safeDbSlug = database.replace(/[^a-zA-Z0-9_-]/g, '_');
    const stamp = formatFilenameTimestamp(exportedAt);
    const filename = `ekspor-excel-${safeDbSlug}-${stamp}.xlsx`;

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('X-Export-Filename', filename);
    res.send(Buffer.from(buffer));
  } catch (err: any) {
    console.error('Error exporting tables to Excel:', err);
    sendApiError(res, err, 'Gagal mengekspor data tabel ke file Excel (.xlsx)');
  }
});

// Ensure /api/* routes always return JSON (never fall through to SPA HTML)
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint tidak ditemukan' });
});

app.use('/api', (err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('[API Unhandled Error]', err);
  if (!res.headersSent) {
    res.status(err?.status || 500).json({ error: err?.message || 'Internal Server Error' });
  }
});

// Mount Vite or Static Files (Standalone Node.js / Local Dev only — Vercel serves dist/ & api/ separately)
async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;

  if (process.env.NODE_ENV === 'production') {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  } else {
    app.use(express.static(path.resolve(__dirname, 'public')));
    let viteMiddleware: express.RequestHandler | null = null;
    const viteModuleName = 'vite';
    const viteReadyPromise = import(viteModuleName)
      .then(({ createServer: createViteServer }) =>
        createViteServer({
          server: {
            middlewareMode: true,
            hmr: false,
            ws: false,
            watch: null,
            allowedHosts: true,
          },
          appType: 'spa',
        })
      )
      .then((vite) => {
        viteMiddleware = vite.middlewares;
        return vite;
      })
      .catch((err) => {
        console.error('Failed to initialize Vite dev middleware:', err);
        throw err;
      });

    app.use(async (req, res, next) => {
      try {
        if (!viteMiddleware) {
          await viteReadyPromise;
        }
        return viteMiddleware!(req, res, next);
      } catch (err) {
        return next(err);
      }
    });
  }

  await ensureWorkingPool().catch((err) => {
    console.warn('[MySQL VPS] Initial connection check warning:', err?.message || err);
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Toko Bahan Tas Server] Running on http://0.0.0.0:${PORT}`);
    if (isDbConfigured) {
      console.log(`[MySQL VPS] Configured target ${activeDbConfig.host}:${activeDbConfig.port}/${activeDbConfig.database}`);
    } else {
      console.warn('[MySQL VPS] DB_HOST/DB_USER/DB_PASSWORD/DB_NAME belum diatur di Environment Variables.');
    }
  });
}

process.on('unhandledRejection', (reason) => {
  console.error('[Toko Bahan Tas Server] Unhandled Rejection:', reason);
});

export { app };
export default app;

if (!isVercel) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
