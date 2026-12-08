const $ = (s, root=document) => root.querySelector(s);
const $$ = (s, root=document) => [...root.querySelectorAll(s)];
const langs = window.BGRMV_I18N;
function detectPreferredLanguage(){
  const preferences=[...(navigator.languages||[]),navigator.language].filter(Boolean);
  for(const preference of preferences){
    const base=preference.toLowerCase().split(/[-_]/)[0];
    if(langs[base])return base;
  }
  return 'en';
}
function storageGet(key){try{return localStorage.getItem(key)}catch(_){return null}}
function storageSet(key,value){try{localStorage.setItem(key,value)}catch(_){}}
const savedLanguage=storageGet('bgrmv-language');
const languageWasChosen=storageGet('bgrmv-language-manual')==='1';
let language=languageWasChosen&&langs[savedLanguage]?savedLanguage:detectPreferredLanguage();
let modelBundlePromise = null;
let items = [];
let timerId = null;
let deadline = 0;
let activeItem = null;
let brushMode = 'erase';
let brushRadius = 32;
let zoom = 1;
let drawing = false;
let lastPoint = null;
let undoStack = [];
let originalCanvas = null;
let brushCanvas = null;
const MAX_FILES=5, MAX_BYTES=20*1024*1024, MAX_PIXELS=16000000, MODEL='studioludens/birefnet-lite-512', MODEL_REVISION='962e679';

function t(key, vars={}) { const fail={tr:'Başarısız',en:'Failed',de:'Fehlgeschlagen',es:'Error',fr:'Échec'}; let s=key==='failed'?fail[language]:(langs[language]||langs.tr)[key] ?? langs.tr[key] ?? key; return s.replace(/\{(\w+)\}/g,(_,k)=>vars[k]??''); }
function flagIcon(code){
  const common='class="flag-icon" viewBox="0 0 30 20" role="img" aria-hidden="true"';
  const shapes={
    tr:'<rect width="30" height="20" rx="2" fill="#e30a17"/><circle cx="12" cy="10" r="5.4" fill="#fff"/><circle cx="14" cy="10" r="4.3" fill="#e30a17"/><path d="m19 6.3 1.1 2.3 2.5.4-1.8 1.8.4 2.5-2.2-1.2-2.2 1.2.4-2.5-1.8-1.8 2.5-.4z" fill="#fff"/>',
    de:'<rect width="30" height="6.67" rx="2" fill="#111"/><path fill="#d00" d="M0 6.67h30v6.66H0z"/><path fill="#ffce00" d="M0 13.33h30V18a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2z"/>',
    es:'<rect width="30" height="20" rx="2" fill="#aa151b"/><path fill="#f1bf00" d="M0 5h30v10H0z"/>',
    fr:'<rect width="10" height="20" rx="2" fill="#0055a4"/><path fill="#fff" d="M10 0h10v20H10z"/><path fill="#ef4135" d="M20 0h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2h-8z"/>',
    en:'<rect width="30" height="20" rx="2" fill="#1b3f8b"/><path d="M0 0 30 20M30 0 0 20" stroke="#fff" stroke-width="4"/><path d="M0 0 30 20M30 0 0 20" stroke="#cf142b" stroke-width="1.5"/><path d="M15 0v20M0 10h30" stroke="#fff" stroke-width="6"/><path d="M15 0v20M0 10h30" stroke="#cf142b" stroke-width="3"/>'
  };
  return `<svg ${common}>${shapes[code]||shapes.tr}</svg>`;
}
function setLanguage(code,manual=false) {
  if (!langs[code]) return;
  language=code; storageSet('bgrmv-language',code); document.documentElement.lang=code;
  if(manual)storageSet('bgrmv-language-manual','1');
  $$('[data-i18n]').forEach(el=>{ if(el.dataset.i18n==='headline') el.innerHTML=t('headline'); else el.textContent=t(el.dataset.i18n); });
  $('#currentFlag').innerHTML=flagIcon(code); $('#currentLanguage').textContent=langs[code].name;
  $('#themeToggle .theme-label').textContent=t(document.documentElement.dataset.theme==='dark'?'themeLight':'themeDark');
  $('#languageMenu').innerHTML=Object.entries(langs).map(([id,l])=>`<button type="button" role="option" aria-selected="${id===code}" data-lang="${id}">${flagIcon(id)}<span>${l.name}</span>${id===code?'<span class="lang-check">✓</span>':''}</button>`).join('');
  renderCards();
  if(deadline) updateTimer();
}
function showNotice(message, error=false) { const n=$('#notice'); n.textContent=message; n.hidden=false; n.classList.toggle('error',error); clearTimeout(showNotice.timeout); showNotice.timeout=setTimeout(()=>n.hidden=true,7000); }
function revealResults() { $('#homeView').hidden=true; $('#resultsView').hidden=false; renderCards(); }
function showHome() { $('#resultsView').hidden=true; $('#homeView').hidden=false; $('#fileInput').value=''; }
function resetToHome(){
  if(timerId)clearInterval(timerId);
  timerId=null;deadline=0;
  for(const item of items){
    if(item.url)URL.revokeObjectURL(item.url);
    if(item.sourceURL)URL.revokeObjectURL(item.sourceURL);
    item.blob=null;item.url=null;item.sourceURL=null;
  }
  items=[];activeItem=null;clearEditor();renderCards();showHome();$('#notice').hidden=true;
}

const langMenu=$('#languageMenu');
$('.brand').addEventListener('click',e=>{e.preventDefault();resetToHome();window.scrollTo({top:0,behavior:'smooth'});if(location.hash!=='#top')location.hash='top';});
$('#languageButton').addEventListener('click',()=>{langMenu.hidden=!langMenu.hidden;$('#languageButton').setAttribute('aria-expanded',String(!langMenu.hidden));});
langMenu.addEventListener('click',e=>{const b=e.target.closest('[data-lang]');if(b){setLanguage(b.dataset.lang,true);langMenu.hidden=true;$('#languageButton').setAttribute('aria-expanded','false');}});
document.addEventListener('click',e=>{if(!e.target.closest('.lang-wrap')){langMenu.hidden=true;$('#languageButton').setAttribute('aria-expanded','false');}});
const savedTheme=storageGet('bgrmv-theme')==='dark'?'dark':'light'; document.documentElement.dataset.theme=savedTheme;
$('#themeToggle').addEventListener('click',()=>{const next=document.documentElement.dataset.theme==='dark'?'light':'dark';document.documentElement.dataset.theme=next;storageSet('bgrmv-theme',next);$('#themeToggle .theme-icon').textContent=next==='dark'?'☀':'☾';$('#themeToggle .theme-label').textContent=t(next==='dark'?'themeLight':'themeDark');});

const drop=$('#dropZone'), input=$('#fileInput');
$('#browseButton').addEventListener('click',e=>{e.stopPropagation();input.click();});
drop.addEventListener('click',e=>{if(!e.target.closest('button'))input.click();});
drop.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();input.click();}});
input.addEventListener('change',()=>{const fs=[...input.files];input.value='';if(fs.length)processFiles(fs);});
for(const ev of ['dragenter','dragover'])drop.addEventListener(ev,e=>{e.preventDefault();drop.classList.add('dragover');});
for(const ev of ['dragleave','drop'])drop.addEventListener(ev,e=>{e.preventDefault();drop.classList.remove('dragover');});
drop.addEventListener('drop',e=>{if(e.dataTransfer?.files?.length)processFiles([...e.dataTransfer.files]);});
$('#newBatchButton').addEventListener('click',()=>input.click());

async function loadModelBundle(device,dtype){
  const {AutoModel,AutoProcessor,RawImage}=await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2');
  const [model,processor]=await Promise.all([
    AutoModel.from_pretrained(MODEL,{device,dtype,revision:MODEL_REVISION}),
    AutoProcessor.from_pretrained(MODEL,{revision:MODEL_REVISION})
  ]);
  return {model,processor,RawImage,device};
}
async function getModelBundle(){
  if(!modelBundlePromise)modelBundlePromise=(async()=>{
    showNotice(t('loadingModel'));
    if(navigator.gpu){try{return await loadModelBundle('webgpu','fp16');}catch(gpuError){console.warn('WebGPU model load failed; using browser-safe WASM export.',gpuError);}}
    return await loadModelBundle('wasm','fp32');
  })().catch(err=>{modelBundlePromise=null;throw err;});
  return modelBundlePromise;
}
async function runModel(bundle,image){
  const {pixel_values}=await bundle.processor(image);
  return await bundle.model({input_image:pixel_values});
}
async function predictMatte(image){
  let bundle=await getModelBundle();
  try{return {bundle,result:await runModel(bundle,image)};}
  catch(gpuError){
    if(bundle.device!=='webgpu')throw gpuError;
    console.warn('WebGPU inference failed; retrying with the WASM model.',gpuError);
    bundle.model.dispose?.();
    modelBundlePromise=loadModelBundle('wasm','fp32').catch(err=>{modelBundlePromise=null;throw err;});
    bundle=await modelBundlePromise;
    return {bundle,result:await runModel(bundle,image)};
  }
}
function isPhoto(file) { return /^image\/(jpeg|png|webp)$/i.test(file.type); }
async function hasSafeImageSignature(file){
  const b=new Uint8Array(await file.slice(0,12).arrayBuffer());
  const starts=(...bytes)=>bytes.every((v,i)=>b[i]===v);
  const type=file.type.toLowerCase();
  return (type==='image/jpeg'&&starts(0xff,0xd8,0xff))||
    (type==='image/png'&&starts(0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a))||
    (type==='image/webp'&&starts(0x52,0x49,0x46,0x46)&&b[8]===0x57&&b[9]===0x45&&b[10]===0x42&&b[11]===0x50);
}
function loadImage(url) { return new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=reject;img.src=url;}); }
function maskToCanvas(mask,w,h) {
  const c=document.createElement('canvas');c.width=w;c.height=h;const ctx=c.getContext('2d',{willReadFrequently:true});
  if(mask?.data&&mask.width&&mask.height){
    const src=document.createElement('canvas');src.width=mask.width;src.height=mask.height;const sx=src.getContext('2d');
    const channels=mask.channels||4, pixels=new Uint8ClampedArray(mask.width*mask.height*4);
    // destination-in uses the source alpha channel, not grayscale brightness.
    // Store the matte in alpha so background pixels actually become transparent.
    for(let i=0,j=0;i<mask.data.length;i+=channels,j+=4){const v=mask.data[i];pixels[j]=pixels[j+1]=pixels[j+2]=255;pixels[j+3]=v;}
    sx.putImageData(new ImageData(pixels,mask.width,mask.height),0,0);ctx.drawImage(src,0,0,w,h);return c;
  }
  if(mask instanceof HTMLCanvasElement){ctx.drawImage(mask,0,0,w,h);return c;}
  if(mask instanceof Blob){const url=URL.createObjectURL(mask);return loadImage(url).then(img=>{try{ctx.drawImage(img,0,0,w,h);return c;}finally{img.removeAttribute('src');URL.revokeObjectURL(url);}});}
  if(typeof mask==='string')return loadImage(mask).then(img=>{ctx.drawImage(img,0,0,w,h);img.removeAttribute('src');return c;});
  throw new Error('Unsupported segmentation mask');
}
async function cutout(file) {
  const srcURL=URL.createObjectURL(file); let srcImg;
  try {
    srcImg=await loadImage(srcURL);
    if(!srcImg.naturalWidth||!srcImg.naturalHeight||srcImg.naturalWidth*srcImg.naturalHeight>MAX_PIXELS)throw new Error('Image dimensions exceed the safety limit.');
    const {bundle,result}=await predictMatte(await bundleImage(file));
    const logits=result.logits??result.output_image??result.output;
    if(!logits)throw new Error('BiRefNet returned no matte tensor.');
    const maskImage=bundle.RawImage.fromTensor(logits[0].sigmoid().mul(255).to('uint8'));
    const maskRaw=await maskImage.resize(srcImg.naturalWidth,srcImg.naturalHeight);
    const mask=await maskToCanvas(maskRaw,srcImg.naturalWidth,srcImg.naturalHeight);
    const out=document.createElement('canvas');out.width=srcImg.naturalWidth;out.height=srcImg.naturalHeight;
    const ctx=out.getContext('2d',{willReadFrequently:true});ctx.drawImage(srcImg,0,0);ctx.globalCompositeOperation='destination-in';ctx.drawImage(mask,0,0);ctx.globalCompositeOperation='source-over';
    const blob=await new Promise((resolve,reject)=>out.toBlob(b=>b?resolve(b):reject(new Error('PNG export failed')),'image/png'));
    return {blob,width:out.width,height:out.height};
  } finally { URL.revokeObjectURL(srcURL); srcImg?.removeAttribute('src'); }
}
async function bundleImage(file){
  const bundle=await getModelBundle();
  return await bundle.RawImage.fromBlob(file);
}
async function processFiles(files) {
  const remaining=Math.max(0,MAX_FILES-items.length);
  const overLimit=files.length>remaining;
  if(overLimit)showNotice(t('limit'));
  const allowed=[];
  for(const f of files.slice(0,remaining)){
    if(!isPhoto(f)){showNotice(t('invalid'),true);continue;}
    if(f.size>MAX_BYTES){showNotice(t('tooLarge',{name:f.name}),true);continue;}
    try{if(!(await hasSafeImageSignature(f))){showNotice(t('invalid'),true);continue;}}catch(_){showNotice(t('invalid'),true);continue;}
    allowed.push(f);
  }
  if(!allowed.length){if(files.length===0)showNotice(t('nothing'),true);return;}
  revealResults();
  for(const file of allowed){
    const item={id:crypto.randomUUID?.()||String(Date.now()+Math.random()),name:file.name,status:'processing',blob:null,url:null,sourceURL:URL.createObjectURL(file),width:0,height:0};items.push(item);renderCards();
    try{const result=await cutout(file);item.blob=result.blob;item.url=URL.createObjectURL(result.blob);item.width=result.width;item.height=result.height;item.status='ready';if(!deadline)startTimer();}
    catch(err){console.error(err);item.status='failed';item.error=err;showNotice(!modelBundlePromise?t('modelError'):t('processError',{name:file.name}),true);}
    renderCards();
  }
  if(overLimit)showNotice(t('limit'));else if(items.some(i=>i.status==='ready'))showNotice(t('timerNotice'));
}
function renderCards() {
  const grid=$('#resultGrid'); if(!grid)return;
  grid.innerHTML=items.map(item=>`<article class="result-card" data-id="${item.id}"><div class="preview">${item.url?`<img src="${item.url}" alt="${escapeHTML(item.name)}">`:''}<span class="card-status ${item.status==='ready'?'complete':item.status==='failed'?'failed':''}" title="${escapeHTML(item.error?.message||'')}">${escapeHTML(item.status==='processing'?t('processingItem'):item.status==='ready'?t('ready'):t('failed'))}</span></div><div class="card-info"><div class="card-name" title="${escapeHTML(item.name)}">${escapeHTML(item.name)}</div>${item.status==='failed'?`<div class="error-detail">${escapeHTML((item.error?.message||'').slice(0,110))}</div>`:''}<div class="card-actions"><button data-action="edit" data-id="${item.id}" ${item.status!=='ready'?'disabled':''}>✎ ${t('editArea')}</button><button class="card-download" data-action="download" data-id="${item.id}" ${item.status!=='ready'?'disabled':''}>↓ ${t('download')}</button></div></div></article>`).join('');
  $('#downloadAllButton').disabled=!items.some(i=>i.status==='ready');
}
function escapeHTML(s=''){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function downloadItem(item){if(!item?.blob)return;const a=document.createElement('a');a.href=item.url;a.download=`${item.name.replace(/\.[^.]+$/,'')}-${t('downloadName')}.png`;document.body.append(a);a.click();a.remove();}
$('#resultGrid').addEventListener('click',e=>{const b=e.target.closest('[data-action]');if(!b)return;const item=items.find(i=>i.id===b.dataset.id);if(b.dataset.action==='download')downloadItem(item);if(b.dataset.action==='edit'&&item)openEditor(item);});
$('#downloadAllButton').addEventListener('click',()=>items.filter(i=>i.status==='ready').forEach((it,n)=>setTimeout(()=>downloadItem(it),n*300)));

function startTimer(){deadline=Date.now()+120000;updateTimer();timerId=setInterval(updateTimer,250);}
function updateTimer(){if(!deadline)return;const left=Math.max(0,Math.ceil((deadline-Date.now())/1000));$('#timerValue').textContent=`${String(Math.floor(left/60)).padStart(2,'0')}:${String(left%60).padStart(2,'0')}`;if(left===0)expireFiles();}
function expireFiles(){resetToHome();showNotice(t('expired'));}

function openEditor(item){activeItem=item;const overlay=$('#editorOverlay');overlay.hidden=false;document.body.style.overflow='hidden';brushMode='erase';zoom=1;undoStack=[];$$('.tool-option').forEach(x=>x.classList.toggle('active',x.dataset.mode===brushMode));$('#zoomValue').textContent='100%';$('#canvasWrap').style.transform='scale(1)';
  const img=new Image();img.onload=()=>{const c=$('#editCanvas');c.width=img.naturalWidth;c.height=img.naturalHeight;const ctx=c.getContext('2d',{willReadFrequently:true});ctx.clearRect(0,0,c.width,c.height);ctx.drawImage(img,0,0);resizeBrushCanvas(c.width,c.height);img.removeAttribute('src');const source=new Image();source.onload=()=>{if(activeItem===item){originalCanvas=document.createElement('canvas');originalCanvas.width=source.naturalWidth;originalCanvas.height=source.naturalHeight;originalCanvas.getContext('2d').drawImage(source,0,0);}source.removeAttribute('src');};source.src=item.sourceURL;};img.src=item.url;
}
function resizeBrushCanvas(w,h){brushCanvas=document.createElement('canvas');brushCanvas.width=w;brushCanvas.height=h;}
function clearEditor(){const c=$('#editCanvas');c.width=1;c.height=1;originalCanvas=null;brushCanvas=null;undoStack=[];$('#editorOverlay').hidden=true;document.body.style.overflow='';}
$('#closeEditor').addEventListener('click',()=>clearEditor());
$$('.tool-option').forEach(b=>b.addEventListener('click',()=>{brushMode=b.dataset.mode;$$('.tool-option').forEach(x=>x.classList.toggle('active',x===b));}));
$('#brushSize').addEventListener('input',e=>{brushRadius=Number(e.target.value);$('#brushValue').textContent=`${brushRadius} px`;});
function applyZoom(){zoom=Math.max(.5,Math.min(3,zoom));$('#zoomValue').textContent=`${Math.round(zoom*100)}%`;$('#canvasWrap').style.transform=`scale(${zoom})`;}
$('#zoomIn').addEventListener('click',()=>{zoom+=.2;applyZoom();});$('#zoomOut').addEventListener('click',()=>{zoom-=.2;applyZoom();});
function pointFromEvent(e){const c=$('#editCanvas'),r=c.getBoundingClientRect();return {x:(e.clientX-r.left)*c.width/r.width,y:(e.clientY-r.top)*c.height/r.height};}
function saveUndo(){const c=$('#editCanvas');try{undoStack.push(c.getContext('2d',{willReadFrequently:true}).getImageData(0,0,c.width,c.height));if(undoStack.length>8)undoStack.shift();}catch(_){showNotice('Not enough memory for undo.',true);}}
function stroke(ctx,a,b){ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.lineCap='round';ctx.lineJoin='round';ctx.lineWidth=brushRadius*2;ctx.stroke();}
function beginDraw(e){if(!activeItem||!originalCanvas)return;e.preventDefault();drawing=true;$('#editCanvas').setPointerCapture?.(e.pointerId);saveUndo();lastPoint=pointFromEvent(e);if(brushMode==='erase'){const ctx=$('#editCanvas').getContext('2d');ctx.globalCompositeOperation='destination-out';ctx.strokeStyle='rgba(0,0,0,1)';stroke(ctx,lastPoint,{x:lastPoint.x+.01,y:lastPoint.y+.01});ctx.globalCompositeOperation='source-over';}else{brushCanvas.getContext('2d').clearRect(0,0,brushCanvas.width,brushCanvas.height);}}
function moveDraw(e){if(!drawing)return;e.preventDefault();const p=pointFromEvent(e),c=$('#editCanvas');if(brushMode==='erase'){const ctx=c.getContext('2d');ctx.globalCompositeOperation='destination-out';ctx.strokeStyle='rgba(0,0,0,1)';stroke(ctx,lastPoint,p);ctx.globalCompositeOperation='source-over';}else{const bctx=brushCanvas.getContext('2d');bctx.strokeStyle='#fff';stroke(bctx,lastPoint,p);const tmp=document.createElement('canvas');tmp.width=c.width;tmp.height=c.height;const tx=tmp.getContext('2d');tx.drawImage(originalCanvas,0,0);tx.globalCompositeOperation='destination-in';tx.drawImage(brushCanvas,0,0);c.getContext('2d').drawImage(tmp,0,0);}lastPoint=p;}
function endDraw(){if(!drawing)return;drawing=false;lastPoint=null;}
const editCanvas=$('#editCanvas');editCanvas.addEventListener('pointerdown',beginDraw);editCanvas.addEventListener('pointermove',moveDraw);editCanvas.addEventListener('pointerup',endDraw);editCanvas.addEventListener('pointercancel',endDraw);editCanvas.addEventListener('pointerleave',endDraw);
$('#undoButton').addEventListener('click',()=>{const data=undoStack.pop();if(data)editCanvas.getContext('2d').putImageData(data,0,0);});
document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'&&!$('#editorOverlay').hidden){e.preventDefault();$('#undoButton').click();}if(e.key==='Escape'&&!$('#editorOverlay').hidden)clearEditor();});
$('#saveEdit').addEventListener('click',()=>{if(!activeItem)return;editCanvas.toBlob(blob=>{if(!blob)return;if(activeItem.url)URL.revokeObjectURL(activeItem.url);activeItem.blob=blob;activeItem.url=URL.createObjectURL(blob);activeItem.status='ready';clearEditor();renderCards();},'image/png');});

setLanguage(language);
$('#themeToggle .theme-icon').textContent=savedTheme==='dark'?'☀':'☾';
