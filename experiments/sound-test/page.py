import pickle, subprocess, base64, json, numpy as np, soundfile as sf
from process import SR
CLIPS = [('e1',712,727,'Svagt och starkt'),('e1',1118,1132,'Svagt tal'),('e2',780,796,'Svagt tal, andra personen'),('e1',358,378,'Skrattet')]
RATE = {'original':'192k','ny128':'128k'}

res = pickle.load(open('res.pkl', 'rb'))
gap = np.zeros(int(.4 * SR))
pos, t = [], 0.
for p, (e, a, b, name) in zip(res['original'], CLIPS):
    ep = 'Avsnitt 1' if e == 'e1' else 'Avsnitt 2'
    pos.append(dict(s=round(t, 3), d=len(p) / SR, n=name, e=f'{ep}, {a//60}:{a%60:02d}'))
    t += len(p) / SR + .4
audio = {}
for k, parts in res.items():
    parts = [p.copy() for p in parts]
    for p in parts:
        r = np.linspace(0, 1, 960)
        p[:960] *= r
        p[-960:] *= r[::-1]
    x = np.concatenate([q for p in parts for q in (p, gap)])
    sf.write(f'v_{k}.wav', x, SR, subtype='PCM_24')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', f'v_{k}.wav', '-ac', '1', '-b:a', RATE.get(k, '96k'), f'v_{k}.mp3'], check=True)
    audio[k] = base64.b64encode(open(f'v_{k}.mp3', 'rb').read()).decode()

html = r'''<!DOCTYPE html><html lang="sv"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Redipod ljudtest</title><meta name="theme-color" content="#16181d"><style>
:root{color-scheme:dark;--bg:#16181d;--card:#20242c;--line:#39404d;--tx:#eef0f4;--mut:#a9b1bf;--ac:#ffb454}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}:focus:not(:focus-visible){outline:none}:focus-visible{outline:2px solid var(--ac);outline-offset:2px}
body{margin:0;background:var(--bg);color:var(--tx);font:16px/1.5 system-ui,sans-serif}main{max-width:560px;margin:auto;padding:20px 16px 40px}
h1{font-size:22px;margin:0 0 4px}p{margin:0 0 16px;color:var(--mut)}h2{font-size:16px;margin:24px 0 8px}
button{font:inherit;color:inherit;background:var(--card);border:1px solid var(--line);border-radius:10px;min-height:48px;padding:8px 14px;cursor:pointer;user-select:none;-webkit-user-select:none;text-align:left}
button:active{transform:scale(.98)}button:disabled{opacity:.5}
.v{display:grid;grid-template-columns:1fr 1fr;gap:8px;position:sticky;top:0;background:var(--bg);padding:8px 0}.v button{text-align:center}
[aria-pressed=true]{border-color:var(--ac);background:#3a2f1c;font-weight:600}
.c{display:grid;gap:8px}.c button{display:flex;justify-content:space-between;align-items:center;gap:12px;position:relative;overflow:hidden}
.c small{color:var(--mut);font-variant-numeric:tabular-nums;white-space:nowrap}.bar{position:absolute;left:0;bottom:0;height:3px;width:100%;background:var(--ac);transform:scaleX(0);transform-origin:left}
</style></head><body><main><h1>Ljudtest 4</h1><p id="st" role="status">Laddar ljudet …</p>
<h2>Version</h2><div class="v" id="v"></div><h2>Ställe</h2><div class="c" id="c"></div></main><script>
const A=__A__,P=__P__,N={original:"Original",nu:"Som i hela avsnittet",ny:"Klarare s-ljud",ny128:"Klarare s-ljud, 128 kbps"};
const $=i=>document.getElementById(i),C=new(window.AudioContext||webkitAudioContext)(),B={},G={};let cur="original",on=-1,src=[],t0=0;
for(const k in N){G[k]=C.createGain();G[k].gain.value=k===cur?1:0;G[k].connect(C.destination);
const b=document.createElement("button");b.textContent=N[k];b.dataset.k=k;b.setAttribute("aria-pressed",k===cur);b.onclick=()=>{cur=k;for(const j in G)G[j].gain.setTargetAtTime(j===k?1:0,C.currentTime,.008);
document.querySelectorAll("#v button").forEach(x=>x.setAttribute("aria-pressed",x.dataset.k===k))};$("v").append(b)}
P.forEach((p,i)=>{const b=document.createElement("button");b.disabled=true;b.innerHTML=`<span>${p.n}</span><small>${p.e}</small><span class="bar"></span>`;b.setAttribute("aria-pressed",false);b.onclick=()=>play(i);$("c").append(b)});
function stop(){src.forEach(s=>{s.onended=null;try{s.stop()}catch(e){}});src=[];on=-1;paint()}
function paint(){[...$("c").children].forEach((b,i)=>{b.setAttribute("aria-pressed",i===on);b.lastChild.style.transform=`scaleX(${i===on?Math.max(0,Math.min(1,(C.currentTime-t0)/P[i].d)):0})`});if(on>=0)requestAnimationFrame(paint)}
async function play(i){if(i===on)return stop();stop();await C.resume();t0=C.currentTime+.05;for(const k in N){const s=C.createBufferSource();s.buffer=B[k];s.connect(G[k]);s.start(t0,P[i].s,P[i].d);src.push(s)}src[0].onended=stop;on=i;paint()}
(async()=>{try{for(const k in N){const b=Uint8Array.from(atob(A[k]),c=>c.charCodeAt(0));B[k]=await C.decodeAudioData(b.buffer)}
$("st").textContent="Tryck på ett ställe och byt version medan det spelar. Tryck igen för att stoppa.";document.querySelectorAll("button").forEach(b=>b.disabled=false);window.ready=1}
catch(e){$("st").textContent="Ljudet gick inte att ladda här. Ladda ner sidan och öppna den i webbläsaren."}})();
</script></body></html>'''
open('Redipod ljudtest 4.html', 'w').write(html.replace('__A__', json.dumps(audio)).replace('__P__', json.dumps(pos, ensure_ascii=False)))
