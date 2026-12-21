# Port check (F-007), 2026-12-21

Scripts used to check that the browser chain in `js/engine` (on main) matches the sound-test
prototype. They need local, untracked audio and prototype outputs that are never committed: the
decoded episode `e1.wav`, `e1_d.npy` and `e1_vad.npy` from `../sound-test`, and the official
DeepFilterNet3 ONNX export. Paths at the top of each script point to the agent's old working
folders; adjust them before running.

| Script | What it checks | Result |
|---|---|---|
| `dfn_ref.py` | Offline DeepFilterNet in Python around the ONNX models | 0.1 % from the official `deep-filter` program |
| `ref.py` | Python mirror of `js/engine/chain.js` | |
| `cmp_proto.py` | Mirror against the prototype on 42 s (laugh at 6:00) | 1.2 % |
| `run_chunk.mjs` | JS chain in Node against the mirror | 0.06 % (4 % with DeepFilterNet in 10 s windows) |
| `run_dfn.mjs` | JS DeepFilterNet against the Python one | 5e-7 |
| `cmp_mix.py`, `run_mix.mjs` | JS mix against the prototype's final sound | 1.2 %, level within 0.04 dB |
| `run_vad.mjs` | Silero VAD in JS against the prototype's | 98 % agreement |
| `full.py` | Whole episode through the app in headless Chromium; grids and export saved | export matches the v2 file, correlation 0.996–0.999 |
| `dev.py` | Opens a clip in the app and waits for processing | |
