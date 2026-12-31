"""Local CPU speech worker. One model load per film. No downloads or network."""
import json
import hashlib
import os
import sys
import tempfile
import time
import wave
from pathlib import Path

VOICES = {"Christopher": "am_michael", "Guy": "am_fenrir",
          "Aria": "af_heart", "Jenny": "af_bella"}


def kokoro(directory):
    import numpy as np
    import onnxruntime as ort
    ort.disable_telemetry_events()
    from kokoro_onnx import Kokoro
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 2
    graph = bytearray((directory / "model_quantized.onnx").read_bytes())
    # Promote GraphProto value_info to output only on the audited model revision.
    timed = hashlib.sha256(graph).hexdigest() == "fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478"
    if timed:
        graph[92211357] = 0x62
    session = ort.InferenceSession(bytes(graph), opts,
                                   providers=["CPUExecutionProvider"])
    del graph
    with tempfile.TemporaryDirectory() as temp:
        bank = str(Path(temp) / "voices.npz")
        np.savez(bank, **{v: np.fromfile(directory / (v + ".bin"), dtype="<f4").reshape(-1, 1, 256)
                          for v in VOICES.values()})
        model = Kokoro.from_session(session, bank)
        # Materialize before the temporary archive is removed on Windows.
        if timed:
            model.has_timings = True
        archive = model.voices
        model.voices = dict(archive)
        archive.close()

    def synth(line, out):
        data, rate, cues = model.create_timed(line["text"], voice=VOICES[line["name"]],
                                  speed=line.get("speed", 1.0), lang="en-us")
        out.with_suffix(".json").write_text(json.dumps([dict(phoneme=c.phoneme, start=c.start, end=c.end) for c in cues]))
        with wave.open(str(out), "wb") as wav:
            wav.setparams((1, 2, rate, 0, "NONE", "NONE"))
            wav.writeframes((np.clip(data, -1, 1) * 32767).astype("<i2").tobytes())
        return len(data) / rate
    return synth


def main():
    start = time.monotonic()
    directory = Path(os.environ["KOKORO_DIR"])
    out = Path(sys.argv[1])
    synth = kokoro(directory)
    print("load", round(time.monotonic() - start, 3))
    for i, line in enumerate(json.load(sys.stdin)):
        start = time.monotonic()
        seconds = synth(line, out / f"{i}.wav")
        print(line["name"], round(time.monotonic() - start, 3), round(seconds, 3))


if __name__ == "__main__":
    main()
