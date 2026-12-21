"""Browser smoke test: open a generated stereo file, trim, cut, undo, export MP3 and WAV.

Usage: python3 tests/smoke.py [optional path to a real recording]
Needs: playwright (chromium), numpy, soundfile, ffprobe. Generated audio lives in a temp folder only.
"""
import json, subprocess, sys, tempfile, threading, functools, http.server, os, time
import numpy as np, soundfile as sf
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
tmp = tempfile.mkdtemp()


def make_test_file(path, seconds=90, sr=48000):
    t = np.arange(seconds * sr) / sr
    rng = np.random.default_rng(1)
    env = (np.sin(t * 2.1) > 0).astype(float)
    v1 = 0.3 * np.sin(2 * np.pi * 220 * t) * env * (1 + 0.3 * rng.standard_normal(t.size).clip(-1, 1))
    v2 = 0.2 * np.sin(2 * np.pi * 140 * t) * (1 - env)
    sf.write(path, np.stack([v1 + 0.3 * v2, v2 + 0.3 * v1], 1).astype('float32'), sr, subtype='PCM_16')


def serve():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
    http.server.SimpleHTTPRequestHandler.log_message = lambda *a: None
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def probe(path):
    out = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'stream=codec_name,channels,sample_rate,bit_rate:format=duration',
                          '-of', 'json', path], capture_output=True, text=True).stdout
    return json.loads(out)


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(tmp, 'test.wav')
    if len(sys.argv) == 1:
        make_test_file(src)
    srv = serve()
    url = f'http://127.0.0.1:{srv.server_address[1]}/'
    errors = []
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
        for width, height in ((1280, 860), (390, 844)):
            page = b.new_page(viewport={'width': width, 'height': height}, accept_downloads=True)
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
            page.goto(url)
            t0 = time.time()
            page.set_input_files('#fileInput', src)
            page.wait_for_selector('#editorView:not([hidden])', timeout=600000)
            load_s = time.time() - t0
            dur = page.evaluate('redipod.buffer.duration')
            page.wait_for_timeout(500); page.screenshot(path=os.path.join(tmp, f'editor-{width}.png'))
            if width < 600:
                page.close()
                continue
            # Trim start and end, add a cut, undo and redo it
            page.evaluate('redipod.edits.setStart(2); redipod.edits.setEnd(redipod.buffer.duration - 3)')
            box = page.locator('#waveWrap').bounding_box()
            page.mouse.move(box['x'] + box['width'] * 0.40, box['y'] + 60)
            page.mouse.down()
            page.mouse.move(box['x'] + box['width'] * 0.50, box['y'] + 60, steps=5)
            page.mouse.up()
            sel = page.evaluate('redipod.view.selection')
            assert sel and sel[1] > sel[0], 'selection was not made'
            page.keyboard.press('Delete')
            assert len(page.evaluate('redipod.edits.state.cuts')) == 1, 'cut was not added'
            page.keyboard.press('Control+z')
            assert len(page.evaluate('redipod.edits.state.cuts')) == 0, 'undo failed'
            page.keyboard.press('Control+Shift+z')
            kept = page.evaluate('redipod.edits.keptDuration()')
            page.wait_for_timeout(400)
            page.screenshot(path=os.path.join(tmp, 'edited.png'))
            page.click('#cutsFold')
            page.screenshot(path=os.path.join(tmp, 'editor-fold.png'))
            page.click('#cutsShow')
            page.keyboard.press('Space')
            page.wait_for_timeout(600)
            playing = page.evaluate('redipod.player.playing')
            page.keyboard.press('Space')
            # Export MP3 with the default preset
            page.click('#exportBtn')
            page.wait_for_timeout(400)
            page.screenshot(path=os.path.join(tmp, 'export.png'))
            with page.expect_download(timeout=900000) as dl:
                page.click('#doExportBtn')
            mp3 = os.path.join(tmp, 'out.mp3')
            dl.value.save_as(mp3)
            # Export WAV stereo, saving a preset first
            page.click('#exportBtn')
            page.click('#exportDialog [data-key=format] [data-val=wav]')
            page.click('#exportDialog [data-key=channels] [data-val="2"]')
            page.click('#savePresetBtn')
            page.fill('#promptInput', 'Test preset')
            page.click('#promptOk')
            page.wait_for_function("document.querySelectorAll('#myPresets .preset').length === 1", timeout=5000)
            with page.expect_download(timeout=900000) as dl:
                page.click('#doExportBtn')
            wav = os.path.join(tmp, 'out.wav')
            dl.value.save_as(wav)
            page.click('#exportBtn')
            page.click('#myPresets .preset-del')
            assert page.locator('#myPresets .preset').count() == 0, 'preset not deleted'
            page.click('#presetUndoBtn')
            assert page.locator('#myPresets .preset').count() == 1, 'preset undo failed'
            page.keyboard.press('Escape')
            page.close()
        b.close()
    m, w = probe(mp3), probe(wav)
    ms, ws = m['streams'][0], w['streams'][0]
    md, wd = float(m['format']['duration']), float(w['format']['duration'])
    lufs = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', mp3, '-af', 'ebur128', '-f', 'null', '-'],
                          capture_output=True, text=True).stderr.split('Integrated loudness:')[1].split('LUFS')[0].split('I:')[1].strip()
    print(f'load {load_s:.1f}s for {dur:.0f}s audio, kept {kept:.2f}s, playing={playing}')
    print(f'mp3: {ms["codec_name"]} ch={ms["channels"]} {ms["sample_rate"]} Hz {ms.get("bit_rate")} bps {md:.2f}s loudness {lufs} LUFS')
    print(f'wav: ch={ws["channels"]} {wd:.2f}s')
    assert ms['channels'] == 1 and ms['bit_rate'] == '96000'
    assert abs(md - (kept + 2)) < 0.15, (md, kept)
    assert ws['channels'] == 2 and abs(wd - (kept + 2)) < 0.05, (wd, kept)
    assert abs(float(lufs) + 19) < 1.0, lufs
    assert playing
    bad = [e for e in errors if 'favicon' not in e]
    assert not bad, bad
    print('screenshots in', tmp)
    print('OK')


if __name__ == '__main__':
    main()
