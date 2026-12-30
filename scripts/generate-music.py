"""Original music for the football screens, synthesised from scratch: no samples, no third parties.

    python scripts/generate-music.py      (needs numpy and ffmpeg)

Notes and reverb wrap around the end of each piece, so the loop has no seam.
"""
import os, subprocess
from multiprocessing import Process
import numpy as np

SR = 48000
OUT = os.path.join(os.path.dirname(__file__), '..', 'frontend', 'public', 'media', 'music')
NOTES = dict(C=0, Db=1, D=2, Eb=3, E=4, F=5, Gb=6, G=7, Ab=8, A=9, Bb=10, B=11)
hz = lambda n: 440 * 2 ** ((NOTES[n[:-1]] + 12 * (int(n[-1]) + 1) - 69) / 12)


class Song:
    def __init__(self, bpm, bars, seed):
        self.beat = 60 / bpm
        self.n = round(bars * 4 * self.beat * SR)
        self.dry, self.wet = np.zeros((2, self.n)), np.zeros((2, self.n))
        self.rng = np.random.default_rng(seed)

    def put(self, wave, at, gain=1., pan=0., send=.2):
        wave = np.atleast_2d(wave)
        if len(wave) == 1: wave = np.vstack([wave, wave])
        stereo = wave * np.array([[np.cos((pan + 1) * np.pi / 4)], [np.sin((pan + 1) * np.pi / 4)]]) * gain * 1.41
        where = (round(at * self.beat * SR) + np.arange(wave.shape[1])) % self.n
        for side in (0, 1):
            np.add.at(self.dry[side], where, stereo[side])
            np.add.at(self.wet[side], where, stereo[side] * send)

    def t(self, beats, tail=0.): return np.arange(round((beats * self.beat + tail) * SR)) / SR

    def env(self, t, beats, attack, release):
        held = beats * self.beat
        return np.clip(t / attack, 0, 1) * np.where(t < held, 1, np.exp(-(t - held) / release * 4))

    # Detuned voices with softened harmonics: strings (dull) or brass (bright).
    def voice(self, note, beats, bright=.35, attack=.25, release=.8, voices=5, detune=.0035):
        t = self.t(beats, release); out = np.zeros((2, len(t))); f0 = hz(note)
        opening = np.clip(t / max(attack * 1.6, .05), 0, 1)
        for v in range(voices):
            f = f0 * (1 + detune * (v - (voices - 1) / 2)); pan = (v / max(voices - 1, 1)) * 1.4 - .7
            wave = np.zeros(len(t))
            for h in range(1, 15):
                if f * h > 9000: break
                level = np.exp(-(h - 1) * (1 - bright) * .75) / h ** .55
                wave += level * opening ** ((h - 1) * .22) * np.sin(2 * np.pi * f * h * t + self.rng.uniform(0, 6.28))
            out += wave * np.array([[np.sqrt((1 - pan) / 2)], [np.sqrt((1 + pan) / 2)]])
        return out * self.env(t, beats, attack, release) / voices

    def pluck(self, note, decay=.5, bright=1.):
        t = self.t(0, decay * 3); f = hz(note)
        return sum(np.sin(2 * np.pi * f * h * t) * np.exp(-t * h ** .7 / decay * 2.2) * bright ** (h - 1) / h for h in range(1, 9)) * np.clip(t / .004, 0, 1)

    def keys(self, note, beats):  # Electric piano: FM with a slow stereo tremolo.
        t = self.t(beats, .9); f = hz(note)
        tone = np.sin(2 * np.pi * f * t + 1.1 * np.exp(-t * 3) * np.sin(2 * np.pi * f * t) + .22 * np.exp(-t * 14) * np.sin(2 * np.pi * f * 14 * t))
        tone *= np.exp(-t * .9) * self.env(t, beats, .006, .8); sway = .22 * np.sin(2 * np.pi * 2.2 * t)
        return np.vstack([tone * (1 + sway), tone * (1 - sway)])

    def bass(self, note, beats, bright=.5):
        t = self.t(beats, .08); f = hz(note)
        return sum(np.sin(2 * np.pi * f * h * t) * bright ** (h - 1) for h in range(1, 6)) * self.env(t, beats, .008, .08) * np.exp(-t * 1.2)

    def kick(self, soft=False):
        t = self.t(0, .45); top = 70 if soft else 130
        return np.sin(2 * np.pi * (46 * t + top / 30 * (1 - np.exp(-t * 30)))) * np.exp(-t * (9 if soft else 8)) * np.clip(t / .002, 0, 1)

    def noise(self, seconds, low, high, decay):
        n = round(seconds * SR); spec = np.fft.rfft(self.rng.standard_normal(n)); f = np.fft.rfftfreq(n, 1 / SR)
        spec *= 1 / (1 + (low / np.maximum(f, 1)) ** 4) / (1 + (f / high) ** 4)
        wave = np.fft.irfft(spec, n); return wave / np.abs(wave).max() * np.exp(-np.arange(n) / SR / decay)

    def snare(self): 
        t = np.arange(round(.3 * SR)) / SR
        return self.noise(.3, 900, 8000, .07) * .8 + np.sin(2 * np.pi * 190 * t) * np.exp(-t * 22) * .6

    def tom(self, f=85):
        t = self.t(0, .9); return np.sin(2 * np.pi * (f * t + f * .5 / 14 * (1 - np.exp(-t * 14)))) * np.exp(-t * 5) * np.clip(t / .003, 0, 1) + .12 * np.pad(self.noise(.1, 200, 2500, .02), (0, len(t) - round(.1 * SR)))

    def swell(self, beats):
        n = round(beats * self.beat * SR); return self.noise(n / SR, 1500, 9000, 1e9) * np.linspace(0, 1, n) ** 3

    def save(self, name, room=2.2, wet=.9):
        size = round(room * SR); decay = np.exp(-np.arange(size) / SR * 6 / room)
        for side in (0, 1):
            impulse = np.zeros(self.n); impulse[:size] = self.rng.standard_normal(size) * decay
            spec = np.fft.rfft(impulse); f = np.fft.rfftfreq(self.n, 1 / SR)
            spec *= 1 / (1 + (f / 5000) ** 2) / (1 + (220 / np.maximum(f, 1)) ** 2) / np.sqrt((impulse ** 2).sum())
            self.dry[side] += wet * np.fft.irfft(np.fft.rfft(self.wet[side]) * spec, self.n)  # Circular: the tail lands on the start.
        mix = self.dry - self.dry.mean(axis=1, keepdims=True)
        # Most of the audience listens on a phone: less bass, more presence.
        f = np.fft.rfftfreq(self.n, 1 / SR)
        tilt = 10 ** ((-7 / (1 + (f / 180) ** 2) + 7 / (1 + (1400 / np.maximum(f, 1)) ** 2)) / 20)
        mix = np.fft.irfft(np.fft.rfft(mix) * tilt * (f > 32), self.n)
        mix = np.tanh(mix / np.sqrt((mix ** 2).mean()) * .17) # Gentle glue; loudness is matched across pieces.
        for _ in range(3): mix *= .13 / np.sqrt((mix ** 2).mean()); mix = np.where(np.abs(mix) > .6, np.sign(mix) * (.6 + .3 * np.tanh((np.abs(mix) - .6) / .3)), mix)
        os.makedirs(OUT, exist_ok=True); target = os.path.join(OUT, f'{name}.ogg')
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-c:a', 'libopus', '-b:a', '112k', '-map_metadata', '-1', target], input=mix.T.astype('<f4').tobytes(), check=True)
        print(f'{name}: {self.n / SR:.1f} s, pico {np.abs(mix).max():.2f}, {os.path.getsize(target) // 1024} kB')


def opening():
    s = Song(120, 32, 1)
    chords = [('D2', 'D3 A3 D4 F4'), ('Bb1', 'D3 Bb3 D4 F4'), ('F2', 'C3 A3 C4 F4'), ('C2', 'E3 G3 C4 E4')]
    motif = [(0, 1.5, 'D5'), (1.5, .5, 'E5'), (2, 2, 'F5'), (4, 1.5, 'F5'), (5.5, .5, 'E5'), (6, 2, 'D5'), (8, 1.5, 'C5'), (9.5, .5, 'D5'), (10, 2, 'A5'), (12, 1.5, 'G5'), (13.5, .5, 'F5'), (14, 2, 'E5')]
    for bar in range(32):
        root, notes = chords[(bar // 2) % 4] if bar < 16 else chords[bar % 4]; notes = notes.split(); at = bar * 4
        full = 8 <= bar < 16 or bar >= 20
        for i, n in enumerate(notes): s.put(s.voice(n, 4, .3, .3), at, .20, 0, .5)
        for i in range(8):
            s.put(s.bass(root, .42), at + i / 2, .30 if i % 2 == 0 else .20, 0, 0)
            s.put(s.pluck(notes[[1, 2, 3, 2, 1, 3, 2, 3][i]].replace('4', '5').replace('3', '4'), .3, .6), at + i / 2, .11, .5 * (-1) ** i, .5)
        for i in range(16): s.put(s.noise(.06, 7000, 15000, .015), at + i / 4, .05 if i % 4 else .08, .25, .05)
        if full:
            for b in (0, 2, 2.5) if bar % 2 else (0, 2): s.put(s.kick(), at + b, .75, 0, .02)
            for b in (1, 3): s.put(s.snare(), at + b, .30, 0, .35)
        else:
            for b in (0, 1.5, 3): s.put(s.tom(72 if b else 60), at + b, .42, 0, .4)
        if bar % 8 == 7: s.put(s.swell(4), at, .16, 0, .3)
        if bar % 8 == 0: s.put(s.noise(2.5, 3000, 14000, .7), at, .16, 0, .5)
    for start in (8, 12, 20, 24, 28):
        for at, long, note in motif:
            s.put(s.voice(note, long * .92, .62, .035, .3), start * 4 + at, .17, 0, .45)
            s.put(s.voice(note.replace('5', '4'), long * .92, .5, .035, .3), start * 4 + at, .13, 0, .35)
    s.save('inicio')


def halftime():
    s = Song(86, 24, 2)
    chords = [('F2', 'A3 C4 E4 G4'), ('E2', 'G3 B3 D4 E4'), ('D2', 'F3 A3 C4 E4'), ('G2', 'F3 A3 B3 D4')]
    lead = [(1, 1, 'G5'), (2.5, 1.5, 'E5'), (5, .5, 'D5'), (5.5, .5, 'E5'), (6, 2, 'B4'), (9, 1, 'C5'), (10.5, 1.5, 'A4'), (13, .5, 'B4'), (13.5, .5, 'D5'), (14, 2, 'G5')]
    for bar in range(24):
        root, notes = chords[bar % 4]; at = bar * 4
        for i, n in enumerate(notes.split()):
            s.put(s.keys(n, 2.3), at + i * .02, .17, 0, .35); s.put(s.keys(n, 1.1), at + 2.5 + i * .02, .11, 0, .35)
            s.put(s.voice(n, 4, .12, .9, 1.2), at, .07, 0, .6)
        for b, long in ((0, 1.4), (1.75, .5), (2.5, 1.2)): s.put(s.bass(root, long, .3), at + b, .36, 0, 0)
        if bar >= 4:
            for b in (0, 1.75, 2.5): s.put(s.kick(True), at + b, .55 if b != 1.75 else .3, 0, .02)
            for b in (1, 3): s.put(s.noise(.25, 700, 5000, .055), at + b, .17, .05, .3)
            for i in range(8): s.put(s.noise(.07, 6500, 13000, .02), at + i / 2 + (.07 if i % 2 else 0), .045 if i % 2 else .07, -.3, .1)
        if bar % 8 >= 4 and bar % 4 == 0:
            for b, long, note in lead: s.put(s.pluck(note, .7, .35), at + b, .2, .2, .7)
    s.save('medio-tiempo', 1.8)


def final():
    s = Song(100, 24, 3)
    chords = [('D2', 'D3 A3 D4 Gb4'), ('A1', 'E3 A3 Db4 E4'), ('B1', 'D3 B3 D4 Gb4'), ('G1', 'D3 B3 D4 G4')]
    theme = [(0, 1, 'D5'), (1, 1, 'Gb5'), (2, 2, 'A5'), (4, 1.5, 'A5'), (5.5, .5, 'G5'), (6, 2, 'E5'), (8, 1, 'D5'), (9, 1, 'Gb5'), (10, 2, 'B5'), (12, 1.5, 'B5'), (13.5, .5, 'A5'), (14, 2, 'G5')]
    for bar in range(24):
        root, notes = chords[bar % 4]; notes = notes.split(); at = bar * 4; grand = 4 <= bar < 12 or bar >= 16
        for n in notes: s.put(s.voice(n, 4, .34 if grand else .2, .22), at, .22, 0, .55)
        s.put(s.voice(root, 4, .3, .05, .3, 3), at, .34, 0, .1)
        for i in range(8): s.put(s.pluck(notes[[0, 1, 2, 3, 2, 1, 2, 3][i]].replace('4', '5').replace('3', '4'), .55, .5), at + i / 2, .13, .45 * (-1) ** i, .6)
        if grand:
            for b in (0, 1.5, 2): s.put(s.kick(), at + b, .62 if b != 1.5 else .4, 0, .04)
            for b in (1, 3): s.put(s.snare(), at + b, .24, 0, .5)
            for b in (3.5, 3.75) if bar % 4 == 3 else (): s.put(s.tom(95), at + b, .4, 0, .4)
        else:
            for b in (0, 2.5, 3): s.put(s.tom(65), at + b, .45, 0, .5)
        if bar % 4 == 0: s.put(s.noise(3, 3000, 14000, .9), at, .15, 0, .5)
        if bar % 12 in (3, 11): s.put(s.swell(4), at, .15, 0, .3)
    for start in (4, 8, 16, 20):
        for at, long, note in theme:
            s.put(s.voice(note, long * .94, .58, .04, .35), start * 4 + at, .17, 0, .5)
            s.put(s.voice(note[:-1] + '4', long * .94, .48, .04, .35), start * 4 + at, .14, 0, .4)
    s.save('final', 2.8)


if __name__ == '__main__':
    pieces = [Process(target=piece) for piece in (opening, halftime, final)]
    for piece in pieces: piece.start()
    for piece in pieces: piece.join()
