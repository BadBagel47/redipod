"""Browser test of the editing tools: find start and end, silences, silenced parts, shortened pauses, the ending.

Usage: python3 tests/editing.py    Needs the same as smoke.py.
"""
import os, sys, tempfile
import numpy as np, soundfile as sf
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from smoke import serve, set_range, probe

SR = 48000
tmp = tempfile.mkdtemp()


def make(path):
    """Chat 0-5 s, silence, episode from 8 s, a pause at 20-22.5 s, sound ends at 36 s of 40."""
    t = np.arange(40 * SR) / SR
    on = ((t < 5) | ((t >= 8) & (t < 20)) | ((t >= 22.5) & (t < 36))).astype(float)
    v1 = 0.3 * np.sin(2 * np.pi * 220 * t) * (np.sin(t * 2.1) > 0) * on
    v2 = 0.2 * np.sin(2 * np.pi * 140 * t) * (np.sin(t * 2.1) <= 0) * on
    n = np.random.default_rng(1).standard_normal(t.size) * 2e-4
    sf.write(path, np.stack([v1 + 0.3 * v2 + n, v2 + 0.3 * v1 + n], 1).astype('float32'), SR, subtype='PCM_16')


def main():
    src = os.path.join(tmp, 'talk.wav'); make(src)
    srv = serve(); errors = []
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'], **({'executable_path': os.environ['CHROMIUM']} if os.environ.get('CHROMIUM') else {}))
        ctx = b.new_context(accept_downloads=True, viewport={'width': 1280, 'height': 1000})
        ctx.add_init_script('window.showSaveFilePicker = undefined')   # nobody answers the save dialog here
        page = ctx.new_page()
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.goto(f'http://127.0.0.1:{srv.server_address[1]}/')
        page.set_input_files('#fileInput', src)
        page.wait_for_selector('#editorView:not([hidden])', timeout=60000)
        page.wait_for_function("redipod.proc.state === 'done'", timeout=300000, polling=200)
        st = lambda: page.evaluate('redipod.edits.state')
        kept = lambda: page.evaluate('redipod.edits.keptDuration()')
        line = lambda: page.evaluate("redipod.edits.timeline()")
        pause = lambda: page.evaluate("redipod.player.playing") and page.keyboard.press(' ')
        # Nothing is trimmed by itself, and the ending counts the quiet that is there: 36 s + 2 s
        assert st()['end'] == 40 and abs(kept() - 38) < 0.2, kept()
        page.click('#findStartBtn')
        assert abs(st()['start'] - 7.8) < 0.2, st()['start']
        assert page.evaluate('redipod.player.playing'), 'does not play from the new start'
        page.click('#findStartBtn')       # the next candidate
        first = st()['start']
        page.click('#findStartBtn')
        assert abs(st()['start'] - 7.8) < 0.2 or first != st()['start'], (first, st()['start'])
        while page.is_enabled('#undoBtn'): page.click('#undoBtn')
        page.click('#findStartBtn'); page.click('#findEndBtn')
        assert 35.9 < st()['end'] < 37.3, st()['end']
        assert abs(kept() - (36 - st()['start'] + 2)) < 0.2, (kept(), st())
        pause()
        # Playing through the ending: the clock ends on the whole length and the marker is in the silence
        total = kept()
        page.keyboard.press('.'); page.keyboard.press('ArrowLeft')
        page.keyboard.press(' '); page.wait_for_function('!redipod.player.playing', timeout=20000)
        assert page.evaluate('redipod.playheadOff') > 0.5, page.evaluate('redipod.playheadOff')
        m, s = page.inner_text('#clockNow').split(':'); assert abs(int(m) * 60 + int(s) - total) < 1.1, (page.inner_text('#clockNow'), total)
        # Insert silence at the playhead, drag its edge, remove, undo
        page.evaluate("document.activeElement.blur()"); page.keyboard.press(','); page.keyboard.press('ArrowRight'); page.keyboard.press('g')
        assert len(st()['gaps']) == 1 and abs(kept() - total - 1) < 0.01, (st()['gaps'], kept())
        x = page.evaluate("redipod.view.blockX({ id: redipod.edits.state.gaps[0].id })"); box = page.locator('#waveWrap').bounding_box()
        y = box['y'] + box['height'] / 2
        page.mouse.move(box['x'] + x[1] - 3, y); page.mouse.down(); page.mouse.move(box['x'] + x[1] + 60, y, steps=6); page.mouse.up()
        long = st()['gaps'][0]['len']; assert long > 2, long
        page.screenshot(path=os.path.join(tmp, 'gap.png'))
        page.keyboard.press('Control+z'); assert st()['gaps'][0]['len'] == 1, 'a drag is one undo step'
        # Drag the ending
        x = page.evaluate("redipod.view.blockX({ id: 'tail' })")
        page.mouse.move(box['x'] + x[1] - 3, y); page.mouse.down(); page.mouse.move(box['x'] + x[1] + 40, y, steps=6); page.mouse.up()
        assert st()['tail'] and st()['tail'] > 2.5, st()['tail']
        page.keyboard.press('Control+z'); assert st()['tail'] is None
        # Silence a part: same length, nothing heard
        before = kept()
        page.evaluate('redipod.view.setSelection([24, 25])'); page.keyboard.press('m')
        assert abs(kept() - before) < 0.001 and st()['adj'][0]['mute']
        rms = page.evaluate("""(async () => { const { renderRange } = await import('/js/engine/mix.js'); const e = redipod.edits.state;
            const r = (a, b) => { const y = renderRange(redipod.snd, a * 48000, b * 48000, e.sound, e.adj); let s = 0; for (const v of y) s += v * v; return Math.sqrt(s / y.length); };
            return [r(24.1, 24.9), r(23.3, 23.9), r(25.1, 25.7)]; })()""")
        assert rms[0] == 0 and rms[1] > 1e-3 and rms[2] > 1e-3, rms
        assert 'Silenced' in page.inner_text('#editsList') and page.locator('#checkList .k:has-text("Your selection")').count() == 0
        # F-040: a cough in the list can be cut out or made silent (this recording has none, so one is put in)
        page.wait_for_function('Array.isArray(redipod.coughs) && !redipod.listing', timeout=60000)
        assert page.evaluate('redipod.coughs.length') == 0, page.evaluate('redipod.coughs')
        page.evaluate("redipod.cands.push({ kind: 'cough', a: 28, b: 28.4, exact: [28, 28.4], sev: 2 })")
        page.click('#sensMore'); page.click('#sensFewer')
        page.click('#checkList li:has-text("Cough") button[aria-label*="djust"]'); page.wait_for_timeout(200); page.screenshot(path=os.path.join(tmp, 'cough.png'))
        # F-051: the place is zoomed in on and marked, and a dragged edge changes what is made silent
        view = lambda: page.evaluate('(() => { const v = redipod.view; return { sel: v.selection, span: v.viewEnd - v.viewStart, mid: (v.viewEnd + v.viewStart) / 2 }; })()')
        def edge(i, dx, touch_y=60):   # drag an edge of the marking dx pixels; returns seconds moved
            r = page.locator('#waveWrap').bounding_box(); x = r['x'] + page.evaluate(f'redipod.view.selX()[{i}]'); y = r['y'] + touch_y
            page.mouse.move(x, y); page.mouse.down(); page.mouse.move(x + dx, y, steps=6); page.mouse.up(); return dx / r['width'] * view()['span']
        v = view(); assert v['sel'] == [28, 28.4] and abs(v['span'] - 6) < 0.01 and abs(v['mid'] - page.evaluate('redipod.view.toAxis(28.2)')) < 0.01, v
        page.evaluate('window.scrollTo(0, 0)'); moved = edge(1, 60); sel = view()['sel']
        assert sel[0] == 28 and abs(sel[1] - 28.4 - moved) < 0.02, (sel, moved)
        n = len(st()['adj']); page.click('.adj-panel button:has-text("Make silent")')
        assert len(st()['adj']) == n + 1 and [st()['adj'][-1][k] for k in 'ab'] == sel, st()['adj']
        assert view()['sel'] is None
        page.keyboard.press('Control+z')
        # An adjustment follows the edges, one undo step
        page.click('#checkList li:has-text("Cough") button[aria-label*="djust"]')
        page.locator('.adj-panel input[type=range]').first.evaluate("(e) => { e.value = -3; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }")
        page.evaluate('window.scrollTo(0, 0)'); moved = edge(0, -50); r = st()['adj'][-1]
        assert r['level'] == -3 and r['b'] == 28.4 and abs(r["a"] - 28 - moved) < 0.02 and view()['sel'] == [r['a'], r['b']], (r, moved, view())
        page.wait_for_timeout(200); page.screenshot(path=os.path.join(tmp, 'place.png'))
        page.keyboard.press('Control+z'); assert [st()['adj'][-1][k] for k in 'ab'] == [28, 28.4], st()['adj']
        page.keyboard.press('Control+z'); assert len(st()['adj']) == n
        # Listening zooms and marks too, Adjust on the marking opens the place, and Show all goes back
        page.click('.adj-panel button:has-text("Reset")'); page.click('#checkList li:has-text("Cough") button[aria-label*="djust"]'); assert view()['sel'] is None
        page.click('#zoomAll'); page.wait_for_function("document.querySelector('#zoomAll').disabled"); assert view()['span'] > 30
        page.click('#checkList li:has-text("Cough") button[aria-label^="Listen"]'); page.wait_for_timeout(300)
        assert view()['sel'] == [28, 28.4] and abs(view()['span'] - 6) < 0.01 and page.is_enabled('#zoomAll'), view()
        page.evaluate('redipod.player.stop()'); page.click('.chip-sel button:has-text("Adjust")')
        assert page.locator('#checkList li.open:has-text("Cough")').count() == 1 and len(st()['adj']) == n
        page.click('#checkList li:has-text("Cough") button[aria-label*="djust"]')
        page.click('#checkList li:has-text("Cough") button[aria-label*="djust"]'); page.click('.adj-panel button:has-text("Cut out")')
        assert [28, 28.4] in st()['cuts']; page.keyboard.press('Control+z'); assert abs(kept() - before) < 0.001
        # F-055: a click on the silenced part opens it under the waveform, and its edges can be dragged; one undo step each
        page.keyboard.press('Escape'); page.evaluate('redipod.view.centerOn(24.5, 10); window.scrollTo(0, 0)'); page.wait_for_timeout(300)
        r0 = page.locator('#waveWrap').bounding_box(); spot = lambda t: (r0['x'] + page.evaluate(f'redipod.view.timeToX({t})'), r0['y'] + 90)
        page.mouse.click(*spot(24.6)); page.wait_for_timeout(300)
        r0 = page.locator('#waveWrap').bounding_box()
        assert page.is_visible('#adjDock') and 'Silenced part' in page.inner_text('#adjDock') and view()['sel'] == [24, 25], (page.inner_text('#adjDock'), view())
        page.screenshot(path=os.path.join(tmp, 'mute-open.png'))
        d0, w0 = page.locator('#adjDock .adj-panel').bounding_box(), page.locator('#waveWrap').bounding_box()
        assert 0 < d0['y'] - w0['y'] - w0['height'] < 60 and d0['x'] <= spot(24.5)[0] <= d0['x'] + d0['width'], (d0, w0)
        moved = edge(1, 60, 90); mute = next(x for x in st()['adj'] if x.get('mute'))
        assert mute['a'] == 24 and abs(mute['b'] - 25 - moved) < 0.02 and abs(kept() - before) < 0.001 and page.is_visible('#adjDock'), (mute, moved)
        edge(1, page.evaluate('((x) => x[0] - x[1] + 1)(redipod.view.selX())'), 90); assert abs(next(x for x in st()['adj'] if x.get('mute'))['b'] - 24.05) < 0.001, st()['adj']   # never dragged away
        page.keyboard.press('Control+z'); page.keyboard.press('Control+z'); assert view()['sel'] == [24, 25] and page.is_visible('#adjDock'), view()
        page.click('#adjDock button:has-text("Done")'); assert not page.is_visible('#adjDock') and view()['sel'] is None
        # F-056 and F-057: an adjustment of my own, its controls, and only that part is played, once or repeated
        page.evaluate('redipod.view.setSelection([27, 28.2])'); page.click('.chip-sel button:has-text("Adjust")'); page.wait_for_timeout(300)
        assert page.locator('#adjDock input[type=range]').count() == 3 and page.locator('#checkList .adj-panel').count() == 0
        page.screenshot(path=os.path.join(tmp, 'dock.png'))
        def heard(ms):
            out = []
            for _ in range(ms // 60): out.append(page.evaluate('redipod.player.position()')); page.wait_for_timeout(60)
            return [x for x in out if x is not None]
        page.click('.adj-play'); assert page.inner_text('.adj-play') == 'Stop'; seen = heard(2400)
        assert seen and min(seen) >= 26.99 and max(seen) <= 28.21 and max(seen) > 27.9 and not page.evaluate('redipod.player.playing'), seen
        assert abs(page.evaluate('redipod.playhead') - 27) < 0.01 and page.inner_text('.adj-play') == 'Play this part'
        page.click('.adj-repeat'); page.click('.adj-play'); seen = heard(3000)
        assert page.evaluate('redipod.player.playing') and sum(y < x - 0.5 for x, y in zip(seen, seen[1:])) >= 1 and max(seen) <= 28.21, seen
        set_range(page, '#adjDock input[type=range]', 3); seen = heard(1500)      # changing the sound goes on with the same part
        assert page.evaluate('redipod.player.playing') and min(seen) >= 26.99 and max(seen) <= 28.21, seen
        assert next(x for x in st()['adj'] if x['a'] == 27)['level'] == 3
        page.evaluate('document.activeElement.blur()'); page.keyboard.press(' '); assert not page.evaluate('redipod.player.playing')
        page.click('.adj-repeat'); page.click('.chip-adj .open:has-text("+3 dB")'); assert page.is_visible('#adjDock')
        page.keyboard.press('p'); page.wait_for_timeout(200); assert page.evaluate('redipod.player.playing') and page.inner_text('.adj-play') == 'Stop'; page.keyboard.press('p')
        # F-061: it is under Sound adjustments in Edits, not among the places to check, and opens from there
        assert page.locator('#checkList li').count() == 1 and page.locator('#checkList li:has-text("Your selection")').count() == 0
        groups = [x.replace('\n', ' ') for x in page.locator('#editsList .group').all_inner_texts()]
        assert groups == ['Start and end 2', 'Cuts and silence 2', 'Sound adjustments 1'], groups
        assert '0:27 · +3 dB' in page.inner_text('#editsList').replace('\xa0', ' '), page.inner_text('#editsList')
        page.click('#adjDock button:has-text("Done")'); page.click('#editsList .what:has-text("+3 dB")'); page.wait_for_timeout(300)
        assert page.is_visible('#adjDock') and view()['sel'] == [27, 28.2] and page.locator('#editsList li.open').count() == 1
        page.screenshot(path=os.path.join(tmp, 'edits.png'))
        # B-060: nothing that is already on screen fades in again while a slider is dragged, and one drawing loop runs
        page.evaluate('''() => { redipod.cands.push(...Array.from({ length: 8 }, (_, i) => ({ kind: 'lost', a: 9 + 3 * i, b: 9.4 + 3 * i, sev: 2 })));
            window.intro = []; document.addEventListener('animationstart', (e) => intro.push(e.target.className || e.target.id), true);
            const raf = window.requestAnimationFrame; window.frames_ = 0; window.requestAnimationFrame = (f) => { window.frames_++; return raf.call(window, f); }; }''')
        page.click('#sensMore'); page.click('#sensFewer'); page.wait_for_timeout(600)
        def drag(sel, steps=12):
            page.evaluate('window.intro.length = 0; window.frames_ = 0; window.t0_ = performance.now()'); live = page.query_selector(sel); at = page.query_selector('#checkList li'); chip = page.query_selector('.chip-sel')
            for i in range(steps):
                page.evaluate('([s, i]) => { const r = document.querySelector(s); r.value = Number(r.min) + (r.max - r.min) * (0.3 + 0.05 * (i % 10)); r.dispatchEvent(new Event("input", { bubbles: true })); }', [sel, i]); page.wait_for_timeout(60)
            assert page.evaluate('([a, b, c]) => a.isConnected && b.isConnected && c.isConnected', [live, at, chip]), sel
            rate = page.evaluate('window.frames_ / (performance.now() - window.t0_) * 1000')
            assert not page.evaluate('window.intro'), (sel, page.evaluate('window.intro')); assert rate < 140, (sel, rate)
            page.evaluate('(s) => document.querySelector(s).dispatchEvent(new Event("change", { bubbles: true }))', sel); page.wait_for_timeout(300)
            assert not page.evaluate('window.intro'), (sel, 'released', page.evaluate('window.intro'))
        here = '#adjDock .slider:nth-child(3) input'
        drag('#echoRange'); drag(here)
        page.click('.adj-repeat'); page.click('.adj-play'); page.wait_for_timeout(300)
        drag('#echoRange'); drag(here); assert page.evaluate('redipod.player.playing') and all(26.99 <= x <= 28.21 for x in heard(900))
        page.click('.adj-play'); page.click('.adj-repeat')
        page.click('#adjDock button:has-text("Remove")'); assert not page.is_visible('#adjDock') and len(st()['adj']) == n
        page.evaluate("document.querySelector('#resetSoundBtn').click()"); page.evaluate("redipod.cands = redipod.cands.filter((c) => c.kind !== 'lost')"); page.click('#sensMore'); page.click('#sensFewer')
        # F-058: a written time in the finished episode, here with the start moved
        page.click('#clockNow'); page.fill('#clockInput', '0:99'); page.keyboard.press('Enter')
        assert page.get_attribute('#clockInput', 'aria-invalid') == 'true'
        page.fill('#clockInput', '59:00'); page.keyboard.press('Enter'); assert 'long' in page.inner_text('#toast')
        page.fill('#clockInput', '0:09'); page.keyboard.press('Enter')
        assert page.inner_text('#clockNow') == '0:09' and not page.is_visible('#clockInput'), page.inner_text('#clockNow')
        assert abs(page.evaluate('redipod.playhead') - page.evaluate('redipod.edits.whereIs(9).t')) < 0.001
        page.evaluate('document.activeElement.blur()'); page.keyboard.press('t'); assert page.is_visible('#clockInput'); page.keyboard.press('Escape'); assert page.inner_text('#clockNow') == '0:09'
        # Shorten pauses, restore them
        page.click('#pausesBtn'); page.wait_for_timeout(300); page.screenshot(path=os.path.join(tmp, 'pauses.png'))
        assert '1 pause' in page.inner_text('#pauseFound').replace('\xa0', ' '), page.inner_text('#pauseFound')
        page.click('#pauseDo'); page.wait_for_function("redipod.edits.state.cuts.some((c) => c[2] === 'pause')", timeout=5000)
        assert abs(before - kept() - 1.7) < 0.25, (before, kept())
        page.click('#editsList li:has-text("shortened") .btn-small'); assert abs(kept() - before) < 0.001
        page.keyboard.press('Control+z')
        # F-037: move a part with the mouse, change other things, put it back alone
        page.evaluate("document.activeElement.blur()"); page.keyboard.press('0'); page.evaluate('window.scrollTo(0, 0)'); page.wait_for_timeout(200)
        def at(t, dx=0):   # where recording time t is on the screen now, near the bottom of the waveform
            r = page.locator('#waveWrap').bounding_box()
            return r['x'] + page.evaluate(f'redipod.view.timeToX({t})') + dx, r['y'] + r['height'] - 25
        page.mouse.move(*at(30)); page.mouse.down(); page.mouse.move(*at(33), steps=6); page.mouse.up()
        sel = page.evaluate('redipod.view.selection'); assert abs(sel[0] - 30) < 0.2 and abs(sel[1] - 33) < 0.2, sel
        moved_from = kept(); page.click('.chip-sel button:has-text("Move")')
        assert page.is_visible('#moveBar'); page.keyboard.press('Escape'); assert not page.is_visible('#moveBar') and not st()['moves']
        page.mouse.move(*at(30)); page.mouse.down(); page.mouse.move(*at(33), steps=6); page.mouse.up()
        page.click('.chip-sel button:has-text("Move")'); page.mouse.move(*at(10, 5)); page.mouse.move(*at(10)); page.wait_for_timeout(100)
        page.screenshot(path=os.path.join(tmp, 'placing.png')); page.mouse.click(*at(10))
        mv = st()['moves']; assert len(mv) == 1 and abs(mv[0]['to'] - 10) < 0.2 and abs(kept() - moved_from) < 0.001, mv
        parts = [x for x in line() if x.get('gap') is None]; assert abs(parts[1]['a'] - 30) < 0.2 and abs(parts[1]['b'] - 33) < 0.2, parts
        page.wait_for_timeout(400); page.screenshot(path=os.path.join(tmp, 'moved.png'))
        # A drag across the border of the moved part stays inside it
        page.mouse.move(*at(31)); page.mouse.down(); page.mouse.move(*at(31, 300), steps=6); page.mouse.up()
        sel = page.evaluate('redipod.view.selection'); assert abs(sel[1] - mv[0]['b']) < 0.01, sel
        edge(1, 200); assert view()['sel'] == sel, view()   # and so does a dragged edge
        edge(0, 200); now = view()['sel']; assert now is None or now[1] <= sel[1] + 0.001, now
        page.keyboard.press('Escape')
        # Playback passes both joins, and the arrows step in the finished episode
        page.evaluate('redipod.player.stop()'); page.mouse.click(*at(9.2)); seen = []
        page.keyboard.press(' ')
        for _ in range(28): seen.append(page.evaluate('redipod.player.position()')); page.wait_for_timeout(200)
        page.keyboard.press(' '); seen = [x for x in seen if x is not None]
        assert any(9 < x < 10.2 for x in seen) and any(30 < x < 33 for x in seen) and any(10.2 < x < 12 for x in seen[15:]), seen
        page.mouse.click(*at(9)); page.keyboard.press('ArrowRight'); now = page.evaluate('redipod.playhead'); assert abs(now - (mv[0]['to'] + 1)) < 0.3, now
        # A later edit survives when the move is put back from the list
        page.evaluate('redipod.edits.addCut(14, 15)'); page.click('#editsList button:has-text("Put back")')
        assert not st()['moves'] and [14, 15] in st()['cuts'] and abs(kept() - moved_from + 1) < 0.001, (st()['moves'], st()['cuts'], kept(), moved_from)
        page.keyboard.press('Control+z'); assert len(st()['moves']) == 1
        # The file is what the timeline says, with real silence where it was put
        want = kept(); page.click('#exportBtn'); page.click('#exportDialog [data-key=format] [data-val=wav]')
        with page.expect_download(timeout=120000) as dl: page.click('#doExportBtn')
        wav = os.path.join(tmp, 'out.wav'); dl.value.save_as(wav); y, _ = sf.read(wav)
        assert abs(len(y) / SR - want) < 0.01, (len(y) / SR, want)
        pos = page.evaluate('(() => { let t = 0; for (const x of redipod.edits.timeline()) { if (x.gap != null && x.id !== "tail") return [t, x.gap]; t += x.gap ?? x.b - x.a; } })()')
        a = int((pos[0] + 0.02) * SR); z = int((pos[0] + pos[1] - 0.02) * SR)
        assert abs(y[a:z]).max() == 0 and abs(y[:a - SR // 10]).max() > 0.01
        assert abs(y[-int(1.0 * SR):]).max() == 0, 'the ending is not silent'
        # F-041: name and place are asked for first; the file goes there, and closing the dialog exports nothing
        page.evaluate('''() => { window.asked = []; window.written = null; window.showSaveFilePicker = async (o) => {
            asked.push([o.suggestedName, redipod.exporting]); if (asked.length === 1) throw new DOMException('closed', 'AbortError');
            return { name: 'chosen.wav', getFile: async () => ({ size: written ? written.size : 0 }), createWritable: async () => ({ write: async (b) => { written = b; }, close: async () => {} }) }; }; }''')
        page.click('#exportBtn'); page.click('#exportDialog [data-key=format] [data-val=wav]'); page.click('#doExportBtn'); page.wait_for_timeout(300)
        assert page.evaluate('asked.length === 1 && !redipod.exporting && written === null') and page.is_enabled('#doExportBtn')
        page.click('#doExportBtn'); page.wait_for_function("!document.querySelector('#exportDialog').open", timeout=60000)
        assert page.evaluate('asked') == [['talk.wav', False], ['talk.wav', False]] and page.evaluate('written.size') == os.path.getsize(wav), page.evaluate('asked')
        assert 'Saved chosen.wav' in page.inner_text('#toast')
        # Saved with the project
        page.wait_for_function("document.querySelector('#saveState').textContent.includes('Saved')", timeout=5000)
        page.reload(); page.click('#projectList li .btn-small'); page.wait_for_selector('#editorView:not([hidden])', timeout=60000)
        assert abs(kept() - want) < 0.02 and len(st()['gaps']) == 1 and len(st()['moves']) == 1
        page.set_viewport_size({'width': 390, 'height': 844}); page.wait_for_timeout(500); page.screenshot(path=os.path.join(tmp, 'phone.png'), full_page=True)
        page.mouse.move(*at(30)); page.mouse.down(); page.mouse.move(*at(36), steps=6); page.mouse.up(); page.click('#adjustSelBtn'); page.click('#adjDock button:has-text("Done")'); page.click('#editsList li:has-text("Your selection") .what')
        page.wait_for_timeout(300); v = view(); x = page.evaluate('redipod.view.toAxis(redipod.playhead, redipod.playheadOff || 0)')
        assert abs(v['span'] - 3 * (v['sel'][1] - v['sel'][0])) < 0.1 and x < v['mid'] and v['mid'] - x < v['span'] / 2, (v, x)   # opened from Edits, zoomed in on
        page.evaluate('redipod.player.stop(); window.scrollTo(0, 0)'); page.wait_for_timeout(200); page.screenshot(path=os.path.join(tmp, 'phone-place.png'))
        assert page.evaluate('document.documentElement.scrollWidth') <= 390
        b.close()
    assert not errors, errors
    print('screenshots in', tmp); print('OK')


if __name__ == '__main__':
    main()
