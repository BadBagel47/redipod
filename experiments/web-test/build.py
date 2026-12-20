import base64, json

d = 'package/dist/'
b64 = lambda p: base64.b64encode(open(p, 'rb').read()).decode()
assets = {
    'ort': b64(d + 'ort.wasm.bundle.min.mjs'),
    'wasm': b64(d + 'ort-wasm-simd-threaded.wasm'),
    'enc': b64('tmp/export/enc.onnx'),
    'erb': b64('tmp/export/erb_dec.onnx'),
    'df': b64('tmp/export/df_dec.onnx'),
    'worker': b64('worker.js'),
}

html = r'''<!DOCTYPE html><html lang="sv"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Redipod webbtest</title><meta name="theme-color" content="#16181d"><style>
:root{color-scheme:dark;--bg:#16181d;--card:#20242c;--line:#39404d;--tx:#eef0f4;--mut:#a9b1bf;--ac:#ffb454;--ok:#7bd88f;--bad:#ff7a7a}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}:focus:not(:focus-visible){outline:none}:focus-visible{outline:2px solid var(--ac);outline-offset:2px}
body{margin:0;background:var(--bg);color:var(--tx);font:16px/1.5 system-ui,sans-serif}main{max-width:620px;margin:auto;padding:24px 16px 48px}
h1{font-size:22px;margin:0 0 4px}p{margin:0 0 16px;color:var(--mut)}
label.btn{display:inline-flex;align-items:center;min-height:48px;padding:8px 18px;border-radius:10px;background:var(--card);border:1px solid var(--line);cursor:pointer;user-select:none}
label.btn:active{transform:scale(.98)}input[type=file]{position:absolute;opacity:0;width:1px;height:1px}
#log{margin-top:20px;display:grid;gap:6px}.row{display:flex;justify-content:space-between;gap:12px;padding:10px 12px;background:var(--card);border-radius:10px}
.row b{font-variant-numeric:tabular-nums;white-space:nowrap}.v{margin-top:16px;padding:14px;border-radius:10px;border:1px solid var(--line);font-size:17px}
</style></head><body><main><h1>Webbtest</h1>
<p>Testar om ljudbearbetningen går att köra i den här webbläsaren. Välj en originalfil. Ljudet lämnar inte datorn. Testet tar några minuter, och datorn kan bli varm under tiden.</p>
<label class="btn" id="pick">Välj ljudfil<input type="file" id="f" accept="audio/*,.m4a,.wav,.mp3"></label>
<div id="log" role="status"></div><div id="v"></div></main><script>
const A=__ASSETS__;
const bytes=s=>{const b=atob(s),u=new Uint8Array(b.length);for(let i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return u};
const blobUrl=(s,t)=>URL.createObjectURL(new Blob([bytes(s)],{type:t}));
const $=i=>document.getElementById(i),row=(a,b)=>{const r=document.createElement("div");r.className="row";r.innerHTML=`<span>${a}</span><b>${b}</b>`;$("log").append(r);return r};
const fmt=ms=>ms<60000?`${(ms/1000).toFixed(1)} s`:`${(ms/60000).toFixed(1)} min`;
const ortSrc=new TextDecoder().decode(bytes(A.ort)),workerUrl=blobUrl(A.worker,"text/javascript");
const assets={ortSrc,wasm:bytes(A.wasm).buffer,enc:bytes(A.enc),erb:bytes(A.erb),df:bytes(A.df)};
function run(left,right){return new Promise((ok,no)=>{const w=new Worker(workerUrl);w.onmessage=e=>{w.terminate();e.data.ok?ok(e.data):no(new Error(e.data.error))};w.onerror=e=>{w.terminate();no(new Error(e.message||"Worker-fel"))};
w.postMessage({...assets,wasm:assets.wasm.slice(0),left,right})})}
$("f").onchange=async e=>{const file=e.target.files[0];if(!file)return;$("pick").style.display="none";$("log").innerHTML="";$("v").innerHTML="";
try{const cores=navigator.hardwareConcurrency||4,W=Math.max(1,Math.min(8,cores-1));row("Processorkärnor",cores);
let t=performance.now();const ctx=new (window.OfflineAudioContext||webkitOfflineAudioContext)(2,48000,48000);
const buf=await ctx.decodeAudioData(await file.arrayBuffer());const tDec=performance.now()-t;
const dur=buf.duration;row("Avkodning",`${fmt(tDec)} för ${(dur/60).toFixed(1)} min`);row("Minne för ljudet",`${Math.round(dur*buf.sampleRate*buf.numberOfChannels*4/1e6)} MB`);
if(buf.numberOfChannels<2||buf.sampleRate!==48000)throw new Error(`Filen har ${buf.numberOfChannels} kanaler och ${buf.sampleRate} Hz, testet behöver stereo i 48 kHz`);
const L=buf.getChannelData(0),R=buf.getChannelData(1),SEG=30*48000,seg=k=>{const s=Math.floor((k+1)*(L.length-SEG)/(W+2));return[L.slice(s,s+SEG),R.slice(s,s+SEG)]};
const r1=row("Steg 1: en bit på 30 s","kör …");const one=await run(...seg(0));
r1.lastChild.textContent=fmt(one.stft+one.wpe+one.dfn);row("… varav ekoborttagning",fmt(one.wpe));row("… varav AI-modellen",fmt(one.dfn));
const r2=row(`Steg 2: ${W} bitar samtidigt`,"kör …");t=performance.now();await Promise.all([...Array(W)].map((_,k)=>run(...seg(k))));const wall=performance.now()-t;r2.lastChild.textContent=fmt(wall);
const per30=wall/W,total=per30*dur/30*1.15;row("Uppskattad tid för hela filen",fmt(total));
const v=$("v");v.className="v";
if(total<10*60000){v.style.borderColor="var(--ok)";v.textContent="Bra: webbläsaren klarar bearbetningen på rimlig tid."}
else if(total<30*60000){v.style.borderColor="var(--ac)";v.textContent="Det går, men tar en stund. Det fungerar om man låter datorn jobba medan man gör annat."}
else{v.style.borderColor="var(--bad)";v.textContent="För långsamt i den här webbläsaren."}
window.result={cores,W,decode:tDec,dur,one,wall,total}}
catch(err){const v=$("v");v.className="v";v.style.borderColor="var(--bad)";v.textContent="Testet stoppade: "+err.message;window.result={error:String(err)}}
finally{$("pick").style.display=""}};
window.ready=1;
</script></body></html>'''
open('Redipod webbtest.html', 'w').write(html.replace('__ASSETS__', json.dumps(assets)))
