// Post-build step: write a real, fully rendered index.html for every route.
//
// GitHub Pages has no SPA rewrite rule. Without a file at each route, every
// URL but "/" is served through 404.html with an HTTP 404 status, so crawlers,
// link previews and uptime checks treat it as dead. Writing index.html at each
// route makes it answer 200.
//
// Each file also carries that route's markup, rendered by
// src/entry-server.tsx (built for Node into dist-ssr/ by `npm run build`),
// and its own title, description, canonical URL and social tags from
// src/data/seo.ts. Search engines and link previews that never run
// JavaScript then see the same page a visitor does.
//
// Routes are cross-checked against public/sitemap.xml and src/data/seo.ts so
// the three can't drift: a mismatch fails the build.

import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");
const indexPath = join(dist, "index.html");
const serverEntry = join(root, "dist-ssr", "entry-server.js");

if (!existsSync(indexPath)) {
  throw new Error(`Expected ${indexPath} to exist — run 'vite build' first.`);
}
if (!existsSync(serverEntry)) {
  throw new Error(`Expected ${serverEntry} to exist — run 'vite build --ssr src/entry-server.tsx --outDir dist-ssr' first.`);
}

const shell = readFileSync(indexPath, "utf8");
const server = await import(pathToFileURL(serverEntry).href);
const { render, ROUTE_META, NOT_FOUND_META, documentTitle, canonicalUrl } = server;

const sitemap = readFileSync(join(root, "public", "sitemap.xml"), "utf8");
const sitemapPaths = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(
  (m) => new URL(m[1]).pathname.replace(/\/$/, "") || "/",
);

const app = readFileSync(join(root, "src", "App.tsx"), "utf8");
const routerPaths = [...app.matchAll(/<Route\s+path="([^"]+)"/g)]
  .map((m) => m[1])
  .filter((p) => p !== "*");

const metaPaths = Object.keys(ROUTE_META);

const drift = [];
for (const p of routerPaths) {
  if (!sitemapPaths.includes(p)) drift.push(`  in router but not sitemap: ${p}`);
  if (!metaPaths.includes(p)) drift.push(`  in router but not src/data/seo.ts: ${p}`);
}
for (const p of sitemapPaths) {
  if (!routerPaths.includes(p)) drift.push(`  in sitemap but not router: ${p}`);
}
for (const p of metaPaths) {
  if (!routerPaths.includes(p)) drift.push(`  in src/data/seo.ts but not router: ${p}`);
}
if (drift.length > 0) {
  throw new Error("Route drift between src/App.tsx, public/sitemap.xml and src/data/seo.ts:\n" + drift.join("\n"));
}

function escapeHtml(value) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Replace a <meta> tag's content, or add the tag before </head>. */
function setMeta(html, attribute, key, content) {
  const tag = `<meta ${attribute}="${key}" content="${escapeHtml(content)}" />`;
  const pattern = new RegExp(`<meta\\s+${attribute}="${key.replace(/[.:]/g, "\\$&")}"[^>]*>`);
  return pattern.test(html) ? html.replace(pattern, tag) : html.replace("</head>", `    ${tag}\n  </head>`);
}

function setCanonical(html, href) {
  const tag = `<link rel="canonical" href="${escapeHtml(href)}" />`;
  const pattern = /<link\s+rel="canonical"[^>]*>/;
  return pattern.test(html) ? html.replace(pattern, tag) : html.replace("</head>", `    ${tag}\n  </head>`);
}

function removeCanonical(html) {
  return html.replace(/\s*<link\s+rel="canonical"[^>]*>/, "");
}

function withHead(html, meta, { url, robots }) {
  const title = documentTitle(meta);
  let out = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtml(title)}</title>`);
  out = setMeta(out, "name", "description", meta.description);
  out = setMeta(out, "name", "robots", robots);
  out = setMeta(out, "property", "og:title", title);
  out = setMeta(out, "property", "og:description", meta.description);
  out = setMeta(out, "name", "twitter:title", title);
  out = setMeta(out, "name", "twitter:description", meta.description);
  if (url) {
    out = setMeta(out, "property", "og:url", url);
    out = setCanonical(out, url);
  } else {
    out = removeCanonical(out);
  }
  return out;
}

const ROOT_DIV = '<div id="root"></div>';
if (!shell.includes(ROOT_DIV)) {
  throw new Error(`dist/index.html no longer contains ${ROOT_DIV}; update prerender-routes.mjs.`);
}

for (const route of routerPaths) {
  const markup = render(route);
  if (!/<h1[\s>]/.test(markup)) {
    throw new Error(`Rendering ${route} produced no <h1>; the static page would be empty.`);
  }
  const page = withHead(shell, ROUTE_META[route], {
    url: canonicalUrl(route),
    robots: "index, follow, max-image-preview:large",
  }).replace(ROOT_DIV, `<div id="root">${markup}</div>`);

  const target = route === "/" ? indexPath : join(dist, route, "index.html");
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, page);
  console.log(`  prerendered ${route === "/" ? "" : route}/index.html -> 200 (${Math.round(markup.length / 1024)} kB of markup)`);
}

// Genuinely unknown paths still fall through to the client router here, and
// this one correctly keeps its 404 status. It stays an empty shell (the
// client renders the not-found page) and is kept out of the index.
writeFileSync(join(dist, "404.html"), withHead(shell, NOT_FOUND_META, { url: null, robots: "noindex" }));
console.log("  wrote 404.html (unknown paths, stays 404, noindex)");
