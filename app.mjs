import * as PDF from './vendor/legacy/build/pdf.min.mjs';
import {detectGrid} from './grid.mjs';
import {get,put} from './storage.mjs';
const url=p=>new URL(p,import.meta.url).href;
PDF.GlobalWorkerOptions.workerSrc=url('./vendor/legacy/build/pdf.worker.min.mjs');
const root=document.querySelector('#app'),input=document.querySelector('#file'),toast=document.querySelector('#toast');
const C={accent:'#65449a',border:'#eadfef',green:'#1e6446'};
let pdf,page,picture,project,key,tab,grid,row=-1,busy=false,cal=false,corner=null,overviewView=null,detailTask=null;
let onResize,observer,toastTimer,serial=0,stored=true;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const boundary=(n,g=grid)=>g.t+(g.b-g.t)*n/g.n;
const div=(cls,s)=>el('div',cls,s);
function el(tag,cls,s){const e=document.createElement(tag);if(cls)e.className=cls;if(s!==undefined)e.textContent=s;return e;}
function button(s,cls,fn,label){const b=el('button',cls,s);b.type='button';b.onclick=fn;if(label)b.setAttribute('aria-label',label);return b;}
function message(text){clearTimeout(toastTimer);toast.textContent=text;toast.hidden=false;toastTimer=setTimeout(()=>toast.hidden=true,4500);}
function start(){observer?.disconnect();onResize=null;root.replaceChildren();}
function header(s,title,...extras){const b=div('bar'),h=div('head');h.append(div('eyebrow',s),div('title',title));b.append(h,...extras);return b;}
const name=()=>project.name.replace(/\.pdf$/i,'');
const pick=()=>{if(!busy){input.value='';input.click();}};
function home(text){
 start();root.append(header('МАСТЕРСКАЯ ВЯЗАНИЯ','Петля'));
 const stage=div('home'),card=div('card');card.append(div('eyebrow','PDF  /  ВЯЗАНИЕ'),el('h1',null,'Схема по рядам'),el('p',null,text||'Откройте PDF и нажмите на ряд. Готовые ряды будут отмечены сбоку от схемы.'));
 card.append(busy?div('spinner'):button('Открыть PDF','primary',pick));stage.append(card);root.append(stage);
}
async function save(last=false){
 try{const snapshot=JSON.parse(JSON.stringify(project));await Promise.all([put('project:'+key,snapshot),...(last?[put('last',key)]:[])]);}
 catch{if(stored)message('Хранилище недоступно. Прогресс не сохранится после закрытия.');stored=false;}
}
input.onchange=async()=>{
 const file=input.files?.[0];if(!file||busy)return;
 const had=!!picture;busy=true;home('Открываем PDF…');
 try{
  if(file.size>120*1024*1024)throw Error('size');
  const bytes=await file.arrayBuffer(),digest=await crypto.subtle.digest('SHA-256',bytes);
  const id=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
  const old=await get('project:'+id).catch(()=>null);
  let local=true;try{await put('pdf:'+id,bytes);}catch{local=false;}
  await open(bytes,id,{...(old||{page:1,tabs:{}}),name:file.name});
  await save(local);if(!local)message('Не удалось сохранить PDF на этом устройстве.');
 }catch(e){console.warn(e);busy=false;if(had&&picture){overview();message('Не удалось открыть PDF. Проверьте, что файл без пароля и не превышает 120 МБ.');}else home('Не удалось открыть PDF. Проверьте, что файл без пароля и не превышает 120 МБ.');}
};
async function open(bytes,id,p){
 const task=PDF.getDocument({data:new Uint8Array(bytes),cMapUrl:url('./vendor/cmaps/'),cMapPacked:true,standardFontDataUrl:url('./vendor/standard_fonts/'),isEvalSupported:false});
 task.onPassword=()=>{void task.destroy();};
 let fresh;
 try{fresh=await task.promise;const loaded=await raster(fresh,clamp(p.page||1,1,fresh.numPages),p);const old=pdf;pdf=fresh;project=p;key=id;assign(loaded);if(old)void old.destroy().catch(()=>{});}
 catch(e){void task.destroy().catch(()=>{});throw e;}
}
async function raster(doc,i,p){
 const pg=await doc.getPage(i),v=pg.getViewport({scale:1});const max=Math.max(v.width,v.height),s=Math.min(3000/max,Math.max(1,2300/max));const viewport=pg.getViewport({scale:s});
 const bmp=document.createElement('canvas');bmp.width=Math.max(1,Math.round(viewport.width));bmp.height=Math.max(1,Math.round(viewport.height));const ctx=bmp.getContext('2d',{willReadFrequently:true});
 await pg.render({canvasContext:ctx,viewport,background:'#ffffff'}).promise;
 const t=p.tabs[i]||{grid:detectGrid(ctx.getImageData(0,0,bmp.width,bmp.height).data,bmp.width,bmp.height),done:[],recent:-1};
 return {pg,bmp,t,i};
}
function assign({pg,bmp,t,i}){page=pg;picture=bmp;tab=t;grid=t.grid;project.tabs[i]=t;project.page=i;row=-1;cal=false;corner=null;overviewView=null;busy=false;overview();}
async function turn(i){
 if(busy||i<1||i>pdf.numPages)return;busy=true;home('Открываем PDF…');
 try{assign(await raster(pdf,i,project));await save();}catch{busy=false;overview();message('Не удалось показать страницу PDF.');}
}
function watch(canvas,draw){
 onResize=()=>{
  const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;
  const d=Math.min(window.devicePixelRatio||1,2.5);const px=Math.round(w*d),py=Math.round(h*d);
  if(canvas.width!==px||canvas.height!==py){canvas.width=px;canvas.height=py;}
  const ctx=canvas.getContext('2d');ctx.setTransform(px/w,0,0,py/h,0,0);ctx.clearRect(0,0,w,h);draw(ctx,w,h);
 };
 if(window.ResizeObserver){observer=new ResizeObserver(()=>onResize?.());observer.observe(canvas);}
 onResize();
}
window.addEventListener('resize',()=>onResize?.());
function gestures(c,{pan,zoom,tap}){
 const pts=new Map();let origin=null,moved=false;
 const point=e=>{const r=c.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top};};
 const span=()=>{const [a,b]=pts.values();return{x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.hypot(a.x-b.x,a.y-b.y)};};
 c.onpointerdown=e=>{if(e.pointerType==='mouse'&&e.button!==0)return;const p=point(e);pts.set(e.pointerId,p);if(pts.size===1){origin=p;moved=false;}else moved=true;try{c.setPointerCapture(e.pointerId);}catch{}};
 c.onpointermove=e=>{
  const old=pts.get(e.pointerId);if(!old)return;const p=point(e),isPinch=pts.size>=2,before=isPinch?span():null;pts.set(e.pointerId,p);
  if(isPinch){const after=span();if(before.d&&after.d){pan(before.x-after.x,before.y-after.y);zoom(after.d/before.d,after.x,after.y);}return;}
  if(!moved&&Math.hypot(origin.x-p.x,origin.y-p.y)>5)moved=true;
  if(moved)pan(old.x-p.x,old.y-p.y);
 };
 c.onpointerup=e=>{if(!pts.has(e.pointerId))return;const p=point(e);pts.delete(e.pointerId);if(!pts.size&&!moved)tap?.(p.x,p.y);};
 c.onpointercancel=c.onlostpointercapture=e=>{pts.delete(e.pointerId);moved=true;};
 c.addEventListener('wheel',e=>{e.preventDefault();const p=point(e);if(e.ctrlKey||e.metaKey||(!e.deltaX&&!e.shiftKey))zoom(Math.exp(-e.deltaY*.0025),p.x,p.y);else pan(e.deltaX||e.deltaY,e.deltaY);},{passive:false});
}
function overview(){
 row=-1;if(!picture){home();return;}start();root.append(header('ПЕТЛЯ  /  СХЕМА',name(),button('Открыть PDF',null,pick)));
 if(pdf.numPages>1){const b=div('bar'),back=button('‹',null,()=>turn(project.page-1),'Предыдущая страница'),next=button('›',null,()=>turn(project.page+1),'Следующая страница');back.disabled=project.page<=1;next.disabled=project.page>=pdf.numPages;const center=div('progress fill',`Страница ${project.page} из ${pdf.numPages}`);center.style.textAlign='center';b.append(back,center,next);root.append(b);}
 const hint=div('hint',cal?(corner?'Нажмите на нижний правый угол сетки':'Нажмите на верхний левый угол сетки'):(grid?'Нажмите на нужный ряд. Разведите пальцы, чтобы увеличить схему.':'Нажмите «Настроить сетку», чтобы задать границы рядов.'));root.append(hint);
 const stage=div('sheet'),canvas=el('canvas');canvas.tabIndex=0;canvas.setAttribute('aria-label','Страница схемы PDF');stage.append(canvas);root.append(stage);
 const footer=div('controls overview-bottom');
 if(cal)footer.append(button('Отмена',null,()=>{cal=false;corner=null;overview();}));
 else{footer.append(div(`progress fill${tab.done.length?' green':''}`,grid?`Готово: ${tab.done.length} из ${grid.n}`:'Сетка не найдена'),button(grid?'Сетка':'Настроить сетку',null,()=>{cal=true;corner=null;overview();}));if(tab.recent>=0)footer.append(button('Продолжить','primary',()=>showRow(tab.recent)));}
 root.append(footer);
 const v=overviewView??={z:1,x:grid?(grid.l+grid.r)/2:.5,y:grid?(grid.t+grid.b)/2:.5};
 function frame(w,h){const sx=cal||!grid?1:Math.min(1,grid.r-grid.l+.11),sy=cal||!grid?1:Math.min(1,grid.b-grid.t+.047);
  const s=Math.max(.001,Math.min((w-48)/(picture.width*sx),(h-24)/(picture.height*sy)))*v.z,W=picture.width*s,H=picture.height*s;return {W,H,x:(w-22)*.5-v.x*W,y:h*.5-v.y*H};}
 function getFrame(){return frame(canvas.clientWidth,canvas.clientHeight);}
 gestures(canvas,{pan(dx,dy){const d=getFrame();v.x=clamp(v.x+dx/d.W,0,1);v.y=clamp(v.y+dy/d.H,0,1);onResize?.();},zoom(s,x,y){const a=getFrame();v.z=clamp(v.z*s,.35,12);const b=getFrame();v.x=clamp(v.x+(x-a.x)/a.W-(x-b.x)/b.W,0,1);v.y=clamp(v.y+(y-a.y)/a.H-(y-b.y)/b.H,0,1);onResize?.();},tap(x,y){if(x>=canvas.clientWidth-27)return;const d=getFrame(),a=(x-d.x)/d.W,b=(y-d.y)/d.H;
  if(cal){if(a<0||a>1||b<0||b>1)return;if(!corner){corner={x:a,y:b};hint.textContent='Нажмите на нижний правый угол сетки';onResize?.();}else if(a-corner.x<.01||b-corner.y<.005)message('Выберите угол ниже и правее первой точки.');else calibration(a,b);return;}
  if(grid&&a>=grid.l&&a<=grid.r&&b>=grid.t&&b<grid.b)showRow(clamp(Math.floor((b-grid.t)/(grid.b-grid.t)*grid.n),0,grid.n-1));}});
 canvas.onkeydown=e=>{if(!grid||cal||!['Enter',' '].includes(e.key))return;e.preventDefault();showRow(tab.recent>=0?tab.recent:grid.n-1);};
 watch(canvas,(c,w,h)=>{
  const d=frame(w,h),gutter=w-27;c.save();c.beginPath();c.rect(0,0,gutter,h);c.clip();c.drawImage(picture,d.x,d.y,d.W,d.H);
  if(cal&&corner){c.fillStyle=C.accent;c.beginPath();c.arc(d.x+corner.x*d.W,d.y+corner.y*d.H,5,0,Math.PI*2);c.fill();}c.restore();c.fillStyle=C.border;c.fillRect(gutter,0,1,h);
  if(!grid||cal)return;const x=gutter+14,r=Math.min(8,Math.max(1.6,d.H*(grid.b-grid.t)/grid.n*.43));
  for(const i of tab.done){const y=d.y+d.H*(boundary(i)+boundary(i+1))/2;if(y<0||y>h)continue;c.fillStyle=C.green;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();if(r>=2.6){c.strokeStyle='white';c.lineWidth=Math.max(1,r*.22);c.beginPath();c.moveTo(x-r*.55,y);c.lineTo(x-r*.12,y+r*.4);c.lineTo(x+r*.55,y-r*.38);c.stroke();}}
 });
}
function calibration(r,b){
 const overlay=div('overlay'),form=el('form');form.setAttribute('role','dialog');form.setAttribute('aria-modal','true');form.setAttribute('aria-label','Сколько рядов в сетке?');
 const n=el('input');n.type='number';n.inputMode='numeric';n.min='1';n.max='1000';n.required=true;n.placeholder='Например, 40';n.setAttribute('aria-label','Количество рядов');if(grid)n.value=grid.n;
 const actions=div('controls'),ok=button('Сохранить','primary',()=>{});ok.type='submit';actions.append(button('Отмена',null,()=>overlay.remove()),ok);
 form.append(el('h2',null,'Сколько рядов в сетке?'),el('p',null,tab.done.length?'Изменение сетки сбросит отметки готовности на этой странице.':'Посчитайте все горизонтальные полосы между выбранными углами.'),n,actions);overlay.append(form);root.append(overlay);overlay.onkeydown=e=>{if(e.key==='Escape')overlay.remove();};n.focus();
 form.onsubmit=e=>{e.preventDefault();const count=n.valueAsNumber;if(!Number.isInteger(count)||count<1||count>1000)return;grid={l:corner.x,t:corner.y,r,b,n:count};tab.grid=grid;tab.done=[];tab.recent=-1;cal=false;corner=null;overviewView=null;void save();overview();};
}
function back(){if(row<0)return;++serial;detailTask?.cancel();row=-1;overview();}
window.addEventListener('popstate',()=>{if(row>=0)back();else if(cal){cal=false;corner=null;overview();}});
function showRow(i){
 if(!grid||i<0||i>=grid.n)return;
 if(row<0)history.pushState({petlya:'row'},'');
 row=i;tab.recent=i;void save();rowScreen();
}
let stripView={z:1,x:.5};
function rowScreen(){
 const before=root.querySelector('.strip');if(!before)stripView={z:1,x:.5};
 start();const goBack=button('‹  К схеме',null,()=>{if(history.state?.petlya==='row')history.back();else back();});
 const head=header('ПЕТЛЯ  /  ПРОСМОТР РЯДА',name());head.prepend(goBack);root.append(head);
 const p=div('panel'),line=div('bar'),status=div('row-number',`Ряд ${grid.n-row} из ${grid.n}`),strip=div('strip'),cv=el('canvas'),v=stripView;
 function width(){return Math.max(1,cv.clientWidth-18)*v.z;}
 function limit(){const edge=Math.min(.5,cv.clientWidth/2/width());v.x=clamp(v.x,edge,1-edge);}
 function zoom(k,x=cv.clientWidth/2){const delta=x-cv.clientWidth/2,old=width();v.z=clamp(k*v.z,1,16);v.x+=delta/old-delta/width();limit();onResize?.();}
 line.append(status,button('−','zoom',()=>zoom(1/1.5),'Уменьшить'),button('+','zoom',()=>zoom(1.5),'Увеличить'),button('Весь ряд',null,()=>{v.z=1;v.x=.5;onResize?.();}));
 cv.setAttribute('aria-label',status.textContent);strip.append(cv);p.append(line,strip,div('strip-hint','При увеличении прокручивайте ряд влево и вправо'));root.append(p);
 const controls=div('controls row-buttons'),prev=button('‹  Предыдущий',null,()=>showRow(row+1)),next=button('Следующий ряд  ›','primary',()=>showRow(row-1));
 const toggle=button('',null,()=>{const at=tab.done.indexOf(row);if(at>=0)tab.done.splice(at,1);else tab.done.push(row);refresh();onResize?.();void save();});
 function refresh(){const done=tab.done.includes(row);toggle.className=done?'done':'';toggle.textContent=done?'✓  Готово':'Отметить готовым';toggle.setAttribute('aria-pressed',String(done));toggle.setAttribute('aria-label',done?'Ряд готов. Снять отметку':'Отметить ряд готовым');}
 refresh();prev.disabled=row+1>=grid.n;next.disabled=row<=0;controls.append(prev,toggle,next);root.append(controls);
 gestures(cv,{pan(dx){v.x+=dx/width();limit();onResize?.();},zoom});
 const y1=boundary(row),y2=boundary(row+1),sx=grid.l*picture.width,sy=y1*picture.height,sw=(grid.r-grid.l)*picture.width,sh=(y2-y1)*picture.height;
 let detail=null;
 watch(cv,(c,w,h)=>{
  const W=width(),H=sh/sw*W,x=w*.5-v.x*W,y=(h-H)*.5;
  if(detail)c.drawImage(detail,x,y,W,H);else c.drawImage(picture,sx,sy,sw,sh,x,y,W,H);
  c.fillStyle=C.border;c.fillRect(x,y-1,W,1);c.fillRect(x,y+H,W,1);
 });
 const id=++serial;detailTask?.cancel();
 const s=Math.min(4096/sw,360/sh),bmp=document.createElement('canvas');bmp.width=Math.max(1,Math.floor(sw*s));bmp.height=Math.max(1,Math.floor(sh*s));
 const v0=page.getViewport({scale:1}),a=bmp.width/(grid.r-grid.l)/v0.width,b=bmp.height/(y2-y1)/v0.height;
 detailTask=page.render({canvasContext:bmp.getContext('2d'),viewport:v0,transform:[a,0,0,b,-grid.l*v0.width*a,-y1*v0.height*b],background:'#ffffff'});
 detailTask.promise.then(()=>{if(id===serial){detail=bmp;onResize?.();}}).catch(()=>{});
}
if(history.state?.petlya==='row')history.replaceState(null,'');
(async()=>{
 busy=true;home('Открываем PDF…');
 try{const last=await get('last');if(last){const [p,f]=await Promise.all([get('project:'+last),get('pdf:'+last)]);if(p&&f){await open(f instanceof ArrayBuffer?f:await f.arrayBuffer(),last,p);return;}}}
 catch(e){console.warn(e);}
 busy=false;home();
})();
if('serviceWorker' in navigator&&window.isSecureContext)navigator.serviceWorker.register('./sw.js').catch(e=>console.warn(e));
