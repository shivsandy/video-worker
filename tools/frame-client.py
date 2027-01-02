"""Send geometry only to an explicitly configured trusted SSH alias."""
import json
import os
import pathlib
import re
import struct
import subprocess
import sys

def dispatch(host, folder, width, height, fps, start, end):
    if not re.fullmatch('[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}',host):
        raise ValueError('Use an SSH config host alias')
    root = pathlib.Path(folder)
    settings = json.loads((root/'settings.json').read_text())
    settings['frame_offset'] = start
    config = dict(width=width,height=height,fps=fps,count=end-start,settings=settings)
    command = ['ssh','-T','-oBatchMode=yes','-oStrictHostKeyChecking=yes','-oConnectTimeout=15',
               '-oServerAliveInterval=30','-oServerAliveCountMax=3',host,'python3 ~/video-worker/tools/frame-node.py']
    if host=='local-test':
        command = [sys.executable,str(pathlib.Path(__file__).with_name('frame-node.py'))]
    with subprocess.Popen(command,stdin=subprocess.PIPE,stdout=subprocess.PIPE) as proc:
        try:
            proc.stdin.write((json.dumps(config)+'\n').encode())
            with (root/'frames.jsonl').open('rb') as manifest:
                for i,line in enumerate(manifest):
                    if i>=end: break
                    if i>=start: proc.stdin.write(line)
            proc.stdin.close()
            for i in range(start,end):
                size, = struct.unpack('!I',proc.stdout.read(4))
                if not 40 <= size <= width*height*5+65536:
                    raise ValueError('Invalid frame size')
                data = proc.stdout.read(size)
                if len(data)!=size or not data.startswith(b'\x89PNG\r\n\x1a\n') or struct.unpack('!II',data[16:24])!=(width,height) or data[-8:-4]!=b'IEND':
                    raise ValueError('Invalid PNG frame')
                temp = root/f'{i:06d}.partial'
                temp.write_bytes(data)
                os.replace(temp,root/f'{i:06d}.png')
            if proc.wait(timeout=30): raise RuntimeError('Frame node failed')
        finally:
            if proc.poll() is None: proc.kill()

if __name__=='__main__':
    dispatch(sys.argv[1],sys.argv[2],*map(int,sys.argv[3:]))
