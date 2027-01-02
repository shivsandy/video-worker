# Exporting 15–90 second reels

In Studio, choose Custom animated cast and draft scenes. Edit timeline and voices to assign Aria, Guy, Jenny or Christopher. A voice set directly on a line takes precedence. Validate and estimate, then generate. Auto prefers standard for long clips when storage allows. Checkpointing is optional. Completed procedural chunks of up to 120 frames can be reused for up to three hours within an 8 MB write budget. A retry still encodes the MP4 from the beginning. Reopen a job to renew download links within three hours. Download before expiry. Guy and Christopher are male voices. Jenny and Aria are female voices.

## Local CPU export

Download the storyboard in Studio. In the worker checkout with Node 22, run:

    npm ci
    node tools/local-export.cjs story.json output

Use a new or empty directory. The command accepts a storyboard or a JSON prompt such as {"prompt":"Friends talking in a rainy city","duration":90,"quality":"standard"}. It writes reel.mp4 and captions.srt using the configured local model. External artwork referenced only by a cloud ID must be replaced with bundled art. Embedded sprite strips work offline.

For optional local Piper, set PIPER_BIN to a trusted Piper CLI executable supporting --model and --output-file - for WAV on stdout. Set PIPER_MODEL to a local ONNX path with its matching .onnx.json file. Use PIPER_MODEL_GUY, PIPER_MODEL_ARIA, PIPER_MODEL_JENNY and PIPER_MODEL_CHRISTOPHER to assign distinct models. Use one distinct model per voice. A shared model for multiple voices is rejected. Obtain models separately under their licenses. Missing models or failed synthesis stop the export. The hosted worker ignores these Piper settings.

## Neural CPU export

The production Node worker uses Edge neural speech with its existing private speech cache. It does not download models. A line that fails synthesis stops the render with a retryable error. Use retry_pixel_reel to reuse previously completed speech. An explicit REEL_ALLOW_BASIC_VOICE=1 is for synthetic CI fixtures only.

For local Kokoro, use Python 3.12 in a virtual environment. Install the dependencies below and save the quantized ONNX graph and four matching float32 voice files from [the ONNX model repository](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX). Review model and voice licenses before publishing.

    python -m pip install kokoro-onnx==0.7.0 onnxruntime==1.32.0
    export KOKORO_DIR="$HOME/models/reel-kokoro"
    mkdir -p "$KOKORO_DIR"
    base=https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main
    for file in onnx/model_quantized.onnx voices/am_michael.bin voices/am_fenrir.bin voices/af_heart.bin voices/af_bella.bin
    do
      curl -fL "$base/$file" -o "$KOKORO_DIR/${file##*/}"
    done
    node tools/local-export.cjs story.json output

REEL_PYTHON selects a Python executable. One session loads the voice bank per render, with Christopher mapped to Michael, Guy to Fenrir, Aria to Heart and Jenny to Bella. Kokoro runs first, then configured Piper can retry the entire film if Kokoro fails. Models and generated WAVs stay outside the repo. Use separate output directories. The command also writes audio.json. Do not use private scripts with the public GitHub Actions export.

## Delivery and validation

An optional delivery cue on a scene or dialogue line controls dynamics and pacing without pitch shifts. It is a direction, not native emotional synthesis. The directed mix uses 48 kHz stereo, 160 kbps AAC and a shared clock for SRT and mouth motion. Where word boundaries are missing, timing is estimated from speech activity. PCM checks reject missing speech, silence, non-finite or clipped output, overlapping caption timings and incorrect duration. Repetition, changing voices, low activity, missed impact triggers and music balance are diagnostics. They are not speech recognition or perceptual quality scores.

Run node --test test/*.test.cjs and node tools/qa-matrix.cjs to exercise the network-free fixtures. Run node tools/benchmark.cjs preview for a speech-free encoding baseline. ffprobe validates audio and video metadata in the matrix. Manual listening remains necessary for pronunciation and acting.

## Character motion and collisions

Use procedural mode. Scene actions run once over the scene. For shorter movement, set moves with actor, action, at and duration in seconds. Use sit followed by stand within the same shot. Per-character expressions accept determined, exhausted and confused. Scripted attacks need a target. A counter defense needs at least one second. It splits the interval into an incoming blow and a style-dependent response. The generated story planner allocates exchanges according to shot length. Weaponless finishers can trigger an optional electric, flame or shockwave ability. Power and swift fighters differ in preparation, strength and response.

The renderer samples IK and secondary motion from absolute time. Contacts drive hit-stop, damage and effects. Throws and finishers can destroy nearby props. Damage persists by actor ID, broken props by location, type and coordinates. Actions use approximate hit volumes, and custom keyframes may override the visible limb pose. Capes, wind and debris use lightweight deterministic motion. The cape accessory is available on the procedural body.

For spriteMode "rig", provide the same PNG as strip mode. Center the right-facing rest pose in cell one. Hair, face and torso samples use columns 18–45 and rows 0–14, 16–32 and 39–77 respectively. Transparent pixels are ignored. Explicit colors override samples. This transfers a palette onto the procedural skeleton. Exact artwork and its four authored poses remain available via "strip". Neither mode reconstructs anatomy from a photograph.

Run node --test test/acting.test.cjs for motion checks. Use node tools/qa-matrix.cjs for encoded output. The frames/v5 namespace prevents reuse of old poses.

## Hosted Kokoro and token timing

Set speech_engine to kokoro for on-worker synthesis only, edge for external speech or auto (default) for Kokoro with whole-cast Edge fallback. Automatic fallback sends the text to Edge and emits a warning. Inspect audio.providers, audio.phoneme_lines and audio.phonemes. The last field counts model tokens including punctuation and stress marks. Edge and Piper use estimated timing. One warm instance retains a single CPU model session and four public styles. The cold path downloads about 94 MB of SHA-256 pinned assets from onnx-community/Kokoro-82M-v1.0-ONNX, revision 1939ad2a8e416c0acfeecc08a694d14ef25f2231. No prompts or generated audio are sent for weight retrieval. Free-tier execution limits still apply. Use shorter lines if synthesis exceeds a slot.

This integration uses the Kokoro-82M vocabulary from kokoro-onnx 0.7.0 and ONNX Runtime CPU. On the pinned graph only, expose the existing clipped duration tensor alongside waveform. Normalize token lengths to generated samples, account for padding and tempo, then map English IPA to five mouth poses on the 24 Hz animation timeline. Acoustic energy overrides the pose in silence. Subtitle words use model timing when word counts agree. Other cases use speech activity. Timings are model predictions, not human-labeled acoustic boundaries. Delivery applies punctuation, pacing, emphasis contours, filtering and dynamics without pitch transposition. It cannot guarantee convincing acting or a true whispered voice.

For local use, set KOKORO_DIR as above and REEL_NODE_TTS=1 for the same JS CPU backend. Otherwise use the existing Python Kokoro setup with kokoro-onnx 0.7.0. Both support the pinned graph. Use node --test test/phonemes.test.cjs for alignment tests.

## Stage continuity and layered artwork

A timed walk, run, dash or sprint may include toX (46–314 in logical stage coordinates). Routes cannot cross other actors and must maintain 52 units of separation. Absent explicit marks, timed travel chooses a bounded step. Consecutive shots with the same location and actor IDs inherit end positions and seated state by ID. A new location or a change to the cast resets staging. Contact calculation uses those marks. An uninterrupted grab followed immediately by a throw with the same participants keeps a grip through the boundary. A blocked or dodged grab does not link. An active contact constrains the striking limb before custom pose blending. The other limbs continue to use keyframes.

For spriteMode "layered", use the same 256 × 128 PNG strip. In the first 64 × 128 pose, draw the crown in x 12–51, y 0–15 and the costume panel in x 19–44, y 40–71. Pixels with alpha below 128 are transparent. The renderer caches same-color spans and attaches each layer independently, keeping facial features and limbs animated. Explicit colors change the underlying body. Exact portrait reconstruction and full skeletal extraction from arbitrary photos are unsupported. Old strip and palette modes still work. Test with node --test test/acting.test.cjs.

## Directing a reel

For a procedural scene, set camera to directed to follow the active voice, cut to the listener after the fitted audio and widen during combat. The first scene can open wide. Timed dialogue, named speakers and moves use this mode when camera is omitted. Explicit camera choices win. Wide, shoulder, detail, reaction, high and low are also selectable. Angle and roll use pixel-grid perspective approximations. Preview uses the dialogue windows until audio has been generated. Legacy fixed cameras retain their framing.

Use a setting line followed by separate speaker lines for exact dialogue. Parenthesized delivery is optional. For example

    Rainy street at night. 15 seconds. 2 scenes.
    Mara (hesitant): You never opened my letter.
    Jules: I was waiting for you to come home.

Unlabelled script text supplies setting and timing. Use scene JSON for precise blocking. Unstructured prompts are interpreted with English rules and may require editing. Speaker tags are styled separately in the video and kept plain in SRT. Scene captions set to false suppress both. The v8 cache distinguishes establishing shots and time-dependent orbital diagrams. Old cache versions remain eligible for expiry. Queued and rendering jobs are protected during expiry sweeps, and completed media is protected until the job expiry time.

## Movement and transitions

For walk, run, sprint or dash moves, set optional `stride` to `short`, `regular` (default) or `long`. The route and duration stay fixed. Shorter steps increase cadence. For example, use `{"actor":"lea","action":"walk","at":0,"duration":3,"toX":108,"stride":"short"}`. Keep travel distances realistic for the time available. Foot support uses distance along the route. Landing sounds use the same timing curve. Moves in non-combat idle scenes return to rest. Grounded attacks step back from contact. Jump anticipation and landing are included inside the move duration. Hand and head gestures ease around speech without shifting lip timing. This is a procedural 2D rig. Custom keyframes can override planted feet. Use a rigged character instead of a flat strip for limb animation. New renders use the v9 frame cache.

## Single figure rig and joint tracks

Set `spriteMode` to `cutout` and pass one base64 PNG in `sprite`. Use an authorized front-facing, upright figure against transparency, head centered, arms hanging slightly clear of the body and feet apart. Use 8-bit non-interlaced PNG up to 512 × 1024, 48 KiB, with at least 16 × 48 visible pixels. For best results use pixel artwork around 64 × 128. Studio can prepare larger PNGs locally.

The renderer samples the opaque bounds, shoulder width change and gaps beside the torso. It attaches a crown, chest, upper and lower sleeves, gloves, thighs, shins and boots to the procedural rig. Facial features and proportions are procedural. The rig cannot reconstruct hidden limbs, arbitrary photos, side views or busy backgrounds. Inspect a preview before exporting. The decoded rig is cached per actor in memory and rebuilt from the PNG after a retry. Frame cache v10 separates old poses.

Scene keyframes support optional `part` (body, arms, legs, leftArm, rightArm, leftLeg, rightLeg) and outgoing `easing` (smooth, linear, hold). An omitted part selects the whole body. Enter eight radians in left shoulder/elbow, right shoulder/elbow, left hip/knee, right hip/knee order. Keys must increase in time for each affected limb. Disjoint tracks may share a time. Contact constraints take priority. Outside the track, the actor blends back into procedural movement over 150 ms. Strip mode retains its original four baked poses.

## Procedural environments

Use river, canyon or waterfall alongside existing settings. Harbor has moving water, lighthouse reflections and a passing boat. Station has passing trains. The forest, garden, market and shore include additional scenery. Effects use film time for weather continuity. Negative wind blows toward the left. The scene-level environment object is optional.

```json
{"duration":5,"location":"harbor","action":"idle","camera":"wide","lighting":"dusk","effects":["rain"],"environment":{"seed":22,"wind":0.4,"intensity":1.3,"lightingEnd":"night","switch":{"kind":"lamp","actor":"keeper","at":2}}}
```

Use the same location and seed (integer 0–65535, default 0) to share fixtures and inherit the last lighting when the next shot omits it. Use wind −1 to 1 and intensity 0 to 2. Explicit effects select precipitation. Lamp and gate each have one switch per site. The first use places the switch beside the actor. It appears in earlier shots, initially off or closed. Later presses toggle it in place. Allow 0.4 seconds before and 0.5 seconds after each press. One press per shot. Use a standing jointed actor within 24–54 stage units, idle, talking, gesturing or in standoff without moves, other interactions or keyframes. A gate is a background fixture, not a physical barrier. World geometry is stylized 2D. Cache v11 accounts for film time where animation depends on it.

### Phase 3: local Cycles quality profiles

Export a custom storyboard from the Studio, then run
`node tools/blender-export.cjs storyboard.json empty-output cycles`.
The optional `blender_options` object accepts `style` (classic, feature,
realistic), `denoise` and `atmosphere` (booleans). Preview applies a lightweight FFmpeg noise-reduction filter before captions and uses four samples
for advanced styles; standard/cinematic use 24 or 48 samples. The profiles
add more detailed meshes, skin subsurface scattering, fabric sheen,
procedural bump and terrain variation, water-like reflective surfaces,
depth of field and optional volumetric scattering. No paid API, remote
render farm or reused asset kit is needed. Cycles runs on the local CPU.
Denoising requires a supported Blender build. This is not physically
simulated hair, cloth, water or anatomically realistic human animation.
Visual QA decodes the finished export and reports long black/static
intervals, alongside the exact frame, audio-clock and subtitle checks.
Independent frame ranges can be rendered using BLENDER_WORKERS=2; retries
reuse only that invocation's frames. Job-local intermediate files are removed.

### Secondary motion and private frame workers

Advanced local profiles bake constrained long hair, cape or scarf strips under
gravity, inertia and wind into each shot. Elbow flex drives upper arm volume.
Water uses a moving mesh with gravity-wave dispersion. These approximations
do not solve full garment collisions, biomechanics or volumetric fluid flow.

For optional distributed Cycles rendering, install the same revision at
~/video-worker on each trusted Linux host with Python 3 and Blender 4.3.
Configure SSH aliases, verified host keys and key authentication first.
Set BLENDER_SSH_HOSTS to a comma-separated list of one to eight aliases
only when authorized to send scene geometry to those machines. No host is
provisioned automatically. Only the frame manifest slice and render settings
travel over SSH. Audio, captions and final assembly remain on the coordinator.
Workers use private temporary folders and remove them on normal exit or
handled errors. Unreachable nodes cause one range retry and then fail.
Use local-test as an alias for a local protocol smoke test. A machine crash
requires the host's temporary-file cleanup policy.

### Production checks and simulation limits

The Cycles exporter bakes an anchored 9 × 13 cape grid with stretch, shear,
bending, torso and floor constraints. Movement of feet drives a damped
surface wave simulation, overlaid on directional waves. Upper arm and thigh
volume responds to joint angles with activation and relaxation times.
These are stylized surface effects. They do not model self-collisions,
anatomical tissue, volumetric fluids, or a photoreal human face.

The distributed check builds two disjoint ranges on separate CI runners
from a synthetic fixture and verifies the combined MP4 frame count.
It never sends a private user story or audio to CI. This check exercises
the frame protocol and assembly, independently of SSH host configuration.
