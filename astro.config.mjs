// @ts-check
import { defineConfig } from "astro/config";
import tailwindcss from "@tailwindcss/vite";
import cloudflare from "@astrojs/cloudflare"
import alpinejs from "@astrojs/alpinejs";
import sitemap from "@astrojs/sitemap";
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
// Membaca siteUrl dari website.json
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const websiteConfigPath = join(__dirname, 'src/content/settings/website.json');
const websiteConfig = JSON.parse(readFileSync(websiteConfigPath, 'utf-8'));
// Mengambil siteUrl dari seo.siteInfo.siteUrl, dengan fallback jika tidak ada
const siteUrl = websiteConfig?.seo?.siteInfo?.siteUrl || 'https://example.com';
// Pastikan URL berakhir dengan /
const normalizedSiteUrl = siteUrl.endsWith('/') ? siteUrl : `${siteUrl}/`;

// Keep non-public posts out of the sitemap (same visibility rule as the site).
const hiddenPostPaths = new Set();
for (const file of readdirSync(join(__dirname, 'src/content/posts'))) {
  if (!/\.mdx?$/.test(file)) continue;
  const text = readFileSync(join(__dirname, 'src/content/posts', file), 'utf-8');
  const fm = text.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? '';
  const field = (/** @type {string} */ name) => fm.match(new RegExp(`^${name}:\\s*['"]?([^'"\\r\\n]+)`, 'm'))?.[1]?.trim();
  const status = field('status') || 'published';
  const pubValue = field('pubdate');
  const pub = pubValue ? new Date(pubValue) : null;
  const schedValue = field('scheduledTime');
  const sched = schedValue ? new Date(schedValue) : null;
  const now = new Date();
  const visible = !(pub && pub > now) && (status === 'published' || (status === 'scheduled' && sched && sched <= now));
  if (!visible) hiddenPostPaths.add(`/posts/${(field('category') || 'news').toLowerCase()}/${file.replace(/\.mdx?$/, '')}/`);
}
// https://astro.build/config
export default defineConfig({
  site: normalizedSiteUrl,
  vite: {
    plugins: [tailwindcss()],
  },
  output: "server",
  adapter: cloudflare(),
  // /latest-posts duplikat /posts/latest (yang punya pagination): konsolidasi 301.
  redirects: { '/latest-posts': '/posts/latest/' },
  integrations: [alpinejs(), sitemap({ filter: (page) => {
    const path = new URL(page).pathname;
    if (hiddenPostPaths.has(path)) return false;
    // Halaman privat/duplikat tidak masuk sitemap (noindex di halaman itu sendiri).
    return !/^\/(dashboard|admin)(\/|$)/.test(path) && !path.startsWith('/pendaftaran/status');
  } })],
});