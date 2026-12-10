# Web MA Miftahul Huda

Website MA Miftahul Huda (masmifhda.sch.id): Astro + Tailwind, konten
Markdown/JSON di `src/content`, diedit lewat TinaCloud (`/admin`),
data pendaftaran di Turso (LibSQL). Detail arsitektur dan setup: lihat
[ORIENTASI.md](ORIENTASI.md).

## Perintah

| Perintah                | Fungsi                                              |
| :---------------------- | :-------------------------------------------------- |
| `npm install`           | Install dependensi                                  |
| `npm run dev`           | Dev server (Tina + Astro) di `localhost:4321`       |
| `npm run build`         | Build Astro saja ke `./dist/` (tanpa `/admin`)      |
| `npm run build:with-tina` | Build resmi deploy: Tina admin + Astro ke `./dist/` |
| `npm run check`         | Type-check Astro (`astro check`)                    |
| `npm run preview`       | Preview build lokal                                 |

## Environment

Salin `.env.example` ke `.env` untuk lokal. Di Cloudflare Pages isi
environment variables yang sama untuk Production:

- Runtime: `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `ADMIN_USERNAME`,
  `ADMIN_PASSWORD_HASH` (buat dengan `node scripts/hash-admin-password.mjs`),
  `SESSION_SECRET`.
- Build-time TinaCloud: `TINA_CLIENT_ID`, `TINA_TOKEN`. Wajib untuk
  `build:with-tina`; tanpa keduanya build Tina gagal
  ("Missing clientId, token") dan `/admin` tidak ter-generate.

Jangan commit nilai env asli ke Git.
