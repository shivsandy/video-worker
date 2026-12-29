# Video Worker

CPU-only 8-bit retro cartoon animation worker for Vercel. It renders lightweight pixel-art animated SVG scenes from JSON without a GPU or paid video-generation API.

## Endpoint

```text
POST /api/render
Authorization: Bearer $WORKER_SECRET
Content-Type: application/json
```

Example body:

```json
{
  "title": "A rainy day",
  "scenes": [
    {
      "duration": 5,
      "background": "#101827",
      "subtitle": "The clouds gather",
      "characters": [
        { "name": "Mia", "x": 35, "y": 68, "color": "#5eead4", "action": "wave" }
      ],
      "props": [
        { "kind": "cloud", "x": 75, "y": 20, "color": "#dbeafe" }
      ]
    },
    {
      "duration": 5,
      "background": "#172554",
      "subtitle": "Rain begins to fall",
      "characters": [
        { "name": "Mia", "x": 60, "y": 68, "color": "#f9a8d4", "action": "talk" }
      ],
      "props": [
        { "kind": "tree", "x": 82, "y": 78, "color": "#4ade80" }
      ]
    }
  ]
}
```

The default `style` is `retro`; `32bit` and `modern` use the smoother vector character renderer. Retro characters support `idle`, `walk`, `talk`, and `wave` actions. Props currently include `cloud`, `tree`, and `star`. The response contains an animated SVG. MP4 encoding and local Piper narration are the next worker extensions; Vercel Functions are limited to request-driven execution and are not persistent workers.

## Deploy

Create a separate GitHub repository named `video-worker`, import it into Vercel, and add the `WORKER_SECRET` Production environment variable. Vercel's native Rust runtime is currently in beta on all plans.

## Private Reel rendering

The authenticated Rust planner accepts style reel for exactly 60 seconds. The separate Node function POST /api/movie accepts the timed story and optional base64 art map via the trusted gateway. It uses meSpeak, the bundled DejaVu font and FFmpeg to render 720×1280 H.264/AAC at 24 fps and streams the MP4 with an X-Captions base64 SRT header. Output files live only in a per-request temporary directory, removed after streaming. No automatic local render or paid fallback. Keep WORKER_SECRET private. Install dependencies using npm ci.
