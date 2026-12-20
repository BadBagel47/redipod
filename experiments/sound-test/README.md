# Sound test (D-001, D-002)

Prototype used to compare levels and echo reduction on real recordings. Not app code.

Put decoded stereo files named `e1.wav` and `e2.wav` in an untracked folder (`/local/`) and run there, in order: `measure.py`, `find_speech.py`, `process.py`, `page.py`. No audio or generated pages may be committed.

Dependencies and licences: nara_wpe (MIT), pysilero-vad (MIT), pyloudnorm (MIT), NumPy and SciPy (BSD), soundfile (BSD), ffmpeg (command line tool, only used to decode and to make MP3 files).
