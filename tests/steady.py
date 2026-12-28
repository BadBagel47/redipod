"""Nothing that is already on screen may fade in again, blink or jump when something else changes (F-065).

Uses every control and fails when something that was there gets its intro again, when the control that was used is made
anew under the pointer, when a box moves or changes size without being listed here as expected, or when more than one
drawing loop runs. Every button and field with an id in index.html must be used here or be in EXEMPT with a reason.

Usage: python3 tests/steady.py    Needs the same as smoke.py.
"""
import os, re, sys, tempfile
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from smoke import serve, ROOT
from editing import make

tmp = tempfile.mkdtemp()
EXEMPT = {
    'fileInput': 'opens another recording', 'loadingBack': 'tests/stop.py', 'procBtn': 'tests/stop.py', 'doExportBtn': 'tests/stop.py',
    'methodNew': 'needs a graphics chip, tests/smoke.py', 'methodPrevious': 'already in use without a graphics chip',
    'settingsBackupBtn': 'only downloads a file', 'settingsRestoreBtn': 'opens the file dialog', 'settingsFile': 'hidden file field', 'presetUndoBtn': 'tests/smoke.py',
    'newFileBtn': 'leaves the page',
}
WATCH = '''() => {
  const name = (e) => { const own = (x) => (x.id ? '#' + x.id : x.className && x.className.baseVal === undefined ? '.' + String(x.className).trim().split(/\\s+/).join('.') : x.tagName.toLowerCase()); const p = e.id ? null : e.parentElement?.closest('[id]'); return (p ? '#' + p.id + ' ' : '') + own(e); };
  window.W = { intro: [], frames: 0 };
  document.addEventListener('animationstart', (e) => W.intro.push(name(e.target)), true);
  const raf = window.requestAnimationFrame; window.requestAnimationFrame = (f) => { W.frames++; return raf.call(window, f); };
  window.boxes = () => { const o = {}; for (const e of document.querySelectorAll('.card, .topbar, dialog[open], dialog[open] .segmented, dialog[open] .setting, dialog[open] .preset, #waveWrap, #overviewWrap, #sliders, #playBtn, .wave-toolbar .segmented, .compare, #sensFewer, #sensMore, .top-actions > button')) {
    if (!e.getClientRects().length) continue; const r = e.getBoundingClientRect(); let k = name(e), i = 2; while (o[k]) k = name(e) + ' ' + i++; const y = e.closest('dialog') ? e.closest('.dialog-body')?.scrollTop ?? 0 : scrollY; o[k] = [r.x, r.y + y, r.width, r.height].map((v) => Math.round(v)); } return o; };
}'''


def main():
    src = os.path.join(tmp, 'talk.wav'); make(src); srv = serve(); errors, bad, used = [], [], set()
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'], **({'executable_path': os.environ['CHROMIUM']} if os.environ.get('CHROMIUM') else {}))
        page = b.new_page(viewport={'width': 1280, 'height': 1000}); page.on('pageerror', lambda e: errors.append(str(e)))
        page.add_init_script('window.showSaveFilePicker = undefined'); page.goto(f'http://127.0.0.1:{srv.server_address[1]}/'); page.evaluate(WATCH)

        def check(name, do, new=(), grows=(), target=None, wait=320, playing=False):
            """new = names that may fade in, grows = boxes that may move or change size ('*' for any)."""
            before = page.evaluate('W.intro.length = 0, W.frames = 0, window.T0 = performance.now(), boxes()'); el = page.query_selector(target) if target else None
            do(); page.wait_for_timeout(wait)
            intro = [x for x in page.evaluate('W.intro') if not any(n in x for n in new)]
            if intro: bad.append(f'{name}: fades in again: {sorted(set(intro))}')
            after = page.evaluate('boxes()')
            moved = {k: (v, after[k]) for k, v in before.items() if k in after and max(abs(x - y) for x, y in zip(v, after[k])) > 1 and '*' not in grows and not any(g in k for g in grows)}
            if moved: bad.append(f'{name}: moved: {dict(list(moved.items())[:4])}')
            if el and not el.evaluate('(e) => e.isConnected'): bad.append(f'{name}: {target} was made anew under the pointer')
            rate = page.evaluate('W.frames / (performance.now() - T0) * 1000')
            if rate > (140 if playing else 80): bad.append(f'{name}: {rate:.0f} drawings a second')

        def click(sel, name=None, **k):
            for i in re.findall(r'#(\w+)', sel): used.add(i)
            check(name or sel, lambda: page.click(sel, timeout=4000), **({'target': sel} | k))
        def key(k, **o): check(f'key {k}', lambda: (page.evaluate('document.activeElement.blur()'), page.keyboard.press(k)), **o)
        def slide(sel, **k):
            used.update(re.findall(r'#(\w+)', sel))
            def do():
                for i in range(10):
                    page.evaluate('([s, i]) => { const r = document.querySelector(s); r.value = +r.min + (r.max - r.min) * (0.1 + 0.08 * i); r.dispatchEvent(new Event("input", { bubbles: true })); }', [sel, i]); page.wait_for_timeout(40)
            check(f'slide {sel}', do, target=sel, **k)
            check(f'release {sel}', lambda: page.evaluate('(s) => document.querySelector(s).dispatchEvent(new Event("change", { bubbles: true }))', sel), wait=900, **k)

        page.set_input_files('#fileInput', src); page.wait_for_selector('#editorView:not([hidden])', timeout=60000); page.wait_for_timeout(500)
        # While the studio sound is prepared, only numbers change
        check('preparing', lambda: page.wait_for_timeout(2500))
        page.wait_for_function("redipod.proc.state === 'done' && Array.isArray(redipod.coughs) && !redipod.listing", timeout=300000, polling=200)
        page.evaluate('''() => { redipod.cands.push(...Array.from({ length: 10 }, (_, i) => ({ kind: i % 3 ? 'lost' : 'laugh', a: 9 + 2.5 * i, b: 9.4 + 2.5 * i, sev: 2 })));
            redipod.edits.addCut(14, 14.8); redipod.edits.addGap(20, 1); redipod.edits.addAdj({ key: 'sel-x', a: 30, b: 32, level: 2 }); redipod.edits.addMute(26, 27); }''')
        page.click('#sensMore'); page.click('#sensFewer'); page.wait_for_timeout(1500)
        below = ('.card', '#overviewWrap', '#playBtn', '.compare', '#sliders')      # what is under the waveform when the panel opens
        side = ('#editorView .card', '#checkCard')
        # Playing and moving about
        click('#playBtn', wait=900, playing=True); click('#modeOriginal', wait=500, playing=True); click('#modeProcessed', wait=500, playing=True)
        check('seek while playing', lambda: page.mouse.click(400, 260), playing=True); click('#playBtn')
        for k in ('ArrowRight', 'ArrowLeft', '.', ','): key(k)
        click('#clockNow', target=None); used.add('clockInput'); check('go to a time', lambda: (page.keyboard.type('0:12'), page.keyboard.press('Enter')))
        for s in ('#zoomIn', '#zoomIn', '#zoomOut', '#zoomAll', '#cutsFold', '#cutsShow'): click(s)
        # Sound
        for s in ('#echoRange', '#balRange', '#keepRange'): slide(s)
        click('#undoBtn'); click('#redoBtn')
        click('#advancedBtn', new=('#advanced',), grows=('*',)); click('#musicCheck'); click('#musicCheck'); click('#resetSoundBtn', new=('#toast',)); click('#advancedBtn', grows=('*',))
        # To check
        row = '#checkList li:nth-child({})'
        click(row.format(2) + ' button[aria-pressed]', 'tick', target=None); click(row.format(2) + ' button[aria-pressed]', 'untick', target=None)
        click('#sensMore', new=('#checkList', '.pin'), grows=side); click('#sensFewer', grows=side)
        click(row.format(3) + ' button[aria-label^=Listen]', 'listen to a place', new=('.chip-sel',), playing=True, wait=700, target=None); key(' ')
        click(row.format(3) + ' button[aria-label^=Adjust]', 'open a place', new=('.adj-panel', '.chip-sel'), grows=below, target=None)
        slide('#adjDock .slider input', new=('.chip-adj', '#editsList'), grows=side)
        click('#adjDock .adj-repeat', 'repeat'); click('#adjDock .adj-play', 'play this part', playing=True); slide('#adjDock .slider input', playing=True); click('#adjDock .adj-play', 'stop this part')
        click(row.format(4) + ' button[aria-label^=Adjust]', 'open another place', new=('.adj-panel',), grows=below, target=None)
        click('#adjDock button:has-text("Done")', 'done', grows=below, target=None)
        # Edits
        click('#editsList .what:has-text("+2 dB")', 'open from Edits', new=('.adj-panel', '.chip-sel'), grows=below, target=None)
        check('longer', lambda: page.evaluate('redipod.edits.live((s) => { s.adj.find((r) => r.key === "sel-x").b = 33; }); redipod.edits.endLive()'))
        click('#adjDock button:has-text("Done")', 'done', grows=below, target=None)
        page.evaluate('redipod.view.centerOn(20, 40); redipod.view.setSelection([34, 35])'); page.wait_for_timeout(400)
        click('#adjustSelBtn', new=('.adj-panel', '.chip-adj', '#editsList'), grows=below); click('#adjDock button:has-text("Remove")', 'remove', new=('#toast',), grows=below, target=None)
        key('g', new=('#editsList', '.chip-gap', '#toast'), grows=side); click('#undoBtn', grows=side); click('#redoBtn', new=('#editsList', '.chip-gap'), grows=side); click('#undoBtn', grows=side)
        for s in ('#setStartBtn', '#setEndBtn', '#findStartBtn', '#findEndBtn'):
            if s == '#setEndBtn': page.evaluate('redipod.playhead = 36')
            click(s, new=('#editsList', '#toast', '.chip'), grows=side, playing=True, wait=500); page.evaluate('document.activeElement.blur()')
            if page.evaluate('redipod.player.playing'): page.keyboard.press(' ')
        click('#addGapBtn', new=('#editsList', '.chip-gap', '#toast'), grows=side)
        page.evaluate('redipod.view.setSelection([30.5, 31.5])'); page.wait_for_timeout(300)
        click('.chip-sel button:has-text("Move")', 'move', new=('#moveBar',), grows=below, target=None); click('#moveCancel', grows=below)
        page.evaluate('redipod.view.setSelection([33.2, 34])'); page.click('.chip-sel button:has-text("Move")'); page.evaluate('redipod.playhead = 10; redipod.playheadOff = 0'); click('#moveHere', new=('#editsList', '.chip', '#toast'), grows=('*',))
        # Dialogs
        click('.voice', 'rename a voice', new=('#promptDialog',), target=None); used.update(('promptInput', 'promptOk')); check('save the name', lambda: (page.keyboard.type('Anna'), page.click('#promptOk')))
        page.evaluate('redipod.edits.setStart(0)'); page.wait_for_timeout(500); click('#pausesBtn', new=('#pausesDialog',))
        for s in ('#pauseOverPlus', '#pauseOverMinus', '#pauseToPlus', '#pauseToMinus'): click(s)
        click('#pauseDo', new=('#editsList', '.chip', '#toast'), grows=side)
        click('#keysBtn', new=('#keysDialog',)); click('#keysResetBtn', grows=('*',), target=None); page.keyboard.press('Escape'); page.wait_for_timeout(200)
        for width in (1280, 390):
            page.set_viewport_size({'width': width, 'height': 1000}); page.wait_for_timeout(500)
            click('#presetBtn', f'export button, {width}', new=('#exportDialog',)); page.keyboard.press('Escape'); click('#exportBtn', new=('#exportDialog',))
            for t in ('Speech + music', 'For video', 'Work file', 'Speech'): click(f'#builtinPresets .preset:has(span:text-is("{t}"))', f'preset {t}, {width}')
            for k, n in (('format', 2), ('channels', 2), ('kbps', 3), ('lufs', 4)):
                for i in range(n, 0, -1): 
                    s = f'#exportDialog [data-key={k}] button:nth-child({i})'
                    if page.is_enabled(s): click(s, f'{k} {i}, {width}')
            click('#silPlus', f'silPlus {width}'); click('#silMinus', f'silMinus {width}'); used.add('fileNameInput'); check('file name', lambda: page.fill('#fileNameInput', 'episode'))
            if width == 1280:
                click('#savePresetBtn', new=('#promptDialog',)); check('save a preset', lambda: page.click('#promptOk'), new=('#toast',), grows=('*',))
            page.screenshot(path=os.path.join(tmp, f'export-{width}.png')); page.keyboard.press('Escape'); page.wait_for_timeout(200)
        b.close()
    ids = [re.search(r'id="(\w+)"', t).group(1) for t in re.findall(r'<(?:button|input|select|textarea)\b[^>]*\bid="\w+"[^>]*>', open(os.path.join(ROOT, 'index.html')).read())]
    missing = [i for i in ids if i not in used and i not in EXEMPT]
    if missing: bad.append(f'controls that are not used in this test: {missing}')
    print('screenshots in', tmp)
    assert not errors, errors
    assert not bad, '\n' + '\n'.join(bad)
    print('OK')


if __name__ == '__main__':
    main()
