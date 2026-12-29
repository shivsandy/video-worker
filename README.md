# Video Worker

CPU-only 2D animation worker for Vercel. It renders a lightweight animated SVG from JSON without a GPU or paid video-generation API.

## Endpoint

```text
POST /api/render
Authorization: Bearer $WORKER_SECRET
Content-Type: application/json
```

Example body:

```json
{
  "title": "How rain forms",
  "duration": 10,
  "width": 1280,
  "height": 720,
  "background": "#101827",
  "accent": "#5eead4"
}
```

The response contains an animated SVG. This first worker is intentionally small and CPU-friendly. MP4 encoding and a richer scene DSL can be added later; Vercel Functions are limited to request-driven execution and are not persistent workers.

## Deploy

Create a separate GitHub repository named `video-worker`, import it into Vercel, and add the `WORKER_SECRET` Production environment variable. Vercel's native Rust runtime is currently in beta on all plans.
