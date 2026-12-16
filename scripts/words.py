"""Word timestamps for a narration file -> words.json (faster-whisper, numpy input to dodge the PyAV bug)."""
import sys, json, subprocess, wave, numpy as np
from faster_whisper import WhisperModel

src, out = sys.argv[1], sys.argv[2]
wav = out + '.16k.wav'
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', src, '-ac', '1', '-ar', '16000', wav], check=True)
with wave.open(wav) as w:
    audio = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768
model = WhisperModel('small.en', device='cpu', compute_type='int8')
segs, _ = model.transcribe(audio, word_timestamps=True, language='en', beam_size=5)
words = [{'w': w.word.strip(), 's': round(w.start, 3), 'e': round(w.end, 3)} for s in segs for w in s.words]
json.dump(words, open(out, 'w'), indent=0)
print(len(words), 'words, last ends at', words[-1]['e'])
