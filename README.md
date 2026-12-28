# redipod

Clean up, trim and export podcast recordings in the browser. Made for two people on clip-on mics, one mic per stereo channel, but any stereo or mono speech recording works.

**Open the app:** https://redipod.trythis.one/

Everything happens on your own computer. The recording is never uploaded.

## What it does

- **Start and end.** Find start jumps to the talk after the pause that follows an opening chat, and tries the next pause if you press again. Find end stops where the talk stops.
- **Silence.** The silence at the end is part of the timeline, so you hear it before exporting, and quiet already in the recording counts towards it. Silence can also be put in anywhere, a cough can be silenced without changing the length, and long pauses can be shortened all at once.
- **Move a part.** Mark it, press Move and click where it should go. Each move can be put back on its own later, without losing what was done since.
- **Coughs.** Coughs and throat clearing are looked for and listed under To check, where each can be cut out or made silent.
- **Studio sound.** Less room echo, both voices at the same level, quiet phrases lifted and loud ones eased, clearer speech and softer treble. It is prepared once per recording (a few minutes for a 30-minute episode, depending on the computer). It can be stopped and continued later. After that every control plays back right away, with no re-export to hear a change.
- **Compare.** Switch between Original and Processed at the same loudness (press B).
- **A few controls with real numbers.** Echo reduction, voice balance and how much of the original sound to keep, each showing what it measures.
- **To check.** The app marks places it was unsure about: a voice that was turned down too much, coughs and sudden bangs, and under More also speech that is still quiet and passages or laughter that are still loud. A place you choose is zoomed in on and marked, with its controls right under the waveform. Drag the edges of the marking, adjust just that part, play only that part, once or repeated, and tick it off. Any selection can be adjusted the same way, and a click on an adjustment opens it again.
- **Go to a time.** Click the clock and write a time in the finished episode, such as 19:43.
- **Edit.** Trim the start and end, cut parts out, undo and redo everything. The Edits list shows every change in groups, with a way to go to each one and take it back. Find start and Find end suggest where the episode starts and ends.
- **Export.** MP3 or WAV with presets (mono MP3 at 96 kbps by default), loudness set to a podcast level, a fade-out and a chosen number of seconds of silence at the end. Only the studio sound is exported: an early export waits until it is ready.
- **Projects.** Work is saved in the browser as you go, so you can come back later. The studio sound is saved too (about 1.4 GB per hour of audio), so a project opens without preparing it again, and an interrupted run carries on where it stopped. It can be removed per project to free space. Download a backup file to keep a project safe or move it to another computer.

## Keyboard

Plain keys, and every one can be changed under **All shortcuts** (or press ?). A settings backup file keeps your own keys and export presets, for example when moving to another computer.

| Key | Action |
|---|---|
| Space | Play / pause |
| , or Return (Home) | Go to the start |
| . (End) | Go to the end |
| ← / → | Back / forward 5 seconds, with Shift 30 seconds |
| ↑ / ↓ | Previous / next place to check, played from just before |
| C | Tick off the place you are at |
| I / O | Selection starts / ends here |
| Delete | Cut the selection |
| Esc | Clear the selection |
| S / E | Set the start / end here |
| Shift + S / E | Find the start / end |
| G | Insert silence at the playhead |
| M | Silence the selection |
| B | Switch between original and processed sound |
| Ctrl/⌘ + Z, Shift + Ctrl/⌘ + Z | Undo, redo |
| + / − | Zoom |
| 0 | Show the whole episode |
| Ctrl/⌘ + scroll | Zoom around the pointer |

Cmd + arrows are left to the browser, where they mean back and forward.

## How the sound is made

1. **Dereverberation** with weighted prediction error (WPE) on both mics together.
2. **DeepFilterNet3** removes noise and more of the echo, with its strength limited to 24 dB.
3. **Protection.** Where the model would remove much of a loud sound (usually laughter), the gentler version is kept instead. S and f sounds are protected from losing their treble.
4. **Gentle late-echo suppression**, never below a floor.
5. **Mixing.** Speech detection (Silero VAD) and the level of each mic decide who is speaking; each voice gets a slow gain curve from the whole episode, and the active mic is favoured to reduce the other mic's spill. Then EQ per voice, light compression, a dip in the pauses between words and softer treble.
6. **NVIDIA RE-USE** removes the rest of the room. It hears the mix from step 5 made without DeepFilterNet3, and runs on the graphics chip through WebGPU. The mix is kept instead where the model would remove laughter, one of two people talking at once, or speech. Computers without WebGPU use steps 1–5 only, and Advanced has both methods.
7. **Export** measures loudness (ITU-R BS.1770) and limits peaks at −1 dBFS.

Steps 1–4 and 6 run once, in the background. Step 5 runs while you listen, so the controls act at once.

If both mics hear both voices about equally, as with a phone's own two mics, step 5 lines the channels up in time and mixes them as one.

## Development

No build step. Serve the folder with any static web server, for example `python3 -m http.server`, and open it in Chrome, Edge, Brave, Firefox or Safari.

Test: `python3 tests/smoke.py [recording]` (needs Playwright with Chromium, numpy, soundfile and ffmpeg). Without an argument it generates a test recording. `python3 tests/editing.py` tests the editing tools in the browser and `node tests/edits.mjs` the edit list alone. Set `CHROMIUM` to a Chromium binary to use that one instead of Playwright's own.

## Licence

redipod is released under the [MIT licence](LICENSE). The third-party parts below keep their own licences.

## Third-party code and models

Everything is free to use, including commercially, and may be redistributed. Details and licence texts are in [vendor/README.md](vendor/README.md).

| What | Licence |
|---|---|
| [lamejs](https://github.com/zhuker/lamejs) 1.2.1, MP3 encoding | LGPL-3.0, loaded as a separate, unmodified file |
| [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) 1.31.1, runs the models | MIT |
| [DeepFilterNet3](https://github.com/Rikorose/DeepFilterNet) models | MIT or Apache-2.0 |
| [Silero VAD](https://github.com/snakers4/silero-vad) model | MIT |
| [YAMNet](https://www.kaggle.com/models/google/yamnet) model, finds coughs | Apache-2.0 |
| [NVIDIA NemotronLabs RE-USE](https://huggingface.co/nvidia/NVIDIA-NemotronLabs-RE-USE) model | OpenMDW-1.1 |
| [re-use-demo](https://github.com/geronimi73/re-use-demo), runs RE-USE on WebGPU | MIT |

The dereverberation follows [nara_wpe](https://github.com/fgnt/nara_wpe) (MIT), written anew in JavaScript.
