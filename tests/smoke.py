"""Browser smoke test: open a generated stereo file, wait for the studio sound, use the controls,
trim, cut, undo, adjust a part, export MP3 and WAV, then save, reopen, back up and delete the project.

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


def set_range(page, sel, value):
    page.evaluate("""([s, v]) => { const r = document.querySelector(s); r.value = v;
        r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); }""", [sel, value])


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(tmp, 'test.wav')
    if len(sys.argv) == 1:
        make_test_file(src)
    srv = serve()
    url = f'http://127.0.0.1:{srv.server_address[1]}/'
    errors = []
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'], **({'executable_path': os.environ['CHROMIUM']} if os.environ.get('CHROMIUM') else {}))
        ctx = b.new_context(accept_downloads=True)
        ctx.add_init_script('window.showSaveFilePicker = undefined')   # nobody answers the save dialog here
        # Narrow screen: layout only
        page = ctx.new_page(); page.set_viewport_size({'width': 390, 'height': 844})
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(url)
        page.set_input_files('#fileInput', src)
        page.wait_for_selector('#editorView:not([hidden])', timeout=600000)
        page.wait_for_timeout(500); page.screenshot(path=os.path.join(tmp, 'editor-390.png'), full_page=True)
        page.close()
        page = ctx.new_page(); page.set_viewport_size({'width': 1280, 'height': 900})
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.goto(url)
        # The project from the narrow run is listed; delete it so this run starts clean
        page.wait_for_selector('#projectsBox:not([hidden])', timeout=10000)
        page.click('#projectList button[aria-haspopup=menu]'); page.click('#projectMenu [data-act=delete]')
        page.wait_for_function("document.querySelectorAll('#projectList li').length === 0")
        t0 = time.time()
        page.set_input_files('#fileInput', src)
        page.wait_for_selector('#editorView:not([hidden])', timeout=600000)
        load_s = time.time() - t0
        dur = page.evaluate('redipod.duration')
        page.wait_for_function("redipod.proc.state !== 'running'", timeout=1800000, polling=2000)
        # Share of the talk next to each voice's name (F-053): adds up to 100 % when any talk was found
        share = [int(x.split('~')[1].split()[0]) for x in page.locator('.voice-share').all_inner_texts() if x]
        assert not share or (len(share) == 2 and sum(share) == 100), share
        print('talk share', share)
        proc_s = time.time() - t0
        assert page.evaluate('redipod.proc.state') == 'done', page.evaluate('redipod.proc')
        assert page.evaluate("document.querySelector('#modeProcessed').getAttribute('aria-pressed')") == 'true'
        page.keyboard.press('b')
        assert page.evaluate("document.querySelector('#modeOriginal').getAttribute('aria-pressed')") == 'true', 'B did not switch'
        page.keyboard.press('b')
        # F-018: keyboard shortcuts
        ph = lambda: page.evaluate('redipod.playhead')
        page.keyboard.press('.')
        assert abs(ph() - page.evaluate('redipod.edits.state.end')) < 0.01, ('end', ph())
        page.keyboard.press(',')
        assert abs(ph() - page.evaluate('redipod.edits.state.start')) < 0.01, ('start', ph())
        page.keyboard.press('ArrowRight'); page.keyboard.press('Shift+ArrowRight'); page.keyboard.press('ArrowLeft')
        assert abs(ph() - 30) < 0.01, ('arrows', ph())
        page.keyboard.press('Enter')
        assert abs(ph()) < 0.01, ('return', ph())
        page.keyboard.press('ArrowRight'); page.keyboard.press('ArrowRight'); page.keyboard.press('i')
        page.keyboard.press('ArrowRight'); page.keyboard.press('o')
        assert page.evaluate('redipod.view.selection') == [10, 15], page.evaluate('redipod.view.selection')
        page.keyboard.press('Escape')
        assert page.evaluate('redipod.view.selection') is None
        page.keyboard.press('0')
        assert page.evaluate('[redipod.view.viewStart, redipod.view.viewEnd]') == [0, page.evaluate('redipod.view.axisLength()')]
        # F-024: drag the overview box's edges to zoom, its middle to move
        ov = page.locator('#overviewWrap').bounding_box()
        def drag_from(sel, to_frac):
            bb = page.locator(sel).bounding_box()
            page.mouse.move(bb['x'] + bb['width'] / 2, bb['y'] + bb['height'] / 2); page.mouse.down()
            page.mouse.move(ov['x'] + ov['width'] * to_frac, bb['y'] + bb['height'] / 2, steps=5); page.mouse.up()
        drag_from('.ov-edge[data-edge=end]', 0.5)
        drag_from('.ov-edge[data-edge=start]', 0.25)
        vs, ve = page.evaluate('[redipod.view.viewStart, redipod.view.viewEnd]')
        assert abs(vs - dur * 0.25) < 1.5 and abs(ve - dur * 0.5) < 1.5, (vs, ve)
        bb = page.locator('#overviewBox').bounding_box()
        page.mouse.move(bb['x'] + bb['width'] / 2, bb['y'] + 30); page.mouse.down()
        page.mouse.move(bb['x'] + bb['width'] / 2 + ov['width'] * 0.1, bb['y'] + 30, steps=5); page.mouse.up()
        vs2, ve2 = page.evaluate('[redipod.view.viewStart, redipod.view.viewEnd]')
        assert abs((ve2 - vs2) - (ve - vs)) < 0.01 and vs2 > vs + dur * 0.05, (vs2, ve2)
        page.locator('.wave-card').screenshot(path=os.path.join(tmp, 'overview-zoom.png'))
        page.keyboard.press('0')
        if page.evaluate('redipod.flags.length'):
            page.keyboard.press(','); page.keyboard.press('ArrowDown')
            key = page.evaluate('redipod.curCheck')
            assert key and page.evaluate('redipod.player.playing')
            page.keyboard.press('c')
            assert page.evaluate(f'redipod.checked.has({json.dumps(key)})'), 'C did not tick'
            page.keyboard.press('c'); page.keyboard.press(' ')
        # F-025: Fewer lists only clear cases, More adds the borderline ones and all laughter (B-059); a tick survives the switch
        page.wait_for_function('Array.isArray(redipod.coughs) && !redipod.listing', timeout=120000)
        page.evaluate("""redipod.cands = [{kind:'bang',a:10,b:11,sev:0.5},{kind:'bang',a:11.5,b:12,sev:1.4},
            {kind:'lost',a:50,b:51,sev:2},{kind:'laugh',a:60,b:62,sev:3}]""")
        page.click('#sensFewer')
        assert page.locator('#checkList li').count() == 2, page.locator('#checkList li').count()
        page.click('#checkList li:first-child button[aria-pressed]')
        page.click('#sensMore')
        assert page.locator('#checkList li').count() == 3
        assert page.evaluate("redipod.checked.has('bang-115')") and page.locator('#checkList li.done').count() == 1
        page.click('#sensFewer')
        page.evaluate("redipod.cands = []; redipod.checked.clear()"); page.click('#sensMore'); page.click('#sensFewer')
        assert 'S' in page.get_attribute('#setStartBtn', 'title')
        page.keyboard.press('?')
        page.wait_for_selector('#keysDialog[open]')
        page.wait_for_timeout(300); page.screenshot(path=os.path.join(tmp, 'keys.png'))
        page.click('#keysList .add[data-action=setStart]'); page.keyboard.press('x')
        assert 'X' in page.inner_text('#keysList'), 'new key not shown'
        page.click('#keysList .add[data-action=setEnd]'); page.keyboard.press('x')
        assert 'moved here' in page.inner_text('#keysMsg')
        with page.expect_download() as dl:
            page.click('#settingsBackupBtn')
        settings = os.path.join(tmp, 'redipod-settings.json'); dl.value.save_as(settings)
        assert json.load(open(settings))['keys']['setEnd'] == ['E', 'X']
        page.click('#keysResetBtn')
        page.set_input_files('#settingsFile', settings)
        page.wait_for_function("document.querySelector('#keysMsg').textContent.includes('restored')")
        page.keyboard.press('Escape')
        page.wait_for_function("!document.querySelector('#keysDialog').open")
        page.keyboard.press(','); page.keyboard.press('ArrowRight'); page.keyboard.press('x')
        assert abs(page.evaluate('redipod.edits.state.end') - 5) < 0.01, 'restored key did not work'
        page.keyboard.press('Control+z')
        page.keyboard.press('?'); page.click('#keysResetBtn'); page.keyboard.press('Escape')
        # Sound controls: one undo step per slider move
        set_range(page, '#echoRange', 50)
        assert page.evaluate('redipod.edits.state.sound.echo') == 50
        page.keyboard.press('Control+z')
        assert page.evaluate('redipod.edits.state.sound.echo') == 100, 'slider undo failed'
        set_range(page, '#keepRange', 10)
        # Trim, cut, undo, redo
        page.evaluate('redipod.edits.setStart(2); redipod.edits.setEnd(redipod.duration - 3)')
        box = page.locator('#waveWrap').bounding_box()
        page.mouse.move(box['x'] + box['width'] * 0.40, box['y'] + 60)
        page.mouse.down(); page.mouse.move(box['x'] + box['width'] * 0.50, box['y'] + 60, steps=5); page.mouse.up()
        sel = page.evaluate('redipod.view.selection')
        assert sel and sel[1] > sel[0], 'selection was not made'
        page.keyboard.press('Delete')
        assert len(page.evaluate('redipod.edits.state.cuts')) == 1, 'cut was not added'
        page.keyboard.press('Control+z')
        assert len(page.evaluate('redipod.edits.state.cuts')) == 0, 'undo failed'
        page.keyboard.press('Control+Shift+z')
        # Adjust a selection: a band with its own level
        page.mouse.move(box['x'] + box['width'] * 0.65, box['y'] + 60)
        page.mouse.down(); page.mouse.move(box['x'] + box['width'] * 0.72, box['y'] + 60, steps=5); page.mouse.up()
        page.click('#waveOverlay .chip-sel .alt')
        page.wait_for_selector('#adjDock .adj-panel')
        set_range(page, '#adjDock input[type=range]', 3)
        adj = page.evaluate('redipod.edits.state.adj')
        assert len(adj) == 1 and adj[0]['level'] == 3, adj
        kept = page.evaluate('redipod.edits.keptDuration()')
        fresh_sum = page.evaluate('(() => { const z = redipod.snd.z; let h = 0; for (const a of z) for (let i = 0; i < a.length; i += 97) h = (h * 31 + a[i]) | 0; return h; })()')
        page.wait_for_timeout(600)
        page.screenshot(path=os.path.join(tmp, 'edited.png'), full_page=True)
        page.click('#cutsFold'); page.screenshot(path=os.path.join(tmp, 'editor-fold.png')); page.click('#cutsShow')
        page.click('#playBtn')
        page.wait_for_timeout(1200)
        playing = page.evaluate('redipod.player.playing')
        moved = page.evaluate('redipod.player.position()')
        page.click('#playBtn')
        # Export MP3 with the default preset
        page.click('#exportBtn'); page.wait_for_timeout(400)
        page.screenshot(path=os.path.join(tmp, 'export.png'))
        with page.expect_download(timeout=900000) as dl:
            page.click('#doExportBtn')
        mp3 = os.path.join(tmp, 'out.mp3'); dl.value.save_as(mp3)
        # Export WAV stereo, saving a preset first
        page.click('#exportBtn')
        page.click('#exportDialog [data-key=format] [data-val=wav]')
        page.click('#exportDialog [data-key=channels] [data-val="2"]')
        page.click('#savePresetBtn'); page.fill('#promptInput', 'Test preset'); page.click('#promptOk')
        page.wait_for_function("document.querySelectorAll('#myPresets .preset').length === 1", timeout=5000)
        with page.expect_download(timeout=900000) as dl:
            page.click('#doExportBtn')
        wav = os.path.join(tmp, 'out.wav'); dl.value.save_as(wav)
        page.click('#exportBtn')
        page.click('#myPresets .preset-del')
        assert page.locator('#myPresets .preset').count() == 0, 'preset not deleted'
        page.click('#presetUndoBtn')
        assert page.locator('#myPresets .preset').count() == 1, 'preset undo failed'
        page.keyboard.press('Escape')
        # Projects: saved, listed after a reload, reopened with the edits, backed up, deleted, restored
        page.wait_for_function("document.querySelector('#saveState').textContent.includes('Saved')", timeout=5000)
        page.reload()
        page.wait_for_selector('#projectList li', timeout=10000)
        page.screenshot(path=os.path.join(tmp, 'start.png'), full_page=True)
        assert page.locator('#projectList li').count() == 1
        assert 'Exported' in page.inner_text('#projectList li')
        assert 'studio sound saved' in page.inner_text('#projectList li'), page.inner_text('#projectList li')
        page.click('#projectList li .btn-small')
        page.wait_for_selector('#editorView:not([hidden])', timeout=600000)
        # F-020: the saved studio sound is used, and is the same as when it was made
        t1 = time.time()
        page.wait_for_function("redipod.proc.state === 'done'", timeout=60000, polling=200)
        reopen_s = time.time() - t1
        assert page.evaluate('(() => { const z = redipod.snd.z; let h = 0; for (const a of z) for (let i = 0; i < a.length; i += 97) h = (h * 31 + a[i]) | 0; return h; })()') == fresh_sum, 'saved studio sound differs'
        st = page.evaluate('redipod.edits.state')
        assert len(st['cuts']) == 1 and len(st['adj']) == 1 and st['sound']['keep'] == 10, st
        page.click('#newFileBtn')
        page.wait_for_selector('#projectList li')
        page.click('#projectList button[aria-haspopup=menu]')
        with page.expect_download() as dl:
            page.click('#projectMenu [data-act=backup]')
        backup = os.path.join(tmp, 'project.redipod'); dl.value.save_as(backup)
        page.click('#projectList button[aria-haspopup=menu]'); page.click('#projectMenu [data-act=delete]')
        page.wait_for_function("document.querySelectorAll('#projectList li').length === 0")
        page.click('#toast button')
        page.wait_for_function("document.querySelectorAll('#projectList li').length === 1")
        page.set_input_files('#fileInput', backup)
        page.wait_for_selector('#editorView:not([hidden])', timeout=600000)
        assert len(page.evaluate('redipod.edits.state.cuts')) == 1, 'backup lost the edits'
        page.click('#newFileBtn')
        page.wait_for_function("document.querySelectorAll('#projectList li').length === 2")
        # F-020: stop half-way, see the share saved in the list, and carry on from there
        page.set_input_files('#fileInput', src)
        page.wait_for_selector('#editorView:not([hidden])', timeout=600000)
        page.wait_for_function("redipod.proc.frac >= 0.25 || redipod.proc.state === 'done'", timeout=600000, polling=100)
        page.click('#newFileBtn')
        page.wait_for_function("document.querySelectorAll('#projectList li').length === 3")
        page.wait_for_timeout(500); page.evaluate("document.querySelector('#brandLink').click()"); page.wait_for_timeout(500)
        partial = page.inner_text('#projectList li:first-child')
        assert '%' in partial or 'saved' in partial, partial
        page.click('#projectList li:first-child .btn-small')
        # B-027: an early export waits for the studio sound, can be cancelled, and never gives the original
        page.wait_for_selector('#editorView:not([hidden])', timeout=600000)
        downloads = []
        page.on('download', lambda d: downloads.append(d))
        page.click('#exportBtn')
        assert page.evaluate('redipod.snd.ready !== true'), 'studio sound was ready too early for this test'
        assert 'waits for it' in page.inner_text('#exportNote')
        page.click('#doExportBtn')
        page.wait_for_function("document.querySelector('#exportStatus').textContent.startsWith('Waiting for the studio sound')", timeout=5000)
        page.screenshot(path=os.path.join(tmp, 'export-wait.png'))
        page.keyboard.press('Escape')
        page.wait_for_function("!document.querySelector('#exportDialog').open && !redipod.exporting", timeout=5000)
        page.click('#exportBtn'); page.click('#doExportBtn')
        page.click('#exportDialog .dialog-foot button[value=cancel]')
        page.wait_for_function("!document.querySelector('#exportDialog').open && !redipod.exporting", timeout=5000)
        page.click('#exportBtn')
        with page.expect_download(timeout=900000) as dl:
            page.click('#doExportBtn')
        assert page.evaluate('redipod.snd.ready') is True and len(downloads) == 1, len(downloads)
        page.wait_for_function("redipod.proc.state === 'done'", timeout=600000, polling=500)
        page.click('#newFileBtn')
        page.wait_for_selector('#projectList li')
        assert 'studio sound saved' in page.inner_text('#projectList li:first-child')
        page.click('#projectList li:first-child button[aria-haspopup=menu]'); page.click('#projectMenu [data-act=clearproc]')
        page.wait_for_function("!document.querySelector('#projectList li:first-child').innerText.includes('studio sound')")
        # B-027: if the studio sound cannot be prepared, nothing is exported
        page.close()
        page = ctx.new_page(); page.on('download', lambda d: downloads.append(d))
        ctx.route('**/dfn3-enc.onnx', lambda r: r.abort())
        page.goto(url)
        page.set_input_files('#fileInput', src)
        page.wait_for_function("redipod.proc.state === 'error'", timeout=600000, polling=200)
        page.click('#exportBtn')
        assert 'stopped' in page.inner_text('#exportNote')
        page.click('#doExportBtn')
        page.wait_for_function("document.querySelector('#exportStatus').textContent.includes('nothing was exported')", timeout=60000)
        assert len(downloads) == 1 and page.is_enabled('#doExportBtn')
        page.close()
        ctx.unroute('**/dfn3-enc.onnx')
        # F-032: the echo model as a second step. The graphics part is replaced by a stand-in that turns the sound down a little
        ctx.route('**/vendor/reuse/gpu-check.js', lambda r: r.fulfill(content_type='text/javascript', body='export const findAdapter = async () => ({ adapter: { info: {} } });'))
        ctx.route('**/vendor/reuse/model.js', lambda r: r.fulfill(content_type='text/javascript', body='''
            export const largestBufferBytes = () => 1;
            export const ReuseGPU = { create: async () => ({ device: { lost: new Promise(() => {}) }, maxBufferBytes: 1e9,
              run: async (mag, pha) => ({ mag: mag.map((v) => Math.log1p(Math.expm1(v) * 0.9)), pha }) }) };'''))
        ctx.route('**/reuse.safetensors', lambda r: r.fulfill(body='x'))
        page = ctx.new_page(); page.set_viewport_size({'width': 1280, 'height': 900})
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(url)
        page.set_input_files('#fileInput', src)
        page.wait_for_function("redipod.proc.steps === 2 && redipod.proc.step === 2", timeout=600000, polling=50)
        page.wait_for_function("redipod.proc.state === 'done'", timeout=600000, polling=200)
        info = page.evaluate('({ n: !!redipod.snd.n, gain: redipod.snd.n.gain, share: redipod.snd.n.share })')
        assert info['n'] and 1.05 < info['gain'] < 1.15, info        # the lower level is made up for
        assert info['share']['loud'] < 0.05 and info['share']['lost'] < 0.05, info
        level = '''(async (m) => { const { renderRange } = await import('/js/engine/mix.js'); const st = { ...redipod.edits.state.sound, ...m };
            const y = renderRange(redipod.snd, 480000, 960000, st); let s = 0; for (const v of y) s += v * v; return 10 * Math.log10(s / y.length); })'''
        new, mix, prev = (page.evaluate(level + f"({json.dumps(m)})") for m in ({'method': 'new'}, {'method': 'previous', 'echo': 50}, {'method': 'previous'}))
        assert abs(new - mix) < 0.5, (new, mix, prev)   # as loud as the mix the model was given
        page.click('#advancedBtn')
        assert page.get_attribute('#methodNew', 'aria-pressed') == 'true' and page.is_enabled('#methodNew')
        page.click('#methodPrevious')
        assert page.evaluate('redipod.edits.state.sound.method') == 'previous' and page.evaluate('redipod.snd.ready')
        page.keyboard.press('Control+z')
        assert page.evaluate('redipod.edits.state.sound.method') == 'new'
        page.wait_for_timeout(300); page.screenshot(path=os.path.join(tmp, 'method.png'), full_page=True)
        page.wait_for_function("document.querySelector('#saveState').textContent.includes('Saved')", timeout=5000)
        page.click('#newFileBtn')
        page.wait_for_selector('#projectList li')
        assert 'studio sound saved' in page.inner_text('#projectList li:first-child'), page.inner_text('#projectList li:first-child')
        # Reopened: both steps come from what was saved, the graphics part is not used
        ctx.route('**/js/engine/echo-worker.js', lambda r: r.abort())
        page.click('#projectList li:first-child .btn-small')
        page.wait_for_selector('#editorView:not([hidden])', timeout=600000)
        page.wait_for_function("redipod.proc.state === 'done'", timeout=60000, polling=200)
        assert page.evaluate('!!redipod.snd.n && !redipod.snd.modelFailed'), 'saved echo result was not used'
        # When the model stops, the previous method takes over
        page.click('#newFileBtn')
        page.set_input_files('#fileInput', src)
        page.wait_for_selector('#editorView:not([hidden])', timeout=600000)
        page.wait_for_function("redipod.proc.state === 'done'", timeout=600000, polling=200)
        assert page.evaluate('redipod.snd.modelFailed && !redipod.snd.n && redipod.snd.ready')
        assert page.get_attribute('#methodPrevious', 'aria-pressed') == 'true'
        page.close()
        b.close()
    m, w = probe(mp3), probe(wav)
    ms, ws = m['streams'][0], w['streams'][0]
    md, wd = float(m['format']['duration']), float(w['format']['duration'])
    lufs = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', mp3, '-af', 'ebur128', '-f', 'null', '-'],
                          capture_output=True, text=True).stderr.split('Integrated loudness:')[1].split('LUFS')[0].split('I:')[1].strip()
    peak = float(subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', mp3, '-af', 'astats=measure_perchannel=none', '-f', 'null', '-'],
                                capture_output=True, text=True).stderr.split('Peak level dB:')[1].split()[0])
    print(f'reopened with saved studio sound in {reopen_s:.1f}s, half-way list text: {partial!r}')
    print(f'load {load_s:.1f}s, studio sound ready after {proc_s:.0f}s for {dur:.0f}s audio, kept {kept:.2f}s, playing={playing} at {moved}')
    print(f'mp3: {ms["codec_name"]} ch={ms["channels"]} {ms["sample_rate"]} Hz {ms.get("bit_rate")} bps {md:.2f}s loudness {lufs} LUFS, peak {peak:.2f} dB')
    print(f'wav: ch={ws["channels"]} {wd:.2f}s, backup {os.path.getsize(backup) / 1e6:.1f} MB')
    assert peak <= -1, f'MP3 peak {peak} dB (B-048)'
    assert ms['channels'] == 1 and ms['bit_rate'] == '96000'
    assert abs(md - kept) < 0.15, (md, kept)   # kept includes the silence at the end
    assert ws['channels'] == 2 and abs(wd - kept) < 0.05, (wd, kept)
    assert abs(float(lufs) + 19) < 1.0, lufs
    assert playing and moved
    bad = [e for e in errors if 'favicon' not in e]
    assert not bad, bad
    print('screenshots in', tmp)
    print('OK')


if __name__ == '__main__':
    main()
