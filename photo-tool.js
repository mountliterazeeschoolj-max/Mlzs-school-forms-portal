/* Admin "Photo Tool": click a photo on a form, auto crop it, save a CBSE-ready JPG under 40 KB. */
(function(){
const FACE='https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.13';
const OCR='https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
const R=35/45;
const CLASSES=['Nursery','LKG','UKG','I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII'];
let el, src, out, box, drag, job=0, built=false;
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
    <p>Drag the box to move it. Drag the blue dot to resize it.</p>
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
  q('ptName').oninput=q('ptStrip').onchange=q('ptDate').onchange=()=>box&&draw();
  q('ptRot').onclick=rotate;q('ptSave').onclick=save;
  el.onpointerdown=e=>{const p=pos(e);drag={p,b:{...box},size:Math.hypot(p.x-box.x-box.w,p.y-box.y-box.h)<32*p.k};el.setPointerCapture(e.pointerId);job++;say('')};
  el.onpointermove=e=>{
    if(!drag)return;
    const p=pos(e),dx=p.x-drag.p.x,dy=p.y-drag.p.y,b=drag.b;
    if(drag.size)fit(b.x,b.y,b.w+dx,b.h+dy);
    else fit(b.x+dx,b.y+dy,b.w,b.h);
    draw();
  };
  el.onpointerup=el.onpointercancel=()=>drag=null;
}
function pos(e){const r=el.getBoundingClientRect(),k=src.width/r.width;return{x:(e.clientX-r.left)*k,y:(e.clientY-r.top)*k,k}}
function fit(x,y,w,h){w=clamp(w,60,src.width);h=clamp(h,60,src.height);box={x:clamp(x,0,src.width-w),y:clamp(y,0,src.height-h),w,h}}
function draw(){
  const c=el.getContext('2d'),W=src.width,H=src.height,{x,y,w,h}=box;
  el.width=W;el.height=H;c.drawImage(src,0,0);
  c.fillStyle='rgba(0,0,0,.5)';c.fillRect(0,0,W,y);c.fillRect(0,y+h,W,H-y-h);c.fillRect(0,y,x,h);c.fillRect(x+w,y,W-x-w,h);
  const k=W/el.clientWidth||1;
  c.strokeStyle='#fff';c.lineWidth=2*k;c.strokeRect(x,y,w,h);
  c.fillStyle='#1d4ed8';c.beginPath();c.arc(x+w,y+h,12*k,0,7);c.fill();c.stroke();
  const o=out.getContext('2d'),strip=q('ptStrip').checked,max=strip?451:531;
  o.fillStyle='#fff';o.fillRect(0,0,413,531);
  const s=Math.min(413/w,max/h);
  o.drawImage(src,x,y,w,h,(413-w*s)/2,(max-h*s)/2,w*s,h*s);
  if(strip){
    o.fillStyle='#000';o.textAlign='center';o.font='bold 30px sans-serif';
    o.fillText(q('ptName').value.trim().toUpperCase(),206,485,395);
    o.fillText(q('ptDate').value.split('-').reverse().join('.'),206,519,395);
  }
}
function reset(){const w=Math.min(src.width,src.height*R)*.8;fit((src.width-w)/2,(src.height-w/R)/2,w,w/R);draw()}
/* Finds the dark frame printed around the photo, searching outward from the face. */
function frame(f){
  const W=src.width,H=src.height,d=src.getContext('2d').getImageData(0,0,W,H).data;
  const dark=(x,y)=>{const i=(y*W+x)*4;return d[i]+d[i+1]+d[i+2]<330};
  const y0=Math.max(0,Math.round(f.y-.5*f.height)),y1=Math.min(H,Math.round(f.y+2*f.height));
  const x0=Math.max(0,Math.round(f.x-.3*f.width)),x1=Math.min(W,Math.round(f.x+1.3*f.width));
  const line=(p,vert)=>{
    const a=vert?y0:x0,b=vert?y1:x1,max=(vert?W:H)-1;let n=0;
    for(let i=a;i<b;i++)for(let k=-4;k<=4;k++){const c=clamp(p+k,0,max);if(dark(vert?c:i,vert?i:c)){n++;break}}
    return n>(b-a)*.85;
  };
  const scan=(p,end,step,vert)=>{for(;step>0?p<end:p>end;p+=step)if(line(p,vert))return p;return null};
  const l=scan(Math.round(f.x),0,-1,true),r=scan(Math.round(f.x+f.width),W,1,true);
  const t=scan(Math.round(f.y),0,-1,false),b=scan(Math.round(f.y+2*f.height),H,1,false);
  if([l,r,t,b].includes(null))return null;
  const ratio=(r-l)/(b-t);
  return ratio>.6&&ratio<.95?{x:l,y:t,w:r-l,h:b-t}:null;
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
    const f=faces.sort((a,c)=>c.box.area-a.box.area)[0].box,fr=frame(f);
    if(fr)fit(fr.x,fr.y,fr.w,fr.h);
    else{const h=f.height*3.2,w=h*R;fit(f.x+f.width/2-w/2,f.y-f.height*.8,w,h)}
    draw();say('Reading the name…');
  }catch(e){if(id===job)say('Auto crop could not load. Set the box yourself.');return}
  try{
    await script(OCR);
    const t=document.createElement('canvas');
    t.width=700;t.height=Math.round(700*box.h*.16/(box.w*.97));
    const c=t.getContext('2d');c.filter='grayscale(1)';
    c.drawImage(src,box.x+box.w*.015,box.y+box.h*.83,box.w*.97,box.h*.16,0,0,t.width,t.height);
    const {data}=await Tesseract.recognize(t,'eng');
    if(id!==job)return;
    const name=data.confidence>45&&data.text.split('\n').map(l=>l.replace(/[^A-Za-z .]/g,'').replace(/\s+/g,' ').trim()).find(l=>/[A-Z]{3,}/.test(l));
    const m=data.text.match(/(\d{2})\s*[.\/-]\s*(\d{2})\s*[.\/-]\s*(20\d{2})/);
    if(m)q('ptDate').value=m[3]+'-'+m[2]+'-'+m[1];
    if(name){q('ptName').value=name;say('Name read from the photo. Please check it before saving.')}
    else{q('ptStrip').checked=!m;say('No name found on this photo. Type the name'+(m?'.':' and date; they will be printed on it.'))}
    draw();
  }catch(e){if(id===job)say('Could not read the name. Please type it.')}
}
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
