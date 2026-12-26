# Third-party files

Everything here is free to use, including commercially, and may be redistributed.

| Files | What | Version | Licence | Source |
|---|---|---|---|---|
| `lame.min.js` | lamejs, MP3 encoder | 1.2.1 | LGPL-3.0 (`lame.LICENSE`) | npm `lamejs` |
| `ort/ort.wasm.bundle.min.mjs`, `ort/ort-wasm-simd-threaded.wasm` | ONNX Runtime Web, runs the models | 1.31.1 | MIT (`ort/LICENSE`, `ort/ThirdPartyNotices.txt`) | npm `onnxruntime-web` |
| `models/dfn3-*.onnx` | DeepFilterNet3 noise and echo reduction (encoder and two decoders) | 0.5.6 export | MIT or Apache-2.0 (`models/DeepFilterNet.LICENSE-*`) | github.com/Rikorose/DeepFilterNet, `models/DeepFilterNet3_onnx.tar.gz` |
| `models/silero_vad.onnx` | Silero VAD speech detection | master, 2026-12 | MIT (`models/silero_vad.LICENSE`) | github.com/snakers4/silero-vad, `src/silero_vad/data/silero_vad.onnx` |
| `reuse/*.js` | re-use-demo, runs the echo model on the graphics chip with WebGPU | commit 165a87c (2026-12-21), unchanged files from `src/engine` (the frame clean-up in `js/engine/echo-cpu.js` follows its `enhance.js`) | MIT (`reuse/LICENSE`) | github.com/geronimi73/re-use-demo |
| `models/reuse.safetensors` | NVIDIA NemotronLabs RE-USE, removes echo and noise | revision 31f82f2 | OpenMDW-1.1 (`models/RE-USE.LICENSE`) | huggingface.co/nvidia/NVIDIA-NemotronLabs-RE-USE |
| `models/yamnet.onnx` | YAMNet, Google's sound type model, converted to ONNX | sha256 1510041d… | Apache-2.0 (`models/yamnet.LICENSE`) | huggingface.co/zeropointnine/yamnet-onnx, from tensorflow/models |
