const path = require("path");
const fs = require("fs");
const http = require("http");
const https = require("https");
const puppeteer = require("puppeteer");

function escapeHtml(unsafe) {
  return String(unsafe)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

let browserPromise;
async function getBrowser() {
  if (!browserPromise) {
    browserPromise = puppeteer.launch({
      headless: "new",
      args: ["--no-sandbox", "--disable-setuid-sandbox"],
    });
  }
  return browserPromise;
}

async function renderConfessionImage({
  text,
  authorTag,
  avatarUrl,
  anonymous,
  category,
}) {
  const browser = await getBrowser();
  const page = await browser.newPage();

  const safeText = escapeHtml(text);
  const resolvedAvatarUrl =
    avatarUrl || "https://avatars.githubusercontent.com/u/583231?v=4";
  let avatarDataUrl = await toDataURLSafe(resolvedAvatarUrl);
  if (!avatarDataUrl) {
    avatarDataUrl = fallbackAvatarDataUrl();
  }
  const timestamp = new Date();
  const tsLabel = escapeHtml(
    timestamp.toLocaleString("tr-TR", {
      dateStyle: "medium",
      timeStyle: "short",
    })
  );
  const catLabel = category ? escapeHtml(category) : null;

  const html = `
  <!doctype html>
  <html>
    <head>
      <meta charset="utf-8" />
      <style>
        @font-face { font-family: 'Inter'; src: local('Segoe UI'), local('Inter'); }
        html, body { margin:0; padding:0; }
        body {
          width: 864px;
          height: auto;
          background:
            radial-gradient(800px 400px at -10% -20%, rgba(88,101,242,0.12), transparent 60%),
            radial-gradient(900px 500px at 120% 130%, rgba(78,80,88,0.12), transparent 60%),
            repeating-linear-gradient(45deg, rgba(255,255,255,0.02) 0px, rgba(255,255,255,0.02) 2px, transparent 2px, transparent 4px),
            #1e1f22;
          color: #e7e9ec;
          font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, 'Open Sans', 'Helvetica Neue', sans-serif;
        }
        .card { margin: 18px; padding: 22px 22px; }
        .topbar { display:flex; align-items:center; justify-content: space-between; margin-bottom: 12px; }
        .left-pills { display:flex; gap:8px; align-items:center; }
        .pill {
          display:inline-flex; align-items:center; gap:8px;
          background:#2b2d31; color:#dee1e6; border:1px solid rgba(255,255,255,0.06);
          padding:6px 10px; border-radius: 9999px; font-size:12px;
        }
        .hash { color:#8e96a3; }
        .timestamp { color:#9aa0a6; font-size:12px; }
        .divider { height:1px; background: linear-gradient(90deg, rgba(255,255,255,0), rgba(255,255,255,0.12), rgba(255,255,255,0)); margin: 10px 0 18px; }
        .row { display:flex; gap: 14px; align-items: flex-start; }
        .avatar-ring {
          width:52px; height:52px; border-radius:9999px; padding:2px;
          background: conic-gradient(from 180deg at 50% 50%, #5865F2, #4cc3ff, #5865F2);
          box-shadow: 0 0 12px rgba(88,101,242,0.25);
          flex: 0 0 auto;
        }
        .avatar { width:100%; height:100%; border-radius:9999px; display:block; }
        .bubble {
          flex: 1 1 auto;
          background: #2b2d31;
          border: 1px solid rgba(255,255,255,0.06);
          border-radius: 16px;
          padding: 14px 16px;
          box-shadow: 0 10px 30px rgba(0,0,0,0.4);
        }
        .author { font-weight:700; color:#f2f3f5; letter-spacing: 0.2px; font-size: 15px; }
        .msg { white-space: pre-wrap; font-size: 18px; line-height: 1.6; color:#e7e9ec; margin-top:10px; }
      </style>
    </head>
    <body>
      <div class="card">
        <div class="topbar">
          <div class="left-pills">
            <div class="pill"><span class="hash">#</span><span>itiraf</span></div>
            ${
              catLabel
                ? `<div class="pill"><span>🏷️</span><span>${catLabel}</span></div>`
                : ""
            }
          </div>
          <div class="timestamp">${tsLabel}</div>
        </div>
        <div class="divider"></div>
        <div class="row">
          <div class="avatar-ring"><img class="avatar" src="${avatarDataUrl}" /></div>
          <div class="bubble">
            <div class="author">${
              anonymous ? "Anonim" : escapeHtml(authorTag)
            }</div>
            <div class="msg">${safeText}</div>
          </div>
        </div>
      </div>
    </body>
  </html>`;

  await page.setViewport({ width: 864, height: 600 });
  await page.setContent(html, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".card", { timeout: 5000 }).catch(() => {});
  const card = await page.$(".card");
  if (!card) {
    await page.close();
    throw new Error("Render kartı bulunamadı");
  }
  const screenshot = await card.screenshot({ type: "png" });
  await page.close();
  const buffer = Buffer.isBuffer(screenshot)
    ? screenshot
    : Buffer.from(screenshot);
  return buffer;
}

async function toDataURLSafe(url) {
  try {
    const buf = await fetchBuffer(url);
    if (!buf) return null;
    const base64 = buf.toString("base64");
    const mime = guessMime(url) || "image/png";
    return `data:${mime};base64,${base64}`;
  } catch {
    return null;
  }
}

function fetchBuffer(url) {
  return new Promise((resolve, reject) => {
    const mod = url.startsWith("https") ? https : http;
    const req = mod.get(url, (res) => {
      if (
        res.statusCode &&
        res.statusCode >= 300 &&
        res.statusCode < 400 &&
        res.headers.location
      ) {
        return resolve(fetchBuffer(res.headers.location));
      }
      if (res.statusCode !== 200)
        return reject(new Error("HTTP " + res.statusCode));
      const chunks = [];
      res.on("data", (d) => chunks.push(d));
      res.on("end", () => resolve(Buffer.concat(chunks)));
    });
    req.on("error", reject);
    req.setTimeout(5000, () => {
      req.destroy(new Error("timeout"));
    });
  });
}

function guessMime(url) {
  if (url.includes(".png")) return "image/png";
  if (url.includes(".jpg") || url.includes(".jpeg")) return "image/jpeg";
  if (url.includes(".webp")) return "image/webp";
  return "image/png";
}

function fallbackAvatarDataUrl() {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='128' height='128'>
    <defs>
      <linearGradient id='g' x1='0' y1='0' x2='1' y2='1'>
        <stop offset='0%' stop-color='#38bdf8'/>
        <stop offset='100%' stop-color='#a855f7'/>
      </linearGradient>
    </defs>
    <rect width='100%' height='100%' fill='#0f172a'/>
    <circle cx='64' cy='64' r='56' fill='url(#g)'/>
    <text x='64' y='74' font-size='42' text-anchor='middle' fill='white' font-family='Segoe UI, Arial, sans-serif'>A</text>
  </svg>`;
  return "data:image/svg+xml;utf8," + encodeURIComponent(svg);
}

/**
 *
 * @param {{guildName:string, gameTitle:string, accent:string, guildIcon?:string}} opts
 * @returns {Promise<Buffer>}
 */
async function renderPanelImage(opts) {
  const width = 1024,
    height = 512;
  const esc = (s) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");

  let iconDataUrl = null;
  if (opts.guildIcon) {
    try {
      iconDataUrl = await toDataURLSafe(opts.guildIcon);
    } catch {}
  }

  const accent = opts.accent || "#7c3aed";
  const html = `
  <!doctype html>
  <html lang="tr">
  <head>
    <meta charset="utf-8"/>
    <meta name="viewport" content="width=${width}, initial-scale=1"/>
    <style>
      :root { --accent: ${esc(
        accent
      )}; --accent2: #22d3ee; --bg1:#0a0b16; --bg2:#0f1024; }
      * { box-sizing: border-box; }
      html, body { margin:0; padding:0; width:${width}px; height:${height}px; }
      body {
        font-family: system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
        color: #eaf0ff;
        background:
          radial-gradient(900px 500px at 10% 10%, rgba(124,58,237,0.22), transparent 55%),
          radial-gradient(800px 440px at 90% 85%, rgba(34,211,238,0.18), transparent 60%),
          linear-gradient(180deg, var(--bg1) 0%, var(--bg2) 100%);
        position: relative;
      }
      .stars, .stars::after {
        position:absolute; inset:0; content:''; pointer-events:none;
        background-image:
          radial-gradient(2px 2px at 20% 30%, rgba(255,255,255,0.8), transparent 60%),
          radial-gradient(1.5px 1.5px at 70% 20%, rgba(255,255,255,0.7), transparent 60%),
          radial-gradient(1.5px 1.5px at 40% 80%, rgba(255,255,255,0.7), transparent 60%),
          radial-gradient(2px 2px at 85% 60%, rgba(255,255,255,0.8), transparent 60%);
        opacity:.35;
      }
      .scan {
        position:absolute; inset:0; pointer-events:none; opacity:.08; mix-blend-mode:overlay;
        background: repeating-linear-gradient(0deg, rgba(255,255,255,0.25) 0, rgba(255,255,255,0.25) 1px, transparent 1px, transparent 3px);
      }
      .wrap {
        width: 940px; height: 380px; margin: 66px auto;
        position: relative; overflow:hidden; border-radius: 22px;
        background:
          linear-gradient(0deg, rgba(255,255,255,0.06), rgba(255,255,255,0.06)) padding-box,
          linear-gradient(135deg, rgba(255,255,255,0.28), rgba(255,255,255,0.06)) border-box;
        border: 1px solid transparent;
        box-shadow: 0 26px 84px rgba(0,0,0,0.55);
      }
      .haloA, .haloB {
        position:absolute; filter: blur(42px); opacity:.6; pointer-events:none;
      }
      .haloA { width:380px; height:380px; left:-80px; top:-60px; background: radial-gradient(circle at 60% 40%, var(--accent), transparent 60%); }
      .haloB { width:420px; height:420px; right:-90px; bottom:-70px; background: radial-gradient(circle at 40% 60%, var(--accent2), transparent 60%); }
      .grid3d {
        position:absolute; left:-10%; right:-10%; bottom:-40px; height:60%;
        background:
          linear-gradient(to right, rgba(255,255,255,0.12) 1px, transparent 1px),
          linear-gradient(to top, rgba(255,255,255,0.12) 1px, transparent 1px);
        background-size: 40px 40px, 40px 40px;
        transform: perspective(900px) rotateX(62deg);
        transform-origin: bottom;
        opacity:.25;
      }
      .grid-fade {
        position:absolute; inset:0; background: linear-gradient(180deg, rgba(10,11,22,0) 0%, rgba(10,11,22,0) 45%, rgba(10,11,22,0.9) 80%, rgba(10,11,22,1) 100%);
        pointer-events:none;
      }
      header {
        position:relative; z-index:2; display:flex; align-items:center; justify-content:space-between;
        padding: 18px 22px 0 22px;
      }
      .brand { display:flex; align-items:center; gap:14px; }
      .logo-ring {
        position:relative; width:62px; height:62px; border-radius:50%;
        background: radial-gradient(circle at 30% 30%, rgba(255,255,255,0.15), rgba(255,255,255,0.02));
        box-shadow: 0 0 40px color-mix(in lab, var(--accent) 60%, black 40%);
        border: 2px solid rgba(255,255,255,0.12);
        display:flex; align-items:center; justify-content:center; overflow:hidden;
      }
      .logo-ring::before {
        content:''; position:absolute; inset:-12px; border-radius:50%;
        background: conic-gradient(from 0deg, var(--accent), var(--accent2), var(--accent));
        filter: blur(18px); opacity:.35;
      }
      .logo-ring img { width:100%; height:100%; object-fit:cover; border-radius:50%; position:relative; z-index:1; }
      .logo-fallback { position:relative; z-index:1; font-size:26px; color:#cdd8ff; }
      .titles { line-height:1.1; }
      .subtitle { font-size:12px; letter-spacing:.18em; text-transform:uppercase; color: rgba(233,238,255,0.8); }
      .title {
        font-size:30px; font-weight:900; margin-top:2px;
        background: linear-gradient(90deg, #ffffff 0%, #c9d6ff 45%, #8ee7ff 100%);
        -webkit-background-clip:text; background-clip:text; color: transparent;
        text-shadow: 0 6px 22px rgba(0,0,0,0.35);
      }
      .watermark {
        font-weight:800; font-size:13px; letter-spacing:.22em; text-transform:uppercase;
        background: linear-gradient(90deg, rgba(255,255,255,0.95), rgba(255,255,255,0.65));
        -webkit-background-clip:text; color: transparent; opacity:.6;
      }
      main {
        position:relative; z-index:2; padding: 10px 22px 22px 22px;
        display:flex; gap:18px; align-items:stretch;
      }
      .left {
        flex: 1 1 auto;
        background: linear-gradient(180deg, rgba(255,255,255,0.06), rgba(255,255,255,0.03));
        border: 1px solid rgba(255,255,255,0.12); border-radius: 16px; padding: 14px 16px;
        box-shadow: 0 14px 36px rgba(0,0,0,0.35);
      }
      .hero {
        font-size:18px; font-weight:900; letter-spacing:.02em; margin-bottom:6px;
        color:#fff; text-shadow: 0 4px 18px rgba(0,0,0,0.45);
      }
      .lead { font-size:16px; line-height:1.6; color: rgba(235,240,255,0.92); }
      .badges { display:flex; gap:10px; margin-top:14px; flex-wrap:wrap; }
      .badge {
        display:inline-flex; align-items:center; gap:8px; padding:8px 12px; border-radius:9999px;
        font-weight:800; letter-spacing:.02em; font-size:13px; user-select:none;
        background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.18); color:#fff;
        box-shadow: inset 0 0 0 1px rgba(255,255,255,0.06), 0 10px 24px rgba(0,0,0,0.35);
      }
      .badge.neon {
        background: color-mix(in lab, var(--accent), #ffffff 10%);
        border-color: color-mix(in lab, var(--accent), #ffffff 40%);
        box-shadow: 0 0 16px color-mix(in lab, var(--accent), #000 10%), 0 8px 24px rgba(0,0,0,0.35);
      }
      .badge .icon { font-size:16px; }
      .right {
        width: 280px; flex: 0 0 280px; position:relative;
        border-radius:16px; overflow:hidden;
        background: linear-gradient(180deg, rgba(255,255,255,0.04), rgba(255,255,255,0.02));
        border: 1px solid rgba(255,255,255,0.12);
        box-shadow: 0 14px 36px rgba(0,0,0,0.35);
        display:grid; place-items:center;
      }
      .emblem {
        position:relative; width: 200px; height:200px; display:grid; place-items:center;
      }
      .ring {
        position:absolute; border-radius:50%; inset:0;
        background: radial-gradient(circle at 50% 50%, color-mix(in lab, var(--accent), #fff 10%), transparent 60%);
        filter: blur(16px); opacity:.5;
      }
      .ring.two { inset: -10px; filter: blur(26px); opacity:.35; background: radial-gradient(circle at 50% 50%, var(--accent2), transparent 60%); }
      .avatar {
        position:relative; width: 148px; height:148px; border-radius:50%;
        border: 2px solid rgba(255,255,255,0.22);
        box-shadow: 0 18px 50px rgba(0,0,0,0.5), 0 0 28px color-mix(in lab, var(--accent), #000 60%);
        overflow:hidden; display:grid; place-items:center; background:#0f1226; color:#a8b5ff; font-size:32px;
      }
      .avatar img { width:100%; height:100%; object-fit:cover; }
      footer {
        position:absolute; right:18px; bottom:14px; font-size:12px; color: rgba(235,240,255,0.75); z-index:2;
      }
    </style>
  </head>
  <body>
    <div class="stars"></div>
    <div class="scan"></div>
    <div class="wrap" id="card">
      <div class="haloA"></div>
      <div class="haloB"></div>

      <header>
        <div class="brand">
          <div class="logo-ring">
            ${
              iconDataUrl
                ? `<img src="${iconDataUrl}" alt="icon">`
                : `<div class="logo-fallback">🎮</div>`
            }
          </div>
          <div class="titles">
            <div class="subtitle">${esc(opts.guildName || "Sunucu")}</div>
            <div class="title">${esc(opts.gameTitle || "İtiraf Paneli")}</div>
          </div>
        </div>
        <div class="watermark">#itiraf</div>
      </header>

      <main>
        <section class="left">
          <div class="hero">Hazır mısın?</div>
          <div class="lead">İtirafını bizimle paylaş; ister anonim ister açık. Moderasyon onayı sonrası toplulukla buluşsun.</div>
          <div class="badges">
            <div class="badge neon"><span class="icon">😶‍🌫️</span> Anonim İtiraf</div>
            <div class="badge"><span class="icon">🗣️</span> Açık İtiraf</div>
            <div class="badge"><span class="icon">🎯</span> Mod Onaylı</div>
          </div>
        </section>
        <aside class="right">
          <div class="emblem">
            <div class="ring"></div>
            <div class="ring two"></div>
            <div class="avatar">${
              iconDataUrl ? `<img src="${iconDataUrl}" alt="icon">` : "🎮"
            }</div>
          </div>
        </aside>
      </main>

      <div class="grid3d"></div>
      <div class="grid-fade"></div>

      <footer>Butonlardan tercih yap ve itirafını gönder</footer>
    </div>
  </body>
  </html>`;

  const browser = await getBrowser();
  const page = await browser.newPage();
  try {
    await page.setViewport({ width, height, deviceScaleFactor: 2 });
    await page.setContent(html, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#card", { timeout: 6000 });
    const card = await page.$("#card");
    if (!card) throw new Error("#card bulunamadı");
    const buffer = await card.screenshot({ type: "png" });
    return Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  } finally {
    await page.close().catch(() => {});
  }
}

module.exports = { renderConfessionImage, renderPanelImage };
