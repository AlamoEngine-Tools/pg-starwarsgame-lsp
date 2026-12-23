"""Writes generated sounds for the sound player's tests, so no game file is part of a fixture.

    python make_sounds.py wav <path> [seconds]
    python make_sounds.py mp3 <path> [seconds]
    python make_sounds.py unplayable <path>

`wav` writes a RIFF WAVE of 16-bit PCM, mono, 22,050 Hz - the format most of the games' sounds are in - holding
a 440 Hz tone at half scale, so the waveform has something to draw. `mp3` writes MPEG-1 Layer III frames at
44,100 Hz, 128 kbit/s, mono and unpadded, 417 bytes each, whose side information is all zero: every granule
codes no samples, so a decoder reads them as silence of 1,152 samples a frame. `unplayable` writes a WAVE whose
format tag (0x1234) names no codec, with a format chunk that reads as mono 22,050 Hz 16-bit: a file with facts
that no decoder plays - for PRV-95 (#499)."""
import math
import struct
import sys

WAV_RATE = 22050
MP3_FRAME = 417
MP3_SAMPLES = 1152
MP3_RATE = 44100


def wave(tag, rate, samples):
    data = b"".join(struct.pack("<h", s) for s in samples)
    fmt = struct.pack("<HHIIHH", tag, 1, rate, rate * 2, 2, 16)
    body = b"WAVE" + b"fmt " + struct.pack("<I", len(fmt)) + fmt + b"data" + struct.pack("<I", len(data)) + data
    return b"RIFF" + struct.pack("<I", len(body)) + body


def tone(seconds):
    count = int(WAV_RATE * seconds)
    return [int(16383 * math.sin(2 * math.pi * 440 * i / WAV_RATE)) for i in range(count)]


def mp3(seconds):
    # Sync, MPEG-1, Layer III, no CRC; 128 kbit/s, 44.1 kHz, no padding; mono.
    header = bytes([0xFF, 0xFB, 0x90, 0xC0])
    frame = header + bytes(MP3_FRAME - len(header))
    return frame * max(1, round(seconds * MP3_RATE / MP3_SAMPLES))


def main(argv):
    kind, path = argv[1], argv[2]
    seconds = float(argv[3]) if len(argv) > 3 else 1.5
    if kind == "wav":
        data = wave(1, WAV_RATE, tone(seconds))
    elif kind == "mp3":
        data = mp3(seconds)
    elif kind == "unplayable":
        data = wave(0x1234, WAV_RATE, tone(0.1))
    else:
        raise SystemExit("unknown kind: " + kind)
    with open(path, "wb") as f:
        f.write(data)


if __name__ == "__main__":
    main(sys.argv)
