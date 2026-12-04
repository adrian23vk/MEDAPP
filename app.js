// Mi carpeta médica: todo se guarda en este teléfono (IndexedDB). No hay servidor.
'use strict';
{
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad=n=>String(n).padStart(2,'0');
const hoy=()=>{const d=new Date();return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())};
const pd=f=>{const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(f||'');return m?new Date(+m[1],m[2]-1,+m[3]):null};
const cap=s=>s.charAt(0).toUpperCase()+s.slice(1);
const fdia=f=>{const d=pd(f);return d?{n:d.getDate(),m:cap(d.toLocaleDateString('es-ES',{month:'short',year:'numeric'})),w:cap(d.toLocaleDateString('es-ES',{weekday:'long'}))}:{n:'?',m:'Sin fecha',w:''}};
const flarga=f=>{const d=pd(f);return d?d.toLocaleDateString('es-ES',{weekday:'long',day:'numeric',month:'long',year:'numeric'}):'sin fecha'};
const lines=t=>String(t||'').split('\n').map(s=>s.trim()).filter(Boolean);
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
let st;const say=(t,ms=4000)=>{const s=$('#status');s.textContent=t;s.style.display='block';clearTimeout(st);if(ms)st=setTimeout(()=>s.style.display='none',ms)};

/* ---------- almacenamiento ---------- */
let idb;
function abrir(){return new Promise((res,rej)=>{const r=indexedDB.open('carpeta-medica',1);
  r.onupgradeneeded=()=>{const d=r.result;for(const s of ['citas','partes','archivos','pendientes'])if(!d.objectStoreNames.contains(s))d.createObjectStore(s,{keyPath:'id'})};
  r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})}
const tx=(s,m,f)=>new Promise((res,rej)=>{const t=idb.transaction(s,m);const r=f(t.objectStore(s));t.oncomplete=()=>res(r&&r.result);t.onerror=()=>rej(t.error);t.onabort=()=>rej(t.error)});
const todos=s=>new Promise((res,rej)=>{const r=idb.transaction(s).objectStore(s).getAll();r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});
const poner=(s,o)=>tx(s,'readwrite',st=>st.put(o));
const quitar=(s,id)=>tx(s,'readwrite',st=>st.delete(id));
const leerArchivo=id=>new Promise((res,rej)=>{const r=idb.transaction('archivos').objectStore('archivos').get(id);r.onsuccess=()=>res(r.result&&r.result.blob);r.onerror=()=>rej(r.error)});
let citas=[],partes=[],sueltos=[];
const urls=new Map();
async function url(id){if(!urls.has(id)){const b=await leerArchivo(id);urls.set(id,b?URL.createObjectURL(b):'')}return urls.get(id)}
async function guardar(s,o){await poner(s,o);const arr=s==='citas'?citas:s==='partes'?partes:sueltos;const i=arr.findIndex(x=>x.id===o.id);if(i>=0)arr[i]=o;else arr.push(o);render()}
async function borrar(s,id){await quitar(s,id);const arr=s==='citas'?citas:s==='partes'?partes:sueltos;const i=arr.findIndex(x=>x.id===id);if(i>=0)arr.splice(i,1);render()}
let pidioPersist=false;async function persistir(){if(pidioPersist)return;pidioPersist=true;try{await navigator.storage?.persist?.()}catch(e){}}

/* ---------- navegación ---------- */
function route(){const v=['citas','partes','pendientes'].includes(location.hash.slice(1))?location.hash.slice(1):'citas';
  for(const s of ['citas','partes','pendientes'])$('#v-'+s).hidden=s!==v;
  for(const a of document.querySelectorAll('#tabs a'))a.toggleAttribute('aria-current',a.getAttribute('href')==='#'+v);scrollTo(0,0)}
addEventListener('hashchange',route);route();

/* ---------- pintar ---------- */
const leyendo=new Map();
const TIPOS={informe:'Partes e informes',justificante:'Justificantes',citacion:'Citaciones',analisis:'Análisis y pruebas',receta:'Recetas',otro:'Otros'};
const tipoDe=p=>p.tipo||(/justificante/i.test(p.titulo||'')?'justificante':/citaci/i.test(p.titulo||'')?'citacion':/receta/i.test(p.titulo||'')?'receta':/análisis|radiolog/i.test(p.titulo||'')?'analisis':'informe');
let filtro='',preset=null;
const citaTxt=c=>[c.especialidad,c.medico,c.centro,c.motivo,c.resultado,c.indicaciones].join(' ').toLowerCase();
const ordenProx=(a,b)=>((a.fecha||'')+(a.hora||'')).localeCompare((b.fecha||'')+(b.hora||''));
function citaHTML(c){const d=fdia(c.fecha),past=(c.fecha||'')<hoy();const ds=partes.filter(p=>p.citaId===c.id);const pend=(c.pruebas||[]).filter(p=>!p.hecho).length;
  return `<div class="item"><div class="dt"><b>${esc(d.n)}</b><span>${esc(d.m)}</span><span>${esc(d.w)}${c.hora?'<br>'+esc(c.hora):''}</span></div><div>
  <h4>${esc(c.especialidad||'Cita médica')}</h4><p class="meta">${esc([c.medico,c.centro].filter(Boolean).join(' · ')||'Sin médico ni centro anotado')}</p>
  ${c.motivo?`<p><span class="k">Voy por:</span> ${esc(c.motivo)}</p>`:''}
  ${c.resultado?`<p><span class="k">Me dijeron:</span> ${esc(c.resultado)}</p>`:''}
  ${c.indicaciones?`<p><span class="k">Tengo que:</span> ${esc(c.indicaciones)}</p>`:''}
  ${past&&!c.resultado?`<p class="note">Aún no has anotado qué te dijeron.</p>`:''}
  <div class="row">${pend?`<span class="chip red">${pend} pendiente${pend>1?'s':''}</span>`:''}${ds.map(p=>`<button class="chip" data-ver="${esc(p.id)}">${tipoDe(p)==='justificante'?'🧾 Justificante':'📄 '+esc(p.titulo||p.nombre)}</button>`).join('')}</div>
  <div class="row"><button data-edit="${esc(c.id)}">${past?'Editar / anotar':'Editar'}</button>${past&&!ds.some(p=>tipoDe(p)==='justificante')?`<button data-just="${esc(c.id)}">+ Justificante</button>`:''}${past?'':`<button data-ics="${esc(c.id)}">Añadir al calendario</button>`}</div></div></div>`}
function render(){
  const q=$('#q').value.trim().toLowerCase(),h=hoy();
  const f=citas.filter(c=>!q||citaTxt(c).includes(q));
  const prox=f.filter(c=>(c.fecha||'')>=h).sort(ordenProx),pas=f.filter(c=>(c.fecha||'')<h).sort((a,b)=>ordenProx(b,a));
  $('#prox').innerHTML=prox.map(citaHTML).join('')||`<p class="empty">${q?'Nada coincide.':'No tienes citas próximas. Pulsa «+ Cita» o haz una foto a un parte.'}</p>`;
  $('#pas').innerHTML=pas.map(citaHTML).join('')||'<p class="empty">Todavía no hay citas pasadas.</p>';
  renderNext();renderDocs();renderPend()}
function renderNext(){const h=hoy();const n=citas.filter(c=>(c.fecha||'')>=h).sort(ordenProx)[0];const el=$('#next');
  if(!n){el.innerHTML=`<div class="d"><b>✓</b><span>Nada próximo</span></div><div class="b"><h2>No tienes citas próximas</h2><p class="meta">Añade una cita o haz una foto a un parte.</p></div>`;return}
  const d=fdia(n.fecha),dias=Math.round((pd(n.fecha)-pd(h))/864e5);
  el.innerHTML=`<div class="d"><b>${esc(d.n)}</b><span>${esc(d.m)}</span><span>${esc(d.w)}</span></div><div class="b">
  <span class="when">${dias===0?'Hoy':dias===1?'Mañana':'En '+dias+' días'}${n.hora?' · '+esc(n.hora):''}</span>
  <h2>${esc(n.especialidad||'Cita médica')}</h2><p class="meta">${esc([n.medico,n.centro].filter(Boolean).join(' · '))}</p>
  <p><span class="k">Voy por:</span> ${esc(n.motivo||'sin anotar')}</p><div class="row" style="margin-bottom:6px"><button data-edit="${esc(n.id)}">Ver o editar</button></div></div>`}
function docHTML(p){const c=citas.find(x=>x.id===p.citaId);const l=leyendo.get(p.id);const img=!/pdf/.test(p.mime||'');
  return `<div class="doc"><button class="th" data-ver="${esc(p.id)}" aria-label="Ver documento">${img?`<img data-src="${esc(p.paginas[0])}" alt="">`:'<span style="font-size:42px">📄</span>'}</button><div class="in">
  ${tipoDe(p)==='justificante'?(p.fecha?`<p class="when" style="font-size:20px;margin:0">${esc(cap(flarga(p.fecha)))}</p>`:`<label for="fj-${esc(p.id)}" style="margin-top:0">¿De qué día es este justificante?</label><input type="date" id="fj-${esc(p.id)}" data-fj="${esc(p.id)}">`):''}
  <h4>${esc(p.titulo||p.nombre)}</h4><p class="meta">${esc(p.fecha?flarga(p.fecha):'Sin fecha')}${p.especialidad?' · '+esc(p.especialidad):''}${(p.paginas||[]).length>1?' · '+p.paginas.length+' págs.':''}</p>
  ${l!==undefined?(l<0?`<p class="when">Preparando el lector… La primera vez puede tardar hasta un minuto.</p><div class="bar"><i style="width:5%"></i></div>`:`<p class="when">Leyendo el parte… ${Math.round(l*100)}%</p><div class="bar"><i style="width:${Math.round(l*100)}%"></i></div>`):''}
  ${p.medico?`<p class="meta">${esc(p.medico)}</p>`:''}
  ${p.diagnostico?`<p><span class="k">Diagnóstico:</span> ${esc(p.diagnostico)}</p>`:''}
  ${p.indicaciones?`<p><span class="k">Indicaciones:</span> ${esc(p.indicaciones.slice(0,220))}${p.indicaciones.length>220?'…':''}</p>`:''}
  ${c?`<p class="note">De la cita de ${esc(c.especialidad||'')} del ${esc(flarga(c.fecha))}</p>`:''}
  ${p.error?`<p class="warn">No se pudo leer: ${esc(p.error)}</p>`:''}
  ${p.texto!==undefined&&!p.fecha&&!p.especialidad&&!p.medico&&!p.diagnostico&&!p.sugerida?`<p class="warn">No he encontrado fechas ni datos claros en este parte.${(p.texto||'').trim().length<30?' Casi no se ha leído texto: repite la foto de cerca, recta y con buena luz.':' Rellénalos con «Editar datos» o mira el texto leído.'}</p>`:''}
  ${p.texto&&p.texto.trim()?`<details><summary>Ver el texto leído</summary><pre>${esc(p.texto)}</pre></details>`:''}
  ${p.revisar?'<span class="chip red">Revisa que los datos estén bien</span>':''}
  ${p.sugerida?`<div class="sug"><span class="k">Próxima cita encontrada:</span> ${esc(flarga(p.sugerida.fecha))}${p.sugerida.hora?' a las '+esc(p.sugerida.hora):''}<div class="row"><button class="pri" data-addsug="${esc(p.id)}">Añadir a mis citas</button><button data-nosug="${esc(p.id)}">No</button></div></div>`:''}
  <div class="row"><button data-editdoc="${esc(p.id)}">Editar datos</button>${l===undefined?`<button data-read="${esc(p.id)}">Volver a leer</button>`:''}</div></div></div>`}
async function renderDocs(){const q=$('#q2').value.trim().toLowerCase();
  const cuenta=t=>partes.filter(p=>tipoDe(p)===t).length;
  if($('#filtros'))$('#filtros').innerHTML=`<button class="chip" data-filtro="" aria-pressed="${!filtro}">Todos (${partes.length})</button>`+Object.keys(TIPOS).filter(t=>cuenta(t)||t==='justificante').map(t=>`<button class="chip" data-filtro="${t}" aria-pressed="${filtro===t}">${TIPOS[t]} (${cuenta(t)})</button>`).join('');
  const l=partes.filter(p=>!filtro||tipoDe(p)===filtro).filter(p=>!q||[p.titulo,p.nombre,p.especialidad,p.medico,p.centro,p.diagnostico,p.indicaciones,p.notas,p.texto].join(' ').toLowerCase().includes(q)).sort((a,b)=>(b.fecha||'9').localeCompare(a.fecha||'9')||(b.creado||0)-(a.creado||0));
  $('#docs').innerHTML=l.map(docHTML).join('')||`<p class="empty">${q?'Nada coincide.':'Aún no has guardado ningún parte.'}</p>`;
  for(const im of document.querySelectorAll('#docs img[data-src]'))url(im.dataset.src).then(u=>{im.src=u})}
function renderPend(){const all=[];
  for(const c of citas)(c.pruebas||[]).forEach((p,i)=>all.push({p,i,src:'citas',id:c.id,de:(c.especialidad||'Cita')+' · '+flarga(c.fecha)}));
  for(const d of partes)(d.pruebas||[]).forEach((p,i)=>all.push({p,i,src:'partes',id:d.id,de:(d.titulo||d.nombre)+(d.fecha?' · '+flarga(d.fecha):'')}));
  for(const s of sueltos)all.push({p:s,i:-1,src:'pendientes',id:s.id,de:'Añadido a mano'});
  all.sort((a,b)=>a.p.hecho-b.p.hecho);
  $('#pend').innerHTML=all.map(x=>`<li><input type="checkbox" data-tg="${x.src}|${esc(x.id)}|${x.i}" ${x.p.hecho?'checked':''} aria-label="Hecho"><div style="flex:1"><div class="${x.p.hecho?'done':''}">${esc(x.p.t)}</div><div class="note">${esc(x.de)}</div></div>${x.src==='pendientes'?`<button class="warn" data-delp="${esc(x.id)}" aria-label="Quitar">✕</button>`:''}</li>`).join('')||'<li class="empty">No tienes nada pendiente.</li>'}

/* ---------- ventanas ---------- */
const ov=$('#ov'),dlg=$('#dlg');
const cerrar=()=>{ov.classList.remove('open');dlg.innerHTML=''};
ov.addEventListener('click',e=>{if(e.target===ov)cerrar()});addEventListener('keydown',e=>{if(e.key==='Escape')cerrar()});
const val=id=>dlg.querySelector('#'+id).value.trim();
const mergeP=(txt,old)=>{const o=old||[];return lines(txt).map(t=>({t,hecho:!!(o.find(x=>x.t===t)||{}).hecho}))};
const espList=()=>[...new Set([...citas,...partes].map(x=>x.especialidad).filter(Boolean))].map(e=>`<option value="${esc(e)}">`).join('');
const dosClics=(btn,fn)=>{btn.onclick=()=>{if(!btn.dataset.s){btn.dataset.s=1;btn.textContent='¿Seguro? Pulsa otra vez';return}fn()}};
function citaForm(c={}){const nueva=!c.id;
  dlg.innerHTML=`<h2>${nueva?'Nueva cita':'Cita de '+esc(c.especialidad||'')}</h2><form id="f">
  <div class="g2"><div><label for="fecha">Fecha</label><input type="date" id="fecha" required value="${esc(c.fecha||'')}"></div><div><label for="hora">Hora</label><input type="time" id="hora" value="${esc(c.hora||'')}"></div></div>
  <label for="esp">Especialidad</label><input id="esp" list="esps" value="${esc(c.especialidad||'')}" placeholder="Cardiología, Traumatología…"><datalist id="esps">${espList()}</datalist>
  <div class="g2"><div><label for="med">Médico</label><input id="med" value="${esc(c.medico||'')}"></div><div><label for="cen">Centro</label><input id="cen" value="${esc(c.centro||'')}"></div></div>
  <label for="mot">¿Por qué voy?</label><textarea id="mot">${esc(c.motivo||'')}</textarea>
  <label for="res">¿Qué me dijeron?</label><textarea id="res" placeholder="Diagnóstico, explicación…">${esc(c.resultado||'')}</textarea>
  <label for="ind">Indicaciones y tratamiento</label><textarea id="ind">${esc(c.indicaciones||'')}</textarea>
  <label for="pru">Pruebas o gestiones pendientes <span class="note">(una por línea)</span></label><textarea id="pru">${esc((c.pruebas||[]).map(p=>p.t).join('\n'))}</textarea>
  <div class="row"><button class="pri" style="flex:1">Guardar</button><button type="button" id="cx">Cancelar</button></div>
  ${nueva?'':'<button type="button" class="warn" id="del" style="width:100%;margin-top:10px">Borrar cita</button>'}</form>`;
  ov.classList.add('open');dlg.querySelector('#cx').onclick=cerrar;
  const del=dlg.querySelector('#del');if(del)dosClics(del,async()=>{await borrar('citas',c.id);cerrar();say('Cita borrada.')});
  dlg.querySelector('#f').onsubmit=async e=>{e.preventDefault();
    await guardar('citas',{...c,id:c.id||uid(),fecha:val('fecha'),hora:val('hora'),especialidad:val('esp'),medico:val('med'),centro:val('cen'),motivo:val('mot'),resultado:val('res'),indicaciones:val('ind'),pruebas:mergeP(val('pru'),c.pruebas),creado:c.creado||Date.now()});
    persistir();cerrar();say('Cita guardada.')}}
function docForm(p){
  const opts=[...citas].sort((a,b)=>(b.fecha||'').localeCompare(a.fecha||'')).map(c=>`<option value="${esc(c.id)}" ${c.id===p.citaId?'selected':''}>${esc(flarga(c.fecha))} · ${esc(c.especialidad||'Cita')}</option>`).join('');
  dlg.innerHTML=`<h2>Datos del parte</h2><form id="f">
  <label for="tipo">Tipo</label><select id="tipo">${Object.entries(TIPOS).map(([k,v])=>`<option value="${k}" ${tipoDe(p)===k?'selected':''}>${v}</option>`).join('')}</select>
  <label for="tit">Título</label><input id="tit" value="${esc(p.titulo||'')}" placeholder="Informe de consulta, analítica, receta…">
  <div class="g2"><div><label for="fecha">Fecha</label><input type="date" id="fecha" value="${esc(p.fecha||'')}"></div><div><label for="esp">Especialidad</label><input id="esp" list="esps" value="${esc(p.especialidad||'')}"><datalist id="esps">${espList()}</datalist></div></div>
  <div class="g2"><div><label for="med">Médico</label><input id="med" value="${esc(p.medico||'')}"></div><div><label for="cen">Centro</label><input id="cen" value="${esc(p.centro||'')}"></div></div>
  <label for="dia">Diagnóstico</label><textarea id="dia">${esc(p.diagnostico||'')}</textarea>
  <label for="ind">Indicaciones y tratamiento</label><textarea id="ind">${esc(p.indicaciones||'')}</textarea>
  <label for="pru">Pruebas o gestiones pendientes <span class="note">(una por línea)</span></label><textarea id="pru">${esc((p.pruebas||[]).map(x=>x.t).join('\n'))}</textarea>
  <label for="not">Mis notas</label><textarea id="not">${esc(p.notas||'')}</textarea>
  <label for="cit">Cita a la que corresponde</label><select id="cit"><option value="">Ninguna</option><option value="__new">Crear una cita con estos datos</option>${opts}</select>
  ${p.texto?`<details><summary>Ver el texto leído del parte</summary><pre>${esc(p.texto)}</pre></details>`:''}
  <div class="row"><button class="pri" style="flex:1">Guardar</button><button type="button" id="cx">Cancelar</button></div>
  <button type="button" class="warn" id="del" style="width:100%;margin-top:10px">Borrar parte</button></form>`;
  ov.classList.add('open');dlg.querySelector('#cx').onclick=cerrar;
  dosClics(dlg.querySelector('#del'),async()=>{for(const a of p.paginas||[]){await quitar('archivos',a).catch(()=>{});if(urls.get(a))URL.revokeObjectURL(urls.get(a));urls.delete(a)}await borrar('partes',p.id);cerrar();say('Parte borrado.')});
  dlg.querySelector('#f').onsubmit=async e=>{e.preventDefault();let cid=val('cit');
    const d={...p,tipo:val('tipo'),tipoManual:true,titulo:val('tit'),fecha:val('fecha'),especialidad:val('esp'),medico:val('med'),centro:val('cen'),diagnostico:val('dia'),indicaciones:val('ind'),notas:val('not'),pruebas:mergeP(val('pru'),p.pruebas),revisar:false};
    if(cid==='__new'){cid=uid();await guardar('citas',{id:cid,fecha:d.fecha,hora:'',especialidad:d.especialidad,medico:d.medico,centro:d.centro,motivo:'',resultado:d.diagnostico,indicaciones:d.indicaciones,pruebas:[],creado:Date.now()})}
    d.citaId=cid||null;await guardar('partes',d);cerrar();say('Guardado.')}}
async function ver(id){const p=partes.find(x=>x.id===id);if(!p)return;
  if(/pdf/.test(p.mime||'')){const u=await url(p.paginas[0]);dlg.innerHTML=`<h2>${esc(p.titulo||p.nombre)}</h2><div class="row"><a class="btn pri" href="${u}" target="_blank" rel="noopener">Abrir el PDF</a><button data-editdoc="${esc(p.id)}">Editar datos</button><button id="cx">Cerrar</button></div>`}
  else{const us=await Promise.all(p.paginas.map(url));dlg.innerHTML=`<h2>${esc(p.titulo||p.nombre)}</h2><p class="meta">${esc(p.fecha?flarga(p.fecha):'')}</p><div class="viewer">${us.map(u=>`<img src="${u}" alt="">`).join('')}</div><div class="row"><button data-editdoc="${esc(p.id)}">Editar datos</button><button id="cx">Cerrar</button></div>`}
  ov.classList.add('open');dlg.querySelector('#cx').onclick=cerrar}

/* ---------- fotos y lectura ---------- */
async function aJpeg(f){let im;
  try{im=await createImageBitmap(f,{imageOrientation:'from-image'})}catch(e){im=await new Promise((res,rej)=>{const i=new Image();i.onload=()=>res(i);i.onerror=()=>rej(e);i.src=URL.createObjectURL(f)})}
  const w=im.width||im.naturalWidth,h=im.height||im.naturalHeight,k=Math.min(1,2200/Math.max(w,h));const cv=document.createElement('canvas');cv.width=Math.round(w*k);cv.height=Math.round(h*k);
  cv.getContext('2d').drawImage(im,0,0,cv.width,cv.height);return new Promise((r,j)=>cv.toBlob(b=>b?r(b):j(new Error('blob')),'image/jpeg',.85))}
async function crearParte(blobs,nombre,mime,extra={}){const pags=[];
  for(const b of blobs){const id=uid();await poner('archivos',{id,blob:b});pags.push(id)}
  const p={id:uid(),nombre,mime,titulo:nombre,paginas:pags,fecha:'',pruebas:[],creado:Date.now(),...extra};await guardar('partes',p);persistir();return p.id}
async function leer(id){const p=partes.find(x=>x.id===id);if(!p||leyendo.has(id))return;
  if(!window.OCR||!window.Tesseract){say('El lector aún se está cargando. Prueba en unos segundos.');return}
  leyendo.set(id,-1);renderDocs();let ult=0;
  try{const blobs=await Promise.all(p.paginas.map(leerArchivo));
    const r=await OCR.leer(blobs,x=>{leyendo.set(id,x);if(Date.now()-ult>400){ult=Date.now();renderDocs()}});
    const a=OCR.analizar(r.texto);const q=partes.find(x=>x.id===id)||p;
    const cita=a.fecha&&citas.find(c=>c.fecha===a.fecha);
    const keep=(n,v)=>q[n]&&!q.revisar&&q.texto?q[n]:(v||q[n]||''); // si ya lo editaste a mano, no se pisa
    const d={...q,texto:r.texto,titulo:keep('titulo',q.tipoManual&&q.tipo==='justificante'?'Justificante'+((a.especialidad||q.especialidad)?' de '+(a.especialidad||q.especialidad):''):(a.titulo||q.titulo)),fecha:keep('fecha',a.fecha),especialidad:keep('especialidad',a.especialidad),medico:keep('medico',a.medico),centro:keep('centro',a.centro),
      diagnostico:keep('diagnostico',a.diagnostico),indicaciones:keep('indicaciones',a.indicaciones),pruebas:q.pruebas&&q.pruebas.length?q.pruebas:mergeP(a.pruebas.join('\n'),[]),
      tipo:q.tipoManual?q.tipo:(a.tipo||q.tipo),citaId:q.citaId||(cita?cita.id:null),sugerida:a.proxima&&!citas.some(c=>c.fecha===a.proxima.fecha)?a.proxima:null,revisar:true};
    d.error='';leyendo.delete(id);await guardar('partes',d);
    say(r.texto.trim().length<30?'Casi no se ha podido leer texto. Prueba con una foto más nítida y con buena luz.':r.conf<55?'Parte guardado. La foto se lee regular: revisa los datos.':'Parte leído y guardado. Revisa que los datos estén bien.',6000)}
  catch(e){console.error(e);leyendo.delete(id);const q=partes.find(x=>x.id===id);if(q)await guardar('partes',{...q,error:String(e&&(e.message||e)).slice(0,160)}).catch(()=>{});renderDocs();say('No se pudo leer el parte. Está guardado: puedes rellenar los datos a mano.',6000)}}
async function subir(files){const ids=[];
  for(const f of files){const pdf=/pdf$/.test(f.type)||/\.pdf$/i.test(f.name);
    try{ids.push(await crearParte([pdf?f:await aJpeg(f)],f.name.replace(/\.[^.]+$/,''),pdf?'application/pdf':'image/jpeg'))}catch(e){say(f.name+': no se pudo abrir. Prueba con «Hacer foto».',6000)}}
  for(const id of ids)await leer(id)}
let bandeja=[];
async function guardaBandeja(){try{const ks=await new Promise(r=>{const q=idb.transaction('archivos').objectStore('archivos').getAllKeys();q.onsuccess=()=>r(q.result)});
  for(const k of ks)if(String(k).startsWith('tray-'))await quitar('archivos',k);
  for(let i=0;i<bandeja.length;i++)await poner('archivos',{id:'tray-'+i,blob:bandeja[i]})}catch(e){}}
async function recuperaBandeja(){try{const ks=await new Promise(r=>{const q=idb.transaction('archivos').objectStore('archivos').getAllKeys();q.onsuccess=()=>r(q.result)});
  const t=ks.filter(k=>String(k).startsWith('tray-')).sort();if(!t.length)return;bandeja=(await Promise.all(t.map(leerArchivo))).filter(Boolean);pintaBandeja();if(bandeja.length){location.hash='#partes';say('Tenías fotos sin guardar. Pulsa «Guardar y leer».',6000)}}catch(e){}}
function pintaBandeja(){$('#tray').hidden=!bandeja.length;$('#trayn').textContent=bandeja.length===1?'1 página.':bandeja.length+' páginas.';
  for(const im of $('#pages').querySelectorAll('img'))URL.revokeObjectURL(im.src);
  $('#pages').innerHTML=bandeja.map((b,i)=>`<div><img src="${URL.createObjectURL(b)}" alt="Página ${i+1}"><button data-quita="${i}" aria-label="Quitar página ${i+1}">✕</button></div>`).join('')}
async function foto(e){const f=e.target.files[0];e.target.value='';if(!f)return;
  say('Preparando la foto…',0);
  try{bandeja.push(await aJpeg(f));pintaBandeja();await guardaBandeja();$('#tray').scrollIntoView({behavior:'smooth',block:'center'});say('Foto añadida. Pulsa «Guardar y leer».',5000)}
  catch(err){say('No se pudo abrir la foto ('+String(err&&(err.message||err)).slice(0,60)+'). Prueba otra vez.',8000)}}
$('#cam').onchange=foto;$('#cam2').onchange=foto;
$('#pages').onclick=e=>{const b=e.target.closest('[data-quita]');if(b){bandeja.splice(+b.dataset.quita,1);pintaBandeja()}};
$('#descartar').onclick=()=>{bandeja=[];pintaBandeja();guardaBandeja()};
$('#guardar').onclick=async()=>{if(!bandeja.length)return;const d=new Date();
  try{const tb=$('#tipoB').value;const extra=tb?{tipo:tb,tipoManual:true}:{};if(preset){extra.citaId=preset;const c=citas.find(x=>x.id===preset);if(c&&!extra.fecha){extra.fecha=c.fecha;extra.especialidad=c.especialidad}}
  const id=await crearParte(bandeja,(tb==='justificante'?'Justificante del ':'Parte del ')+d.toLocaleDateString('es-ES',{day:'numeric',month:'short'})+' '+pad(d.getHours())+':'+pad(d.getMinutes()),'image/jpeg',extra);bandeja=[];pintaBandeja();guardaBandeja();preset=null;$('#tipoB').value='';leer(id)}
  catch(e){say('No se pudo guardar. ¿Queda espacio en el teléfono?',6000)}};
$('#file').onchange=e=>{subir([...e.target.files]);e.target.value=''};

/* ---------- calendario (.ics) ---------- */
async function compartirArchivo(blob,nombre){const f=new File([blob],nombre,{type:blob.type});
  if(navigator.canShare&&navigator.canShare({files:[f]})){try{await navigator.share({files:[f],title:nombre});return}catch(e){if(e.name==='AbortError')return}}
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=nombre;document.body.append(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},5000)}
function ics(c){const f=(c.fecha||'').replace(/-/g,''),h=(c.hora||'09:00').replace(':','')+'00';
  const e=s=>String(s||'').replace(/[\\;,]/g,m=>'\\'+m).replace(/\n/g,'\\n');
  const fin=(()=>{const [H,M]=(c.hora||'09:00').split(':').map(Number);const t=H*60+M+60;return pad(Math.floor(t/60)%24)+pad(t%60)+'00'})();
  return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Carpeta medica//ES','BEGIN:VEVENT','UID:'+c.id+'@carpeta-medica','DTSTAMP:'+new Date().toISOString().replace(/[-:]/g,'').slice(0,15)+'Z',
    c.hora?'DTSTART:'+f+'T'+h:'DTSTART;VALUE=DATE:'+f,c.hora?'DTEND:'+f+'T'+fin:'',
    'SUMMARY:'+e('Cita '+(c.especialidad||'médica')),'LOCATION:'+e(c.centro),'DESCRIPTION:'+e([c.medico,c.motivo&&'Voy por: '+c.motivo].filter(Boolean).join('\n')),
    'BEGIN:VALARM','TRIGGER:-P1D','ACTION:DISPLAY','DESCRIPTION:Mañana tienes cita','END:VALARM','END:VEVENT','END:VCALENDAR'].filter(Boolean).join('\r\n')}

/* ---------- copia de seguridad ---------- */
const b64=b=>new Promise(r=>{const fr=new FileReader();fr.onload=()=>r(fr.result);fr.readAsDataURL(b)});
async function exportar(btn){btn.disabled=true;btn.textContent='Preparando…';
  try{const arch=await todos('archivos');const out={app:'carpeta-medica',version:1,fecha:new Date().toISOString(),citas,partes,pendientes:sueltos,archivos:[]};
    for(const a of arch)out.archivos.push({id:a.id,data:await b64(a.blob)});
    await compartirArchivo(new Blob([JSON.stringify(out)],{type:'application/json'}),'carpeta-medica-'+hoy()+'.json');
    localStorage.setItem('ultimaCopia',hoy())}
  catch(e){say('No se pudo crear la copia.')}btn.disabled=false;btn.textContent='Guardar copia de seguridad'}
async function importar(file){try{const d=JSON.parse(await file.text());if(d.app!=='carpeta-medica')throw 0;
    for(const a of d.archivos||[]){const r=await fetch(a.data);await poner('archivos',{id:a.id,blob:await r.blob()})}
    for(const c of d.citas||[])await poner('citas',c);for(const p of d.partes||[])await poner('partes',p);for(const s of d.pendientes||[])await poner('pendientes',s);
    await cargar();cerrar();say('Copia recuperada: '+(d.citas||[]).length+' citas y '+(d.partes||[]).length+' partes.',6000)}
  catch(e){say('Ese archivo no es una copia de la carpeta médica.',6000)}}
function ajustes(){const u=localStorage.getItem('ultimaCopia');
  dlg.innerHTML=`<h2>Copia de seguridad</h2><p>Todo está guardado solo en este teléfono. Si lo pierdes o lo cambias, necesitarás una copia. Guárdala en tu correo, en iCloud o en Google Drive.</p>
  <p class="note">${u?'Última copia: '+esc(flarga(u)):'Todavía no has hecho ninguna copia.'} Tienes ${citas.length} citas y ${partes.length} partes.</p>
  <button class="big pri" id="exp" style="margin-top:12px">Guardar copia de seguridad</button>
  <label class="btn big" style="margin-top:10px">Recuperar una copia<input type="file" id="imp" accept="application/json,.json" hidden></label>
  <button id="cx" style="width:100%;margin-top:10px">Cerrar</button><p class="note" style="text-align:center;margin-top:12px">Versión 7</p>`;
  ov.classList.add('open');dlg.querySelector('#cx').onclick=cerrar;dlg.querySelector('#exp').onclick=e=>exportar(e.currentTarget);
  dlg.querySelector('#imp').onchange=e=>{const f=e.target.files[0];if(f)importar(f)}}
$('#ajustes').onclick=ajustes;

/* ---------- eventos ---------- */
document.addEventListener('click',async e=>{const t=e.target.closest('button');if(!t)return;const ds=t.dataset;
  if(t.id==='nueva')return citaForm();
  if(ds.edit){const c=citas.find(x=>x.id===ds.edit);if(c)citaForm(c)}
  if(ds.editdoc){const p=partes.find(x=>x.id===ds.editdoc);if(p)docForm(p)}
  if(ds.ver)ver(ds.ver);
  if(ds.read)leer(ds.read);
  if(ds.filtro!==undefined){filtro=ds.filtro;renderDocs()}
  if(ds.just){preset=ds.just;location.hash='#partes';setTimeout(()=>{$('#tipoB').value='justificante';say('Haz la foto del justificante: quedará unido a esa cita.',5000)},50)}
  if(ds.enviar){const p=partes.find(x=>x.id===ds.enviar);if(p){const bl=await Promise.all(p.paginas.map(leerArchivo));const ext=/pdf/.test(p.mime||'')?'pdf':'jpg';
    const fs=bl.map((b,i)=>new File([b],(p.titulo||'documento').replace(/[^\wáéíóúñÁÉÍÓÚÑ -]/g,'')+(bl.length>1?'-'+(i+1):'')+'.'+ext,{type:b.type||p.mime}));
    if(navigator.canShare&&navigator.canShare({files:fs})){try{await navigator.share({files:fs,title:p.titulo||'Documento'})}catch(e){}}else for(const f of fs)await compartirArchivo(f,f.name)}}
  if(ds.ics){const c=citas.find(x=>x.id===ds.ics);if(c)compartirArchivo(new Blob([ics(c)],{type:'text/calendar'}),'cita-'+(c.fecha||'')+'.ics')}
  if(ds.addsug||ds.nosug){const p=partes.find(x=>x.id===(ds.addsug||ds.nosug));if(!p)return;
    if(ds.addsug)await guardar('citas',{id:uid(),...p.sugerida,medico:'',centro:p.centro||'',resultado:'',indicaciones:'',pruebas:[],creado:Date.now()});
    await guardar('partes',{...p,sugerida:null});if(ds.addsug)say('Cita añadida.')}
  if(ds.delp)await borrar('pendientes',ds.delp)});
document.addEventListener('change',async e=>{const fj=e.target.dataset&&e.target.dataset.fj;
  if(fj&&e.target.value){const p=partes.find(x=>x.id===fj);if(p){const c=citas.find(x=>x.fecha===e.target.value);await guardar('partes',{...p,fecha:e.target.value,citaId:p.citaId||(c?c.id:null)});say('Fecha guardada.')}return}const tg=e.target.dataset&&e.target.dataset.tg;if(!tg)return;const [src,id,i]=tg.split('|');
  if(src==='pendientes'){const s=sueltos.find(x=>x.id===id);if(s)await guardar('pendientes',{...s,hecho:e.target.checked});return}
  const arr=src==='citas'?citas:partes;const x=arr.find(y=>y.id===id);if(!x)return;
  await guardar(src,{...x,pruebas:(x.pruebas||[]).map((p,k)=>k===+i?{t:p.t,hecho:e.target.checked}:p)})});
$('#addp').onclick=async()=>{const v=$('#nuevop').value.trim();if(!v)return;await guardar('pendientes',{id:uid(),t:v,hecho:false,creado:Date.now()});$('#nuevop').value=''};
$('#nuevop').onkeydown=e=>{if(e.key==='Enter')$('#addp').click()};
$('#q').oninput=render;$('#q2').oninput=renderDocs;

/* ---------- arranque ---------- */
async function cargar(){[citas,partes,sueltos]=await Promise.all([todos('citas'),todos('partes'),todos('pendientes')]);render()}
(async()=>{try{idb=await abrir();await cargar();recuperaBandeja()}catch(e){$('#next').innerHTML='<div class="b"><p>No se puede guardar en este navegador. Si estás en modo privado, ábrela en modo normal.</p></div>'}})();
if('serviceWorker' in navigator)addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(()=>{}));
}
