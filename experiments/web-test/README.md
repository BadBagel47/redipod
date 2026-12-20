# Web test (D-003)

Benchmark page that runs the heavy steps in the browser: decoding, WPE dereverb (port of nara_wpe, matches it within 0.3 % on random input) and DeepFilterNet3 inference with onnxruntime-web (single thread per worker, one worker per core). DeepFilterNet input features are random here: only speed is measured.

Build: unpack `onnxruntime-web` 1.31.1 from npm into `package/` and `models/DeepFilterNet3_onnx.tar.gz` from the official DeepFilterNet repo, then run `build.py`. The generated page embeds everything (about 31 MB) and must not be committed.

Licences: onnxruntime-web (MIT), DeepFilterNet code and model (MIT or Apache-2.0).
