# Sound test (D-001, D-002)

Prototype used to compare levels and echo reduction on real recordings. Not app code.

Put decoded stereo files named `e1.wav` and `e2.wav` in an untracked folder (`/local/`) and run there, in order: `measure.py`, `find_speech.py`, `process.py`, `page.py`. No audio or generated pages may be committed.

Dependencies and licences: nara_wpe (MIT), pysilero-vad (MIT), pyloudnorm (MIT), NumPy and SciPy (BSD), soundfile (BSD), ffmpeg (command line tool, only used to decode and to make MP3 files).

Second round: copy `res.pkl` to `res1.pkl`, then run `process_ai.py` and `process_dry.py` before `page.py`. They need the official DeepFilterNet program v0.5.6 (MIT or Apache-2.0) as `deep-filter` in the working folder. Do not commit the program.

Third round: copy `res.pkl` to `res3.pkl`, then run `process_laugh.py` before `page.py`.

Full episode: `full_episode.py e1`, `master.py e1 2`, `check.py e1`. Takes about 25 minutes and 4 GB of memory per half hour of audio.
