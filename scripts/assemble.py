"""Assemble one video: stills with slow camera moves + animated clips, cut to the narration,
word-by-word captions, background music, loudness-normalised.

    python scripts/assemble.py output/day-01
    python scripts/assemble.py output/day-01 --captions   (only captions/audio changed: reuse the rendered shots)

Needs in that folder: shots.json, shots/Sxx.png, clips/Cxx.mp4 (for shots with "animate"),
narration.mp3, words.json (from Whisper). Writes final.mp4 and thumb.jpg.
"""
import json, os, re, subprocess, sys, shutil
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIR = Path(sys.argv[1]).resolve()
W, H, FPS = 1080, 1920, 30
MUSIC = ROOT / 'content' / 'brand' / 'music-bouncy.m4a'
MUSIC_UNDER_DB = 22          # music sits this many dB under the voice
TAIL = 0.7                   # seconds held after the last word
YELLOW = {'million', 'millionaire', 'dollars', 'rich', 'poor', 'bread', 'loaf', 'money', 'wealth', 'work',
          'fish', 'rule', 'plow', 'lazy', 'field', 'coin', 'coins', 'candy', 'candies', 'gold', 'palace', 'mill', 'broke', 'win', 'winner',
          'ticket', 'tickets', 'hundred', 'thousand', 'ten', 'empty', 'party', 'nobody', 'everyone'}

def ff(*args):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *map(str, args)], check=True)

def probe_dur(p):
    return float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', str(p)],
                                capture_output=True, text=True, check=True).stdout)

def loudness(p):
    out = subprocess.run(['ffmpeg', '-v', 'info', '-i', str(p), '-af', 'ebur128=framelog=quiet', '-f', 'null', '-'],
                         capture_output=True, text=True).stderr
    return float(re.findall(r'I:\s+(-?[\d.]+) LUFS', out)[-1])

plan = json.loads((DIR / 'shots.json').read_text(encoding='utf-8'))
STYLE = json.loads((ROOT / 'content' / 'styles.json').read_text(encoding='utf-8'))['styles'][plan.get('style', 'toytown')]
CAP = STYLE['captions']
bgr = lambda rgb: rgb[4:6] + rgb[2:4] + rgb[0:2]
shots = sorted(plan['shots'], key=lambda s: s['start'])
words = json.loads((DIR / 'words.json').read_text(encoding='utf-8'))
narr = DIR / 'narration.mp3'
total = min(probe_dur(narr), words[-1]['e'] + 0.4) + TAIL
tmp = DIR / 'build'
video = tmp / 'video.mp4'
reuse = '--captions' in sys.argv and video.exists()
if not reuse:
    shutil.rmtree(tmp, ignore_errors=True); tmp.mkdir()

# ---------- 1. one video segment per shot ----------
MOVES = ['in', 'pan_r', 'in', 'up', 'out', 'pan_l', 'in', 'up']
def render(i, s):
    end = shots[i + 1]['start'] if i + 1 < len(shots) else total
    dur = round(end - s['start'], 3)
    n = max(1, round(dur * FPS))
    seg = tmp / f'seg{i:02d}.mp4'
    clip = DIR / 'clips' / f"C{s['id']:02d}.mp4"
    enc = ['-an', '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', '-r', FPS]
    if s.get('animate') and clip.exists():
        vf = (f'scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},fps={FPS},setsar=1,'
              f'tpad=stop_mode=clone:stop_duration=5')
        ff('-i', clip, '-vf', vf, '-frames:v', n, *enc, seg)
    else:
        img = DIR / 'shots' / f"S{s['id']:02d}.png"
        m = MOVES[i % len(MOVES)]
        Z = STYLE.get('camera', 0.10)  # how far the camera travels
        if m == 'in':
            z, x, y = f'1+{Z}*on/{n}', 'iw/2-(iw/zoom/2)', 'ih/2-(ih/zoom/2)'
        elif m == 'out':
            z, x, y = f'1+{Z}-{Z}*on/{n}', 'iw/2-(iw/zoom/2)', 'ih/2-(ih/zoom/2)'
        elif m == 'pan_r':
            z, x, y = f'1+{Z}', f'(iw-iw/zoom)*on/{n}', 'ih/2-(ih/zoom/2)'
        elif m == 'pan_l':
            z, x, y = f'1+{Z}', f'(iw-iw/zoom)*(1-on/{n})', 'ih/2-(ih/zoom/2)'
        else:  # up
            z, x, y = f'1+{Z}', 'iw/2-(iw/zoom/2)', f'(ih-ih/zoom)*(1-on/{n})'
        vf = (f'scale={W*2}:{H*2}:force_original_aspect_ratio=increase,crop={W*2}:{H*2},'
              f"zoompan=z='{z}':x='{x}':y='{y}':d={n}:s={W}x{H}:fps={FPS},setsar=1")
        ff('-i', img, '-vf', vf, '-frames:v', n, *enc, seg)
    print(f"  shot {s['id']:2d}  {s['start']:6.2f}s  {dur:5.2f}s  {'clip' if s.get('animate') else MOVES[i % len(MOVES)]}")
    return seg

# Shots are independent, so render a few at once (each ffmpeg also uses several threads).
if not reuse:
    with ThreadPoolExecutor(int(os.environ.get('SHOT_JOBS', 4))) as pool:
        segs = list(pool.map(render, range(len(shots)), shots))

    (tmp / 'list.txt').write_text(''.join(f"file '{p.name}'\n" for p in segs))
    ff('-f', 'concat', '-safe', '0', '-i', tmp / 'list.txt', '-c', 'copy', video)

# ---------- 2. captions (1-2 words at a time) ----------
def ts(t):
    t = max(0, t); h = int(t // 3600); m = int(t % 3600 // 60); s = t % 60
    return f'{h}:{m:02d}:{s:05.2f}'

chunks, cur = [], []
for i, w in enumerate(words):
    cur.append(w)
    nxt = words[i + 1] if i + 1 < len(words) else None
    brk = re.search(r'[.,?!]$', w['w']) or len(cur) == 2 or (nxt and nxt['s'] - w['e'] > 0.25) or not nxt
    if brk:
        chunks.append(cur); cur = []
lines = []
for i, c in enumerate(chunks):
    start = c[0]['s']
    end = chunks[i + 1][0]['s'] if i + 1 < len(chunks) else total
    end = min(end, c[-1]['e'] + 0.6)
    parts = []
    for w in c:
        clean = re.sub(r'[^\w\'$,-]', '', w['w']).strip(',')
        word = clean.upper() if CAP['upper'] else clean
        hi, base = bgr(CAP['highlight']), bgr(CAP['color'])
        parts.append(f'{{\\c&H{hi}&}}{word}{{\\c&H{base}&}}' if clean.lower() in YELLOW and hi != base else word)
    lines.append(f'Dialogue: 0,{ts(start)},{ts(end)},Cap,,0,0,0,,'
                 r'{\fscx72\fscy72\t(0,90,\fscx100\fscy100)}' + ' '.join(parts))
ass = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {W}
PlayResY: {H}
WrapStyle: 2

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Cap,{CAP['font']},{CAP['size']},&H00{bgr(CAP['color'])},&H00FFFFFF,&H00000000,&H64000000,0,0,0,0,100,100,2,0,1,{CAP['outline']},{CAP['shadow']},5,60,60,0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
""" + '\n'.join(l.replace(',Cap,,0,0,0,,', ',Cap,,0,0,0,,{\\pos(540,' + str(CAP['y']) + ')}', 1) for l in lines) + '\n'
(tmp / 'captions.ass').write_text(ass, encoding='utf-8')

# ---------- 3. audio: narration + music ducked under it, then loudness ----------
gain = (loudness(narr) - MUSIC_UNDER_DB) - loudness(MUSIC)
audio = tmp / 'audio.m4a'
ff('-i', narr, '-stream_loop', '-1', '-i', MUSIC, '-filter_complex',
   f'[1:a]volume={gain:.2f}dB,afade=t=in:d=0.4,afade=t=out:st={total-1.5:.2f}:d=1.5[m];'
   f'[0:a]apad[v];[v][m]amix=inputs=2:duration=longest:normalize=0,atrim=0:{total:.2f},'
   f'loudnorm=I=-14:TP=-1.5:LRA=11[a]',
   '-map', '[a]', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', audio)

# ---------- 4. burn captions and mux ----------
final = DIR / 'final.mp4'
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', 'video.mp4', '-i', 'audio.m4a', '-vf', 'ass=captions.ass',
                '-map', '0:v', '-map', '1:a', '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p',
                '-c:a', 'copy', '-movflags', '+faststart', '-shortest', str(final)], cwd=tmp, check=True)
ff('-ss', 0.8, '-i', final, '-frames:v', 1, '-q:v', 3, DIR / 'thumb.jpg')
print(f'final.mp4  {probe_dur(final):.2f}s  (music gain {gain:.1f} dB)')
