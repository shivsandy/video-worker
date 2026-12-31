"""Local CPU speech worker. One model load per film. No downloads or network."""
import json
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
    session = ort.InferenceSession(str(directory / "model_quantized.onnx"), opts,
                                   providers=["CPUExecutionProvider"])
    with tempfile.TemporaryDirectory() as temp:
        bank = str(Path(temp) / "voices.npz")
        np.savez(bank, **{v: np.fromfile(directory / (v + ".bin"), dtype="<f4").reshape(-1, 1, 256)
                          for v in VOICES.values()})
        model = Kokoro.from_session(session, bank)
        # Materialize before the temporary archive is removed on Windows.
        archive = model.voices
        model.voices = dict(archive)
        archive.close()

    def synth(line, out):
        data, rate = model.create(line["text"], voice=VOICES[line["name"]],
                                  speed=line.get("speed", 1.0), lang="en-us")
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
