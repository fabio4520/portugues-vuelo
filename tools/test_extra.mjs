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
}finally{await b?.close();server.kill()}
