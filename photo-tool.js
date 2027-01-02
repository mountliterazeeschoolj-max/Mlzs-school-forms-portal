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

function build(){
  built=true;
  q('photoArea').innerHTML=`<div class="fee-panel" style="max-width:520px">
  <h2>Photo Tool (CBSE IX / XI)</h2>
  <p class="fs-modal-sub">Form par lagi photo click karein. Chehra pehchaan kar auto crop hoga. Crop aur naam save se pehle jaanch lein.</p>
  <div class="fee-actions">
    <label>Class <select id="ptClass">${CLASSES.map(c=>`<option${c==='IX'?' selected':''}>${c}</option>`).join('')}</select></label>
    <label>Section <select id="ptSec">${[...'ABCDEFGH'].map(c=>`<option>${c}</option>`).join('')}</select></label>
  </div>
  <div class="fee-actions">
    <label class="btn-primary" style="cursor:pointer">Photo kheecho<input type="file" accept="image/*" capture="environment" id="ptCam" hidden></label>
    <label class="btn-secondary" style="cursor:pointer">Gallery se chuno<input type="file" accept="image/*" id="ptGal" hidden></label>
  </div>
  <p id="ptMsg" role="status"></p>
  <div id="ptWork" style="display:none">
    <canvas id="ptView" style="display:block;max-width:100%;touch-action:none"></canvas>
    <p class="fs-modal-sub">Box ko ungli se khiskayein, neeche-daayein gol nishan se chhota-bada karein.</p>
    <button type="button" class="btn-secondary" id="ptRot">Ghumao 90°</button>
    <canvas id="ptOut" width="413" height="531" style="display:block;width:160px;margin:10px 0;border:1px solid #ccc"></canvas>
    <p><input type="text" id="ptName" list="ptNames" placeholder="Student ka naam" style="width:100%"><datalist id="ptNames"></datalist></p>
    <p><input type="text" id="ptReg" placeholder="Registration number (ho to file isi naam se)" style="width:100%"></p>
    <p><label><input type="checkbox" id="ptStrip"> Photo par naam aur tareekh likho</label> <input type="date" id="ptDate" min="2026-04-01"></p>
    <button type="button" class="btn-primary" id="ptSave">Photo save karo</button>
  </div>
  <h3 id="ptCount"></h3>
  <div id="ptList"></div>
  <div class="fee-actions">
    <button type="button" class="btn-secondary" id="ptZip">Is section ki ZIP</button>
    <button type="button" class="btn-secondary" id="ptZipAll">Sabhi class ki ZIP</button>
  </div></div>`;
  q('ptClass').onchange=q('ptSec').onchange=refresh;
  q('ptZip').onclick=()=>zip(false);q('ptZipAll').onclick=()=>zip(true);
  src=document.createElement('canvas');el=q('ptView');out=q('ptOut');
  q('ptCam').onchange=q('ptGal').onchange=e=>load(e.target);
  q('ptName').oninput=q('ptStrip').onchange=q('ptDate').onchange=()=>box&&draw();
  q('ptRot').onclick=rotate;q('ptSave').onclick=save;
  el.onpointerdown=e=>{const p=pos(e);drag={p,b:{...box},size:Math.hypot(p.x-box.x-box.w,p.y-box.y-box.h)<32*p.k};el.setPointerCapture(e.pointerId);job++;say('')};
  el.onpointermove=e=>{
    if(!drag)return;
    const p=pos(e),dx=p.x-drag.p.x,dy=p.y-drag.p.y,b=drag.b;
    if(drag.size)fit(b.x,b.y,clamp(b.w+dx,60,Math.min(src.width-b.x,(src.height-b.y)*R)));
    else fit(b.x+dx,b.y+dy,b.w);
    draw();
  };
  el.onpointerup=el.onpointercancel=()=>drag=null;
}
function pos(e){const r=el.getBoundingClientRect(),k=src.width/r.width;return{x:(e.clientX-r.left)*k,y:(e.clientY-r.top)*k,k}}
function fit(x,y,w){w=Math.min(w,src.width,src.height*R);const h=w/R;box={x:clamp(x,0,src.width-w),y:clamp(y,0,src.height-h),w,h}}
function draw(){
  const c=el.getContext('2d'),W=src.width,H=src.height,{x,y,w,h}=box;
  el.width=W;el.height=H;c.drawImage(src,0,0);
  c.fillStyle='rgba(0,0,0,.5)';c.fillRect(0,0,W,y);c.fillRect(0,y+h,W,H-y-h);c.fillRect(0,y,x,h);c.fillRect(x+w,y,W-x-w,h);
  const k=W/el.clientWidth||1;
  c.strokeStyle='#fff';c.lineWidth=2*k;c.strokeRect(x,y,w,h);
  c.fillStyle='#1d4ed8';c.beginPath();c.arc(x+w,y+h,12*k,0,7);c.fill();c.stroke();
  const o=out.getContext('2d');o.fillStyle='#fff';o.fillRect(0,0,413,531);o.drawImage(src,x,y,w,h,0,0,413,531);
  if(q('ptStrip').checked){
    o.fillStyle='#fff';o.fillRect(0,451,413,80);o.fillStyle='#000';o.textAlign='center';o.font='bold 30px sans-serif';
    o.fillText(q('ptName').value.trim().toUpperCase(),206,485,395);
    o.fillText(q('ptDate').value.split('-').reverse().join('/'),206,519,395);
  }
}
function reset(){const w=Math.min(src.width,src.height*R)*.5;fit((src.width-w)/2,(src.height-w/R)/2,w);draw()}
async function load(input){
  const f=input.files[0];input.value='';if(!f)return;
  const url=URL.createObjectURL(f),img=new Image();
  try{img.src=url;await img.decode()}catch(e){say('Yeh image nahi khuli.');return}
  const k=Math.min(1,1600/Math.max(img.width,img.height));
  src.width=img.width*k;src.height=img.height*k;src.getContext('2d').drawImage(img,0,0,src.width,src.height);
  URL.revokeObjectURL(url);
  q('ptName').value='';q('ptReg').value='';q('ptStrip').checked=false;q('ptWork').style.display='block';
  reset();detect();
}
function rotate(){
  const t=document.createElement('canvas');t.width=src.height;t.height=src.width;
  const c=t.getContext('2d');c.translate(t.width,0);c.rotate(Math.PI/2);c.drawImage(src,0,0);
  src.width=t.width;src.height=t.height;src.getContext('2d').drawImage(t,0,0);reset();detect();
}
async function detect(){
  const id=++job;say('Chehra dhoondh raha hoon…');
  try{
    await script(FACE+'/dist/face-api.js');
    if(!faceapi.nets.tinyFaceDetector.isLoaded)await faceapi.nets.tinyFaceDetector.loadFromUri(FACE+'/model');
    const faces=await faceapi.detectAllFaces(src,new faceapi.TinyFaceDetectorOptions({inputSize:608,scoreThreshold:.4}));
    if(id!==job)return;
    if(!faces.length){say('Chehra nahi mila. Box khud set karein.');return}
    const b=faces.sort((a,c)=>c.box.area-a.box.area)[0].box,w=b.height*2.1*R;
    fit(b.x+b.width/2-w/2,b.y-b.height*.55,w);draw();
    say('Crop ho gaya. Naam padh raha hoon…');
  }catch(e){if(id===job)say('Auto crop load nahi hua. Box khud set karein.');return}
  try{
    await script(OCR);
    const t=document.createElement('canvas');t.width=1000;t.height=Math.round(1000*box.h*.3/box.w);
    t.getContext('2d').drawImage(src,box.x,box.y+box.h*.7,box.w,box.h*.3,0,0,t.width,t.height);
    const {data}=await Tesseract.recognize(t,'eng');
    if(id!==job)return;
    const name=data.text.split('\n').map(s=>s.replace(/[^A-Za-z .]/g,'').trim()).filter(s=>s.replace(/[ .]/g,'').length>=4).sort((a,c)=>c.length-a.length)[0];
    if(name&&!q('ptName').value){q('ptName').value=name;draw()}
    say(name?'Crop aur naam jaanch lein.':'Naam padha nahi gaya, khud likhein.');
  }catch(e){if(id===job)say('Naam padha nahi gaya, khud likhein.')}
}
async function save(){
  const clean=v=>v.replace(/[\\/:*?"<>|]/g,'').trim();
  const name=clean(q('ptReg').value)||clean(q('ptName').value);
  if(!name){say('Naam ya registration number likhein.');return}
  if(q('ptStrip').checked&&(!q('ptName').value.trim()||q('ptDate').value<'2026-04-01')){say('Naam aur 1 April 2026 ke baad ki tareekh bharein.');return}
  draw();
  let blob,ql=.95;
  do{blob=await new Promise(r=>out.toBlob(r,'image/jpeg',ql));ql-=.05}while(blob.size>40000&&ql>.3);
  const cls=q('ptClass').value,sec=q('ptSec').value,key=cls+'/'+sec+'/'+name;
  try{
    if(await store('readonly',o=>o.count(key))&&!confirm(name+' ki photo Class '+cls+'-'+sec+' mein pehle se hai. Badlein?'))return;
    await store('readwrite',o=>o.put({cls,sec,name,blob},key));
    await refresh();
    say(name+' Class '+cls+'-'+sec+' mein save ho gayi ('+Math.ceil(blob.size/1000)+' KB). Agli photo kheechein.');
    q('ptWork').style.display='none';job++;
  }catch(e){say('Save nahi hui. Phone ki storage jaanchein aur dobara koshish karein.')}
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
    q('ptCount').textContent='Class '+q('ptClass').value+'-'+q('ptSec').value+': '+rows.length+' photo';
    list.textContent='';
    rows.forEach(p=>{
      const d=document.createElement('div'),t=document.createElement('span'),x=document.createElement('button');
      d.style.cssText='display:flex;justify-content:space-between;gap:8px;padding:6px 0';
      t.textContent=p.name;x.type='button';x.className='btn-secondary';x.textContent='Hatao';
      x.onclick=async()=>{if(confirm(p.name+' ki photo hatayein?')){await store('readwrite',o=>o.delete(p.cls+'/'+p.sec+'/'+p.name));refresh()}};
      d.append(t,x);list.appendChild(d);
    });
  }catch(e){say('Is browser mein save ki hui photos nahi khul rahin.')}
}
async function zip(all){
  try{
    const rows=all?await store('readonly',o=>o.getAll()):await section();
    if(!rows.length){say('Download karne ke liye koi photo nahi hai.');return}
    const z=new JSZip();
    rows.forEach(p=>z.file('Class-'+p.cls+'/Section-'+p.sec+'/'+p.name+'.jpg',p.blob));
    const a=document.createElement('a');a.href=URL.createObjectURL(await z.generateAsync({type:'blob'}));
    a.download=(all?'All-classes':'Class-'+q('ptClass').value+'-'+q('ptSec').value)+'-photos.zip';
    document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
    say(a.download+' download ho rahi hai.');
  }catch(e){say('ZIP nahi ban payi. Dobara koshish karein.')}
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
