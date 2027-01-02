# Pixel Reels worker

The gateway calls POST /api/movie with a bearer WORKER_SECRET. Set that secret on both deployments. Link a private Vercel Blob store to the worker with production OIDC and the REELS prefix (REELS_STORE_ID). The SDK gets credentials in the function context. No public upload fallback.

Send {"async":true,"story":{"prompt":"A knight crosses the castle bridge.","mode":"reel","duration":15}} to submit. Send {"job_id":"..."} to read the same job. Jobs are rendering, done or failed. The asynchronous response uses waitUntil within the function's time limit. It is not a persistent queue. A stalled job reports failure after 310 seconds. Signed GET links last up to 45 minutes and can be renewed using the job ID. Previews, final exports and captions expire 45 minutes after completion. Signed links never extend that deadline. The optional synchronous API remains for clients that supply custom art.

The storyboard accepts 1–18 shots covering 15–90 seconds, at least two seconds each. Provide subtitle, location, action and camera. Optional durations must all sum exactly. Without durations the planner allocates time by spoken word count. Use battle for standoff, dash, clash, transform and finisher, or reel for walk, run, discover and landscape. See reel/plan.cjs for named locations. Timed actions use fixed artwork and camera cues. Custom art is an optional map of art-slug to base64 PNG.

The Node function draws 360×640 frames, scales them to 720×1280 with nearest-neighbor sampling and encodes H.264/AAC at 24 fps. A remote speech service receives narration text. If the service is unavailable, affected scenes try local English synthesis before falling back to timed captions and the result includes a warning. The Rust /api/render endpoint also supports the older plans and SVG clients.

Install with npm ci. Run node --test test/reel.test.cjs for offline checks. The live browser test is in the gateway repository.

## Render reliability

The initial private job write disallows overwrites. Two submissions with the same request_id share a job. Without a key, automatic generation creates a new job on every submission. Reuse a key only for network retries of that same submission. Treat all IDs as opaque. Progress counts frames sent to FFmpeg, sampled every four seconds and on stage transitions. ETA estimates remaining frame generation only.

Status reads never start work. For a failed job with retryable=true, send {"retry_job_id":"..."} to create one child attempt. Repeated requests for the same parent return that child. A retry of a failed child uses its new ID. Validated plans stay private until success, non-retryable failure or expiry. Speech fragments are eligible for deletion after 45 minutes. Interrupted video encoding starts from frame zero. Legacy jobs and custom-art submissions lack a recovery plan.

Run node --test test/jobs.test.cjs for storage and concurrency tests with simulated services.

## Quality, retention and storage

Set story.quality to preview (360×640, 12 fps), standard (default, 720×1280, 24 fps) or cinematic (1080×1920, 30 fps). The encoder samples the original 360×640 artwork and 24 fps animation timeline and scales with nearest-neighbor filtering. Every preset includes the full duration and audio. All presets expire after 45 minutes. The worker schedules an expiry sweep via Vercel Queues and uses a one-day Blob TTL as a backstop. Successful jobs discard the script. Supply a fresh request_id for a new render of an expired job. Older records keep their original expiry.

The authenticated movie endpoint accepts operation "usage" (current object bytes in this store against an app budget of 1 GB, excluding transfer and monthly billing metrics), "list" (optional offset, ten most recently updated jobs per page), or "delete" (job_id, original numeric created timestamp and confirm=true). Deletion removes media and metadata. Expiry sweeps include aged voice and frame caches. The worker estimates output size and pauses submissions above 95% of budget. Two private Blob render leases limit concurrent new jobs. The admission check reserves conservative space for another active render, but remains an estimate rather than a billing quota guarantee.

Run node tools/benchmark.cjs after npm ci to measure the three exports offline. Timings omit cloud, storage and voice service calls. Production jobs also report audio_ms, video_ms and upload_ms under timings.


## Phase 3: custom animated cast

Use mode `procedural` for the new shaded pixel characters and layered backgrounds. Character definitions support build, hairstyle, palette and voice, and are reused by ID across scenes. Eight-angle keyframes use radians and chronological seconds within a shot (left shoulder/elbow, right shoulder/elbow, left hip/knee, right hip/knee). Explicit moves use actor, action, at, duration and target for attacks. The timing is deterministic, with approximate two-bone IK, scripted reactions and impact cues shared by audio and video. Cameras support track, close, static, push, pull and pan. Expressions include happy, sad, angry, fear and surprised; lighting includes day, dusk, night and fire. Transitions include cut, fade and wipe.

Omit subtitle for silent shots. To alternate speakers within one shot, provide dialogue entries with speaker, at, duration and text, optionally voice. Use captions:false to disable captions for that shot. Up to 48 spoken lines per render. Mouth shapes approximate English phonemes using word timing and audio amplitude; offline voices provide estimated timing. This is a procedural renderer with stylized geometric pixel sprites, not a neural video generator or full physical simulation. The output presets upscale native 360×640 artwork. Run node --test test/phase3.test.cjs and node tools/phase3-demo.cjs /tmp/reel-review cinematic for a reproducible 36s local QA render.

Phase 3 refinement: use `expressions: [{actor, at, duration, expression}]` to override the scene expression for a specific character on a timed interval. Times are seconds within the shot, ordered and nonoverlapping for each actor (up to 32 cues). Walking groups travel together, attack staging closes the actor/target gap, and tracking frames the group centroid. An explicit empty scene characters array suppresses the default cast.


## Phase 4 operational safeguards

The worker admits at most two concurrent renders using private Blob leases with conditional writes and deletes. A lease is reclaimable after 330 seconds (longer than the 300-second function limit); stale owners cannot delete a newer lease. A busy response uses `RENDER_BUSY` and is retryable with the same request ID. Status and history reads do not acquire a lease. Storage admission reserves another maximum-size export plus overhead, so new renders may pause before the nominal 95% threshold. This limit applies only to the movie worker, not older SVG/local rendering routes, and is an app guard rather than a guarantee about Vercel monthly quota. The renderer skips pixel resampling for identity cameras and stops video encoding after 185 seconds to leave time for final persistence.

The offline matrix `node tools/qa-matrix.cjs` exercises the real worker HTTP handler, actual FFmpeg, private Blob mocks and bundled offline speech for 15s dialogue, 30s combat, 36s cinematic and 60s education, plus silent output. It verifies exact frame count, resolution, H.264/AAC, captions, TTL configuration, idempotency, history, explicit deletion and lease cleanup. The pinned development-only FFprobe package supplies the probe binary to CI. CI executes this alongside the unit tests. No external service or cloud storage is used by the matrix. Production quota and expired-file deletion must be checked separately.


## Maintenance and storage cleanup

Run `npm ci`, `npm audit` and `node tools/qa-matrix.cjs` for reproducible checks. Runtime npm dependencies are pinned to tested versions; FFprobe is a development-only dependency. GitHub CI checks high-severity npm advisories. Local generated media is ignored by Git and Vercel, while existing artwork remains versioned.

Authenticated operation `cleanup_preview` returns eligible count, bytes and a cleanup token for at most 50 stale managed objects. Operation `cleanup` requires `confirm:true` and the fresh `cleanup_token`. It uses conditional ETag deletes and rechecks job state. It selects versioned speech and frame cache entries at least 45 minutes old and nonce-specific exports at least 45 minutes old whose matching job is expired or missing. Active or unexpired videos, legacy media, history, unknown files and leases are excluded. Repeat preview for additional batches. Scheduled expiry independently removes expired job records and media. Abandoned automatic queues become eligible 45 minutes after their admission deadline.

## Phase 5
Authenticated movie operations plan_pixel_story, validate_storyboard, estimate_render_cost, preview_scene and list_pixel_assets accept input in MCP format (scenes, not shots). These operations do not submit jobs. Estimates use rounded processing factors and conservative admission bytes, excluding queue delays. Preview is a single pre-transition frame without mixed audio, mouth timing or caption overlays. The English rule planner recognizes Speaker: lines, locations and action keywords, plus cake and Taj Mahal templates. Check drafts for unsupported directions. Procedural props use the bundled indexed sprite sheet with up to four {id,x,y} entries per scene, in native coordinates (bottom center). Run node --test test/story.test.cjs.

### Phase 6 procedural scenes

Give a character an accessory (cap, scarf, vest, apron or none). For a character with ID chef, merge these fields into a procedural scene.

```json
{"location":"bakery","view":"right","interaction":{"actor":"chef","kind":"stir","prop":"bowl"},"camera":"portrait","transition":"dissolve"}
```

Use hold, lift, crack, stir, pour, hammer or open for one actor per scene. The renderer adds the held prop automatically. Use list_pixel_assets for locations and views. Preview a time inside the scene with preview_scene (zero-based scene_index and at in seconds). Studio numbers scenes from one. Dissolves blend the previous final frame into the next shot over 0.4 seconds during encoding. Still previews omit transitions and audio-driven mouth movement.

Cinematic procedural exports draw on a 540×960 grid and scale 2× to 1080×1920. Previews and standard exports retain the 360×640 grid. Keyframed poses ease into and out of procedural motion over 150 ms on each side of the keyed interval.

### Phase 7 production workflow

Hosted asynchronous renders without raw artwork use the reel-render queue. Messages carry only job and generation IDs. Studio remembers the last job ID locally and monitors automatic jobs with read-only get_pixel_reel. Closing the tab does not stop dispatch. If publishing fails, Studio resumes manual jobs while open. Reopen a manual job to continue. Raw artwork stays on the direct path.

Two private leases limit concurrent renders. Earlier waiting jobs have priority where visible, with no strict FIFO guarantee. Jobs have 20 minutes to start. A worker interrupted beyond its 330-second lease can restart once from the saved storyboard. Explicit failures require a retry. Queue deliveries and Blob operations consume plan quotas. Cancellation requires cancel_pixel_reel with job_id, created and confirm=true. A running encoder stops at its next progress checkpoint. Start a cancelled job again with a new request_id.

Scene caching is disabled. Generated frames and speech stay within the current job.

The optional video-worker Actions workflow is manual and public. Never supply sensitive content. It accepts storyboard JSON with scenes and an explicit public-output choice on main. It exports a one-day artifact without private storage credentials. Vercel does not dispatch private jobs to GitHub.

For rollback, restore the previous ready gateway deployment before the worker. Finish or cancel queued jobs first. Keep storage intact. Verify discovery and production authorization with the gateway tools after restoring.

## MoneyPrinterTurbo MCP + GitHub Actions

This repository now exposes a small remote MCP endpoint at `/api/mcp`. The MCP server does not render video itself. It dispatches a GitHub Actions workflow, and that runner clones the upstream [MoneyPrinterTurbo](https://github.com/harry0703/MoneyPrinterTurbo) repository and runs its CLI. This keeps CPU-heavy rendering on GitHub Actions while the MCP endpoint remains a lightweight control plane.

### MCP tools

- `render_video` — submit either `video_subject` or a prepared `video_script`.
- `render_status` — read the GitHub Actions status and, after a successful run, get a short-lived authenticated download URL for the private artifact ZIP.

### Required environment / repository configuration

Set these Vercel environment variables on the deployed worker:

- `MCP_SECRET` — bearer token required by the MCP endpoint.
- `MCP_DOWNLOAD_SECRET` — optional separate secret used to sign short-lived artifact URLs; defaults to `MCP_SECRET`.
- `GITHUB_ACTIONS_TOKEN` — a GitHub token with Actions: write permission for `shivsandy/video-worker`.

Set this GitHub Actions repository secret:

- `MPT_CONFIG_TOML` — the complete private `config.toml` used by MoneyPrinterTurbo, including the model/material/TTS credentials you want the runner to use. Do not send API keys through MCP tool arguments.

The workflow stores the finished MP4 (and captions when present) as a private Actions artifact for two days. The MCP download endpoint proxies that artifact using the Vercel server's GitHub token, so callers never receive the GitHub token.

### MCP endpoint

Use the deployed HTTPS endpoint:

`https://<your-worker-domain>/api/mcp`

Send the same bearer value as `MCP_SECRET`. The endpoint uses stateless Streamable HTTP / JSON-RPC and exposes only the two render tools above.

### Render flow

`MCP client -> /api/mcp -> GitHub workflow_dispatch -> GitHub Actions -> MoneyPrinterTurbo CLI -> Actions artifact -> /api/render-download`

The upstream project supports direct CLI rendering from a topic or a prepared script, and its current CLI documents `--video-subject`, `--video-script`, and `--stop-at video`. This integration uses those native entry points rather than reimplementing the renderer.

### Phase 4 recovery checks

Terminal writes use conditional versions. A lost acknowledgement triggers a read before retry. Only the same rendering generation may continue writing. A cancellation or replacement wins. Scheduling gets up to three attempts with bounded backoff. If all attempts fail, the worker fails closed and does not publish an export without a cleanup schedule. The expiry sweep also includes late completion metadata for expired videos and skips queued or recently started work. Temporary storage outages can delay cleanup. Signed access ends no later than the recorded expiry.

The offline QA matrix now includes a 90-second, four-role cinematic export. It checks all 2,700 frames, H.264, AAC stereo at 48 kHz, caption generation, duplicate submission, lease release and the 45-minute expiry window. CI uses offline test speech. Use a separate hosted render with speech_engine set to kokoro to verify neural inference.

### Phase 8 speech and mouth timing

Select kokoro for on-worker neural speech with model timing, edge for online speech, or auto to allow hosted Edge fallback. Locally, strict Kokoro requires KOKORO_DIR. Set REEL_NODE_TTS=1 for the Node CPU implementation. Offline mode refuses explicit Edge. Character voices persist across scenes unless overridden per line. Christopher, Guy, Aria and Jenny select Michael, Fenrir, Heart and Bella respectively on Kokoro.

Completed jobs expose audio.cast with speaker, provider, voice ID and line count, plus audio.phoneme_lines and audio.viseme_fps. Mouth samples follow the export clock (12/24/30 fps). Edge timing is estimated. Select a fresh job to regenerate older exports.

### Phase 9 combat choreography

In a procedural scene with two or more jointed actors, open the timeline and expand Combat choreography. Add, edit or remove timed attacks. A grab followed immediately by a throw with the same pair retains the grip. Defense can block, dodge or reserve half a move for a counter (minimum total one second). Validate after editing.

Studio and validate_storyboard report compiled combat outcomes. Scene numbers start at one. Times are seconds relative to the scene. Points use the 360 × 640 logical stage. A dodge has no contact point. A throw reports ground contact after hit-stop. Impact sound, debris, camera and nearby prop damage use the landing event. Cracks persist at their stage positions when a location is revisited. Existing completed exports stay unchanged.

### Phase 10 release checks

New exports run a packet scan with the bundled FFmpeg before upload. The worker checks H.264 dimensions and frame timing, stereo AAC at 48 kHz, audio continuity, and SRT count, order and bounds. The verification object on a completed job reports frames, audio_samples and captions. A packet scan does not establish perceptual quality or decode every frame. The regression matrix separately compares files against FFprobe.

Directed reactions favor the next participant or the previous speaker when available. Planning preserves speech_engine. Choose Kokoro for on-worker synthesis. Auto permits hosted Edge fallback. For local CPU export use Kokoro or Auto with local weights. Explicit Edge requires an online render.

### Live progress for ChatGPT and Studio

Immediately show the private progress_url returned by the MCP gateway. The page polls while visible and provides MP4 and SRT links after completion. Anyone holding the link can read that one job and download its output until expiry. Keep it private. The tracker cannot submit, resume, cancel or delete jobs. Opening it requires no separate Studio token.

Use get_pixel_reel with the original job_id. If a session only exposes generate_2d_video, send prompt get_pixel_reel:JOB_ID with duration 1 and style 32bit. Replace JOB_ID with the original ID. This is a read-only lookup. Never resubmit to check status. For manual queues only, use resume_pixel_reel or reopen the job in authenticated Studio. Chat clients control tool discovery and whether messages can refresh inline. Progress updates are measured checkpoints. Background tabs pause polling. Files expire 45 minutes after completion.

## Creative director v1

Call `plan_pixel_story` with an English prompt. It returns a renderable storyboard separately from an advisory production blueprint. No model call, upload, Blob write or background callback occurs during planning. The connected assistant supplies creative writing and research where available. Studio alone uses the local rule-based draft.

1. Review the blueprint. Omit asset_kit for generated assets.
2. Refine the screenplay with the original prompt, cast, optional roles (id, goal, temperament, relationship) and scenes. Roles guide the assistant and are not included in render jobs. Submit all scene durations or none. Dialogue and sound cues use scene-relative seconds. Sound cues describe intended action onsets, not measured contact frames.
3. Check renderer availability and use procedural mode for depth and voxel scenes.
4. Download the MP4 and captions within 45 minutes of completion. Existing jobs retain their recorded deadlines. Link expiry is enforced independently of queued storage deletion, which can run later. The storage provider's day-based TTL is a backup.

## Assistant asset kits

For optional custom media, plan with asset_kit set to policy wait.

Send the same kit on each call. Inspect `assets.requests` for missing subjects and global zero-based voice lines. Re-plan with the revised kit until `assets.ready`. Planning writes nothing, and returned storyboards contain an empty wait placeholder instead of duplicating media. Replace it with the actual kit before validation and rendering. Choose fallback only with approval. Clients without kits retain existing local behavior.

- Up to 48 files and 512 KiB total JSON, including base64. Each file needs kind, subject and data.
- Character subject is the actor ID. Supply a transparent upright front PNG and optional aligned side and back views using view. Front drives the rig, with side and back used for costume depth. The 16 × 32 × 16 silhouette approximation returns spans of x, y, start depth, length and RGB integer. It is planning geometry.
- Environment subject is a procedural location. Use a 9:16 PNG. PNG limits are 48 KiB each, 512 × 1024, 8-bit noninterlaced.
- Audio is mono signed PCM16LE at 16 kHz, 0.05–10 seconds. Studio converts browser-supported recordings. Voice uses speaker ID or narrator and line. Sound uses effect name and absolute start time at in seconds. Music uses subject “original score” and loops. Only use authorized assets.
- Private job input keeps compact render data for queue recovery. Completed jobs drop the input. Existing 45-minute export retention applies. Saved local kits remain under your control.

## Depth and voxel exports

Use procedural mode and set `renderer` to `3d` for perspective or `2.5d` for orthographic depth. Use `2d` for existing sprites, diagrams and fixed-art scenes. Auto recognizes 3D, voxel, 2.5D and 2D in the brief and otherwise preserves 2D. The same field controls shot previews, MP4s and local exports. Try a 15-second procedural walk through a forest with an orbit camera.

The worker draws cuboids into a depth buffer on the CPU. Perspective orbit turns once per scene. Orthographic shots preserve depth with a fixed viewing angle. Use wide, track, close, high, low, pan, push, pull or directed cameras. The geometry shares stage movement, dialogue timing and impact events with the existing engine. 360 × 640 artwork (540 × 960 for cinematic) scales with nearest-neighbor sampling to the selected output. A flat supplied background serves as the distant sky. Character silhouettes inform palettes and sampled torso blocks, not an exact full-body reconstruction. Props use simple blocks. Lighting, shadows, reflections, fog, clouds of debris and impact damage are approximations. The voxel rig approximates hand interactions and costume details. Choose 2D for those features. No paid service or GPU is required.

Long jobs can exceed free compute capacity. The renderer reports errors instead of switching dimensions. Use local export or the existing manual public workflow for non-private scenes when cloud capacity is constrained. Keep private assets out of public workflow inputs.

For a local geometry review using Blender 4.3, run the following commands. The last argument to the first command is the timeline position in seconds. The snapshot uses CPU Cycles with its own lighting. The production MP4 uses the software renderer with captions, weather and audio.

```sh
node tools/voxel-frame.cjs story.json frame.json 2
blender -b -t 3 --python-exit-code 1 -P tools/blender-voxel.py -- frame.json frame.png
```

## Articulated voxel performance

For 3D and 2.5D procedural scenes, validate the storyboard and open Combat timing in Studio. Choose a contact, dodge or landing to inspect it before export. The preview uses the exact requested pose time without subtitles or mixed speech. A final frame may sample slightly earlier or later at the selected frame rate.

The rig solves shoulders, elbows, wrists, hips, knees and ankles in three dimensions. Per-limb keyframes use the existing eight radians and interpolate without stretching bones. During a confirmed contact the hand or foot follows the planned target, then returns to authored animation. Existing combat styles and defenses drive timing, counters, knockback and linked grabs and throws. Facial expressions, gaze, jaw movement, hair and clothing are procedural. Finger motion is simplified.

The worker checks the attacking endpoint against the oriented head or torso, or a blocking hand, at the planned contact. Confirmed combat rows include limb, contact_at in scene seconds and target_error in stage units. The at field gives landing time for throws. A missed or evaded strike causes no impact cue. This is event-based contact validation, not a continuous rigid-body simulation. Multiple actors may overlap outside attacks. Clothing is animated without cloth collision. The original 2D motion path is unchanged.

### Phase 5 audio

Studio's Soundtrack and effects controls are percentages. In MCP pass
`"audio_mix":{"score":"auto","music":0.76,"effects":0.85,"ambience":0.72}`
on planning, preview or render requests. Keep those settings when submitting the storyboard.
Each level is a relative gain from 0 to 1 before final normalization. Auto follows scene
action and expression. Choose quiet, tension, action or hopeful to lock the mood.
Use off or zero music for no soundtrack, including supplied music. Omit music files in that case.
Music follows speech ducking. A supplied original score loops with overlap.
To replace a hit, send an asset kit sound with the cue's exact effect as subject and
absolute time in seconds (scene start plus cue time, within 40 ms). Other sounds layer in.
Use the existing 16 kHz mono PCM16LE kit format. Review asset requests before rendering.

Cast voice settings take priority for defaults. Otherwise the first explicit line voice
for that speaker becomes the default across scenes. Line overrides still work.
Use speech_engine kokoro for strict local neural speech. Auto permits provider fallback.
The completed job's audio.mix includes mood, levels, scheduled impacts, custom replacements,
footsteps and a speech-to-score energy estimate in dB during active speech.
These are diagnostics, not perceptual quality scores. No new service or dependency is required.
Generated downloads still expire 45 minutes after completion.


## Fresh assistant assets (per-request isolation)

Production renders require a new `asset_kit` with `policy: "wait"`. The assistant must supply character front PNGs, a 9:16 background PNG for each scene location, voice PCM for every dialogue line, music and timed sound effects requested by `plan_pixel_story`. The planner may run without assets to return missing requests; the render rejects missing assets rather than silently substituting cached or generic media. The system cannot attest that the assistant actually generated the supplied bytes; the assistant/client is responsible for gathering them freshly. Explicit retry of the same job can use its isolated queued input, never another job's assets. Shared speech and frame caches are disabled; outputs retain the existing 45-minute expiry. Old legacy cache objects remain subject to managed storage cleanup. The test-only `REEL_ALLOW_BASIC_VOICE=1` flag bypasses the fresh-kit requirement for offline fixture testing and must never be enabled in production.

## Phase 6 quality gates

Every render performs deterministic scene-duration, timeline, and dialogue preflight checks before encoding, followed by frame-count, audio-clock, subtitle-count and nonempty-MP4 checks before uploading. Failed quality gates reject the export instead of publishing it. Successful jobs expose a compact `quality_report` without raw assets. Existing FFmpeg packet verification remains authoritative. This does not measure subjective artistic quality or AI asset originality.

## Automatic scene generation
Omit asset_kit for fresh artwork, speech, score and effects. Battle and reel scenes use the procedural renderer for generated jobs. User-provided art and explicit kit requests stay on their own paths. A job-specific seed varies design details and keeps locations stable across shots. Regeneration is available through plan_pixel_story with a supplied storyboard and zero-based regenerate_scene. It changes the selected camera, transition, scenery seed and eligible gestures, preserving script and timing. Handshake requires two free actors and 2D. Unsupported photorealistic requests need an explicit supported format. This is a rule-based planner.

## Phase 2 rendering
Choose stylized3d for rounded procedural meshes in the cloud. It shares the pose, IK, speech, impact timing and caption pipeline with voxel 3D. Scene cinema settings accept lens (0.8–1.6), light (0.4–1.5), and focus (0.5–1.5, used by Blender). Dolly and crane are 3D camera modes. The preview uses the same native rasterizer as cloud export. This renderer remains stylized and is not photorealistic.

For a private local Blender production export, install Blender 4.3+ and run npm ci, then:
```sh
node tools/blender-export.cjs blender-storyboard.json output cycles
```
Use an empty output directory. Select eevee only on a machine with compatible graphics drivers; cycles runs on CPU. Set BLENDER_BIN to the executable, BLENDER_WORKERS=2 to split independent frame ranges, and BLENDER_DENOISE=1 only when Blender supports OpenImageDenoise. The exporter samples the existing articulated rig for every frame after generating audio and phoneme timing, emits original materials, uses area lights and camera depth of field, and assembles verified MP4 and captions. The frame renderer skips existing finished PNGs when invoked with the same manifest and range. The exporter retries interrupted ranges once using only their own finished PNGs. It waits for all processes to stop before removing temporary files on success or final failure. It does not persist a resumable job between invocations. No script is sent to a public repository or cloud Blender. Use an offline Kokoro installation (KOKORO_DIR, REEL_NODE_TTS=1), or the existing Edge speech path for dialogue. Vercel does not execute Blender.

Direct mode accepts an authenticated POST to /api/movie with operation
direct and a procedural story in input. It streams a verified MP4 without
saving a job. verify_direct runs the same render and returns only its
quality and cleanup report. Both modes require WORKER_SECRET and support
15–60 seconds. Input kits are disabled. Saved jobs still require active
private Blob service. Direct exports cannot be resumed after disconnect.

For direct retries, the Studio creates a fresh UUID v4 in direct_id on
every new submission. Repeating that ID with the same inputs reconstructs
the design in an independent temporary directory. No media is reused.
The gateway relays X-Reel-Bytes for download integrity checks. Update the
worker before the Studio. A suspended store prevents all saved-job
operations even if a usage listing still works.
