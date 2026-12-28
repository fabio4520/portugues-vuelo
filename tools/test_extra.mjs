import {chromium} from 'playwright'
import fs from 'node:fs'
import {execFile,spawn} from 'node:child_process'
import {promisify} from 'node:util'
import {pathToFileURL} from 'node:url'
import net from 'node:net'
const read=n=>JSON.parse(fs.readFileSync('docs/'+n+'.json')), [ps,ds,di,fa,cs,plan]=['phrases','dialogs','dictionary','traps','categories','plan'].map(n=>read('data/'+n)),log=console.log
if(process.argv[2]=='probe'){
let files=fs.readdirSync('audio').filter(x=>x.endsWith('.mp3')),bad=[],ok=0
await Promise.all(Array.from({length:6},async()=>{while(files.length){let f=files.pop();try{let d=+(await promisify(execFile)('ffprobe',['-v','error','-show_entries','format=duration','-of','csv=p=0','audio/'+f],{windowsHide:true})).stdout;if(!(d>=.4&&d<=20))bad.push([f,d]);ok++}catch(e){log(f,e.message)}}}))
log(ok,JSON.stringify(bad));process.exit()}
const {items,packs}=read('packs/index'),keys=[...ps.flatMap(p=>[p.id,p.id+'_slow',p.id+'_es']),...ds.flatMap(d=>d.lineas.map((l,i)=>d.id+'-'+String(i+1).padStart(2,'0'))),...di.map(x=>x[0]),...fa.falsos_amigos.map(x=>x.id)]
let bins={}
for(let [f,size] of Object.entries(packs)){let b=bins[f]=fs.readFileSync('docs/packs/'+f);if(b.length!=size)log(f,size,b.length)}
for(let [k,[f,o,l]] of Object.entries(items)){let b=bins[f];if(o<0||l<3||o+l>b.length||!(b.toString('ascii',o,o+3)=='ID3'||b[o]==255&&(b[o+1]&224)==224))log('bad',k);if(!b.subarray(o,o+l).equals(fs.readFileSync('audio/'+k+'.mp3')))log('diff',k)}
log(keys.length,new Set(keys).size,Object.keys(items).length,keys.filter(k=>!items[k]),Object.keys(packs).length,ds.length,fa.falsos_amigos.length)

const srv=net.createServer();await new Promise(r=>srv.listen(0,'127.0.0.1',r));let port=srv.address().port;srv.close()
const base='http://127.0.0.1:'+port+'/',server=spawn('python',['-m','http.server',String(port),'--bind','127.0.0.1','--directory','docs'],{stdio:'ignore',windowsHide:true})
let b
try{
b=await chromium.launch();log(b.version(),port)
async function page(width=390){let c=await b.newContext({viewport:{width,height:width==390?844:740},isMobile:true,hasTouch:true}),p=await c.newPage();p.setDefaultTimeout(4500)
p.on('console',m=>{if(['error','warning'].includes(m.type()))log('console',m.text().slice(0,125),m.location().url.slice(-60))});p.on('pageerror',e=>log('ERR',e.stack.slice(0,250)));p.on('dialog',d=>d.accept())
await p.addInitScript(()=>{for(let t of ['unhandledrejection','securitypolicyviolation'])addEventListener(t,e=>console.error(t,e.reason||e.blockedURI))})
return p}
const sleep=n=>new Promise(r=>setTimeout(r,n)),ready=async p=>p.waitForSelector('body.ready',{timeout:20000}),done=p=>p.waitForFunction(()=>App.Offline.state.status==='done',null,{timeout:60000}),go=async(p,h)=>{await p.evaluate(h=>location.hash='#/'+h,h);await p.waitForTimeout(80)},click=(p,s)=>p.locator(s).first().click(),audio=async p=>p.waitForFunction(()=>App.Audio.el.currentTime>.13&&!App.Audio.el.error&&App.Audio.el.src.startsWith('blob:'))
await sleep(600)
async function mode(m,i){let p=await page(i==1?360:390);await p.goto(base+'#/oido?src=cat%3Abasico');await ready(p);await done(p);await p.context().setOffline(true);await p.reload();await ready(p);await p.getByText(m,{exact:true}).first().click();await click(p,'.play-big');await audio(p)
let state=()=>p.evaluate(()=>[App.Player.state.idx,App.Player.state.playing,App.Audio.el.paused,App.Store.settings.mode,App.Audio.el.duration])
log(m,await state());for(let i=1;i<=6;i++){await p.waitForFunction(i=>App.Player.state.idx===i&&App.Audio.el.currentTime>.12&&!App.Audio.el.paused,i,{timeout:35000});log(m,i)}
for(let s of ['.play-big','.play-big','[aria-label=Siguiente]','[aria-label=Anterior]','.play-big']){await click(p,s);await sleep(350);log(s,await state())}}
if(process.argv[2]=='modes')await Promise.all(['Escuchar','Recordar','Shadowing'].map((m,i)=>mode(m,i).catch(e=>log(m,e.message))))
async function run(name,fn){try{await fn();log('OK',name)}catch(e){log('FAIL',name,e.stack.slice(0,550))}}
async function listen(p,s){await p.evaluate(()=>App.Audio.stop());let old=await p.evaluate(()=>App.Audio.el.src);await click(p,s);await p.waitForFunction(old=>{let a=App.Audio.el;return a.src!==old&&a.currentTime>.12&&!a.error&&!a.paused&&a.duration>0},old)}
async function tour(w){
let p=await page(w),c=p.context(),ev=f=>p.evaluate(f),count=s=>p.locator(s).count(),nav=h=>go(p,h),cl=s=>click(p,s),reload=async()=>{await p.reload();await ready(p)}
await p.goto(base);await ready(p);await done(p);await c.setOffline(true);await reload();log(w,await ev(async()=>[App.Offline.state.pct,App.Offline.state.files,(await(await caches.open('ptoff-all-'+App.Offline.state.version)).keys()).length,App.Data.phrases.length,App.Audio.count()]))
await run('plan'+w,async()=>{await nav('plan');let steps=plan.flatMap(b=>b.pasos)
for(let [i,s] of steps.entries()){let a=p.locator('.step-link').nth(i);await a.evaluate(a=>a.closest('details').open=true);await p.locator('.step-box').nth(i).click();await a.click();await sleep(70)
let [v,hash,val]=await ev(()=>[document.body.dataset.view,decodeURIComponent(location.hash),document.querySelector('select')?.value])
if(v!==({dialogos:'oido',trampas:'guia'}[s.tipo]||s.tipo)||s.cat&&!(val||hash).includes(s.cat)||s.tipo==='dialogos'&&val!=='dlgs')log('wrong',i,s,v,hash,val)
await nav('plan')}
await reload();log('plan',steps.length,await count('.step-check:checked'))})
await run('cats'+w,async()=>{let total=0,filters=0
for(let [i,{key}] of cs.entries()){await nav('frases');await cl('a[href="#/frases/'+key+'"]');await p.waitForSelector('.phrase')
let list=ps.filter(x=>x.cat===key)
for(let t=0;t<5&&await count('.phrase')<list.length;t++){await ev(()=>window.scrollTo(0,document.body.scrollHeight));await sleep(110)}
let n=await count('.phrase');total+=n;if(n!=list.length)log('missing',key,n,list.length)
if(i%3===0){await listen(p,'.phrase .au');await listen(p,'.phrase .au-slow');await cl('.phrase .fav');await cl('.phrase [aria-label^=Mostrar]');await p.waitForSelector('#show:not([hidden])');if(!(await p.innerText('#show')).includes(list[0].pt))log('show?',key);await cl('.show-close')}
for(let [j,f] of [x=>true,x=>x.pri==1,x=>i%3===0&&x===list[0],x=>x.tags.includes('decir'),x=>x.tags.includes('oir')].entries()){await p.locator('.filters button').nth(j).click();let num=parseInt(await p.innerText('.count-line'));if(num!=list.filter(f).length)log('filter',key,j,num);else filters++}}
await nav('frases/_fav');await reload();log(w,total,filters,'fav',await count('.phrase'));await cl('.phrase .fav');log('unfav',await count('.phrase'),await p.innerText('.count-line'),await ev(()=>App.Store.favCount()));await reload();log('after',await count('.phrase'))})
await run('buscar'+w,async()=>{await nav('buscar');for(let q of ['baño','bano','cuenta','cuanto cuesta','gracias','cerveza','necesito','dónde','zzzxqzz']){await p.fill('.search-input',q);await sleep(240);let n=await count('.result');log(w,q,n,n?await p.locator('.result .pt').first().innerText():await p.innerText('.results'));if(n)await listen(p,'.result .au');if(q==='cerveza')await listen(p,'.result:has(.tag-palabra) .au')}
await p.fill('.pron-card textarea','Você pode me ajudar amanhã de manhã?');await sleep(250);log(await p.innerText('.pron-out'))})
await run('guia'+w,async()=>{for(let h of ['guia/falsos','guia/errores','guia/pronunciacion','guia/gramatica','sos']){await nav(h);log(w,h,await ev(()=>{document.querySelectorAll('details').forEach(d=>d.open=true);return [document.documentElement.scrollWidth-innerWidth,document.querySelectorAll('details').length,[...document.querySelectorAll('.table-wrap')].map(t=>[t.scrollWidth-t.clientWidth,t.clientHeight]),[...document.querySelectorAll('.sos-call')].map(a=>a.href),document.querySelectorAll('.phrase').length]}));if(h==='sos'||h.endsWith('falsos'))await listen(p,'.au')}})
await run('repaso'+w,async()=>{for(let [j,m] of ['Recordar','Escuchar y elegir','Dictado'].entries()){await nav('repaso?cat='+['basico','hotel','salud'][j]);await p.getByText(m,{exact:true}).first().click();await cl('button.big.primary');await p.waitForSelector('.ex');let i=0,acc=[0,0]
while(await count('.ex')&&i<40){i++;if(!j){await cl('text=Mostrar respuesta');await cl('.g'+(i<3?i-1:2))}else{if(j==1)await cl('.option');else{let pt=(await p.locator('.ex .au').first().getAttribute('aria-label')).slice(5);if(/[^\x00-\x7F]/.test(pt))acc[i%2]++;await p.fill('.dict-input',i%2?pt:pt.normalize('NFD').replace(/\p{M}/gu,''));await cl('text=Comprobar');if(!await count('.verdict.ok'))log('dict?',pt,await p.innerText('.verdict'))}await cl('text=Siguiente')}}
let srs=await ev(()=>JSON.stringify(App.Store.srs));log(w,m,i,acc,await p.innerText('.done-card .stats'));await reload();log('persist',Object.keys(JSON.parse(srs)).length,srs===await ev(()=>JSON.stringify(App.Store.srs)))}})
await run('ajustes'+w,async()=>{await nav('ajustes');await cl('text=Claro');await reload();let [d]=await Promise.all([p.waitForEvent('download'),cl('text=Exportar progreso')]);let json=JSON.parse(fs.readFileSync(await d.path()));log('export',json.settings.theme,Object.keys(json.srs).length,Object.keys(json.plan).length,Object.keys(json.favs).length);await cl('text=Borrar progreso');await reload();log('clear',await ev(()=>['plan','favs','srs','stats'].map(k=>Object.keys(App.Store[k]).length)))})
await run('dialogs'+w,async()=>{await nav('oido?src=dlgs');await cl('.play-big');await audio(p);await p.waitForFunction(()=>App.Player.state.line>=2,null,{timeout:22000});log('line',await ev(()=>[App.Player.state.line,document.querySelectorAll('.line').length,App.Player.state.queue.length]));await cl('.play-big')})
await ev(()=>{for(let k of ['settings','plan','favs','stats','offline','srs'])localStorage.setItem('ptoff.'+k,'{bad')});await reload();await nav('frases/basico');await listen(p,'.phrase .au');log('corrupt',w,await ev(()=>App.Data.phrases.length))}
if(process.argv[2]==='tour')await Promise.all([390,360].map(w=>run(w,()=>tour(w))))
async function cut(reload){
let p=await page(360),c=p.context(),cdp=await c.newCDPSession(p);await cdp.send('Network.enable')
await p.goto(base);await ready(p)
await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:12,downloadThroughput:1250000,uploadThroughput:1250000})
await p.waitForFunction(()=>App.Offline.state.pct>=30,null,{polling:5,timeout:30000});await c.setOffline(true);await cdp.send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0})
let state=()=>p.evaluate(()=>[App.Offline.state.status,App.Offline.state.pct,App.Offline.label(),navigator.onLine])
log('cut',reload,await state());await sleep(550)
let got=await p.evaluate(async()=> (await (await caches.open('ptoff-all-'+App.Offline.state.version)).keys()).map(r=>r.url.split('/').pop()).filter(x=>x.endsWith('.bin')))
log('got',reload,got)
if(reload){await p.reload();await ready(p);await sleep(1200);log('reloaded',await state())}
await go(p,'buscar');await p.fill('.search-input','cerveza');await sleep(250);await listen(p,'.result:has(.tag-palabra) .au');log('partial dict',reload,await state());await go(p,'oido?src=dlgs');await click(p,'.play-big');await audio(p);await click(p,'.play-big');log('partial dlg',reload);let x=ps.find(x=>got.includes(items[x.id][0]));if(x){await go(p,'frases/'+x.cat);await listen(p,'.phrase .au');log('partial',reload,x.id)}
if(!reload)await sleep(5200)
let req=[];p.on('request',r=>{if(r.url().includes('.bin?'))req.push(r.url().split('/').pop().split('?')[0])})
await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});await c.setOffline(false);await sleep(8500);log('back',reload,await state(),req.length,req.filter(f=>got.includes(f)))
if((await state())[0]==='error'){await go(p,'plan');await click(p,'text=Reintentar');await done(p);log('manual',await state())}}
async function file(w){let p=await page(w);await p.context().setOffline(true);await p.goto(pathToFileURL('dist/portugues-offline.html').href,{timeout:30000});await ready(p);await go(p,'frases');await click(p,'a[href="#/frases/basico"]');await listen(p,'.phrase .au');await listen(p,'.phrase .au-slow');log('file',w,await p.evaluate(()=>[App.Data.phrases.length,App.Audio.count(),App.Audio.el.duration,App.Audio.el.playbackRate]))}
if(process.argv[2]==='cut')await Promise.all([run('reload',()=>cut(true)),run('live',()=>cut(false)),run('file390',()=>file(390)),run('file360',()=>file(360))])
async function edges(w){
let p=await page(w),c=p.context(),ev=f=>p.evaluate(f),cl=s=>click(p,s),nav=h=>go(p,h)
await p.goto(base+'#/oido?src=cat%3Abasico');await ready(p);await done(p);await c.setOffline(true);await p.reload();await ready(p)
log('cached',w,await ev(async()=>[App.Offline.state.pct,(await(await caches.open('ptoff-all-'+App.Offline.state.version)).keys()).length,App.Data.dictionary.length]))
await run('shuffle',async()=>{let cur=()=>ev(()=>[App.Player.current().p.id,document.querySelector('.np-pt').innerText,Object.keys(App.Store.favs)])
log('before',await cur());await cl('label:has-text("Orden aleatorio")');await cl('.np .fav');log('shuffle',w,await cur());await cl('.np [aria-label^=Mostrar]');log('shown',await p.innerText('#show'));await cl('.show-close');await cl('label:has-text("Orden aleatorio")')})
await run('pause',async()=>{await cl('.play-big');await audio(p);await cl('.play-big');let src=await ev(()=>App.Audio.el.src);await cl('text=Shadowing');await cl('.play-big');await sleep(400);log('mode',w,await p.evaluate(async src=>[App.Audio.el.src===src,App.Audio.el.duration,App.Player.state.cue,App.Store.settings.mode,(await App.Player._track()).dur],src));await cl('.play-big')})
await run('dialog',async()=>{let n=0;for(let d of ds){await p.selectOption('select','dlg:'+d.id);await sleep(90);let lines=await p.locator('.line-pt').allTextContents();if(JSON.stringify(lines)!==JSON.stringify(d.lineas.map(l=>l.pt)))log('mismatch',d.id);n+=lines.length;await cl('.line-btn');await audio(p);await cl('.play-big')}log('dialog',w,n)})
await run('tables',async()=>{await nav('guia/gramatica');log('table',w,await ev(()=>{document.querySelectorAll('details').forEach(d=>d.open=true);return [...document.querySelectorAll('.table-wrap')].map(t=>{t.scrollLeft=500;return t.scrollWidth-t.clientWidth-t.scrollLeft})}))})
await run('clear',async()=>{await nav('repaso');await cl('text=Recordar');await cl('button.big.primary');await cl('text=Mostrar respuesta');await cl('.g2');await nav('ajustes');await cl('text=Borrar progreso');await nav('repaso');log('resume',w,await p.innerText('.resume'),await ev(()=>Object.keys(App.Store.srs)));await cl('.resume');log('sess',await p.innerText('.sess-count'))})
await run('cuenta',async()=>{await nav('buscar');await p.fill('.search-input','cuenta');await sleep(250);log('cuenta',await p.locator('.res-es').allTextContents())})}
if(process.argv[2]==='edges')await Promise.all([390,360].flatMap(w=>[run('edges'+w,()=>edges(w)),run('file'+w,()=>file(w))]))
if(process.argv[2]==='extra')await Promise.all([run('partial',()=>cut(true)),run('tts',async()=>{let p=await page();await p.context().setOffline(true);await p.goto(pathToFileURL('dist/portugues-offline.html').href,{timeout:30000});await ready(p);await go(p,'buscar');await p.fill('.search-input','cerveza');await sleep(300);log('tts',await p.evaluate(()=>[App.Audio.voiceStatus(),App.Audio.voices().length,App.Audio.count(),App.Data.dictionary.filter(d=>App.Audio.has(d[0])).length]));await p.evaluate(()=>{let f=App.Audio.playKey;window.test=[];App.Audio.playKey=async function(...args){let result=await f.apply(this,args);window.test.push([args,result]);return result}});await click(p,'.result .au');await sleep(2300);log('ttsresult',await p.evaluate(()=>[JSON.stringify(window.test),App.Audio.el.currentTime,document.querySelector('.result .au').disabled,document.body.innerText.includes('no está disponible')]))})])
if(process.argv[2]==='tags'){let p=await page();await p.goto(base);await ready(p);await done(p);await p.context().setOffline(true);await p.reload();await ready(p)
for(let cat of ['basico','transporte']){await go(p,'frases/'+cat);await click(p,'text=Las que digo');for(let i=0;i<3;i++){await p.evaluate(()=>scrollTo(0,document.body.scrollHeight));await sleep(200)}let shown=await p.locator('.phrase .pt').allTextContents(),wanted=ps.filter(x=>x.cat===cat&&x.tags.includes('decir'));log(cat,shown.length,wanted.length,wanted.filter(x=>!shown.includes(x.pt)).map(x=>x.id))}
await go(p,'frases/aeropuerto');await p.evaluate(()=>scrollTo(0,document.body.scrollHeight));await sleep(250);await click(p,'.phrase:has-text("Voc?s ativam") [aria-label^=Mostrar]');log(await p.innerText('#show'))}
}finally{await b?.close();server.kill()}







