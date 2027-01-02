/* Admin "Photo Tool": click a photo on a form, auto crop it, save a CBSE-ready JPG under 40 KB. */
(function(){
const FACE='https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.13';
const OCR='https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
const R=35/45;
const CV='https://cdn.jsdelivr.net/npm/@techstark/opencv-js@4.10.0-release.1/dist/opencv.js';
const CLASSES=['Nursery','LKG','UKG','I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII'];
let el, src, out, quad, drag, job=0, built=false, face, worker, edgeNote='';
const loaded={};
const script=u=>loaded[u]||(loaded[u]=new Promise((ok,no)=>{const s=document.createElement('script');s.src=u;s.onload=ok;s.onerror=()=>{delete loaded[u];s.remove();no(new Error('load failed'))};document.head.appendChild(s)}));
const q=id=>document.getElementById(id);
const say=t=>q('ptMsg').textContent=t;
const clamp=(v,a,b)=>Math.min(Math.max(v,a),b);

const CSS=`#photoArea{max-width:760px;margin:0 auto}
.pt-card{background:var(--card,#fff);border:1px solid #d7dce6;border-radius:12px;padding:16px;margin-bottom:14px}
.pt-card h3{margin:0 0 10px;font-size:16px}
.pt-row{display:flex;gap:10px;flex-wrap:wrap}.pt-row>*{flex:1 1 140px}
#photoArea label{font-size:13px;font-weight:600;display:block}
#photoArea select,#photoArea input[type=text],#photoArea input[type=date]{width:100%;box-sizing:border-box;padding:11px;margin-top:4px;border:1px solid #c5cbd8;border-radius:8px;font-size:16px}
#photoArea .pt-btn{text-align:center;padding:13px;font-size:15px;cursor:pointer}
.pt-edit{display:flex;gap:14px;flex-wrap:wrap;align-items:flex-start}
#ptView{flex:1 1 260px;max-width:100%;min-width:0;border-radius:8px;touch-action:none}
#ptOut{width:150px;border:1px solid #c5cbd8}
.pt-item{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 0;border-top:1px solid #e4e7ee}`;
function build(){
  built=true;
  const st=document.createElement('style');st.textContent=CSS;document.head.appendChild(st);
  q('photoArea').innerHTML=`<div class="pt-card"><h3>1. Choose class and section</h3><div class="pt-row">
    <label>Class<select id="ptClass">${CLASSES.map(c=>`<option${c==='IX'?' selected':''}>${c}</option>`).join('')}</select></label>
    <label>Section<select id="ptSec">${[...'ABCDEFGH'].map(c=>`<option>${c}</option>`).join('')}</select></label>
  </div></div>
  <div class="pt-card"><h3>2. Scan a photo</h3><div class="pt-row">
    <label class="btn-primary pt-btn">Take photo<input type="file" accept="image/*" capture="environment" id="ptCam" hidden></label>
    <label class="btn-secondary pt-btn">Choose from gallery<input type="file" accept="image/*" id="ptGal" hidden></label>
  </div><p id="ptMsg" role="status"></p>
  <div id="ptWork" style="display:none">
    <div class="pt-edit"><canvas id="ptView"></canvas><canvas id="ptOut" width="413" height="531"></canvas></div>
    <p>Drag each blue dot onto a corner of the photo. Drag inside to move all four.</p>
    <button type="button" class="btn-secondary" id="ptRot">Rotate 90°</button>
    <p class="pt-row"><label>Student name<input type="text" id="ptName" list="ptNames"></label><label>Registration no. (optional)<input type="text" id="ptReg"></label></p>
    <datalist id="ptNames"></datalist>
    <p><label><input type="checkbox" id="ptStrip"> Print name and date on the photo</label></p>
    <p><label>Photo date<input type="date" id="ptDate" min="2026-04-01"></label></p>
    <button type="button" class="btn-primary pt-btn" id="ptSave" style="width:100%">Save photo</button>
  </div></div>
  <div class="pt-card"><h3>GitHub backup (private repository only)</h3><div class="pt-row">
    <label>Repository (user/name)<input type="text" id="ptRepo" autocapitalize="off" autocomplete="off"></label>
    <label>Access token<input type="password" id="ptToken" autocomplete="off" style="width:100%;box-sizing:border-box;padding:11px;margin-top:4px;border:1px solid #c5cbd8;border-radius:8px"></label>
  </div><div class="pt-row" style="margin-top:10px">
    <button type="button" class="btn-secondary pt-btn" id="ptPush">Upload this section to GitHub</button>
    <button type="button" class="btn-secondary pt-btn" id="ptForget">Forget token</button>
  </div><p id="ptGh" role="status"></p></div>
  <div class="pt-card"><h3 id="ptCount"></h3><div id="ptList"></div>
  <div class="pt-row" style="margin-top:10px">
    <button type="button" class="btn-secondary pt-btn" id="ptZip">Export this section</button>
    <button type="button" class="btn-primary pt-btn" id="ptZipAll">Export all classes</button>
  </div><p style="font-size:13px">Photos are kept in this browser. Export or upload them before clearing browser data.</p></div>`;
  q('ptClass').onchange=q('ptSec').onchange=refresh;
  q('ptRepo').value=pref('ptRepo');q('ptToken').value=pref('ptToken');
  q('ptRepo').onchange=q('ptToken').onchange=()=>{pref('ptRepo',q('ptRepo').value.trim());pref('ptToken',q('ptToken').value.trim())};
  q('ptForget').onclick=()=>{q('ptToken').value='';pref('ptToken','');gh('Token removed from this browser.')};
  q('ptPush').onclick=async()=>push(await section());
  q('ptZip').onclick=()=>zip(false);q('ptZipAll').onclick=()=>zip(true);
  src=document.createElement('canvas');el=q('ptView');out=q('ptOut');
  q('ptCam').onchange=q('ptGal').onchange=e=>load(e.target);
  q('ptName').oninput=q('ptStrip').onchange=q('ptDate').onchange=()=>quad&&draw();
  q('ptRot').onclick=rotate;q('ptSave').onclick=save;
  el.onpointerdown=e=>{
    const p=pos(e),i=quad.findIndex(c=>Math.hypot(p.x-c.x,p.y-c.y)<32*p.k);
    drag={p,i,q:quad.map(c=>({...c}))};el.setPointerCapture(e.pointerId);job++;say('');
  };
  el.onpointermove=e=>{
    if(!drag)return;
    const p=pos(e),dx=p.x-drag.p.x,dy=p.y-drag.p.y;
    quad=drag.q.map((c,i)=>drag.i<0||drag.i===i?{x:clamp(c.x+dx,0,src.width),y:clamp(c.y+dy,0,src.height)}:c);
    draw();
  };
  el.onpointerup=el.onpointercancel=()=>drag=null;
}
function pos(e){const r=el.getBoundingClientRect(),k=src.width/r.width;return{x:(e.clientX-r.left)*k,y:(e.clientY-r.top)*k,k}}
/* quad = photo corners: top-left, top-right, bottom-right, bottom-left. */
const rect=(x,y,w,h)=>{const x0=clamp(x,0,src.width),y0=clamp(y,0,src.height),x1=clamp(x+w,0,src.width),y1=clamp(y+h,0,src.height);quad=[{x:x0,y:y0},{x:x1,y:y0},{x:x1,y:y1},{x:x0,y:y1}]};
const len=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
/* Straightens the four corners into a flat rectangle (perspective correction). */
function flatten(){
  const [a,b,c,d]=quad,W=Math.max(1,Math.round((len(a,b)+len(d,c))/2)),H=Math.max(1,Math.round((len(a,d)+len(b,c))/2));
  const s=Math.min(1,900/H),w=Math.max(1,Math.round(W*s)),h=Math.max(1,Math.round(H*s));
  const dx1=b.x-c.x,dx2=d.x-c.x,dx3=a.x-b.x+c.x-d.x,dy1=b.y-c.y,dy2=d.y-c.y,dy3=a.y-b.y+c.y-d.y;
  const den=dx1*dy2-dx2*dy1||1,g=(dx3*dy2-dx2*dy3)/den,k=(dx1*dy3-dx3*dy1)/den;
  const m=[b.x-a.x+g*b.x,d.x-a.x+k*d.x,a.x,b.y-a.y+g*b.y,d.y-a.y+k*d.y,a.y];
  const from=src.getContext('2d').getImageData(0,0,src.width,src.height),t=document.createElement('canvas');
  t.width=w;t.height=h;const ctx=t.getContext('2d'),to=ctx.createImageData(w,h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const u=(x+.5)/w,v=(y+.5)/h,z=g*u+k*v+1;
    const sx=clamp((m[0]*u+m[1]*v+m[2])/z-.5,0,src.width-1),sy=clamp((m[3]*u+m[4]*v+m[5])/z-.5,0,src.height-1);
    const x0=sx|0,y0=sy|0,x1=Math.min(x0+1,src.width-1),y1=Math.min(y0+1,src.height-1),fx=sx-x0,fy=sy-y0,o=(y*w+x)*4;
    for(let n=0;n<3;n++){
      const p=(px,py)=>from.data[(py*src.width+px)*4+n];
      to.data[o+n]=(p(x0,y0)*(1-fx)+p(x1,y0)*fx)*(1-fy)+(p(x0,y1)*(1-fx)+p(x1,y1)*fx)*fy;
    }
    to.data[o+3]=255;
  }
  ctx.putImageData(to,0,0);return t;
}
function draw(){
  const c=el.getContext('2d');el.width=src.width;el.height=src.height;c.drawImage(src,0,0);
  const k=src.width/el.clientWidth||1;
  c.beginPath();c.rect(0,0,src.width,src.height);quad.forEach((p,i)=>i?c.lineTo(p.x,p.y):c.moveTo(p.x,p.y));c.closePath();
  c.fillStyle='rgba(0,0,0,.5)';c.fill('evenodd');
  c.beginPath();quad.forEach((p,i)=>i?c.lineTo(p.x,p.y):c.moveTo(p.x,p.y));c.closePath();
  c.strokeStyle='#fff';c.lineWidth=2*k;c.stroke();
  quad.forEach(p=>{c.beginPath();c.arc(p.x,p.y,11*k,0,7);c.fillStyle='#1d4ed8';c.fill();c.stroke()});
  const flat=flatten(),o=out.getContext('2d'),strip=q('ptStrip').checked,max=strip?451:531;
  o.fillStyle='#fff';o.fillRect(0,0,413,531);
  const s=Math.min(413/flat.width,max/flat.height);
  o.drawImage(flat,(413-flat.width*s)/2,(max-flat.height*s)/2,flat.width*s,flat.height*s);
  if(strip){
    o.fillStyle='#000';o.textAlign='center';o.font='bold 30px sans-serif';
    o.fillText(q('ptName').value.trim().toUpperCase(),206,485,395);
    o.fillText(q('ptDate').value.split('-').reverse().join('.'),206,519,395);
  }
}
function reset(){const w=Math.min(src.width,src.height*R)*.8;rect((src.width-w)/2,(src.height-w/R)/2,w,w/R);draw()}
/* FRAME */
/* Smallest four-sided outline that holds the face and the name area below it. */
function findCorners(cv,image,f){
  const gray=new cv.Mat(),edges=new cv.Mat(),kernel=cv.Mat.ones(3,3,cv.CV_8U);
  cv.cvtColor(image,gray,cv.COLOR_RGBA2GRAY);cv.GaussianBlur(gray,gray,new cv.Size(5,5),0);
  const need=[[f.x,f.y-.3*f.height],[f.x+f.width,f.y-.3*f.height],[f.x+f.width,f.y+1.7*f.height],[f.x,f.y+1.7*f.height]];
  const total=image.cols*image.rows;let best=null;
  for(const [lo,hi] of [[50,150],[20,60]]){
    cv.Canny(gray,edges,lo,hi);cv.dilate(edges,edges,kernel);
    const list=new cv.MatVector(),tree=new cv.Mat();
    cv.findContours(edges,list,tree,cv.RETR_LIST,cv.CHAIN_APPROX_SIMPLE);
    for(let i=0;i<list.size();i++){
      const c=list.get(i),hull=new cv.Mat(),poly=new cv.Mat();
      cv.convexHull(c,hull);cv.approxPolyDP(hull,poly,.02*cv.arcLength(hull,true),true);
      const area=poly.rows===4?Math.abs(cv.contourArea(poly)):0;
      if(area>2.5*f.width*f.height&&area<.98*total&&(!best||area<best.area)&&need.every(([x,y])=>cv.pointPolygonTest(poly,new cv.Point(x,y),false)>=0)){
        const p=[0,1,2,3].map(n=>({x:poly.data32S[n*2],y:poly.data32S[n*2+1]}));
        const by=(fn)=>p.reduce((a,b)=>fn(b)<fn(a)?b:a);
        const z=[by(v=>v.x+v.y),by(v=>v.y-v.x),by(v=>-v.x-v.y),by(v=>v.x-v.y)];
        const d=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y),ratio=(d(z[0],z[1])+d(z[3],z[2]))/(d(z[0],z[3])+d(z[1],z[2]));
        if(new Set(z).size===4&&ratio>.6&&ratio<.95)best={area,z};
      }
      c.delete();hull.delete();poly.delete();
    }
    list.delete();tree.delete();
    if(best)break;
  }
  gray.delete();edges.delete();kernel.delete();
  return best&&best.z;
}
/* END FRAME */
async function corners(f){
  await script(CV);
  if(typeof window.cv.then==='function')window.cv=await new Promise(ok=>window.cv.then(m=>{delete m.then;ok(m)}));
  else if(!window.cv.Mat)await new Promise(ok=>window.cv.onRuntimeInitialized=ok);
  const image=window.cv.imread(src);
  try{return findCorners(window.cv,image,f)}finally{image.delete()}
}
async function load(input){
  const f=input.files[0];input.value='';if(!f)return;
  const url=URL.createObjectURL(f),img=new Image();
  try{img.src=url;await img.decode()}catch(e){say('This image could not be opened.');return}
  const k=Math.min(1,1600/Math.max(img.width,img.height));
  src.width=img.width*k;src.height=img.height*k;src.getContext('2d').drawImage(img,0,0,src.width,src.height);
  URL.revokeObjectURL(url);
  q('ptName').value='';q('ptReg').value='';q('ptDate').value='';q('ptStrip').checked=false;q('ptWork').style.display='block';
  reset();detect();
}
function rotate(){
  const t=document.createElement('canvas');t.width=src.height;t.height=src.width;
  const c=t.getContext('2d');c.translate(t.width,0);c.rotate(Math.PI/2);c.drawImage(src,0,0);
  src.width=t.width;src.height=t.height;src.getContext('2d').drawImage(t,0,0);reset();detect();
}
async function detect(){
  const id=++job;say('Finding the photo…');
  try{
    await script(FACE+'/dist/face-api.js');
    if(!faceapi.nets.tinyFaceDetector.isLoaded)await faceapi.nets.tinyFaceDetector.loadFromUri(FACE+'/model');
    const faces=await faceapi.detectAllFaces(src,new faceapi.TinyFaceDetectorOptions({inputSize:608,scoreThreshold:.4}));
    if(id!==job)return;
    if(!faces.length){say('No face found. Set the box yourself and type the name.');return}
    const f=faces.sort((a,c)=>c.box.area-a.box.area)[0].box;face=f;
    say('Finding the photo edges…');
    let found=null;
    try{found=await corners(f)}catch(e){console.warn(e)}
    if(id!==job)return;
    if(found)quad=found;
    else{const h=f.height*3.2,w=h*R;rect(f.x+f.width/2-w/2,f.y-f.height*.8,w,h)}
    edgeNote=found?'':' Photo edges not found: drag the four dots to the corners.';
    draw();say('Reading the name…');
  }catch(e){if(id===job)say('Auto crop could not load. Set the box yourself.');return}
  try{
    await script(OCR);
    const f0=face,found=[];let date=null;
    if(!worker)worker=await Tesseract.createWorker('eng');
    for(const [a,b] of [[1.6,2.9],[1.9,2.5],[1.8,2.3],[1.95,2.4]]){
      const x=Math.max(0,f0.x-.85*f0.width),y=f0.y+a*f0.height;
      const w=Math.min(src.width,f0.x+1.85*f0.width)-x,h=Math.min(src.height,f0.y+b*f0.height)-y;
      if(w<50||h<20)continue;
      const t=document.createElement('canvas');t.width=800;t.height=Math.round(800*h/w);
      t.getContext('2d').drawImage(src,x,y,w,h,0,0,t.width,t.height);
      const {data}=await worker.recognize(t);
      if(id!==job)return;
      date=date||data.text.match(/(\d{2})\s*[.\/-]\s*(\d{2})\s*[.\/-]\s*(20\d{2})/);
      data.lines.forEach(l=>found.push([l.text,l.confidence]));
      if(pickName(found,70))break;
    }
    if(date)q('ptDate').value=date[3]+'-'+date[2]+'-'+date[1];
    const known=[...q('ptNames').options].map(o=>o.value);
    const name=matchName(pickName(found,50),found,known);
    if(name){q('ptName').value=name;say('Name filled in automatically: '+name+'. Check it, then save.'+edgeNote)}
    else{q('ptStrip').checked=!date;say('The name could not be read. Type it'+(date?'.':' and the date; they will be printed on the photo.')+edgeNote)}
    draw();
  }catch(e){if(id===job)say('Could not read the name. Please type it.')}
}
/* NAMES */
const words=t=>t.replace(/[^A-Za-z]+/g,' ').trim().split(' ').filter(w=>w.length>1).join(' ');
const isName=t=>/^[A-Z]{3,}( [A-Z]{2,})*$/.test(t);
/* The line read most often wins; one reading is enough only if its confidence reaches min. */
function pickName(found,min){
  const seen={};
  found.forEach(([text,c])=>{const n=words(text);if(!isName(n))return;const e=seen[n]||(seen[n]={n,count:0,c:0});e.count++;e.c=Math.max(e.c,c)});
  const best=Object.values(seen).sort((a,b)=>b.count-a.count||b.c-a.c)[0];
  return best&&(best.c>=min||(min<70&&best.count>1))?best.n:'';
}
function distance(a,b){
  let row=[...Array(b.length+1).keys()];
  for(let i=1;i<=a.length;i++){const next=[i];for(let j=1;j<=b.length;j++)next[j]=Math.min(next[j-1]+1,row[j]+1,row[j-1]+(a[i-1]!==b[j-1]));row=next}
  return row[b.length];
}
/* Use the registered spelling when exactly one student is within two letters of what was read. */
function matchName(name,found,known){
  for(const t of name?[name]:found.map(f=>words(f[0]))){
    if(t.length<6)continue;
    const hit=known.filter(k=>distance(k.toUpperCase().trim(),t.toUpperCase())<=2);
    if(hit.length===1)return hit[0].trim();
  }
  return name;
}
/* END NAMES */
async function save(){
  const clean=v=>v.replace(/[\\/:*?"<>|]/g,'').trim();
  const name=clean(q('ptReg').value)||clean(q('ptName').value);
  if(!name){say('Enter a student name or registration number.');return}
  if(q('ptStrip').checked&&(!q('ptName').value.trim()||q('ptDate').value<'2026-04-01')){say('Enter the name and a date on or after 1 April 2026.');return}
  draw();
  let blob,ql=.95;
  do{blob=await new Promise(r=>out.toBlob(r,'image/jpeg',ql));ql-=.05}while(blob.size>40000&&ql>.3);
  const cls=q('ptClass').value,sec=q('ptSec').value,key=cls+'/'+sec+'/'+name;
  try{
    if(await store('readonly',o=>o.count(key))&&!confirm(name+' already has a photo in Class '+cls+'-'+sec+'. Replace it?'))return;
    await store('readwrite',o=>o.put({cls,sec,name,blob},key));
    await refresh();
    say(name+'.jpg saved to Class '+cls+'-'+sec+' ('+Math.ceil(blob.size/1000)+' KB). Take the next photo.');
    q('ptWork').style.display='none';job++;
    if(q('ptRepo').value&&q('ptToken').value)push([{cls,sec,name,blob}]);
  }catch(e){say('Not saved. Check phone storage and try again.')}
}
const gh=t=>q('ptGh').textContent=t;
function pref(k,v){try{if(v===undefined)return localStorage.getItem(k)||'';localStorage.setItem(k,v)}catch(e){}return ''}
let queue=Promise.resolve();
const push=rows=>queue=queue.then(()=>upload(rows));
async function upload(rows){
  const repo=q('ptRepo').value.trim(),token=q('ptToken').value.trim();
  if(!/^[\w.-]+\/[\w.-]+$/.test(repo)||!token){gh('Enter the repository and access token first.');return}
  if(!rows.length){gh('There are no photos to upload.');return}
  const api=(path,opt={})=>fetch('https://api.github.com/repos/'+repo+path,{...opt,cache:'no-store',headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json'}});
  let done=0;
  try{
    const info=await api('');
    if(!info.ok)throw new Error('Repository not found or token not allowed ('+info.status+').');
    if((await info.json()).private!==true)throw new Error('This repository is public. Student photos are only uploaded to a private repository.');
    for(const p of rows){
      gh('Uploading '+(done+1)+' of '+rows.length+'…');
      const path='/contents/'+['Class-'+p.cls,'Section-'+p.sec,p.name+'.jpg'].map(encodeURIComponent).join('/');
      const old=await api(path);
      if(!old.ok&&old.status!==404)throw new Error('GitHub error '+old.status+'.');
      const content=await new Promise(r=>{const f=new FileReader();f.onload=()=>r(f.result.split(',')[1]);f.readAsDataURL(p.blob)});
      const res=await api(path,{method:'PUT',body:JSON.stringify({message:'Photo: Class '+p.cls+'-'+p.sec,content,sha:old.ok?(await old.json()).sha:undefined})});
      if(!res.ok)throw new Error('Upload failed ('+res.status+').');
      done++;
    }
    gh(done+(done===1?' photo':' photos')+' saved to GitHub.');
  }catch(e){gh(done+' of '+rows.length+' uploaded. '+e.message)}
}
/* Saved photos live in this browser (IndexedDB) until downloaded or removed. */
let dbp;
const open=()=>dbp||(dbp=new Promise((ok,no)=>{const r=indexedDB.open('photoTool',1);r.onupgradeneeded=()=>r.result.createObjectStore('photos');r.onsuccess=()=>ok(r.result);r.onerror=()=>{dbp=null;no(r.error)}}));
async function store(mode,fn){
  const db=await open();
  return new Promise((ok,no)=>{const t=db.transaction('photos',mode),r=fn(t.objectStore('photos'));t.oncomplete=()=>ok(r.result);t.onerror=t.onabort=()=>no(t.error)});
}
const section=async()=>(await store('readonly',o=>o.getAll())).filter(p=>p.cls===q('ptClass').value&&p.sec===q('ptSec').value);
async function refresh(){
  try{
    const rows=await section(),list=q('ptList');
    q('ptCount').textContent='Class '+q('ptClass').value+'-'+q('ptSec').value+': '+rows.length+(rows.length===1?' photo':' photos');
    list.textContent='';
    rows.forEach(p=>{
      const d=document.createElement('div'),t=document.createElement('span'),x=document.createElement('button');
      d.style.cssText='display:flex;justify-content:space-between;gap:8px;padding:6px 0';
      t.textContent=p.name+'.jpg';x.type='button';x.className='btn-secondary';x.textContent='Remove';
      x.onclick=async()=>{if(confirm('Remove the photo of '+p.name+'?')){await store('readwrite',o=>o.delete(p.cls+'/'+p.sec+'/'+p.name));refresh()}};
      d.append(t,x);list.appendChild(d);
    });
  }catch(e){say('Saved photos cannot be opened in this browser.')}
}
async function zip(all){
  try{
    const rows=all?await store('readonly',o=>o.getAll()):await section();
    if(!rows.length){say('There are no photos to export.');return}
    const z=new JSZip();
    rows.forEach(p=>z.file('Class-'+p.cls+'/Section-'+p.sec+'/'+p.name+'.jpg',p.blob));
    const a=document.createElement('a');a.href=URL.createObjectURL(await z.generateAsync({type:'blob'}));
    a.download=(all?'All-classes':'Class-'+q('ptClass').value+'-'+q('ptSec').value)+'-photos.zip';
    document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
    say('Downloading '+a.download);
  }catch(e){say('Could not create the ZIP. Try again.')}
}
async function names(){
  try{
    const res=await Promise.all(['student_registrations','class11_registrations'].map(t=>supabaseClient.from(t).select('candidate_name')));
    const list=q('ptNames');list.textContent='';
    new Set(res.flatMap(r=>(r.data||[]).map(x=>x.candidate_name)).filter(Boolean)).forEach(n=>{const o=document.createElement('option');o.value=n;list.appendChild(o)});
  }catch(e){console.warn(e)}
}
window.loadPhotoTool=function(){if(!built)build();refresh();return names()};
})();
