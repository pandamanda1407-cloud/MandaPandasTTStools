"""Render Belle's two five-second clips and their transparent capture pages."""
import argparse
import math
import random
import shutil
import subprocess
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent
WIDTH, HEIGHT, FPS, FRAMES = 1080, 1920, 30, 150
CLIPS = {
    'hotdogs': ('Belle-Hot-Dog-Rain.webm', ['hotdog'], 13097),
    'sandwiches': ('Belle-Sandwich-Rain.webm', ['triangle', 'sub'], 891129),
}


def clamp(value):
    return max(0, min(1, value))


def choreography(kinds, seed):
    rng = random.Random(seed)
    drops = []
    for wave in range(13):
        lanes = list(range(6))
        rng.shuffle(lanes)
        for j, lane in enumerate(lanes):
            depth = rng.random()
            low, high = (67, 98) if depth < .26 else ((114, 163) if depth < .76 else (173, 222))
            birth = -.37 + wave * .253 + j * .032 + rng.uniform(-.045, .045)
            travel = min(rng.uniform(1.57, 2.20), 5.01 - birth)
            kind = kinds[(j + wave) % len(kinds)]
            drops.append(dict(
                birth=birth, travel=travel, x=(lane + rng.uniform(.14, .86)) * WIDTH / 6,
                width=rng.randint(low, high), drift=rng.uniform(-67, 67),
                phase=rng.random() * math.tau, tempo=rng.uniform(6.5, 9.05),
                sway=rng.uniform(12, 29), tilt=rng.uniform(-10, 10),
                flip=rng.random() < .16, flip_at=rng.uniform(.19, .51),
                sign=rng.choice((-1, 1)), face=(kind, rng.randrange(3), rng.random() < .36)
            ))
    return sorted(drops, key=lambda actor: actor['width'])


def draw_drop(frame, actor, face, t, opacity):
    progress = (t - actor['birth']) / actor['travel']
    if not 0 <= progress <= 1:
        return
    beat = t * actor['tempo'] + actor['phase']
    bounce = math.sin(beat * 1.6) * .05
    x = actor['x'] + actor['drift'] * progress + actor['sway'] * math.sin(beat * .82)
    y = -130 + (HEIGHT + 260) * progress + 9 * math.sin(beat * 1.6)
    angle = actor['tilt'] + 17 * math.sin(beat)
    if actor['flip']:
        turn = clamp((progress - actor['flip_at']) / .37)
        angle += actor['sign'] * 360 * turn * turn * (3 - 2 * turn)
    width = actor['width']
    size = (round(width * (1 + bounce)), round(width * face.height / face.width * (1 - bounce)))
    sprite = face.resize(size, Image.Resampling.LANCZOS).rotate(angle, Image.Resampling.BICUBIC, expand=True)
    if opacity < 1:
        sprite.putalpha(sprite.getchannel('A').point(lambda a: int(a * opacity)))
    frame.alpha_composite(sprite, (round(x - sprite.width / 2), round(y - sprite.height / 2)))


def encode(name, destination, ffmpeg, proofs=None):
    filename, kinds, seed = CLIPS[name]
    actors = choreography(kinds, seed)
    faces = {}
    for kind in kinds:
        for index in range(3):
            face = Image.open(ROOT / 'sprites' / f'{kind}-{index}.webp').convert('RGBA')
            faces[kind,index,False] = face
            faces[kind,index,True] = face.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    destination.mkdir(parents=True, exist_ok=True)
    command = [ffmpeg,'-hide_banner','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgba',
               '-s',f'{WIDTH}x{HEIGHT}','-r',str(FPS),'-i','pipe:0','-an','-c:v','libvpx-vp9',
               '-pix_fmt','yuva420p','-crf','29','-b:v','0','-deadline','good','-cpu-used','5',
               '-row-mt','1','-threads','3','-auto-alt-ref','0',str(destination / filename)]
    with subprocess.Popen(command, stdin=subprocess.PIPE) as proc:
        for k in range(FRAMES):
            t = k / FPS
            opacity = min(clamp(t / .10), clamp((FRAMES - 1 - k) / (FPS * .14)))
            frame = Image.new('RGBA',(WIDTH, HEIGHT))
            if opacity:
                for actor in actors:
                    draw_drop(frame, actor, faces[actor['face']], t, opacity)
            proc.stdin.write(frame.tobytes())
            if proofs and k == 56:
                proof = Image.new('RGBA',frame.size,'#473455')
                proof.alpha_composite(frame)
                proof.thumbnail((360,640))
                proof.save(proofs / (name+'.png'))
        proc.stdin.close()
        if proc.wait():
            raise RuntimeError('Video encoder failed for ' + name)
    print(f'{name}: {len(actors)} drops, {destination / filename}', flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--clip', choices=list(CLIPS))
    parser.add_argument('--out', type=Path, default=ROOT/'public'/'media')
    parser.add_argument('--ffmpeg')
    parser.add_argument('--proofs', type=Path)
    options = parser.parse_args()
    ffmpeg = options.ffmpeg or shutil.which('ffmpeg')
    if not ffmpeg:
        import imageio_ffmpeg
        ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
    for name in ([options.clip] if options.clip else CLIPS):
        encode(name, options.out, ffmpeg, options.proofs)
