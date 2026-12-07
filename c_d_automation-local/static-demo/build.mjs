// Builds a single self-contained HTML file of the frontend with the simulated API inlined.
// Usage (after ../setup.sh):  node build.mjs [org name]
// Output: out/demo-comercial.html  (opens by double-click, no server, no internet needed)
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const aqui = dirname(fileURLToPath(import.meta.url));
const frontend = join(aqui, "..", "upstream", "frontend");
const tmp = join(aqui, ".build");
rmSync(tmp, { recursive: true, force: true });

// Same build as upstream (vite, demo mode), output outside the upstream tree.
execFileSync(join(frontend, "node_modules", ".bin", "vite"), ["build", "--mode", "demo", "--outDir", tmp, "--emptyOutDir", "--logLevel", "warn"], {
  cwd: frontend, stdio: "inherit",
  env: { ...process.env, VITE_DEMO_LOCAL: "true", VITE_API_URL: "http://localhost:8000" },
});

const assets = join(tmp, "assets");
const lerAsset = (href) => readFileSync(join(tmp, href.replace(/^\//, "")));
const mime = { svg: "image/svg+xml", png: "image/png", woff2: "font/woff2", woff: "font/woff", jpg: "image/jpeg", ico: "image/x-icon" };
const dataUri = (href) => `data:${mime[href.split(".").pop()] ?? "application/octet-stream"};base64,${lerAsset(href).toString("base64")}`;
const inlineUrls = (css) => css.replace(/url\((['"]?)(\/assets\/[^'")]+)\1\)/g, (_, q, h) => `url(${dataUri(h)})`);

let html = readFileSync(join(tmp, "index.html"), "utf8");
const scripts = [];
html = html.replace(/<script type="module" crossorigin src="([^"]+)"><\/script>/g, (_, src) => {
  scripts.push(lerAsset(src).toString("utf8").replace(/<\/script/gi, "<\\/script"));
  return "";
});
html = html.replace(/<link rel="stylesheet" crossorigin href="([^"]+)">/g, (_, href) => `<style>${inlineUrls(lerAsset(href).toString("utf8")).replace(/<\/style/gi, "<\\/style")}</style>`);
html = html.replace(/<link rel="modulepreload"[^>]*>/g, "");
html = html.replace(/<link rel="icon"[^>]*href="(\/[^"]+)"[^>]*>/g, (m, h) => m.replace(h, dataUri(h)));
if (/\/assets\//.test(html.replace(/data:[^"')]+/g, ""))) throw new Error("asset reference left un-inlined");

// Embed the Google Fonts the page uses (latin subsets only) so the file works offline.
const fontes = html.match(/<link\s+href="(https:\/\/fonts\.googleapis\.com\/css2[^"]+)"\s+rel="stylesheet"\s*\/?>/);
if (fontes) {
  try {
    const ua = { "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36" };
    const css = await (await fetch(fontes[1].replace(/&amp;/g, "&"), { headers: ua })).text();
    const blocos = css.split("}").filter((b) => /\/\* latin \*\//.test(b) && b.includes("@font-face"));
    let embutido = "";
    for (const b of blocos) {
      const url = b.match(/url\((https:[^)]+)\)/)[1];
      const dados = Buffer.from(await (await fetch(url)).arrayBuffer()).toString("base64");
      embutido += b.replace(url, `data:font/woff2;base64,${dados}`) + "}\n";
    }
    html = html.replace(fontes[0], () => `<style>${embutido}</style>`).replace(/<link rel="preconnect"[^>]*>/g, "");
  } catch (e) {
    console.warn("Fonts not embedded (offline?): the page will load them from Google Fonts.", e.message);
  }
}

html = html.replace(/(<title>[^<]*<\/title>)/, (t) => `${t}\n    <meta name="claude:search" content="Interactive demo of a B2B sales prospecting platform: AI agents find and score buyer companies, a coordinator triages them by tier, and sellers take the approved ones. Pick a demo user and click through campaigns, triage boards, approach sheets and the audit log. Dark dashboard with red accents; all data is fictitious." />`);

let mock = readFileSync(join(aqui, "mock-api.js"), "utf8");
if (process.argv[2]) mock = mock.replace(/var ORG_NOME = "[^"]*";/, `var ORG_NOME = ${JSON.stringify(process.argv[2])};`);
html = html.replace("</head>", () => `<script>${mock}</script>\n</head>`);
html = html.replace("</body>", () => `<script type="module">${scripts.join("\n")}</script>\n</body>`);

mkdirSync(join(aqui, "out"), { recursive: true });
const destino = join(aqui, "out", "demo-comercial.html");
writeFileSync(destino, html);
rmSync(tmp, { recursive: true, force: true });
console.log(`${destino} (${(html.length / 1024).toFixed(0)} KB)`);
