# Exporting 15–90 second reels

In Studio, choose Custom animated cast and draft scenes. Edit timeline and voices to assign Aria, Guy, Jenny or Christopher. A voice set directly on a line takes precedence. Validate and estimate, then generate. Auto prefers standard for long clips when storage allows. Checkpointing is optional. Completed procedural chunks of up to 120 frames can be reused for up to three hours within an 8 MB write budget. A retry still encodes the MP4 from the beginning. Reopen a job to renew download links within three hours. Download before expiry. Guy and Christopher are male voices. Jenny and Aria are female voices.

## Local CPU export

Download the storyboard in Studio. In the worker checkout with Node 22, run:

    npm ci
    node tools/local-export.cjs story.json output

Use a new or empty directory. The command accepts a storyboard or a JSON prompt such as {"prompt":"Friends talking in a rainy city","duration":90,"quality":"standard"}. It writes reel.mp4 and captions.srt using bundled offline voices. External artwork referenced only by a cloud ID must be replaced with bundled art. Embedded sprite strips work offline.

For optional local Piper, set PIPER_BIN to a trusted Piper CLI executable supporting --model and --output_file - for WAV on stdout. Set PIPER_MODEL to a local ONNX path with its matching .onnx.json file. Use PIPER_MODEL_GUY, PIPER_MODEL_ARIA, PIPER_MODEL_JENNY and PIPER_MODEL_CHRISTOPHER to assign distinct models. A single shared model gives all speakers the same voice. Obtain models separately under their licenses. Missing models or failed synthesis fall back to bundled speech. The hosted worker ignores these Piper settings.
