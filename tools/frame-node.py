"""Run on a trusted Blender host via SSH. One invocation owns one range."""
import json
import os
import pathlib
import struct
import subprocess
import sys
import tempfile

def render(stream, out):
    config = json.loads(stream.readline(8192))
    width,height,fps,count = (config[k] for k in ('width','height','fps','count'))
    if (width,height,fps) not in [(360,640,12),(720,1280,24),(1080,1920,30)] or not 1 <= count <= 2700:
        raise ValueError('Invalid frame range')
    with tempfile.TemporaryDirectory(prefix='frame-range-') as folder:
        root = pathlib.Path(folder)
        (root/'settings.json').write_text(json.dumps(config['settings']))
        with (root/'frames.jsonl').open('wb') as manifest:
            for _ in range(count):
                line = stream.readline(4194304)
                if not line.endswith(b'\n'):
                    raise ValueError('Incomplete range')
                manifest.write(line)
        script = pathlib.Path(__file__).resolve().with_name('blender-animation.py')
        subprocess.run(['blender','-b','--factory-startup','--python-exit-code','1','--python',str(script),'--',
                        str(root/'frames.jsonl'),folder,'cycles',str(width),str(height),str(fps),'0',str(count)],
                       check=True,stdout=subprocess.DEVNULL,timeout=7200)
        for i in range(count):
            data = (root/f'{i:06d}.png').read_bytes()
            out.write(struct.pack('!I',len(data)))
            out.write(data)
        out.flush()

if __name__ == '__main__':
    render(sys.stdin.buffer,sys.stdout.buffer)
