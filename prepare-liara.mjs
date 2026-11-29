import fs from "fs";
import path from "path";
import zlib from "zlib";
import { fileURLToPath } from "url";
import * as esbuild from "esbuild";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const backendSrc = path.resolve(__dirname, "public/assets/aistudio/03-server_646f1a75.js");
const frontendSrc = path.resolve(__dirname, "public/assets/aistudio/04-index.source_1ef476c1.html");
const pkgSrc = path.resolve(__dirname, "public/assets/aistudio/05-package_d8788227.json");
const envSrc = path.resolve(__dirname, "public/assets/aistudio/06-env.example_e2fa0811.txt");
const logoPng = path.resolve(__dirname, "public/assets/aistudio/download_c554fe1d.png");

const outBackendDir = path.resolve(__dirname, "liara-export/backend");
const outFrontendDir = path.resolve(__dirname, "liara-export/frontend/src");
const outFrontendDistDir = path.resolve(__dirname, "liara-export/frontend/dist");
const outZipDir = path.resolve(__dirname, "public/deploy-zips");

fs.mkdirSync(outBackendDir, { recursive: true });
fs.mkdirSync(outFrontendDir, { recursive: true });
fs.mkdirSync(path.join(outFrontendDistDir, "icons"), { recursive: true });
fs.mkdirSync(outZipDir, { recursive: true });

if (fs.existsSync(pkgSrc)) {
  fs.copyFileSync(pkgSrc, path.join(outBackendDir, "package.json"));
}
if (fs.existsSync(envSrc)) {
  fs.copyFileSync(envSrc, path.join(outBackendDir, ".env.example"));
}

/* =========================================================================
 * Helper: Pure Node.js Standard ZIP Archive Builder (Deflate + CRC32)
 * ========================================================================= */
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * entries: Array<{ name: string, data: Buffer | string }>
 */
function buildZipBuffer(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name.replace(/\\/g, "/"), "utf8");
    const rawBuf = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(String(entry.data), "utf8");
    const crc = crc32(rawBuf);
    const deflated = zlib.deflateRawSync(rawBuf, { level: 9 });
    const useDeflate = deflated.length < rawBuf.length;
    const compBuf = useDeflate ? deflated : rawBuf;
    const method = useDeflate ? 8 : 0;

    const isAscii = /^[\x00-\x7F]*$/.test(entry.name);
    const gpFlag = isAscii ? 0x0000 : 0x0800;

    // Local file header (30 bytes + name)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // signature
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(gpFlag, 6); // flag
    localHeader.writeUInt16LE(method, 8); // compression method
    localHeader.writeUInt16LE(0, 10); // mod time
    localHeader.writeUInt16LE(0x5821, 12); // mod date
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compBuf.length, 18);
    localHeader.writeUInt32LE(rawBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra len

    localParts.push(localHeader, nameBuf, compBuf);

    // Central directory header (46 bytes + name)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE((3 << 8) | 20, 4); // version made by: Unix (3), spec 2.0
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(gpFlag, 8); // flag
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0x5821, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compBuf.length, 20);
    centralHeader.writeUInt32LE(rawBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra len
    centralHeader.writeUInt16LE(0, 32); // comment len
    centralHeader.writeUInt16LE(0, 34); // disk number
    centralHeader.writeUInt16LE(0, 36); // internal attrs
    centralHeader.writeUInt32LE((0o100644 << 16) >>> 0, 38); // external attrs: regular file rw-r--r--
    centralHeader.writeUInt32LE(offset, 42); // relative offset

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compBuf.length;
  }

  const centralSize = centralParts.reduce((acc, b) => acc + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

/* =========================================================================
 * 1) Bundle latest /server.ts -> liara-export/backend/server.js (v13.11)
 *    CommonJS output compatible with liara-export/backend/package.json & package-lock.json
 *    Preserves exact MongoDB DB/collection (boteh_data) + Finance RBAC + HR + Real SMS
 * ========================================================================= */
const serverTsPath = path.resolve(__dirname, "server.ts");
if (fs.existsSync(serverTsPath)) {
  esbuild.buildSync({
    entryPoints: [serverTsPath],
    bundle: true,
    platform: "node",
    target: ["node18"],
    format: "cjs",
    outfile: path.join(outBackendDir, "server.js"),
    external: ["dotenv", "dotenv/*", "express", "cors", "mongodb", "vite"],
    banner: {
      js: "/* boteh-backend v13.11 — bundled from server.ts (Finance RBAC, HR Payroll, Real SMS, Smart MongoDB DB Picker) */",
    },
    define: {
      "import.meta.url": "undefined",
    },
  });
}

/* =========================================================================
 * 2) Build 100% Self-Contained Zero-CDN dist/index.html (v12.14) directly
 *    from our full React + TypeScript codebase (/src/App.tsx + /src/utils/botehLogic.ts)
 * ========================================================================= */
const logoBase64 = fs.existsSync(logoPng)
  ? "data:image/png;base64," + fs.readFileSync(logoPng).toString("base64")
  : "";

const entryPath = path.resolve(__dirname, "src/__liara_entry.tsx");
const cryptoShimPath = path.resolve(__dirname, "src/__crypto_shim.ts");
fs.writeFileSync(cryptoShimPath, "export default {};\n", "utf8");
const entryCode = `import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";

(window as any).__BOTEH_BOOTED__ = true;
sessionStorage.removeItem("boteh_auto_healed");
const rootEl = document.getElementById("root");
if (rootEl) {
  createRoot(rootEl).render(<App />);
}
`;
fs.writeFileSync(entryPath, entryCode, "utf8");

const buildRes = esbuild.buildSync({
  entryPoints: [entryPath],
  bundle: true,
  minify: true,
  format: "iife",
  target: ["es2018"],
  jsx: "automatic",
  write: false,
  alias: {
    crypto: cryptoShimPath,
  },
  define: {
    "process.env.NODE_ENV": '"production"',
  },
});
fs.unlinkSync(entryPath);
fs.unlinkSync(cryptoShimPath);

const compiledJs = buildRes.outputFiles[0].text;

// Locate compiled Tailwind CSS from dist/assets/
let inlinedCss = "";
const distAssetsDir = path.resolve(__dirname, "dist/assets");
if (fs.existsSync(distAssetsDir)) {
  const cssFiles = fs.readdirSync(distAssetsDir).filter((f) => f.endsWith(".css"));
  inlinedCss = cssFiles
    .map((f) => fs.readFileSync(path.join(distAssetsDir, f), "utf8"))
    .join("\n");
}
if (!inlinedCss) {
  throw new Error("Compiled Tailwind CSS not found in dist/assets/. Run `npm run build` before `node prepare-liara.mjs`.");
}

const builtHtml = `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1"/>
<meta name="theme-color" content="#002D1E"/>
<title>بوته | مدیریت انبار و سفارش</title>
<link rel="manifest" href="/manifest.webmanifest"/>
<link rel="apple-touch-icon" href="/icons/icon-192.png"/>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;500;700;800&family=Lalezar&family=IBM+Plex+Mono:wght@500;600&display=swap"/>
<script>
window.__BOTEH_PRODUCTION__ = true;
window.__BOTEH_API_BASE__ = (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1") ? "" : "https://api.boutehapp.ir";
window.__BOTEH_LOGO_SRC__ = ${JSON.stringify(logoBase64)};
window.__BOTEH_RECOVER_CACHE__ = async function() {
  try {
    if ("serviceWorker" in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      for (const r of regs) await r.unregister();
    }
    if ("caches" in window) {
      const keys = await caches.keys();
      for (const k of keys) await caches.delete(k);
    }
  } catch (e) {}
  window.location.replace(window.location.pathname + "?v=" + Date.now());
};
window.addEventListener("error", function() {
  if (!window.__BOTEH_BOOTED__ && !sessionStorage.getItem("boteh_auto_healed")) {
    sessionStorage.setItem("boteh_auto_healed", "1");
    window.__BOTEH_RECOVER_CACHE__();
  }
});
setTimeout(function() {
  if (!window.__BOTEH_BOOTED__) {
    if (!sessionStorage.getItem("boteh_auto_healed")) {
      sessionStorage.setItem("boteh_auto_healed", "1");
      window.__BOTEH_RECOVER_CACHE__();
      return;
    }
    var r = document.getElementById("root");
    if (r && !r.children.length) {
      r.innerHTML = '<div style="min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;background:#EAF6F3;font-family:Vazirmatn,sans-serif;direction:rtl"><div style="max-width:340px;width:100%;background:#fff;border:1px solid #DCE6D3;border-radius:16px;padding:24px;text-align:center"><div style="font-weight:700;color:#002D1E;margin-bottom:8px">برنامه بالا نیامد</div><div style="font-size:12px;color:#445140;margin-bottom:16px;line-height:1.7">کش مرورگر یا اینترنت همراه دچار اختلال شده است. دکمه زیر کش قدیمی را کامل پاک و برنامه را باز می‌کند.</div><button onclick="window.__BOTEH_RECOVER_CACHE__()" style="width:100%;background:#002D1E;color:#fff;border:none;border-radius:12px;padding:12px;font-size:13px;font-weight:600;cursor:pointer">پاک‌سازی کش و بارگذاری مجدد</button></div></div>';
    }
  }
}, 9000);
</script>
<style>
${inlinedCss}
html,body{margin:0;padding:0;font-family:'Vazirmatn',system-ui,-apple-system,sans-serif}*{box-sizing:border-box}button,input,select,textarea{font-family:inherit}body{background:#EAF6F3}
</style>
</head>
<body>
<div id="root"></div>
<script>
${compiledJs}
</script>
<script>
if ("serviceWorker" in navigator) {
  window.addEventListener("load", function() {
    navigator.serviceWorker.register("/sw.js").catch(function() {});
  });
}
</script>
</body>
</html>`;

fs.writeFileSync(path.join(outFrontendDistDir, "index.html"), builtHtml, "utf8");
fs.writeFileSync(path.join(outFrontendDir, "index.source.html"), fs.readFileSync(path.resolve(__dirname, "src/App.tsx"), "utf8"), "utf8");

// Generate Offline-First PWA sw.js (boteh-shell-v12.21)
const swCode = `const CACHE_NAME = "boteh-shell-v12.21";
const API_CACHE_NAME = "boteh-api-v12.21";
const FONT_CACHE_NAME = "boteh-fonts-v1";
const ASSETS = ["/", "/index.html", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png"];

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS).catch(() => {}))
  );
});

self.addEventListener("activate", (event) => {
  const keep = new Set([CACHE_NAME, API_CACHE_NAME, FONT_CACHE_NAME]);
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => !keep.has(k)).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // CacheFirst for Google Fonts so Persian typography works seamlessly offline
  if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    event.respondWith(
      caches.open(FONT_CACHE_NAME).then((cache) =>
        cache.match(req).then((hit) => {
          if (hit) return hit;
          return fetch(req).then((res) => {
            if (res && res.ok) cache.put(req, res.clone()).catch(() => {});
            return res;
          }).catch(() => hit);
        })
      )
    );
    return;
  }

  // NetworkFirst with offline cache fallback for read-only API calls (cold-storage / weak Wi-Fi)
  if (url.pathname.startsWith("/api/storage/") || url.pathname === "/api/orders") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(API_CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.open(API_CACHE_NAME).then((c) => c.match(req)))
    );
    return;
  }

  if (url.pathname.startsWith("/api/")) return;

  // Network-first for HTML navigation so mobile users always get the freshest build
  if (req.mode === "navigate" || (req.headers.get("accept") || "").includes("text/html")) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put("/index.html", copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match("/index.html") || caches.match(req))
    );
    return;
  }
  event.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
      }
      return res;
    }).catch(() => hit))
  );
});
`;
fs.writeFileSync(path.join(outFrontendDistDir, "sw.js"), swCode, "utf8");

// Generate manifest.webmanifest
const manifestJson = JSON.stringify(
  {
    name: "بوته | مدیریت یکپارچه شعب",
    short_name: "بوته",
    description: "سامانه مدیریت انبار و سفارش مرکزی، منابع انسانی و حقوق، مالی و بستن صندوق شعب بوته",
    lang: "fa",
    dir: "rtl",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#EAF6F3",
    theme_color: "#002D1E",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  },
  null,
  2
);
fs.writeFileSync(path.join(outFrontendDistDir, "manifest.webmanifest"), manifestJson, "utf8");

if (fs.existsSync(logoPng)) {
  fs.copyFileSync(logoPng, path.join(outFrontendDistDir, "icons/icon-192.png"));
  fs.copyFileSync(logoPng, path.join(outFrontendDistDir, "icons/icon-512.png"));
  fs.copyFileSync(logoPng, path.join(outFrontendDistDir, "icons/apple-touch-icon.png"));
}

/* =========================================================================
 * 3) Build Ready-to-Deploy Liara .zip Archives (Root-level entry files, ZERO dotfiles!)
 * ========================================================================= */
const backendCoreEntries = [
  { name: "package.json", data: fs.readFileSync(path.join(outBackendDir, "package.json")) },
  { name: "server.js", data: fs.readFileSync(path.join(outBackendDir, "server.js")) },
];
const backendZipEntries = [...backendCoreEntries];
const pkgLockPath = path.join(outBackendDir, "package-lock.json");
if (fs.existsSync(pkgLockPath)) {
  backendZipEntries.push({ name: "package-lock.json", data: fs.readFileSync(pkgLockPath) });
}

const backendZipBuf = buildZipBuffer(backendZipEntries);
fs.writeFileSync(path.join(outZipDir, "boteh-backend.zip"), backendZipBuf);
fs.writeFileSync(path.join(outZipDir, "boteh-backend-v13.6.zip"), backendZipBuf);

const backendNoLockBuf = buildZipBuffer(backendCoreEntries);
fs.writeFileSync(path.join(outZipDir, "boteh-backend-nolock.zip"), backendNoLockBuf);

const frontendZipEntries = [
  { name: "index.html", data: fs.readFileSync(path.join(outFrontendDistDir, "index.html")) },
  { name: "sw.js", data: fs.readFileSync(path.join(outFrontendDistDir, "sw.js")) },
  { name: "manifest.webmanifest", data: fs.readFileSync(path.join(outFrontendDistDir, "manifest.webmanifest")) },
  { name: "src/index.source.html", data: fs.readFileSync(path.join(outFrontendDir, "index.source.html")) },
];
if (fs.existsSync(logoPng)) {
  const logoBuf = fs.readFileSync(logoPng);
  frontendZipEntries.push(
    { name: "icons/icon-192.png", data: logoBuf },
    { name: "icons/icon-512.png", data: logoBuf },
    { name: "icons/apple-touch-icon.png", data: logoBuf }
  );
}
const frontendZipBuf = buildZipBuffer(frontendZipEntries);
fs.writeFileSync(path.join(outZipDir, "boteh-frontend.zip"), frontendZipBuf);
fs.writeFileSync(path.join(outZipDir, "boteh-frontend-v12.13.zip"), frontendZipBuf);

console.log(
  `✅ Liara ZIPs generated:\n` +
    `   - public/deploy-zips/boteh-backend.zip (${(backendZipBuf.length / 1024).toFixed(1)} KB, entries: ${backendZipEntries.map((e) => e.name).join(", ")})\n` +
    `   - public/deploy-zips/boteh-backend-nolock.zip (${(backendNoLockBuf.length / 1024).toFixed(1)} KB, entries: ${backendCoreEntries.map((e) => e.name).join(", ")})\n` +
    `   - public/deploy-zips/boteh-frontend.zip (${(frontendZipBuf.length / 1024).toFixed(1)} KB)`
);
