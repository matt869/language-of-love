# Language of Love

An interactive 3D WebGL floral sculpture built with **React**, **Three.js**, and **Vite**, rendering **"I love you" 22,186 times across 117 languages** onto blooming **Rose** and **Peony** botanical geometries.

## Features

- **Two 3D Botanical Modes** (`Rose | Peony` switcher or `?flower=rose` / `?flower=peony`):
  - **Rose**: Sculpted high-centered ruby-crimson spiral goblet with stem thorns, 3-leaflet rose sprays, and rose-gold stamen halo.
  - **Peony**: Compact green-wrapped marble bud unfolding into a plump coral-blush-cream hemisphere with butter-gold stamen crown, 5-leaflet sprays, and an arching companion side-bud.
- **22,186 Instanced Word Quads**: Single-draw-call GPU shader rendering a high-DPI `4092 × 2046` serif texture atlas across 117 native scripts.
- **4-Stage Choreographed Tour**: `bud` → `stem` → `bloom` → `quote`, plus interactive timeline scrubbing, live language whisper ticker, mouse breeze parallax, and `OrbitControls`.

## Local Development

```bash
npm install
npm run dev
```

Build for production:

```bash
npm run build
npm run preview
```

## Free Deployment on Cloudflare Workers (Static Assets)

### Option A: Connect GitHub Directly in Cloudflare Dashboard (Recommended)
1. Open the [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Workers & Pages** → **Create** → **Import a repository** and select `matt869/language-of-love`.
2. Leave the default deploy command (`npx wrangler deploy`) — [wrangler.toml](wrangler.toml) automatically runs `npm run build` and deploys `./dist` as a static SPA with `not_found_handling = "single-page-application"`.
3. Click **Save and Deploy** — Cloudflare gives you a free `*.workers.dev` URL and auto-deploys every push.

### Option B: Deploy via GitHub Actions (`.github/workflows/deploy-cloudflare.yml`)
The included workflow runs `npm ci` + `npm run build` on every push and pull request. To also deploy directly from GitHub Actions, add two repository secrets under **Settings → Secrets and variables → Actions**:
- `CLOUDFLARE_API_TOKEN`
- `CLOUDFLARE_ACCOUNT_ID`
