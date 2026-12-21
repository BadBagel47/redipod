import sys, time, os, functools, http.server, threading
from playwright.sync_api import sync_playwright
ROOT='/home/claude/redipod'
handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
http.server.SimpleHTTPRequestHandler.log_message = lambda *a: None
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler); threading.Thread(target=srv.serve_forever, daemon=True).start()
url = f'http://127.0.0.1:{srv.server_address[1]}/'
src = sys.argv[1]
logs=[]
with sync_playwright() as p:
    b = p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
    page = b.new_page(viewport={'width': 1440, 'height': 1000})
    page.on('pageerror', lambda e: logs.append('PAGEERROR '+str(e)))
    page.on('console', lambda m: logs.append(m.type+' '+m.text))
    page.goto(url)
    t0=time.time()
    page.set_input_files('#fileInput', src)
    page.wait_for_selector('#editorView:not([hidden])', timeout=600000)
    print('loaded', round(time.time()-t0,1))
    last=None
    while True:
        st = page.evaluate('redipod.proc')
        if st['state']!='running':
            break
        if time.time()-t0>1800: break
        if st!=last and int(time.time()-t0)%15==0: print(st, round(time.time()-t0)); last=st
        page.wait_for_timeout(1000)
    print('proc', page.evaluate('redipod.proc'), round(time.time()-t0,1))
    print('flags', page.evaluate('redipod.flags.map(f=>[f.kind, Math.round(f.a*10)/10, Math.round(f.b*10)/10])'))
    print('meas', page.evaluate('redipod.meas'))
    print('end', page.evaluate('redipod.edits.state.end'), page.evaluate('redipod.duration'))
    page.wait_for_timeout(800)
    page.screenshot(path='/home/claude/port/dev.png', full_page=True)
    for l in logs[-20:]: print(l)
