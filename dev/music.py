#!/usr/bin/env python3
"""Original background track for the promo video, made from scratch (no samples,
no third-party music, so no licensing questions).

Upbeat and light: C, G, Am, F at 112 BPM with plucked arpeggios, a soft pad,
bass, kick and hi-hats. Fades out at the end.

Usage: python3 dev/music.py <seconds> <out.wav>
"""
import array, math, random, sys, wave

SR = 44100
DUR = float(sys.argv[1]) if len(sys.argv) > 1 else 30.0
OUT = sys.argv[2] if len(sys.argv) > 2 else 'music.wav'
BPM = 112
BEAT = 60 / BPM
N = int(SR * DUR)
buf = array.array('d', bytes(8 * N))
random.seed(7)

def hz(midi):
    return 440.0 * 2 ** ((midi - 69) / 12)

def add(start, length, fn, gain):
    a, b = int(start * SR), min(N, int((start + length) * SR))
    for i in range(max(0, a), b):
        buf[i] += gain * fn((i - a) / SR)

def pluck(f):
    return lambda t: (math.sin(2 * math.pi * f * t) + 0.35 * math.sin(4 * math.pi * f * t)) * math.exp(-t * 6)

def pad(fs, length):
    def fn(t):
        env = min(1, t / 0.4) * min(1, (length - t) / 0.4)
        return env * sum(math.sin(2 * math.pi * f * t) + 0.2 * math.sin(6 * math.pi * f * t) for f in fs) / len(fs)
    return fn

def bass(f):
    return lambda t: math.sin(2 * math.pi * f * t) * min(1, t / 0.01) * math.exp(-t * 3)

def kick(t):
    return math.sin(2 * math.pi * (50 + 90 * math.exp(-t * 30)) * t) * math.exp(-t * 9)

def hat(t):
    return (random.random() * 2 - 1) * math.exp(-t * 60)

# C, G, Am, F: one chord per bar (4 beats)
CHORDS = [(60, 64, 67), (55, 59, 62), (57, 60, 64), (53, 57, 60)]
ARP = [0, 1, 2, 1, 0, 2, 1, 2]  # eighth-note pattern inside a bar
bar = 4 * BEAT
bars = int(DUR / bar) + 1
for b in range(bars):
    t0 = b * bar
    root, third, fifth = CHORDS[b % 4]
    add(t0, bar, pad([hz(root), hz(third), hz(fifth)], bar), 0.10)
    for k, idx in enumerate(ARP):
        note = (root, third, fifth)[idx] + 12
        add(t0 + k * BEAT / 2, 0.6, pluck(hz(note)), 0.16)
    for beat in (0, 2):
        add(t0 + beat * BEAT, BEAT * 1.5, bass(hz(root - 24)), 0.30)
    if b >= 1:  # drums come in after the first bar
        for beat in range(4):
            add(t0 + beat * BEAT, 0.35, kick, 0.35 if beat % 2 == 0 else 0.18)
            add(t0 + beat * BEAT + BEAT / 2, 0.08, hat, 0.05)

# fade in 0.5 s, fade out over the last 3 s, then normalise
peak = max(abs(x) for x in buf) or 1
pcm = array.array('h')
for i, x in enumerate(buf):
    t = i / SR
    env = min(1, t / 0.5) * min(1, max(0, DUR - t) / 3)
    pcm.append(int(max(-1, min(1, x / peak * 0.85 * env)) * 32767))

with wave.open(OUT, 'wb') as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes(pcm.tobytes())
print('wrote', OUT, f'{DUR:.1f} s')
