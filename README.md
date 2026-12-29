# Pixel Reels worker

The gateway calls POST /api/movie with a bearer WORKER_SECRET. Set that secret on both deployments. Link a private Vercel Blob store to the worker with production OIDC and the REELS prefix (REELS_STORE_ID). The SDK gets credentials in the function context. No public upload fallback.

Send {"async":true,"story":{"prompt":"A knight crosses the castle bridge.","mode":"reel","duration":15}} to submit. Send {"job_id":"..."} to read the same job. Jobs are rendering, done or failed. The asynchronous response uses waitUntil within the function's time limit. It is not a persistent queue. A stalled job reports failure after 310 seconds. Signed GET links last an hour and can be renewed using the job ID. New files have a seven-day TTL. The optional synchronous API remains for clients that supply custom art.

The storyboard accepts 1–18 shots covering 15–60 seconds, at least two seconds each. Provide subtitle, location, action and camera. Optional durations must all sum exactly. Without durations the planner allocates time by spoken word count. Use battle for standoff, dash, clash, transform and finisher, or reel for walk, run, discover and landscape. See reel/plan.cjs for named locations. Timed actions use fixed artwork and camera cues. Custom art is an optional map of art-slug to base64 PNG.

The Node function draws 360×640 frames, scales them to 720×1280 with nearest-neighbor sampling and encodes H.264/AAC at 24 fps. A remote speech service receives narration text. If the service is unavailable, affected scenes use timed captions and the result includes a warning. The Rust /api/render endpoint also supports the older plans and SVG clients.

Install with npm ci. Run node --test test/reel.test.cjs for offline checks. The live browser test is in the gateway repository.

## Render reliability

The initial private job write disallows overwrites. Two submissions with the same request_id share a job. Without a key, identical normalized plans and art reuse the job during retention. Set a fresh request_id to intentionally render again. Treat all IDs as opaque. Progress counts frames sent to FFmpeg, sampled every four seconds and on stage transitions. ETA estimates remaining frame generation only.

Status reads never start work. For a failed job with retryable=true, send {"retry_job_id":"..."} to create one child attempt. Repeated requests for the same parent return that child. A retry of a failed child uses its new ID. Validated plans stay private until success, non-retryable failure or expiry. Speech fragments expire after one day. Interrupted video encoding starts from frame zero. No scheduler runs while idle. Legacy jobs and custom-art submissions lack a recovery plan.

Run node --test test/jobs.test.cjs for storage and concurrency tests with simulated services.
