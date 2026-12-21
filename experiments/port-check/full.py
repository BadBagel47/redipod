import sys, time, os, json, functools, http.server, threading
from playwright.sync_api import sync_playwright
ROOT='/home/claude/redipod'
handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
http.server.SimpleHTTPRequestHandler.log_message = lambda *a: None
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler); threading.Thread(target=srv.serve_forever, daemon=True).start()
url = f'http://127.0.0.1:{srv.server_address[1]}/?workers=2'
src = sys.argv[1]; out = sys.argv[2]
logs=[]
with sync_playwright() as p:
    b = p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
    page = b.new_page(viewport={'width': 1440, 'height': 1000}, accept_downloads=True)
    page.on('pageerror', lambda e: logs.append('PAGEERROR '+str(e)))
    page.on('console', lambda m: logs.append(m.type+' '+m.text))
    page.goto(url)
    t0=time.time()
    page.set_input_files('#fileInput', src)
    page.wait_for_selector('#editorView:not([hidden])', timeout=600000)
    print('loaded', round(time.time()-t0,1), flush=True)
    while page.evaluate('redipod.proc.state')=='running':
        page.wait_for_timeout(5000)
    tp=time.time()-t0
    print('proc', page.evaluate('redipod.proc'), round(tp,1), flush=True)
    page.wait_for_timeout(1500)
    info=page.evaluate('''() => ({flags: redipod.flags.map(f=>[f.kind, f.a, f.b, f.score]), meas: redipod.meas, measOrig: redipod.measOrig, end: redipod.edits.state.end, dur: redipod.duration})''')
    print(json.dumps(info)[:3000], flush=True)
    g=page.evaluate('''() => { const g = redipod.snd.grids; const L = (a) => Array.from(a, (v) => Math.round(v*1000)/1000); return {m: L(g.m), vadIn: L(g.vadIn), vadOut: L(g.vadOut), d0: L(g.d[0]), d1: L(g.d[1]), phi: L(g.phiMax), G0: L(g.G[0]), G1: L(g.G[1])}; }''')
    json.dump(g, open(out+'_grids.json','w'))
    page.screenshot(path=out+'_editor.png', full_page=True)
    page.click('#exportBtn'); page.wait_for_selector('#exportDialog[open]')
    t1=time.time()
    with page.expect_download(timeout=1200000) as dl:
        page.click('#doExportBtn')
    dl.value.save_as(out+'.mp3')
    print('export s', round(time.time()-t1,1), flush=True)
    for l in logs[-20:]: print(l)
