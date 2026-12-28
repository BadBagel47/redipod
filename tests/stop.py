"""Browser test of stopping things: opening a file, the preparation of the studio sound (F-066) and an export (F-067).

Usage: python3 tests/stop.py    Needs the same as smoke.py.
"""
import os, sys, tempfile
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from smoke import serve
from editing import make

tmp = tempfile.mkdtemp()


def main():
    src = os.path.join(tmp, 'talk.wav'); make(src); srv = serve(); errors = []
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'], **({'executable_path': os.environ['CHROMIUM']} if os.environ.get('CHROMIUM') else {}))
        ctx = b.new_context(accept_downloads=True, viewport={'width': 1280, 'height': 1000})
        ctx.add_init_script('window.showSaveFilePicker = undefined')
        page = ctx.new_page(); downloads = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.on('download', lambda d: downloads.append(d.suggested_filename))
        page.goto(f'http://127.0.0.1:{srv.server_address[1]}/')
        # Opening: Cancel goes back to the start page at once, nothing opens later and no project is left
        page.evaluate('''() => { const f = OfflineAudioContext.prototype.decodeAudioData;
            OfflineAudioContext.prototype.decodeAudioData = async function (d) { const r = await f.call(this, d); if (window.slow) await new Promise((q) => setTimeout(q, 900)); return r; }; window.slow = true; }''')
        page.set_input_files('#fileInput', src); page.wait_for_selector('#loadingCard:not([hidden])')
        assert page.inner_text('#loadingBack') == 'Cancel'; page.click('#loadingBack')
        assert page.is_visible('#dropZone') and not page.is_visible('#loadingCard'); page.wait_for_timeout(1500)
        assert not page.is_visible('#editorView') and page.locator('#projectList li').count() == 0
        # Preparing: Stop, edit meanwhile, Continue from the parts that are done
        page.evaluate('window.slow = false'); page.set_input_files('#fileInput', src); page.wait_for_selector('#editorView:not([hidden])', timeout=60000)
        page.wait_for_function("redipod.proc.state === 'running' && redipod.proc.frac > 0", timeout=120000, polling=20)
        box = page.locator('#checkCard').bounding_box(); page.click('#procBtn')
        assert page.evaluate('redipod.proc.state') == 'stopped' and page.inner_text('#procBtn') == 'Continue' and 'paused' in page.inner_text('#procBox')
        assert abs(page.locator('#checkCard').bounding_box()['height'] - box['height']) < 2
        page.screenshot(path=os.path.join(tmp, 'paused.png'))
        frac = page.evaluate('redipod.proc.frac'); page.wait_for_timeout(1500)
        assert page.evaluate('[redipod.proc.frac, redipod.proc.state, redipod.snd.ready]') == [frac, 'stopped', False]
        page.evaluate('redipod.edits.addCut(14, 15)'); assert page.evaluate('redipod.edits.state.cuts.length') == 1
        # Export goes on with it; cancelled, it is paused again
        page.click('#exportBtn'); assert 'paused' in page.inner_text('#exportNote'); page.click('#doExportBtn')
        page.wait_for_function("redipod.proc.state === 'running'", timeout=5000); page.click('#exportDialog .dialog-foot [value=cancel]')
        page.wait_for_function("redipod.proc.state === 'stopped' && !redipod.exporting", timeout=5000); assert not downloads
        page.click('#procBtn'); page.wait_for_function("redipod.proc.state === 'done'", timeout=300000, polling=100)
        assert page.evaluate('redipod.snd.ready') and page.evaluate('redipod.edits.state.cuts.length') == 1
        # Export: cancelled in every step, with Cancel, the cross and Escape. The empty file at the chosen place is removed
        for step, how in (('Making the studio sound', '.dialog-foot [value=cancel]'), ('Checking the MP3 level', '.dialog-head [value=cancel]'), ('Making the MP3 file', None)):
            page.evaluate('''([step, how]) => { window.removed = 0; window.showSaveFilePicker = async () => ({ name: 'x.mp3', getFile: async () => ({ size: 0 }), remove: async () => { removed++; }, createWritable: async () => { throw new Error('written'); } });
                window.hit = false; const o = new MutationObserver(() => { if (hit || !document.querySelector('#exportStatus').textContent.startsWith(step)) return; hit = true; o.disconnect();
                    const d = document.querySelector('#exportDialog'); if (how) d.querySelector(how).click(); else { d.dispatchEvent(new Event('cancel')); d.close(); } });
                o.observe(document.querySelector('#exportStatus'), { childList: true, characterData: true, subtree: true }); }''', [step, how])
            page.click('#exportBtn'); page.click('#doExportBtn'); page.wait_for_function("hit && !redipod.exporting && removed === 1", timeout=60000)
            page.wait_for_timeout(700); assert not downloads and not page.is_visible('#exportDialog') and 'cancelled' in page.inner_text('#toast'), (step, downloads)
        # and the next export works, with nothing left of the ones before
        page.evaluate('window.showSaveFilePicker = undefined'); page.click('#exportBtn')
        assert page.is_enabled('#doExportBtn') and not page.is_visible('#exportStatus')
        with page.expect_download(timeout=60000): page.click('#doExportBtn')
        page.wait_for_timeout(300); assert downloads == ['talk.mp3'], downloads
        b.close()
    assert not errors, errors
    print('screenshots in', tmp); print('OK')


if __name__ == '__main__':
    main()
