# redipod

Trim, tidy and export podcast recordings in the browser. Made for two people recorded on clip-on mics, one mic per stereo channel.

**Open the app:** https://badbagel47.github.io/redipod/

Everything happens on your own computer. The recording is never uploaded.

## What it does today

- Opens M4A, WAV and MP3 files and draws the waveform, coloured by who is speaking.
- Zoom in, and jump around the episode with the overview strip.
- Trim the start and end by dragging the amber edges, or with *Set start here* / *Set end here*.
- Cut parts out by selecting and pressing Delete. Cuts stay visible (or folded) and can be restored at any time. Undo and redo for everything.
- Exports MP3 or WAV with presets (mono MP3 at 96 kbps by default), loudness set to a podcast level, a short fade-out and a chosen number of seconds of silence at the end.
- Save your own presets, and delete them again.

Studio sound (echo reduction, levelling per voice) is being built next. See [BACKLOG.md](BACKLOG.md).

## Keyboard

| Key | Action |
|---|---|
| Space | Play / pause |
| Delete | Cut the selection |
| Ctrl/⌘ + Z, Shift + Ctrl/⌘ + Z | Undo, redo |
| + / − | Zoom |
| Ctrl/⌘ + scroll | Zoom around the pointer |

## Development

No build step. Serve the folder with any static web server, for example `python3 -m http.server`, and open it in Chrome, Edge, Brave, Firefox or Safari.

Test: `python3 tests/smoke.py [recording]` (needs Playwright with Chromium, numpy, soundfile and ffmpeg). Without an argument it generates a test recording.

## Third-party code

- [lamejs](https://github.com/zhuker/lamejs) 1.2.1, MP3 encoding – LGPL-3.0, see `vendor/lame.LICENSE`. It is loaded as a separate, unmodified file.
