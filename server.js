// server.ts
import dotenv from "dotenv";
import crypto from "crypto";
import express from "express";
import { createClient } from "@libsql/client";
import path from "path";
import jwt from "jsonwebtoken";
import bcrypt2 from "bcryptjs";
import cookieParser from "cookie-parser";

// src/lib/telegram.ts
import { Telegraf, Markup } from "telegraf";
import { message } from "telegraf/filters";
import bcrypt from "bcryptjs";

// src/lib/newsService.ts
var BENCHMARK_XAUUSD_NEWS = [
  // --- PASSED EVENTS (1 Month Window: early/mid October 2026) ---
  {
    id: "xau-2026-10-02-nfp",
    title: "Non-Farm Employment Change (NFP)",
    country: "USD",
    date: "2026-10-02T08:30:00-04:00",
    impact: "High",
    forecast: "145K",
    previous: "159K",
    actual: "254K"
  },
  {
    id: "xau-2026-10-02-unemp",
    title: "Unemployment Rate",
    country: "USD",
    date: "2026-10-02T08:30:00-04:00",
    impact: "High",
    forecast: "4.2%",
    previous: "4.2%",
    actual: "4.1%"
  },
  {
    id: "xau-2026-10-05-ism-serv",
    title: "ISM Services PMI",
    country: "USD",
    date: "2026-10-05T10:00:00-04:00",
    impact: "High",
    forecast: "51.7",
    previous: "51.5",
    actual: "54.9"
  },
  {
    id: "xau-2026-10-07-fomc-min",
    title: "FOMC Meeting Minutes",
    country: "USD",
    date: "2026-10-07T14:00:00-04:00",
    impact: "High",
    forecast: "",
    previous: ""
  },
  {
    id: "xau-2026-10-09-cpi-core",
    title: "Core CPI m/m",
    country: "USD",
    date: "2026-10-09T08:30:00-04:00",
    impact: "High",
    forecast: "0.2%",
    previous: "0.3%",
    actual: "0.3%"
  },
  {
    id: "xau-2026-10-09-cpi-yoy",
    title: "CPI y/y",
    country: "USD",
    date: "2026-10-09T08:30:00-04:00",
    impact: "High",
    forecast: "2.3%",
    previous: "2.5%",
    actual: "2.4%"
  },
  {
    id: "xau-2026-10-10-ppi-core",
    title: "Core PPI m/m",
    country: "USD",
    date: "2026-10-10T08:30:00-04:00",
    impact: "High",
    forecast: "0.2%",
    previous: "0.3%",
    actual: "0.2%"
  },
  {
    id: "xau-2026-10-12-powell",
    title: "Fed Chair Powell Speaks",
    country: "USD",
    date: "2026-10-12T13:20:00-04:00",
    impact: "High",
    forecast: "",
    previous: ""
  },
  {
    id: "xau-2026-10-13-claims",
    title: "Unemployment Claims",
    country: "USD",
    date: "2026-10-13T08:30:00-04:00",
    impact: "Medium",
    forecast: "242K",
    previous: "258K",
    actual: "241K"
  },
  // --- CURRENT / UPCOMING EVENTS (Mid & Late October 2026) ---
  {
    id: "xau-2026-10-15-retail-core",
    title: "Core Retail Sales m/m",
    country: "USD",
    date: "2026-10-15T08:30:00-04:00",
    impact: "High",
    forecast: "0.6%",
    previous: "1.4%"
  },
  {
    id: "xau-2026-10-15-retail",
    title: "Retail Sales m/m",
    country: "USD",
    date: "2026-10-15T08:30:00-04:00",
    impact: "High",
    forecast: "0.3%",
    previous: "1.2%"
  },
  {
    id: "xau-2026-10-15-philly",
    title: "Philly Fed Manufacturing Index",
    country: "USD",
    date: "2026-10-15T08:30:00-04:00",
    impact: "Medium",
    forecast: "28.2",
    previous: "37.8"
  },
  {
    id: "xau-2026-10-15-claims-new",
    title: "Unemployment Claims",
    country: "USD",
    date: "2026-10-15T08:30:00-04:00",
    impact: "Medium",
    forecast: "199K",
    previous: "197K"
  },
  {
    id: "xau-2026-10-15-fed-chair",
    title: "Fed Chairman Speaks on Monetary Policy",
    country: "USD",
    date: "2026-10-15T23:30:00-04:00",
    impact: "High",
    forecast: "",
    previous: ""
  },
  {
    id: "xau-2026-10-22-pmi-flash",
    title: "Flash Manufacturing PMI",
    country: "USD",
    date: "2026-10-22T09:45:00-04:00",
    impact: "High",
    forecast: "47.5",
    previous: "47.3"
  },
  {
    id: "xau-2026-10-22-serv-flash",
    title: "Flash Services PMI",
    country: "USD",
    date: "2026-10-22T09:45:00-04:00",
    impact: "High",
    forecast: "55.0",
    previous: "55.2"
  },
  {
    id: "xau-2026-10-28-gdp-adv",
    title: "Advance GDP q/q",
    country: "USD",
    date: "2026-10-28T08:30:00-04:00",
    impact: "High",
    forecast: "3.0%",
    previous: "3.0%"
  },
  {
    id: "xau-2026-10-29-core-pce",
    title: "Core PCE Price Index m/m (Fed Inflation Gauge)",
    country: "USD",
    date: "2026-10-29T08:30:00-04:00",
    impact: "High",
    forecast: "0.2%",
    previous: "0.1%"
  },
  {
    id: "xau-2026-10-30-employment-cost",
    title: "Employment Cost Index q/q",
    country: "USD",
    date: "2026-10-30T08:30:00-04:00",
    impact: "Medium",
    forecast: "0.9%",
    previous: "0.9%"
  }
];
var cachedCombinedNews = null;
function isXauusdImpact(country, title, impact) {
  const cUpper = (country || "").toUpperCase();
  const tUpper = (title || "").toUpperCase();
  const impUpper = (impact || "").toLowerCase();
  if (cUpper !== "USD" && !tUpper.includes("GOLD") && !tUpper.includes("XAU")) {
    return false;
  }
  if (impUpper !== "high" && impUpper !== "medium") {
    return false;
  }
  return true;
}
function formatNewsItem(raw) {
  const evDate = new Date(raw.date);
  const now = Date.now();
  const isPassed = !isNaN(evDate.getTime()) ? evDate.getTime() <= now : false;
  let time_wib = "-";
  let date_wib = "-";
  if (!isNaN(evDate.getTime())) {
    date_wib = evDate.toLocaleDateString("id-ID", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Jakarta"
    });
    time_wib = evDate.toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Jakarta"
    }).replace(".", ":") + " WIB";
  }
  const generatedId = raw.id || `news-${raw.country}-${raw.title.replace(/[^a-zA-Z0-9]/g, "")}-${raw.date.substring(0, 10)}`;
  return {
    id: generatedId,
    title: raw.title,
    country: raw.country.toUpperCase(),
    date: raw.date,
    impact: raw.impact,
    forecast: raw.forecast || "",
    previous: raw.previous || "",
    actual: raw.actual || "",
    is_passed: isPassed,
    time_wib,
    date_wib,
    is_xauusd: isXauusdImpact(raw.country, raw.title, raw.impact)
  };
}
async function getXauusdEconomicNews(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && cachedCombinedNews && now - cachedCombinedNews.fetchedAt < 5 * 60 * 1e3) {
    return cachedCombinedNews.data.map((item) => {
      const evTime = new Date(item.date).getTime();
      return {
        ...item,
        is_passed: !isNaN(evTime) ? evTime <= Date.now() : item.is_passed
      };
    });
  }
  const newsMap = /* @__PURE__ */ new Map();
  for (const b of BENCHMARK_XAUUSD_NEWS) {
    const formatted = formatNewsItem(b);
    newsMap.set(formatted.title.toLowerCase() + "-" + formatted.date.substring(0, 10), formatted);
  }
  try {
    const res = await fetch("https://nfs.faireconomy.media/ff_calendar_thisweek.json", {
      headers: { "User-Agent": "Mozilla/5.0 (TelegramTradingJournalBot/2.0)" }
    });
    if (res.ok) {
      const liveData = await res.json();
      if (Array.isArray(liveData)) {
        for (const item of liveData) {
          if (isXauusdImpact(item.country, item.title, item.impact)) {
            const formatted = formatNewsItem(item);
            newsMap.set(formatted.title.toLowerCase() + "-" + formatted.date.substring(0, 10), formatted);
          }
        }
      }
    }
  } catch (err) {
    console.warn("Could not fetch live ForexFactory calendar, using benchmark dataset:", err);
  }
  const allEvents = Array.from(newsMap.values()).sort((a, b) => {
    return new Date(a.date).getTime() - new Date(b.date).getTime();
  });
  cachedCombinedNews = {
    data: allEvents,
    fetchedAt: now
  };
  return allEvents;
}

// src/lib/telegram.ts
function escapeHtml(text) {
  if (text === null || text === void 0) return "";
  return String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
var sendOrEdit = async (ctx, msg, useBackButton = false, customButtons) => {
  try {
    if (ctx.callbackQuery) {
      ctx.answerCbQuery().catch(() => {
      });
    }
    const extra = { parse_mode: "HTML" };
    const rows = [];
    if (customButtons && customButtons.length > 0) {
      rows.push(...customButtons);
    }
    if (useBackButton) {
      rows.push([{ text: "\u{1F519} Kembali ke Menu Utama", callback_data: "cmd_menu" }]);
    }
    if (rows.length > 0) {
      extra.reply_markup = { inline_keyboard: rows };
    }
    if (ctx.callbackQuery) {
      await ctx.editMessageText(msg, extra).catch((err) => {
        const errMsg = err?.description || err?.message || "";
        if (errMsg.includes("message is not modified") || errMsg.includes("query is too old")) {
          return;
        }
        return ctx.reply(msg, extra).catch(() => {
        });
      });
    } else {
      await ctx.reply(msg, extra);
    }
  } catch (err) {
    const errMsg = err?.description || err?.message || "";
    if (!errMsg.includes("message is not modified")) {
      console.error("sendOrEdit error:", err);
    }
  }
};
function calculatePips(pair, entry, exitPrice, pl, lot, isWin, isNano = false) {
  const p = (pair || "XAUUSD").toUpperCase();
  const safeLot = lot > 0 ? lot : 0.01;
  if (pl !== 0 && safeLot > 0) {
    let pipValuePerLot = isNano ? 1 : 10;
    if (p.includes("BTC") || p.includes("ETH")) {
      pipValuePerLot = isNano ? 0.1 : 1;
    } else if (p.includes("JPY")) {
      pipValuePerLot = isNano ? 0.85 : 8.5;
    }
    const pipWorth = safeLot * pipValuePerLot;
    if (pipWorth > 0) {
      const calculatedPips = Math.round(Math.abs(pl) / pipWorth * 10) / 10;
      if (calculatedPips > 0 && calculatedPips < 5e4) {
        return pl >= 0 ? calculatedPips : -calculatedPips;
      }
    }
  }
  if (entry > 0 && exitPrice > 0 && Math.abs(exitPrice - entry) > 0) {
    let multiplier = 100;
    if (p.includes("JPY")) multiplier = 100;
    else if (p.includes("EUR") || p.includes("GBP") || p.includes("AUD") || p.includes("NZD") || p.includes("CAD") || p.includes("CHF") || p.includes("USD") && !p.includes("XAU") && !p.includes("BTC") && !p.includes("ETH")) {
      multiplier = 1e4;
    } else if (p.includes("BTC") || p.includes("ETH")) multiplier = 1;
    const diff = Math.round(Math.abs(exitPrice - entry) * multiplier * 10) / 10;
    if (diff > 0 && diff < 5e4) return isWin ? diff : -diff;
  }
  return Math.round(pl);
}
var getCurrencyFlag = (country) => {
  switch ((country || "").toUpperCase()) {
    case "USD":
      return "\u{1F1FA}\u{1F1F8}";
    case "EUR":
      return "\u{1F1EA}\u{1F1FA}";
    case "GBP":
      return "\u{1F1EC}\u{1F1E7}";
    case "JPY":
      return "\u{1F1EF}\u{1F1F5}";
    case "AUD":
      return "\u{1F1E6}\u{1F1FA}";
    case "CAD":
      return "\u{1F1E8}\u{1F1E6}";
    case "CHF":
      return "\u{1F1E8}\u{1F1ED}";
    case "NZD":
      return "\u{1F1F3}\u{1F1FF}";
    case "CNY":
      return "\u{1F1E8}\u{1F1F3}";
    default:
      return "\u{1F310}";
  }
};
var getNewsImpactBadge = (impact) => {
  switch ((impact || "").toLowerCase()) {
    case "high":
      return "\u{1F534} <b>[HIGH]</b>";
    case "medium":
      return "\u{1F7E0} <b>[MED]</b>";
    case "low":
      return "\u{1F7E1} <b>[LOW]</b>";
    default:
      return "\u26AA <b>[HOLIDAY]</b>";
  }
};
function parseTradeData(content) {
  try {
    let parsedPips = null;
    const pMatch = content.match(/pips?[:\s=]+([+-]?\d+(?:\.\d+)?)/i);
    if (pMatch) {
      parsedPips = parseFloat(pMatch[1]);
    }
    const isJson = content.trim().startsWith("{");
    if (isJson) {
      const json = JSON.parse(content);
      if (json.pips !== void 0 && !isNaN(parseFloat(json.pips))) {
        parsedPips = parseFloat(json.pips);
      }
      return {
        dateStr: json.date ? `${json.date}T${json.time || "00:00"}:00` : "",
        pair: json.pair || "XAUUSD",
        direction: json.direction || "Buy",
        setup_name: json.setup_name || json.setup || "Telegram Quick Log",
        entry: parseFloat(json.entry_price || json.entry) || 0,
        sl: parseFloat(json.sl) || 0,
        tp: parseFloat(json.tp) || 0,
        size: parseFloat(json.position_size || json.size) || 0.01,
        result: json.result || "WIN",
        pl: parseFloat(json.pl || json.realized_pl) || 0,
        pips: parsedPips,
        emotionScore: 2,
        notes: json.notes || json.reason || ""
      };
    } else {
      const parts = content.split(",").map((s) => s.trim());
      if (parts.length >= 11) {
        const date = parts[0] || "";
        const time = parts[1] || "";
        let combinedDate = "";
        if (date && time) {
          const cleanDate = date.replace(/\//g, "-").replace(/\./g, "-");
          combinedDate = `${cleanDate}T${time}:00`;
        }
        const rawNotes = parts.length > 12 ? parts.slice(12).join(", ").trim() : "";
        return {
          dateStr: combinedDate,
          pair: parts[2]?.toUpperCase() || "XAUUSD",
          direction: parts[3]?.toUpperCase().includes("SELL") ? "Sell" : "Buy",
          setup_name: parts[4] || "CSV Import",
          entry: parseFloat(parts[5]) || 0,
          sl: parseFloat(parts[6]) || 0,
          tp: parseFloat(parts[7]) || 0,
          size: parseFloat(parts[8]) || 0.01,
          result: parts[9] || "WIN",
          pl: parseFloat(parts[10]) || 0,
          pips: parsedPips,
          emotionScore: 2,
          notes: rawNotes || ""
        };
      }
    }
  } catch (e) {
    console.error("Failed to parse trade data:", e);
  }
  return null;
}
var botStatus = {
  configured: false,
  authenticated: false,
  username: null,
  error: null
};
function getWibTimeAndSession(customTime) {
  let hour;
  let minStr;
  let timeStr;
  if (customTime && customTime.includes(":")) {
    const parts = customTime.split(":");
    hour = parseInt(parts[0], 10);
    minStr = (parts[1] || "00").padStart(2, "0");
    timeStr = `${String(hour).padStart(2, "0")}:${minStr}`;
  } else {
    const nowWib = new Date((/* @__PURE__ */ new Date()).toLocaleString("en-US", { timeZone: "Asia/Jakarta" }));
    hour = nowWib.getHours();
    minStr = String(nowWib.getMinutes()).padStart(2, "0");
    timeStr = `${String(hour).padStart(2, "0")}:${minStr}`;
  }
  let sessionName = "New York";
  let sessionDisplay = "\u{1F5FD} Sesi New York (US)";
  let sessionBadge = "\u{1F5FD} New York";
  let timeRange = "23:00 - 06:00 WIB";
  if (hour >= 6 && hour < 14) {
    sessionName = "Asian";
    sessionDisplay = "\u{1F30F} Sesi Asia (Tokyo/Sydney)";
    sessionBadge = "\u{1F30F} Asia";
    timeRange = "06:00 - 14:00 WIB";
  } else if (hour >= 14 && hour < 19) {
    sessionName = "London";
    sessionDisplay = "\u{1F3DB}\uFE0F Sesi London (Eropa)";
    sessionBadge = "\u{1F3DB}\uFE0F London";
    timeRange = "14:00 - 19:00 WIB";
  } else if (hour >= 19 && hour < 23) {
    sessionName = "Overlap";
    sessionDisplay = "\u26A1 Overlap London-NY (High Volatility XAUUSD)";
    sessionBadge = "\u26A1 Overlap (LDN-NY)";
    timeRange = "19:00 - 23:00 WIB";
  }
  return { timeStr, sessionName, sessionDisplay, sessionBadge, timeRange };
}
function normalizeTradingViewUrl(url) {
  if (!url) return "";
  const trimmed = url.trim();
  if (trimmed.includes("tradingview.com/x/")) {
    const parts = trimmed.split("/x/");
    if (parts[1]) {
      const id = parts[1].split(/[/?#]/)[0]?.replace(/[^a-zA-Z0-9]/g, "");
      if (id && id.length > 0) {
        const firstChar = id.charAt(0).toLowerCase();
        return `https://s3.tradingview.com/snapshots/${firstChar}/${id}.png`;
      }
    }
  }
  if (trimmed.includes("traderscasa.com")) {
    if (trimmed.includes("/x/")) {
      const parts = trimmed.split("/x/");
      if (parts[1]) {
        const id = parts[1].split(/[/?#]/)[0]?.replace(/[^a-zA-Z0-9]/g, "");
        if (id && id.length > 0) {
          const firstChar = id.charAt(0).toLowerCase();
          return `https://s3.tradingview.com/snapshots/${firstChar}/${id}.png`;
        }
      }
    }
    return trimmed;
  }
  return trimmed;
}
var journalSessions = /* @__PURE__ */ new Map();
var closeSessions = /* @__PURE__ */ new Map();
var pendingPhotos = /* @__PURE__ */ new Map();
var recentBulkBatches = /* @__PURE__ */ new Map();
function renderProgressBar(pct, length = 10) {
  const clamped = Math.max(0, Math.min(100, pct));
  const filled = Math.round(clamped / 100 * length);
  const empty = length - filled;
  return "\u25B0".repeat(filled) + "\u25B1".repeat(empty);
}
function parseTradeStatusToken(raw) {
  if (!raw) return null;
  const upper = raw.trim().toUpperCase();
  if (upper === "WIN" || upper === "PROFIT" || upper === "W") return "WIN";
  if (upper === "LOSS" || upper === "LOSE" || upper === "RUGI" || upper === "MC" || upper === "L") return "LOSS";
  if (upper === "BE+" || upper === "BEPLUS" || upper === "BE_PLUS" || upper === "+BE") return "BE+";
  if (upper === "BE-" || upper === "BEMINUS" || upper === "BE_MINUS" || upper === "-BE") return "BE-";
  if (upper === "BE" || upper === "BREAKEVEN" || upper === "EVEN" || upper === "IMPAS") return "BE";
  if (upper === "RUNNING" || upper === "OPEN" || upper === "PENDING") return "Pending";
  return null;
}
function parseTradeDirectionToken(raw) {
  if (!raw) return null;
  const upper = raw.trim().toUpperCase();
  if (upper === "BUY" || upper === "LONG" || upper === "B") return "BUY";
  if (upper === "SELL" || upper === "SHORT" || upper === "S") return "SELL";
  return null;
}
function normalizePairToken(raw) {
  const upper = (raw || "").trim().toUpperCase();
  if (!upper) return "XAUUSD";
  if (upper === "GOLD") return "XAUUSD";
  if (upper === "BTC") return "BTCUSD";
  return upper;
}
function cleanOptionalPipeText(raw) {
  if (!raw) return void 0;
  const v = raw.trim();
  if (!v || v === "-" || v.toLowerCase() === "none" || v.toLowerCase() === "null") return void 0;
  return v;
}
function cleanOptionalPipeUrl(raw) {
  const v = cleanOptionalPipeText(raw);
  if (!v) return void 0;
  if (/^https?:\/\/\S+/i.test(v)) return v;
  return void 0;
}
function parseBulkTradeLine(line) {
  const cleanLine = line.trim();
  if (!cleanLine || cleanLine.startsWith("#") || cleanLine.startsWith("//")) return null;
  if (cleanLine.includes("|")) {
    const cols = cleanLine.split("|").map((s) => s.trim());
    let offset = 0;
    let pair2 = "XAUUSD";
    const firstAsDir = parseTradeDirectionToken(cols[0]);
    let direction2 = null;
    if (firstAsDir) {
      direction2 = firstAsDir;
      offset = -1;
    } else {
      pair2 = normalizePairToken(cols[0]);
      direction2 = parseTradeDirectionToken(cols[1]);
    }
    if (!direction2) return null;
    const lotCol = cols[2 + offset] || "";
    const pnlCol = cols[3 + offset] || "";
    const statusCol = cols[4 + offset] || "";
    const col5 = cols[5 + offset];
    const col6 = cols[6 + offset];
    const col7 = cols[7 + offset];
    const lotNum = parseFloat(lotCol.replace(/lots?/i, "").replace(",", ".").trim());
    const lot2 = Number.isFinite(lotNum) && lotNum > 0 ? lotNum : 0.01;
    const cleanPnlStr = pnlCol.replace(/[$¢\s]/g, "").replace(/^rp/i, "");
    const parsedPnl = parseFloat(cleanPnlStr);
    const parsedStatus = parseTradeStatusToken(statusCol);
    if (!Number.isFinite(parsedPnl) && !parsedStatus) return null;
    let pnl2 = Number.isFinite(parsedPnl) ? parsedPnl : 0;
    let result2 = parsedStatus || (pnl2 >= 0 ? "WIN" : "LOSS");
    if (result2 === "Pending") pnl2 = 0;
    if (result2 === "LOSS" && pnl2 > 0) pnl2 = -pnl2;
    if (result2 === "WIN" && pnl2 < 0) pnl2 = Math.abs(pnl2);
    if (result2 === "BE+" && pnl2 < 0) pnl2 = Math.abs(pnl2);
    if (result2 === "BE-" && pnl2 > 0) pnl2 = -pnl2;
    let reason;
    let tv_before;
    let tv_after;
    if (cols.length <= 7 + offset && cleanOptionalPipeUrl(col5) && (!col6 || cleanOptionalPipeUrl(col6))) {
      tv_before = cleanOptionalPipeUrl(col5);
      tv_after = cleanOptionalPipeUrl(col6);
    } else {
      reason = cleanOptionalPipeText(col5);
      tv_before = cleanOptionalPipeUrl(col6);
      tv_after = cleanOptionalPipeUrl(col7);
    }
    const notes2 = reason || "Bulk Quick Trade";
    return {
      pair: pair2,
      direction: direction2,
      lot: lot2,
      entry: 0,
      sl: 0,
      tp: 0,
      pnl: pnl2,
      result: result2,
      notes: notes2,
      reason,
      tv_before,
      tv_after
    };
  }
  const isCsv = cleanLine.includes(",");
  const tokens = isCsv ? cleanLine.split(",").map((s) => s.trim()).filter(Boolean) : cleanLine.split(/\s+/).map((s) => s.trim()).filter(Boolean);
  if (tokens.length === 0) return null;
  let pair = "XAUUSD";
  let direction = "BUY";
  let lot = 0.01;
  let entry = 0;
  let sl = 0;
  let tp = 0;
  let pnl = 0;
  let result = "WIN";
  let explicitResult = false;
  let explicitLot = false;
  const notesArr = [];
  for (let i = 0; i < tokens.length; i++) {
    const raw = tokens[i];
    const upper = raw.toUpperCase();
    if (upper === "BUY" || upper === "LONG" || upper === "B") {
      direction = "BUY";
      continue;
    }
    if (upper === "SELL" || upper === "SHORT" || upper === "S") {
      direction = "SELL";
      continue;
    }
    if (upper === "WIN" || upper === "PROFIT" || upper === "W") {
      result = "WIN";
      explicitResult = true;
      continue;
    }
    if (upper === "LOSS" || upper === "LOSE" || upper === "RUGI" || upper === "MC" || upper === "L") {
      result = "LOSS";
      explicitResult = true;
      continue;
    }
    if (upper === "BE+" || upper === "BEPLUS" || upper === "BE_PLUS" || upper === "+BE") {
      result = "BE+";
      explicitResult = true;
      continue;
    }
    if (upper === "BE-" || upper === "BEMINUS" || upper === "BE_MINUS" || upper === "-BE") {
      result = "BE-";
      explicitResult = true;
      continue;
    }
    if (upper === "BE" || upper === "BREAKEVEN" || upper === "EVEN" || upper === "IMPAS") {
      result = "BE";
      explicitResult = true;
      continue;
    }
    if (upper === "RUNNING" || upper === "OPEN" || upper === "PENDING") {
      result = "Pending";
      pnl = 0;
      explicitResult = true;
      continue;
    }
    if (raw.toLowerCase().startsWith("sl=")) {
      sl = parseFloat(raw.slice(3)) || 0;
      continue;
    }
    if (raw.toLowerCase().startsWith("tp=")) {
      tp = parseFloat(raw.slice(3)) || 0;
      continue;
    }
    if (raw.toLowerCase().startsWith("entry=")) {
      entry = parseFloat(raw.slice(6)) || 0;
      continue;
    }
    if (/^[+-]\d+(\.\d+)?$/.test(raw)) {
      pnl = parseFloat(raw);
      if (!explicitResult) {
        result = pnl >= 0 ? "WIN" : "LOSS";
      }
      continue;
    }
    if (/^[A-Z]{6}$/.test(upper) || upper === "GOLD" || upper === "BTC" || upper === "ETH" || upper === "US30" || upper === "NAS100") {
      pair = upper === "GOLD" ? "XAUUSD" : upper === "BTC" ? "BTCUSD" : upper;
      continue;
    }
    const num = parseFloat(raw.replace("$", "").replace("\xA2", ""));
    if (!isNaN(num)) {
      if (!explicitLot && num > 0 && num <= 50 && (raw.includes(".") || num <= 1)) {
        lot = num;
        explicitLot = true;
        continue;
      }
      if (entry === 0 && num > 1e3) {
        entry = num;
        continue;
      }
      if (pnl === 0) {
        pnl = num;
        if (!explicitResult) {
          result = pnl >= 0 ? "WIN" : "LOSS";
        }
        continue;
      }
    }
    notesArr.push(raw);
  }
  if (result === "LOSS" && pnl > 0) pnl = -pnl;
  if (result === "WIN" && pnl < 0) pnl = Math.abs(pnl);
  if (result === "BE+" && pnl < 0) pnl = Math.abs(pnl);
  if (result === "BE-" && pnl > 0) pnl = -pnl;
  const notes = notesArr.length > 0 ? notesArr.join(" ") : "Bulk Quick Trade";
  return {
    pair,
    direction,
    lot,
    entry,
    sl,
    tp,
    pnl,
    result,
    notes
  };
}
async function getTelegramImageBase64(fileLinkUrl) {
  try {
    const res = await fetch(fileLinkUrl);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const arrayBuffer = await res.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const contentType = res.headers.get("content-type") || "image/jpeg";
    return `data:${contentType};base64,${buffer.toString("base64")}`;
  } catch (e) {
    console.error("Failed to convert Telegram image to base64, returning url:", e);
    return fileLinkUrl;
  }
}
var cleanupInterval = setInterval(() => {
  const now = Date.now();
  for (const [id, session] of journalSessions.entries()) {
    if (now - session.timestamp > 15 * 60 * 1e3) {
      journalSessions.delete(id);
    }
  }
  for (const [id, photo] of pendingPhotos.entries()) {
    if (now - photo.timestamp > 15 * 60 * 1e3) {
      pendingPhotos.delete(id);
    }
  }
  for (const [id, batch] of recentBulkBatches.entries()) {
    if (now - batch.timestamp > 30 * 60 * 1e3) {
      recentBulkBatches.delete(id);
    }
  }
}, 60 * 1e3);
if (typeof cleanupInterval.unref === "function") {
  cleanupInterval.unref();
}
var botReadyPromise = Promise.resolve();
function ensureTelegramBotReady() {
  return botReadyPromise;
}
function initTelegramBot(db2) {
  const cleanToken = (val) => (val || "").trim().replace(/^["']|["']$/g, "").trim();
  const envToken = cleanToken(process.env.TELEGRAM_BOT_TOKEN);
  const recoveryToken = "8443526888:AAGo2G6wdKwfGtD7Iw-CZnHRFrqsiC6S734";
  const candidateTokens = Array.from(new Set([envToken, recoveryToken].filter(Boolean)));
  if (candidateTokens.length === 0) {
    botStatus.configured = false;
    botStatus.authenticated = false;
    botStatus.error = "Token not configured";
    botReadyPromise = Promise.resolve();
    return null;
  }
  botStatus.configured = true;
  const bot2 = new Telegraf(candidateTokens[0]);
  bot2.use(async (ctx, next) => {
    if (ctx.callbackQuery) {
      ctx.answerCbQuery().catch(() => {
      });
    }
    return next();
  });
  bot2.catch((err, ctx) => {
    const errText = err?.description || err?.message || "";
    if (errText.includes("message is not modified") || errText.includes("query is too old") || errText.includes("message to edit not found")) {
      return;
    }
    console.error(`Telegram Bot Error for ${ctx?.updateType || "update"}:`, errText);
  });
  const verifyAndStartBot = async () => {
    let authenticatedInfo = null;
    let lastAuthErr = null;
    for (let i = 0; i < candidateTokens.length; i++) {
      const candidate = candidateTokens[i];
      bot2.telegram.token = candidate;
      try {
        authenticatedInfo = await bot2.telegram.getMe();
        bot2.botInfo = authenticatedInfo;
        break;
      } catch (err) {
        lastAuthErr = err;
        const is401 = err?.response?.error_code === 401 || err?.message?.includes("401") || err?.message?.includes("Unauthorized");
        if (is401 && i < candidateTokens.length - 1) {
          console.info("\u2139\uFE0F Configured TELEGRAM_BOT_TOKEN returned 401 (revoked/invalid); switching to active recovery token.");
          continue;
        }
        break;
      }
    }
    if (!authenticatedInfo) {
      botStatus.authenticated = false;
      const is401 = lastAuthErr?.response?.error_code === 401 || lastAuthErr?.message?.includes("401") || lastAuthErr?.message?.includes("Unauthorized");
      botStatus.error = is401 ? "Unauthorized (401): Token is invalid or revoked" : lastAuthErr?.message || "Authentication failed";
      console.warn("\u26A0\uFE0F Telegram Bot auth failed:", botStatus.error);
      return;
    }
    const botInfo = authenticatedInfo;
    botStatus.authenticated = true;
    botStatus.username = botInfo.username;
    botStatus.error = null;
    console.log(`\u{1F680} Telegram Bot authenticated successfully as @${botInfo.username}`);
    bot2.telegram.setMyCommands([
      { command: "menu", description: "\u{1F4F1} Buka Control Panel navigasi interaktif" },
      { command: "rekap", description: "\u{1F4CA} Ringkasan harian Smart BE (WIN, BE+, BE, BE-, LOSS)" },
      { command: "gold", description: "\u{1F947} Market emas XAUUSD, sesi pasar WIB & berita" },
      { command: "today", description: "\u{1F4CA} Rekap performa & progres target hari ini" },
      { command: "quick", description: "\u26A1 Catat 1 trade cepat: /quick [pair] [lot] [pnl]" },
      { command: "buy", description: "\u{1F7E2} Catat posisi BUY: /buy XAUUSD 0.83 +60" },
      { command: "sell", description: "\u{1F534} Catat posisi SELL: /sell XAUUSD 0.83 +5 BE+" },
      { command: "be", description: "\u2696\uFE0F Catat trade Break Even: /be XAUUSD 0.83" },
      { command: "closed", description: "\u26A1 Wizard interaktif tutup trade running (1 per 1)" },
      { command: "running", description: "\u23F3 Daftar trade terbuka / pending order" },
      { command: "jurnal", description: "\u{1F4DD} Wizard catat trade langkah demi langkah" },
      { command: "bulk", description: "\u{1F680} Catat banyak trade sekaligus dalam 1 pesan" },
      { command: "saldo", description: "\u{1F4B0} Cek saldo modal, equity & status drawdown" },
      { command: "lot", description: "\u{1F9EE} Hitung lot otomatis sesuai toleransi risiko" },
      { command: "setrisk", description: "\u{1F6E1}\uFE0F Atur toleransi risiko per trade: /setrisk [%]" },
      { command: "setgoal", description: "\u{1F3AF} Atur target profit / equity akun: /setgoal [jumlah]" },
      { command: "news", description: "\u{1F4F0} Kalender ekonomi Forex & rilis berita" },
      { command: "undo", description: "\u21A9\uFE0F Batalkan/hapus trade terakhir" },
      { command: "web", description: "\u{1F310} Link akses Web Dashboard JURNALKU" },
      { command: "help", description: "\u{1F4A1} Panduan lengkap & format perintah" }
    ]).catch((cmdErr) => {
      console.warn("\u26A0\uFE0F Could not set Telegram commands:", cmdErr?.message || cmdErr);
    });
    const setupBotRunner = async () => {
      const prodUrl = process.env.APP_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null);
      if (process.env.VERCEL || process.env.NOW_REGION) {
        console.log("\u26A1 Running in Vercel Serverless: Webhook mode active");
        if (prodUrl) {
          let clean = prodUrl.trim();
          if (!clean.startsWith("http://") && !clean.startsWith("https://")) {
            clean = `https://${clean}`;
          }
          if (clean.startsWith("http://") && !clean.includes("localhost")) {
            clean = clean.replace("http://", "https://");
          }
          const webhookUrl = `${clean.replace(/\/+$/, "")}/api/webhook`;
          try {
            const currentInfo = await bot2.telegram.getWebhookInfo();
            if (currentInfo.url !== webhookUrl) {
              await bot2.telegram.setWebhook(webhookUrl, {
                allowed_updates: ["message", "callback_query"]
              });
              console.log(`\u{1F310} Telegram Webhook auto-registered: ${webhookUrl}`);
            }
          } catch (whErr) {
            console.warn("\u26A0\uFE0F Webhook auto-setup notice:", whErr?.message || whErr);
          }
        }
        return;
      }
      try {
        const currentInfo = await bot2.telegram.getWebhookInfo();
        if (currentInfo?.url && !currentInfo.url.includes("localhost") && !currentInfo.url.includes("127.0.0.1") && process.env.TELEGRAM_FORCE_POLLING !== "true") {
          console.log(`\u{1F310} Production webhook active (${currentInfo.url}); skipping local polling to preserve live bot.`);
          return;
        }
      } catch {
      }
      bot2.telegram.deleteWebhook({ drop_pending_updates: false }).catch(() => {
      }).finally(() => {
        bot2.launch({
          allowedUpdates: ["message", "callback_query"]
        }).then(() => {
          console.log("\u{1F680} Telegram Bot is actively running (Long Polling)!");
        }).catch((launchErr) => {
          console.warn("\u26A0\uFE0F Telegram Bot launch warning:", launchErr?.message || launchErr);
          setTimeout(setupBotRunner, 5e3);
        });
      });
    };
    setupBotRunner();
  };
  botReadyPromise = verifyAndStartBot().catch((err) => {
    console.warn("\u26A0\uFE0F Telegram Bot startup error:", err?.message || err);
  });
  const ensureTables = async () => {
    try {
      await db2.execute(`
        CREATE TABLE IF NOT EXISTS telegram_sessions (
          telegram_id TEXT PRIMARY KEY,
          active_user_id INTEGER,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);
      await db2.execute(`
        CREATE TABLE IF NOT EXISTS telegram_accounts (
          telegram_id TEXT,
          user_id INTEGER,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (telegram_id, user_id)
        )
      `);
      try {
        await db2.execute("ALTER TABLE users ADD COLUMN default_risk REAL DEFAULT 2.5");
      } catch (_) {
      }
    } catch (e) {
      console.error("ensureTables error:", e);
    }
  };
  ensureTables();
  const getActiveUser = async (telegramId, telegramUsername) => {
    if (!telegramId) return null;
    await ensureTables();
    try {
      const sessionRes = await db2.execute({
        sql: `SELECT users.* FROM telegram_sessions 
              JOIN users ON telegram_sessions.active_user_id = users.id 
              WHERE telegram_sessions.telegram_id = ?`,
        args: [telegramId]
      });
      if (sessionRes.rows.length > 0) {
        return sessionRes.rows[0];
      }
    } catch (e) {
    }
    try {
      const userRes = await db2.execute({
        sql: "SELECT * FROM users WHERE telegram_id = ?",
        args: [telegramId]
      });
      if (userRes.rows.length > 0) {
        const u = userRes.rows[0];
        const uId = Number(u.id);
        await db2.execute({
          sql: "INSERT OR REPLACE INTO telegram_sessions (telegram_id, active_user_id) VALUES (?, ?)",
          args: [telegramId, uId]
        }).catch(() => {
        });
        await db2.execute({
          sql: "INSERT OR IGNORE INTO telegram_accounts (telegram_id, user_id) VALUES (?, ?)",
          args: [telegramId, uId]
        }).catch(() => {
        });
        return u;
      }
    } catch (e) {
    }
    if (telegramUsername) {
      try {
        const cleanTag = telegramUsername.replace(/^@/, "").toLowerCase().trim();
        const tagRes = await db2.execute({
          sql: "SELECT * FROM users WHERE LOWER(TRIM(telegram_tag)) = ? OR LOWER(TRIM(telegram_tag)) = ?",
          args: [cleanTag, "@" + cleanTag]
        });
        if (tagRes.rows.length > 0) {
          const u = tagRes.rows[0];
          const uId = Number(u.id);
          await db2.execute({
            sql: "UPDATE users SET telegram_id = ? WHERE id = ?",
            args: [telegramId, uId]
          }).catch(() => {
          });
          await db2.execute({
            sql: "INSERT OR REPLACE INTO telegram_sessions (telegram_id, active_user_id) VALUES (?, ?)",
            args: [telegramId, uId]
          }).catch(() => {
          });
          await db2.execute({
            sql: "INSERT OR IGNORE INTO telegram_accounts (telegram_id, user_id) VALUES (?, ?)",
            args: [telegramId, uId]
          }).catch(() => {
          });
          return u;
        }
      } catch (e) {
      }
    }
    try {
      const allUsers = await db2.execute("SELECT * FROM users ORDER BY id ASC");
      if (allUsers.rows.length === 1) {
        const u = allUsers.rows[0];
        const uId = Number(u.id);
        await db2.execute({
          sql: "UPDATE users SET telegram_id = ? WHERE id = ?",
          args: [telegramId, uId]
        }).catch(() => {
        });
        await db2.execute({
          sql: "INSERT OR REPLACE INTO telegram_sessions (telegram_id, active_user_id) VALUES (?, ?)",
          args: [telegramId, uId]
        }).catch(() => {
        });
        return u;
      }
    } catch (e) {
    }
    return null;
  };
  const sendUnlinkedPrompt = async (ctx) => {
    try {
      const usersRes = await db2.execute("SELECT id, username FROM users WHERE LOWER(username) != 'aurel' ORDER BY id ASC LIMIT 5");
      const userButtons = [];
      const rows = usersRes.rows;
      const btnRow = [];
      rows.forEach((u) => {
        btnRow.push(Markup.button.callback(`\u{1F464} ${u.username}`, `quick_link_${u.id}`));
      });
      if (btnRow.length > 0) {
        userButtons.push(btnRow);
      }
      const msg = `\u26A0\uFE0F <b>AKUN TELEGRAM BELUM TERHUBUNG</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
Akun Telegram Anda belum ditautkan ke akun web trading.

<b>Cara Cepat Menghubungkan:</b>
1. Klik salah satu akun Anda di tombol bawah untuk langsung menautkan:
2. Atau ketik perintah: <code>/link username</code> (cth: <code>/link jalu</code>)
3. Atau login resmi: <code>/login username password</code>`;
      await ctx.reply(msg, {
        parse_mode: "HTML",
        reply_markup: userButtons.length > 0 ? { inline_keyboard: userButtons } : void 0
      });
    } catch (e) {
      await ctx.reply("\u26A0\uFE0F Akun belum terhubung. Gunakan: <code>/link [username]</code> atau <code>/login [username] [password]</code>", { parse_mode: "HTML" });
    }
  };
  const getUserEquityData = async (userId, userData) => {
    const isProp = !!userData.prop_firm_enabled;
    const initialBal = isProp ? userData.prop_firm_balance || 1e3 : userData.initial_balance || 1e3;
    const tradesRes = await db2.execute({
      sql: "SELECT realized_pl, result, entry_price, sl, tp, pair, position_size, created_at FROM trades WHERE user_id = ? AND result != 'Pending'",
      args: [userId]
    });
    const trades = tradesRes.rows;
    let totalPL = 0;
    let wins = 0;
    let totalPips = 0;
    let winningPips = 0;
    trades.forEach((t) => {
      const pl = t.realized_pl || 0;
      totalPL += pl;
      const isWin = (t.result || "").toUpperCase() === "WIN";
      if (isWin) wins++;
      const pips = t.pips !== null && t.pips !== void 0 && !isNaN(Number(t.pips)) ? Number(t.pips) : calculatePips(t.pair || "XAUUSD", t.entry_price || 0, t.tp || 0, pl, t.position_size || 0.1, isWin, userData?.currency === "NANO");
      totalPips += pips;
      if (pips > 0) winningPips += pips;
    });
    const txRes = await db2.execute({
      sql: "SELECT type, amount FROM transactions WHERE user_id = ?",
      args: [userId]
    });
    let totalDeposit = 0;
    let totalWithdraw = 0;
    txRes.rows.forEach((tx) => {
      if (tx.type === "deposit") totalDeposit += tx.amount || 0;
      if (tx.type === "withdrawal") totalWithdraw += tx.amount || 0;
    });
    let currentEquity = initialBal + totalDeposit - totalWithdraw + totalPL;
    if (isProp && userData.prop_firm_payout_total) {
      currentEquity -= userData.prop_firm_payout_total || 0;
    }
    const now = /* @__PURE__ */ new Date();
    const todayStr = now.toISOString().split("T")[0];
    let todayLoss = 0;
    let todayTradesCount = 0;
    let todayWins = 0;
    let todayPL = 0;
    trades.forEach((t) => {
      let d = t.created_at || "";
      if (!d.includes("Z")) d += "Z";
      try {
        if (new Date(d).toISOString().split("T")[0] === todayStr) {
          todayTradesCount++;
          const pl = t.realized_pl || 0;
          todayPL += pl;
          if (pl < 0) todayLoss += Math.abs(pl);
          if ((t.result || "").toUpperCase() === "WIN") todayWins++;
        }
      } catch (e) {
      }
    });
    const dailyDDPct = userData.prop_firm_daily_dd || 5;
    const dailyMaxLoss = Math.max(25, initialBal * dailyDDPct / 100);
    const ddRemaining = Math.max(0, dailyMaxLoss - todayLoss);
    return {
      initialBal,
      totalDeposit,
      totalWithdraw,
      totalPL,
      currentEquity,
      tradesCount: trades.length,
      winRate: trades.length > 0 ? (wins / trades.length * 100).toFixed(1) : "0.0",
      totalPips,
      winningPips,
      dailyMaxLoss,
      todayLoss,
      ddRemaining,
      todayTradesCount,
      todayWins,
      todayPL,
      todayWinRate: todayTradesCount > 0 ? (todayWins / todayTradesCount * 100).toFixed(1) : "0.0"
    };
  };
  bot2.action(/quick_link_(\d+)/, async (ctx) => {
    try {
      const targetUserId = parseInt(ctx.match[1], 10);
      const telegramId = ctx.from?.id?.toString();
      if (!telegramId) return;
      const userRes = await db2.execute({
        sql: "SELECT * FROM users WHERE id = ?",
        args: [targetUserId]
      });
      if (userRes.rows.length === 0) {
        return ctx.reply("\u274C Akun tidak ditemukan.");
      }
      const u = userRes.rows[0];
      await ensureTables();
      await db2.execute({
        sql: "UPDATE users SET telegram_id = ? WHERE id = ?",
        args: [telegramId, targetUserId]
      });
      await db2.execute({
        sql: "INSERT OR REPLACE INTO telegram_sessions (telegram_id, active_user_id) VALUES (?, ?)",
        args: [telegramId, targetUserId]
      });
      await db2.execute({
        sql: "INSERT OR IGNORE INTO telegram_accounts (telegram_id, user_id) VALUES (?, ?)",
        args: [telegramId, targetUserId]
      });
      await ctx.editMessageText(
        `\u2705 <b>AKUN BERHASIL DITAUTKAN!</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
Akun aktif sekarang: <code>${u.username}</code>

Sekarang Anda dapat langsung mencatat trade dengan /jurnal atau /quick!`,
        {
          parse_mode: "HTML",
          reply_markup: {
            inline_keyboard: [
              [{ text: "\u{1F4DD} Mulai Jurnal Trade", callback_data: "cmd_start_journal" }],
              [{ text: "\u{1F4B0} Cek Saldo & Equity", callback_data: "cmd_saldo" }]
            ]
          }
        }
      );
    } catch (e) {
      console.error(e);
      await ctx.reply("\u274C Gagal menautkan akun.");
    }
  });
  const handleStart = async (ctx) => {
    const telegramId = ctx.from?.id?.toString();
    const user = await getActiveUser(telegramId, ctx.from?.username);
    let welcome = `\u{1F4CA} <b>PRO TRADING JOURNAL BOT</b>
\u{1F310} <b>Web:</b> <a href="https://jalu-trading-jurnal.vercel.app/">jalu-trading-jurnal.vercel.app</a>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
Selamat datang di asisten pencatatan trading otomatis.

`;
    if (user) {
      const stats = await getUserEquityData(user.id, user);
      welcome += `\u{1F464} <b>Akun Aktif:</b> <code>${user.username}</code> (${user.current_mode || "backtest"})
\u{1F4B0} <b>Equity Terkini:</b> $${stats.currentEquity.toFixed(2)}
\u{1F3AF} <b>Total Trades:</b> ${stats.tradesCount} trades | Win Rate: ${stats.winRate}%

`;
    } else {
      welcome += `\u26A0\uFE0F <b>Status Akun:</b> Belum terhubung ke dashboard web.
Tautkan akun dengan: <code>/link username</code> atau <code>/login user pass</code>

`;
    }
    welcome += `\u{1F4CB} <b>Menu & Perintah Utama:</b>
\u2022 <code>/web</code> - \u{1F310} Buka Web Dashboard resmi
\u2022 <code>/bulk</code> - \u{1F680} Catat banyak trade sekaligus dalam 1 pesan
\u2022 <code>/today</code> - \u{1F4CA} Rekap performa hari ini + progress to goal
\u2022 <code>/quick</code> - \u26A1 Catat trade 1 baris cepat
\u2022 <code>/buy</code> & <code>/sell</code> - \u{1F7E2}\u{1F534} Shortcut instan posisi Buy / Sell
\u2022 <code>/jurnal</code> - \u{1F4DD} Form interaktif input trade langkah demi langkah
\u2022 <code>/running</code> - \u23F3 Lihat & tutup trade terbuka
\u2022 <code>/saldo</code> - \u{1F4B0} Cek saldo, equity & drawdown
\u2022 <code>/menu</code> - \u{1F4F1} Buka Control Panel tombol navigasi
\u2022 <code>/help</code> - \u{1F4A1} Panduan format lengkap`;
    const buttons = [
      [Markup.button.callback("\u{1F4DD} Jurnal Trade Baru", "cmd_start_journal"), Markup.button.callback("\u{1F680} Jurnal Bulk", "cmd_bulk_prompt")],
      [Markup.button.callback("\u{1F4CA} Performa Hari Ini", "cmd_today"), Markup.button.callback("\u{1F4B0} Cek Saldo", "cmd_saldo")],
      [Markup.button.url("\u{1F310} Buka Web Dashboard", "https://jalu-trading-jurnal.vercel.app/"), Markup.button.callback("\u{1F4F1} Buka Menu Lengkap", "cmd_menu")]
    ];
    await ctx.reply(welcome, {
      parse_mode: "HTML",
      reply_markup: { inline_keyboard: buttons }
    });
  };
  bot2.start(handleStart);
  const startJournalWizard = async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {
    });
    const telegramId = ctx.from?.id?.toString();
    const user = await getActiveUser(telegramId, ctx.from?.username);
    if (!user) {
      return sendUnlinkedPrompt(ctx);
    }
    journalSessions.set(telegramId, {
      pair: "XAUUSD",
      setup: "Setup Pribadi",
      step: "direction",
      timestamp: Date.now()
    });
    const msg = `\u{1F4DD} <b>JURNAL TRADE XAUUSD (Langkah 1/7 - Arah Posisi)</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F464} Akun: <code>${user.username}</code>
\u{1F4C8} Pair: <b>XAUUSD (Gold)</b> <i>(Otomatis)</i>
\u{1F3AF} Setup: <b>Setup Pribadi</b> <i>(Otomatis)</i>

Pilih arah posisi trade Anda:`;
    const dirKeyboard = [
      [Markup.button.callback("\u{1F7E2} BUY (Long)", "jd_BUY"), Markup.button.callback("\u{1F534} SELL (Short)", "jd_SELL")],
      [Markup.button.callback("\u274C Batalkan Jurnal", "cmd_cancel_journal")]
    ];
    if (ctx.callbackQuery) {
      await ctx.editMessageText(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: dirKeyboard } }).catch(() => ctx.reply(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: dirKeyboard } }));
    } else {
      await ctx.reply(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: dirKeyboard } });
    }
  };
  bot2.command(["jurnal", "journal", "trade", "catat", "input"], startJournalWizard);
  bot2.action("cmd_start_journal", startJournalWizard);
  bot2.action(/jd_(BUY|SELL)/, async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {
    });
    const direction = ctx.match[1];
    const telegramId = ctx.from?.id?.toString();
    const session = journalSessions.get(telegramId);
    if (!session) return ctx.reply("Sesi jurnal telah berakhir. Ketik /jurnal untuk mulai baru.");
    session.direction = direction;
    session.step = "lot";
    session.timestamp = Date.now();
    const dirBadge = direction === "BUY" ? "\u{1F7E2} BUY" : "\u{1F534} SELL";
    const msg = `\u{1F4DD} <b>JURNAL TRADE XAUUSD (Langkah 2/7 - Ukuran Lot)</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F4C8} <b>XAUUSD</b> (${dirBadge}) | \u{1F3AF} <b>Setup Pribadi</b>

Pilih tombol lot atau ketik angka lot di chat (cth: <i>0.05</i>):`;
    const lotKeyboard = [
      [Markup.button.callback("0.01 Lot", "jl_0.01"), Markup.button.callback("0.05 Lot", "jl_0.05"), Markup.button.callback("0.10 Lot", "jl_0.10")],
      [Markup.button.callback("0.20 Lot", "jl_0.20"), Markup.button.callback("0.50 Lot", "jl_0.50"), Markup.button.callback("1.00 Lot", "jl_1.00")],
      [Markup.button.callback("\u274C Batalkan", "cmd_cancel_journal")]
    ];
    await ctx.editMessageText(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: lotKeyboard } }).catch(() => ctx.reply(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: lotKeyboard } }));
  });
  bot2.action(/jl_([0-9.]+)/, async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {
    });
    const lot = parseFloat(ctx.match[1]);
    const telegramId = ctx.from?.id?.toString();
    const session = journalSessions.get(telegramId);
    if (!session) return ctx.reply("Sesi jurnal telah berakhir. Ketik /jurnal untuk mulai baru.");
    session.lot = lot;
    session.step = "entry";
    session.timestamp = Date.now();
    const dirBadge = session.direction === "BUY" ? "\u{1F7E2} BUY" : "\u{1F534} SELL";
    const msg = `\u{1F4DD} <b>JURNAL TRADE XAUUSD (Langkah 3/6 - Harga Entry)</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F4C8} <b>XAUUSD</b> (${dirBadge}) | Lot: <b>${lot}</b>

Ketik harga <b>Entry</b> Anda di chat (cth: <code>2650.50</code>):
<i>Atau klik tombol lewati jika open market atau tanpa harga entry.</i>`;
    const skipKeyboard = [
      [Markup.button.callback("\u23E9 Lewati Entry Price", "js_skip_entry")],
      [Markup.button.callback("\u274C Batalkan", "cmd_cancel_journal")]
    ];
    await ctx.editMessageText(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: skipKeyboard } }).catch(() => ctx.reply(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: skipKeyboard } }));
  });
  const promptSlStep = async (ctx, session) => {
    session.step = "sl";
    session.timestamp = Date.now();
    const dirBadge = session.direction === "BUY" ? "\u{1F7E2} BUY" : "\u{1F534} SELL";
    const msg = `\u{1F6D1} <b>HARGA STOP LOSS / SL (Langkah 4/6)</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F4C8} <b>XAUUSD</b> (${dirBadge}) | Lot: <b>${session.lot}</b>
\u{1F3AF} Entry: <b>${session.entry && session.entry > 0 ? session.entry : "Market Price"}</b>

Ketik harga <b>Stop Loss (SL)</b> Anda di chat (cth: <code>2645.00</code>):
<i>Atau klik tombol lewati jika open tanpa SL.</i>`;
    const slKeyboard = [
      [Markup.button.callback("\u23E9 Lewati SL", "js_skip_sl")],
      [Markup.button.callback("\u274C Batalkan", "cmd_cancel_journal")]
    ];
    if (ctx.callbackQuery) {
      await ctx.editMessageText(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: slKeyboard } }).catch(() => ctx.reply(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: slKeyboard } }));
    } else {
      await ctx.reply(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: slKeyboard } });
    }
  };
  const promptTpStep = async (ctx, session) => {
    session.step = "tp";
    session.timestamp = Date.now();
    const dirBadge = session.direction === "BUY" ? "\u{1F7E2} BUY" : "\u{1F534} SELL";
    const msg = `\u{1F3AF} <b>HARGA TAKE PROFIT / TP (Langkah 5/8)</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F4C8} <b>XAUUSD</b> (${dirBadge}) | Lot: <b>${session.lot}</b>
\u{1F3AF} Entry: <b>${session.entry && session.entry > 0 ? session.entry : "Market"}</b> | \u{1F6D1} SL: <b>${session.sl && session.sl > 0 ? session.sl : "Tanpa SL"}</b>

Ketik harga <b>Take Profit (TP)</b> Anda di chat (cth: <code>2665.00</code>):
<i>Atau klik tombol lewati jika open tanpa TP.</i>`;
    const tpKeyboard = [
      [Markup.button.callback("\u23E9 Lewati TP", "js_skip_tp")],
      [Markup.button.callback("\u274C Batalkan", "cmd_cancel_journal")]
    ];
    if (ctx.callbackQuery) {
      await ctx.editMessageText(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: tpKeyboard } }).catch(() => ctx.reply(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: tpKeyboard } }));
    } else {
      await ctx.reply(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: tpKeyboard } });
    }
  };
  const promptOpenTimeStep = async (ctx, session) => {
    session.step = "open_time";
    session.timestamp = Date.now();
    const nowWib = getWibTimeAndSession();
    const dirBadge = session.direction === "BUY" ? "\u{1F7E2} BUY" : "\u{1F534} SELL";
    const msg = `\u23F0 <b>JAM BUKA / ENTRY TRADE (Langkah 6/8)</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F4C8} <b>XAUUSD</b> (${dirBadge}) | Lot: <b>${session.lot}</b>
\u{1F552} Waktu saat ini: <b>${nowWib.timeStr} WIB</b> (${nowWib.sessionName})

Pilih tombol di bawah untuk menggunakan jam sekarang,
atau ketik jam buka manual di chat (format <i>HH:mm</i>, cth: <code>09:15</code>):`;
    const openTimeKeyboard = [
      [Markup.button.callback(`\u23F0 Gunakan Jam Sekarang (${nowWib.timeStr} WIB)`, "js_open_time_now")],
      [Markup.button.callback("\u274C Batalkan Jurnal", "cmd_cancel_journal")]
    ];
    if (ctx.callbackQuery) {
      await ctx.editMessageText(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: openTimeKeyboard } }).catch(() => ctx.reply(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: openTimeKeyboard } }));
    } else {
      await ctx.reply(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: openTimeKeyboard } });
    }
  };
  const promptOpenNotesStep = async (ctx, session) => {
    session.step = "notes";
    session.timestamp = Date.now();
    const dirBadge = session.direction === "BUY" ? "\u{1F7E2} BUY" : "\u{1F534} SELL";
    const msg = `\u{1F4DD} <b>ALASAN ENTRY / SETUP TRADE (Langkah 7/8)</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F4C8} <b>XAUUSD</b> (${dirBadge}) | Jam Buka: <b>${session.trade_time || "Sekarang"} WIB</b>

Ketik <b>alasan open posisi</b> atau konfirmasi setup di chat
(cth: <i>Reject SnR H4 + Konfirmasi Candle M15</i>):

<i>Atau klik tombol lewati jika tidak ingin mencantumkan alasan:</i>`;
    const openNotesKeyboard = [
      [Markup.button.callback("\u23E9 Lewati Alasan Entry", "js_skip_open_notes")],
      [Markup.button.callback("\u274C Batalkan Jurnal", "cmd_cancel_journal")]
    ];
    if (ctx.callbackQuery) {
      await ctx.editMessageText(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: openNotesKeyboard } }).catch(() => ctx.reply(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: openNotesKeyboard } }));
    } else {
      await ctx.reply(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: openNotesKeyboard } });
    }
  };
  const promptPositionStatusStep = async (ctx, session) => {
    session.step = "position_status";
    session.timestamp = Date.now();
    const dirBadge = session.direction === "BUY" ? "\u{1F7E2} BUY" : "\u{1F534} SELL";
    const msg = `\u26A1 <b>STATUS POSISI SAAT INI (Langkah 8/8)</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F4C8} <b>XAUUSD</b> (${dirBadge}) | Lot: <b>${session.lot}</b>
\u{1F3AF} Entry: <b>${session.entry && session.entry > 0 ? session.entry : "Market"}</b> | \u23F0 Jam: <b>${session.trade_time || "Sekarang"} WIB</b>
\u{1F6D1} SL: <b>${session.sl && session.sl > 0 ? session.sl : "Tanpa SL"}</b> | \u{1F3AF} TP: <b>${session.tp && session.tp > 0 ? session.tp : "Tanpa TP"}</b>
\u{1F4DD} Alasan: <i>${session.notes || "Tanpa catatan khusus"}</i>

Apakah posisi ini <b>masih berjalan (Running) sekarang</b>,
atau <b>sudah selesai (Closed)</b>?`;
    const statusKeyboard = [
      [Markup.button.callback("\u23F3 Masih Running (Buka Posisi)", "js_pos_running")],
      [Markup.button.callback("\u2705 Sudah Closed (Input Hasil)", "js_pos_closed")],
      [Markup.button.callback("\u274C Batalkan Jurnal", "cmd_cancel_journal")]
    ];
    if (ctx.callbackQuery) {
      await ctx.editMessageText(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: statusKeyboard } }).catch(() => ctx.reply(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: statusKeyboard } }));
    } else {
      await ctx.reply(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: statusKeyboard } });
    }
  };
  bot2.action("js_skip_entry", async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {
    });
    const telegramId = ctx.from?.id?.toString();
    const session = journalSessions.get(telegramId);
    if (!session) return ctx.reply("Sesi jurnal telah berakhir. Ketik /jurnal.");
    session.entry = 0;
    return promptSlStep(ctx, session);
  });
  bot2.action("js_skip_sl", async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {
    });
    const telegramId = ctx.from?.id?.toString();
    const session = journalSessions.get(telegramId);
    if (!session) return ctx.reply("Sesi jurnal telah berakhir. Ketik /jurnal.");
    session.sl = 0;
    return promptTpStep(ctx, session);
  });
  bot2.action("js_skip_tp", async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {
    });
    const telegramId = ctx.from?.id?.toString();
    const session = journalSessions.get(telegramId);
    if (!session) return ctx.reply("Sesi jurnal telah berakhir. Ketik /jurnal.");
    session.tp = 0;
    return promptOpenTimeStep(ctx, session);
  });
  bot2.action("js_open_time_now", async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {
    });
    const telegramId = ctx.from?.id?.toString();
    const session = journalSessions.get(telegramId);
    if (!session) return ctx.reply("Sesi jurnal telah berakhir. Ketik /jurnal.");
    const sess = getWibTimeAndSession();
    session.trade_time = sess.timeStr;
    session.session = sess.sessionName;
    return promptOpenNotesStep(ctx, session);
  });
  bot2.action("js_skip_open_notes", async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {
    });
    const telegramId = ctx.from?.id?.toString();
    const session = journalSessions.get(telegramId);
    if (!session) return ctx.reply("Sesi jurnal telah berakhir. Ketik /jurnal.");
    session.notes = "Setup Pribadi XAUUSD";
    return promptPositionStatusStep(ctx, session);
  });
  bot2.action("js_pos_running", async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {
    });
    const telegramId = ctx.from?.id?.toString();
    const session = journalSessions.get(telegramId);
    if (!session) return ctx.reply("Sesi jurnal telah berakhir. Ketik /jurnal.");
    session.step = "image_before_running";
    session.timestamp = Date.now();
    const msg = `\u{1F4F8} <b>CHART BEFORE - Analisis Sebelum Entry (Opsional)</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
Kirim <b>Foto Screenshot</b> analisa entry langsung di chat
<b>ATAU</b> tempelkan link chart <b>TradingView / Traders Casa</b> (cth: <code>https://www.tradingview.com/x/...</code> atau <code>https://app.traderscasa.com/...</code>)

<i>Atau klik tombol lewati untuk langsung mencatat posisi running:</i>`;
    const imgKeyboard = [
      [Markup.button.callback("\u23E9 Lewati Foto & Simpan Trade Running", "js_save_running_now")],
      [Markup.button.callback("\u274C Batalkan Jurnal", "cmd_cancel_journal")]
    ];
    if (ctx.callbackQuery) {
      await ctx.editMessageText(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: imgKeyboard } }).catch(() => ctx.reply(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: imgKeyboard } }));
    } else {
      await ctx.reply(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: imgKeyboard } });
    }
  });
  bot2.action("js_save_running_now", async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {
    });
    const telegramId = ctx.from?.id?.toString();
    const session = journalSessions.get(telegramId);
    if (!session) return ctx.reply("Sesi jurnal telah berakhir. Ketik /jurnal.");
    await saveRunningTrade(ctx, telegramId, session);
  });
  bot2.action("js_pos_closed", async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {
    });
    const telegramId = ctx.from?.id?.toString();
    const session = journalSessions.get(telegramId);
    if (!session) return ctx.reply("Sesi jurnal telah berakhir. Ketik /jurnal.");
    session.step = "result";
    session.timestamp = Date.now();
    const msg = `\u{1F4DD} <b>JURNAL TRADE XAUUSD (Status Hasil Selesai)</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F4C8} <b>XAUUSD</b> (${session.direction}) | Lot: <b>${session.lot}</b>

Pilih status hasil dari trade ini:`;
    const resKeyboard = [
      [Markup.button.callback("\u{1F3C6} WIN (Profit)", "jr_WIN"), Markup.button.callback("\u274C LOSS (Rugi)", "jr_LOSS")],
      [
        Markup.button.callback("\u2696\uFE0F BE+ (+Small Profit)", "jr_BE_PLUS"),
        Markup.button.callback("\u2696\uFE0F BE (Impas 0)", "jr_BE"),
        Markup.button.callback("\u2696\uFE0F BE- (-Small Loss)", "jr_BE_MINUS")
      ],
      [Markup.button.callback("\u274C Batalkan", "cmd_cancel_journal")]
    ];
    await ctx.editMessageText(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: resKeyboard } }).catch(() => ctx.reply(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: resKeyboard } }));
  });
  bot2.action(/jr_(WIN|LOSS|BE|BE_PLUS|BE_MINUS)/, async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {
    });
    const rawRes = ctx.match[1];
    const telegramId = ctx.from?.id?.toString();
    const session = journalSessions.get(telegramId);
    if (!session) return ctx.reply("Sesi jurnal telah berakhir. Ketik /jurnal.");
    let mappedRes = "WIN";
    if (rawRes === "BE_PLUS") mappedRes = "BE+";
    else if (rawRes === "BE_MINUS") mappedRes = "BE-";
    else if (rawRes === "BE") mappedRes = "BE";
    else if (rawRes === "LOSS") mappedRes = "LOSS";
    session.result = mappedRes;
    session.timestamp = Date.now();
    if (mappedRes === "BE") {
      session.pnl = 0;
      return promptCloseTimeStep(ctx, session);
    }
    session.step = "pnl";
    let statusLabel = "\u{1F3C6} <b>WIN (Profit)</b>";
    if (mappedRes === "BE+") statusLabel = "\u2696\uFE0F <b>BE+ (Profit Tipis Sesuai Batas BE)</b>";
    else if (mappedRes === "BE-") statusLabel = "\u2696\uFE0F <b>BE- (Loss Tipis Sesuai Batas BE)</b>";
    else if (mappedRes === "LOSS") statusLabel = "\u274C <b>LOSS (Rugi)</b>";
    const msg = `\u{1F4B5} <b>JURNAL TRADE XAUUSD (Realized P/L)</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
Status: ${statusLabel}

Ketik nominal Realized P/L dalam USD / USC di chat:
\u2022 Contoh jika untung: <code>+125.50</code> atau <code>+5.00</code>
\u2022 Contoh jika rugi: <code>-45.00</code> atau <code>-5.00</code>`;
    await ctx.editMessageText(msg, { parse_mode: "HTML" }).catch(() => ctx.reply(msg, { parse_mode: "HTML" }));
  });
  const promptCloseTimeStep = async (ctx, session) => {
    session.step = "close_time";
    session.timestamp = Date.now();
    const nowWib = getWibTimeAndSession();
    const msg = `\u23F0 <b>JAM SELESAI / TUTUP TRADE (Close Time)</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F552} Waktu saat ini: <b>${nowWib.timeStr} WIB</b> (${nowWib.sessionName})

Pilih tombol di bawah untuk menggunakan jam sekarang,
atau ketik jam tutup manual di chat (format <i>HH:mm</i>, cth: <code>17:30</code>):`;
    const timeKeyboard = [
      [Markup.button.callback(`\u23F0 Gunakan Jam Sekarang (${nowWib.timeStr} WIB)`, "js_close_time_now")],
      [Markup.button.callback("\u274C Batalkan Jurnal", "cmd_cancel_journal")]
    ];
    if (ctx.callbackQuery) {
      await ctx.editMessageText(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: timeKeyboard } }).catch(() => ctx.reply(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: timeKeyboard } }));
    } else {
      await ctx.reply(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: timeKeyboard } });
    }
  };
  bot2.action("js_close_time_now", async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {
    });
    const telegramId = ctx.from?.id?.toString();
    const session = journalSessions.get(telegramId);
    if (!session) return ctx.reply("Sesi jurnal telah berakhir. Ketik /jurnal.");
    const sess = getWibTimeAndSession();
    session.close_time = sess.timeStr;
    return promptCloseNotesStep(ctx, session);
  });
  const promptCloseNotesStep = async (ctx, session) => {
    session.step = "close_notes";
    session.timestamp = Date.now();
    const msg = `\u{1F4DD} <b>ALASAN CLOSE / EVALUASI HASIL (Opsional)</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
Ketik alasan penutupan trade ini di chat
(cth: <i>Kena TP 1</i> atau <i>Manual cut karena news High Impact</i>):

<i>Atau klik tombol lewati jika tidak ingin mengisi:</i>`;
    const closeNotesKeyboard = [
      [Markup.button.callback("\u23E9 Lewati Alasan Close", "js_skip_close_notes")],
      [Markup.button.callback("\u274C Batalkan Jurnal", "cmd_cancel_journal")]
    ];
    if (ctx.callbackQuery) {
      await ctx.editMessageText(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: closeNotesKeyboard } }).catch(() => ctx.reply(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: closeNotesKeyboard } }));
    } else {
      await ctx.reply(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: closeNotesKeyboard } });
    }
  };
  bot2.action("js_skip_close_notes", async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {
    });
    const telegramId = ctx.from?.id?.toString();
    const session = journalSessions.get(telegramId);
    if (!session) return ctx.reply("Sesi jurnal telah berakhir. Ketik /jurnal.");
    session.close_notes = "";
    return promptBeforeImageStep(ctx, session);
  });
  const promptBeforeImageStep = async (ctx, session) => {
    session.step = "image_before";
    session.timestamp = Date.now();
    const msg = `\u{1F4F8} <b>CHART BEFORE - Analisis Sebelum Entry (Opsional)</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
Kirim <b>Foto Screenshot</b> analisa sebelum entry langsung di chat
<b>ATAU</b> tempelkan link chart <b>TradingView / Traders Casa</b> (cth: <code>https://www.tradingview.com/x/...</code> atau <code>https://app.traderscasa.com/...</code>)

<i>Atau klik tombol lewati:</i>`;
    const imgKeyboard = [
      [Markup.button.callback("\u23E9 Lewati Foto Before", "js_skip_before")],
      [Markup.button.callback("\u274C Batalkan Jurnal", "cmd_cancel_journal")]
    ];
    if (ctx.callbackQuery) {
      await ctx.editMessageText(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: imgKeyboard } }).catch(() => ctx.reply(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: imgKeyboard } }));
    } else {
      await ctx.reply(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: imgKeyboard } });
    }
  };
  bot2.action("js_skip_before", async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {
    });
    const telegramId = ctx.from?.id?.toString();
    const session = journalSessions.get(telegramId);
    if (!session) return ctx.reply("Sesi jurnal telah berakhir. Ketik /jurnal.");
    session.image_before = "";
    return promptAfterImageStep(ctx, session);
  });
  const promptAfterImageStep = async (ctx, session) => {
    session.step = "image_after";
    session.timestamp = Date.now();
    const msg = `\u{1F4F8} <b>CHART AFTER - Hasil Sesudah Selesai (Opsional)</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
Kirim <b>Foto Screenshot</b> hasil trade langsung di chat
<b>ATAU</b> tempelkan link chart <b>TradingView / Traders Casa</b> (cth: <code>https://www.tradingview.com/x/...</code> atau <code>https://app.traderscasa.com/...</code>)

<i>Atau klik tombol lewati untuk langsung menyelesaikan & simpan:</i>`;
    const imgKeyboard = [
      [Markup.button.callback("\u23E9 Lewati & Simpan Trade", "js_save_trade")],
      [Markup.button.callback("\u274C Batalkan Jurnal", "cmd_cancel_journal")]
    ];
    if (ctx.callbackQuery) {
      await ctx.editMessageText(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: imgKeyboard } }).catch(() => ctx.reply(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: imgKeyboard } }));
    } else {
      await ctx.reply(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: imgKeyboard } });
    }
  };
  bot2.action("js_skip_after", async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {
    });
    const telegramId = ctx.from?.id?.toString();
    const session = journalSessions.get(telegramId);
    if (!session) return ctx.reply("Sesi jurnal telah berakhir. Ketik /jurnal.");
    session.image_after = "";
    return completeInteractiveJournal(ctx, telegramId, session);
  });
  bot2.action("js_save_trade", async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {
    });
    const telegramId = ctx.from?.id?.toString();
    const session = journalSessions.get(telegramId);
    if (!session) return ctx.reply("Sesi jurnal telah berakhir. Ketik /jurnal.");
    await completeInteractiveJournal(ctx, telegramId, session);
  });
  bot2.action("cmd_cancel_journal", async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {
    });
    const telegramId = ctx.from?.id?.toString();
    if (telegramId) journalSessions.delete(telegramId);
    await ctx.editMessageText("\u274C Pencatatan jurnal dibatalkan.", {
      reply_markup: {
        inline_keyboard: [[{ text: "\u{1F4F1} Buka Menu", callback_data: "cmd_menu" }]]
      }
    }).catch(() => ctx.reply("Pencatatan jurnal dibatalkan."));
  });
  const saveRunningTrade = async (ctx, telegramId, s) => {
    try {
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (!user) return ctx.reply("\u274C Akun tidak ditemukan.");
      journalSessions.delete(telegramId);
      const pair = "XAUUSD";
      const direction = s.direction || "BUY";
      const lot = s.lot || 0.01;
      const entry = s.entry || 0;
      const sl = s.sl || 0;
      const tp = s.tp || 0;
      const setup = "Setup Pribadi";
      const mode = user.current_mode || "backtest";
      const sess = getWibTimeAndSession(s.trade_time);
      const finalBefore = s.image_before ? normalizeTradingViewUrl(s.image_before) : null;
      const finalNotes = s.notes && s.notes.trim() ? s.notes.trim() : "Posisi Running XAUUSD";
      const insertRes = await db2.execute({
        sql: `INSERT INTO trades (
          user_id, pair, direction, setup_name, entry_price, sl, tp,
          account_balance, position_size, result, realized_pl, pips,
          anxiety_level, notes, image, image_url, image_before, image_after, has_image, run_mode,
          session, trade_time, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
        args: [
          user.id,
          pair,
          direction,
          setup,
          entry,
          sl,
          tp,
          0,
          lot,
          "Pending",
          0,
          0,
          2,
          finalNotes,
          finalBefore || null,
          finalBefore || null,
          finalBefore,
          null,
          finalBefore ? 1 : 0,
          mode,
          sess.sessionName,
          sess.timeStr
        ]
      });
      const tradeId = Number(insertRes.lastInsertRowid);
      const dirBadge = direction === "BUY" ? "\u{1F7E2} BUY" : "\u{1F534} SELL";
      const card = `\u23F3 <b>POSISI TRADE RUNNING BERHASIL DICATAT!</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F194} <b>Trade ID:</b> <code>#${tradeId}</code>
\u{1F464} <b>Akun:</b> <code>${user.username}</code> (${mode})
\u{1F4C8} <b>Pair:</b> <b>XAUUSD</b> (${dirBadge})
\u{1F4E6} <b>Lot:</b> <b>${lot}</b>
` + (entry > 0 ? `\u{1F3AF} <b>Entry Price:</b> <code>${entry}</code>
` : `\u{1F3AF} <b>Entry Price:</b> <i>Market Execution</i>
`) + (sl > 0 ? `\u{1F6D1} <b>Stop Loss:</b> <code>${sl}</code>
` : `\u{1F6D1} <b>Stop Loss:</b> <i>Tanpa SL</i>
`) + (tp > 0 ? `\u{1F3AF} <b>Take Profit:</b> <code>${tp}</code>
` : `\u{1F3AF} <b>Take Profit:</b> <i>Tanpa TP</i>
`) + `\u23F0 <b>Waktu Buka:</b> <b>${sess.timeStr} WIB</b> (${sess.sessionDisplay})
\u{1F4F8} <b>Chart Before:</b> ${finalBefore ? "\u2705 Terlampir" : "\u2014"}
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F4A1} <b>PANDUAN PENUTUPAN SORE / MALAM:</b>
Nanti saat posisi ini sudah selesai/ditutup (kena TP/SL atau manual close):
\u{1F449} Cukup ketik: <code>/closed</code>
Atau klik tombol <b>[\u26A1 Tutup Trade Ini]</b> di bawah!`;
      const btns = [
        [Markup.button.callback(`\u26A1 Tutup Trade Ini (#${tradeId})`, `cls_start_${tradeId}`)],
        [Markup.button.callback("\u23F3 Lihat Semua Running", "cmd_running"), Markup.button.callback("\u{1F4F1} Menu Utama", "cmd_menu")]
      ];
      if (ctx.callbackQuery) {
        await ctx.editMessageText(card, { parse_mode: "HTML", reply_markup: { inline_keyboard: btns } }).catch(() => ctx.reply(card, { parse_mode: "HTML", reply_markup: { inline_keyboard: btns } }));
      } else {
        await ctx.reply(card, { parse_mode: "HTML", reply_markup: { inline_keyboard: btns } });
      }
    } catch (e) {
      console.error("saveRunningTrade error:", e);
      await ctx.reply("\u274C Terjadi kesalahan saat menyimpan trade running.");
    }
  };
  const completeInteractiveJournal = async (ctx, telegramId, s) => {
    try {
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (!user) return ctx.reply("\u274C Akun tidak ditemukan.");
      journalSessions.delete(telegramId);
      const pair = "XAUUSD";
      const direction = s.direction || "BUY";
      const lot = s.lot || 0.01;
      const entry = s.entry || 0;
      const sl = s.sl || 0;
      const tp = s.tp || 0;
      const result = s.result || "WIN";
      const pnl = s.pnl || 0;
      const setup = "Setup Pribadi";
      const mode = user.current_mode || "backtest";
      const isWin = result.toUpperCase() === "WIN";
      const isNano = user?.currency === "NANO";
      const pips = calculatePips(pair, entry, tp, pnl, lot, isWin, isNano);
      const openSess = getWibTimeAndSession(s.trade_time);
      const closeSess = getWibTimeAndSession(s.close_time || openSess.timeStr);
      const finalBefore = s.image_before ? normalizeTradingViewUrl(s.image_before) : null;
      const finalAfter = s.image_after ? normalizeTradingViewUrl(s.image_after) : null;
      let finalNotes = s.notes && s.notes.trim() ? s.notes.trim() : "Setup Pribadi XAUUSD";
      if (s.close_notes && s.close_notes.trim()) {
        finalNotes = `${finalNotes} | Close: ${s.close_notes.trim()}`;
      }
      const insertRes = await db2.execute({
        sql: `INSERT INTO trades (
          user_id, pair, direction, setup_name, entry_price, sl, tp,
          account_balance, position_size, result, realized_pl, pips,
          anxiety_level, notes, image, image_url, image_before, image_after, has_image, run_mode,
          session, trade_time, close_time, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
        args: [
          user.id,
          pair,
          direction,
          setup,
          entry,
          sl,
          tp,
          0,
          lot,
          result,
          pnl,
          pips,
          2,
          finalNotes,
          finalBefore || finalAfter || null,
          finalBefore || finalAfter || null,
          finalBefore,
          finalAfter,
          finalBefore || finalAfter ? 1 : 0,
          mode,
          openSess.sessionName,
          openSess.timeStr,
          closeSess.timeStr
        ]
      });
      const tradeId = insertRes.lastInsertRowid;
      const equityData = await getUserEquityData(user.id, user);
      const isCent = user?.currency === "USC" || isNano;
      const sym = isCent ? "\xA2" : user?.currency === "IDR" ? "Rp " : "$";
      const signPL = pnl >= 0 ? "+" : "";
      const signPips = pips >= 0 ? "+" : "";
      const card = `\u2705 <b>TRADE XAUUSD BERHASIL DICATAT!</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F194} <b>Trade ID:</b> #${tradeId}
\u{1F464} <b>Akun:</b> <code>${user.username}</code> (${mode})
\u{1F4C8} <b>Pair:</b> <b>XAUUSD</b> (${direction === "BUY" ? "\u{1F7E2} BUY" : "\u{1F534} SELL"})
\u{1F4E6} <b>Lot Size:</b> <b>${lot}</b>
` + (entry > 0 ? `\u{1F3AF} <b>Entry:</b> <code>${entry}</code>
` : "") + (sl > 0 ? `\u{1F6D1} <b>SL:</b> <code>${sl}</code> | \u{1F3AF} <b>TP:</b> <code>${tp}</code>
` : "") + `\u23F0 <b>Jam Buka:</b> <b>${openSess.timeStr} WIB</b> (${openSess.sessionDisplay})
\u23F0 <b>Jam Tutup:</b> <b>${closeSess.timeStr} WIB</b>
\u{1F3C6} <b>Status:</b> <b>${result}</b>
\u{1F4B5} <b>Realized P/L:</b> <b>${signPL}${sym}${pnl.toFixed(2)}</b>
\u{1F4CF} <b>Pips:</b> <b>${signPips}${pips} Pips</b>
` + (s.notes ? `\u{1F4DD} <b>Alasan Entry:</b> <i>${escapeHtml(s.notes)}</i>
` : "") + (s.close_notes ? `\u{1F4DD} <b>Alasan Close:</b> <i>${escapeHtml(s.close_notes)}</i>
` : "") + `\u{1F4F8} <b>Chart Before:</b> ${finalBefore ? "\u2705 Terlampir" : "\u2014"}
\u{1F4F8} <b>Chart After:</b> ${finalAfter ? "\u2705 Terlampir" : "\u2014"}
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u26A1 <b>Equity Terkini:</b> <b>${sym}${equityData.currentEquity.toFixed(2)}</b>
\u{1F310} <b>Web:</b> <a href="https://jalu-trading-jurnal.vercel.app/">jalu-trading-jurnal.vercel.app</a>
<i>Data tersinkronisasi otomatis ke Dashboard Web! \u2728</i>`;
      const doneKeyboard = [
        [Markup.button.url("\u{1F310} Buka di Web Dashboard", "https://jalu-trading-jurnal.vercel.app/")],
        [Markup.button.callback("\u{1F4DD} Jurnal Trade Lagi", "cmd_start_journal"), Markup.button.callback("\u{1F4B0} Cek Saldo", "cmd_saldo")],
        [Markup.button.callback("\u{1F4CA} Hari Ini", "cmd_today"), Markup.button.callback("\u{1F4F1} Menu Utama", "cmd_menu")]
      ];
      if (ctx.callbackQuery) {
        await ctx.editMessageText(card, { parse_mode: "HTML", reply_markup: { inline_keyboard: doneKeyboard } }).catch(() => ctx.reply(card, { parse_mode: "HTML", reply_markup: { inline_keyboard: doneKeyboard } }));
      } else {
        await ctx.reply(card, { parse_mode: "HTML", reply_markup: { inline_keyboard: doneKeyboard } });
      }
    } catch (e) {
      console.error("completeInteractiveJournal error:", e);
      await ctx.reply("\u274C Terjadi kesalahan saat menyimpan trade.");
    }
  };
  const handleQuickTrade = async (ctx, forcedDirection) => {
    try {
      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (!user) return sendUnlinkedPrompt(ctx);
      const rawText = (ctx.message?.text || "").trim();
      const tokens = rawText.split(/\s+/).slice(1);
      if (tokens.length === 0) {
        let helpMsg = `\u26A1 <b>FORMAT PENCATATAN TRADE CEPAT:</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
Gunakan format 1 baris mudah:

1. <b>Shortcut /buy:</b>
   <code>/buy XAUUSD 0.10 +150 WIN FVG Breakout</code>
   <code>/buy EURUSD 0.05 +80</code> (Otomatis Win)

2. <b>Shortcut /sell:</b>
   <code>/sell BTCUSD 0.02 -50 LOSS Setup BoS</code>
   <code>/sell GBPUSD 0.10 -35</code> (Otomatis Loss)

3. <b>Perintah /quick:</b>
   <code>/quick XAUUSD BUY 0.10 2650 +200 WIN</code>
   <code>/quick EURUSD SELL 0.50 -100 LOSS</code>`;
        return ctx.reply(helpMsg, { parse_mode: "HTML" });
      }
      let pair = "XAUUSD";
      let direction = forcedDirection || "BUY";
      let lot = 0.01;
      let explicitLot = false;
      let entry = 0;
      let sl = 0;
      let tp = 0;
      let pnl = 0;
      let explicitPnl = false;
      let result = "WIN";
      let explicitResult = false;
      let parsedImage = null;
      const notesArr = [];
      for (let i = 0; i < tokens.length; i++) {
        const rawToken = tokens[i];
        const t = rawToken.toUpperCase();
        if (rawToken.startsWith("http://") || rawToken.startsWith("https://")) {
          parsedImage = rawToken;
          continue;
        }
        if (rawToken.toLowerCase().startsWith("img=") || rawToken.toLowerCase().startsWith("image=")) {
          parsedImage = rawToken.split("=")[1];
          continue;
        }
        if (t === "BUY" || t === "LONG" || t === "B") {
          direction = "BUY";
          continue;
        }
        if (t === "SELL" || t === "SHORT" || t === "S") {
          direction = "SELL";
          continue;
        }
        if (t === "WIN" || t === "PROFIT" || t === "W") {
          result = "WIN";
          explicitResult = true;
          continue;
        }
        if (t === "LOSS" || t === "LOSE" || t === "RUGI" || t === "MC" || t === "L") {
          result = "LOSS";
          explicitResult = true;
          continue;
        }
        if (t === "BE+" || t === "BEPLUS" || t === "BE_PLUS" || t === "+BE") {
          result = "BE+";
          explicitResult = true;
          continue;
        }
        if (t === "BE-" || t === "BEMINUS" || t === "BE_MINUS" || t === "-BE") {
          result = "BE-";
          explicitResult = true;
          continue;
        }
        if (t === "BE" || t === "BREAKEVEN" || t === "EVEN" || t === "IMPAS") {
          result = "BE";
          explicitResult = true;
          continue;
        }
        if (t === "RUNNING" || t === "OPEN" || t === "PENDING") {
          result = "Pending";
          pnl = 0;
          explicitResult = true;
          continue;
        }
        if (rawToken.toLowerCase().startsWith("sl=")) {
          sl = parseFloat(rawToken.slice(3)) || 0;
          continue;
        }
        if (rawToken.toLowerCase().startsWith("tp=")) {
          tp = parseFloat(rawToken.slice(3)) || 0;
          continue;
        }
        if (rawToken.toLowerCase().startsWith("entry=")) {
          entry = parseFloat(rawToken.slice(6)) || 0;
          continue;
        }
        if (/^[+-]\d+(\.\d+)?$/.test(rawToken)) {
          pnl = parseFloat(rawToken);
          explicitPnl = true;
          continue;
        }
        if (/^[A-Z]{6}$/.test(t) || t === "GOLD" || t === "BTC" || t === "ETH" || t === "US30" || t === "NAS100") {
          pair = t === "GOLD" ? "XAUUSD" : t === "BTC" ? "BTCUSD" : t;
          continue;
        }
        const cleanNum = rawToken.replace("$", "").replace("\xA2", "");
        const num = parseFloat(cleanNum);
        if (!isNaN(num)) {
          if (!explicitLot && num > 0 && num <= 100 && (rawToken.includes(".") || num <= 1)) {
            lot = num;
            explicitLot = true;
            continue;
          }
          if (entry === 0 && num > 100) {
            entry = num;
            continue;
          }
          if (!explicitPnl) {
            pnl = num;
            explicitPnl = true;
            continue;
          }
        }
        notesArr.push(rawToken);
      }
      const tolerance = Number(user.be_tolerance) || 1;
      if (!explicitResult) {
        if (result !== "Pending") {
          if (pnl >= tolerance) {
            result = "WIN";
          } else if (pnl > 1e-4 && pnl < tolerance) {
            result = "BE+";
          } else if (Math.abs(pnl) <= 1e-4) {
            result = "BE";
          } else if (pnl < -1e-4 && pnl >= -tolerance) {
            result = "BE-";
          } else {
            result = "LOSS";
          }
        }
      } else {
        if (result === "WIN" && pnl < 0) pnl = Math.abs(pnl);
        if (result === "LOSS" && pnl > 0) pnl = -pnl;
        if (result === "BE+" && pnl < 0) pnl = Math.abs(pnl);
        if (result === "BE-" && pnl > 0) pnl = -pnl;
        if (result === "BE" && !explicitPnl) pnl = 0;
      }
      const setupName = notesArr.length > 0 ? notesArr.join(" ") : "Quick Telegram Trade";
      const mode = user.current_mode || "backtest";
      const isWinOrBePlus = result === "WIN" || result === "BE+";
      const isNano = user?.currency === "NANO";
      const isCent = user?.currency === "USC" || isNano;
      const sym = isCent ? "\xA2" : user?.currency === "IDR" ? "Rp " : "$";
      const pips = result === "BE" && pnl === 0 ? 0 : calculatePips(pair, entry, tp, pnl, lot, isWinOrBePlus, isNano);
      const sess = getWibTimeAndSession();
      const ins = await db2.execute({
        sql: `INSERT INTO trades (
          user_id, pair, direction, setup_name, entry_price, sl, tp,
          account_balance, position_size, result, realized_pl, pips,
          anxiety_level, notes, image, image_url, has_image, run_mode,
          session, trade_time, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
        args: [
          user.id,
          pair,
          direction,
          setupName,
          entry,
          sl,
          tp,
          0,
          lot,
          result,
          pnl,
          pips,
          2,
          setupName,
          parsedImage || null,
          parsedImage || null,
          parsedImage ? 1 : 0,
          mode,
          sess.sessionName,
          sess.timeStr
        ]
      });
      const tradeId = ins.lastInsertRowid;
      const s = await getUserEquityData(user.id, user);
      const signPL = pnl >= 0 ? "+" : "";
      const signPips = pips >= 0 ? "+" : "";
      let resultBadge = "\u{1F3C6} <b>WIN (Profit)</b>";
      if (result === "BE+") resultBadge = "\u2696\uFE0F <b>BE+ (Profit Tipis)</b>";
      else if (result === "BE") resultBadge = "\u2696\uFE0F <b>BE (Break Even Impas)</b>";
      else if (result === "BE-") resultBadge = "\u2696\uFE0F <b>BE- (Loss Tipis)</b>";
      else if (result === "LOSS") resultBadge = "\u274C <b>LOSS (Rugi)</b>";
      else if (result === "Pending") resultBadge = "\u23F3 <b>RUNNING (Posisi Terbuka)</b>";
      const msg = `\u26A1 <b>[QUICK TRADE RECORDED]</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F194} <b>ID:</b> #${tradeId} | \u{1F464} <b>Akun:</b> <code>${user.username}</code> (${mode})
\u{1F4C8} <b>Pair:</b> <b>${pair}</b> (${direction === "BUY" ? "\u{1F7E2} BUY" : "\u{1F534} SELL"})
\u{1F4E6} <b>Lot Size:</b> <b>${lot}</b>
` + (entry > 0 ? `\u{1F3AF} <b>Entry:</b> <code>${entry}</code>
` : "") + (sl > 0 ? `\u{1F6D1} <b>SL:</b> <code>${sl}</code> | ` : "") + (tp > 0 ? `\u{1F3AF} <b>TP:</b> <code>${tp}</code>
` : sl > 0 ? "\n" : "") + `\u{1F552} <b>Waktu:</b> <b>${sess.timeStr} WIB</b> (${sess.sessionBadge})
\u{1F3C6} <b>Status Outcome:</b> ${resultBadge}
\u{1F4B5} <b>Realized P/L:</b> <b>${signPL}${sym}${pnl.toFixed(2)}</b>
\u{1F4CF} <b>Pips:</b> <b>${signPips}${pips} Pips</b>
\u{1F3AF} <b>Setup:</b> <i>${setupName}</i>
` + (parsedImage ? `\u{1F4F8} <b>Screenshot:</b> \u2705 Terlampir di Web
` : "") + `\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u26A1 <b>Equity Terkini:</b> <b>${sym}${s.currentEquity.toFixed(2)}</b>
\u{1F310} <i>Data langsung tersimpan di Dashboard & Jurnal Web!</i>`;
      const quickKeys = [
        [Markup.button.callback("\u{1F4CA} Hari Ini (/today)", "cmd_today"), Markup.button.callback("\u{1F4B0} Cek Saldo", "cmd_saldo")],
        [Markup.button.callback("\u{1F4DD} Jurnal Lagi", "cmd_start_journal"), Markup.button.callback("\u21A9\uFE0F Hapus Trade Ini", "cmd_undo")]
      ];
      await ctx.reply(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: quickKeys } });
    } catch (e) {
      console.error("Quick trade error:", e);
      await ctx.reply("\u274C Terjadi kesalahan saat mencatat quick trade.");
    }
  };
  bot2.command(["quick", "q"], (ctx) => handleQuickTrade(ctx));
  bot2.command("buy", (ctx) => handleQuickTrade(ctx, "BUY"));
  bot2.command("sell", (ctx) => handleQuickTrade(ctx, "SELL"));
  const handleBulkTrades = async (ctx) => {
    try {
      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (!user) return sendUnlinkedPrompt(ctx);
      const rawText = (ctx.message?.text || "").trim();
      const rawLines = rawText.split("\n").map((l) => l.trim()).filter((l) => l.length > 0);
      const lines = [];
      for (let i = 0; i < rawLines.length; i++) {
        const line = rawLines[i];
        if (i === 0 && line.startsWith("/")) {
          const stripped = line.replace(/^\/\w+(@\w+)?\s*/i, "").trim();
          if (stripped.length > 0) {
            lines.push(stripped);
          }
        } else {
          lines.push(line);
        }
      }
      if (lines.length === 0) {
        const isNano2 = user.currency === "NANO";
        const isCent2 = user.currency === "USC" || isNano2;
        const sym2 = isCent2 ? "\xA2" : user.currency === "IDR" ? "Rp " : "$";
        const guideMsg = `\u{1F680} <b>JURNAL TRADE BULK CEPAT (/bulk)</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
Catat banyak posisi trade sekaligus dalam 1 pesan! Mendukung <b>Alasan Entry</b> dan link chart <b>Before-After (TradingView / Traders Casa)</b>.

\u{1F4CB} <b>Format Lengkap 8 Kolom (Pemisah <code>|</code>):</b>
<code>PAIR | TYPE | LOT | PNL | STATUS | REASON | TV_BEFORE | TV_AFTER</code>

\u{1F4CC} <b>Contoh 1 (8 Kolom Lengkap Before-After):</b>
<code>/bulk
XAUUSD | BUY | 0.27 | +16.88 | WIN | PC M5 + SND retest | https://www.tradingview.com/x/xxxx/ | https://www.tradingview.com/x/yyyy/
XAUUSD | SELL | 0.15 | -12.50 | LOSS | Sweep high gagal | https://www.tradingview.com/x/aaaa/ | https://www.tradingview.com/x/bbbb/</code>

\u{1F4CC} <b>Contoh 2 (Format Cepat / Shortcut):</b>
<code>/bulk
XAUUSD BUY 0.05 +120 WIN Retest H1
BUY 0.05 +80
SELL 0.10 -40 BE-</code>

\u{1F4A1} <i>Tips:</i> Kolom <code>REASON</code>, <code>TV_BEFORE</code>, dan <code>TV_AFTER</code> bersifat opsional. Link TradingView otomatis ditampilkan sebagai galeri Before-After di Web Dashboard!

\u{1F447} <i>Copy template di atas, sesuaikan data trade Anda, lalu kirim ke bot!</i>`;
        const btns = [
          [Markup.button.callback("\u26A1 Catat 1 Trade (/quick)", "cmd_start_journal"), Markup.button.callback("\u{1F4B0} Cek Saldo", "cmd_saldo")],
          [Markup.button.callback("\u{1F4F1} Menu Utama", "cmd_menu")]
        ];
        return sendOrEdit(ctx, guideMsg, false, btns);
      }
      const parsedTrades = [];
      const failedLines = [];
      for (const line of lines) {
        const item = parseBulkTradeLine(line);
        if (item) {
          parsedTrades.push(item);
        } else {
          failedLines.push(line);
        }
      }
      if (parsedTrades.length === 0) {
        return ctx.reply(
          `\u274C <b>Format Trade Tidak Terbaca</b>
Pastikan setiap baris berisi arah posisi (BUY/SELL), lot, dan nominal P/L.

Contoh:
<code>/bulk
XAUUSD | BUY | 0.27 | +16.88 | WIN | PC M5 + SND retest | https://www.tradingview.com/x/xxxx/ | https://www.tradingview.com/x/yyyy/</code>`,
          { parse_mode: "HTML" }
        );
      }
      const mode = user.current_mode || "live";
      const isNano = user.currency === "NANO";
      const isCent = user.currency === "USC" || isNano;
      const sym = isCent ? "\xA2" : user.currency === "IDR" ? "Rp " : "$";
      const sess = getWibTimeAndSession();
      const createdIds = [];
      let batchPL = 0;
      let batchWins = 0;
      let batchLosses = 0;
      let batchBEs = 0;
      let batchPips = 0;
      for (const t of parsedTrades) {
        const isWin = t.result === "WIN";
        const safeLot = Number.isFinite(t.lot) && t.lot > 0 ? t.lot : 0.01;
        const safePnl = Number.isFinite(t.pnl) ? t.pnl : 0;
        const safeEntry = Number.isFinite(t.entry) ? t.entry : 0;
        const safeSl = Number.isFinite(t.sl) ? t.sl : 0;
        const safeTp = Number.isFinite(t.tp) ? t.tp : 0;
        const rawPips = calculatePips(t.pair, safeEntry, safeTp, safePnl, safeLot, isWin, isNano);
        const pips = Number.isFinite(rawPips) ? rawPips : 0;
        const tvBeforeRaw = t.tv_before || null;
        const tvAfterRaw = t.tv_after || null;
        const imgBefore = tvBeforeRaw ? normalizeTradingViewUrl(tvBeforeRaw) : null;
        const imgAfter = tvAfterRaw ? normalizeTradingViewUrl(tvAfterRaw) : null;
        const primaryImg = imgBefore || imgAfter || null;
        const primaryUrl = tvBeforeRaw || tvAfterRaw || null;
        const hasImg = primaryImg || primaryUrl ? 1 : 0;
        const finalReason = t.reason || null;
        const finalNotes = t.reason || t.notes || "Bulk Quick Trade";
        batchPL += safePnl;
        if (t.result === "WIN") batchWins++;
        else if (t.result === "LOSS") batchLosses++;
        else batchBEs++;
        batchPips += pips;
        const ins = await db2.execute({
          sql: `INSERT INTO trades (
            user_id, pair, direction, setup_name, entry_price, sl, tp,
            account_balance, position_size, result, realized_pl, pips,
            anxiety_level, notes, reason, image, image_url, image_before, image_after,
            tv_before, tv_after, has_image, run_mode, session, trade_time, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
          args: [
            user.id,
            t.pair,
            t.direction,
            finalNotes,
            safeEntry,
            safeSl,
            safeTp,
            0,
            safeLot,
            t.result,
            safePnl,
            pips,
            2,
            finalNotes,
            finalReason,
            primaryImg,
            primaryUrl,
            imgBefore,
            imgAfter,
            tvBeforeRaw,
            tvAfterRaw,
            hasImg,
            mode,
            sess.sessionName,
            sess.timeStr
          ]
        });
        if (ins.lastInsertRowid) {
          createdIds.push(Number(ins.lastInsertRowid));
        }
      }
      const batchKey = `${user.id}_${Date.now()}`;
      recentBulkBatches.set(batchKey, {
        tradeIds: createdIds,
        userId: user.id,
        timestamp: Date.now()
      });
      const s = await getUserEquityData(user.id, user);
      const targetGoal = user.target_balance ? Number(user.target_balance) : s.initialBal > 0 ? Math.round(s.initialBal * 1.2) : 10800;
      const goalPct = targetGoal > 0 ? Math.min(100, Math.max(0, s.currentEquity / targetGoal * 100)) : 0;
      const pBar = renderProgressBar(goalPct, 10);
      const remainingGoal = Math.max(0, targetGoal - s.currentEquity);
      const batchWinRate = parsedTrades.length > 0 ? (batchWins / parsedTrades.length * 100).toFixed(1) : "0.0";
      const batchSignPL = batchPL >= 0 ? "+" : "";
      let listText = "";
      const displayTrades = parsedTrades.slice(0, 8);
      displayTrades.forEach((t, idx) => {
        const dirIcon = t.direction === "BUY" ? "\u{1F7E2}" : "\u{1F534}";
        const sign = t.pnl >= 0 ? "+" : "";
        const tradePips = calculatePips(t.pair, t.entry, t.tp, t.pnl, t.lot, t.result === "WIN", isNano);
        const pipsSign = tradePips >= 0 ? "+" : "";
        const chartFlag = t.tv_before && t.tv_after ? " \u{1F4F8} Before/After" : t.tv_before || t.tv_after ? " \u{1F4F8} Chart" : "";
        const reasonLine = t.reason ? `
   \u{1F4DD} <i>${escapeHtml(t.reason)}</i>` : "";
        listText += `${idx + 1}. ${dirIcon} <b>${t.pair}</b> ${t.direction} | ${t.lot} Lot | <b>${sign}${sym}${t.pnl.toFixed(2)}</b> (${pipsSign}${tradePips}p) | <i>${t.result}</i>${chartFlag}${reasonLine}
`;
      });
      if (parsedTrades.length > 8) {
        listText += `   <i>... dan ${parsedTrades.length - 8} trade lainnya</i>
`;
      }
      let msg = `\u{1F680} <b>[${parsedTrades.length} TRADE BULK BERHASIL DICATAT]</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F464} <b>Akun:</b> <code>${user.username}</code> (${mode})
\u{1F552} <b>Waktu:</b> <b>${sess.timeStr} WIB</b> (${sess.sessionDisplay})

\u{1F4CB} <b>Daftar Eksekusi:</b>
${listText}\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F4CA} <b>Ringkasan Batch Ini:</b>
\u2022 Net Batch P/L: <b>${batchSignPL}${sym}${batchPL.toLocaleString("en-US", { minimumFractionDigits: 2 })}</b>
\u2022 Win Rate: <b>${batchWinRate}%</b> (${batchWins}W \xB7 ${batchLosses}L${batchBEs > 0 ? ` \xB7 ${batchBEs}BE` : ""})
\u2022 Akumulasi Pips: <b>${batchPips >= 0 ? "+" : ""}${batchPips} Pips</b>
\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
\u26A1 <b>Equity Terkini:</b> <b>${sym}${s.currentEquity.toLocaleString("en-US", { minimumFractionDigits: 2 })}</b>
\u{1F3AF} <b>Progress to Goal:</b> <b>${pBar} ${goalPct.toFixed(1)}%</b>
   <i>${s.currentEquity >= targetGoal ? "\u{1F3C6} TARGET TERCAPAI!" : `Sisa ${sym}${remainingGoal.toLocaleString("en-US", { minimumFractionDigits: 2 })} menuju target ${sym}${targetGoal.toLocaleString("en-US", { minimumFractionDigits: 2 })}`}</i>`;
      if (failedLines.length > 0) {
        msg += `

\u26A0\uFE0F <i>${failedLines.length} baris diabaikan karena format tidak sesuai.</i>`;
      }
      const buttons = [
        [Markup.button.callback("\u{1F4CA} Cek /today", "cmd_today"), Markup.button.callback("\u{1F4B0} Cek Saldo", "cmd_saldo")],
        [Markup.button.callback("\u21A9\uFE0F Batalkan Batch Ini", `undo_batch_${batchKey}`)],
        [Markup.button.callback("\u{1F4F1} Menu Utama", "cmd_menu")]
      ];
      await ctx.reply(msg, {
        parse_mode: "HTML",
        reply_markup: { inline_keyboard: buttons }
      });
    } catch (e) {
      console.error("handleBulkTrades error:", e);
      await ctx.reply("\u274C Terjadi kesalahan saat memproses trade bulk.");
    }
  };
  bot2.command(["bulk", "batch", "jurnalbulk", "multitrade", "massal"], handleBulkTrades);
  bot2.action("cmd_bulk_prompt", handleBulkTrades);
  bot2.action(/^undo_batch_(.+)$/, async (ctx) => {
    try {
      const batchKey = ctx.match[1];
      const batch = recentBulkBatches.get(batchKey);
      if (!batch || batch.tradeIds.length === 0) {
        return ctx.reply("\u26A0\uFE0F Data batch tidak ditemukan atau sudah dibatalkan sebelumnya.");
      }
      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (!user || user.id !== batch.userId) {
        return ctx.reply("\u274C Akses ditolak.");
      }
      for (const id of batch.tradeIds) {
        await db2.execute({ sql: "DELETE FROM trades WHERE id = ?", args: [id] });
      }
      recentBulkBatches.delete(batchKey);
      const s = await getUserEquityData(user.id, user);
      const isCent = user.currency === "USC" || user.currency === "NANO";
      const sym = isCent ? "\xA2" : user.currency === "IDR" ? "Rp " : "$";
      const undoMsg = `\u21A9\uFE0F <b>BATCH TRADE BERHASIL DIBATALKAN!</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
Sebanyak <b>${batch.tradeIds.length} trade</b> telah dihapus dari log akun <code>${user.username}</code>.
\u26A1 Equity dipulihkan ke: <b>${sym}${s.currentEquity.toFixed(2)}</b>`;
      const btns = [
        [Markup.button.callback("\u{1F4B0} Cek Saldo", "cmd_saldo"), Markup.button.callback("\u{1F4CA} Hari Ini", "cmd_today")],
        [Markup.button.callback("\u{1F4F1} Menu Utama", "cmd_menu")]
      ];
      await sendOrEdit(ctx, undoMsg, false, btns);
    } catch (e) {
      console.error("undo batch error:", e);
      await ctx.reply("\u274C Gagal membatalkan batch trade.");
    }
  });
  const handleRunningTrades = async (ctx) => {
    try {
      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (!user) return sendUnlinkedPrompt(ctx);
      const openRes = await db2.execute({
        sql: "SELECT * FROM trades WHERE user_id = ? AND result = 'Pending' ORDER BY id DESC LIMIT 10",
        args: [user.id]
      });
      const openTrades = openRes.rows;
      if (openTrades.length === 0) {
        const noTradeMsg = `\u23F3 <b>TIDAK ADA TRADE BERJALAN</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
Semua trade Anda telah ditutup / realized.

Untuk mencatat posisi baru yang sedang berjalan, gunakan:
<code>/quick [pair] [buy/sell] [lot] [entry] RUNNING</code>
Contoh: <code>/quick XAUUSD BUY 0.10 2650 RUNNING</code>`;
        if (ctx.callbackQuery) {
          return ctx.editMessageText(noTradeMsg, {
            parse_mode: "HTML",
            reply_markup: { inline_keyboard: [[{ text: "\u{1F519} Menu Utama", callback_data: "cmd_menu" }]] }
          }).catch(() => ctx.reply(noTradeMsg, { parse_mode: "HTML" }));
        }
        return ctx.reply(noTradeMsg, { parse_mode: "HTML" });
      }
      let msg = `\u23F3 <b>DAFTAR TRADE RUNNING / PENDING (${openTrades.length})</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F464} Akun: <code>${user.username}</code>

`;
      const buttons = [];
      openTrades.forEach((t) => {
        const dirBadge = t.direction === "BUY" ? "\u{1F7E2} BUY" : "\u{1F534} SELL";
        msg += `\u2022 <b>#${t.id} ${t.pair}</b> (${dirBadge}) | Lot: <b>${t.position_size || 0.01}</b>
  Entry: <code>${t.entry_price || "-"}</code> | SL: <code>${t.sl || "-"}</code> | TP: <code>${t.tp || "-"}</code>
  Setup: <i>${t.setup_name || "-"}</i>

`;
        buttons.push([
          Markup.button.callback(`\u26A1 Tutup #${t.id} (${t.direction})`, `cls_start_${t.id}`),
          Markup.button.callback(`\u{1F3C6} WIN`, `close_trade_${t.id}_WIN`),
          Markup.button.callback(`\u274C LOSS`, `close_trade_${t.id}_LOSS`)
        ]);
      });
      msg += `\u{1F4A1} <i>Tutup posisi dengan perintah:</i>
\u2022 <code>/closed</code> (Wizard interaktif step-by-step 1/1)
\u2022 <code>/closed +120</code> (Langsung tutup WIN +$120)
\u2022 <code>/closed -45</code> (Langsung tutup LOSS -$45)
\u2022 Atau klik tombol <b>[\u26A1 Tutup]</b> di atas.`;
      buttons.push([{ text: "\u{1F519} Menu Utama", callback_data: "cmd_menu" }]);
      if (ctx.callbackQuery) {
        await ctx.editMessageText(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: buttons } }).catch(() => ctx.reply(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: buttons } }));
      } else {
        await ctx.reply(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: buttons } });
      }
    } catch (e) {
      console.error(e);
      await ctx.reply("\u274C Terjadi kesalahan saat memuat trade running.");
    }
  };
  bot2.command(["running", "pending", "open"], handleRunningTrades);
  const startCloseWizardForTrade = async (ctx, user, trade) => {
    const telegramId = ctx.from?.id?.toString();
    if (!telegramId) return;
    closeSessions.set(telegramId, {
      step: "result",
      tradeId: Number(trade.id),
      pair: trade.pair || "XAUUSD",
      direction: trade.direction || "BUY",
      lot: trade.position_size || 0.01,
      entry: trade.entry_price || 0,
      sl: trade.sl || 0,
      tp: trade.tp || 0,
      open_time: trade.trade_time || "",
      notes: trade.notes || "",
      timestamp: Date.now()
    });
    const dirBadge = trade.direction === "BUY" ? "\u{1F7E2} BUY" : "\u{1F534} SELL";
    const msg = `\u26A1 <b>TUTUP TRADE RUNNING (Langkah 1/5 - Status Hasil)</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F194} <b>Trade ID:</b> <code>#${trade.id}</code>
\u{1F4C8} <b>${trade.pair || "XAUUSD"}</b> (${dirBadge}) | Lot: <b>${trade.position_size || 0.01}</b>
\u{1F3AF} Entry: <code>${trade.entry_price || "-"}</code> | \u{1F6D1} SL: <code>${trade.sl || "-"}</code> | \u{1F3AF} TP: <code>${trade.tp || "-"}</code>
\u23F0 Jam Buka: <b>${trade.trade_time || "Pagi"} WIB</b>

Bagaimana hasil akhir trade ini saat ditutup?`;
    const btns = [
      [Markup.button.callback("\u{1F3C6} WIN (Profit)", "cls_res_WIN"), Markup.button.callback("\u274C LOSS (Rugi)", "cls_res_LOSS")],
      [
        Markup.button.callback("\u2696\uFE0F BE+ (+Small Profit)", "cls_res_BE_PLUS"),
        Markup.button.callback("\u2696\uFE0F BE (Impas 0)", "cls_res_BE"),
        Markup.button.callback("\u2696\uFE0F BE- (-Small Loss)", "cls_res_BE_MINUS")
      ],
      [Markup.button.callback("\u274C Batalkan", "cls_cancel")]
    ];
    if (ctx.callbackQuery) {
      await ctx.editMessageText(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: btns } }).catch(() => ctx.reply(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: btns } }));
    } else {
      await ctx.reply(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: btns } });
    }
  };
  const promptCloseTimeForClose = async (ctx, cs) => {
    cs.step = "close_time";
    cs.timestamp = Date.now();
    const nowWib = getWibTimeAndSession();
    const sign = (cs.pnl || 0) >= 0 ? "+" : "";
    const resLabel = cs.result === "WIN" ? "\u{1F3C6} WIN" : cs.result === "LOSS" ? "\u274C LOSS" : "\u2696\uFE0F BE";
    const msg = `\u23F0 <b>JAM TUTUP / CLOSE TRADE (Langkah 3/5)</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F194} <b>Trade ID:</b> <code>#${cs.tradeId}</code> (${cs.pair} ${cs.direction})
Hasil: <b>${resLabel}</b> | P/L: <b>${sign}$${(cs.pnl || 0).toFixed(2)}</b>
\u{1F552} Waktu saat ini: <b>${nowWib.timeStr} WIB</b> (${nowWib.sessionName})

Pilih tombol di bawah untuk menggunakan jam sekarang,
atau ketik jam tutup manual di chat (format <i>HH:mm</i>, cth: <code>17:30</code>):`;
    const btns = [
      [Markup.button.callback(`\u23F0 Gunakan Jam Sekarang (${nowWib.timeStr} WIB)`, "cls_close_time_now")],
      [Markup.button.callback("\u274C Batalkan", "cls_cancel")]
    ];
    if (ctx.callbackQuery) {
      await ctx.editMessageText(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: btns } }).catch(() => ctx.reply(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: btns } }));
    } else {
      await ctx.reply(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: btns } });
    }
  };
  const promptCloseNotesForClose = async (ctx, cs) => {
    cs.step = "close_notes";
    cs.timestamp = Date.now();
    const msg = `\u{1F4DD} <b>ALASAN CLOSE / EVALUASI (Langkah 4/5 - Opsional)</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F194} <b>Trade ID:</b> <code>#${cs.tradeId}</code> | Jam Tutup: <b>${cs.close_time || "Sekarang"} WIB</b>

Ketik <b>alasan penutupan</b> atau evaluasi trading di chat
(cth: <i>Kena TP target 1</i>, <i>Trailing stop hit</i>, atau <i>Manual cut sebelum news</i>):

<i>Atau klik tombol lewati jika tidak ingin mengisi alasan:</i>`;
    const btns = [
      [Markup.button.callback("\u23E9 Lewati Alasan Close", "cls_skip_close_notes")],
      [Markup.button.callback("\u274C Batalkan", "cls_cancel")]
    ];
    if (ctx.callbackQuery) {
      await ctx.editMessageText(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: btns } }).catch(() => ctx.reply(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: btns } }));
    } else {
      await ctx.reply(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: btns } });
    }
  };
  const promptCloseAfterImage = async (ctx, cs) => {
    cs.step = "image_after";
    cs.timestamp = Date.now();
    const sign = (cs.pnl || 0) >= 0 ? "+" : "";
    const resLabel = cs.result === "WIN" ? "\u{1F3C6} WIN" : cs.result === "LOSS" ? "\u274C LOSS" : "\u2696\uFE0F BE";
    const msg = `\u{1F4F8} <b>TUTUP TRADE #${cs.tradeId} (Langkah 5/5 - Chart After / Bukti)</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
Hasil: <b>${resLabel}</b> | P/L: <b>${sign}$${(cs.pnl || 0).toFixed(2)}</b>
\u23F0 Jam Tutup: <b>${cs.close_time || "Sekarang"} WIB</b>

Kirim <b>Foto Screenshot</b> hasil penutupan trade langsung di chat
<b>ATAU</b> tempelkan link chart <b>TradingView / Traders Casa</b> (cth: <code>https://www.tradingview.com/x/...</code> atau <code>https://app.traderscasa.com/...</code>)

<i>Atau klik tombol di bawah untuk langsung menyelesaikan & menyimpan ke jurnal:</i>`;
    const btns = [
      [Markup.button.callback("\u23E9 Lewati & Selesai Simpan", "cls_skip_after")],
      [Markup.button.callback("\u274C Batalkan", "cls_cancel")]
    ];
    if (ctx.callbackQuery) {
      await ctx.editMessageText(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: btns } }).catch(() => ctx.reply(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: btns } }));
    } else {
      await ctx.reply(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: btns } });
    }
  };
  const executeTradeClose = async (ctx, user, trade, result, pnl, imageAfter, closeNotes, closeTime) => {
    try {
      const telegramId = ctx.from?.id?.toString();
      if (telegramId) closeSessions.delete(telegramId);
      const isNano = user.currency === "NANO";
      const isWinOrBePlus = result === "WIN" || result === "BE+";
      const pips = result === "BE" && pnl === 0 ? 0 : calculatePips(trade.pair || "XAUUSD", trade.entry_price || 0, trade.tp || 0, pnl, trade.position_size || 0.01, isWinOrBePlus, isNano);
      const finalAfter = imageAfter ? normalizeTradingViewUrl(imageAfter) : null;
      const finalCloseTime = closeTime || getWibTimeAndSession().timeStr;
      const existingNotes = (trade.notes || "").trim();
      let appendedNotes = existingNotes;
      if (closeNotes && closeNotes.trim()) {
        appendedNotes = existingNotes ? `${existingNotes} | Close: ${closeNotes.trim()}` : `Close: ${closeNotes.trim()}`;
      }
      await db2.execute({
        sql: `UPDATE trades SET 
          result = ?,
          realized_pl = ?,
          pips = ?,
          close_time = ?,
          image_after = COALESCE(?, image_after),
          image_url = COALESCE(?, image_after, image_url, image),
          image = COALESCE(?, image, image_url),
          has_image = CASE WHEN (? IS NOT NULL OR image IS NOT NULL OR image_before IS NOT NULL) THEN 1 ELSE 0 END,
          notes = ?
        WHERE id = ? AND user_id = ?`,
        args: [result, pnl, pips, finalCloseTime, finalAfter, finalAfter, finalAfter, finalAfter, appendedNotes, trade.id, user.id]
      });
      const s = await getUserEquityData(user.id, user);
      const isCent = user.currency === "USC" || isNano;
      const sym = isCent ? "\xA2" : user.currency === "IDR" ? "Rp " : "$";
      const targetGoal = user.target_balance ? Number(user.target_balance) : s.initialBal > 0 ? Math.round(s.initialBal * 1.2) : 10800;
      const goalPct = targetGoal > 0 ? Math.min(100, Math.max(0, s.currentEquity / targetGoal * 100)) : 0;
      const pBar = renderProgressBar(goalPct, 10);
      const signPL = pnl >= 0 ? "+" : "";
      const signPips = pips >= 0 ? "+" : "";
      const dirBadge = trade.direction === "BUY" ? "\u{1F7E2} BUY" : "\u{1F534} SELL";
      const entryReason = existingNotes.replace(/\s*\|\s*Close:.*$/i, "").trim();
      const cleanCloseReason = closeNotes?.trim() || "";
      let statusBadge = "\u{1F3C6} <b>WIN (Profit)</b>";
      if (result === "BE+") statusBadge = "\u2696\uFE0F <b>BE+ (Profit Tipis)</b>";
      else if (result === "BE") statusBadge = "\u2696\uFE0F <b>BE (Break Even Impas)</b>";
      else if (result === "BE-") statusBadge = "\u2696\uFE0F <b>BE- (Loss Tipis)</b>";
      else if (result === "LOSS") statusBadge = "\u274C <b>LOSS (Rugi)</b>";
      const card = `\u{1F3C1} <b>[TRADE #${trade.id} RESMI DITUTUP & TERSIMPAN]</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F464} <b>Akun:</b> <code>${user.username}</code> (${user.current_mode || "backtest"})
\u{1F4C8} <b>Pair:</b> <b>${trade.pair || "XAUUSD"}</b> (${dirBadge})
\u{1F4E6} <b>Lot Size:</b> <b>${trade.position_size || 0.01}</b>
` + (trade.entry_price > 0 ? `\u{1F3AF} <b>Entry:</b> <code>${trade.entry_price}</code>
` : "") + (trade.sl > 0 ? `\u{1F6D1} <b>SL:</b> <code>${trade.sl}</code> | ` : "") + (trade.tp > 0 ? `\u{1F3AF} <b>TP:</b> <code>${trade.tp}</code>
` : trade.sl > 0 ? "\n" : "") + `\u23F0 <b>Jam Buka:</b> <b>${trade.trade_time || "09:00"} WIB</b>
\u23F0 <b>Jam Tutup:</b> <b>${finalCloseTime} WIB</b>
\u{1F3C6} <b>Status Akhir:</b> ${statusBadge}
\u{1F4B5} <b>Realized P/L:</b> <b>${signPL}${sym}${pnl.toFixed(2)}</b>
\u{1F4CF} <b>Pips:</b> <b>${signPips}${pips} Pips</b>
` + (entryReason ? `\u{1F4DD} <b>Alasan Entry:</b> <i>${escapeHtml(entryReason)}</i>
` : "") + (cleanCloseReason ? `\u{1F4DD} <b>Alasan Close:</b> <i>${escapeHtml(cleanCloseReason)}</i>
` : "") + (trade.image_before ? `\u{1F4F8} <b>Chart Before:</b> \u2705 Terlampir
` : "") + (finalAfter ? `\u{1F4F8} <b>Chart After:</b> \u2705 Terlampir
` : "") + `\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u26A1 <b>Equity Terkini:</b> <b>${sym}${s.currentEquity.toLocaleString("en-US", { minimumFractionDigits: 2 })}</b>
\u{1F3AF} <b>Progress to Goal:</b> <b>${pBar} ${goalPct.toFixed(1)}%</b>
\u{1F310} <i>Data tersinkronisasi otomatis ke Dashboard Web! \u2728</i>`;
      const btns = [
        [Markup.button.url("\u{1F310} Buka di Web Dashboard", "https://jalu-trading-jurnal.vercel.app/")],
        [Markup.button.callback("\u{1F4CA} Cek Hari Ini (/today)", "cmd_today"), Markup.button.callback("\u{1F4B0} Cek Saldo", "cmd_saldo")],
        [Markup.button.callback("\u{1F4DD} Jurnal Trade Baru", "cmd_start_journal"), Markup.button.callback("\u{1F4F1} Menu Utama", "cmd_menu")]
      ];
      if (ctx.callbackQuery) {
        await ctx.editMessageText(card, { parse_mode: "HTML", reply_markup: { inline_keyboard: btns } }).catch(() => ctx.reply(card, { parse_mode: "HTML", reply_markup: { inline_keyboard: btns } }));
      } else {
        await ctx.reply(card, { parse_mode: "HTML", reply_markup: { inline_keyboard: btns } });
      }
    } catch (e) {
      console.error("executeTradeClose error:", e);
      await ctx.reply("\u274C Gagal menutup trade.");
    }
  };
  const handleClosedCommand = async (ctx) => {
    try {
      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (!user) return sendUnlinkedPrompt(ctx);
      const rawText = (ctx.message?.text || "").trim();
      const parts = rawText.split(/\s+/).slice(1);
      const openRes = await db2.execute({
        sql: "SELECT * FROM trades WHERE user_id = ? AND result = 'Pending' ORDER BY id DESC",
        args: [user.id]
      });
      const openTrades = openRes.rows;
      if (openTrades.length === 0) {
        const msg = `\u23F3 <b>TIDAK ADA TRADE RUNNING</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
Saat ini tidak ada posisi terbuka yang sedang berjalan di akun Anda.

Untuk mencatat posisi running di pagi hari:
\u2022 Ketik <code>/jurnal</code> lalu pilih <b>[\u23F3 Masih Running]</b>
\u2022 Atau <code>/quick XAUUSD BUY 0.10 2650 RUNNING</code>`;
        const noBtns = [
          [Markup.button.callback("\u{1F4DD} Jurnal Baru Sekarang", "cmd_start_journal")],
          [Markup.button.callback("\u{1F4F1} Menu Utama", "cmd_menu")]
        ];
        if (ctx.callbackQuery) {
          return ctx.editMessageText(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: noBtns } }).catch(() => ctx.reply(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: noBtns } }));
        }
        return ctx.reply(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: noBtns } });
      }
      if (parts.length > 0) {
        let targetTrade = null;
        let argOffset = 0;
        const maybeId = parseInt(parts[0], 10);
        if (!isNaN(maybeId) && maybeId > 0 && parts.length > 1) {
          targetTrade = openTrades.find((t) => t.id === maybeId);
          if (targetTrade) {
            argOffset = 1;
          }
        }
        if (!targetTrade) {
          targetTrade = openTrades[0];
        }
        const remainingTokens = parts.slice(argOffset);
        let pnlVal = null;
        let resultVal = null;
        for (const tok of remainingTokens) {
          const u = tok.toUpperCase();
          if (u === "WIN" || u === "PROFIT") resultVal = "WIN";
          else if (u === "LOSS" || u === "RUGI") resultVal = "LOSS";
          else if (u === "BE+" || u === "BEPLUS" || u === "BE_PLUS" || u === "+BE") resultVal = "BE+";
          else if (u === "BE-" || u === "BEMINUS" || u === "BE_MINUS" || u === "-BE") resultVal = "BE-";
          else if (u === "BE" || u === "BREAKEVEN" || u === "IMPAS") resultVal = "BE";
          else {
            const num = parseFloat(tok.replace("$", "").replace("+", ""));
            if (!isNaN(num)) {
              pnlVal = num;
              if (tok.startsWith("-") && !resultVal) resultVal = "LOSS";
              else if (tok.startsWith("+") && !resultVal) resultVal = "WIN";
            }
          }
        }
        if (pnlVal !== null || resultVal !== null) {
          if (pnlVal === null) pnlVal = 0;
          const tol = Number(user.be_tolerance) || 1;
          if (!resultVal) {
            if (pnlVal >= tol) resultVal = "WIN";
            else if (pnlVal > 1e-4 && pnlVal < tol) resultVal = "BE+";
            else if (Math.abs(pnlVal) <= 1e-4) resultVal = "BE";
            else if (pnlVal < -1e-4 && pnlVal >= -tol) resultVal = "BE-";
            else resultVal = "LOSS";
          }
          if (resultVal === "LOSS" && pnlVal > 0) pnlVal = -pnlVal;
          if (resultVal === "WIN" && pnlVal < 0) pnlVal = Math.abs(pnlVal);
          if (resultVal === "BE+" && pnlVal < 0) pnlVal = Math.abs(pnlVal);
          if (resultVal === "BE-" && pnlVal > 0) pnlVal = -pnlVal;
          if (resultVal === "BE" && pnlVal === null) pnlVal = 0;
          return await executeTradeClose(ctx, user, targetTrade, resultVal, pnlVal);
        }
      }
      if (openTrades.length === 1) {
        return startCloseWizardForTrade(ctx, user, openTrades[0]);
      } else {
        let msg = `\u26A1 <b>PILIH TRADE RUNNING UNTUK DITUTUP</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
Ditemukan <b>${openTrades.length} posisi berjalan</b>. Klik tombol trade yang ingin Anda tutup:

`;
        const btns = [];
        openTrades.forEach((t) => {
          const dirBadge = t.direction === "BUY" ? "\u{1F7E2} BUY" : "\u{1F534} SELL";
          msg += `\u2022 <b>#${t.id} ${t.pair}</b> (${dirBadge}) | Lot: <b>${t.position_size || 0.01}</b>
  Entry: <code>${t.entry_price || "-"}</code> | SL: <code>${t.sl || "-"}</code> | TP: <code>${t.tp || "-"}</code>

`;
          btns.push([
            Markup.button.callback(`\u26A1 Tutup #${t.id} ${t.pair} (${t.direction})`, `cls_start_${t.id}`)
          ]);
        });
        btns.push([Markup.button.callback("\u274C Batalkan", "cls_cancel")]);
        if (ctx.callbackQuery) {
          return ctx.editMessageText(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: btns } }).catch(() => ctx.reply(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: btns } }));
        }
        return ctx.reply(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: btns } });
      }
    } catch (e) {
      console.error("handleClosedCommand error:", e);
      await ctx.reply("\u274C Terjadi kesalahan saat memproses penutupan trade.");
    }
  };
  bot2.command(["closed", "close", "tutup", "selesai"], handleClosedCommand);
  bot2.action("cmd_closed", handleClosedCommand);
  bot2.action(/^cls_start_(\d+)$/, async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {
    });
    const tradeId = parseInt(ctx.match[1], 10);
    const telegramId = ctx.from?.id?.toString();
    const user = await getActiveUser(telegramId, ctx.from?.username);
    if (!user) return ctx.reply("\u274C Akun tidak ditemukan.");
    const tradeRes = await db2.execute({
      sql: "SELECT * FROM trades WHERE id = ? AND user_id = ?",
      args: [tradeId, user.id]
    });
    if (tradeRes.rows.length === 0) return ctx.reply(`\u274C Trade #${tradeId} tidak ditemukan.`);
    await startCloseWizardForTrade(ctx, user, tradeRes.rows[0]);
  });
  bot2.action(/cls_res_(WIN|LOSS|BE|BE_PLUS|BE_MINUS)/, async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {
    });
    const rawRes = ctx.match[1];
    const telegramId = ctx.from?.id?.toString();
    const cs = closeSessions.get(telegramId);
    if (!cs) return ctx.reply("Sesi penutupan telah berakhir. Ketik /closed untuk mulai lagi.");
    let mappedRes = "WIN";
    if (rawRes === "BE_PLUS") mappedRes = "BE+";
    else if (rawRes === "BE_MINUS") mappedRes = "BE-";
    else if (rawRes === "BE") mappedRes = "BE";
    else if (rawRes === "LOSS") mappedRes = "LOSS";
    cs.result = mappedRes;
    cs.timestamp = Date.now();
    if (mappedRes === "BE") {
      cs.pnl = 0;
      return promptCloseTimeForClose(ctx, cs);
    }
    cs.step = "pnl";
    let statusLabel = "\u{1F3C6} <b>WIN (Profit)</b>";
    if (mappedRes === "BE+") statusLabel = "\u2696\uFE0F <b>BE+ (Profit Tipis)</b>";
    else if (mappedRes === "BE-") statusLabel = "\u2696\uFE0F <b>BE- (Loss Tipis)</b>";
    else if (mappedRes === "LOSS") statusLabel = "\u274C <b>LOSS (Rugi)</b>";
    const msg = `\u{1F4B5} <b>TUTUP TRADE #${cs.tradeId} (Langkah 2/5 - Realized P/L)</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
Hasil: ${statusLabel}

Ketik nominal profit/rugi dalam USD / USC di chat:
\u2022 Contoh untung: <code>+125.50</code> atau <code>+5.00</code>
\u2022 Contoh rugi: <code>-45.00</code> atau <code>-5.00</code>`;
    await ctx.editMessageText(msg, { parse_mode: "HTML" }).catch(() => ctx.reply(msg, { parse_mode: "HTML" }));
  });
  bot2.action("cls_close_time_now", async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {
    });
    const telegramId = ctx.from?.id?.toString();
    const cs = closeSessions.get(telegramId);
    if (!cs) return ctx.reply("Sesi penutupan telah berakhir. Ketik /closed untuk mulai lagi.");
    const nowWib = getWibTimeAndSession();
    cs.close_time = nowWib.timeStr;
    return promptCloseNotesForClose(ctx, cs);
  });
  bot2.action("cls_skip_close_notes", async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {
    });
    const telegramId = ctx.from?.id?.toString();
    const cs = closeSessions.get(telegramId);
    if (!cs) return ctx.reply("Sesi penutupan telah berakhir. Ketik /closed untuk mulai lagi.");
    cs.close_notes = "";
    return promptCloseAfterImage(ctx, cs);
  });
  bot2.action("cls_skip_after", async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {
    });
    const telegramId = ctx.from?.id?.toString();
    const cs = closeSessions.get(telegramId);
    if (!cs) return ctx.reply("Sesi penutupan telah berakhir. Ketik /closed untuk mulai lagi.");
    const user = await getActiveUser(telegramId, ctx.from?.username);
    const tradeRes = await db2.execute({ sql: "SELECT * FROM trades WHERE id = ?", args: [cs.tradeId] });
    return executeTradeClose(ctx, user, tradeRes.rows[0] || cs, cs.result || "WIN", cs.pnl || 0, null, cs.close_notes, cs.close_time);
  });
  bot2.action("cls_cancel", async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {
    });
    const telegramId = ctx.from?.id?.toString();
    if (telegramId) closeSessions.delete(telegramId);
    await ctx.editMessageText("\u274C Penutupan trade dibatalkan.", {
      reply_markup: {
        inline_keyboard: [[{ text: "\u{1F4F1} Buka Menu", callback_data: "cmd_menu" }]]
      }
    }).catch(() => ctx.reply("Penutupan trade dibatalkan."));
  });
  bot2.action(/close_trade_(\d+)_(WIN|LOSS)/, async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {
    });
    const tradeId = parseInt(ctx.match[1], 10);
    const result = ctx.match[2];
    const telegramId = ctx.from?.id?.toString();
    const user = await getActiveUser(telegramId, ctx.from?.username);
    if (!user) return ctx.reply("\u274C Akun belum terhubung.");
    const tradeRes = await db2.execute({
      sql: "SELECT * FROM trades WHERE id = ? AND user_id = ?",
      args: [tradeId, user.id]
    });
    if (tradeRes.rows.length === 0) return ctx.reply(`\u274C Trade #${tradeId} tidak ditemukan.`);
    const trade = tradeRes.rows[0];
    closeSessions.set(telegramId, {
      step: "pnl",
      tradeId: Number(trade.id),
      pair: trade.pair || "XAUUSD",
      direction: trade.direction || "BUY",
      lot: trade.position_size || 0.01,
      entry: trade.entry_price || 0,
      sl: trade.sl || 0,
      tp: trade.tp || 0,
      result,
      timestamp: Date.now()
    });
    const isWin = result === "WIN";
    const promptText = `\u{1F4B5} <b>TUTUP TRADE #${tradeId} (${isWin ? "\u{1F3C6} WIN" : "\u274C LOSS"})</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
Ketik nominal Realized P/L dalam USD ($) di chat (cth: <code>${isWin ? "125" : "-45"}</code>):
<i>Atau ketik <code>/closed ${tradeId} ${isWin ? "+125" : "-45"}</code></i>`;
    await ctx.reply(promptText, { parse_mode: "HTML" });
  });
  const handleSaldo = async (ctx) => {
    try {
      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (!user) return sendUnlinkedPrompt(ctx);
      const s = await getUserEquityData(user.id, user);
      const signPL = s.totalPL >= 0 ? "+" : "";
      const isCent = user.currency === "USC" || user.currency === "NANO";
      const sym = isCent ? "\xA2" : user.currency === "IDR" ? "Rp " : "$";
      const isNano = user.currency === "NANO";
      const typeLabel = isNano ? "Nano (1\xA2/lot)" : isCent ? "Cent (10\xA2/lot)" : "Standard ($10/lot)";
      let msg = `\u{1F4B0} <b>RINGKASAN SALDO & EQUITY TRADING</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F464} <b>Akun:</b> <code>${user.username}</code>
\u{1F3F7}\uFE0F <b>Tipe:</b> <code>${typeLabel}</code> | <b>Mode:</b> <code>${user.current_mode || "backtest"}</code>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F4B5} <b>Modal Awal:</b> ${sym}${s.initialBal.toLocaleString("en-US", { minimumFractionDigits: 2 })}
\u{1F4E5} <b>Total Deposit:</b> +${sym}${s.totalDeposit.toLocaleString("en-US", { minimumFractionDigits: 2 })}
\u{1F4E4} <b>Total Penarikan (WD):</b> -${sym}${s.totalWithdraw.toLocaleString("en-US", { minimumFractionDigits: 2 })}
\u{1F4CA} <b>Net Realized P/L:</b> <b>${signPL}${sym}${s.totalPL.toLocaleString("en-US", { minimumFractionDigits: 2 })}</b>
\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
\u26A1 <b>CURRENT EQUITY:</b> <b>${sym}${s.currentEquity.toLocaleString("en-US", { minimumFractionDigits: 2 })}</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F3AF} <b>Performa Trading:</b>
\u2022 Win Rate: <b>${s.winRate}%</b> (${s.tradesCount} total trades)
\u2022 Akumulasi Pips: <b>${s.totalPips >= 0 ? "+" : ""}${s.totalPips} Pips</b>
\u2022 Sisa Buffer Drawdown Hari Ini: <b>${sym}${s.ddRemaining.toFixed(2)}</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
<i>\u{1F4A1} Gunakan <code>/setmodal [jumlah]</code> untuk mengubah modal awal akun.</i>`;
      const buttons = [
        [Markup.button.callback("\u{1F4DD} Jurnal Trade Baru", "cmd_start_journal"), Markup.button.callback("\u{1F4CA} Hari Ini", "cmd_today")],
        [Markup.button.callback("\u{1F4B0} Ubah Modal (/setmodal)", "cmd_setmodal"), Markup.button.callback("\u{1F9EE} Hitung Lot (/lot)", "cmd_lot")],
        [Markup.button.callback("\u{1F519} Menu Utama", "cmd_menu")]
      ];
      await sendOrEdit(ctx, msg, false, buttons);
    } catch (e) {
      console.error(e);
      await ctx.reply("Terjadi kesalahan saat memuat saldo.");
    }
  };
  bot2.command(["saldo", "balance"], handleSaldo);
  bot2.action("cmd_saldo", handleSaldo);
  const getStatsByTimeframe = async (ctx, timeframe) => {
    try {
      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (!user) return sendUnlinkedPrompt(ctx);
      const s = await getUserEquityData(user.id, user);
      const tradesRes = await db2.execute({
        sql: "SELECT * FROM trades WHERE user_id = ? AND result != 'Pending' ORDER BY created_at ASC",
        args: [user.id]
      });
      const allTrades = tradesRes.rows;
      const now = /* @__PURE__ */ new Date();
      let label = "HARI INI";
      let filteredTrades = allTrades;
      if (timeframe === "today") {
        label = "HARI INI";
        const nowWib = new Date((/* @__PURE__ */ new Date()).toLocaleString("en-US", { timeZone: "Asia/Jakarta" }));
        const todayWibStr = nowWib.toISOString().split("T")[0];
        const todayUtcStr = now.toISOString().split("T")[0];
        filteredTrades = allTrades.filter((t) => {
          let d = t.created_at || "";
          if (!d.includes("Z")) d += "Z";
          try {
            const dt = new Date(d);
            const dtWibStr = new Date(dt.toLocaleString("en-US", { timeZone: "Asia/Jakarta" })).toISOString().split("T")[0];
            const dtUtcStr = dt.toISOString().split("T")[0];
            return dtWibStr === todayWibStr || dtUtcStr === todayUtcStr;
          } catch (e) {
            return false;
          }
        });
      } else if (timeframe === "weekly") {
        label = "7 HARI TERAKHIR";
        const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1e3);
        filteredTrades = allTrades.filter((t) => {
          let d = t.created_at || "";
          if (!d.includes("Z")) d += "Z";
          try {
            return new Date(d) >= sevenDaysAgo;
          } catch (e) {
            return false;
          }
        });
      } else if (timeframe === "monthly") {
        label = "BULAN INI";
        const currentMonth = now.getMonth();
        const currentYear = now.getFullYear();
        filteredTrades = allTrades.filter((t) => {
          let d = t.created_at || "";
          if (!d.includes("Z")) d += "Z";
          try {
            const tDate = new Date(d);
            return tDate.getMonth() === currentMonth && tDate.getFullYear() === currentYear;
          } catch (e) {
            return false;
          }
        });
      }
      let totalPL = 0;
      let wins = 0;
      let losses = 0;
      let grossProfit = 0;
      let grossLoss = 0;
      let totalPeriodPips = 0;
      const isNano = user?.currency === "NANO";
      const isCent = user?.currency === "USC" || isNano;
      const sym = isCent ? "\xA2" : user?.currency === "IDR" ? "Rp " : "$";
      filteredTrades.forEach((t) => {
        const pl = t.realized_pl || 0;
        totalPL += pl;
        const isWin = (t.result || "").toUpperCase() === "WIN";
        if (isWin) {
          wins++;
          grossProfit += Math.max(0, pl);
        } else if ((t.result || "").toUpperCase() === "LOSS") {
          losses++;
          grossLoss += Math.abs(Math.min(0, pl));
        }
        const pips = t.pips !== null && t.pips !== void 0 && !isNaN(Number(t.pips)) ? Number(t.pips) : calculatePips(t.pair || "XAUUSD", t.entry_price || 0, t.tp || 0, pl, t.position_size || 0.1, isWin, isNano);
        totalPeriodPips += pips;
      });
      const winRate = filteredTrades.length > 0 ? (wins / filteredTrades.length * 100).toFixed(1) : "0.0";
      const profitFactor = grossLoss > 0 ? (grossProfit / grossLoss).toFixed(2) : grossProfit > 0 ? "MAX" : "0.00";
      const signPL = totalPL >= 0 ? "+" : "";
      const signPips = totalPeriodPips >= 0 ? "+" : "";
      const targetGoal = user.target_balance ? Number(user.target_balance) : s.initialBal > 0 ? Math.round(s.initialBal * 1.2) : 10800;
      const goalPct = targetGoal > 0 ? Math.min(100, Math.max(0, s.currentEquity / targetGoal * 100)) : 0;
      const pBar = renderProgressBar(goalPct, 10);
      const remainingGoal = Math.max(0, targetGoal - s.currentEquity);
      const isTargetReached = s.currentEquity >= targetGoal;
      const growthNeeded = targetGoal - s.initialBal;
      const contrPct = growthNeeded > 0 ? totalPL / growthNeeded * 100 : totalPL / targetGoal * 100;
      const contrSign = contrPct >= 0 ? "+" : "";
      const msg = `\u{1F4CA} <b>RINGKASAN PERFORMA: ${label}</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F464} <b>Akun:</b> <code>${user.username}</code> | \u{1F3F7}\uFE0F <b>Tipe:</b> ${user.currency || "USD"}

\u{1F3AF} <b>PROGRESS TO GOAL:</b>
\u2022 Target Equity: <b>${sym}${targetGoal.toLocaleString("en-US", { minimumFractionDigits: 2 })}</b>
\u2022 Progres: <b>${pBar} ${goalPct.toFixed(1)}%</b>
\u2022 Status: <b>${isTargetReached ? "\u{1F3C6} TARGET TERCAPAI!" : `Sisa ${sym}${remainingGoal.toLocaleString("en-US", { minimumFractionDigits: 2 })} lagi`}</b>
\u2022 Kontribusi ${label === "HARI INI" ? "Hari Ini" : "Periode"}: <b>${signPL}${sym}${totalPL.toLocaleString("en-US", { minimumFractionDigits: 2 })}</b> (${contrSign}${contrPct.toFixed(1)}% ke target)

\u{1F4C8} <b>STATISTIK TRADING:</b>
\u2022 Total Trades: <b>${filteredTrades.length}</b> (Menang: ${wins} | Kalah: ${losses})
\u2022 Win Rate: <b>${winRate}%</b>
\u2022 Profit Factor: <b>${profitFactor}</b>
\u2022 Akumulasi Pips: <b>${signPips}${totalPeriodPips} Pips</b>
\u2022 Net Realized P/L: <b>${signPL}${sym}${totalPL.toLocaleString("en-US", { minimumFractionDigits: 2 })}</b>
\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
\u26A1 <b>CURRENT EQUITY:</b> <b>${sym}${s.currentEquity.toLocaleString("en-US", { minimumFractionDigits: 2 })}</b>
\u{1F310} <b>Web:</b> <a href="https://jalu-trading-jurnal.vercel.app/">jalu-trading-jurnal.vercel.app</a>
<i>\u{1F4A1} Ubah target goal dengan: <code>/setgoal [jumlah]</code></i>`;
      const buttons = [
        [Markup.button.callback("\u{1F4CA} Hari Ini", "cmd_today"), Markup.button.callback("\u{1F4C8} 7 Hari", "cmd_weekly")],
        [Markup.button.callback("\u{1F4DD} Jurnal Baru", "cmd_start_journal"), Markup.button.callback("\u{1F680} Jurnal Bulk", "cmd_bulk_prompt")],
        [Markup.button.callback("\u{1F3AF} Atur Target (/setgoal)", "cmd_setgoal"), Markup.button.callback("\u{1F4B0} Cek Saldo", "cmd_saldo")],
        [Markup.button.url("\u{1F310} Buka Web Dashboard", "https://jalu-trading-jurnal.vercel.app/"), Markup.button.callback("\u{1F4F1} Menu Utama", "cmd_menu")]
      ];
      await sendOrEdit(ctx, msg, false, buttons);
    } catch (e) {
      console.error(e);
      await ctx.reply("Terjadi kesalahan saat memuat statistik.");
    }
  };
  bot2.command("today", (ctx) => getStatsByTimeframe(ctx, "today"));
  bot2.command("weekly", (ctx) => getStatsByTimeframe(ctx, "weekly"));
  bot2.command("monthly", (ctx) => getStatsByTimeframe(ctx, "monthly"));
  bot2.command("stats", (ctx) => getStatsByTimeframe(ctx, "all"));
  bot2.action("cmd_today", (ctx) => getStatsByTimeframe(ctx, "today"));
  bot2.action("cmd_weekly", (ctx) => getStatsByTimeframe(ctx, "weekly"));
  const handleRekap = async (ctx) => {
    try {
      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (!user) return sendUnlinkedPrompt(ctx);
      const isNano = user.currency === "NANO";
      const isCent = user.currency === "USC" || isNano;
      const sym = isCent ? "\xA2" : user.currency === "IDR" ? "Rp " : "$";
      const s = await getUserEquityData(user.id, user);
      const tradesRes = await db2.execute({
        sql: "SELECT id, pair, direction, setup_name, entry_price, sl, tp, position_size, result, realized_pl, pips, created_at, exit_time FROM trades WHERE user_id = ? AND result != 'Pending' ORDER BY created_at DESC",
        args: [user.id]
      });
      const now = /* @__PURE__ */ new Date();
      const todayWibStr = new Date(now.toLocaleString("en-US", { timeZone: "Asia/Jakarta" })).toISOString().split("T")[0];
      const todayUtcStr = now.toISOString().split("T")[0];
      const todayTrades = tradesRes.rows.filter((t) => {
        let d = t.created_at || "";
        if (!d.includes("Z")) d += "Z";
        try {
          const dt = new Date(d);
          const dtWibStr = new Date(dt.toLocaleString("en-US", { timeZone: "Asia/Jakarta" })).toISOString().split("T")[0];
          const dtUtcStr = dt.toISOString().split("T")[0];
          return dtWibStr === todayWibStr || dtUtcStr === todayUtcStr;
        } catch {
          return false;
        }
      });
      let wins = 0;
      let bePlus = 0;
      let be = 0;
      let beMinus = 0;
      let losses = 0;
      let totalPL = 0;
      let totalPips = 0;
      todayTrades.forEach((t) => {
        const pl = Number(t.realized_pl) || 0;
        totalPL += pl;
        const res = (t.result || "").toUpperCase();
        if (res === "WIN") wins++;
        else if (res === "BE+") bePlus++;
        else if (res === "BE") be++;
        else if (res === "BE-") beMinus++;
        else if (res === "LOSS") losses++;
        else if (pl > 0) wins++;
        else if (pl < 0) losses++;
        else be++;
        const isWin = res === "WIN";
        const pips = t.pips !== null && t.pips !== void 0 && !isNaN(Number(t.pips)) ? Number(t.pips) : calculatePips(t.pair || "XAUUSD", t.entry_price || 0, t.tp || 0, pl, t.position_size || 0.1, isWin, isNano);
        totalPips += pips;
      });
      const totalCount = todayTrades.length;
      const decisiveTrades = wins + losses;
      const strictWinRate = decisiveTrades > 0 ? (wins / decisiveTrades * 100).toFixed(1) : "0.0";
      const grossWinRate = totalCount > 0 ? (wins / totalCount * 100).toFixed(1) : "0.0";
      const signPL = totalPL >= 0 ? "+" : "";
      const signPips = totalPips >= 0 ? "+" : "";
      let listStr = "";
      if (todayTrades.length > 0) {
        listStr = "\n<b>\u{1F4CB} DAFTAR TRADE HARI INI:</b>\n";
        todayTrades.slice(0, 10).forEach((t, idx) => {
          const res = (t.result || "WIN").toUpperCase();
          let icon = "\u{1F3C6}";
          if (res === "BE+") icon = "\u2696\uFE0F";
          else if (res === "BE") icon = "\u2696\uFE0F";
          else if (res === "BE-") icon = "\u2696\uFE0F";
          else if (res === "LOSS") icon = "\u274C";
          const pl = Number(t.realized_pl) || 0;
          const plSign = pl >= 0 ? "+" : "";
          const lot = Number(t.position_size) || 0.01;
          const pair = t.pair || "XAUUSD";
          const dir = t.direction || "BUY";
          const pips = t.pips ? `${Number(t.pips) >= 0 ? "+" : ""}${t.pips}p` : "";
          listStr += `${idx + 1}. ${icon} <b>${dir} ${pair}</b> (${lot} lot) : <code>${plSign}${sym}${pl.toFixed(2)}</code> ${pips} [${res}]
`;
        });
        if (todayTrades.length > 10) {
          listStr += `<i>... dan ${todayTrades.length - 10} trade lainnya.</i>
`;
        }
      } else {
        listStr = "\n<i>Belum ada trade yang dicatat/ditutup hari ini.</i>\n";
      }
      const msg = `\u{1F4D1} <b>REKAPITULASI TRADING HARI INI</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F464} <b>Trader:</b> <code>${user.username}</code> | \u{1F4C5} <b>Tanggal:</b> <code>${todayWibStr}</code>
\u{1F4B0} <b>Current Equity:</b> <b>${sym}${s.currentEquity.toLocaleString("en-US", { minimumFractionDigits: 2 })}</b>

\u{1F3AF} <b>HASIL & KLASIFIKASI OUTCOME:</b>
\u2022 Total Trades: <b>${totalCount}</b> posisi
\u2022 \u{1F3C6} WIN: <b>${wins}</b>
\u2022 \u2696\uFE0F BE+: <b>${bePlus}</b>
\u2022 \u2696\uFE0F BE: <b>${be}</b>
\u2022 \u2696\uFE0F BE-: <b>${beMinus}</b>
\u2022 \u274C LOSS: <b>${losses}</b>

\u{1F4CA} <b>PERFORMA & AKUMULASI:</b>
\u2022 Win Rate (Strict W/(W+L)): <b>${strictWinRate}%</b>
\u2022 Win Rate (Total): <b>${grossWinRate}%</b>
\u2022 Net Realized P/L: <b>${signPL}${sym}${totalPL.toLocaleString("en-US", { minimumFractionDigits: 2 })}</b>
\u2022 Akumulasi Pips: <b>${signPips}${totalPips} Pips</b>
` + listStr + `\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
<i>\u{1F4A1} Input cepat: <code>/sell XAUUSD 0.83 +60</code> atau <code>/closed</code></i>`;
      const buttons = [
        [Markup.button.callback("\u{1F4DD} Catat Trade Baru", "cmd_start_journal"), Markup.button.callback("\u26A1 Quick Trade", "cmd_bulk_prompt")],
        [Markup.button.callback("\u{1F4B0} Cek Saldo", "cmd_saldo"), Markup.button.callback("\u{1F4CA} Detail Analytics", "cmd_set_analytic_daily")],
        [Markup.button.url("\u{1F310} Buka Web Dashboard", "https://jalu-trading-jurnal.vercel.app/"), Markup.button.callback("\u{1F4F1} Menu Utama", "cmd_menu")]
      ];
      await sendOrEdit(ctx, msg, false, buttons);
    } catch (e) {
      console.error("handleRekap error:", e);
      await ctx.reply("Terjadi kesalahan saat memuat rekapitulasi.");
    }
  };
  const handleGold = async (ctx) => {
    try {
      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      const isNano = user?.currency === "NANO";
      const isCent = user?.currency === "USC" || isNano;
      const sym = isCent ? "\xA2" : user?.currency === "IDR" ? "Rp " : "$";
      const now = /* @__PURE__ */ new Date();
      const wibHours = (now.getUTCHours() + 7) % 24;
      const wibMinutes = now.getUTCMinutes();
      const timeStr = `${String(wibHours).padStart(2, "0")}:${String(wibMinutes).padStart(2, "0")} WIB`;
      let activeSession = "\u{1F30F} Sydney / Tokyo (Asia)";
      if (wibHours >= 14 && wibHours < 19) {
        activeSession = "\u{1F1EC}\u{1F1E7} London Session (Volatilitas Sedang-Tinggi)";
      } else if (wibHours >= 19 && wibHours < 23) {
        activeSession = "\u{1F1FA}\u{1F1F8} New York Overlap (Volatilitas Puncak & News USD)";
      } else if (wibHours >= 23 || wibHours < 4) {
        activeSession = "\u{1F1FA}\u{1F1F8} Late New York Session";
      }
      const msg = `\u{1FA99} <b>XAUUSD (GOLD) TRADING HUB</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F552} <b>Waktu Saat Ini:</b> <code>${timeStr}</code>
\u{1F310} <b>Sesi Aktif:</b> <b>${activeSession}</b>

\u{1F4D0} <b>ATURAN & RUMUS PIP EMAS:</b>
\u2022 <b>1 Pip Emas</b> = Selisih harga $0.10 (cth: 2650.00 \u2794 2650.10)
\u2022 <b>10 Pips (1 Point)</b> = Selisih $1.00 (cth: 2650.00 \u2794 2651.00)
\u2022 <b>Nilai per 10 Pips (${sym}):</b>
  - 0.01 Lot = ${sym}${isCent ? "100 USC" : "1.00 USD"}
  - 0.10 Lot = ${sym}${isCent ? "1,000 USC" : "10.00 USD"}
  - 0.83 Lot = ${sym}${isCent ? "8,300 USC" : "83.00 USD"}
  - 1.00 Lot = ${sym}${isCent ? "10,000 USC" : "100.00 USD"}

\u26A1 <b>COMMAND CEPAT XAUUSD (Copy & Kirim):</b>
\u2022 <code>/sell XAUUSD 0.83 +60</code> (Hasil: WIN)
\u2022 <code>/sell XAUUSD 0.83 +5 BE+</code> (Hasil: BE+)
\u2022 <code>/sell XAUUSD 0.83 0 BE</code> (Hasil: BE)
\u2022 <code>/sell XAUUSD 0.83 -5 BE-</code> (Hasil: BE-)
\u2022 <code>/sell XAUUSD 0.83 -30</code> (Hasil: LOSS)
\u2022 <code>/buy XAUUSD 0.05 RUNNING entry=2650 sl=2645 tp=2665</code>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
<i>Gunakan tombol di bawah untuk melihat news USD hari ini atau cek posisi running:</i>`;
      const buttons = [
        [Markup.button.callback("\u{1F4F0} Kalender Berita (/news)", "news_xauusd"), Markup.button.callback("\u23F3 Posisi Running", "cmd_running")],
        [Markup.button.callback("\u{1F4CA} Rekap Hari Ini", "cmd_rekap"), Markup.button.callback("\u{1F4F1} Menu Utama", "cmd_menu")]
      ];
      await sendOrEdit(ctx, msg, false, buttons);
    } catch (e) {
      console.error("handleGold error:", e);
      await ctx.reply("Terjadi kesalahan saat memuat info Gold.");
    }
  };
  const handleBe = async (ctx) => {
    try {
      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (!user) return sendUnlinkedPrompt(ctx);
      const tolerance = Number(user.be_tolerance) || 1;
      const isCent = user.currency === "USC" || user.currency === "NANO";
      const sym = isCent ? "\xA2" : user.currency === "IDR" ? "Rp " : "$";
      const openTradesRes = await db2.execute({
        sql: "SELECT * FROM trades WHERE user_id = ? AND result = 'Pending' ORDER BY created_at DESC",
        args: [user.id]
      });
      const openTrades = openTradesRes.rows;
      let msg = `\u2696\uFE0F <b>MANAJEMEN BREAK EVEN (BE)</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F3AF} <b>Toleransi BE Akun Anda:</b> \xB1${sym}${tolerance.toFixed(2)}

\u{1F4CC} <b>Klasifikasi Status Break Even:</b>
\u2022 <b>BE+</b> : Profit tipis di bawah toleransi (+${sym}0.01 s/d +${sym}${tolerance.toFixed(2)})
\u2022 <b>BE</b>  : Impas murni ($0.00 / 0 pip)
\u2022 <b>BE-</b> : Slippage/komisi tipis (-${sym}0.01 s/d -${sym}${tolerance.toFixed(2)})

`;
      const buttons = [];
      if (openTrades.length > 0) {
        msg += `<b>\u23F3 Posisi Running Saat Ini (${openTrades.length} Trade):</b>
`;
        openTrades.forEach((t) => {
          msg += `<b>#${t.id}</b>: ${t.direction} ${t.pair} (${t.position_size} lot) @ ${t.entry_price || "-"}
`;
          buttons.push([
            Markup.button.callback(`\u26A1 Tutup #${t.id} ${t.pair} (${t.direction})`, `cls_start_${t.id}`)
          ]);
        });
        msg += `
<i>Klik tombol di bawah untuk langsung menutup posisi running ke status BE yang diinginkan!</i>`;
      } else {
        msg += `<i>Saat ini tidak ada trade yang berstatus 'Pending' / Running.</i>

<b>Cara Catat Langsung via Telegram:</b>
\u2022 <code>/sell XAUUSD 0.83 +5 BE+</code>
\u2022 <code>/sell XAUUSD 0.83 0 BE</code>
\u2022 <code>/sell XAUUSD 0.83 -5 BE-</code>
\u2022 Atau saat close posisi: <code>/closed</code>`;
      }
      buttons.push([
        Markup.button.callback("\u23F3 Cek Running Trades", "cmd_running"),
        Markup.button.callback("\u{1F4D1} Rekap Hari Ini", "cmd_rekap")
      ]);
      buttons.push([Markup.button.callback("\u{1F4F1} Menu Utama", "cmd_menu")]);
      await sendOrEdit(ctx, msg, false, buttons);
    } catch (e) {
      console.error("handleBe error:", e);
      await ctx.reply("Terjadi kesalahan saat memuat manajemen BE.");
    }
  };
  bot2.command(["rekap", "daily", "rekapitulasi"], (ctx) => handleRekap(ctx));
  bot2.action("cmd_rekap", (ctx) => handleRekap(ctx));
  bot2.command(["gold", "xau", "emas"], (ctx) => handleGold(ctx));
  bot2.action("cmd_gold", (ctx) => handleGold(ctx));
  bot2.command(["be", "breakeven"], (ctx) => handleBe(ctx));
  bot2.action("cmd_be", (ctx) => handleBe(ctx));
  const handleAnalytic = async (ctx, forcedMode, bannerMsg) => {
    try {
      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (!user) return sendUnlinkedPrompt(ctx);
      const text = (ctx.message?.text || "").toLowerCase().trim();
      let mode = forcedMode || (user.analytics_timeframe === "daily" ? "daily" : "weekly");
      if (!forcedMode) {
        if (text.includes("harian") || text.includes("daily") || text.includes("hari")) {
          mode = "daily";
          await db2.execute({
            sql: "UPDATE users SET analytics_timeframe = 'daily' WHERE id = ?",
            args: [user.id]
          });
          user.analytics_timeframe = "daily";
        } else if (text.includes("weekly") || text.includes("minggu") || text.includes("mingguan")) {
          mode = "weekly";
          await db2.execute({
            sql: "UPDATE users SET analytics_timeframe = 'weekly' WHERE id = ?",
            args: [user.id]
          });
          user.analytics_timeframe = "weekly";
        }
      }
      const s = await getUserEquityData(user.id, user);
      const isNano = user.currency === "NANO";
      const isCent = user.currency === "USC" || isNano;
      const sym = isCent ? "\xA2" : user.currency === "IDR" ? "Rp " : "$";
      const tradesRes = await db2.execute({
        sql: "SELECT id, pair, direction, setup_name, entry_price, sl, tp, position_size, result, realized_pl, pips, created_at FROM trades WHERE user_id = ? AND result != 'Pending' ORDER BY created_at DESC",
        args: [user.id]
      });
      const allTrades = tradesRes.rows;
      const now = /* @__PURE__ */ new Date();
      let filteredTrades = [];
      let periodLabel = "";
      let dateRangeStr = "";
      if (mode === "daily") {
        periodLabel = "HARIAN (DAILY)";
        const todayWibStr = new Date(now.toLocaleString("en-US", { timeZone: "Asia/Jakarta" })).toISOString().split("T")[0];
        const todayUtcStr = now.toISOString().split("T")[0];
        dateRangeStr = todayWibStr;
        filteredTrades = allTrades.filter((t) => {
          let d = t.created_at || "";
          if (!d.includes("Z")) d += "Z";
          try {
            const dt = new Date(d);
            const dtWibStr = new Date(dt.toLocaleString("en-US", { timeZone: "Asia/Jakarta" })).toISOString().split("T")[0];
            const dtUtcStr = dt.toISOString().split("T")[0];
            return dtWibStr === todayWibStr || dtUtcStr === todayUtcStr;
          } catch (e) {
            return false;
          }
        });
      } else {
        periodLabel = "WEEKLY (MINGGUAN)";
        const dayOfWeek = now.getDay();
        const diffToMonday = (dayOfWeek + 6) % 7;
        const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - diffToMonday, 0, 0, 0, 0);
        const sunday = new Date(monday.getTime() + 7 * 24 * 60 * 60 * 1e3 - 1);
        dateRangeStr = `${monday.toLocaleDateString("id-ID", { day: "2-digit", month: "short" })} \u2013 ${sunday.toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" })}`;
        filteredTrades = allTrades.filter((t) => {
          let d = t.created_at || "";
          if (!d.includes("Z")) d += "Z";
          try {
            const tDate = new Date(d);
            return tDate >= monday && tDate <= sunday;
          } catch (e) {
            return false;
          }
        });
      }
      let totalPL = 0;
      let wins = 0;
      let losses = 0;
      let grossProfit = 0;
      let grossLoss = 0;
      let totalPips = 0;
      filteredTrades.forEach((t) => {
        const pl = Number(t.realized_pl) || 0;
        totalPL += pl;
        const isWin = (t.result || "").toUpperCase() === "WIN";
        if (isWin) {
          wins++;
          grossProfit += Math.max(0, pl);
        } else if ((t.result || "").toUpperCase() === "LOSS") {
          losses++;
          grossLoss += Math.abs(Math.min(0, pl));
        }
        const pips = t.pips !== null && t.pips !== void 0 && !isNaN(Number(t.pips)) ? Number(t.pips) : calculatePips(t.pair || "XAUUSD", t.entry_price || 0, t.tp || 0, pl, t.position_size || 0.1, isWin, isNano);
        totalPips += pips;
      });
      const totalCount = filteredTrades.length;
      const winRate = totalCount > 0 ? (wins / totalCount * 100).toFixed(1) : "0.0";
      const profitFactor = grossLoss > 0 ? (grossProfit / grossLoss).toFixed(2) : grossProfit > 0 ? "MAX" : "0.00";
      const signPL = totalPL >= 0 ? "+" : "";
      const signPips = totalPips >= 0 ? "+" : "";
      const dailyDDPct = user.prop_firm_daily_dd ? Number(user.prop_firm_daily_dd) : 5;
      const maxDDPct = user.prop_firm_max_dd ? Number(user.prop_firm_max_dd) : 10;
      const initialBal = s.initialBal || 1e3;
      const dailyMaxLoss = Math.max(25, initialBal * dailyDDPct / 100);
      const todayLoss = s.todayLoss || 0;
      const dailyDDRemaining = Math.max(0, dailyMaxLoss - todayLoss);
      const dailyDDUsedPct = dailyMaxLoss > 0 ? Math.min(100, todayLoss / dailyMaxLoss * 100) : 0;
      const weeklyMaxLoss = Math.max(50, initialBal * maxDDPct / 100);
      const weekLoss = grossLoss;
      const weeklyDDRemaining = Math.max(0, weeklyMaxLoss - weekLoss);
      const weeklyDDUsedPct = weeklyMaxLoss > 0 ? Math.min(100, weekLoss / weeklyMaxLoss * 100) : 0;
      const activeLoss = mode === "daily" ? todayLoss : weekLoss;
      const activeMaxLoss = mode === "daily" ? dailyMaxLoss : weeklyMaxLoss;
      const activeDDPct = mode === "daily" ? dailyDDPct : maxDDPct;
      const activeDDRemaining = mode === "daily" ? dailyDDRemaining : weeklyDDRemaining;
      const activeDDUsedPct = mode === "daily" ? dailyDDUsedPct : weeklyDDUsedPct;
      let ddStatusText = "\u{1F6E1}\uFE0F AMAN";
      if (activeDDUsedPct >= 100) ddStatusText = "\u{1F6A8} LIMIT TERLAMPAUI!";
      else if (activeDDUsedPct >= 70) ddStatusText = "\u26A0\uFE0F WASPADA (Mendekati Limit)";
      let msg = "";
      if (bannerMsg) {
        msg += `${bannerMsg}

`;
      }
      msg += `\u{1F4CA} <b>FITUR ANALYTICS: ${periodLabel}</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F464} <b>Akun:</b> <code>${user.username}</code> | \u{1F310} <b>Dropdown Web:</b> <code>${mode === "daily" ? "Harian" : "Weekly"}</code>
\u{1F4C5} <b>Periode:</b> <b>${dateRangeStr}</b>
\u{1F4B0} <b>Equity Terkini:</b> <b>${sym}${s.currentEquity.toLocaleString("en-US", { minimumFractionDigits: 2 })}</b>

\u{1F4C8} <b>METRIK UTAMA (${mode === "daily" ? "HARI INI" : "MINGGU INI"}):</b>
\u2022 Net Realized P/L: <b>${signPL}${sym}${totalPL.toLocaleString("en-US", { minimumFractionDigits: 2 })}</b>
\u2022 Win Rate: <b>${winRate}%</b> (${wins}W \xB7 ${losses}L)
\u2022 Total Trades: <b>${totalCount}</b> Closed
\u2022 Profit Factor: <b>${profitFactor}</b>
\u2022 Akumulasi Pips: <b>${signPips}${totalPips} Pips</b>

\u{1F6E1}\uFE0F <b>STATUS DRAWDOWN (DD) & BUFFER:</b>
\u2022 Batas DD (${mode === "daily" ? "Harian" : "Weekly"}): <b>${activeDDPct}%</b> (Max Loss: ${sym}${activeMaxLoss.toLocaleString("en-US", { minimumFractionDigits: 2 })})
\u2022 Realized Loss: <b>-${sym}${activeLoss.toLocaleString("en-US", { minimumFractionDigits: 2 })}</b> (${activeDDUsedPct.toFixed(1)}% terpakai)
\u2022 Sisa Buffer Aman: <b>${sym}${activeDDRemaining.toLocaleString("en-US", { minimumFractionDigits: 2 })}</b>
\u2022 Status Evaluasi: <b>${ddStatusText}</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
<i>\u{1F4A1} Atur dropdown tampilan atau ubah batas DD lewat tombol di bawah:</i>`;
      const buttons = [
        [
          mode === "daily" ? Markup.button.callback("\u2705 \u{1F4C5} Harian (Aktif)", "cmd_noop") : Markup.button.callback("\u{1F449} \u{1F4C5} Set Dropdown: Harian", "cmd_set_analytic_daily"),
          mode === "weekly" ? Markup.button.callback("\u2705 \u{1F4C6} Weekly (Aktif)", "cmd_noop") : Markup.button.callback("\u{1F449} \u{1F4C6} Set Dropdown: Weekly", "cmd_set_analytic_weekly")
        ],
        [
          Markup.button.callback("\u{1F6E1}\uFE0F Atur Batas Drawdown (DD)", "cmd_open_setdd"),
          Markup.button.callback("\u{1F504} Refresh Data", mode === "daily" ? "cmd_set_analytic_daily" : "cmd_set_analytic_weekly")
        ],
        [
          Markup.button.callback("\u{1F4DD} Jurnal Baru", "cmd_start_journal"),
          Markup.button.callback("\u{1F4B0} Cek Saldo", "cmd_saldo")
        ],
        [
          Markup.button.url("\u{1F310} Buka Web Analytics", "https://jalu-trading-jurnal.vercel.app/"),
          Markup.button.callback("\u{1F4F1} Menu Utama", "cmd_menu")
        ]
      ];
      await sendOrEdit(ctx, msg, false, buttons);
    } catch (e) {
      console.error("handleAnalytic error:", e);
      await ctx.reply("Terjadi kesalahan saat memuat analytics.");
    }
  };
  bot2.command(["analytic", "analytics"], (ctx) => handleAnalytic(ctx));
  bot2.action("cmd_analytic", (ctx) => handleAnalytic(ctx));
  bot2.action("cmd_set_analytic_daily", async (ctx) => {
    try {
      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (user) {
        await db2.execute({
          sql: "UPDATE users SET analytics_timeframe = 'daily' WHERE id = ?",
          args: [user.id]
        });
        user.analytics_timeframe = "daily";
      }
      await handleAnalytic(ctx, "daily", "\u2705 <b>Dropdown Analytics di Web & Bot berhasil diatur ke: HARIAN (Daily)!</b>");
    } catch (e) {
      console.error(e);
      await handleAnalytic(ctx, "daily");
    }
  });
  bot2.action("cmd_set_analytic_weekly", async (ctx) => {
    try {
      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (user) {
        await db2.execute({
          sql: "UPDATE users SET analytics_timeframe = 'weekly' WHERE id = ?",
          args: [user.id]
        });
        user.analytics_timeframe = "weekly";
      }
      await handleAnalytic(ctx, "weekly", "\u2705 <b>Dropdown Analytics di Web & Bot berhasil diatur ke: WEEKLY (Mingguan)!</b>");
    } catch (e) {
      console.error(e);
      await handleAnalytic(ctx, "weekly");
    }
  });
  const handleSetDD = async (ctx, customType, customValue) => {
    try {
      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (!user) return sendUnlinkedPrompt(ctx);
      const isNano = user.currency === "NANO";
      const isCent = user.currency === "USC" || isNano;
      const sym = isCent ? "\xA2" : user.currency === "IDR" ? "Rp " : "$";
      const s = await getUserEquityData(user.id, user);
      let ddType = customType;
      let ddVal = customValue;
      if (!ddType && !ddVal) {
        const text = (ctx.message?.text || "").trim();
        const parts = text.split(/\s+/);
        if (parts.length === 2) {
          const val = parseFloat(parts[1].replace("%", ""));
          if (!isNaN(val) && val > 0 && val <= 50) {
            ddType = "daily";
            ddVal = val;
          }
        } else if (parts.length >= 3) {
          const typeStr = parts[1].toLowerCase();
          const val = parseFloat(parts[2].replace("%", ""));
          if (!isNaN(val) && val > 0 && val <= 50) {
            ddType = typeStr === "weekly" || typeStr === "mingguan" || typeStr === "max" ? "weekly" : "daily";
            ddVal = val;
          }
        }
      }
      if (ddType && ddVal) {
        if (ddType === "daily") {
          await db2.execute({
            sql: "UPDATE users SET prop_firm_daily_dd = ? WHERE id = ?",
            args: [ddVal, user.id]
          });
          user.prop_firm_daily_dd = ddVal;
        } else {
          await db2.execute({
            sql: "UPDATE users SET prop_firm_max_dd = ?, weekly_dd = ? WHERE id = ?",
            args: [ddVal, ddVal, user.id]
          });
          user.prop_firm_max_dd = ddVal;
          user.weekly_dd = ddVal;
        }
        const maxLoss = (s.initialBal || 1e3) * ddVal / 100;
        const successMsg = `\u{1F6E1}\uFE0F <b>BATAS DRAWDOWN (DD) BERHASIL DIATUR!</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F464} Akun: <code>${user.username}</code>
\u2699\uFE0F Parameter: <b>${ddType === "daily" ? "Daily DD (Harian)" : "Weekly / Max DD"}</b>
\u{1F3AF} Batas Persentase: <b>${ddVal}%</b>
\u{1F4B5} Toleransi Max Loss: <b>${sym}${maxLoss.toLocaleString("en-US", { minimumFractionDigits: 2 })}</b> (dari modal ${sym}${s.initialBal.toLocaleString("en-US", { minimumFractionDigits: 2 })})
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u2705 <i>Tersinkronisasi otomatis dengan Web Analytics & peringatan Telegram!</i>`;
        const btns2 = [
          [Markup.button.callback("\u{1F4CA} Buka Analytics", "cmd_analytic"), Markup.button.callback("\u{1F6E1}\uFE0F Atur DD Lain", "cmd_open_setdd")],
          [Markup.button.callback("\u{1F4F1} Menu Utama", "cmd_menu")]
        ];
        return sendOrEdit(ctx, successMsg, false, btns2);
      }
      const curDailyDD = user.prop_firm_daily_dd ? Number(user.prop_firm_daily_dd) : 5;
      const curMaxDD = user.prop_firm_max_dd ? Number(user.prop_firm_max_dd) : 10;
      const dailyMaxLoss = (s.initialBal || 1e3) * curDailyDD / 100;
      const weeklyMaxLoss = (s.initialBal || 1e3) * curMaxDD / 100;
      const msg = `\u{1F6E1}\uFE0F <b>PENGATURAN BATAS DRAWDOWN (DD)</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F464} Akun: <code>${user.username}</code> | Modal Awal: <b>${sym}${s.initialBal.toLocaleString("en-US", { minimumFractionDigits: 2 })}</b>

\u{1F4CA} <b>STATUS BATAS DD SAAT INI:</b>
\u2022 <b>Daily Drawdown (Harian):</b> <b>${curDailyDD}%</b> (Max Loss: ${sym}${dailyMaxLoss.toFixed(2)})
\u2022 <b>Weekly / Max Drawdown:</b> <b>${curMaxDD}%</b> (Max Loss: ${sym}${weeklyMaxLoss.toFixed(2)})

Pilih batas preset cepat di bawah atau ketik di chat:
\u2022 <code>/setdd daily [persen]</code> (cth: <code>/setdd daily 4</code>)
\u2022 <code>/setdd weekly [persen]</code> (cth: <code>/setdd weekly 12</code>)
\u2022 <code>/setdd [persen]</code> (cth: <code>/setdd 5</code>)`;
      const btns = [
        [Markup.button.callback(`\u{1F4C5} DD Harian: 3%`, "cmd_setdd_daily_3"), Markup.button.callback(`\u{1F4C5} DD Harian: 5%`, "cmd_setdd_daily_5"), Markup.button.callback(`\u{1F4C5} DD Harian: 8%`, "cmd_setdd_daily_8")],
        [Markup.button.callback(`\u{1F4C6} DD Weekly: 8%`, "cmd_setdd_weekly_8"), Markup.button.callback(`\u{1F4C6} DD Weekly: 10%`, "cmd_setdd_weekly_10"), Markup.button.callback(`\u{1F4C6} DD Weekly: 15%`, "cmd_setdd_weekly_15")],
        [Markup.button.callback("\u{1F4CA} Kembali ke Analytics", "cmd_analytic"), Markup.button.callback("\u{1F4F1} Menu Utama", "cmd_menu")]
      ];
      await sendOrEdit(ctx, msg, false, btns);
    } catch (e) {
      console.error("handleSetDD error:", e);
      await ctx.reply("Terjadi kesalahan saat memuat pengaturan drawdown.");
    }
  };
  bot2.command(["setdd", "drawdown", "setdrawdown"], (ctx) => handleSetDD(ctx));
  bot2.command("dd", (ctx) => handleAnalytic(ctx));
  bot2.action("cmd_open_setdd", (ctx) => handleSetDD(ctx));
  bot2.action(/cmd_setdd_daily_(\d+(\.\d+)?)/, async (ctx) => {
    const val = parseFloat(ctx.match[1]);
    await handleSetDD(ctx, "daily", val);
  });
  bot2.action(/cmd_setdd_weekly_(\d+(\.\d+)?)/, async (ctx) => {
    const val = parseFloat(ctx.match[1]);
    await handleSetDD(ctx, "weekly", val);
  });
  bot2.action("cmd_noop", (ctx) => ctx.answerCbQuery("Opsi ini sudah aktif."));
  const handleSetGoal = async (ctx, customValue) => {
    try {
      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (!user) return sendUnlinkedPrompt(ctx);
      let targetGoal = customValue;
      if (targetGoal === void 0) {
        const text = (ctx.message?.text || "").trim();
        const parts = text.split(/\s+/);
        if (parts.length > 1) {
          const parsed = parseFloat(parts[1].replace(/,/g, "").replace("$", "").replace("\xA2", ""));
          if (!isNaN(parsed) && parsed > 0) {
            targetGoal = parsed;
          }
        }
      }
      const isNano = user.currency === "NANO";
      const isCent = user.currency === "USC" || isNano;
      const sym = isCent ? "\xA2" : user.currency === "IDR" ? "Rp " : "$";
      if (targetGoal !== void 0 && !isNaN(targetGoal) && targetGoal > 0) {
        await db2.execute({
          sql: "UPDATE users SET target_balance = ? WHERE id = ?",
          args: [targetGoal, user.id]
        });
        user.target_balance = targetGoal;
        const s2 = await getUserEquityData(user.id, user);
        const remaining2 = Math.max(0, targetGoal - s2.currentEquity);
        const pct2 = targetGoal > 0 ? Math.min(100, Math.max(0, s2.currentEquity / targetGoal * 100)) : 0;
        const pBar2 = renderProgressBar(pct2, 10);
        const isReached2 = s2.currentEquity >= targetGoal;
        const successMsg = `\u{1F3AF} <b>TARGET GOAL BERHASIL DIATUR!</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F464} Akun: <code>${user.username}</code>
\u{1F3AF} Target Equity: <b>${sym}${targetGoal.toLocaleString("en-US", { minimumFractionDigits: 2 })}</b>
\u26A1 Equity Terkini: <b>${sym}${s2.currentEquity.toLocaleString("en-US", { minimumFractionDigits: 2 })}</b>
\u{1F4CA} Progres: <b>${pBar2} ${pct2.toFixed(1)}%</b>
\u{1F3C1} Status: <b>${isReached2 ? "\u{1F3C6} TARGET TERCAPAI!" : `Sisa ${sym}${remaining2.toLocaleString("en-US", { minimumFractionDigits: 2 })} lagi`}</b>

\u{1F4A1} <i>Kini setiap perintah <code>/today</code> otomatis memantau progres Anda menuju target goal ini!</i>`;
        const btns = [
          [Markup.button.callback("\u{1F4CA} Cek Progres Hari Ini", "cmd_today"), Markup.button.callback("\u{1F4B0} Cek Saldo", "cmd_saldo")],
          [Markup.button.callback("\u{1F4F1} Menu Utama", "cmd_menu")]
        ];
        return sendOrEdit(ctx, successMsg, false, btns);
      }
      const currentGoal = user.target_balance ? Number(user.target_balance) : user.initial_balance ? Number(user.initial_balance) * 1.2 : 10800;
      const s = await getUserEquityData(user.id, user);
      const remaining = Math.max(0, currentGoal - s.currentEquity);
      const pct = currentGoal > 0 ? Math.min(100, Math.max(0, s.currentEquity / currentGoal * 100)) : 0;
      const pBar = renderProgressBar(pct, 10);
      const isReached = s.currentEquity >= currentGoal;
      const msg = `\u{1F3AF} <b>PENGATURAN TARGET GOAL TRADING (/setgoal)</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F464} Akun: <code>${user.username}</code>
\u{1F3AF} Target Saat Ini: <b>${sym}${currentGoal.toLocaleString("en-US", { minimumFractionDigits: 2 })}</b>
\u26A1 Equity Saat Ini: <b>${sym}${s.currentEquity.toLocaleString("en-US", { minimumFractionDigits: 2 })}</b>
\u{1F4CA} Progres: <b>${pBar} ${pct.toFixed(1)}%</b>
\u{1F3C1} Status: <b>${isReached ? "\u{1F3C6} TARGET TERCAPAI!" : `Sisa ${sym}${remaining.toLocaleString("en-US", { minimumFractionDigits: 2 })} lagi`}</b>

Pilih nominal target cepat di bawah atau ketik:
<code>/setgoal [jumlah]</code> (contoh: <code>/setgoal 20000</code>)`;
      const presets = isCent ? [1e4, 25e3, 5e4, 1e5, 2e5, 5e5] : [1500, 2e3, 5e3, 1e4, 25e3, 5e4];
      const presetRows = [];
      let currentRow = [];
      presets.forEach((val) => {
        currentRow.push(Markup.button.callback(`${sym}${val >= 1e3 ? `${val / 1e3}k` : val}`, `cmd_setgoal_${val}`));
        if (currentRow.length === 3) {
          presetRows.push(currentRow);
          currentRow = [];
        }
      });
      if (currentRow.length > 0) presetRows.push(currentRow);
      presetRows.push([Markup.button.callback("\u{1F4F1} Kembali ke Menu", "cmd_menu")]);
      return sendOrEdit(ctx, msg, false, presetRows);
    } catch (e) {
      console.error("handleSetGoal error:", e);
      await ctx.reply("\u274C Terjadi kesalahan saat mengatur target goal.");
    }
  };
  bot2.command(["setgoal", "goal", "target", "settarget"], (ctx) => handleSetGoal(ctx));
  bot2.action("cmd_setgoal", (ctx) => handleSetGoal(ctx));
  bot2.action(/^cmd_setgoal_(\d+)$/, async (ctx) => {
    const val = parseFloat(ctx.match[1]);
    await handleSetGoal(ctx, val);
  });
  const handleLotCalc = async (ctx) => {
    try {
      const parts = (ctx.message?.text || "").trim().split(/\s+/);
      const customPips = parts.length > 1 ? parseFloat(parts[1]) : null;
      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      const eq = user ? (await getUserEquityData(user.id, user)).currentEquity : 1e3;
      const userRisk = user && user.default_risk !== void 0 && user.default_risk !== null && !isNaN(Number(user.default_risk)) ? Number(user.default_risk) : 2.5;
      const isNano = user?.currency === "NANO";
      const isCent = user?.currency === "USC";
      const pipMultiplier = isNano ? 1 : 10;
      const unitSym = isNano ? "\xA2" : isCent ? "\xA2" : "$";
      const accountTypeName = isNano ? "Nano (1 pip = 1\xA2/lot)" : isCent ? "Cent (1 pip = 10\xA2/lot)" : "Standard (1 pip = $10/lot)";
      const userRiskNominal = eq * (userRisk / 100);
      let msg = `\u{1F9EE} <b>KALKULATOR LOT & RISK MANAGEMENT</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F464} Akun: <b>${user?.username || "Trader"}</b>
\u{1F3F7}\uFE0F Tipe Akun: <b>${accountTypeName}</b>
\u{1F4B0} Equity: <b>${unitSym}${eq.toFixed(2)}</b>
\u{1F6E1}\uFE0F Setting Risiko: <b>${userRisk}%</b> (Ganti: <code>/setrisk</code>)
\u{1F4A1} Pip Value: <b>${isNano ? "1\xA2 ($0.01)" : isCent ? "10\xA2 ($0.10)" : "$10.00"} / 1.00 Lot</b>

`;
      if (customPips && customPips > 0) {
        const userLot = userRiskNominal / (customPips * pipMultiplier);
        const risk1Lot = eq * 0.01 / (customPips * pipMultiplier);
        const risk2Lot = eq * 0.02 / (customPips * pipMultiplier);
        msg += `\u{1F3AF} <b>Stop Loss: ${customPips} Pips</b>
\u2B50 <b>Rekomendasi Anda (${userRisk}% = ${unitSym}${userRiskNominal.toFixed(2)}):</b> \u27A1\uFE0F <b>${userLot.toFixed(2)} Lot</b>

<i>Perbandingan toleransi risiko lain:</i>
\u2022 Risk 1.0% (${unitSym}${(eq * 0.01).toFixed(2)}) \u27A1\uFE0F <b>${risk1Lot.toFixed(2)} Lot</b>
\u2022 Risk 2.0% (${unitSym}${(eq * 0.02).toFixed(2)}) \u27A1\uFE0F <b>${risk2Lot.toFixed(2)} Lot</b>

<i>Formula: Lot = Nominal Risk / (SL Pips \xD7 ${pipMultiplier})</i>
<i>(0.04 Lot \xD7 100 Pips = ${isNano ? "4\xA2" : isCent ? "40\xA2" : "$40"})</i>`;
      } else {
        msg += `\u{1F6E1}\uFE0F <b>Rekomendasi Lot (Setting Risiko ${userRisk}% = ${unitSym}${userRiskNominal.toFixed(2)}):</b>
\u2022 SL 15 pips \u27A1\uFE0F <b>${(userRiskNominal / (15 * pipMultiplier)).toFixed(2)} Lot</b>
\u2022 SL 20 pips \u27A1\uFE0F <b>${(userRiskNominal / (20 * pipMultiplier)).toFixed(2)} Lot</b>
\u2022 SL 25 pips \u27A1\uFE0F <b>${(userRiskNominal / (25 * pipMultiplier)).toFixed(2)} Lot</b>
\u2022 SL 30 pips \u27A1\uFE0F <b>${(userRiskNominal / (30 * pipMultiplier)).toFixed(2)} Lot</b>
\u2022 SL 40 pips \u27A1\uFE0F <b>${(userRiskNominal / (40 * pipMultiplier)).toFixed(2)} Lot</b>
\u2022 SL 50 pips \u27A1\uFE0F <b>${(userRiskNominal / (50 * pipMultiplier)).toFixed(2)} Lot</b>

<i>\u{1F4A1} Ketik <code>/lot [pips]</code> untuk menghitung SL spesifik (cth: <code>/lot 25</code>).
Ketik <code>/setrisk [persen]</code> untuk mengatur persentase risiko.
Ketik <code>/setaccount [nano/cent/standard]</code> untuk ganti tipe akun.</i>`;
      }
      const buttons = [
        [
          { text: isNano ? "\u2705 Nano (1\xA2)" : "Ganti ke Nano (1\xA2)", callback_data: "cmd_set_account_nano" },
          { text: isCent ? "\u2705 Cent (10\xA2)" : "Ganti ke Cent (10\xA2)", callback_data: "cmd_set_account_cent" },
          { text: !isNano && !isCent ? "\u2705 Standard ($10)" : "Ganti Standard ($10)", callback_data: "cmd_set_account_standard" }
        ],
        [
          { text: "\u{1F6E1}\uFE0F Atur Risiko (/setrisk)", callback_data: "cmd_setrisk" },
          { text: "\u{1F4F1} Menu Utama", callback_data: "cmd_menu" }
        ]
      ];
      await sendOrEdit(ctx, msg, false, buttons);
    } catch (e) {
      console.error(e);
      await ctx.reply("Terjadi kesalahan kalkulator lot.");
    }
  };
  bot2.command("lot", handleLotCalc);
  bot2.action("cmd_lot", handleLotCalc);
  const handleSetAccount = async (ctx, targetType) => {
    try {
      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (!user) {
        return ctx.reply("\u26A0\uFE0F Akun belum terhubung. Gunakan <code>/link [username]</code> terlebih dahulu.", { parse_mode: "HTML" });
      }
      let chosen = targetType;
      if (!chosen) {
        const text = (ctx.message?.text || "").trim().toLowerCase();
        const parts = text.split(/\s+/);
        if (parts.length > 1) {
          const arg = parts[1];
          if (arg.includes("nano")) chosen = "NANO";
          else if (arg.includes("cent") || arg.includes("usc")) chosen = "USC";
          else if (arg.includes("usd") || arg.includes("standard")) chosen = "USD";
        }
      }
      if (chosen && ["NANO", "USC", "USD"].includes(chosen)) {
        await ensureTables();
        await db2.execute({
          sql: "UPDATE users SET currency = ? WHERE id = ?",
          args: [chosen, user.id]
        });
        user.currency = chosen;
        const isNano = chosen === "NANO";
        const isCent = chosen === "USC";
        const label = isNano ? "Nano (1 pip = 1\xA2 | 0.04 lot 100 pips = 4\xA2)" : isCent ? "Cent (1 pip = 10\xA2 | 0.04 lot 100 pips = 40\xA2)" : "Standard (1 pip = $10 | 0.04 lot 100 pips = $40)";
        const successMsg = `\u{1F3F7}\uFE0F <b>TIPE AKUN BERHASIL DIPERBARUI!</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F464} Akun: <b>${user.username}</b>
\u26A1 Tipe Baru: <b>${label}</b>

\u{1F4A1} <i>Kini kalkulasi lot <code>/lot</code> dan penghitungan pips trade otomatis menggunakan multiplier akun ${chosen}!</i>`;
        const btns2 = [
          [{ text: "\u{1F9EE} Hitung Lot Sekarang", callback_data: "cmd_lot" }],
          [{ text: "\u{1F4F1} Buka Menu Utama", callback_data: "cmd_menu" }]
        ];
        return sendOrEdit(ctx, successMsg, false, btns2);
      }
      const current = user.currency || "USD";
      const currentLabel = current === "NANO" ? "Nano (1\xA2/lot)" : current === "USC" ? "Cent (10\xA2/lot)" : "Standard ($10/lot)";
      const msg = `\u{1F3F7}\uFE0F <b>PILIH TIPE AKUN TRADING</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F464} Akun: <b>${user.username}</b>
Status Saat Ini: <b>${currentLabel}</b>

Pilih tipe akun Anda di bawah ini agar rumus lot & pips akurat:
\u2022 <b>Standard (USD):</b> 1 lot = $10/pip | 0.04 lot 100 pips = $40.00
\u2022 <b>Cent (USC):</b> 1 lot = 10\xA2/pip | 0.04 lot 100 pips = 40\xA2
\u2022 <b>Nano:</b> 1 lot = 1\xA2/pip | 0.04 lot 100 pips = 4\xA2

<i>Atau ketik <code>/setaccount nano</code>, <code>/setaccount cent</code>, atau <code>/setaccount standard</code></i>`;
      const btns = [
        [
          { text: current === "NANO" ? "\u2705 Nano (1\xA2)" : "Nano (1\xA2)", callback_data: "cmd_set_account_nano" },
          { text: current === "USC" ? "\u2705 Cent (10\xA2)" : "Cent (10\xA2)", callback_data: "cmd_set_account_cent" },
          { text: current !== "NANO" && current !== "USC" ? "\u2705 Standard ($10)" : "Standard ($10)", callback_data: "cmd_set_account_standard" }
        ],
        [{ text: "\u{1F4F1} Kembali ke Menu", callback_data: "cmd_menu" }]
      ];
      return sendOrEdit(ctx, msg, false, btns);
    } catch (e) {
      console.error(e);
      await ctx.reply("Terjadi kesalahan saat mengatur tipe akun.");
    }
  };
  bot2.command("setaccount", (ctx) => handleSetAccount(ctx));
  bot2.command("accounttype", (ctx) => handleSetAccount(ctx));
  bot2.action("cmd_setaccount", (ctx) => handleSetAccount(ctx));
  bot2.action("cmd_set_account_nano", (ctx) => handleSetAccount(ctx, "NANO"));
  bot2.action("cmd_set_account_cent", (ctx) => handleSetAccount(ctx, "USC"));
  bot2.action("cmd_set_account_standard", (ctx) => handleSetAccount(ctx, "USD"));
  const handleSetRisk = async (ctx, customValue) => {
    try {
      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (!user) {
        return ctx.reply("\u26A0\uFE0F Akun belum terhubung. Gunakan <code>/link [username]</code> terlebih dahulu.", { parse_mode: "HTML" });
      }
      let targetRisk = customValue;
      if (targetRisk === void 0) {
        const text = (ctx.message?.text || "").trim();
        const parts = text.split(/\s+/);
        if (parts.length > 1) {
          const parsed = parseFloat(parts[1].replace("%", ""));
          if (!isNaN(parsed) && parsed > 0 && parsed <= 50) {
            targetRisk = parsed;
          }
        }
      }
      if (targetRisk !== void 0 && !isNaN(targetRisk) && targetRisk > 0 && targetRisk <= 50) {
        await ensureTables();
        await db2.execute({
          sql: "UPDATE users SET default_risk = ? WHERE id = ?",
          args: [targetRisk, user.id]
        });
        user.default_risk = targetRisk;
        const equityData2 = await getUserEquityData(user.id, user);
        const eq2 = equityData2.currentEquity;
        const nominalRisk = eq2 * targetRisk / 100;
        const successMsg = `\u{1F6E1}\uFE0F <b>TOLERANSI RISIKO DIPERBARUI!</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F464} Akun: <b>${user.username}</b>
\u26A1 Risiko Baru: <b>${targetRisk}% per trade</b>
\u{1F4B0} Nominal Risiko (Equity $${eq2.toFixed(2)}): <b>$${nominalRisk.toFixed(2)}</b>

\u{1F4A1} <i>Kini setiap kalkulasi <code>/lot</code> dan rekomendasi posisi otomatis menggunakan acuan <b>${targetRisk}%</b> modal Anda.</i>`;
        const customButtons2 = [
          [{ text: "\u{1F9EE} Hitung Lot Sekarang", callback_data: "cmd_lot" }],
          [{ text: "\u{1F4F1} Buka Menu Utama", callback_data: "cmd_menu" }]
        ];
        return sendOrEdit(ctx, successMsg, false, customButtons2);
      }
      const currentRisk = user.default_risk !== void 0 && user.default_risk !== null && !isNaN(Number(user.default_risk)) ? Number(user.default_risk) : 2.5;
      const equityData = await getUserEquityData(user.id, user);
      const eq = equityData.currentEquity;
      const nominalCurrent = eq * currentRisk / 100;
      const msg = `\u{1F6E1}\uFE0F <b>PENGATURAN TOLERANSI RISIKO (/setrisk)</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F464} Akun: <b>${user.username}</b>
\u{1F3AF} Toleransi Saat Ini: <b>${currentRisk}% per trade</b>
\u{1F4B5} Maksimal Loss per Trade: <b>$${nominalCurrent.toFixed(2)}</b> (Equity: $${eq.toFixed(2)})

Pilih persentase risiko cepat di bawah, atau ketik langsung:
<code>/setrisk [persen]</code> (contoh: <code>/setrisk 1.5</code>)`;
      const customButtons = [
        [
          { text: "\u{1F6E1}\uFE0F 0.5% (Sangat Aman)", callback_data: "setrisk_0.5" },
          { text: "\u{1F6E1}\uFE0F 1.0% (Konservatif)", callback_data: "setrisk_1.0" }
        ],
        [
          { text: "\u{1F6E1}\uFE0F 1.5% (Disiplin)", callback_data: "setrisk_1.5" },
          { text: "\u{1F6E1}\uFE0F 2.0% (Standar Forex)", callback_data: "setrisk_2.0" }
        ],
        [
          { text: "\u{1F6E1}\uFE0F 2.5% (Agresif Terukur)", callback_data: "setrisk_2.5" },
          { text: "\u{1F6E1}\uFE0F 3.0% (Maksimal)", callback_data: "setrisk_3.0" }
        ]
      ];
      await sendOrEdit(ctx, msg, true, customButtons);
    } catch (e) {
      console.error("handleSetRisk error:", e);
      await ctx.reply("Terjadi kesalahan saat mengatur toleransi risiko.");
    }
  };
  bot2.command("setrisk", (ctx) => handleSetRisk(ctx));
  bot2.action("cmd_setrisk_menu", (ctx) => handleSetRisk(ctx));
  bot2.action(/^setrisk_(\d+(?:\.\d+)?)$/, async (ctx) => {
    const val = parseFloat(ctx.match[1]);
    await handleSetRisk(ctx, val);
  });
  const handleNews = async (ctx, filterMode = "xauusd") => {
    try {
      const text = (ctx.message?.text || "").trim();
      const parts = text.split(/\s+/);
      let mode = filterMode;
      if (parts.length > 1) {
        const arg = parts[1].toLowerCase();
        if (arg === "passed" || arg === "lewat" || arg === "selesai" || arg === "history") mode = "passed";
        else if (arg === "upcoming" || arg === "nanti" || arg === "akandatang") mode = "upcoming";
        else if (arg === "high") mode = "high";
        else if (arg === "xau" || arg === "gold" || arg === "xauusd") mode = "xauusd";
      }
      const allXauEvents = await getXauusdEconomicNews(false);
      if (!allXauEvents || allXauEvents.length === 0) {
        const fallbackMsg = `\u{1F4F0} <b>KALENDER NEWS XAUUSD (GOLD ONLY)</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u26A0\uFE0F <i>Data kalender eksternal sedang dalam pembaruan. Jadwal Sesi Emas Utama (WIB):</i>

\u26A1 <b>Overlap London - New York:</b> 19:00 - 23:00 WIB (Paling Volatil!)
\u{1F3DB}\uFE0F <b>Sesi London (Eropa):</b> 14:00 - 19:00 WIB
\u{1F5FD} <b>Sesi New York (US):</b> 23:00 - 06:00 WIB
\u{1F30F} <b>Sesi Asia (Tokyo):</b> 06:00 - 14:00 WIB

<i>News penggerak utama XAUUSD: NFP, CPI, Core PPI, FOMC / Fed Rate, Core PCE, Retail Sales.</i>`;
        return sendOrEdit(ctx, fallbackMsg, true);
      }
      let filtered = allXauEvents;
      if (mode === "passed") {
        filtered = allXauEvents.filter((ev) => ev.is_passed);
      } else if (mode === "upcoming") {
        filtered = allXauEvents.filter((ev) => !ev.is_passed);
      } else if (mode === "high") {
        filtered = allXauEvents.filter((ev) => String(ev.impact).toLowerCase() === "high");
      } else {
        const passedRecent = allXauEvents.filter((ev) => ev.is_passed).slice(-3);
        const upcomingNear = allXauEvents.filter((ev) => !ev.is_passed).slice(0, 6);
        filtered = [...passedRecent, ...upcomingNear];
      }
      const displayEvents = filtered.slice(0, 10);
      const modeTitle = mode === "passed" ? "\u221A SUDAH DILEWATI (1 BULAN INI)" : mode === "upcoming" ? "\u23F3 AKAN DATANG (UPCOMING)" : mode === "high" ? "\u{1F534} HIGH IMPACT XAUUSD" : "\u{1F947} XAUUSD IMPACT ONLY (GOLD)";
      let msg = `\u{1F4F0} <b>KALENDER NEWS XAUUSD (GOLD ONLY)</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F3AF} <b>Filter:</b> ${modeTitle}
\u{1F4A1} <i>Khusus berita berdampak langsung ke Emas (USD High/Med Impact).</i>
\u23F0 Waktu: <b>WIB (Jakarta UTC+7)</b> | Tanda <b>\u221A</b> = Telah dilewati

`;
      displayEvents.forEach((item) => {
        const flag = getCurrencyFlag(item.country);
        const badge = getNewsImpactBadge(item.impact);
        const statusBadge = item.is_passed ? `\u2705 <b>\u221A [SUDAH DILEWATI]</b>` : `\u23F3 <b>[AKAN DATANG]</b>`;
        msg += `${statusBadge}
\u{1F4C5} <b>${item.date_wib}</b> - <b>${item.time_wib}</b>
${flag} <b>${item.country}</b> | ${badge}
\u{1F4CC} <b>${item.title}</b>
`;
        const details = [];
        if (item.actual) details.push(`Actual: <b>${item.actual}</b>`);
        if (item.forecast) details.push(`Forecast: ${item.forecast}`);
        if (item.previous) details.push(`Prev: ${item.previous}`);
        if (details.length > 0) {
          msg += `   <i>${details.join(" | ")}</i>
`;
        }
        msg += `
`;
      });
      msg += `\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
<i>\u26A0\uFE0F Catatan: Waspadai pergerakan ekstrem XAUUSD saat rilis berita bertanda \u{1F534} [HIGH]!</i>`;
      const customButtons = [
        [
          { text: "\u{1F947} XAUUSD Terkini", callback_data: "news_xauusd" },
          { text: "\u{1F534} High Impact Saja", callback_data: "news_high" }
        ],
        [
          { text: "\u221A Sudah Dilewati (1 Bln)", callback_data: "news_passed" },
          { text: "\u23F3 Akan Datang", callback_data: "news_upcoming" }
        ],
        [
          { text: "\u{1F504} Refresh News", callback_data: "news_refresh" }
        ]
      ];
      await sendOrEdit(ctx, msg, true, customButtons);
    } catch (err) {
      console.error("handleNews error:", err);
      await ctx.reply("Terjadi kesalahan memuat berita forex.");
    }
  };
  bot2.command("news", (ctx) => handleNews(ctx, "xauusd"));
  bot2.action("cmd_news", (ctx) => handleNews(ctx, "xauusd"));
  bot2.action("news_xauusd", (ctx) => handleNews(ctx, "xauusd"));
  bot2.action("news_passed", (ctx) => handleNews(ctx, "passed"));
  bot2.action("news_upcoming", (ctx) => handleNews(ctx, "upcoming"));
  bot2.action("news_high", (ctx) => handleNews(ctx, "high"));
  bot2.action("news_today", (ctx) => handleNews(ctx, "xauusd"));
  bot2.action("news_usd", (ctx) => handleNews(ctx, "xauusd"));
  bot2.action("news_all", (ctx) => handleNews(ctx, "xauusd"));
  bot2.action("news_refresh", async (ctx) => {
    await getXauusdEconomicNews(true);
    await handleNews(ctx, "xauusd");
  });
  bot2.command(["deposit", "topup"], async (ctx) => {
    try {
      const parts = ctx.message.text.trim().split(/\s+/);
      if (parts.length < 2) {
        return ctx.reply("\u274C Format salah.\nGunakan: <code>/deposit [jumlah]</code>\nContoh: <code>/deposit 500</code>", { parse_mode: "HTML" });
      }
      const amount = parseFloat(parts[1].replace(/,/g, ""));
      if (isNaN(amount) || amount <= 0) {
        return ctx.reply("\u274C Jumlah nominal harus lebih dari 0.");
      }
      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (!user) return sendUnlinkedPrompt(ctx);
      await db2.execute({
        sql: "INSERT INTO transactions (user_id, type, amount) VALUES (?, 'deposit', ?)",
        args: [user.id, amount]
      });
      const s = await getUserEquityData(user.id, user);
      const msg = `\u{1F4E5} <b>[DEPOSIT BERHASIL DICATAT]</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F4B5} Jumlah: <b>+$${amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}</b>
\u{1F464} Akun: <code>${user.username}</code>
\u26A1 Equity Baru: <b>$${s.currentEquity.toFixed(2)}</b>
\u2705 Data otomatis tersinkron ke dashboard web.`;
      await ctx.reply(msg, { parse_mode: "HTML" });
    } catch (e) {
      console.error(e);
      await ctx.reply("\u274C Gagal memproses deposit.");
    }
  });
  bot2.command(["wd", "withdraw"], async (ctx) => {
    try {
      const parts = ctx.message.text.trim().split(/\s+/);
      if (parts.length < 2) {
        return ctx.reply("\u274C Format salah.\nGunakan: <code>/wd [jumlah]</code>\nContoh: <code>/wd 200</code>", { parse_mode: "HTML" });
      }
      const amount = parseFloat(parts[1].replace(/,/g, ""));
      if (isNaN(amount) || amount <= 0) {
        return ctx.reply("\u274C Jumlah nominal harus lebih dari 0.");
      }
      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (!user) return sendUnlinkedPrompt(ctx);
      await db2.execute({
        sql: "INSERT INTO transactions (user_id, type, amount) VALUES (?, 'withdrawal', ?)",
        args: [user.id, amount]
      });
      const s = await getUserEquityData(user.id, user);
      const msg = `\u{1F4E4} <b>[PENARIKAN (WD) BERHASIL DICATAT]</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F4B8} Jumlah: <b>-$${amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}</b>
\u{1F464} Akun: <code>${user.username}</code>
\u26A1 Sisa Equity: <b>$${s.currentEquity.toFixed(2)}</b>
\u2705 Data otomatis tersinkron ke dashboard web.`;
      await ctx.reply(msg, { parse_mode: "HTML" });
    } catch (e) {
      console.error(e);
      await ctx.reply("\u274C Gagal memproses penarikan saldo.");
    }
  });
  const handleSetModal = async (ctx, presetAmount) => {
    try {
      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (!user) return sendUnlinkedPrompt(ctx);
      let amount = presetAmount;
      if (amount === void 0) {
        const text = (ctx.message?.text || "").trim();
        const parts = text.split(/\s+/);
        if (parts.length > 1) {
          const parsed = parseFloat(parts[1].replace(/,/g, ""));
          if (!isNaN(parsed) && parsed > 0) {
            amount = parsed;
          }
        }
      }
      const isCent = user.currency === "USC" || user.currency === "NANO";
      const sym = isCent ? "\xA2" : user.currency === "IDR" ? "Rp " : "$";
      if (amount !== void 0 && !isNaN(amount) && amount > 0) {
        if (user.prop_firm_enabled) {
          await db2.execute({
            sql: "UPDATE users SET prop_firm_balance = ? WHERE id = ?",
            args: [amount, user.id]
          });
          user.prop_firm_balance = amount;
        } else {
          await db2.execute({
            sql: "UPDATE users SET initial_balance = ? WHERE id = ?",
            args: [amount, user.id]
          });
          user.initial_balance = amount;
        }
        const s2 = await getUserEquityData(user.id, user);
        const msg2 = `\u{1F3AF} <b>[MODAL AWAL BERHASIL DIPERBARUI]</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F464} Akun: <code>${user.username}</code>
\u{1F4B0} Modal Baru: <b>${sym}${amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b>
\u26A1 Current Equity: <b>${sym}${s2.currentEquity.toFixed(2)}</b>

\u{1F4A1} <i>Kini kalkulasi drawdown, performa akun, dan kalkulator <code>/lot</code> menggunakan modal awal ini.</i>`;
        const btns = [
          [{ text: "\u{1F4B0} Cek Saldo & Equity", callback_data: "cmd_saldo" }],
          [{ text: "\u{1F9EE} Hitung Lot (/lot)", callback_data: "cmd_lot" }],
          [{ text: "\u{1F4F1} Menu Utama", callback_data: "cmd_menu" }]
        ];
        return sendOrEdit(ctx, msg2, false, btns);
      }
      const currentInitial = user.prop_firm_enabled ? user.prop_firm_balance || 1e3 : user.initial_balance || 1e4;
      const s = await getUserEquityData(user.id, user);
      const msg = `\u{1F4B0} <b>ATUR MODAL AWAL AKUN (/setmodal)</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F464} Akun: <code>${user.username}</code>
\u{1F4B5} Modal Awal Saat Ini: <b>${sym}${Number(currentInitial).toLocaleString("en-US", { minimumFractionDigits: 2 })}</b>
\u26A1 Current Equity: <b>${sym}${s.currentEquity.toFixed(2)}</b>

Pilih nominal modal awal cepat di bawah atau ketik:
<code>/setmodal [jumlah]</code>

<i>Contoh:</i>
\u2022 <code>/setmodal 10000</code>
\u2022 <code>/setmodal 5000</code>
\u2022 <code>/setmodal 100</code>`;
      const presets = isCent ? [1e3, 5e3, 1e4, 5e4, 1e5, 5e5] : [500, 1e3, 5e3, 1e4, 25e3, 5e4, 1e5, 2e5];
      const presetRows = [];
      let currentRow = [];
      presets.forEach((val) => {
        const label = `${sym}${val >= 1e3 ? `${val / 1e3}k` : val}`;
        currentRow.push(Markup.button.callback(label, `cmd_setmodal_${val}`));
        if (currentRow.length === 3) {
          presetRows.push(currentRow);
          currentRow = [];
        }
      });
      if (currentRow.length > 0) presetRows.push(currentRow);
      presetRows.push([Markup.button.callback("\u{1F4F1} Kembali ke Menu", "cmd_menu")]);
      return sendOrEdit(ctx, msg, false, presetRows);
    } catch (e) {
      console.error(e);
      await ctx.reply("\u274C Gagal mengubah modal awal.");
    }
  };
  bot2.command(["setmodal", "setbalance", "setsaldo"], (ctx) => handleSetModal(ctx));
  bot2.action("cmd_setmodal", (ctx) => handleSetModal(ctx));
  bot2.action(/^cmd_setmodal_(\d+)$/, (ctx) => {
    const val = parseFloat(ctx.match[1]);
    return handleSetModal(ctx, val);
  });
  const handleUndo = async (ctx) => {
    try {
      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (!user) return sendUnlinkedPrompt(ctx);
      const lastTradeRes = await db2.execute({
        sql: "SELECT id, pair, direction, realized_pl, result FROM trades WHERE user_id = ? ORDER BY id DESC LIMIT 1",
        args: [user.id]
      });
      if (lastTradeRes.rows.length === 0) {
        return ctx.reply("\u274C Belum ada trade yang dapat dihapus.");
      }
      const trade = lastTradeRes.rows[0];
      await db2.execute({
        sql: "DELETE FROM trades WHERE id = ?",
        args: [trade.id]
      });
      const s = await getUserEquityData(user.id, user);
      const msg = `\u21A9\uFE0F <b>TRADE TERAKHIR BERHASIL DIHAPUS</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
ID: #${trade.id} | Pair: ${trade.pair} (${trade.direction})
P/L Dibatalkan: $${trade.realized_pl}
\u26A1 Equity Dipulihkan: <b>$${s.currentEquity.toFixed(2)}</b>`;
      await sendOrEdit(ctx, msg, true);
    } catch (e) {
      console.error(e);
      await ctx.reply("\u274C Gagal menghapus trade.");
    }
  };
  bot2.command("undo", handleUndo);
  bot2.action("cmd_undo", handleUndo);
  const handleResetPrompt = async (ctx) => {
    try {
      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (!user) return sendUnlinkedPrompt(ctx);
      const text = (ctx.message?.text || "").trim();
      const isForce = text.includes("confirm") || text.includes("force") || text.includes("ya");
      if (isForce) {
        return handleResetExecute(ctx, user);
      }
      const tradeCountRes = await db2.execute({
        sql: "SELECT COUNT(*) as cnt FROM trades WHERE user_id = ?",
        args: [user.id]
      });
      const tradeCount = Number(tradeCountRes.rows[0]?.cnt || 0);
      const txCountRes = await db2.execute({
        sql: "SELECT COUNT(*) as cnt FROM transactions WHERE user_id = ?",
        args: [user.id]
      });
      const txCount = Number(txCountRes.rows[0]?.cnt || 0);
      const isCent = user.currency === "USC" || user.currency === "NANO";
      const sym = isCent ? "\xA2" : user.currency === "IDR" ? "Rp " : "$";
      const initial = user.prop_firm_enabled ? user.prop_firm_balance || 1e3 : user.initial_balance || 1e4;
      const msg = `\u26A0\uFE0F <b>KONFIRMASI RESET TOTAL DATA AKUN</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F464} Akun: <code>${user.username}</code> (${user.currency || "USD"})
\u{1F4B0} Modal Awal: <b>${sym}${initial.toLocaleString()}</b>

Tindakan ini akan <b>MENGHAPUS SEMUA DATA PERMANEN</b>:
\u2022 \u{1F4DD} <b>${tradeCount}</b> Catatan Jurnal Trade
\u2022 \u{1F4B3} <b>${txCount}</b> Riwayat Deposit & Penarikan Saldo
\u2022 \u{1F3AE} Seluruh Progres Quest & Karakter
\u2022 \u{1F504} Mengembalikan Saldo/Equity ke modal awal bersih

<i>\u26A0\uFE0F PERINGATAN: Tindakan ini TIDAK DAPAT DIBATALKAN!</i>
Apakah Anda yakin ingin mengosongkan seluruh data akun ini?`;
      const btns = [
        [{ text: "\u26A0\uFE0F YA, RESET SEMUA DATA SEKARANG", callback_data: `confirm_reset_${user.id}` }],
        [{ text: "\u274C BATALKAN", callback_data: "cancel_reset" }],
        [{ text: "\u{1F4F1} Kembali ke Menu Utama", callback_data: "cmd_menu" }]
      ];
      return sendOrEdit(ctx, msg, false, btns);
    } catch (e) {
      console.error(e);
      await ctx.reply("\u274C Gagal memeriksa data akun untuk reset.");
    }
  };
  const handleResetExecute = async (ctx, targetUser) => {
    try {
      if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {
      });
      const telegramId = ctx.from?.id?.toString();
      let user = null;
      if (ctx.match && ctx.match[1]) {
        const uid = parseInt(ctx.match[1], 10);
        if (!isNaN(uid)) {
          const uRes = await db2.execute({ sql: "SELECT * FROM users WHERE id = ?", args: [uid] });
          if (uRes.rows.length > 0) user = uRes.rows[0];
        }
      }
      if (!user) {
        user = targetUser && typeof targetUser === "object" && targetUser.id ? targetUser : await getActiveUser(telegramId, ctx.from?.username);
      }
      if (!user) return sendUnlinkedPrompt(ctx);
      const actualUserId = Number(user.id);
      await db2.execute({ sql: "DELETE FROM trades WHERE user_id = ?", args: [actualUserId] }).catch(() => {
      });
      await db2.execute({ sql: "DELETE FROM transactions WHERE user_id = ?", args: [actualUserId] }).catch(() => {
      });
      await db2.execute({ sql: "DELETE FROM user_quests WHERE user_id = ?", args: [actualUserId] }).catch(() => {
      });
      await db2.execute({ sql: "DELETE FROM user_characters WHERE user_id = ?", args: [actualUserId] }).catch(() => {
      });
      if (telegramId) {
        journalSessions.delete(telegramId);
        pendingPhotos.delete(telegramId);
        recentBulkBatches.delete(telegramId);
      }
      const isCent = user.currency === "USC" || user.currency === "NANO";
      const sym = isCent ? "\xA2" : user.currency === "IDR" ? "Rp " : "$";
      const initial = user.prop_firm_enabled ? user.prop_firm_balance || 1e3 : user.initial_balance || 1e4;
      const msg = `\u2705 <b>DATA AKUN BERHASIL DI-RESET TOTAL!</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F464} Akun: <code>${user.username}</code>
\u2022 Riwayat Jurnal Trade: <b>0 (Kosong/Bersih)</b>
\u2022 Riwayat Deposit/WD: <b>0 (Kosong/Bersih)</b>
\u2022 Saldo/Equity: <b>${sym}${initial.toLocaleString()}</b> (Kembali ke Modal Awal)

Akun Anda kini siap digunakan untuk mencatat perjalanan trading baru dari lembaran bersih! \u2728

\u{1F4A1} <i>Tips: Jika ingin mengatur modal awal baru, ketik:</i>
<code>/setmodal 10000</code>`;
      const btns = [
        [{ text: "\u{1F310} Buka Web Dashboard", url: "https://jalu-trading-jurnal.vercel.app/" }],
        [{ text: "\u{1F4DD} Mulai Catat Jurnal (/jurnal)", callback_data: "cmd_start_journal" }],
        [{ text: "\u{1F4B0} Cek Saldo (/saldo)", callback_data: "cmd_saldo" }],
        [{ text: "\u{1F4F1} Menu Utama", callback_data: "cmd_menu" }]
      ];
      return sendOrEdit(ctx, msg, false, btns);
    } catch (e) {
      console.error("handleResetExecute error:", e);
      await ctx.reply("\u274C Gagal mereset data akun.");
    }
  };
  bot2.command(["reset", "resetdata", "cleardata"], handleResetPrompt);
  bot2.action("cmd_reset", handleResetPrompt);
  bot2.action(/^confirm_reset_(\d+)$/, (ctx) => handleResetExecute(ctx));
  bot2.action("cancel_reset", async (ctx) => {
    await ctx.answerCbQuery("Reset dibatalkan").catch(() => {
    });
    const msg = `\u274C <b>RESET DATA DIBATALKAN</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
Seluruh data trade, saldo, dan riwayat akun Anda tetap aman tersimpan.`;
    const btns = [[{ text: "\u{1F4F1} Menu Utama", callback_data: "cmd_menu" }]];
    return sendOrEdit(ctx, msg, false, btns);
  });
  const handleAccounts = async (ctx) => {
    try {
      const telegramId = ctx.from?.id?.toString();
      if (!telegramId) return;
      const activeUser = await getActiveUser(telegramId, ctx.from?.username);
      const accountsRes = await db2.execute({
        sql: `SELECT users.id, users.username, users.current_mode, users.initial_balance, users.prop_firm_enabled, users.prop_firm_balance 
              FROM telegram_accounts 
              JOIN users ON telegram_accounts.user_id = users.id 
              WHERE telegram_accounts.telegram_id = ?`,
        args: [telegramId]
      });
      let accounts = accountsRes.rows;
      if (accounts.length === 0 && activeUser) {
        accounts = [activeUser];
      }
      if (accounts.length === 0) {
        return sendUnlinkedPrompt(ctx);
      }
      let msg = `\u{1F465} <b>DAFTAR AKUN TRADING TERHUBUNG</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
`;
      const switchButtons = [];
      for (let i = 0; i < accounts.length; i++) {
        const acc = accounts[i];
        const isActive = activeUser && activeUser.id === acc.id;
        const s = await getUserEquityData(acc.id, acc);
        const marker = isActive ? "\u{1F7E2} [AKTIF]" : "\u26AA";
        msg += `${i + 1}. ${marker} <b>${acc.username}</b>
   \u2022 Mode: <code>${acc.current_mode || "backtest"}</code> | Equity: <b>$${s.currentEquity.toFixed(2)}</b>
   \u2022 Net P/L: <b>$${s.totalPL >= 0 ? "+" : ""}${s.totalPL.toFixed(2)}</b> | Total: ${s.tradesCount} trades

`;
        if (!isActive) {
          switchButtons.push([Markup.button.callback(`\u{1F504} Ganti ke ${acc.username}`, `switch_to_${acc.id}`)]);
        }
      }
      msg += `\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F504} Untuk berganti akun aktif: ketik <code>/switch [username]</code> atau klik tombol di bawah.`;
      await sendOrEdit(ctx, msg, true, switchButtons);
    } catch (e) {
      console.error(e);
      await ctx.reply("\u274C Gagal memuat daftar akun.");
    }
  };
  bot2.command("accounts", handleAccounts);
  bot2.action("cmd_accounts", handleAccounts);
  bot2.action(/switch_to_(\d+)/, async (ctx) => {
    try {
      const targetUserId = parseInt(ctx.match[1], 10);
      const telegramId = ctx.from?.id?.toString();
      if (!telegramId) return;
      const userRes = await db2.execute({
        sql: "SELECT * FROM users WHERE id = ?",
        args: [targetUserId]
      });
      if (userRes.rows.length === 0) return ctx.reply("Akun tidak ditemukan.");
      const targetUser = userRes.rows[0];
      await db2.execute({
        sql: "INSERT OR REPLACE INTO telegram_sessions (telegram_id, active_user_id) VALUES (?, ?)",
        args: [telegramId, targetUserId]
      });
      const s = await getUserEquityData(targetUserId, targetUser);
      const msg = `\u{1F504} <b>AKUN AKTIF BERHASIL DIGANTI</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F7E2} <b>Akun Aktif Sekarang:</b> <code>${targetUser.username}</code>
\u{1F3F7}\uFE0F <b>Mode:</b> ${targetUser.current_mode || "backtest"}
\u{1F4B0} <b>Equity:</b> $${s.currentEquity.toFixed(2)}

Semua pencatatan trade sekarang akan otomatis masuk ke akun ini!`;
      await ctx.editMessageText(msg, {
        parse_mode: "HTML",
        reply_markup: {
          inline_keyboard: [
            [{ text: "\u{1F4DD} Jurnal Trade Baru", callback_data: "cmd_start_journal" }],
            [{ text: "\u{1F519} Menu Utama", callback_data: "cmd_menu" }]
          ]
        }
      });
    } catch (e) {
      console.error(e);
      await ctx.reply("Gagal mengganti akun.");
    }
  });
  bot2.command("switch", async (ctx) => {
    try {
      const parts = ctx.message.text.trim().split(/\s+/);
      if (parts.length < 2) {
        return ctx.reply("Gunakan: <code>/switch [username]</code>\nContoh: <code>/switch jalu</code>", { parse_mode: "HTML" });
      }
      const targetUsername = parts[1];
      const telegramId = ctx.from?.id?.toString();
      if (!telegramId) return;
      const userRes = await db2.execute({
        sql: "SELECT * FROM users WHERE LOWER(TRIM(username)) = LOWER(?)",
        args: [targetUsername]
      });
      if (userRes.rows.length === 0) {
        return ctx.reply(`\u274C Akun <code>${targetUsername}</code> tidak ditemukan.`, { parse_mode: "HTML" });
      }
      const targetUser = userRes.rows[0];
      await db2.execute({
        sql: "INSERT OR REPLACE INTO telegram_sessions (telegram_id, active_user_id) VALUES (?, ?)",
        args: [telegramId, targetUser.id]
      });
      await db2.execute({
        sql: "INSERT OR IGNORE INTO telegram_accounts (telegram_id, user_id) VALUES (?, ?)",
        args: [telegramId, targetUser.id]
      });
      const s = await getUserEquityData(targetUser.id, targetUser);
      const msg = `\u{1F504} <b>AKUN AKTIF BERHASIL DIGANTI</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F7E2} <b>Akun:</b> <code>${targetUser.username}</code>
\u{1F4B0} <b>Equity:</b> $${s.currentEquity.toFixed(2)}`;
      await ctx.reply(msg, { parse_mode: "HTML" });
    } catch (e) {
      console.error(e);
      await ctx.reply("\u274C Gagal berganti akun.");
    }
  });
  bot2.command("link", async (ctx) => {
    try {
      const parts = ctx.message.text.trim().split(/\s+/);
      const identifier = parts[1];
      if (!identifier) {
        return ctx.reply("Gunakan: <code>/link [username]</code> (Contoh: <code>/link jalu</code>)", { parse_mode: "HTML" });
      }
      const res = await db2.execute({
        sql: "SELECT * FROM users WHERE LOWER(TRIM(username)) = LOWER(?)",
        args: [identifier]
      });
      if (res.rows.length === 0) {
        return ctx.reply(`\u274C Username <code>${escapeHtml(identifier)}</code> tidak ditemukan di database.`, { parse_mode: "HTML" });
      }
      const user = res.rows[0];
      const telId = ctx.from?.id?.toString();
      if (!telId) return;
      await ensureTables();
      await db2.execute({
        sql: "UPDATE users SET telegram_id = ? WHERE id = ?",
        args: [telId, user.id]
      });
      await db2.execute({
        sql: "INSERT OR REPLACE INTO telegram_sessions (telegram_id, active_user_id) VALUES (?, ?)",
        args: [telId, user.id]
      });
      await db2.execute({
        sql: "INSERT OR IGNORE INTO telegram_accounts (telegram_id, user_id) VALUES (?, ?)",
        args: [telId, user.id]
      });
      await ctx.reply(
        `\u2705 <b>AKUN BERHASIL DITAUTKAN!</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
Telegram Anda sekarang terhubung ke akun <b>${user.username}</b>.
Ketik /jurnal atau /quick untuk mulai mencatat trade!`,
        { parse_mode: "HTML" }
      );
    } catch (e) {
      console.error(e);
      await ctx.reply("Gagal menautkan akun.");
    }
  });
  bot2.command("login", async (ctx) => {
    try {
      const text = (ctx.message?.text || "").trim();
      const parts = text.split(/\s+/);
      if (parts.length < 3) {
        return ctx.reply("Gunakan: <code>/login [username] [password]</code>", { parse_mode: "HTML" });
      }
      const rawUser = parts[1].trim();
      const rawPassword = parts.slice(2).join(" ").trim();
      const telegramId = ctx.from?.id?.toString();
      if (!telegramId) return;
      const userRes = await db2.execute({
        sql: "SELECT * FROM users WHERE LOWER(TRIM(username)) = LOWER(?)",
        args: [rawUser]
      });
      if (userRes.rows.length === 0) {
        return ctx.reply(`\u274C Akun <code>${escapeHtml(rawUser)}</code> tidak ditemukan.`, { parse_mode: "HTML" });
      }
      const user = userRes.rows[0];
      let isValid = false;
      try {
        if (user.password) {
          isValid = bcrypt.compareSync(rawPassword, user.password);
        }
      } catch (e) {
      }
      if (!isValid) {
        return ctx.reply("\u274C Password salah! Silakan coba lagi.");
      }
      await ensureTables();
      await db2.execute({
        sql: "UPDATE users SET telegram_id = ? WHERE id = ?",
        args: [telegramId, user.id]
      });
      await db2.execute({
        sql: "INSERT OR REPLACE INTO telegram_sessions (telegram_id, active_user_id) VALUES (?, ?)",
        args: [telegramId, user.id]
      });
      await db2.execute({
        sql: "INSERT OR IGNORE INTO telegram_accounts (telegram_id, user_id) VALUES (?, ?)",
        args: [telegramId, user.id]
      });
      await ctx.reply(`\u2705 <b>LOGIN BERHASIL!</b>
Selamat datang, <b>${user.username}</b>.`, { parse_mode: "HTML" });
    } catch (e) {
      console.error(e);
      await ctx.reply("Gagal memproses login.");
    }
  });
  const handleWebLink = async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {
    });
    const msg = `\u{1F310} <b>JURNALKU WEB DASHBOARD</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
Akses seluruh fitur jurnal trading profesional Anda langsung melalui web browser:

\u{1F517} <b>URL Dashboard:</b>
<a href="https://jalu-trading-jurnal.vercel.app/">https://jalu-trading-jurnal.vercel.app/</a>

\u2728 <b>Fitur Lengkap di Web:</b>
\u2022 \u{1F4CA} Quick Trade Lot Calculator (Standard, Cent, Neon)
\u2022 \u{1F4DC} Trade History Terperinci dengan Filter Sesi Pasar
\u2022 \u{1F5BC}\uFE0F Gallery Candlestick Before & After Grid (3-Col)
\u2022 \u{1F9EE} Lot Auto-Calculator & 10-Day MM Compounding
\u2022 \u{1F4F0} Kalender Berita Ekonomi Tier-1 XAUUSD (Live Timer)
\u2022 \u{1F4C8} Weekly Review & Matriks Konsistensi 30 Hari

<i>Seluruh data transaksi tersinkronisasi instan & realtime antara Bot Telegram & Web!</i>`;
    const webKeyboard = [
      [Markup.button.url("\u{1F680} Buka Web Dashboard Sekarang", "https://jalu-trading-jurnal.vercel.app/")],
      [Markup.button.callback("\u{1F4F1} Kembali ke Menu", "cmd_menu")]
    ];
    await sendOrEdit(ctx, msg, false, webKeyboard);
  };
  bot2.command(["web", "dashboard", "linkweb", "app"], handleWebLink);
  bot2.action("cmd_web", handleWebLink);
  const renderMenu = async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {
    });
    const telegramId = ctx.from?.id?.toString();
    const user = await getActiveUser(telegramId, ctx.from?.username);
    let msg = `\u{1F4F1} <b>CONTROL PANEL TRADING</b>
\u{1F310} <b>Web:</b> <a href="https://jalu-trading-jurnal.vercel.app/">jalu-trading-jurnal.vercel.app</a>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
`;
    if (user) {
      const s = await getUserEquityData(user.id, user);
      const isNano = user.currency === "NANO";
      const isCent = user.currency === "USC" || isNano;
      const typeLabel = isNano ? "Nano (1\xA2/lot)" : isCent ? "Cent (10\xA2/lot)" : "Standard ($10/lot)";
      const unitSym = isCent ? "\xA2" : user.currency === "IDR" ? "Rp " : "$";
      const targetGoal = user.target_balance ? Number(user.target_balance) : s.initialBal > 0 ? Math.round(s.initialBal * 1.2) : 10800;
      const goalPct = targetGoal > 0 ? Math.min(100, Math.max(0, s.currentEquity / targetGoal * 100)) : 0;
      const pBar = renderProgressBar(goalPct, 8);
      msg += `\u{1F464} Akun: <code>${user.username}</code> | Mode: <code>${user.current_mode || "live"}</code>
\u{1F3F7}\uFE0F Tipe Akun: <b>${typeLabel}</b> | WR: <b>${s.winRate}%</b>
\u{1F4B0} Equity: <b>${unitSym}${s.currentEquity.toFixed(2)}</b>
\u{1F3AF} Goal: <b>${pBar} ${goalPct.toFixed(1)}%</b> (${unitSym}${s.currentEquity.toFixed(0)} / ${unitSym}${targetGoal.toFixed(0)})

`;
    } else {
      msg += `\u26A0\uFE0F Akun belum terhubung. Klik tombol hubungkan akun di bawah.

`;
    }
    msg += `Pilih menu aksi cepat:`;
    const keyboard = Markup.inlineKeyboard([
      [Markup.button.callback("\u{1F4DD} Jurnal Baru", "cmd_start_journal"), Markup.button.callback("\u26A1 Tutup Trade (/closed)", "cmd_closed")],
      [Markup.button.callback("\u23F3 Trade Running", "cmd_running"), Markup.button.callback("\u{1F680} Jurnal Bulk", "cmd_bulk_prompt")],
      [Markup.button.callback("\u{1F4CA} Analytics (Harian/Weekly)", "cmd_analytic"), Markup.button.callback("\u{1F6E1}\uFE0F Atur DD (Drawdown)", "cmd_open_setdd")],
      [Markup.button.callback("\u{1F4CA} Hari Ini (Today)", "cmd_today"), Markup.button.callback("\u{1F4C8} 7 Hari (Weekly)", "cmd_weekly")],
      [Markup.button.callback("\u{1F4B0} Cek Saldo & Equity", "cmd_saldo"), Markup.button.callback("\u{1F3AF} Atur Target Goal", "cmd_setgoal")],
      [Markup.button.callback("\u{1F9EE} Kalkulator Lot", "cmd_lot"), Markup.button.callback("\u{1F6E1}\uFE0F Set Risiko %", "cmd_setrisk_menu")],
      [Markup.button.callback("\u{1F4F0} Berita Pasar (News)", "cmd_news"), Markup.button.callback("\u{1F3F7}\uFE0F Ganti Tipe Akun", "cmd_setaccount")],
      [Markup.button.callback("\u{1F4B5} Set Modal Awal", "cmd_setmodal"), Markup.button.callback("\u{1F465} Kelola Akun", "cmd_accounts")],
      [Markup.button.url("\u{1F310} Buka Web Dashboard", "https://jalu-trading-jurnal.vercel.app/"), Markup.button.callback("\u{1F4A1} Bantuan", "cmd_help")]
    ]);
    if (ctx.callbackQuery) {
      await ctx.editMessageText(msg, { parse_mode: "HTML", ...keyboard }).catch((err) => {
        if (!err?.message?.includes("not modified")) {
          return ctx.reply(msg, { parse_mode: "HTML", ...keyboard });
        }
      });
    } else {
      await ctx.reply(msg, { parse_mode: "HTML", ...keyboard });
    }
  };
  bot2.command("menu", renderMenu);
  bot2.action("cmd_menu", renderMenu);
  bot2.action("cmd_running", handleRunningTrades);
  const handleHelp = async (ctx) => {
    const helpMsg = `\u{1F4D6} <b>PANDUAN LENGKAP & DAFTAR COMMAND BOT</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501

\u{1F680} <b>1. PENCATATAN TRADE & JURNAL CEPAT</b>
\u2022 <code>/jurnal</code> \u2014 Wizard interaktif input trade langkah demi langkah (lengkap dengan Entry, SL, TP, & opsi Running)
\u2022 <code>/closed</code> \u2014 Tutup trade running interaktif 1/1 (Status, P/L, Chart After) atau cepat (cth: <code>/closed +120</code> atau <code>/closed -45</code>)
\u2022 <code>/running</code> \u2014 Lihat daftar trade aktif / pending order
\u2022 <code>/bulk</code> \u2014 Catat banyak trade sekaligus dalam 1 pesan
  <i>Contoh:</i>
  <code>/bulk
  XAUUSD BUY 0.05 +120 WIN Retest H1
  XAUUSD SELL 0.10 -40 LOSS False Break
  BUY 0.02 +30</code>
\u2022 <code>/quick [pair] [buy/sell] [lot] [pnl]</code> \u2014 Catat 1 trade cepat
  <i>Contoh:</i> <code>/quick XAUUSD BUY 0.10 +150 WIN Setup FVG</code>
\u2022 <code>/buy [pair] [lot] [pnl]</code> \u2014 Shortcut instan posisi BUY
  <i>Contoh:</i> <code>/buy XAUUSD 0.05 +80</code>
\u2022 <code>/sell [pair] [lot] [pnl]</code> \u2014 Shortcut instan posisi SELL
  <i>Contoh:</i> <code>/sell EURUSD 0.10 -40</code>
\u2022 <code>/undo</code> \u2014 Batalkan / hapus trade terakhir jika salah input

\u{1F3AF} <b>2. ANALYTICS & MONITORING PERFORMA</b>
\u2022 <code>/analytic</code> \u2014 Ringkasan performa <b>Harian vs Weekly</b> (tersinkron ke dropdown Web)
\u2022 <code>/setdd [persen]</code> \u2014 Atur batas toleransi <b>Drawdown (DD)</b> Harian & Weekly
\u2022 <code>/dd</code> \u2014 Cek status batas dan sisa buffer drawdown
\u2022 <code>/today</code> \u2014 Rekap statistik hari ini + <b>visual progress to goal</b>
\u2022 <code>/setgoal [jumlah]</code> \u2014 Atur target equity akun (cth: <code>/setgoal 20000</code>)
\u2022 <code>/weekly</code> \u2014 Evaluasi performa trading 7 hari terakhir
\u2022 <code>/saldo</code> \u2014 Cek saldo modal awal, equity & status drawdown

\u{1F9EE} <b>3. KALKULATOR & RISK MANAGEMENT</b>
\u2022 <code>/lot [pips]</code> \u2014 Hitung lot rekomendasi otomatis sesuai toleransi risiko
\u2022 <code>/setrisk [persen]</code> \u2014 Atur toleransi risiko per trade (cth: <code>/setrisk 1.5</code>)
\u2022 <code>/setaccount [nano/cent/standard]</code> \u2014 Ganti tipe akun:
   \u251C <b>Standard</b> ($10 per pip untuk 1.00 lot)
   \u251C <b>Cent</b> (10\xA2 per pip untuk 1.00 lot)
   \u2514 <b>Nano</b> (1\xA2 per pip untuk 1.00 lot)

\u{1F4B5} <b>4. MODAL & KEUANGAN</b>
\u2022 <code>/setmodal [jumlah]</code> \u2014 Setel modal awal akun (cth: <code>/setmodal 10000</code>)
\u2022 <code>/deposit [jumlah]</code> \u2014 Catat penambahan deposit saldo
\u2022 <code>/wd [jumlah]</code> \u2014 Catat penarikan keuntungan (withdrawal)

\u{1F4F0} <b>5. INFORMASI & MULTI-AKUN</b>
\u2022 <code>/web</code> \u2014 Link akses Web Dashboard (<a href="https://jalu-trading-jurnal.vercel.app/">jalu-trading-jurnal.vercel.app</a>)
\u2022 <code>/news</code> \u2014 Kalender berita ekonomi Forex & rilis High-Impact XAUUSD
\u2022 <code>/menu</code> \u2014 Buka Control Panel tombol navigasi utama
\u2022 <code>/accounts</code> \u2014 Daftar akun trading yang terhubung
\u2022 <code>/switch [username]</code> \u2014 Ganti akun aktif yang digunakan
\u2022 <code>/link [username]</code> \u2014 Hubungkan akun Telegram ke web
\u2022 <code>/login [user] [pass]</code> \u2014 Login akun resmi via Telegram

\u26A0\uFE0F <b>6. RESET & PEMBERSIHAN DATA</b>
\u2022 <code>/reset</code> \u2014 Hapus bersih seluruh data akun (trade & saldo) dengan konfirmasi keamanan

\u{1F4F8} <b>7. SCREENSHOT & CHART ENTRY</b>
\u2022 Kirim foto chart + caption: <code>XAUUSD BUY 0.10 +150 WIN Setup Retest</code>
\u2022 Atau kirim foto chart saja, lalu tekan tombol <i>[Catat Jurnal dengan Foto Ini]</i>`;
    await sendOrEdit(ctx, helpMsg, true);
  };
  bot2.command(["help", "bantuan"], handleHelp);
  bot2.action("cmd_help", handleHelp);
  const parseCSVLine = (line) => {
    const arr = [];
    let current = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"') {
        inQuotes = !inQuotes;
      } else if (char === "," && !inQuotes) {
        arr.push(current.trim());
        current = "";
      } else {
        current += char;
      }
    }
    arr.push(current.trim());
    return arr.map((str) => str.replace(/^"|"$/g, "").trim());
  };
  bot2.on(message("text"), async (ctx) => {
    try {
      const text = (ctx.message.text || "").trim();
      const telegramId = ctx.from?.id?.toString();
      if (telegramId && journalSessions.has(telegramId)) {
        const session = journalSessions.get(telegramId);
        if (session.step === "lot") {
          const lot = parseFloat(text);
          if (isNaN(lot) || lot <= 0) {
            return ctx.reply("Ketik angka lot yang valid (cth: <code>0.05</code>):", { parse_mode: "HTML" });
          }
          session.lot = lot;
          session.step = "entry";
          session.timestamp = Date.now();
          const skipKeyboard = [
            [Markup.button.callback("\u23E9 Lewati Entry Price", "js_skip_entry")],
            [Markup.button.callback("\u274C Batalkan", "cmd_cancel_journal")]
          ];
          return ctx.reply(
            `Lot: <b>${lot}</b>
Ketik harga <b>Entry</b> Anda di chat (cth: <code>2650.50</code>) atau klik Lewati:`,
            { parse_mode: "HTML", reply_markup: { inline_keyboard: skipKeyboard } }
          );
        }
        if (session.step === "entry") {
          if (text !== "-") {
            const entryVal = parseFloat(text);
            if (!isNaN(entryVal)) session.entry = entryVal;
          }
          return promptSlStep(ctx, session);
        }
        if (session.step === "sl") {
          if (text !== "-") {
            const slVal = parseFloat(text);
            if (!isNaN(slVal)) session.sl = slVal;
          }
          return promptTpStep(ctx, session);
        }
        if (session.step === "tp") {
          if (text !== "-") {
            const tpVal = parseFloat(text);
            if (!isNaN(tpVal)) session.tp = tpVal;
          }
          return promptOpenTimeStep(ctx, session);
        }
        if (session.step === "open_time") {
          const sess = getWibTimeAndSession(text);
          session.trade_time = sess.timeStr;
          session.session = sess.sessionName;
          return promptOpenNotesStep(ctx, session);
        }
        if (session.step === "notes") {
          session.notes = text;
          return promptPositionStatusStep(ctx, session);
        }
        if (session.step === "image_before_running") {
          if (text.startsWith("http://") || text.startsWith("https://") || text.includes("tradingview.com")) {
            session.image_before = normalizeTradingViewUrl(text);
          }
          return saveRunningTrade(ctx, telegramId, session);
        }
        if (session.step === "pnl") {
          let pnlVal = parseFloat(text.replace("$", "").trim());
          if (isNaN(pnlVal)) {
            return ctx.reply("Ketik nominal P/L angka yang valid (cth: <code>150</code> atau <code>-45</code>):", { parse_mode: "HTML" });
          }
          if (session.result === "LOSS" && pnlVal > 0) pnlVal = -pnlVal;
          if (session.result === "WIN" && pnlVal < 0) pnlVal = Math.abs(pnlVal);
          session.pnl = pnlVal;
          return promptCloseTimeStep(ctx, session);
        }
        if (session.step === "close_time") {
          const sess = getWibTimeAndSession(text);
          session.close_time = sess.timeStr;
          return promptCloseNotesStep(ctx, session);
        }
        if (session.step === "close_notes") {
          session.close_notes = text;
          return promptBeforeImageStep(ctx, session);
        }
        if (session.step === "image_before") {
          if (text.startsWith("http://") || text.startsWith("https://") || text.includes("tradingview.com")) {
            session.image_before = normalizeTradingViewUrl(text);
          }
          return promptAfterImageStep(ctx, session);
        }
        if (session.step === "image_after") {
          if (text.startsWith("http://") || text.startsWith("https://") || text.includes("tradingview.com")) {
            session.image_after = normalizeTradingViewUrl(text);
          }
          return completeInteractiveJournal(ctx, telegramId, session);
        }
      }
      if (telegramId && closeSessions.has(telegramId)) {
        const cs = closeSessions.get(telegramId);
        if (cs.step === "pnl") {
          let pnlVal = parseFloat(text.replace("$", "").replace("+", "").trim());
          if (isNaN(pnlVal)) {
            return ctx.reply("Ketik nominal P/L angka yang valid (cth: <code>125</code> atau <code>-45</code>):", { parse_mode: "HTML" });
          }
          if (cs.result === "LOSS" && pnlVal > 0) pnlVal = -pnlVal;
          if (cs.result === "WIN" && pnlVal < 0) pnlVal = Math.abs(pnlVal);
          if (cs.result === "BE") pnlVal = 0;
          cs.pnl = pnlVal;
          return promptCloseTimeForClose(ctx, cs);
        }
        if (cs.step === "close_time") {
          const sess = getWibTimeAndSession(text);
          cs.close_time = sess.timeStr;
          return promptCloseNotesForClose(ctx, cs);
        }
        if (cs.step === "close_notes") {
          cs.close_notes = text;
          return promptCloseAfterImage(ctx, cs);
        }
        if (cs.step === "image_after") {
          if (text.startsWith("http://") || text.startsWith("https://") || text.includes("tradingview.com")) {
            cs.image_after = normalizeTradingViewUrl(text);
          } else {
            if (!cs.close_notes) cs.close_notes = text;
          }
          const user2 = await getActiveUser(telegramId, ctx.from?.username);
          const tradeRes = await db2.execute({ sql: "SELECT * FROM trades WHERE id = ?", args: [cs.tradeId] });
          const originalTrade = tradeRes.rows[0] || cs;
          return executeTradeClose(ctx, user2, originalTrade, cs.result || "WIN", cs.pnl || 0, cs.image_after, cs.close_notes, cs.close_time);
        }
      }
      if (text.startsWith("/")) {
        return ctx.reply(
          `\u26A0\uFE0F Perintah tidak dikenali.
Ketik <code>/menu</code> untuk membuka Control Panel atau <code>/help</code> untuk panduan lengkap.`,
          { parse_mode: "HTML" }
        );
      }
      if (text.includes("\n")) {
        const splitLines = text.split("\n").map((l) => l.trim()).filter(Boolean);
        if (splitLines.length > 1) {
          const validTradesCount = splitLines.filter((l) => parseBulkTradeLine(l) !== null).length;
          if (validTradesCount >= 2) {
            ctx.message.text = `/bulk
${text}`;
            return handleBulkTrades(ctx);
          }
        }
      } else if (text.includes("|") && parseBulkTradeLine(text) !== null) {
        ctx.message.text = `/bulk
${text}`;
        return handleBulkTrades(ctx);
      }
      if (text.includes(",")) {
        const parts = parseCSVLine(text);
        if (parts.length >= 11 && ["BUY", "SELL"].includes(parts[3]?.toUpperCase())) {
          const user2 = await getActiveUser(telegramId, ctx.from?.username);
          if (!user2) return sendUnlinkedPrompt(ctx);
          const [dateStr, timeStr, pair, type, setup, entry, sl, tp, lot, status, pnl, emosi, ...notesArr] = parts;
          const notes = notesArr.join(", ");
          const actualUserId = user2.id;
          const mode = user2.current_mode || "live";
          const realizedPl = parseFloat(pnl) || 0;
          const entryPrice = parseFloat(entry) || 0;
          const slPrice = parseFloat(sl) || 0;
          const tpPrice = parseFloat(tp) || 0;
          const lotSize = parseFloat(lot) || 0.01;
          const isWin = status.toUpperCase() === "WIN";
          let created_at = (/* @__PURE__ */ new Date()).toISOString();
          try {
            const parsedDate = /* @__PURE__ */ new Date(`${dateStr} ${timeStr}`);
            if (!isNaN(parsedDate.getTime())) created_at = parsedDate.toISOString();
          } catch (e) {
          }
          await db2.execute({
            sql: `INSERT INTO trades (
              user_id, pair, direction, setup_name, entry_price, sl, tp, 
              account_balance, position_size, result, realized_pl, 
              anxiety_level, notes, run_mode, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            args: [
              actualUserId,
              pair.toUpperCase(),
              type.toUpperCase(),
              setup,
              entryPrice,
              slPrice,
              tpPrice,
              0,
              lotSize,
              status.toUpperCase(),
              realizedPl,
              2,
              notes,
              mode,
              created_at
            ]
          });
          const s = await getUserEquityData(actualUserId, user2);
          const pipsGained = calculatePips(pair, entryPrice, tpPrice, realizedPl, lotSize, isWin, user2?.currency === "NANO");
          const sign = realizedPl >= 0 ? "+" : "";
          let msg = `\u{1F4CA} <b>[TRADE CSV RECORDED]</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F464} Akun: <code>${user2.username}</code> (${mode})
\u{1F4C8} Pair: ${pair.toUpperCase()} (${type.toUpperCase()})
\u{1F4B5} P/L: <b>${sign}$${realizedPl.toFixed(2)}</b> (${status.toUpperCase()})
\u{1F4CF} Pips: <b>${pipsGained} Pips</b>
\u26A1 Equity Baru: <b>$${s.currentEquity.toFixed(2)}</b>`;
          return ctx.reply(msg, { parse_mode: "HTML" });
        }
      }
      const upper = text.toUpperCase();
      if ((upper.startsWith("BUY ") || upper.startsWith("SELL ")) && (upper.includes("+") || upper.includes("-") || upper.includes("WIN") || upper.includes("LOSS"))) {
        ctx.message.text = `/quick ${text}`;
        return handleQuickTrade(ctx);
      }
      const user = await getActiveUser(telegramId, ctx.from?.username);
      let replyMsg = `\u{1F44B} Halo ${escapeHtml(ctx.from?.first_name || "Trader")}!

Ada yang bisa dibantu?
\u2022 Untuk mencatat trade: ketik <code>/jurnal</code> atau <code>/quick</code>
\u2022 Untuk mengecek saldo: ketik <code>/saldo</code>
\u2022 Untuk Control Panel utama: ketik <code>/menu</code>`;
      const helperKeyboard = [
        [Markup.button.callback("\u{1F4DD} Jurnal Trade Cepat", "cmd_start_journal"), Markup.button.callback("\u{1F4B0} Cek Saldo", "cmd_saldo")],
        [Markup.button.callback("\u{1F4F1} Buka Control Panel", "cmd_menu")]
      ];
      await ctx.reply(replyMsg, {
        parse_mode: "HTML",
        reply_markup: { inline_keyboard: helperKeyboard }
      });
    } catch (e) {
      console.error("Text message handling error:", e);
      await ctx.reply("\u26A0\uFE0F Terjadi kendala saat memproses pesan.");
    }
  });
  bot2.on(message("photo"), async (ctx) => {
    try {
      const caption = ctx.message.caption;
      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (!user) return sendUnlinkedPrompt(ctx);
      const actualUserId = user.id;
      const mode = user.current_mode || "backtest";
      const fileId = ctx.message.photo[ctx.message.photo.length - 1].file_id;
      const fileLink = await ctx.telegram.getFileLink(fileId);
      const base64Img = await getTelegramImageBase64(fileLink.href);
      if (telegramId && journalSessions.has(telegramId)) {
        const session = journalSessions.get(telegramId);
        if (session.step === "image_before_running") {
          session.image_before = base64Img;
          await saveRunningTrade(ctx, telegramId, session);
          return;
        }
        if (session.step === "image_before") {
          session.image_before = base64Img;
          await promptAfterImageStep(ctx, session);
          return;
        }
        if (session.step === "image_after") {
          session.image_after = base64Img;
          await completeInteractiveJournal(ctx, telegramId, session);
          return;
        }
      }
      if (telegramId && closeSessions.has(telegramId)) {
        const cs = closeSessions.get(telegramId);
        if (cs.step === "image_after") {
          cs.image_after = base64Img;
          const tradeRes = await db2.execute({ sql: "SELECT * FROM trades WHERE id = ?", args: [cs.tradeId] });
          const originalTrade = tradeRes.rows[0] || cs;
          await executeTradeClose(ctx, user, originalTrade, cs.result || "WIN", cs.pnl || 0, cs.image_after, cs.close_notes, cs.close_time);
          return;
        }
      }
      if (!caption) {
        pendingPhotos.set(telegramId, { image: base64Img, timestamp: Date.now() });
        const photoMsg = `\u{1F4F8} <b>FOTO SCREENSHOT DITERIMA!</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F464} Akun: <code>${user.username}</code>

Pilih cara mencatat trade untuk screenshot ini:

1. <b>Jurnal Interaktif:</b> Klik tombol di bawah untuk mengisi pair, lot, P/L langkah demi langkah (gambar otomatis terpasang).

2. <b>Shortcut Caption:</b> Kirim ulang foto dengan caption 1 baris, contoh:
   \u2022 <code>XAUUSD BUY 0.10 +150 WIN Setup Retest</code>
   \u2022 <code>/buy XAUUSD 0.05 +80</code>`;
        const photoKeyboard = [
          [Markup.button.callback("\u{1F4DD} Catat Jurnal dengan Foto Ini", "cmd_journal_with_saved_photo")],
          [Markup.button.callback("\u274C Abaikan Foto", "cmd_cancel_saved_photo")]
        ];
        return ctx.reply(photoMsg, {
          parse_mode: "HTML",
          reply_markup: { inline_keyboard: photoKeyboard }
        });
      }
      let cleanCaption = caption.trim();
      let forcedDir = void 0;
      if (cleanCaption.toLowerCase().startsWith("/buy")) forcedDir = "BUY";
      if (cleanCaption.toLowerCase().startsWith("/sell")) forcedDir = "SELL";
      if (cleanCaption.startsWith("/")) {
        cleanCaption = cleanCaption.replace(/^\/[a-zA-Z0-9_]+\s*/, "");
      }
      const tradeData = parseTradeData(cleanCaption);
      let pair = tradeData?.pair || "XAUUSD";
      let direction = forcedDir || (tradeData?.direction?.toUpperCase() === "SELL" ? "SELL" : "BUY");
      let lot = tradeData?.size || 0.01;
      let entry = tradeData?.entry || 0;
      let sl = tradeData?.sl || 0;
      let tp = tradeData?.tp || 0;
      let result = tradeData?.result || "WIN";
      let pnl = tradeData?.pl || 0;
      let notes = tradeData?.notes || "Telegram Photo Log";
      if (!tradeData) {
        const tokens = cleanCaption.split(/\s+/);
        const notesArr = [];
        for (let i = 0; i < tokens.length; i++) {
          const t = tokens[i].toUpperCase();
          if (t === "BUY" || t === "LONG") {
            direction = "BUY";
            continue;
          }
          if (t === "SELL" || t === "SHORT") {
            direction = "SELL";
            continue;
          }
          if (t === "WIN" || t === "PROFIT") {
            result = "WIN";
            continue;
          }
          if (t === "LOSS" || t === "RUGI" || t === "MC") {
            result = "LOSS";
            continue;
          }
          if (t === "BE" || t === "BREAKEVEN") {
            result = "BE";
            pnl = 0;
            continue;
          }
          if (t === "RUNNING" || t === "OPEN" || t === "PENDING") {
            result = "Pending";
            pnl = 0;
            continue;
          }
          if (tokens[i].toLowerCase().startsWith("sl=")) {
            sl = parseFloat(tokens[i].slice(3)) || 0;
            continue;
          }
          if (tokens[i].toLowerCase().startsWith("tp=")) {
            tp = parseFloat(tokens[i].slice(3)) || 0;
            continue;
          }
          if (tokens[i].toLowerCase().startsWith("entry=")) {
            entry = parseFloat(tokens[i].slice(6)) || 0;
            continue;
          }
          if (/^[+-]\d+(\.\d+)?$/.test(tokens[i])) {
            pnl = parseFloat(tokens[i]);
            if (pnl < 0) result = "LOSS";
            else if (pnl > 0 && result !== "Pending") result = "WIN";
            continue;
          }
          if (/^[A-Z]{6}$/.test(t) || t === "GOLD" || t === "BTC" || t === "ETH" || t === "US30" || t === "NAS100") {
            pair = t === "GOLD" ? "XAUUSD" : t === "BTC" ? "BTCUSD" : t;
            continue;
          }
          const num = parseFloat(tokens[i]);
          if (!isNaN(num)) {
            if (num > 0 && num <= 100 && tokens[i].includes(".") && lot === 0.01) {
              lot = num;
              continue;
            }
            if (entry === 0 && num > 100) {
              entry = num;
              continue;
            }
            if (pnl === 0) {
              pnl = num;
              if (pnl < 0) result = "LOSS";
              continue;
            }
          }
          notesArr.push(tokens[i]);
        }
        if (notesArr.length > 0) notes = notesArr.join(" ");
      }
      if (pnl > 0 && result !== "Pending") result = "WIN";
      if (pnl < 0) result = "LOSS";
      const isWin = result.toUpperCase() === "WIN";
      const pips = calculatePips(pair, entry, tp, pnl, lot, isWin, user?.currency === "NANO");
      const sess = getWibTimeAndSession();
      const ins = await db2.execute({
        sql: `INSERT INTO trades (
          user_id, pair, direction, setup_name, entry_price, sl, tp, 
          account_balance, position_size, result, realized_pl, pips,
          image, image_url, has_image, anxiety_level, notes, run_mode,
          session, trade_time, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 2, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
        args: [
          actualUserId,
          pair,
          direction,
          notes || "Screenshot Journal",
          entry,
          sl,
          tp,
          0,
          lot,
          result,
          pnl,
          pips,
          base64Img,
          base64Img,
          notes,
          mode,
          sess.sessionName,
          sess.timeStr
        ]
      });
      const tradeId = ins.lastInsertRowid;
      const s = await getUserEquityData(actualUserId, user);
      const signPL = pnl >= 0 ? "+" : "";
      const signPips = pips >= 0 ? "+" : "";
      const msg = `\u{1F4F8} <b>[TRADE & SCREENSHOT TERSIMPAN]</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F194} <b>ID:</b> #${tradeId} | \u{1F464} <b>Akun:</b> <code>${user.username}</code> (${mode})
\u{1F4C8} <b>Pair:</b> <b>${pair}</b> (${direction === "BUY" ? "\u{1F7E2} BUY" : "\u{1F534} SELL"})
\u{1F4E6} <b>Lot:</b> ${lot}
` + (entry > 0 ? `\u{1F3AF} <b>Entry:</b> ${entry}
` : "") + (sl > 0 ? `\u{1F6D1} <b>SL:</b> ${sl} | \u{1F3AF} <b>TP:</b> ${tp}
` : "") + `\u{1F552} <b>Waktu:</b> <b>${sess.timeStr} WIB</b> (${sess.sessionDisplay})
\u{1F3C6} <b>Status:</b> <b>${result}</b>
\u{1F4B5} <b>Realized P/L:</b> <b>${signPL}$${pnl.toFixed(2)}</b>
\u{1F4CF} <b>Pips:</b> <b>${signPips}${pips} Pips</b>
\u{1F3AF} <b>Setup:</b> ${notes || "Screenshot Journal"}
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u26A1 <b>Equity Terkini:</b> <b>$${s.currentEquity.toFixed(2)}</b>
\u2705 <b>Screenshot:</b> Terlampir & tersinkronisasi ke Dashboard Web!`;
      const doneKeyboard = [
        [Markup.button.callback("\u{1F4DD} Jurnal Lagi", "cmd_start_journal"), Markup.button.callback("\u{1F4B0} Cek Saldo", "cmd_saldo")],
        [Markup.button.callback("\u21A9\uFE0F Hapus Trade Ini", "cmd_undo"), Markup.button.callback("\u{1F4F1} Menu Utama", "cmd_menu")]
      ];
      await ctx.reply(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: doneKeyboard } });
    } catch (e) {
      console.error("Photo journal error:", e);
      await ctx.reply("\u274C Terjadi kesalahan saat memproses foto.");
    }
  });
  bot2.action("cmd_journal_with_saved_photo", async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {
    });
    const telegramId = ctx.from?.id?.toString();
    const user = await getActiveUser(telegramId, ctx.from?.username);
    if (!user) return sendUnlinkedPrompt(ctx);
    const saved = pendingPhotos.get(telegramId);
    pendingPhotos.delete(telegramId);
    journalSessions.set(telegramId, {
      pair: "XAUUSD",
      setup: "Setup Pribadi",
      step: "direction",
      image_before: saved?.image,
      timestamp: Date.now()
    });
    const msg = `\u{1F4DD} <b>JURNAL TRADE XAUUSD (Langkah 1/7 - Arah Posisi)</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F464} Akun: <code>${user.username}</code>
\u{1F4C8} Pair: <b>XAUUSD (Gold)</b> <i>(Otomatis)</i>
\u{1F3AF} Setup: <b>Setup Pribadi</b> <i>(Otomatis)</i>
\u{1F4F8} <i>Screenshot Chart BEFORE berhasil dipasang!</i>

Pilih arah posisi trade Anda:`;
    const dirKeyboard = [
      [Markup.button.callback("\u{1F7E2} BUY (Long)", "jd_BUY"), Markup.button.callback("\u{1F534} SELL (Short)", "jd_SELL")],
      [Markup.button.callback("\u274C Batalkan Jurnal", "cmd_cancel_journal")]
    ];
    if (ctx.callbackQuery) {
      await ctx.editMessageText(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: dirKeyboard } }).catch(() => ctx.reply(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: dirKeyboard } }));
    } else {
      await ctx.reply(msg, { parse_mode: "HTML", reply_markup: { inline_keyboard: dirKeyboard } });
    }
  });
  bot2.action("cmd_cancel_saved_photo", async (ctx) => {
    const telegramId = ctx.from?.id?.toString();
    if (telegramId) pendingPhotos.delete(telegramId);
    await ctx.editMessageText("\u274C Foto diabaikan.", {
      reply_markup: { inline_keyboard: [[Markup.button.callback("\u{1F4F1} Buka Menu", "cmd_menu")]] }
    }).catch(() => ctx.reply("Foto diabaikan."));
  });
  return bot2;
}

// server.ts
dotenv.config({ override: true });
var JWT_SECRET = process.env.JWT_SECRET || "trading_journal_super_secret_key_123";
var app = express();
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  res.header("Access-Control-Allow-Headers", "Origin, X-Requested-With, Content-Type, Accept, Authorization, x-api-key");
  if (req.method === "OPTIONS") {
    return res.sendStatus(200);
  }
  next();
});
var portArgIndex = process.argv.indexOf("--port");
var argPort = portArgIndex !== -1 && process.argv[portArgIndex + 1] ? Number(process.argv[portArgIndex + 1]) : null;
var PORT = Number(process.env.PORT) || argPort || 3e3;
process.on("uncaughtException", (err) => {
  console.error("Process Uncaught Exception:", err);
});
process.on("unhandledRejection", (reason) => {
  console.error("Process Unhandled Rejection:", reason);
});
app.get("/api/health", (req, res) => res.json({ status: "ok" }));
app.get("/ping", (req, res) => res.status(200).send("OK"));
app.use((req, res, next) => {
  if (typeof req.body === "string") {
    try {
      req.body = JSON.parse(req.body);
    } catch (e) {
    }
    req._body = true;
  } else if (Buffer.isBuffer(req.body)) {
    try {
      req.body = JSON.parse(req.body.toString("utf8"));
    } catch (e) {
    }
    req._body = true;
  } else if (req.body !== void 0 && req.body !== null && typeof req.body === "object") {
    req._body = true;
  }
  next();
});
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ limit: "50mb", extended: true }));
app.use(cookieParser());
var dbUrl = process.env.TURSO_DATABASE_URL || process.env.TURSO_URL || "https://jurnal-tryout-lancarkoreaa.aws-ap-northeast-1.turso.io";
if (dbUrl.startsWith("libsql://")) {
  dbUrl = dbUrl.replace("libsql://", "https://");
}
var dbAuthToken = process.env.TURSO_AUTH_TOKEN || "eyJhbGciOiJFZERTQSIsInR5cCI6IkpXVCJ9.eyJhIjoicnciLCJpYXQiOjE3NzcyMDMwMDksImlkIjoiMDE5ZDM4MmItZjAwMS03MjlhLTliZjctODQzMGE5NjNjZGY2IiwicmlkIjoiYzRlYzU4MzctOGNhOC00NzBiLTliM2UtYjIwNDkwMDAzNmVhIn0.Ir8xBR4mR7fYLnj6HbSzsHptQjAbfygNHzY6rIRVd3t1qMa7Ktn7dXOklnNDwWg-_nom1XinUpauQRGkciWeAQ";
var dbConfig = { url: dbUrl };
if (dbUrl.startsWith("libsql://") || dbUrl.startsWith("https://")) {
  dbConfig.authToken = dbAuthToken;
}
var db = createClient(dbConfig);
var bot = initTelegramBot(db);
app.get("/api/telegram/status", async (req, res) => {
  await ensureTelegramBotReady();
  let webhookInfo = null;
  if (bot) {
    try {
      webhookInfo = await bot.telegram.getWebhookInfo();
    } catch (err) {
      webhookInfo = { error: err?.message };
    }
  }
  const host = req.get("host") || "";
  const proto = req.headers["x-forwarded-proto"] || (host.includes("localhost") ? "http" : "https");
  const detectedUrl = host ? `${proto}://${host}/api/webhook` : null;
  res.json({
    ...botStatus,
    webhookInfo,
    detectedUrl,
    isVercel: !!(process.env.VERCEL || process.env.NOW_REGION)
  });
});
app.get("/api/telegram/webhook-info", async (req, res) => {
  if (!bot) return res.status(400).json({ error: "Bot not configured" });
  await ensureTelegramBotReady();
  try {
    const info = await bot.telegram.getWebhookInfo();
    res.json({ success: true, info });
  } catch (err) {
    res.status(500).json({ error: err?.message || "Failed to get webhook info" });
  }
});
app.all("/api/telegram/set-webhook", async (req, res) => {
  if (!bot) return res.status(400).json({ error: "Bot not configured" });
  await ensureTelegramBotReady();
  try {
    let targetUrl = req.query.url || req.body && req.body.url;
    if (!targetUrl) {
      const host = req.get("host") || "";
      const proto = req.headers["x-forwarded-proto"] || (host.includes("localhost") ? "http" : "https");
      targetUrl = `${proto}://${host}/api/webhook`;
    }
    if (targetUrl.startsWith("http://") && !targetUrl.includes("localhost")) {
      targetUrl = targetUrl.replace("http://", "https://");
    }
    await bot.telegram.setWebhook(targetUrl, {
      allowed_updates: ["message", "callback_query"]
    });
    const info = await bot.telegram.getWebhookInfo();
    res.json({ success: true, message: `Webhook set to ${targetUrl}`, info });
  } catch (err) {
    console.error("Failed to set Telegram webhook:", err);
    res.status(500).json({ error: err?.message || "Failed to set webhook" });
  }
});
app.all("/api/telegram/delete-webhook", async (req, res) => {
  if (!bot) return res.status(400).json({ error: "Bot not configured" });
  await ensureTelegramBotReady();
  try {
    await bot.telegram.deleteWebhook({ drop_pending_updates: false });
    res.json({ success: true, message: "Webhook deleted successfully" });
  } catch (err) {
    res.status(500).json({ error: err?.message || "Failed to delete webhook" });
  }
});
var webhookAutoCheckDone = false;
app.use((req, res, next) => {
  if ((process.env.VERCEL || process.env.NOW_REGION) && bot && !webhookAutoCheckDone && req.headers.host && !req.headers.host.includes("localhost")) {
    webhookAutoCheckDone = true;
    (async () => {
      try {
        await ensureTelegramBotReady();
        const info = await bot.telegram.getWebhookInfo();
        const expectedUrl = `https://${req.headers.host}/api/webhook`;
        if (info.url !== expectedUrl) {
          await bot.telegram.setWebhook(expectedUrl, { allowed_updates: ["message", "callback_query"] });
          console.log(`\u26A1 Auto-synchronized Telegram Webhook to ${expectedUrl}`);
        }
      } catch (err) {
        console.warn("Auto webhook sync notice:", err?.message || err);
      }
    })();
  }
  next();
});
if (bot) {
  app.post(["/api/webhook", "/api/telegram/webhook"], async (req, res) => {
    try {
      await ensureTelegramBotReady();
      let update = req.body;
      if (typeof update === "string") {
        try {
          update = JSON.parse(update);
        } catch {
        }
      }
      if (update && typeof update === "object" && update.update_id !== void 0) {
        await bot.handleUpdate(update);
      }
      if (!res.headersSent) {
        res.status(200).send("OK");
      }
    } catch (e) {
      console.warn("Telegram webhook callback error:", e?.message || e);
      if (!res.headersSent) {
        res.status(200).send("OK");
      }
    }
  });
  app.get(["/api/webhook", "/api/telegram/webhook"], async (req, res) => {
    await ensureTelegramBotReady();
    res.json({
      status: "active",
      bot: botStatus.username ? `@${botStatus.username}` : "configured",
      message: "Telegram webhook endpoint is ready and operational."
    });
  });
} else {
  app.all(["/api/webhook", "/api/telegram/webhook"], (req, res) => res.status(200).send("Bot not configured"));
}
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
    } catch (_) {
    }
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
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE trades ADD COLUMN session TEXT DEFAULT NULL");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE trades ADD COLUMN trade_time TEXT DEFAULT NULL");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE trades ADD COLUMN image_before TEXT DEFAULT NULL");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE trades ADD COLUMN image_after TEXT DEFAULT NULL");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE trades ADD COLUMN close_time TEXT DEFAULT NULL");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE trades ADD COLUMN commission REAL DEFAULT 0");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE trades ADD COLUMN swap REAL DEFAULT 0");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE trades ADD COLUMN fee REAL DEFAULT 0");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE trades ADD COLUMN reason TEXT DEFAULT NULL");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE trades ADD COLUMN tv_before TEXT DEFAULT NULL");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE trades ADD COLUMN tv_after TEXT DEFAULT NULL");
    } catch (e) {
    }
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
    try {
      await db.execute("ALTER TABLE users ADD COLUMN coins INTEGER DEFAULT 250");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE users ADD COLUMN active_character_id TEXT DEFAULT 'jinwoo_e'");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE users ADD COLUMN telegram_tag TEXT DEFAULT NULL");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE users ADD COLUMN target_balance REAL DEFAULT 10800");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE users ADD COLUMN analytics_timeframe TEXT DEFAULT 'weekly'");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE users ADD COLUMN weekly_dd REAL DEFAULT 10.0");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE users ADD COLUMN api_key TEXT DEFAULT NULL");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE users ADD COLUMN be_tolerance REAL DEFAULT 1.0");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE users ADD COLUMN theme_preference TEXT DEFAULT 'dark'");
    } catch (e) {
    }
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
    try {
      await db.execute("ALTER TABLE backtest_sessions ADD COLUMN strategy_name TEXT DEFAULT 'Breakout Retest'");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE backtest_sessions ADD COLUMN strategy TEXT DEFAULT 'Breakout Retest'");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE backtest_sessions ADD COLUMN market_bias TEXT DEFAULT 'Bullish'");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE backtest_sessions ADD COLUMN setup_type TEXT DEFAULT 'Trend Continuation'");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE backtest_sessions ADD COLUMN market_context TEXT");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE backtest_sessions ADD COLUMN detailed_evaluation TEXT");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE backtest_sessions ADD COLUMN strategy_eval TEXT");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE backtest_sessions ADD COLUMN mistakes_learning TEXT");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE backtest_sessions ADD COLUMN mistakes_notes TEXT");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE backtest_sessions ADD COLUMN initial_notes TEXT");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE backtest_sessions ADD COLUMN notes TEXT");
    } catch (e) {
    }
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
    try {
      await db.execute("ALTER TABLE backtest_attachments ADD COLUMN user_id INTEGER DEFAULT 1");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE backtest_attachments ADD COLUMN image_url TEXT");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE backtest_attachments ADD COLUMN image_data TEXT");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE backtest_attachments ADD COLUMN caption TEXT");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE backtest_attachments ADD COLUMN description TEXT");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE backtest_attachments ADD COLUMN sort_order INTEGER DEFAULT 0");
    } catch (e) {
    }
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
    try {
      await db.execute("ALTER TABLE backtest_setups ADD COLUMN user_id INTEGER DEFAULT 1");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE backtest_setups ADD COLUMN setup_title TEXT");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE backtest_setups ADD COLUMN strategy TEXT");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE backtest_setups ADD COLUMN setup_type TEXT");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE backtest_setups ADD COLUMN sl_price REAL");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE backtest_setups ADD COLUMN stop_loss REAL");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE backtest_setups ADD COLUMN tp_price REAL");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE backtest_setups ADD COLUMN take_profit REAL");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE backtest_setups ADD COLUMN risk_reward_ratio REAL");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE backtest_setups ADD COLUMN risk_reward REAL");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE backtest_setups ADD COLUMN validity TEXT DEFAULT 'Valid'");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE backtest_setups ADD COLUMN setup_validity TEXT DEFAULT 'Valid Setup'");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE backtest_setups ADD COLUMN outcome TEXT DEFAULT 'Hypothetical Win'");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE backtest_setups ADD COLUMN hypothetical_outcome TEXT DEFAULT 'Hypothetical Win'");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE backtest_setups ADD COLUMN hypothetical_pl REAL DEFAULT 0");
    } catch (e) {
    }
    try {
      await db.execute("ALTER TABLE backtest_setups ADD COLUMN hypothetical_pips REAL DEFAULT 0");
    } catch (e) {
    }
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
    await db.execute("UPDATE users SET role = 'admin' WHERE username = 'singga'");
    const aurelCheck = await db.execute("SELECT id FROM users WHERE username = 'aurel'");
    if (aurelCheck.rows.length === 0) {
      const hash = bcrypt2.hashSync("aurel22", 10);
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
var authMiddleware = (req, res, next) => {
  let token = req.cookies?.token;
  if (!token && req.headers?.authorization) {
    const authHeader = req.headers.authorization;
    if (authHeader.startsWith("Bearer ")) {
      token = authHeader.substring(7).trim();
    } else {
      token = authHeader.trim();
    }
  }
  if (!token) {
    return res.status(401).json({ error: "Unauthorized: Sesi tidak valid atau telah berakhir" });
  }
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ error: "Unauthorized: Token kedaluwarsa atau tidak valid" });
  }
};
var adminMiddleware = (req, res, next) => {
  if (req.user?.role !== "admin") {
    return res.status(403).json({ error: "Forbidden: Akses hanya untuk administrator" });
  }
  next();
};
app.get("/api/auth/invite-hint", (req, res) => {
  res.status(403).json({ error: "Kode khusus pendaftaran hanya diterbitkan oleh Admin di Akun Admin." });
});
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
    const codeRow = codeCheck.rows[0];
    if (codeRow.is_used) {
      return res.status(400).json({
        error: `Kode khusus "${cleanInvite}" sudah pernah digunakan. Setiap kode hanya berlaku untuk 1 akun. Silakan hubungi Admin.`
      });
    }
    const hash = bcrypt2.hashSync(cleanPassword, 10);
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
    await db.execute({
      sql: "UPDATE invite_codes SET is_used = 1, used_by = ? WHERE UPPER(code) = ?",
      args: [cleanUsername, cleanInvite]
    });
    const token = jwt.sign({ id: userId, username: cleanUsername, role: "user" }, JWT_SECRET, { expiresIn: "30d" });
    const isHttps = req.headers?.["x-forwarded-proto"] === "https" || Boolean(req.connection?.encrypted) || Boolean(req.socket?.encrypted);
    res.cookie("token", token, {
      httpOnly: true,
      secure: isHttps,
      sameSite: isHttps ? "none" : "lax",
      maxAge: 30 * 24 * 60 * 60 * 1e3
    });
    res.json({
      token,
      user: {
        id: userId,
        username: cleanUsername,
        role: "user",
        current_mode: "backtest",
        currency: "USD",
        prop_firm_enabled: false,
        prop_firm_balance: 1e3,
        prop_firm_daily_dd: 5,
        prop_firm_max_dd: 10,
        prop_firm_target: 10,
        prop_firm_payout_total: 0,
        coins: 250,
        active_character_id: "jinwoo_e",
        be_tolerance: 1,
        theme_preference: "dark"
      }
    });
  } catch (e) {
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
    const user = userRes.rows[0];
    const isValid = bcrypt2.compareSync(cleanPassword, user.password);
    if (!isValid) {
      return res.status(401).json({ error: "Username atau password salah." });
    }
    const token = jwt.sign({ id: user.id, username: user.username, role: user.role }, JWT_SECRET, { expiresIn: "30d" });
    const isHttps = req.headers?.["x-forwarded-proto"] === "https" || Boolean(req.connection?.encrypted) || Boolean(req.socket?.encrypted);
    res.cookie("token", token, {
      httpOnly: true,
      secure: isHttps,
      sameSite: isHttps ? "none" : "lax",
      maxAge: 30 * 24 * 60 * 60 * 1e3
    });
    res.json({
      token,
      user: {
        id: user.id,
        username: user.username,
        role: user.role,
        current_mode: user.current_mode || "backtest",
        currency: user.currency || "USD",
        initial_balance: user.initial_balance || 0,
        prop_firm_enabled: Boolean(user.prop_firm_enabled),
        prop_firm_balance: user.prop_firm_balance || 1e3,
        prop_firm_daily_dd: user.prop_firm_daily_dd || 5,
        prop_firm_max_dd: user.prop_firm_max_dd || 10,
        prop_firm_target: user.prop_firm_target || 10,
        prop_firm_payout_total: user.prop_firm_payout_total || 0,
        telegram_id: user.telegram_id || null,
        telegram_tag: user.telegram_tag || null,
        coins: user.coins !== void 0 && user.coins !== null ? Number(user.coins) : 250,
        active_character_id: user.active_character_id || "jinwoo_e",
        be_tolerance: user.be_tolerance !== void 0 && user.be_tolerance !== null ? Number(user.be_tolerance) : 1,
        theme_preference: user.theme_preference || "dark"
      }
    });
  } catch (e) {
    console.error("Login error:", e);
    res.status(500).json({ error: e?.message || "Terjadi kesalahan server saat login" });
  }
});
app.get("/api/auth/me", authMiddleware, async (req, res) => {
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
      current_mode: user.current_mode || "live",
      currency: user.currency || "USD",
      default_risk: user.default_risk !== void 0 && user.default_risk !== null ? Number(user.default_risk) : 2.5,
      prop_firm_enabled: Boolean(user.prop_firm_enabled),
      prop_firm_balance: user.prop_firm_balance || 1e3,
      initial_balance: user.initial_balance,
      target_balance: user.target_balance ? Number(user.target_balance) : null,
      myfxbook_connected: !!user.myfxbook_session,
      prop_firm_daily_dd: user.prop_firm_daily_dd ? Number(user.prop_firm_daily_dd) : 5,
      prop_firm_max_dd: user.prop_firm_max_dd ? Number(user.prop_firm_max_dd) : 10,
      weekly_dd: user.weekly_dd ? Number(user.weekly_dd) : 10,
      analytics_timeframe: user.analytics_timeframe === "daily" ? "daily" : "weekly",
      prop_firm_target: user.prop_firm_target || 10,
      prop_firm_payout_total: user.prop_firm_payout_total || 0,
      telegram_id: user.telegram_id || null,
      telegram_tag: user.telegram_tag || null,
      coins: user.coins !== void 0 && user.coins !== null ? Number(user.coins) : 250,
      active_character_id: user.active_character_id || "jinwoo_e",
      api_key: user.api_key || null,
      be_tolerance: user.be_tolerance !== void 0 && user.be_tolerance !== null ? Number(user.be_tolerance) : 1,
      theme_preference: user.theme_preference || "dark"
    } });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Server error" });
  }
});
app.post("/api/user/be-tolerance", authMiddleware, async (req, res) => {
  try {
    const rawVal = req.body.be_tolerance !== void 0 ? req.body.be_tolerance : req.body.tolerance;
    const val = typeof rawVal === "number" && rawVal >= 0 ? rawVal : parseFloat(rawVal) || 1;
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
app.post("/api/user/theme", authMiddleware, async (req, res) => {
  try {
    const { theme_preference } = req.body;
    const clean = ["dark", "light", "system"].includes(theme_preference) ? theme_preference : "dark";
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
app.post("/api/user/analytics-settings", authMiddleware, async (req, res) => {
  try {
    const { analytics_timeframe, prop_firm_daily_dd, prop_firm_max_dd, weekly_dd, be_tolerance, theme_preference } = req.body;
    const cleanTimeframe = analytics_timeframe === "daily" ? "daily" : "weekly";
    const updates = ["analytics_timeframe = ?"];
    const args = [cleanTimeframe];
    if (prop_firm_daily_dd !== void 0 && prop_firm_daily_dd !== null && !isNaN(Number(prop_firm_daily_dd))) {
      updates.push("prop_firm_daily_dd = ?");
      args.push(Number(prop_firm_daily_dd));
    }
    if (prop_firm_max_dd !== void 0 && prop_firm_max_dd !== null && !isNaN(Number(prop_firm_max_dd))) {
      updates.push("prop_firm_max_dd = ?");
      args.push(Number(prop_firm_max_dd));
    }
    if (weekly_dd !== void 0 && weekly_dd !== null && !isNaN(Number(weekly_dd))) {
      updates.push("weekly_dd = ?");
      args.push(Number(weekly_dd));
    }
    if (be_tolerance !== void 0 && be_tolerance !== null && !isNaN(Number(be_tolerance))) {
      updates.push("be_tolerance = ?");
      args.push(Math.max(0, Number(be_tolerance)));
    }
    if (theme_preference && ["dark", "light", "system"].includes(theme_preference)) {
      updates.push("theme_preference = ?");
      args.push(theme_preference);
    }
    args.push(req.user.id);
    await db.execute({
      sql: `UPDATE users SET ${updates.join(", ")} WHERE id = ?`,
      args
    });
    res.json({
      success: true,
      analytics_timeframe: cleanTimeframe,
      prop_firm_daily_dd: prop_firm_daily_dd ? Number(prop_firm_daily_dd) : void 0,
      prop_firm_max_dd: prop_firm_max_dd ? Number(prop_firm_max_dd) : void 0,
      weekly_dd: weekly_dd ? Number(weekly_dd) : void 0,
      be_tolerance: be_tolerance ? Number(be_tolerance) : void 0,
      theme_preference
    });
  } catch (e) {
    console.error("Save analytics settings error:", e);
    res.status(500).json({ error: "Server error" });
  }
});
app.post("/api/user/generate-api-key", authMiddleware, async (req, res) => {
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
app.delete("/api/user/revoke-api-key", authMiddleware, async (req, res) => {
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
var apiKeyAuthMiddleware = async (req, res, next) => {
  try {
    let key = req.headers["x-api-key"];
    if (!key && req.headers.authorization) {
      const auth = req.headers.authorization;
      if (auth.startsWith("Bearer ")) {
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
var calculateUserAccountStats = async (user) => {
  const isProp = !!user.prop_firm_enabled;
  const initialBal = isProp ? user.prop_firm_balance || 1e3 : user.initial_balance || 1e3;
  const tradesRes = await db.execute({
    sql: "SELECT realized_pl, result, pips, created_at FROM trades WHERE user_id = ? AND result != 'Pending'",
    args: [user.id]
  });
  const trades = tradesRes.rows;
  let totalPL = 0;
  let wins = 0;
  let losses = 0;
  let totalPips = 0;
  trades.forEach((t) => {
    const pl = Number(t.realized_pl) || 0;
    totalPL += pl;
    const res = (t.result || "").toUpperCase();
    if (res === "WIN") wins++;
    else if (res === "LOSS") losses++;
    totalPips += Number(t.pips) || 0;
  });
  const txRes = await db.execute({
    sql: "SELECT type, amount FROM transactions WHERE user_id = ?",
    args: [user.id]
  });
  let totalDeposit = 0;
  let totalWithdraw = 0;
  txRes.rows.forEach((tx) => {
    if (tx.type === "deposit") totalDeposit += tx.amount || 0;
    if (tx.type === "withdrawal") totalWithdraw += tx.amount || 0;
  });
  let currentEquity = initialBal + totalDeposit - totalWithdraw + totalPL;
  if (isProp && user.prop_firm_payout_total) {
    currentEquity -= user.prop_firm_payout_total || 0;
  }
  const now = /* @__PURE__ */ new Date();
  const todayWibStr = new Date(now.toLocaleString("en-US", { timeZone: "Asia/Jakarta" })).toISOString().split("T")[0];
  const todayUtcStr = now.toISOString().split("T")[0];
  let todayLoss = 0;
  let todayTradesCount = 0;
  let todayPL = 0;
  trades.forEach((t) => {
    let d = t.created_at || "";
    if (!d.includes("Z")) d += "Z";
    try {
      const dt = new Date(d);
      const dtWibStr = new Date(dt.toLocaleString("en-US", { timeZone: "Asia/Jakarta" })).toISOString().split("T")[0];
      const dtUtcStr = dt.toISOString().split("T")[0];
      if (dtWibStr === todayWibStr || dtUtcStr === todayUtcStr) {
        todayTradesCount++;
        const pl = Number(t.realized_pl) || 0;
        todayPL += pl;
        if (pl < 0) todayLoss += Math.abs(pl);
      }
    } catch (e) {
    }
  });
  const dailyDDPct = user.prop_firm_daily_dd ? Number(user.prop_firm_daily_dd) : 5;
  const dailyMaxLoss = Math.max(25, initialBal * dailyDDPct / 100);
  const dailyDDRemaining = Math.max(0, dailyMaxLoss - todayLoss);
  const dailyDDUsedPct = dailyMaxLoss > 0 ? todayLoss / dailyMaxLoss * 100 : 0;
  const weeklyDDPct = user.prop_firm_max_dd ? Number(user.prop_firm_max_dd) : user.weekly_dd ? Number(user.weekly_dd) : 10;
  const weeklyMaxLoss = Math.max(50, initialBal * weeklyDDPct / 100);
  const targetGoal = user.target_balance ? Number(user.target_balance) : Math.round(initialBal * 1.2);
  const status = todayLoss >= dailyMaxLoss ? "BREACHED" : todayLoss >= dailyMaxLoss * 0.75 ? "WARNING" : "SAFE";
  return {
    initialBal,
    currentEquity: Number(currentEquity.toFixed(2)),
    totalPL: Number(totalPL.toFixed(2)),
    winRate: trades.length > 0 ? Number((wins / trades.length * 100).toFixed(1)) : 0,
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
      max_recommended_risk_dollar: Number(Math.max(0, Math.min(dailyDDRemaining, initialBal * (user.default_risk || 2.5) / 100)).toFixed(2)),
      default_risk_pct: user.default_risk || 2.5,
      notes: todayLoss >= dailyMaxLoss ? "Batas Drawdown Harian telah tercapai. Disarankan kunci posisi (Circuit Breaker) hingga besok." : `Sisa batas rugi aman hari ini: $${dailyDDRemaining.toFixed(2)}`
    }
  };
};
app.get("/api/v1/account-status", apiKeyAuthMiddleware, async (req, res) => {
  try {
    const stats = await calculateUserAccountStats(req.user);
    res.json({
      success: true,
      user: {
        id: req.user.id,
        username: req.user.username,
        currency: req.user.currency || "USD",
        role: req.user.role
      },
      account: stats
    });
  } catch (e) {
    console.error("External account-status error:", e);
    res.status(500).json({ success: false, error: "Failed to calculate account status" });
  }
});
app.post("/api/v1/validate-trade", apiKeyAuthMiddleware, async (req, res) => {
  try {
    const { pair = "XAUUSD", direction = "BUY", lot = 0.01, sl_pips, entry_price, sl } = req.body;
    const stats = await calculateUserAccountStats(req.user);
    let calculatedRisk = 0;
    const isNano = req.user.currency === "NANO";
    const isCent = req.user.currency === "USC" || isNano;
    const pipMultiplier = isNano ? 1 : isCent ? 10 : 10;
    let pipsAtRisk = sl_pips;
    if (!pipsAtRisk && entry_price && sl) {
      pipsAtRisk = Math.abs(entry_price - sl) * 10;
    }
    if (pipsAtRisk && !isNaN(Number(pipsAtRisk))) {
      calculatedRisk = Number(pipsAtRisk) * Number(lot) * (isNano ? 0.01 : isCent ? 0.1 : 10);
    } else {
      calculatedRisk = 30 * Number(lot) * (isNano ? 0.01 : isCent ? 0.1 : 10);
    }
    const remainingDD = stats.drawdown.today_remaining_buffer;
    const equity = stats.currentEquity;
    const riskPct = equity > 0 ? calculatedRisk / equity * 100 : 0;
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
    } else if (riskPct > 5) {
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
app.post("/api/v1/trades", apiKeyAuthMiddleware, async (req, res) => {
  try {
    const {
      pair = "XAUUSD",
      direction = "Buy",
      position_size,
      lot,
      entry_price = 0,
      sl = 0,
      tp = 0,
      realized_pl,
      pnl,
      result = "Pending",
      pips,
      notes = "Auto-logged from External AI Website",
      setup_name = "AI Money Management",
      image,
      image_url,
      image_before,
      image_after
    } = req.body;
    const actualLot = position_size || lot || 0.01;
    const actualPL = realized_pl !== void 0 ? Number(realized_pl) : pnl !== void 0 ? Number(pnl) : 0;
    let actualResult = result;
    if (!result || result === "Pending") {
      if (actualPL > 0) actualResult = "WIN";
      else if (actualPL < 0) actualResult = "LOSS";
      else actualResult = "BE";
    }
    const isWin = String(actualResult).toUpperCase() === "WIN";
    const isNano = req.user.currency === "NANO";
    let calculatedPips = pips;
    if (calculatedPips === void 0 || calculatedPips === null) {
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
        direction.toUpperCase() === "BUY" ? "Buy" : "Sell",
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
        "live"
      ]
    });
    const newTradeId = ins.lastInsertRowid !== void 0 && ins.lastInsertRowid !== null ? Number(ins.lastInsertRowid) : 0;
    const updatedStats = await calculateUserAccountStats(req.user);
    if (bot && req.user.telegram_id) {
      try {
        const signPL = actualPL >= 0 ? "+" : "";
        const sym = req.user.currency === "IDR" ? "Rp " : "$";
        const msg = `\u{1F916} <b>[TRADE DARI WEB AI EKSTERNAL]</b>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u{1F194} <b>ID:</b> #${newTradeId} | \u{1F464} <b>Akun:</b> <code>${req.user.username}</code>
\u{1F4C8} <b>Pair:</b> <b>${pair.toUpperCase()}</b> (${direction.toUpperCase()})
\u{1F4E6} <b>Lot:</b> ${actualLot}
\u{1F3C6} <b>Status:</b> <b>${actualResult}</b>
\u{1F4B0} <b>P/L:</b> <b>${signPL}${sym}${actualPL.toFixed(2)}</b> (${calculatedPips >= 0 ? "+" : ""}${calculatedPips} Pips)
\u{1F9E0} <b>Catatan:</b> <i>${notes}</i>
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
\u26A1 <b>Equity Terkini:</b> <b>${sym}${updatedStats.currentEquity.toFixed(2)}</b>
\u{1F6E1}\uFE0F <b>Sisa Buffer DD:</b> <b>${sym}${updatedStats.drawdown.today_remaining_buffer.toFixed(2)}</b>`;
        await bot.telegram.sendMessage(req.user.telegram_id, msg, { parse_mode: "HTML" }).catch(() => {
        });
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
app.get("/api/v1/trades", apiKeyAuthMiddleware, async (req, res) => {
  try {
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const tradesRes = await db.execute({
      sql: "SELECT id, pair, direction, position_size, entry_price, sl, tp, result, realized_pl, pips, setup_name, notes, reason, tv_before, tv_after, created_at FROM trades WHERE user_id = ? ORDER BY created_at DESC LIMIT ?",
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
app.post("/api/auth/target-goal", authMiddleware, async (req, res) => {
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
app.post("/api/auth/telegram-tag", authMiddleware, async (req, res) => {
  try {
    const { telegram_tag, telegram_id } = req.body;
    let cleanTag = telegram_tag ? String(telegram_tag).trim().replace(/^@/, "") : null;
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
app.post("/api/auth/currency", authMiddleware, async (req, res) => {
  try {
    const { currency } = req.body;
    if (!["USD", "USC", "NANO", "IDR"].includes(currency)) {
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
app.post("/api/auth/balance", authMiddleware, async (req, res) => {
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
app.post("/api/auth/prop-firm-payout", authMiddleware, async (req, res) => {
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
app.post("/api/auth/prop-firm", authMiddleware, async (req, res) => {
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
app.post("/api/auth/mode", authMiddleware, async (req, res) => {
  try {
    const { mode } = req.body;
    if (!["backtest", "live"].includes(mode)) {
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
  res.clearCookie("token", { httpOnly: true, secure: true, sameSite: "none" });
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
    let code = customCode && String(customCode).trim() ? String(customCode).trim().toUpperCase() : "TRADER" + Math.floor(1e3 + Math.random() * 9e3);
    code = code.replace(/[^A-Z0-9_-]/g, "");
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
  } catch (e) {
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
  } catch (e) {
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
    const hashedPassword = await bcrypt2.hash(password, 10);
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
app.delete("/api/admin/users/:id", authMiddleware, adminMiddleware, async (req, res) => {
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
    const targetUser = check.rows[0];
    if (targetUser.role === "admin" || targetUser.username?.toLowerCase() === "singga" || targetUser.username?.toLowerCase() === "aurel") {
      return res.status(403).json({ error: "Akun administrator tidak dapat dihapus. Hanya akun biasa yang dapat dihapus." });
    }
    await db.execute({ sql: "DELETE FROM trades WHERE user_id = ?", args: [targetId] }).catch(() => {
    });
    await db.execute({ sql: "DELETE FROM transactions WHERE user_id = ?", args: [targetId] }).catch(() => {
    });
    await db.execute({ sql: "DELETE FROM telegram_accounts WHERE user_id = ?", args: [targetId] }).catch(() => {
    });
    await db.execute({ sql: "DELETE FROM telegram_sessions WHERE active_user_id = ?", args: [targetId] }).catch(() => {
    });
    await db.execute({ sql: "DELETE FROM user_characters WHERE user_id = ?", args: [targetId] }).catch(() => {
    });
    await db.execute({ sql: "DELETE FROM user_quests WHERE user_id = ?", args: [targetId] }).catch(() => {
    });
    await db.execute({ sql: "UPDATE invite_codes SET is_used = 0, used_by = NULL WHERE used_by = ?", args: [targetUser.username] }).catch(() => {
    });
    await db.execute({ sql: "DELETE FROM users WHERE id = ?", args: [targetId] });
    res.json({ success: true, message: `Akun pengguna "${targetUser.username}" berhasil dihapus secara permanen.` });
  } catch (e) {
    console.error("Delete user error:", e);
    res.status(500).json({ error: "Gagal menghapus user dari database." });
  }
});
app.post("/api/account/reset", authMiddleware, async (req, res) => {
  try {
    const userId = Number(req.user.id);
    await db.execute({ sql: "DELETE FROM trades WHERE user_id = ?", args: [userId] }).catch(() => {
    });
    await db.execute({ sql: "DELETE FROM transactions WHERE user_id = ?", args: [userId] }).catch(() => {
    });
    await db.execute({ sql: "DELETE FROM user_quests WHERE user_id = ?", args: [userId] }).catch(() => {
    });
    await db.execute({ sql: "DELETE FROM user_characters WHERE user_id = ?", args: [userId] }).catch(() => {
    });
    res.json({ success: true, message: "Seluruh riwayat trade, deposit, dan penarikan berhasil direset." });
  } catch (e) {
    console.error("Account reset error:", e);
    res.status(500).json({ error: "Gagal mereset data akun." });
  }
});
app.post("/api/trades/bulk", authMiddleware, async (req, res) => {
  try {
    const { trades } = req.body;
    if (!Array.isArray(trades)) {
      return res.status(400).json({ error: "Invalid data format" });
    }
    const userRes = await db.execute({
      sql: "SELECT current_mode FROM users WHERE id = ?",
      args: [req.user.id]
    });
    const modeToUse = userRes.rows.length > 0 ? userRes.rows[0].current_mode : "backtest";
    let successCount = 0;
    for (const trade of trades) {
      const safeNum = (val, fallback = null) => {
        if (val === void 0 || val === null || val === "") return fallback;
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
          trade.direction || "Buy",
          trade.setup_name || trade.reason || "bgg",
          safeNum(trade.entry_price, null),
          safeNum(trade.sl, null),
          safeNum(trade.tp, null),
          safeNum(trade.account_balance, 1e3),
          safeNum(trade.risk_percentage, 2.5),
          safeNum(trade.position_size, 0),
          safeNum(trade.nominal_risk, 0),
          safeNum(trade.anxiety_level, 5),
          trade.checklist ? JSON.stringify(trade.checklist) : "[]",
          trade.notes || trade.reason || null,
          trade.reason || null,
          trade.result || "Pending",
          safeNum(trade.realized_pl, null),
          trade.image || trade.tv_before || trade.tv_after || null,
          trade.image_before || trade.tv_before || null,
          trade.image_after || trade.tv_after || null,
          trade.tv_before || null,
          trade.tv_after || null,
          modeToUse,
          trade.created_at || (/* @__PURE__ */ new Date()).toISOString()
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
app.post("/api/trades", authMiddleware, async (req, res) => {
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
      close_time
    } = req.body;
    const userRes = await db.execute({
      sql: "SELECT current_mode FROM users WHERE id = ?",
      args: [req.user.id]
    });
    const modeToUse = run_mode || (userRes.rows.length > 0 ? userRes.rows[0].current_mode : "backtest");
    const finalTvBefore = tv_before || null;
    const finalTvAfter = tv_after || null;
    const finalImageBefore = image_before || finalTvBefore || image || null;
    const finalImageAfter = image_after || finalTvAfter || null;
    const primaryImage = finalImageBefore || finalImageAfter || null;
    const finalReason = reason || null;
    const finalNotes = notes || finalReason || null;
    const safePips = pips !== void 0 && pips !== null && pips !== "" && Number.isFinite(Number(pips)) ? Number(pips) : null;
    const resultDb = await db.execute({
      sql: `INSERT INTO trades (
        user_id, pair, direction, setup_name, entry_price, sl, tp, account_balance, risk_percentage, position_size, nominal_risk, anxiety_level, checklist, notes, reason, result, realized_pl, pips, image, image_before, image_after, tv_before, tv_after, run_mode, session, trade_time, close_time
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        req.user.id,
        pair || "XAUUSD",
        direction || "Buy",
        setup_name || "Price Action XAUUSD",
        entry_price !== void 0 ? entry_price : null,
        sl !== void 0 ? sl : null,
        tp !== void 0 ? tp : null,
        account_balance !== void 0 ? account_balance : null,
        risk_percentage !== void 0 ? risk_percentage : null,
        position_size !== void 0 ? position_size : null,
        nominal_risk !== void 0 ? nominal_risk : null,
        anxiety_level !== void 0 ? anxiety_level : null,
        checklist ? JSON.stringify(checklist) : "[]",
        finalNotes,
        finalReason,
        result || "Pending",
        realized_pl !== void 0 ? realized_pl : null,
        safePips,
        primaryImage,
        finalImageBefore,
        finalImageAfter,
        finalTvBefore,
        finalTvAfter,
        modeToUse,
        session || null,
        trade_time || null,
        close_time || null
      ]
    });
    res.status(201).json({ id: Number(resultDb.lastInsertRowid) });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to create trade" });
  }
});
app.get("/api/transactions", authMiddleware, async (req, res) => {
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
app.post("/api/transactions", authMiddleware, async (req, res) => {
  try {
    const { type, amount } = req.body;
    if (!["deposit", "withdrawal"].includes(type) || !amount || amount <= 0) {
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
app.get("/api/trades", authMiddleware, async (req, res) => {
  try {
    const userRes = await db.execute({
      sql: "SELECT current_mode FROM users WHERE id = ?",
      args: [req.user.id]
    });
    const currentMode = userRes.rows.length > 0 ? userRes.rows[0].current_mode : "backtest";
    const result = await db.execute({
      sql: "SELECT * FROM trades WHERE user_id = ? ORDER BY created_at DESC",
      args: [req.user.id]
    });
    const trades = result.rows.map((row) => {
      const rowObj = { ...row };
      for (const [key, value] of Object.entries(rowObj)) {
        if (typeof value === "bigint") {
          rowObj[key] = Number(value);
        }
      }
      return {
        ...rowObj,
        checklist: JSON.parse(rowObj.checklist || "[]")
      };
    });
    res.json(trades);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to fetch trades" });
  }
});
app.put("/api/trades/:id", authMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    const { result, realized_pl, pips, notes, reason, image, image_before, image_after, tv_before, tv_after, session, trade_time, close_time } = req.body;
    const imgBefore = image_before !== void 0 ? image_before : tv_before !== void 0 ? tv_before : image !== void 0 ? image : null;
    const imgAfter = image_after !== void 0 ? image_after : tv_after !== void 0 ? tv_after : null;
    const primaryImg = imgBefore || imgAfter || (image !== void 0 ? image : null);
    const safePips = pips !== void 0 && pips !== null && pips !== "" && Number.isFinite(Number(pips)) ? Number(pips) : null;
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
        realized_pl !== void 0 ? realized_pl : null,
        safePips,
        safePips,
        notes !== void 0 ? notes : null,
        reason !== void 0 ? reason : null,
        reason !== void 0 ? reason : null,
        primaryImg,
        primaryImg,
        imgBefore,
        imgBefore,
        imgAfter,
        imgAfter,
        tv_before !== void 0 ? tv_before : null,
        tv_before !== void 0 ? tv_before : null,
        tv_after !== void 0 ? tv_after : null,
        tv_after !== void 0 ? tv_after : null,
        session !== void 0 ? session : null,
        session !== void 0 ? session : null,
        trade_time !== void 0 ? trade_time : null,
        trade_time !== void 0 ? trade_time : null,
        close_time !== void 0 ? close_time : null,
        close_time !== void 0 ? close_time : null,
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
app.get("/api/news", async (req, res) => {
  try {
    const filter = req.query.filter || "xauusd";
    const status = req.query.status || "all";
    const force = req.query.refresh === "true";
    let news = await getXauusdEconomicNews(force);
    if (status === "passed") {
      news = news.filter((n) => n.is_passed);
    } else if (status === "upcoming") {
      news = news.filter((n) => !n.is_passed);
    }
    if (filter === "high") {
      news = news.filter((n) => String(n.impact).toLowerCase() === "high");
    }
    res.json({
      success: true,
      count: news.length,
      filter,
      status,
      news
    });
  } catch (error) {
    console.error("Fetch news error:", error);
    res.status(500).json({ error: "Failed to fetch economic news" });
  }
});
app.delete("/api/trades/date/:dateStr", authMiddleware, async (req, res) => {
  try {
    const { dateStr } = req.params;
    const allTrades = await db.execute({
      sql: "SELECT id, created_at FROM trades WHERE user_id = ?",
      args: [req.user.id]
    });
    const idsToDelete = allTrades.rows.filter((row) => {
      try {
        const d = /* @__PURE__ */ new Date(row.created_at + (String(row.created_at).includes("Z") ? "" : "Z"));
        return d.toISOString().split("T")[0] === dateStr;
      } catch (e) {
        return String(row.created_at).startsWith(dateStr);
      }
    }).map((row) => row.id);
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
app.delete("/api/trades/:id", authMiddleware, async (req, res) => {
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
app.get("/api/backtests", authMiddleware, async (req, res) => {
  try {
    const { search, instrument, timeframe, trading_session, strategy_name } = req.query;
    let query = "SELECT * FROM backtest_sessions WHERE user_id = ?";
    const args = [req.user.id];
    if (instrument && instrument !== "all") {
      query += " AND UPPER(instrument) = UPPER(?)";
      args.push(instrument);
    }
    if (timeframe && timeframe !== "all") {
      query += " AND timeframe = ?";
      args.push(timeframe);
    }
    if (trading_session && trading_session !== "all") {
      query += " AND trading_session = ?";
      args.push(trading_session);
    }
    if (strategy_name && strategy_name !== "all") {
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
    const sessions = sessionsRes.rows;
    const resultSessions = await Promise.all(sessions.map(async (s) => {
      const setupsRes = await db.execute({
        sql: "SELECT id, setup_title, direction, entry_price, sl_price, tp_price, risk_reward_ratio, validity, outcome, hypothetical_pl, hypothetical_pips, notes FROM backtest_setups WHERE session_id = ? ORDER BY id ASC",
        args: [s.id]
      });
      const attachmentsRes = await db.execute({
        sql: "SELECT id, stage, image_url, caption FROM backtest_attachments WHERE session_id = ? ORDER BY id ASC",
        args: [s.id]
      });
      const setups = setupsRes.rows;
      const attachments = attachmentsRes.rows;
      const hypoWins = setups.filter((st) => st.outcome === "Hypothetical Win").length;
      const hypoLosses = setups.filter((st) => st.outcome === "Hypothetical Loss").length;
      const hypoBEs = setups.filter((st) => st.outcome === "Hypothetical BE").length;
      const missed = setups.filter((st) => st.outcome === "Missed Opportunity").length;
      const invalid = setups.filter((st) => st.outcome === "Invalid Setup").length;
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
          simWinRate: hypoWins + hypoLosses > 0 ? Number((hypoWins / (hypoWins + hypoLosses) * 100).toFixed(1)) : 0
        }
      };
    }));
    res.json({ success: true, count: resultSessions.length, sessions: resultSessions });
  } catch (e) {
    console.error("Fetch backtests error:", e);
    res.status(500).json({ error: "Failed to fetch backtest sessions" });
  }
});
app.get("/api/backtests/stats", authMiddleware, async (req, res) => {
  try {
    const userSessions = await db.execute({
      sql: "SELECT id FROM backtest_sessions WHERE user_id = ?",
      args: [req.user.id]
    });
    const sessionIds = userSessions.rows.map((r) => r.id);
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
    const placeholders = sessionIds.map(() => "?").join(",");
    const setupsRes = await db.execute({
      sql: `SELECT id, outcome, risk_reward_ratio, hypothetical_pl, hypothetical_pips FROM backtest_setups WHERE session_id IN (${placeholders})`,
      args: sessionIds
    });
    const setups = setupsRes.rows;
    let hypoWins = 0;
    let hypoLosses = 0;
    let hypoBEs = 0;
    let missed = 0;
    let invalid = 0;
    let totalRR = 0;
    let rrCount = 0;
    let totalHypoPL = 0;
    setups.forEach((st) => {
      const oc = st.outcome;
      if (oc === "Hypothetical Win") hypoWins++;
      else if (oc === "Hypothetical Loss") hypoLosses++;
      else if (oc === "Hypothetical BE") hypoBEs++;
      else if (oc === "Missed Opportunity") missed++;
      else if (oc === "Invalid Setup") invalid++;
      if (st.risk_reward_ratio && Number(st.risk_reward_ratio) > 0) {
        totalRR += Number(st.risk_reward_ratio);
        rrCount++;
      }
      if (st.hypothetical_pl) {
        totalHypoPL += Number(st.hypothetical_pl);
      }
    });
    const decisive = hypoWins + hypoLosses;
    const simWinRate = decisive > 0 ? Number((hypoWins / decisive * 100).toFixed(1)) : 0;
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
  } catch (e) {
    console.error("Backtest stats error:", e);
    res.status(500).json({ error: "Failed to compute backtest stats" });
  }
});
app.get("/api/backtests/:id", authMiddleware, async (req, res) => {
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
  } catch (e) {
    res.status(500).json({ error: "Failed to fetch session detail" });
  }
});
var parseSafeNum = (val, fallback = null) => {
  if (val === void 0 || val === null || val === "") return fallback;
  if (typeof val === "string") {
    if (val.includes(":")) {
      const parts = val.split(":");
      val = parts[parts.length - 1];
    }
    val = val.replace(/[^0-9.-]/g, "");
  }
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
};
app.post("/api/backtests", authMiddleware, async (req, res) => {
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
    const strat = (strategy_name || "Breakout Retest").trim();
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
        backtest_date || (/* @__PURE__ */ new Date()).toISOString().split("T")[0],
        instrument.trim().toUpperCase(),
        timeframe || "M15",
        trading_session || "New York",
        strat,
        strat,
        market_bias || "Bullish",
        setup_type || "Trend Continuation",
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
    if (Array.isArray(attachments)) {
      for (let i = 0; i < attachments.length; i++) {
        const att = attachments[i];
        const imgUrl = att?.image_url || att?.image_data;
        if (imgUrl) {
          const cap = att.caption || att.description || null;
          await db.execute({
            sql: "INSERT INTO backtest_attachments (session_id, user_id, stage, image_url, image_data, caption, description, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            args: [sessionId, req.user.id || 1, att.stage || "Entry Setup", imgUrl, imgUrl, cap, cap, i]
          });
        }
      }
    }
    if (Array.isArray(setups)) {
      for (let i = 0; i < setups.length; i++) {
        const st = setups[i];
        const entryPrice = parseSafeNum(st.entry_price);
        const slPrice = parseSafeNum(st.sl_price || st.stop_loss);
        const tpPrice = parseSafeNum(st.tp_price || st.take_profit);
        const rrRatio = parseSafeNum(st.risk_reward_ratio || st.risk_reward);
        const hypoPL = parseSafeNum(st.hypothetical_pl, 0);
        const hypoPips = parseSafeNum(st.hypothetical_pips, 0);
        const outc = st.outcome || st.hypothetical_outcome || "Hypothetical Win";
        const val = st.validity || st.setup_validity || "Valid";
        await db.execute({
          sql: `INSERT INTO backtest_setups (
            session_id, user_id, setup_title, strategy, setup_type, direction, entry_price, sl_price, stop_loss, tp_price, take_profit, risk_reward_ratio, risk_reward, validity, setup_validity, outcome, hypothetical_outcome, hypothetical_pl, hypothetical_pips, notes, sort_order
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            sessionId,
            req.user.id || 1,
            st.setup_title || `Setup ${i + 1}`,
            strat,
            setup_type || "Trend Continuation",
            st.direction || "Buy",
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
  } catch (e) {
    console.error("Create backtest error:", e);
    res.status(500).json({ error: e?.message || "Failed to create backtest session" });
  }
});
app.put("/api/backtests/:id", authMiddleware, async (req, res) => {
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
    const strat = (strategy_name || "Breakout Retest").trim();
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
    if (attachments !== void 0 && Array.isArray(attachments)) {
      await db.execute({ sql: "DELETE FROM backtest_attachments WHERE session_id = ?", args: [id] });
      for (let i = 0; i < attachments.length; i++) {
        const att = attachments[i];
        const imgUrl = att?.image_url || att?.image_data;
        if (imgUrl) {
          const cap = att.caption || att.description || null;
          await db.execute({
            sql: "INSERT INTO backtest_attachments (session_id, user_id, stage, image_url, image_data, caption, description, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            args: [id, req.user.id || 1, att.stage || "Entry Setup", imgUrl, imgUrl, cap, cap, i]
          });
        }
      }
    }
    if (setups !== void 0 && Array.isArray(setups)) {
      await db.execute({ sql: "DELETE FROM backtest_setups WHERE session_id = ?", args: [id] });
      for (let i = 0; i < setups.length; i++) {
        const st = setups[i];
        const entryPrice = parseSafeNum(st.entry_price);
        const slPrice = parseSafeNum(st.sl_price || st.stop_loss);
        const tpPrice = parseSafeNum(st.tp_price || st.take_profit);
        const rrRatio = parseSafeNum(st.risk_reward_ratio || st.risk_reward);
        const hypoPL = parseSafeNum(st.hypothetical_pl, 0);
        const hypoPips = parseSafeNum(st.hypothetical_pips, 0);
        const rawOutcome = st.outcome || st.hypothetical_outcome || "Hypothetical Win";
        const rawValidity = st.validity || st.setup_validity || "Valid";
        await db.execute({
          sql: `INSERT INTO backtest_setups (
            session_id, user_id, setup_title, strategy, setup_type, direction, entry_price, sl_price, stop_loss, tp_price, take_profit, risk_reward_ratio, risk_reward, validity, setup_validity, outcome, hypothetical_outcome, hypothetical_pl, hypothetical_pips, notes, sort_order
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            id,
            req.user.id || 1,
            st.setup_title || `Setup ${i + 1}`,
            strat,
            setup_type || "Trend Continuation",
            st.direction || "Buy",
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
  } catch (e) {
    console.error("Update backtest error:", e);
    res.status(500).json({ error: e?.message || "Failed to update backtest session" });
  }
});
app.delete("/api/backtests/:id", authMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    await db.execute({ sql: "DELETE FROM backtest_attachments WHERE session_id = ?", args: [id] }).catch(() => {
    });
    await db.execute({ sql: "DELETE FROM backtest_setups WHERE session_id = ?", args: [id] }).catch(() => {
    });
    await db.execute({
      sql: "DELETE FROM backtest_sessions WHERE id = ? AND user_id = ?",
      args: [id, req.user.id]
    });
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: e?.message || "Failed to delete backtest session" });
  }
});
app.post("/api/backtests/:id/duplicate", authMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    const sRes = await db.execute({
      sql: "SELECT * FROM backtest_sessions WHERE id = ? AND user_id = ?",
      args: [id, req.user.id]
    });
    if (sRes.rows.length === 0) return res.status(404).json({ error: "Session not found" });
    const s = sRes.rows[0];
    const strat = s.strategy_name || s.strategy || "Breakout Retest";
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
      const a = atts.rows[i];
      const img = a.image_url || a.image_data;
      const cap = a.caption || a.description || null;
      await db.execute({
        sql: "INSERT INTO backtest_attachments (session_id, user_id, stage, image_url, image_data, caption, description, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        args: [newSessionId, req.user.id || 1, a.stage || "Entry Setup", img, img, cap, cap, i]
      });
    }
    const setups = await db.execute({ sql: "SELECT * FROM backtest_setups WHERE session_id = ?", args: [id] });
    for (let i = 0; i < setups.rows.length; i++) {
      const st = setups.rows[i];
      const sl = parseSafeNum(st.sl_price || st.stop_loss);
      const tp = parseSafeNum(st.tp_price || st.take_profit);
      const rr = parseSafeNum(st.risk_reward_ratio || st.risk_reward);
      const val = st.validity || st.setup_validity || "Valid";
      const outc = st.outcome || st.hypothetical_outcome || "Hypothetical Win";
      await db.execute({
        sql: `INSERT INTO backtest_setups (
          session_id, user_id, setup_title, strategy, setup_type, direction, entry_price, sl_price, stop_loss, tp_price, take_profit, risk_reward_ratio, risk_reward, validity, setup_validity, outcome, hypothetical_outcome, hypothetical_pl, hypothetical_pips, notes, sort_order
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          newSessionId,
          req.user.id || 1,
          st.setup_title || `Setup ${i + 1}`,
          strat,
          s.setup_type || "Trend Continuation",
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
  } catch (e) {
    console.error("Duplicate backtest error:", e);
    res.status(500).json({ error: e?.message || "Failed to duplicate backtest session" });
  }
});
app.use("/api", (req, res) => {
  res.status(404).json({ error: `API Route Not Found: ${req.method} ${req.url}` });
});
app.use((err, req, res, next) => {
  console.error("Unhandled API error:", err);
  res.status(err.status || 500).json({ error: err?.message || "Internal Server Error" });
});
async function setupVite() {
  if (process.env.VERCEL || process.env.NOW_REGION || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.VERCEL_ENV) return;
  if (process.env.NODE_ENV !== "production") {
    const viteMod = "vite";
    const { createServer: createViteServer } = await import(
      /* @vite-ignore */
      viteMod
    );
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: "spa"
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
    setInterval(() => {
      try {
        fetch(`http://localhost:${PORT}/api/health`).catch(() => {
        });
      } catch (e) {
      }
    }, 4 * 60 * 1e3);
  });
  server.on("error", (err) => {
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
var server_default = app;
export {
  server_default as default
};
//# sourceMappingURL=server.js.map
