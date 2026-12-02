import dotenv from "dotenv";
dotenv.config({ override: true });
import crypto from "crypto";
import { GoogleGenAI, Type } from "@google/genai";
import express from "express";
import { createClient } from "@libsql/client";
import path from "path";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import cookieParser from "cookie-parser";
import { initTelegramBot, botStatus, ensureTelegramBotReady, ensureNewsTables, syncNewsSchedulesToDb, runEconomicNewsSchedulerTick } from "./src/lib/telegram.js";
import { getXauusdEconomicNews, fetchLiveMonitoredUsdNews } from "./src/lib/newsService.js";

const JWT_SECRET = process.env.JWT_SECRET || 'trading_journal_super_secret_key_123';

const app = express();

// Enable CORS for external websites and integrations
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  res.header("Access-Control-Allow-Headers", "Origin, X-Requested-With, Content-Type, Accept, Authorization, x-api-key");
  if (req.method === "OPTIONS") {
    return res.sendStatus(200);
  }
  next();
});

const portArgIndex = process.argv.indexOf("--port");
const argPort = portArgIndex !== -1 && process.argv[portArgIndex + 1] ? Number(process.argv[portArgIndex + 1]) : null;
const PORT = Number(process.env.PORT) || argPort || 3000;

process.on('uncaughtException', (err) => {
  console.error('Process Uncaught Exception:', err);
});
process.on('unhandledRejection', (reason) => {
  console.error('Process Unhandled Rejection:', reason);
});

app.get("/api/health", (req, res) => res.json({ status: "ok" }));
app.get('/ping', (req, res) => res.status(200).send('OK'));

app.use((req, res, next) => {
  if (typeof req.body === 'string') {
    try { req.body = JSON.parse(req.body); } catch (e) {}
    (req as any)._body = true;
  } else if (Buffer.isBuffer(req.body)) {
    try { req.body = JSON.parse(req.body.toString('utf8')); } catch (e) {}
    (req as any)._body = true;
  } else if (req.body !== undefined && req.body !== null && typeof req.body === 'object') {
    (req as any)._body = true;
  }
  next();
});
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));
app.use(cookieParser());


// Initialize LibSQL Database
let dbUrl = process.env.TURSO_DATABASE_URL || process.env.TURSO_URL || "https://jurnal-tryout-lancarkoreaa.aws-ap-northeast-1.turso.io";
// Force HTTPS for Vercel/serverless environments to avoid WebSocket hangups
if (dbUrl.startsWith('libsql://')) {
  dbUrl = dbUrl.replace('libsql://', 'https://');
}
const dbAuthToken = process.env.TURSO_AUTH_TOKEN || "eyJhbGciOiJFZERTQSIsInR5cCI6IkpXVCJ9.eyJhIjoicnciLCJpYXQiOjE3NzcyMDMwMDksImlkIjoiMDE5ZDM4MmItZjAwMS03MjlhLTliZjctODQzMGE5NjNjZGY2IiwicmlkIjoiYzRlYzU4MzctOGNhOC00NzBiLTliM2UtYjIwNDkwMDAzNmVhIn0.Ir8xBR4mR7fYLnj6HbSzsHptQjAbfygNHzY6rIRVd3t1qMa7Ktn7dXOklnNDwWg-_nom1XinUpauQRGkciWeAQ";

const dbConfig: any = { url: dbUrl };
if (dbUrl.startsWith('libsql://') || dbUrl.startsWith('https://')) {
  dbConfig.authToken = dbAuthToken;
}

const db = createClient(dbConfig);
// Initialize Telegram Bot safely
const bot = initTelegramBot(db);

// Status route for Telegram bot with live webhook info
app.get('/api/telegram/status', async (req, res) => {
  await ensureTelegramBotReady();
  let webhookInfo: any = null;
  if (bot) {
    try {
      webhookInfo = await bot.telegram.getWebhookInfo();
    } catch (err: any) {
      webhookInfo = { error: err?.message };
    }
  }
  const host = req.get('host') || '';
  const proto = (req.headers['x-forwarded-proto'] as string) || (host.includes('localhost') ? 'http' : 'https');
  const detectedUrl = host ? `${proto}://${host}/api/webhook` : null;

  res.json({
    ...botStatus,
    webhookInfo,
    detectedUrl,
    isVercel: !!(process.env.VERCEL || process.env.NOW_REGION),
  });
});

// Telegram webhook info from Telegram API
app.get('/api/telegram/webhook-info', async (req, res) => {
  if (!bot) return res.status(400).json({ error: 'Bot not configured' });
  await ensureTelegramBotReady();
  try {
    const info = await bot.telegram.getWebhookInfo();
    res.json({ success: true, info });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to get webhook info' });
  }
});

// Register or set webhook easily with HTTPS guarantee
app.all('/api/telegram/set-webhook', async (req, res) => {
  if (!bot) return res.status(400).json({ error: 'Bot not configured' });
  await ensureTelegramBotReady();
  try {
    let targetUrl = (req.query.url as string) || (req.body && req.body.url);
    if (!targetUrl) {
      const host = req.get('host') || '';
      const proto = (req.headers['x-forwarded-proto'] as string) || (host.includes('localhost') ? 'http' : 'https');
      targetUrl = `${proto}://${host}/api/webhook`;
    }
    if (targetUrl.startsWith('http://') && !targetUrl.includes('localhost')) {
      targetUrl = targetUrl.replace('http://', 'https://');
    }
    await bot.telegram.setWebhook(targetUrl, {
      allowed_updates: ['message', 'callback_query']
    });
    const info = await bot.telegram.getWebhookInfo();
    res.json({ success: true, message: `Webhook set to ${targetUrl}`, info });
  } catch (err: any) {
    console.error('Failed to set Telegram webhook:', err);
    res.status(500).json({ error: err?.message || 'Failed to set webhook' });
  }
});

// Delete webhook (reverts to long polling if needed)
app.all('/api/telegram/delete-webhook', async (req, res) => {
  if (!bot) return res.status(400).json({ error: 'Bot not configured' });
  await ensureTelegramBotReady();
  try {
    await bot.telegram.deleteWebhook({ drop_pending_updates: false });
    res.json({ success: true, message: 'Webhook deleted successfully' });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to delete webhook' });
  }
});

// Auto-configure Telegram webhook on Vercel requests if not configured yet
let webhookAutoCheckDone = false;
app.use((req, res, next) => {
  if ((process.env.VERCEL || process.env.NOW_REGION) && bot && !webhookAutoCheckDone && req.headers.host && !req.headers.host.includes('localhost')) {
    webhookAutoCheckDone = true;
    (async () => {
      try {
        await ensureTelegramBotReady();
        const info = await bot.telegram.getWebhookInfo();
        const expectedUrl = `https://${req.headers.host}/api/webhook`;
        if (info.url !== expectedUrl) {
          await bot.telegram.setWebhook(expectedUrl, { allowed_updates: ['message', 'callback_query'] });
          console.log(`⚡ Auto-synchronized Telegram Webhook to ${expectedUrl}`);
        }
      } catch (err: any) {
        console.warn('Auto webhook sync notice:', err?.message || err);
      }
    })();
  }
  next();
});

// Webhook endpoint for Vercel/Serverless (supports /api/webhook and /api/telegram/webhook)
if (bot) {
  app.post(['/api/webhook', '/api/telegram/webhook'], async (req, res) => {
    try {
      await ensureTelegramBotReady();
      let update = req.body;
      if (typeof update === 'string') {
        try { update = JSON.parse(update); } catch {}
      }
      if (update && typeof update === 'object' && update.update_id !== undefined) {
        await bot.handleUpdate(update);
      }
      if (!res.headersSent) {
        res.status(200).send('OK');
      }
    } catch (e: any) {
      console.warn('Telegram webhook callback error:', e?.message || e);
      if (!res.headersSent) {
        res.status(200).send('OK');
      }
    }
  });

  app.get(['/api/webhook', '/api/telegram/webhook'], async (req, res) => {
    await ensureTelegramBotReady();
    res.json({
      status: 'active',
      bot: botStatus.username ? `@${botStatus.username}` : 'configured',
      message: 'Telegram webhook endpoint is ready and operational.'
    });
  });
} else {
  app.all(['/api/webhook', '/api/telegram/webhook'], (req, res) => res.status(200).send('Bot not configured'));
}


// Initialize DB schema asynchronously (does not block route registration)
async function initDb() {
  try {
    await db.execute(`
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE,
        password TEXT,
        role TEXT DEFAULT 'user',
        current_mode TEXT DEFAULT 'backtest',
        discord_id TEXT,
        target_balance REAL DEFAULT 1000000,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Add current_mode column if it doesn't exist (for existing DBs)

    await db.execute(`
      CREATE TABLE IF NOT EXISTS invite_codes (
        code TEXT PRIMARY KEY,
        is_used BOOLEAN DEFAULT 0,
        used_by TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    try {
      await db.execute("ALTER TABLE users ADD COLUMN default_risk REAL DEFAULT 2.5");
    } catch (_) {}

    await db.execute(`
      CREATE TABLE IF NOT EXISTS transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER,
        type TEXT,
        amount REAL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await db.execute(`
      CREATE TABLE IF NOT EXISTS trades (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER,
        pair TEXT,
        direction TEXT DEFAULT 'Buy',
        setup_name TEXT,
        entry_price REAL,
        sl REAL,
        tp REAL,
        account_balance REAL,
        risk_percentage REAL,
        position_size REAL,
        nominal_risk REAL,
        anxiety_level INTEGER,
        checklist TEXT,
        notes TEXT,
        result TEXT DEFAULT 'Pending',
        realized_pl REAL,
        pips REAL,
        image TEXT,
        reason TEXT DEFAULT NULL,
        tv_before TEXT DEFAULT NULL,
        tv_after TEXT DEFAULT NULL,
        
        run_mode TEXT DEFAULT 'backtest',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY(user_id) REFERENCES users(id)
      )
    `);
    
    try {
      await db.execute("ALTER TABLE trades ADD COLUMN pips REAL DEFAULT NULL");
    } catch (e) {}

    try {
      await db.execute("ALTER TABLE trades ADD COLUMN session TEXT DEFAULT NULL");
    } catch (e) {}

    try {
      await db.execute("ALTER TABLE trades ADD COLUMN trade_time TEXT DEFAULT NULL");
    } catch (e) {}

    try {
      await db.execute("ALTER TABLE trades ADD COLUMN image_before TEXT DEFAULT NULL");
    } catch (e) {}

    try {
      await db.execute("ALTER TABLE trades ADD COLUMN image_after TEXT DEFAULT NULL");
    } catch (e) {}

    try {
      await db.execute("ALTER TABLE trades ADD COLUMN close_time TEXT DEFAULT NULL");
    } catch (e) {}

    try {
      await db.execute("ALTER TABLE trades ADD COLUMN commission REAL DEFAULT 0");
    } catch (e) {}

    try {
      await db.execute("ALTER TABLE trades ADD COLUMN swap REAL DEFAULT 0");
    } catch (e) {}

    try {
      await db.execute("ALTER TABLE trades ADD COLUMN fee REAL DEFAULT 0");
    } catch (e) {}

    try {
      await db.execute("ALTER TABLE trades ADD COLUMN reason TEXT DEFAULT NULL");
    } catch (e) {}

    try {
      await db.execute("ALTER TABLE trades ADD COLUMN tv_before TEXT DEFAULT NULL");
    } catch (e) {}

    try {
      await db.execute("ALTER TABLE trades ADD COLUMN tv_after TEXT DEFAULT NULL");
    } catch (e) {}

    await db.execute(`
      CREATE TABLE IF NOT EXISTS telegram_sessions (
        telegram_id TEXT PRIMARY KEY,
        active_user_id INTEGER,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await db.execute(`
      CREATE TABLE IF NOT EXISTS telegram_accounts (
        telegram_id TEXT,
        user_id INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (telegram_id, user_id)
      )
    `);

    try { await db.execute("ALTER TABLE users ADD COLUMN coins INTEGER DEFAULT 250"); } catch (e) {}
    try { await db.execute("ALTER TABLE users ADD COLUMN active_character_id TEXT DEFAULT 'jinwoo_e'"); } catch (e) {}
    try { await db.execute("ALTER TABLE users ADD COLUMN telegram_tag TEXT DEFAULT NULL"); } catch (e) {}
    try { await db.execute("ALTER TABLE users ADD COLUMN target_balance REAL DEFAULT 10800"); } catch (e) {}
    try { await db.execute("ALTER TABLE users ADD COLUMN analytics_timeframe TEXT DEFAULT 'weekly'"); } catch (e) {}
    try { await db.execute("ALTER TABLE users ADD COLUMN weekly_dd REAL DEFAULT 10.0"); } catch (e) {}
    try { await db.execute("ALTER TABLE users ADD COLUMN api_key TEXT DEFAULT NULL"); } catch (e) {}
    try { await db.execute("ALTER TABLE users ADD COLUMN be_tolerance REAL DEFAULT 1.0"); } catch (e) {}
    try { await db.execute("ALTER TABLE users ADD COLUMN theme_preference TEXT DEFAULT 'dark'"); } catch (e) {}

    // Backtest Journal tables (strictly segregated from live trading & MT5)
    await db.execute(`
      CREATE TABLE IF NOT EXISTS backtest_sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        session_name TEXT NOT NULL,
        backtest_date TEXT NOT NULL,
        instrument TEXT NOT NULL,
        timeframe TEXT NOT NULL,
        trading_session TEXT DEFAULT 'New York',
        strategy_name TEXT DEFAULT 'Breakout Retest',
        strategy TEXT DEFAULT 'Breakout Retest',
        market_bias TEXT DEFAULT 'Bullish',
        setup_type TEXT DEFAULT 'Trend Continuation',
        market_context TEXT,
        detailed_evaluation TEXT,
        strategy_eval TEXT,
        mistakes_learning TEXT,
        mistakes_notes TEXT,
        initial_notes TEXT,
        notes TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Safe column migrations for backtest_sessions
    try { await db.execute("ALTER TABLE backtest_sessions ADD COLUMN strategy_name TEXT DEFAULT 'Breakout Retest'"); } catch (e) {}
    try { await db.execute("ALTER TABLE backtest_sessions ADD COLUMN strategy TEXT DEFAULT 'Breakout Retest'"); } catch (e) {}
    try { await db.execute("ALTER TABLE backtest_sessions ADD COLUMN market_bias TEXT DEFAULT 'Bullish'"); } catch (e) {}
    try { await db.execute("ALTER TABLE backtest_sessions ADD COLUMN setup_type TEXT DEFAULT 'Trend Continuation'"); } catch (e) {}
    try { await db.execute("ALTER TABLE backtest_sessions ADD COLUMN market_context TEXT"); } catch (e) {}
    try { await db.execute("ALTER TABLE backtest_sessions ADD COLUMN detailed_evaluation TEXT"); } catch (e) {}
    try { await db.execute("ALTER TABLE backtest_sessions ADD COLUMN strategy_eval TEXT"); } catch (e) {}
    try { await db.execute("ALTER TABLE backtest_sessions ADD COLUMN mistakes_learning TEXT"); } catch (e) {}
    try { await db.execute("ALTER TABLE backtest_sessions ADD COLUMN mistakes_notes TEXT"); } catch (e) {}
    try { await db.execute("ALTER TABLE backtest_sessions ADD COLUMN initial_notes TEXT"); } catch (e) {}
    try { await db.execute("ALTER TABLE backtest_sessions ADD COLUMN notes TEXT"); } catch (e) {}

    await db.execute(`
      CREATE TABLE IF NOT EXISTS backtest_attachments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id INTEGER NOT NULL,
        user_id INTEGER DEFAULT 1,
        stage TEXT NOT NULL DEFAULT 'Entry Setup',
        image_url TEXT NOT NULL,
        image_data TEXT,
        caption TEXT,
        description TEXT,
        sort_order INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Safe column migrations for backtest_attachments
    try { await db.execute("ALTER TABLE backtest_attachments ADD COLUMN user_id INTEGER DEFAULT 1"); } catch (e) {}
    try { await db.execute("ALTER TABLE backtest_attachments ADD COLUMN image_url TEXT"); } catch (e) {}
    try { await db.execute("ALTER TABLE backtest_attachments ADD COLUMN image_data TEXT"); } catch (e) {}
    try { await db.execute("ALTER TABLE backtest_attachments ADD COLUMN caption TEXT"); } catch (e) {}
    try { await db.execute("ALTER TABLE backtest_attachments ADD COLUMN description TEXT"); } catch (e) {}
    try { await db.execute("ALTER TABLE backtest_attachments ADD COLUMN sort_order INTEGER DEFAULT 0"); } catch (e) {}

    await db.execute(`
      CREATE TABLE IF NOT EXISTS backtest_setups (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id INTEGER NOT NULL,
        user_id INTEGER DEFAULT 1,
        setup_title TEXT,
        strategy TEXT,
        setup_type TEXT,
        direction TEXT NOT NULL DEFAULT 'Buy',
        entry_price REAL,
        sl_price REAL,
        stop_loss REAL,
        tp_price REAL,
        take_profit REAL,
        risk_reward_ratio REAL,
        risk_reward REAL,
        validity TEXT DEFAULT 'Valid',
        setup_validity TEXT DEFAULT 'Valid Setup',
        outcome TEXT NOT NULL DEFAULT 'Hypothetical Win',
        hypothetical_outcome TEXT DEFAULT 'Hypothetical Win',
        hypothetical_pl REAL DEFAULT 0,
        hypothetical_pips REAL DEFAULT 0,
        notes TEXT,
        sort_order INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Safe column migrations for backtest_setups
    try { await db.execute("ALTER TABLE backtest_setups ADD COLUMN user_id INTEGER DEFAULT 1"); } catch (e) {}
    try { await db.execute("ALTER TABLE backtest_setups ADD COLUMN setup_title TEXT"); } catch (e) {}
    try { await db.execute("ALTER TABLE backtest_setups ADD COLUMN strategy TEXT"); } catch (e) {}
    try { await db.execute("ALTER TABLE backtest_setups ADD COLUMN setup_type TEXT"); } catch (e) {}
    try { await db.execute("ALTER TABLE backtest_setups ADD COLUMN sl_price REAL"); } catch (e) {}
    try { await db.execute("ALTER TABLE backtest_setups ADD COLUMN stop_loss REAL"); } catch (e) {}
    try { await db.execute("ALTER TABLE backtest_setups ADD COLUMN tp_price REAL"); } catch (e) {}
    try { await db.execute("ALTER TABLE backtest_setups ADD COLUMN take_profit REAL"); } catch (e) {}
    try { await db.execute("ALTER TABLE backtest_setups ADD COLUMN risk_reward_ratio REAL"); } catch (e) {}
    try { await db.execute("ALTER TABLE backtest_setups ADD COLUMN risk_reward REAL"); } catch (e) {}
    try { await db.execute("ALTER TABLE backtest_setups ADD COLUMN validity TEXT DEFAULT 'Valid'"); } catch (e) {}
    try { await db.execute("ALTER TABLE backtest_setups ADD COLUMN setup_validity TEXT DEFAULT 'Valid Setup'"); } catch (e) {}
    try { await db.execute("ALTER TABLE backtest_setups ADD COLUMN outcome TEXT DEFAULT 'Hypothetical Win'"); } catch (e) {}
    try { await db.execute("ALTER TABLE backtest_setups ADD COLUMN hypothetical_outcome TEXT DEFAULT 'Hypothetical Win'"); } catch (e) {}
    try { await db.execute("ALTER TABLE backtest_setups ADD COLUMN hypothetical_pl REAL DEFAULT 0"); } catch (e) {}
    try { await db.execute("ALTER TABLE backtest_setups ADD COLUMN hypothetical_pips REAL DEFAULT 0"); } catch (e) {}

    await db.execute(`
      CREATE TABLE IF NOT EXISTS user_characters (
        user_id INTEGER,
        character_id TEXT,
        unlocked_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (user_id, character_id)
      )
    `);

    await db.execute(`
      CREATE TABLE IF NOT EXISTS user_quests (
        user_id INTEGER,
        quest_id TEXT,
        claimed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (user_id, quest_id)
      )
    `);

    await ensureNewsTables(db);

    // Add run_mode column if it doesn't exist

    // Ensure singga has admin role if exists
    await db.execute("UPDATE users SET role = 'admin' WHERE username = 'singga'");

    // Ensure hidden admin aurel exists with admin role
    const aurelCheck = await db.execute("SELECT id FROM users WHERE username = 'aurel'");
    if (aurelCheck.rows.length === 0) {
      const hash = bcrypt.hashSync("aurel22", 10);
      await db.execute({
        sql: "INSERT INTO users (username, password, role) VALUES ('aurel', ?, 'admin')",
        args: [hash]
      });
    } else {
      await db.execute("UPDATE users SET role = 'admin' WHERE username = 'aurel'");
    }
  } catch (e) {
    console.error("Error initializing DB:", e);
  }
}
initDb();

// Auth Middleware: supports both httpOnly cookies and Authorization: Bearer token
const authMiddleware = (req: any, res: any, next: any) => {
  let token = req.cookies?.token;
  if (!token && req.headers?.authorization) {
    const authHeader = req.headers.authorization;
    if (authHeader.startsWith('Bearer ')) {
      token = authHeader.substring(7).trim();
    } else {
      token = authHeader.trim();
    }
  }

  if (!token) {
    return res.status(401).json({ error: 'Unauthorized: Sesi tidak valid atau telah berakhir' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Unauthorized: Token kedaluwarsa atau tidak valid' });
  }
};

const adminMiddleware = (req: any, res: any, next: any) => {
  if (req.user?.role !== 'admin') {
    return res.status(403).json({ error: 'Forbidden: Akses hanya untuk administrator' });
  }
  next();
};

// Invite hint endpoint: restricted so public users cannot generate free codes
app.get("/api/auth/invite-hint", (req, res) => {
  res.status(403).json({ error: "Kode khusus pendaftaran hanya diterbitkan oleh Admin di Akun Admin." });
});

// Auth Routes
app.post("/api/auth/register", async (req, res) => {
  try {
    const { username, password, inviteCode } = req.body || {};
    
    if (!username || !password) {
      return res.status(400).json({ error: "Username dan password wajib diisi." });
    }

    const cleanUsername = String(username).trim();
    const cleanPassword = String(password).trim();

    if (cleanUsername.length < 2) {
      return res.status(400).json({ error: "Username minimal 2 karakter." });
    }
    if (cleanPassword.length < 4) {
      return res.status(400).json({ error: "Password minimal 4 karakter." });
    }

    // STRICT VALIDATION: Kode Khusus Wajib dari Admin
    if (!inviteCode || !String(inviteCode).trim()) {
      return res.status(400).json({ 
        error: "Kode khusus dari Admin wajib diisi. Silakan hubungi Admin untuk mendapatkan kode akses pendaftaran agar terhindar dari spam." 
      });
    }

    const cleanInvite = String(inviteCode).trim().toUpperCase();
    const codeCheck = await db.execute({
      sql: "SELECT code, is_used, used_by FROM invite_codes WHERE UPPER(code) = ?",
      args: [cleanInvite]
    });

    if (codeCheck.rows.length === 0) {
      return res.status(400).json({ 
        error: "Kode khusus pendaftaran tidak valid. Silakan hubungi Admin untuk meminta kode akses pendaftaran yang sah." 
      });
    }

    const codeRow = codeCheck.rows[0] as any;
    if (codeRow.is_used) {
      return res.status(400).json({ 
        error: `Kode khusus "${cleanInvite}" sudah pernah digunakan. Setiap kode hanya berlaku untuk 1 akun. Silakan hubungi Admin.` 
      });
    }
    
    const hash = bcrypt.hashSync(cleanPassword, 10);
    let userId;
    
    try {
      const insertUser = await db.execute({
        sql: "INSERT INTO users (username, password, role) VALUES (?, ?, 'user') RETURNING id",
        args: [cleanUsername, hash]
      });
      userId = insertUser.rows[0]?.id;
    } catch (err) {
      return res.status(400).json({ error: "Username sudah terdaftar. Silakan pilih username lain." });
    }

    if (!userId) {
      const u = await db.execute({
        sql: "SELECT id FROM users WHERE LOWER(username) = LOWER(?)",
        args: [cleanUsername]
      });
      userId = u.rows[0]?.id;
    }
    
    // Mark invite code as used by this username
    await db.execute({
      sql: "UPDATE invite_codes SET is_used = 1, used_by = ? WHERE UPPER(code) = ?",
      args: [cleanUsername, cleanInvite]
    });
    
    const token = jwt.sign({ id: userId, username: cleanUsername, role: 'user' }, JWT_SECRET, { expiresIn: '30d' });
    const isHttps = req.headers?.['x-forwarded-proto'] === 'https' || Boolean((req as any).connection?.encrypted) || Boolean((req as any).socket?.encrypted);
    res.cookie('token', token, {
      httpOnly: true,
      secure: isHttps,
      sameSite: isHttps ? 'none' : 'lax',
      maxAge: 30 * 24 * 60 * 60 * 1000
    });
    
    res.json({
      token,
      user: {
        id: userId, 
        username: cleanUsername, 
        role: 'user',
        current_mode: 'backtest',
        currency: 'USD',
        prop_firm_enabled: false,
        prop_firm_balance: 1000,
        prop_firm_daily_dd: 5,
        prop_firm_max_dd: 10,
        prop_firm_target: 10,
        prop_firm_payout_total: 0,
        coins: 250,
        active_character_id: 'jinwoo_e',
        be_tolerance: 1.0,
        theme_preference: 'dark'
      }
    });
  } catch (e: any) {
    console.error("Register error:", e);
    res.status(500).json({ error: e?.message || "Terjadi kesalahan server saat mendaftar" });
  }
});

app.post("/api/auth/login", async (req, res) => {
  try {
    const { username, password } = req.body || {};

    if (!username || !password) {
      return res.status(400).json({ error: "Username dan password wajib diisi." });
    }

    const cleanUsername = String(username).trim();
    const cleanPassword = String(password);
    
    const userRes = await db.execute({
      sql: "SELECT * FROM users WHERE LOWER(username) = LOWER(?) OR username = ?",
      args: [cleanUsername, cleanUsername]
    });
    
    if (userRes.rows.length === 0) {
      return res.status(401).json({ error: "Username atau password salah." });
    }
    
    const user = userRes.rows[0] as any;
    const isValid = bcrypt.compareSync(cleanPassword, user.password as string);
    if (!isValid) {
      return res.status(401).json({ error: "Username atau password salah." });
    }
    
    const token = jwt.sign({ id: user.id, username: user.username, role: user.role }, JWT_SECRET, { expiresIn: '30d' });
    const isHttps = req.headers?.['x-forwarded-proto'] === 'https' || Boolean((req as any).connection?.encrypted) || Boolean((req as any).socket?.encrypted);
    res.cookie('token', token, {
      httpOnly: true,
      secure: isHttps,
      sameSite: isHttps ? 'none' : 'lax',
      maxAge: 30 * 24 * 60 * 60 * 1000
    });
    
    res.json({
      token,
      user: {
        id: user.id,
        username: user.username,
        role: user.role,
        current_mode: user.current_mode || 'backtest',
        currency: user.currency || 'USD',
        initial_balance: user.initial_balance || 0,
        prop_firm_enabled: Boolean(user.prop_firm_enabled),
        prop_firm_balance: user.prop_firm_balance || 1000,
        prop_firm_daily_dd: user.prop_firm_daily_dd || 5,
        prop_firm_max_dd: user.prop_firm_max_dd || 10,
        prop_firm_target: user.prop_firm_target || 10,
        prop_firm_payout_total: user.prop_firm_payout_total || 0,
        telegram_id: user.telegram_id || null,
        telegram_tag: user.telegram_tag || null,
        coins: user.coins !== undefined && user.coins !== null ? Number(user.coins) : 250,
        active_character_id: user.active_character_id || 'jinwoo_e',
        be_tolerance: user.be_tolerance !== undefined && user.be_tolerance !== null ? Number(user.be_tolerance) : 1.0,
        theme_preference: user.theme_preference || 'dark'
      }
    });
  } catch (e: any) {
    console.error("Login error:", e);
    res.status(500).json({ error: e?.message || "Terjadi kesalahan server saat login" });
  }
});


app.get("/api/auth/me", authMiddleware, async (req: any, res) => {
  try {
    const userRes = await db.execute({
      sql: "SELECT id, username, role, current_mode, currency, default_risk, prop_firm_enabled, prop_firm_balance, prop_firm_daily_dd, prop_firm_max_dd, weekly_dd, analytics_timeframe, prop_firm_target, prop_firm_payout_total, initial_balance, myfxbook_session, telegram_id, telegram_tag, coins, active_character_id, target_balance, api_key, be_tolerance, theme_preference FROM users WHERE id = ?",
      args: [req.user.id]
    });
    if (userRes.rows.length === 0) return res.status(401).json({ error: "Unauthorized" });
    const user = userRes.rows[0];
    res.json({ user: {
      id: user.id, 
      username: user.username, 
      role: user.role, 
      current_mode: user.current_mode || 'live',
      currency: user.currency || 'USD',
      default_risk: user.default_risk !== undefined && user.default_risk !== null ? Number(user.default_risk) : 2.5,
      prop_firm_enabled: Boolean(user.prop_firm_enabled),
      prop_firm_balance: user.prop_firm_balance || 1000,
      initial_balance: user.initial_balance,
      target_balance: user.target_balance ? Number(user.target_balance) : null,
      myfxbook_connected: !!user.myfxbook_session,
      prop_firm_daily_dd: user.prop_firm_daily_dd ? Number(user.prop_firm_daily_dd) : 5,
      prop_firm_max_dd: user.prop_firm_max_dd ? Number(user.prop_firm_max_dd) : 10,
      weekly_dd: user.weekly_dd ? Number(user.weekly_dd) : 10,
      analytics_timeframe: user.analytics_timeframe === 'daily' ? 'daily' : 'weekly',
      prop_firm_target: user.prop_firm_target || 10,
      prop_firm_payout_total: user.prop_firm_payout_total || 0,
      telegram_id: user.telegram_id || null,
      telegram_tag: user.telegram_tag || null,
      coins: user.coins !== undefined && user.coins !== null ? Number(user.coins) : 250,
      active_character_id: user.active_character_id || 'jinwoo_e',
      api_key: user.api_key || null,
      be_tolerance: user.be_tolerance !== undefined && user.be_tolerance !== null ? Number(user.be_tolerance) : 1.0,
      theme_preference: user.theme_preference || 'dark'
    } });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Server error" });
  }
});

app.post("/api/user/be-tolerance", authMiddleware, async (req: any, res) => {
  try {
    const rawVal = req.body.be_tolerance !== undefined ? req.body.be_tolerance : req.body.tolerance;
    const val = typeof rawVal === 'number' && rawVal >= 0 ? rawVal : parseFloat(rawVal) || 1.0;
    await db.execute({
      sql: "UPDATE users SET be_tolerance = ? WHERE id = ?",
      args: [val, req.user.id]
    });
    res.json({ success: true, be_tolerance: val });
  } catch (e) {
    console.error("Save BE tolerance error:", e);
    res.status(500).json({ error: "Server error" });
  }
});

// Update Theme Preference setting ('dark' | 'light' | 'system')
app.post("/api/user/theme", authMiddleware, async (req: any, res) => {
  try {
    const { theme_preference } = req.body;
    const clean = ['dark', 'light', 'system'].includes(theme_preference) ? theme_preference : 'dark';
    await db.execute({
      sql: "UPDATE users SET theme_preference = ? WHERE id = ?",
      args: [clean, req.user.id]
    });
    res.json({ success: true, theme_preference: clean });
  } catch (e) {
    console.error("Save theme error:", e);
    res.status(500).json({ error: "Server error" });
  }
});

// Save analytics dropdown mode and DD limits from Web UI
app.post("/api/user/analytics-settings", authMiddleware, async (req: any, res) => {
  try {
    const { analytics_timeframe, prop_firm_daily_dd, prop_firm_max_dd, weekly_dd, be_tolerance, theme_preference } = req.body;
    const cleanTimeframe = analytics_timeframe === 'daily' ? 'daily' : 'weekly';
    
    const updates: string[] = ["analytics_timeframe = ?"];
    const args: any[] = [cleanTimeframe];

    if (prop_firm_daily_dd !== undefined && prop_firm_daily_dd !== null && !isNaN(Number(prop_firm_daily_dd))) {
      updates.push("prop_firm_daily_dd = ?");
      args.push(Number(prop_firm_daily_dd));
    }
    if (prop_firm_max_dd !== undefined && prop_firm_max_dd !== null && !isNaN(Number(prop_firm_max_dd))) {
      updates.push("prop_firm_max_dd = ?");
      args.push(Number(prop_firm_max_dd));
    }
    if (weekly_dd !== undefined && weekly_dd !== null && !isNaN(Number(weekly_dd))) {
      updates.push("weekly_dd = ?");
      args.push(Number(weekly_dd));
    }
    if (be_tolerance !== undefined && be_tolerance !== null && !isNaN(Number(be_tolerance))) {
      updates.push("be_tolerance = ?");
      args.push(Math.max(0, Number(be_tolerance)));
    }
    if (theme_preference && ['dark', 'light', 'system'].includes(theme_preference)) {
      updates.push("theme_preference = ?");
      args.push(theme_preference);
    }

    args.push(req.user.id);
    await db.execute({
      sql: `UPDATE users SET ${updates.join(', ')} WHERE id = ?`,
      args
    });

    res.json({
      success: true,
      analytics_timeframe: cleanTimeframe,
      prop_firm_daily_dd: prop_firm_daily_dd ? Number(prop_firm_daily_dd) : undefined,
      prop_firm_max_dd: prop_firm_max_dd ? Number(prop_firm_max_dd) : undefined,
      weekly_dd: weekly_dd ? Number(weekly_dd) : undefined,
      be_tolerance: be_tolerance ? Number(be_tolerance) : undefined,
      theme_preference
    });
  } catch (e) {
    console.error("Save analytics settings error:", e);
    res.status(500).json({ error: "Server error" });
  }
});

// ========================================================
// API KEY MANAGEMENT & EXTERNAL WEBSITE INTEGRATION (V1)
// ========================================================

// Generate new API Key
app.post("/api/user/generate-api-key", authMiddleware, async (req: any, res) => {
  try {
    const newApiKey = "jalu_live_" + crypto.randomBytes(24).toString("hex");
    await db.execute({
      sql: "UPDATE users SET api_key = ? WHERE id = ?",
      args: [newApiKey, req.user.id]
    });
    res.json({ success: true, api_key: newApiKey });
  } catch (e) {
    console.error("Generate API key error:", e);
    res.status(500).json({ error: "Gagal membuat API Key." });
  }
});

// Revoke API Key
app.delete("/api/user/revoke-api-key", authMiddleware, async (req: any, res) => {
  try {
    await db.execute({
      sql: "UPDATE users SET api_key = NULL WHERE id = ?",
      args: [req.user.id]
    });
    res.json({ success: true });
  } catch (e) {
    console.error("Revoke API key error:", e);
    res.status(500).json({ error: "Gagal mencabut API Key." });
  }
});

// Authentication middleware for external API requests (Bearer Token / x-api-key)
const apiKeyAuthMiddleware = async (req: any, res: any, next: any) => {
  try {
    let key = req.headers['x-api-key'];
    if (!key && req.headers.authorization) {
      const auth = req.headers.authorization;
      if (auth.startsWith('Bearer ')) {
        key = auth.substring(7).trim();
      } else {
        key = auth.trim();
      }
    }
    if (!key && req.query?.api_key) {
      key = String(req.query.api_key).trim();
    }

    if (!key) {
      return res.status(401).json({
        success: false,
        error: "Missing API Key. Provide header 'x-api-key: your_key' or 'Authorization: Bearer your_key'"
      });
    }

    const userRes = await db.execute({
      sql: "SELECT * FROM users WHERE api_key = ?",
      args: [key]
    });

    if (userRes.rows.length === 0) {
      return res.status(401).json({
        success: false,
        error: "Invalid or inactive API Key. Please verify your API Key in Settings > Integrasi API"
      });
    }

    req.user = userRes.rows[0];
    next();
  } catch (e) {
    console.error("API Key Auth Error:", e);
    res.status(500).json({ success: false, error: "Authentication system error" });
  }
};

// Helper: Calculate accurate account equity & drawdown for external requests
const calculateUserAccountStats = async (user: any) => {
  const isProp = !!user.prop_firm_enabled;
  const initialBal = isProp ? (user.prop_firm_balance || 1000) : (user.initial_balance || 1000);

  const tradesRes = await db.execute({
    sql: "SELECT realized_pl, result, pips, created_at FROM trades WHERE user_id = ? AND result != 'Pending'",
    args: [user.id]
  });
  const trades = tradesRes.rows;

  let totalPL = 0;
  let wins = 0;
  let losses = 0;
  let totalPips = 0;

  trades.forEach((t: any) => {
    const pl = Number(t.realized_pl) || 0;
    totalPL += pl;
    const res = (t.result || '').toUpperCase();
    if (res === 'WIN') wins++;
    else if (res === 'LOSS') losses++;
    totalPips += (Number(t.pips) || 0);
  });

  const txRes = await db.execute({
    sql: "SELECT type, amount FROM transactions WHERE user_id = ?",
    args: [user.id]
  });
  let totalDeposit = 0;
  let totalWithdraw = 0;
  txRes.rows.forEach((tx: any) => {
    if (tx.type === 'deposit') totalDeposit += (tx.amount || 0);
    if (tx.type === 'withdrawal') totalWithdraw += (tx.amount || 0);
  });

  let currentEquity = initialBal + totalDeposit - totalWithdraw + totalPL;
  if (isProp && user.prop_firm_payout_total) {
    currentEquity -= (user.prop_firm_payout_total || 0);
  }

  // Daily Drawdown calculation (Today's gross loss)
  const now = new Date();
  const todayWibStr = new Date(now.toLocaleString("en-US", { timeZone: "Asia/Jakarta" })).toISOString().split('T')[0];
  const todayUtcStr = now.toISOString().split('T')[0];
  let todayLoss = 0;
  let todayTradesCount = 0;
  let todayPL = 0;

  trades.forEach((t: any) => {
    let d = String(t.created_at || '').trim();
    if (d && !d.includes('Z') && !/[+-]\d{2}:?\d{2}$/.test(d)) {
      d = d.replace(' ', 'T') + 'Z';
    }
    try {
      const dt = new Date(d);
      if (isNaN(dt.getTime())) return;
      const dtWibStr = new Date(dt.toLocaleString("en-US", { timeZone: "Asia/Jakarta" })).toISOString().split('T')[0];
      const dtUtcStr = dt.toISOString().split('T')[0];
      if (dtWibStr === todayWibStr || dtUtcStr === todayUtcStr) {
        todayTradesCount++;
        const pl = Number(t.realized_pl) || 0;
        todayPL += pl;
        if (pl < 0) todayLoss += Math.abs(pl);
      }
    } catch (e) {}
  });

  const dailyDDPct = user.prop_firm_daily_dd ? Number(user.prop_firm_daily_dd) : 5.0;
  const dailyMaxLoss = Math.max(25, (initialBal * dailyDDPct) / 100);
  const dailyDDRemaining = Math.max(0, dailyMaxLoss - todayLoss);
  const dailyDDUsedPct = dailyMaxLoss > 0 ? (todayLoss / dailyMaxLoss) * 100 : 0;

  const weeklyDDPct = user.prop_firm_max_dd ? Number(user.prop_firm_max_dd) : (user.weekly_dd ? Number(user.weekly_dd) : 10.0);
  const weeklyMaxLoss = Math.max(50, (initialBal * weeklyDDPct) / 100);

  const targetGoal = user.target_balance ? Number(user.target_balance) : Math.round(initialBal * 1.2);

  const status = todayLoss >= dailyMaxLoss 
    ? "BREACHED" 
    : todayLoss >= (dailyMaxLoss * 0.75) 
    ? "WARNING" 
    : "SAFE";

  return {
    initialBal,
    currentEquity: Number(currentEquity.toFixed(2)),
    totalPL: Number(totalPL.toFixed(2)),
    winRate: trades.length > 0 ? Number(((wins / trades.length) * 100).toFixed(1)) : 0,
    tradesCount: trades.length,
    wins,
    losses,
    totalPips,
    drawdown: {
      daily_limit_pct: dailyDDPct,
      daily_max_loss: Number(dailyMaxLoss.toFixed(2)),
      today_loss: Number(todayLoss.toFixed(2)),
      today_remaining_buffer: Number(dailyDDRemaining.toFixed(2)),
      today_used_pct: Number(dailyDDUsedPct.toFixed(1)),
      weekly_limit_pct: weeklyDDPct,
      weekly_max_loss: Number(weeklyMaxLoss.toFixed(2)),
      status
    },
    today: {
      trades_count: todayTradesCount,
      realized_pl: Number(todayPL.toFixed(2))
    },
    targetGoal,
    recommendations_for_ai: {
      allowed_to_trade: todayLoss < dailyMaxLoss,
      max_recommended_risk_dollar: Number(Math.max(0, Math.min(dailyDDRemaining, (initialBal * (user.default_risk || 2.5)) / 100)).toFixed(2)),
      default_risk_pct: user.default_risk || 2.5,
      notes: todayLoss >= dailyMaxLoss 
        ? "Batas Drawdown Harian telah tercapai. Disarankan kunci posisi (Circuit Breaker) hingga besok." 
        : `Sisa batas rugi aman hari ini: $${dailyDDRemaining.toFixed(2)}`
    }
  };
};

// 1. External API: GET /api/v1/account-status (Read status for AI Assistant)
app.get("/api/v1/account-status", apiKeyAuthMiddleware, async (req: any, res) => {
  try {
    const stats = await calculateUserAccountStats(req.user);
    res.json({
      success: true,
      user: {
        id: req.user.id,
        username: req.user.username,
        currency: req.user.currency || 'USD',
        role: req.user.role
      },
      account: stats
    });
  } catch (e) {
    console.error("External account-status error:", e);
    res.status(500).json({ success: false, error: "Failed to calculate account status" });
  }
});

// 2. External API: POST /api/v1/validate-trade (Pre-execution validation for AI Money Management)
app.post("/api/v1/validate-trade", apiKeyAuthMiddleware, async (req: any, res) => {
  try {
    const { pair = 'XAUUSD', direction = 'BUY', lot = 0.01, sl_pips, entry_price, sl } = req.body;
    const stats = await calculateUserAccountStats(req.user);

    let calculatedRisk = 0;
    const isNano = req.user.currency === 'NANO';
    const isCent = req.user.currency === 'USC' || isNano;
    const pipMultiplier = isNano ? 1 : isCent ? 10 : 10; // $10 per pip per 1.00 lot in standard

    let pipsAtRisk = sl_pips;
    if (!pipsAtRisk && entry_price && sl) {
      pipsAtRisk = Math.abs(entry_price - sl) * 10;
    }
    if (pipsAtRisk && !isNaN(Number(pipsAtRisk))) {
      calculatedRisk = Number(pipsAtRisk) * Number(lot) * (isNano ? 0.01 : isCent ? 0.1 : 10);
    } else {
      // Default estimate based on 30 pips
      calculatedRisk = 30 * Number(lot) * (isNano ? 0.01 : isCent ? 0.1 : 10);
    }

    const remainingDD = stats.drawdown.today_remaining_buffer;
    const equity = stats.currentEquity;
    const riskPct = equity > 0 ? (calculatedRisk / equity) * 100 : 0;

    let allowed = true;
    let reason = "APPROVED";
    let aiFeedback = `Trade ${pair} ${direction} lot ${lot} disetujui. Estimasi risiko $${calculatedRisk.toFixed(2)} (${riskPct.toFixed(1)}%) masih dalam toleransi.`;

    if (!stats.recommendations_for_ai.allowed_to_trade) {
      allowed = false;
      reason = "REJECTED_DAILY_DD_EXCEEDED";
      aiFeedback = `Trade DITOLAK oleh Money Management: Akun sudah mencapai batas Drawdown Harian ($${stats.drawdown.today_loss} / $${stats.drawdown.daily_max_loss}).`;
    } else if (calculatedRisk > remainingDD) {
      allowed = false;
      reason = "REJECTED_EXCEEDS_REMAINING_BUFFER";
      aiFeedback = `Trade DITOLAK oleh Money Management: Estimasi potensi rugi ($${calculatedRisk.toFixed(2)}) melebihi sisa buffer Drawdown hari ini ($${remainingDD.toFixed(2)}). Perkecil lot Anda!`;
    } else if (riskPct > 5.0) {
      allowed = false;
      reason = "REJECTED_EXCESSIVE_RISK_PERCENTAGE";
      aiFeedback = `Trade DITOLAK: Risiko posisi ini (${riskPct.toFixed(1)}%) melebihi batas toleransi maksimal 5% per trade.`;
    }

    res.json({
      success: true,
      validation: {
        allowed,
        reason,
        ai_feedback: aiFeedback,
        estimated_risk_dollar: Number(calculatedRisk.toFixed(2)),
        estimated_risk_pct: Number(riskPct.toFixed(1)),
        current_equity: equity,
        daily_dd_remaining_before: remainingDD,
        daily_dd_remaining_after: Number(Math.max(0, remainingDD - calculatedRisk).toFixed(2))
      }
    });
  } catch (e) {
    console.error("External validate-trade error:", e);
    res.status(500).json({ success: false, error: "Validation processing error" });
  }
});

// 3. External API: POST /api/v1/trades (Automated Trade Logging from External Web)
app.post("/api/v1/trades", apiKeyAuthMiddleware, async (req: any, res) => {
  try {
    const { 
      pair = 'XAUUSD', 
      direction = 'Buy', 
      position_size, 
      lot,
      entry_price = 0, 
      sl = 0, 
      tp = 0, 
      realized_pl, 
      pnl,
      result = 'Pending', 
      pips,
      notes = 'Auto-logged from External AI Website', 
      setup_name = 'AI Money Management',
      image,
      image_url,
      image_before,
      image_after
    } = req.body;

    const actualLot = position_size || lot || 0.01;
    const actualPL = realized_pl !== undefined ? Number(realized_pl) : (pnl !== undefined ? Number(pnl) : 0);
    let actualResult = result;
    if (!result || result === 'Pending') {
      if (actualPL > 0) actualResult = 'WIN';
      else if (actualPL < 0) actualResult = 'LOSS';
      else actualResult = 'BE';
    }

    const isWin = String(actualResult).toUpperCase() === 'WIN';
    const isNano = req.user.currency === 'NANO';
    let calculatedPips = pips;
    if (calculatedPips === undefined || calculatedPips === null) {
      // Basic pips approximation if not sent
      if (entry_price > 0 && tp > 0) {
        calculatedPips = Math.round(Math.abs(entry_price - tp) * 10);
        if (!isWin && calculatedPips > 0) calculatedPips = -calculatedPips;
      } else {
        const pipVal = actualLot * (isNano ? 0.01 : 10);
        calculatedPips = pipVal > 0 ? Math.round(actualPL / pipVal) : 0;
      }
    }

    const finalImage = image || image_url || null;

    const ins = await db.execute({
      sql: `INSERT INTO trades (
        user_id, pair, direction, setup_name, entry_price, sl, tp, 
        account_balance, risk_percentage, position_size, result, realized_pl, pips,
        image, image_url, image_before, image_after, has_image, notes, run_mode, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
      args: [
        req.user.id,
        pair.toUpperCase(),
        direction.toUpperCase() === 'BUY' ? 'Buy' : 'Sell',
        setup_name,
        Number(entry_price) || 0,
        Number(sl) || 0,
        Number(tp) || 0,
        req.user.default_risk || 2.5,
        Number(actualLot),
        actualResult,
        actualPL,
        Number(calculatedPips) || 0,
        finalImage,
        finalImage,
        image_before || null,
        image_after || null,
        finalImage ? 1 : 0,
        notes,
        'live'
      ]
    });

    const newTradeId = ins.lastInsertRowid !== undefined && ins.lastInsertRowid !== null ? Number(ins.lastInsertRowid) : 0;
    const updatedStats = await calculateUserAccountStats(req.user);

    // Send instant Telegram notification if user has linked Telegram!
    if (bot && req.user.telegram_id) {
      try {
        const signPL = actualPL >= 0 ? '+' : '';
        const sym = req.user.currency === 'IDR' ? 'Rp ' : '$';
        const msg = 
          `🤖 <b>[TRADE DARI WEB AI EKSTERNAL]</b>\n` +
          `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
          `🆔 <b>ID:</b> #${newTradeId} | 👤 <b>Akun:</b> <code>${req.user.username}</code>\n` +
          `📈 <b>Pair:</b> <b>${pair.toUpperCase()}</b> (${direction.toUpperCase()})\n` +
          `📦 <b>Lot:</b> ${actualLot}\n` +
          `🏆 <b>Status:</b> <b>${actualResult}</b>\n` +
          `💰 <b>P/L:</b> <b>${signPL}${sym}${actualPL.toFixed(2)}</b> (${calculatedPips >= 0 ? '+' : ''}${calculatedPips} Pips)\n` +
          `🧠 <b>Catatan:</b> <i>${notes}</i>\n` +
          `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
          `⚡ <b>Equity Terkini:</b> <b>${sym}${updatedStats.currentEquity.toFixed(2)}</b>\n` +
          `🛡️ <b>Sisa Buffer DD:</b> <b>${sym}${updatedStats.drawdown.today_remaining_buffer.toFixed(2)}</b>`;
        
        await bot.telegram.sendMessage(req.user.telegram_id, msg, { parse_mode: 'HTML' }).catch(() => {});
      } catch (tgErr) {
        console.error("Failed to push Telegram alert for external trade:", tgErr);
      }
    }

    res.json({
      success: true,
      trade_id: newTradeId,
      message: "Trade successfully recorded in journal and synced!",
      trade: {
        id: newTradeId,
        pair: pair.toUpperCase(),
        direction,
        lot: actualLot,
        result: actualResult,
        realized_pl: actualPL,
        pips: calculatedPips,
        notes
      },
      updated_account: {
        current_equity: updatedStats.currentEquity,
        drawdown_status: updatedStats.drawdown.status,
        today_remaining_buffer: updatedStats.drawdown.today_remaining_buffer
      }
    });
  } catch (e) {
    console.error("External trade insert error:", e);
    res.status(500).json({ success: false, error: "Failed to save trade to journal" });
  }
});

// 4. External API: GET /api/v1/trades (Read recent trades)
app.get("/api/v1/trades", apiKeyAuthMiddleware, async (req: any, res) => {
  try {
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string, 10) || 20));
    const tradesRes = await db.execute({
      sql: "SELECT id, pair, direction, position_size, entry_price, sl, tp, result, realized_pl, pips, setup_name, notes, reason, tv_before, tv_after, created_at FROM trades WHERE user_id = ? ORDER BY COALESCE(datetime(created_at), created_at) DESC LIMIT ?",
      args: [req.user.id, limit]
    });
    res.json({
      success: true,
      count: tradesRes.rows.length,
      trades: tradesRes.rows
    });
  } catch (e) {
    console.error("External get trades error:", e);
    res.status(500).json({ success: false, error: "Failed to retrieve trades" });
  }
});

app.post("/api/auth/target-goal", authMiddleware, async (req: any, res) => {
  try {
    const { target_balance } = req.body;
    await db.execute({
      sql: "UPDATE users SET target_balance = ? WHERE id = ?",
      args: [target_balance, req.user.id]
    });
    res.json({ success: true, target_balance });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Server error" });
  }
});

app.post("/api/auth/telegram-tag", authMiddleware, async (req: any, res) => {
  try {
    const { telegram_tag, telegram_id } = req.body;
    let cleanTag = telegram_tag ? String(telegram_tag).trim().replace(/^@/, '') : null;
    let cleanId = telegram_id ? String(telegram_id).trim() : null;

    await db.execute({
      sql: "UPDATE users SET telegram_tag = ?, telegram_id = COALESCE(?, telegram_id) WHERE id = ?",
      args: [cleanTag, cleanId, req.user.id]
    });

    if (cleanId) {
      await db.execute({
        sql: "INSERT OR REPLACE INTO telegram_sessions (telegram_id, active_user_id) VALUES (?, ?)",
        args: [cleanId, req.user.id]
      });
      await db.execute({
        sql: "INSERT OR IGNORE INTO telegram_accounts (telegram_id, user_id) VALUES (?, ?)",
        args: [cleanId, req.user.id]
      });
    }

    res.json({ success: true, telegram_tag: cleanTag, telegram_id: cleanId });
  } catch (e) {
    console.error("Save telegram tag error:", e);
    res.status(500).json({ error: "Server error" });
  }
});

app.post("/api/auth/currency", authMiddleware, async (req: any, res) => {
  try {
    const { currency } = req.body;
    if (!['USD', 'USC', 'NANO', 'IDR'].includes(currency)) {
      return res.status(400).json({ error: "Invalid currency" });
    }
    await db.execute({
      sql: "UPDATE users SET currency = ? WHERE id = ?",
      args: [currency, req.user.id]
    });
    res.json({ success: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Server error" });
  }
});

app.post("/api/auth/balance", authMiddleware, async (req: any, res) => {
  try {
    const { initial_balance } = req.body;
    await db.execute({
      sql: "UPDATE users SET initial_balance = ? WHERE id = ?",
      args: [initial_balance, req.user.id]
    });
    res.json({ success: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Server error" });
  }
});

app.post("/api/auth/prop-firm-payout", authMiddleware, async (req: any, res) => {
  try {
    const { amount } = req.body;
    await db.execute({
      sql: "UPDATE users SET prop_firm_payout_total = prop_firm_payout_total + ? WHERE id = ?",
      args: [amount, req.user.id]
    });
    res.json({ success: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Server error" });
  }
});

app.post("/api/auth/prop-firm", authMiddleware, async (req: any, res) => {
  try {
    const { prop_firm_enabled, prop_firm_balance, prop_firm_daily_dd, prop_firm_max_dd, prop_firm_target } = req.body;
    await db.execute({
      sql: "UPDATE users SET prop_firm_enabled = ?, prop_firm_balance = ?, prop_firm_daily_dd = ?, prop_firm_max_dd = ?, prop_firm_target = ? WHERE id = ?",
      args: [prop_firm_enabled ? 1 : 0, prop_firm_balance, prop_firm_daily_dd, prop_firm_max_dd, prop_firm_target, req.user.id]
    });
    res.json({ success: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Server error" });
  }
});

app.post("/api/auth/mode", authMiddleware, async (req: any, res) => {
  try {
    const { mode } = req.body;
    if (!['backtest', 'live'].includes(mode)) {
      return res.status(400).json({ error: "Invalid mode" });
    }
    await db.execute({
      sql: "UPDATE users SET current_mode = ? WHERE id = ?",
      args: [mode, req.user.id]
    });
    res.json({ success: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Server error" });
  }
});

app.post("/api/auth/logout", (req, res) => {
  res.clearCookie('token', { httpOnly: true, secure: true, sameSite: 'none' });
  res.json({ success: true });
});

app.get("/api/admin/invites", authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const invites = await db.execute("SELECT i.*, u.username as used_by_username FROM invite_codes i LEFT JOIN users u ON i.used_by = u.username ORDER BY i.created_at DESC");
    res.json({ invites: invites.rows });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Server error" });
  }
});


app.post("/api/admin/invites", authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const { customCode } = req.body || {};
    let code = (customCode && String(customCode).trim())
      ? String(customCode).trim().toUpperCase()
      : 'TRADER' + Math.floor(1000 + Math.random() * 9000);

    // Clean code string (only alphanumeric)
    code = code.replace(/[^A-Z0-9_-]/g, '');
    if (code.length < 3) {
      return res.status(400).json({ error: "Kode khusus minimal 3 karakter." });
    }

    const existing = await db.execute({
      sql: "SELECT code FROM invite_codes WHERE UPPER(code) = UPPER(?)",
      args: [code]
    });
    if (existing.rows.length > 0) {
      return res.status(400).json({ error: `Kode "${code}" sudah terdaftar.` });
    }

    await db.execute({
      sql: "INSERT INTO invite_codes (code, is_used) VALUES (?, 0)",
      args: [code]
    });
    res.json({ success: true, code });
  } catch (e: any) {
    console.error(e);
    res.status(500).json({ error: e?.message || "Server error" });
  }
});

app.delete("/api/admin/invites/:code", authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const code = String(req.params.code).trim().toUpperCase();
    await db.execute({
      sql: "DELETE FROM invite_codes WHERE UPPER(code) = UPPER(?)",
      args: [code]
    });
    res.json({ success: true, message: `Kode "${code}" berhasil dihapus.` });
  } catch (e: any) {
    console.error(e);
    res.status(500).json({ error: e?.message || "Server error" });
  }
});

app.get("/api/admin/users", authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const users = await db.execute("SELECT id, username, role, created_at FROM users WHERE LOWER(username) != 'aurel' ORDER BY created_at DESC");
    res.json({ users: users.rows });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Server error" });
  }
});

app.post("/api/admin/users/:id/password", authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const { password } = req.body;
    if (!password || password.length < 4) {
      return res.status(400).json({ error: "Password must be at least 4 characters" });
    }
    const hashedPassword = await bcrypt.hash(password, 10);
    await db.execute({
      sql: "UPDATE users SET password = ? WHERE id = ?",
      args: [hashedPassword, req.params.id]
    });
    res.json({ success: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Server error" });
  }
});

app.delete("/api/admin/users/:id", authMiddleware, adminMiddleware, async (req: any, res) => {
  try {
    const targetId = Number(req.params.id);
    if (!targetId || isNaN(targetId)) {
      return res.status(400).json({ error: "ID pengguna tidak valid." });
    }

    if (targetId === Number(req.user.id)) {
      return res.status(400).json({ error: "Tidak dapat menghapus akun Anda sendiri." });
    }

    const check = await db.execute({
      sql: "SELECT id, username, role FROM users WHERE id = ?",
      args: [targetId]
    });

    if (check.rows.length === 0) {
      return res.status(404).json({ error: "Pengguna tidak ditemukan." });
    }

    const targetUser = check.rows[0] as any;
    if (targetUser.role === 'admin' || targetUser.username?.toLowerCase() === 'singga' || targetUser.username?.toLowerCase() === 'aurel') {
      return res.status(403).json({ error: "Akun administrator tidak dapat dihapus. Hanya akun biasa yang dapat dihapus." });
    }

    // Cascade delete across all tables
    await db.execute({ sql: "DELETE FROM trades WHERE user_id = ?", args: [targetId] }).catch(() => {});
    await db.execute({ sql: "DELETE FROM transactions WHERE user_id = ?", args: [targetId] }).catch(() => {});
    await db.execute({ sql: "DELETE FROM telegram_accounts WHERE user_id = ?", args: [targetId] }).catch(() => {});
    await db.execute({ sql: "DELETE FROM telegram_sessions WHERE active_user_id = ?", args: [targetId] }).catch(() => {});
    await db.execute({ sql: "DELETE FROM user_characters WHERE user_id = ?", args: [targetId] }).catch(() => {});
    await db.execute({ sql: "DELETE FROM user_quests WHERE user_id = ?", args: [targetId] }).catch(() => {});
    await db.execute({ sql: "UPDATE invite_codes SET is_used = 0, used_by = NULL WHERE used_by = ?", args: [targetUser.username] }).catch(() => {});

    // Finally delete user record
    await db.execute({ sql: "DELETE FROM users WHERE id = ?", args: [targetId] });

    res.json({ success: true, message: `Akun pengguna "${targetUser.username}" berhasil dihapus secara permanen.` });
  } catch (e: any) {
    console.error("Delete user error:", e);
    res.status(500).json({ error: "Gagal menghapus user dari database." });
  }
});

// Endpoint to reset account data (trades, depo/wd transactions, quests)
app.post("/api/account/reset", authMiddleware, async (req: any, res) => {
  try {
    const userId = Number(req.user.id);
    await db.execute({ sql: "DELETE FROM trades WHERE user_id = ?", args: [userId] }).catch(() => {});
    await db.execute({ sql: "DELETE FROM transactions WHERE user_id = ?", args: [userId] }).catch(() => {});
    await db.execute({ sql: "DELETE FROM user_quests WHERE user_id = ?", args: [userId] }).catch(() => {});
    await db.execute({ sql: "DELETE FROM user_characters WHERE user_id = ?", args: [userId] }).catch(() => {});
    res.json({ success: true, message: "Seluruh riwayat trade, deposit, dan penarikan berhasil direset." });
  } catch (e: any) {
    console.error("Account reset error:", e);
    res.status(500).json({ error: "Gagal mereset data akun." });
  }
});

// API Routes

app.post("/api/trades/bulk", authMiddleware, async (req: any, res) => {
  try {
    const { trades } = req.body;
    if (!Array.isArray(trades)) {
      return res.status(400).json({ error: "Invalid data format" });
    }

    const userRes = await db.execute({
      sql: "SELECT current_mode FROM users WHERE id = ?",
      args: [req.user.id]
    });
    const modeToUse = userRes.rows.length > 0 ? userRes.rows[0].current_mode : 'backtest';

    let successCount = 0;
    for (const trade of trades) {
      const safeNum = (val: any, fallback: number | null = null) => {
        if (val === undefined || val === null || val === '') return fallback;
        const n = Number(val);
        return Number.isFinite(n) ? n : fallback;
      };
      await db.execute({
        sql: `INSERT INTO trades (
          user_id, pair, direction, setup_name, entry_price, sl, tp, account_balance, risk_percentage, position_size, nominal_risk, anxiety_level, checklist, notes, reason, result, realized_pl, image, image_before, image_after, tv_before, tv_after, run_mode, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          req.user.id, 
          trade.pair || null, 
          trade.direction || 'Buy', 
          trade.setup_name || trade.reason || 'bgg', 
          safeNum(trade.entry_price, null), 
          safeNum(trade.sl, null), 
          safeNum(trade.tp, null), 
          safeNum(trade.account_balance, 1000), 
          safeNum(trade.risk_percentage, 2.5), 
          safeNum(trade.position_size, 0), 
          safeNum(trade.nominal_risk, 0), 
          safeNum(trade.anxiety_level, 5), 
          trade.checklist ? JSON.stringify(trade.checklist) : '[]', 
          trade.notes || trade.reason || null, 
          trade.reason || null,
          trade.result || 'Pending', 
          safeNum(trade.realized_pl, null),
          trade.image || trade.tv_before || trade.tv_after || null,
          trade.image_before || trade.tv_before || null,
          trade.image_after || trade.tv_after || null,
          trade.tv_before || null,
          trade.tv_after || null,
          modeToUse,
          trade.created_at || new Date().toISOString()
        ]
      });
      successCount++;
    }

    res.json({ success: true, count: successCount });
  } catch (error) {
    console.error("Bulk import error:", error);
    res.status(500).json({ error: "Failed to import trades" });
  }
});

app.post("/api/trades", authMiddleware, async (req: any, res) => {
  try {
    const {
      pair,
      setup_name,
      entry_price,
      sl,
      tp,
      account_balance,
      risk_percentage,
      position_size,
      nominal_risk,
      anxiety_level,
      checklist,
      notes,
      reason,
      result,
      realized_pl,
      pips,
      direction,
      image,
      image_before,
      image_after,
      tv_before,
      tv_after,
      run_mode,
      session,
      trade_time,
      close_time,
      created_at
    } = req.body;

    const userRes = await db.execute({
      sql: "SELECT current_mode FROM users WHERE id = ?",
      args: [req.user.id]
    });
    const modeToUse = run_mode || (userRes.rows.length > 0 ? userRes.rows[0].current_mode : 'backtest');
    const finalTvBefore = tv_before || null;
    const finalTvAfter = tv_after || null;
    const finalImageBefore = image_before || finalTvBefore || image || null;
    const finalImageAfter = image_after || finalTvAfter || null;
    const primaryImage = finalImageBefore || finalImageAfter || null;
    const finalReason = reason || null;
    const finalNotes = notes || finalReason || null;
    const safePips = pips !== undefined && pips !== null && pips !== '' && Number.isFinite(Number(pips)) ? Number(pips) : null;
    const explicitCreatedAt = created_at && String(created_at).trim() ? String(created_at).trim() : new Date().toISOString();

    const resultDb = await db.execute({
      sql: `INSERT INTO trades (
        user_id, pair, direction, setup_name, entry_price, sl, tp, account_balance, risk_percentage, position_size, nominal_risk, anxiety_level, checklist, notes, reason, result, realized_pl, pips, image, image_before, image_after, tv_before, tv_after, run_mode, session, trade_time, close_time, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        req.user.id, 
        pair || 'XAUUSD', 
        direction || 'Buy', 
        setup_name || 'Price Action XAUUSD', 
        entry_price !== undefined ? entry_price : null, 
        sl !== undefined ? sl : null, 
        tp !== undefined ? tp : null, 
        account_balance !== undefined ? account_balance : null, 
        risk_percentage !== undefined ? risk_percentage : null, 
        position_size !== undefined ? position_size : null, 
        nominal_risk !== undefined ? nominal_risk : null, 
        anxiety_level !== undefined ? anxiety_level : null, 
        checklist ? JSON.stringify(checklist) : '[]', 
        finalNotes, 
        finalReason,
        result || 'Pending', 
        realized_pl !== undefined ? realized_pl : null, 
        safePips,
        primaryImage, 
        finalImageBefore,
        finalImageAfter,
        finalTvBefore,
        finalTvAfter,
        modeToUse,
        session || null,
        trade_time || null,
        close_time || null,
        explicitCreatedAt
      ]
    });

    res.status(201).json({ id: Number(resultDb.lastInsertRowid) });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to create trade" });
  }
});

app.get("/api/transactions", authMiddleware, async (req: any, res) => {
  try {
    const result = await db.execute({
      sql: "SELECT * FROM transactions WHERE user_id = ? ORDER BY created_at ASC",
      args: [req.user.id]
    });
    res.json(result.rows);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to fetch transactions" });
  }
});

app.post("/api/transactions", authMiddleware, async (req: any, res) => {
  try {
    const { type, amount } = req.body;
    if (!['deposit', 'withdrawal'].includes(type) || !amount || amount <= 0) {
      return res.status(400).json({ error: "Invalid transaction data" });
    }
    await db.execute({
      sql: "INSERT INTO transactions (user_id, type, amount) VALUES (?, ?, ?)",
      args: [req.user.id, type, amount]
    });
    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to add transaction" });
  }
});

app.get("/api/trades", authMiddleware, async (req: any, res) => {
  try {
    const userRes = await db.execute({
      sql: "SELECT current_mode FROM users WHERE id = ?",
      args: [req.user.id]
    });
    const currentMode = userRes.rows.length > 0 ? userRes.rows[0].current_mode : 'backtest';

    const result = await db.execute({
      sql: "SELECT * FROM trades WHERE user_id = ? ORDER BY COALESCE(datetime(created_at), created_at) DESC",
      args: [req.user.id]
    });
    
    const trades = result.rows.map(row => {
      const rowObj: any = { ...row };
      for (const [key, value] of Object.entries(rowObj)) {
        if (typeof value === 'bigint') {
          rowObj[key] = Number(value);
        }
      }
      return {
        ...rowObj,
        checklist: JSON.parse(rowObj.checklist as string || "[]")
      };
    });
    
    res.json(trades);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to fetch trades" });
  }
});

app.put("/api/trades/:id", authMiddleware, async (req: any, res) => {
  try {
    const { id } = req.params;
    const { result, realized_pl, pips, notes, reason, image, image_before, image_after, tv_before, tv_after, session, trade_time, close_time } = req.body;

    const imgBefore = image_before !== undefined ? image_before : (tv_before !== undefined ? tv_before : (image !== undefined ? image : null));
    const imgAfter = image_after !== undefined ? image_after : (tv_after !== undefined ? tv_after : null);
    const primaryImg = imgBefore || imgAfter || (image !== undefined ? image : null);
    const safePips = pips !== undefined && pips !== null && pips !== '' && Number.isFinite(Number(pips)) ? Number(pips) : null;
    
    await db.execute({
      sql: `UPDATE trades SET 
        result = ?, 
        realized_pl = ?, 
        pips = CASE WHEN ? IS NOT NULL THEN ? ELSE pips END,
        notes = ?, 
        reason = CASE WHEN ? IS NOT NULL THEN ? ELSE reason END,
        image = CASE WHEN ? IS NOT NULL THEN ? ELSE image END,
        image_before = CASE WHEN ? IS NOT NULL THEN ? ELSE image_before END,
        image_after = CASE WHEN ? IS NOT NULL THEN ? ELSE image_after END,
        tv_before = CASE WHEN ? IS NOT NULL THEN ? ELSE tv_before END,
        tv_after = CASE WHEN ? IS NOT NULL THEN ? ELSE tv_after END,
        session = CASE WHEN ? IS NOT NULL THEN ? ELSE session END,
        trade_time = CASE WHEN ? IS NOT NULL THEN ? ELSE trade_time END,
        close_time = CASE WHEN ? IS NOT NULL THEN ? ELSE close_time END
      WHERE id = ? AND user_id = ?`,
      args: [
        result, 
        realized_pl !== undefined ? realized_pl : null, 
        safePips,
        safePips,
        notes !== undefined ? notes : null,
        reason !== undefined ? reason : null,
        reason !== undefined ? reason : null,
        primaryImg,
        primaryImg,
        imgBefore,
        imgBefore,
        imgAfter,
        imgAfter,
        tv_before !== undefined ? tv_before : null,
        tv_before !== undefined ? tv_before : null,
        tv_after !== undefined ? tv_after : null,
        tv_after !== undefined ? tv_after : null,
        session !== undefined ? session : null,
        session !== undefined ? session : null,
        trade_time !== undefined ? trade_time : null,
        trade_time !== undefined ? trade_time : null,
        close_time !== undefined ? close_time : null,
        close_time !== undefined ? close_time : null,
        id, 
        req.user.id
      ]
    });
    
    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to update trade" });
  }
});

// Economic News Endpoint (XAUUSD focused, with passed/upcoming detection & DB schedule sync)
app.get("/api/news", async (req, res) => {
  try {
    const filter = (req.query.filter as string) || 'xauusd';
    const status = (req.query.status as string) || 'all'; // all | passed | upcoming
    const force = req.query.refresh === 'true';

    let news = await getXauusdEconomicNews(force);
    fetchLiveMonitoredUsdNews(force)
      .then((live) => syncNewsSchedulesToDb(db, live))
      .catch(() => {});

    if (status === 'passed') {
      news = news.filter(n => n.is_passed);
    } else if (status === 'upcoming') {
      news = news.filter(n => !n.is_passed);
    }

    if (filter === 'high') {
      news = news.filter(n => String(n.impact).toLowerCase() === 'high');
    }

    res.json({
      success: true,
      count: news.length,
      filter,
      status,
      news
    });
  } catch (error: any) {
    console.error("Fetch news error:", error);
    res.status(500).json({ error: "Failed to fetch economic news" });
  }
});

// Cron / Scheduled Post-Release Check Endpoint (checks +1m, +2m, +3m+ Actual releases & sends grouped Telegram alerts)
app.all(["/api/cron/news", "/api/news/check-releases"], async (req, res) => {
  try {
    await ensureTelegramBotReady();
    const result = await runEconomicNewsSchedulerTick(db, bot);
    res.json({ success: true, ...result });
  } catch (error: any) {
    console.error("News cron check error:", error);
    res.status(500).json({ error: error?.message || "Failed to execute news release check" });
  }
});

app.delete("/api/trades/date/:dateStr", authMiddleware, async (req: any, res) => {
  try {
    const { dateStr } = req.params; // format: YYYY-MM-DD
    const allTrades = await db.execute({
      sql: "SELECT id, created_at FROM trades WHERE user_id = ?",
      args: [req.user.id]
    });
    
    const idsToDelete = allTrades.rows
      .filter(row => {
         try {
           let raw = String(row.created_at || '').trim();
           if (raw && !raw.includes('Z') && !/[+-]\d{2}:?\d{2}$/.test(raw)) {
             raw = raw.replace(' ', 'T') + 'Z';
           }
           const d = new Date(raw);
           if (isNaN(d.getTime())) return String(row.created_at).startsWith(dateStr);
           const wibDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(d);
           return wibDate === dateStr || d.toISOString().split('T')[0] === dateStr;
         } catch(e) {
           return String(row.created_at).startsWith(dateStr);
         }
      })
      .map(row => row.id);
      
    if (idsToDelete.length > 0) {
      for (const id of idsToDelete) {
        await db.execute({
          sql: "DELETE FROM trades WHERE id = ? AND user_id = ?",
          args: [id, req.user.id]
        });
      }
    }
    
    res.json({ success: true, deletedCount: idsToDelete.length });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to delete trades for this date" });
  }
});


app.delete("/api/trades/:id", authMiddleware, async (req: any, res) => {
  try {
    const { id } = req.params;
    await db.execute({
      sql: "DELETE FROM trades WHERE id = ? AND user_id = ?",
      args: [Number(id), req.user.id]
    });
    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to delete trade" });
  }
});

// ==========================================
// BACKTEST JOURNAL ENDPOINTS (ISOLATED FROM REAL DATA)
// ==========================================

// Get list of backtest sessions with search, filters, and aggregated preview stats
app.get("/api/backtests", authMiddleware, async (req: any, res) => {
  try {
    const { search, instrument, timeframe, trading_session, strategy_name } = req.query;
    let query = "SELECT * FROM backtest_sessions WHERE user_id = ?";
    const args: any[] = [req.user.id];

    if (instrument && instrument !== 'all') {
      query += " AND UPPER(instrument) = UPPER(?)";
      args.push(instrument);
    }
    if (timeframe && timeframe !== 'all') {
      query += " AND timeframe = ?";
      args.push(timeframe);
    }
    if (trading_session && trading_session !== 'all') {
      query += " AND trading_session = ?";
      args.push(trading_session);
    }
    if (strategy_name && strategy_name !== 'all') {
      query += " AND strategy_name = ?";
      args.push(strategy_name);
    }
    if (search && String(search).trim()) {
      const term = `%${String(search).trim()}%`;
      query += " AND (session_name LIKE ? OR initial_notes LIKE ? OR market_context LIKE ? OR strategy_name LIKE ?)";
      args.push(term, term, term, term);
    }

    query += " ORDER BY backtest_date DESC, id DESC";

    const sessionsRes = await db.execute({ sql: query, args });
    const sessions = sessionsRes.rows as any[];

    const resultSessions = await Promise.all(sessions.map(async (s) => {
      const setupsRes = await db.execute({
        sql: "SELECT id, setup_title, direction, entry_price, sl_price, tp_price, risk_reward_ratio, validity, outcome, hypothetical_pl, hypothetical_pips, notes FROM backtest_setups WHERE session_id = ? ORDER BY id ASC",
        args: [s.id]
      });
      const attachmentsRes = await db.execute({
        sql: "SELECT id, stage, image_url, caption FROM backtest_attachments WHERE session_id = ? ORDER BY id ASC",
        args: [s.id]
      });

      const setups = setupsRes.rows as any[];
      const attachments = attachmentsRes.rows as any[];

      const hypoWins = setups.filter(st => st.outcome === 'Hypothetical Win').length;
      const hypoLosses = setups.filter(st => st.outcome === 'Hypothetical Loss').length;
      const hypoBEs = setups.filter(st => st.outcome === 'Hypothetical BE').length;
      const missed = setups.filter(st => st.outcome === 'Missed Opportunity').length;
      const invalid = setups.filter(st => st.outcome === 'Invalid Setup').length;

      return {
        ...s,
        setups_count: setups.length,
        attachments_count: attachments.length,
        primary_image: attachments[0]?.image_url || null,
        attachments,
        setups,
        stats: {
          hypoWins,
          hypoLosses,
          hypoBEs,
          missed,
          invalid,
          simWinRate: (hypoWins + hypoLosses) > 0 ? Number(((hypoWins / (hypoWins + hypoLosses)) * 100).toFixed(1)) : 0
        }
      };
    }));

    res.json({ success: true, count: resultSessions.length, sessions: resultSessions });
  } catch (e: any) {
    console.error("Fetch backtests error:", e);
    res.status(500).json({ error: "Failed to fetch backtest sessions" });
  }
});

// Get aggregated Backtest stats for dashboard header
app.get("/api/backtests/stats", authMiddleware, async (req: any, res) => {
  try {
    const userSessions = await db.execute({
      sql: "SELECT id FROM backtest_sessions WHERE user_id = ?",
      args: [req.user.id]
    });
    const sessionIds = userSessions.rows.map((r: any) => r.id);

    if (sessionIds.length === 0) {
      return res.json({
        totalSessions: 0,
        totalSetups: 0,
        hypoWins: 0,
        hypoLosses: 0,
        hypoBEs: 0,
        missed: 0,
        invalid: 0,
        simWinRate: 0,
        avgRR: 0,
        totalHypoPL: 0
      });
    }

    const placeholders = sessionIds.map(() => '?').join(',');
    const setupsRes = await db.execute({
      sql: `SELECT id, outcome, risk_reward_ratio, hypothetical_pl, hypothetical_pips FROM backtest_setups WHERE session_id IN (${placeholders})`,
      args: sessionIds
    });
    const setups = setupsRes.rows as any[];

    let hypoWins = 0;
    let hypoLosses = 0;
    let hypoBEs = 0;
    let missed = 0;
    let invalid = 0;
    let totalRR = 0;
    let rrCount = 0;
    let totalHypoPL = 0;

    setups.forEach(st => {
      const oc = st.outcome;
      if (oc === 'Hypothetical Win') hypoWins++;
      else if (oc === 'Hypothetical Loss') hypoLosses++;
      else if (oc === 'Hypothetical BE') hypoBEs++;
      else if (oc === 'Missed Opportunity') missed++;
      else if (oc === 'Invalid Setup') invalid++;

      if (st.risk_reward_ratio && Number(st.risk_reward_ratio) > 0) {
        totalRR += Number(st.risk_reward_ratio);
        rrCount++;
      }
      if (st.hypothetical_pl) {
        totalHypoPL += Number(st.hypothetical_pl);
      }
    });

    const decisive = hypoWins + hypoLosses;
    const simWinRate = decisive > 0 ? Number(((hypoWins / decisive) * 100).toFixed(1)) : 0;
    const avgRR = rrCount > 0 ? Number((totalRR / rrCount).toFixed(2)) : 0;

    res.json({
      totalSessions: sessionIds.length,
      totalSetups: setups.length,
      hypoWins,
      hypoLosses,
      hypoBEs,
      missed,
      invalid,
      simWinRate,
      avgRR,
      totalHypoPL: Number(totalHypoPL.toFixed(2))
    });
  } catch (e: any) {
    console.error("Backtest stats error:", e);
    res.status(500).json({ error: "Failed to compute backtest stats" });
  }
});

// Get single backtest session detail with all attachments & setups
app.get("/api/backtests/:id", authMiddleware, async (req: any, res) => {
  try {
    const sRes = await db.execute({
      sql: "SELECT * FROM backtest_sessions WHERE id = ? AND user_id = ?",
      args: [req.params.id, req.user.id]
    });
    if (sRes.rows.length === 0) return res.status(404).json({ error: "Backtest session not found" });
    const session = sRes.rows[0];

    const attRes = await db.execute({
      sql: "SELECT * FROM backtest_attachments WHERE session_id = ? ORDER BY id ASC",
      args: [session.id]
    });
    const setRes = await db.execute({
      sql: "SELECT * FROM backtest_setups WHERE session_id = ? ORDER BY id ASC",
      args: [session.id]
    });

    res.json({
      session,
      attachments: attRes.rows,
      setups: setRes.rows
    });
  } catch (e: any) {
    res.status(500).json({ error: "Failed to fetch session detail" });
  }
});

const parseSafeNum = (val: any, fallback: number | null = null): number | null => {
  if (val === undefined || val === null || val === '') return fallback;
  if (typeof val === 'string') {
    if (val.includes(':')) {
      const parts = val.split(':');
      val = parts[parts.length - 1];
    }
    val = val.replace(/[^0-9.-]/g, '');
  }
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
};

// Create new Backtest Session
app.post("/api/backtests", authMiddleware, async (req: any, res) => {
  try {
    const {
      session_name,
      backtest_date,
      instrument,
      timeframe,
      trading_session,
      strategy_name,
      market_bias,
      setup_type,
      market_context,
      detailed_evaluation,
      mistakes_learning,
      initial_notes,
      attachments = [],
      setups = []
    } = req.body;

    if (!session_name || !instrument) {
      return res.status(400).json({ error: "Session name and instrument are required" });
    }

    const strat = (strategy_name || 'Breakout Retest').trim();
    const evalNotes = detailed_evaluation ? detailed_evaluation.trim() : null;
    const mistNotes = mistakes_learning ? mistakes_learning.trim() : null;
    const initNotes = initial_notes ? initial_notes.trim() : null;

    const ins = await db.execute({
      sql: `INSERT INTO backtest_sessions (
        user_id, session_name, backtest_date, instrument, timeframe, trading_session, strategy_name, strategy, market_bias, setup_type, market_context, detailed_evaluation, strategy_eval, mistakes_learning, mistakes_notes, initial_notes, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      args: [
        req.user.id,
        session_name.trim(),
        backtest_date || new Date().toISOString().split('T')[0],
        instrument.trim().toUpperCase(),
        timeframe || 'M15',
        trading_session || 'New York',
        strat,
        strat,
        market_bias || 'Bullish',
        setup_type || 'Trend Continuation',
        market_context ? market_context.trim() : null,
        evalNotes,
        evalNotes,
        mistNotes,
        mistNotes,
        initNotes,
        initNotes
      ]
    });

    let sessionId = ins.rows[0]?.id ? Number(ins.rows[0]?.id) : Number(ins.lastInsertRowid);
    if (!sessionId || isNaN(sessionId)) {
      const fb = await db.execute({
        sql: "SELECT id FROM backtest_sessions WHERE user_id = ? ORDER BY id DESC LIMIT 1",
        args: [req.user.id]
      });
      sessionId = Number(fb.rows[0]?.id);
    }

    // Save attachments
    if (Array.isArray(attachments)) {
      for (let i = 0; i < attachments.length; i++) {
        const att = attachments[i];
        const imgUrl = att?.image_url || att?.image_data;
        if (imgUrl) {
          const cap = att.caption || att.description || null;
          await db.execute({
            sql: "INSERT INTO backtest_attachments (session_id, user_id, stage, image_url, image_data, caption, description, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            args: [sessionId, req.user.id || 1, att.stage || 'Entry Setup', imgUrl, imgUrl, cap, cap, i]
          });
        }
      }
    }

    // Save setups with safe finite number parsing (prevents NaN from crashing Libsql)
    if (Array.isArray(setups)) {
      for (let i = 0; i < setups.length; i++) {
        const st = setups[i];
        const entryPrice = parseSafeNum(st.entry_price);
        const slPrice = parseSafeNum(st.sl_price || st.stop_loss);
        const tpPrice = parseSafeNum(st.tp_price || st.take_profit);
        const rrRatio = parseSafeNum(st.risk_reward_ratio || st.risk_reward);
        const hypoPL = parseSafeNum(st.hypothetical_pl, 0);
        const hypoPips = parseSafeNum(st.hypothetical_pips, 0);
        const outc = st.outcome || st.hypothetical_outcome || 'Hypothetical Win';
        const val = st.validity || st.setup_validity || 'Valid';

        await db.execute({
          sql: `INSERT INTO backtest_setups (
            session_id, user_id, setup_title, strategy, setup_type, direction, entry_price, sl_price, stop_loss, tp_price, take_profit, risk_reward_ratio, risk_reward, validity, setup_validity, outcome, hypothetical_outcome, hypothetical_pl, hypothetical_pips, notes, sort_order
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            sessionId,
            req.user.id || 1,
            st.setup_title || `Setup ${i + 1}`,
            strat,
            setup_type || 'Trend Continuation',
            st.direction || 'Buy',
            entryPrice,
            slPrice,
            slPrice,
            tpPrice,
            tpPrice,
            rrRatio,
            rrRatio,
            val,
            val,
            outc,
            outc,
            hypoPL,
            hypoPips,
            st.notes || null,
            i
          ]
        });
      }
    }

    res.status(201).json({ success: true, id: sessionId });
  } catch (e: any) {
    console.error("Create backtest error:", e);
    res.status(500).json({ error: e?.message || "Failed to create backtest session" });
  }
});

// Update Backtest Session
app.put("/api/backtests/:id", authMiddleware, async (req: any, res) => {
  try {
    const { id } = req.params;
    const {
      session_name,
      backtest_date,
      instrument,
      timeframe,
      trading_session,
      strategy_name,
      market_bias,
      setup_type,
      market_context,
      detailed_evaluation,
      mistakes_learning,
      initial_notes,
      attachments,
      setups
    } = req.body;

    const check = await db.execute({
      sql: "SELECT id FROM backtest_sessions WHERE id = ? AND user_id = ?",
      args: [id, req.user.id]
    });
    if (check.rows.length === 0) return res.status(404).json({ error: "Session not found" });

    const strat = (strategy_name || 'Breakout Retest').trim();
    const evalNotes = detailed_evaluation ? detailed_evaluation.trim() : null;
    const mistNotes = mistakes_learning ? mistakes_learning.trim() : null;
    const initNotes = initial_notes ? initial_notes.trim() : null;

    await db.execute({
      sql: `UPDATE backtest_sessions SET
        session_name = ?,
        backtest_date = ?,
        instrument = ?,
        timeframe = ?,
        trading_session = ?,
        strategy_name = ?,
        strategy = ?,
        market_bias = ?,
        setup_type = ?,
        market_context = ?,
        detailed_evaluation = ?,
        strategy_eval = ?,
        mistakes_learning = ?,
        mistakes_notes = ?,
        initial_notes = ?,
        notes = ?,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND user_id = ?`,
      args: [
        session_name.trim(),
        backtest_date,
        instrument.trim().toUpperCase(),
        timeframe,
        trading_session,
        strat,
        strat,
        market_bias,
        setup_type,
        market_context ? market_context.trim() : null,
        evalNotes,
        evalNotes,
        mistNotes,
        mistNotes,
        initNotes,
        initNotes,
        id,
        req.user.id
      ]
    });

    if (attachments !== undefined && Array.isArray(attachments)) {
      await db.execute({ sql: "DELETE FROM backtest_attachments WHERE session_id = ?", args: [id] });
      for (let i = 0; i < attachments.length; i++) {
        const att = attachments[i];
        const imgUrl = att?.image_url || att?.image_data;
        if (imgUrl) {
          const cap = att.caption || att.description || null;
          await db.execute({
            sql: "INSERT INTO backtest_attachments (session_id, user_id, stage, image_url, image_data, caption, description, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            args: [id, req.user.id || 1, att.stage || 'Entry Setup', imgUrl, imgUrl, cap, cap, i]
          });
        }
      }
    }

    if (setups !== undefined && Array.isArray(setups)) {
      await db.execute({ sql: "DELETE FROM backtest_setups WHERE session_id = ?", args: [id] });
      for (let i = 0; i < setups.length; i++) {
        const st = setups[i];
        const entryPrice = parseSafeNum(st.entry_price);
        const slPrice = parseSafeNum(st.sl_price || st.stop_loss);
        const tpPrice = parseSafeNum(st.tp_price || st.take_profit);
        const rrRatio = parseSafeNum(st.risk_reward_ratio || st.risk_reward);
        const hypoPL = parseSafeNum(st.hypothetical_pl, 0);
        const hypoPips = parseSafeNum(st.hypothetical_pips, 0);
        const rawOutcome = st.outcome || st.hypothetical_outcome || 'Hypothetical Win';
        const rawValidity = st.validity || st.setup_validity || 'Valid';

        await db.execute({
          sql: `INSERT INTO backtest_setups (
            session_id, user_id, setup_title, strategy, setup_type, direction, entry_price, sl_price, stop_loss, tp_price, take_profit, risk_reward_ratio, risk_reward, validity, setup_validity, outcome, hypothetical_outcome, hypothetical_pl, hypothetical_pips, notes, sort_order
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            id,
            req.user.id || 1,
            st.setup_title || `Setup ${i + 1}`,
            strat,
            setup_type || 'Trend Continuation',
            st.direction || 'Buy',
            entryPrice,
            slPrice,
            slPrice,
            tpPrice,
            tpPrice,
            rrRatio,
            rrRatio,
            rawValidity,
            rawValidity,
            rawOutcome,
            rawOutcome,
            hypoPL,
            hypoPips,
            st.notes || null,
            i
          ]
        });
      }
    }

    res.json({ success: true });
  } catch (e: any) {
    console.error("Update backtest error:", e);
    res.status(500).json({ error: e?.message || "Failed to update backtest session" });
  }
});

// Delete Backtest Session
app.delete("/api/backtests/:id", authMiddleware, async (req: any, res) => {
  try {
    const { id } = req.params;
    await db.execute({ sql: "DELETE FROM backtest_attachments WHERE session_id = ?", args: [id] }).catch(() => {});
    await db.execute({ sql: "DELETE FROM backtest_setups WHERE session_id = ?", args: [id] }).catch(() => {});
    await db.execute({
      sql: "DELETE FROM backtest_sessions WHERE id = ? AND user_id = ?",
      args: [id, req.user.id]
    });
    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e?.message || "Failed to delete backtest session" });
  }
});

// Duplicate Backtest Session
app.post("/api/backtests/:id/duplicate", authMiddleware, async (req: any, res) => {
  try {
    const { id } = req.params;
    const sRes = await db.execute({
      sql: "SELECT * FROM backtest_sessions WHERE id = ? AND user_id = ?",
      args: [id, req.user.id]
    });
    if (sRes.rows.length === 0) return res.status(404).json({ error: "Session not found" });
    const s = sRes.rows[0] as any;

    const strat = s.strategy_name || s.strategy || 'Breakout Retest';
    const evalNotes = s.detailed_evaluation || s.strategy_eval || null;
    const mistNotes = s.mistakes_learning || s.mistakes_notes || null;
    const initNotes = s.initial_notes || s.notes || null;

    const ins = await db.execute({
      sql: `INSERT INTO backtest_sessions (
        user_id, session_name, backtest_date, instrument, timeframe, trading_session, strategy_name, strategy, market_bias, setup_type, market_context, detailed_evaluation, strategy_eval, mistakes_learning, mistakes_notes, initial_notes, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      args: [
        req.user.id,
        `${s.session_name} (Copy)`,
        s.backtest_date,
        s.instrument,
        s.timeframe,
        s.trading_session,
        strat,
        strat,
        s.market_bias,
        s.setup_type,
        s.market_context,
        evalNotes,
        evalNotes,
        mistNotes,
        mistNotes,
        initNotes,
        initNotes
      ]
    });
    let newSessionId = ins.rows[0]?.id ? Number(ins.rows[0]?.id) : Number(ins.lastInsertRowid);
    if (!newSessionId || isNaN(newSessionId)) {
      const fb = await db.execute({
        sql: "SELECT id FROM backtest_sessions WHERE user_id = ? ORDER BY id DESC LIMIT 1",
        args: [req.user.id]
      });
      newSessionId = Number(fb.rows[0]?.id);
    }

    const atts = await db.execute({ sql: "SELECT * FROM backtest_attachments WHERE session_id = ?", args: [id] });
    for (let i = 0; i < atts.rows.length; i++) {
      const a = atts.rows[i] as any;
      const img = a.image_url || a.image_data;
      const cap = a.caption || a.description || null;
      await db.execute({
        sql: "INSERT INTO backtest_attachments (session_id, user_id, stage, image_url, image_data, caption, description, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        args: [newSessionId, req.user.id || 1, a.stage || 'Entry Setup', img, img, cap, cap, i]
      });
    }

    const setups = await db.execute({ sql: "SELECT * FROM backtest_setups WHERE session_id = ?", args: [id] });
    for (let i = 0; i < setups.rows.length; i++) {
      const st = setups.rows[i] as any;
      const sl = parseSafeNum(st.sl_price || st.stop_loss);
      const tp = parseSafeNum(st.tp_price || st.take_profit);
      const rr = parseSafeNum(st.risk_reward_ratio || st.risk_reward);
      const val = st.validity || st.setup_validity || 'Valid';
      const outc = st.outcome || st.hypothetical_outcome || 'Hypothetical Win';

      await db.execute({
        sql: `INSERT INTO backtest_setups (
          session_id, user_id, setup_title, strategy, setup_type, direction, entry_price, sl_price, stop_loss, tp_price, take_profit, risk_reward_ratio, risk_reward, validity, setup_validity, outcome, hypothetical_outcome, hypothetical_pl, hypothetical_pips, notes, sort_order
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          newSessionId,
          req.user.id || 1,
          st.setup_title || `Setup ${i + 1}`,
          strat,
          s.setup_type || 'Trend Continuation',
          st.direction,
          parseSafeNum(st.entry_price),
          sl,
          sl,
          tp,
          tp,
          rr,
          rr,
          val,
          val,
          outc,
          outc,
          parseSafeNum(st.hypothetical_pl, 0),
          parseSafeNum(st.hypothetical_pips, 0),
          st.notes || null,
          i
        ]
      });
    }

    res.json({ success: true, id: newSessionId });
  } catch (e: any) {
    console.error("Duplicate backtest error:", e);
    res.status(500).json({ error: e?.message || "Failed to duplicate backtest session" });
  }
});

// Add catchall for /api 404 to guarantee JSON
app.use("/api", (req, res) => {
  res.status(404).json({ error: `API Route Not Found: ${req.method} ${req.url}` });
});

// Global error handler
app.use((err: any, req: any, res: any, next: any) => {
  console.error("Unhandled API error:", err);
  res.status(err.status || 500).json({ error: err?.message || "Internal Server Error" });
});



// Setup Vite & Static Files asynchronously
async function setupVite() {
  if (process.env.VERCEL || process.env.NOW_REGION || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.VERCEL_ENV) return;
  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const viteMod = "vite";
    const { createServer: createViteServer } = await import(/* @vite-ignore */ viteMod);
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
       res.sendFile(path.join(distPath, "index.html"));
    });
  }

  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
    
    // Telegram Keep-Alive / Anti-Cold Start
    setInterval(() => {
      try {
        fetch(`http://localhost:${PORT}/api/health`).catch(() => {});
      } catch (e) {}
    }, 4 * 60 * 1000); // ping every 4 mins
  });

  server.on("error", (err: any) => {
    if (err.code === "EADDRINUSE") {
      console.warn(`Port ${PORT} in use, handling gracefully.`);
    } else {
      console.error("Server error:", err);
    }
  });
}

if (!process.env.VERCEL && !process.env.NOW_REGION && !process.env.AWS_LAMBDA_FUNCTION_NAME && !process.env.VERCEL_ENV) {
  setupVite();
}

export default app;
