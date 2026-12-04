// Lectura de partes en el propio teléfono: OCR con Tesseract (español) y extracción de datos con reglas.
// Nada sale del dispositivo: las librerías y el idioma se cargan desde la propia app.
(function(){
let workerP=null;
function worker(onProg){
  if(!workerP){
    workerP=Tesseract.createWorker('spa',1,{
      workerPath:'worker.min.js',corePath:'.',langPath:'.',gzip:false,
      logger:m=>{if(OCR.onProg&&m.status==='recognizing text')OCR.onProg(m.progress)}
    }).catch(e=>{workerP=null;throw e});
  }
  return workerP;
}
async function mejorar(blob){
  let im;try{im=await createImageBitmap(blob)}catch(e){return blob}
  const W=im.width,Hh=im.height,k=Math.min(2.5,2400/Math.max(W,Hh));const cv=document.createElement('canvas');cv.width=Math.round(W*k);cv.height=Math.round(Hh*k);
  const cx=cv.getContext('2d',{willReadFrequently:true});cx.drawImage(im,0,0,cv.width,cv.height);
  const d=cx.getImageData(0,0,cv.width,cv.height),px=d.data,hist=new Uint32Array(256),n=px.length/4;
  for(let i=0;i<px.length;i+=4){const g=(px[i]*299+px[i+1]*587+px[i+2]*114)/1000|0;px[i]=g;hist[g]++}
  let lo=0,hi=255,acc=0;for(let v=0;v<256;v++){acc+=hist[v];if(acc>n*0.02){lo=v;break}}acc=0;for(let v=255;v>=0;v--){acc+=hist[v];if(acc>n*0.10){hi=v;break}}
  const sc=255/Math.max(30,hi-lo);
  for(let i=0;i<px.length;i+=4){const g=Math.max(0,Math.min(255,(px[i]-lo)*sc));px[i]=px[i+1]=px[i+2]=g}
  cx.putImageData(d,0,0);return await new Promise(r=>cv.toBlob(b=>r(b||blob),'image/png'))}
async function ocrImagen(blob){const w=await worker();const r=await w.recognize(await mejorar(blob));return {texto:r.data.text||'',conf:r.data.confidence||0}}

async function pdfAImagenes(blob,max){
  pdfjsLib.GlobalWorkerOptions.workerSrc='pdf.worker.min.js';
  const pdf=await pdfjsLib.getDocument({data:await blob.arrayBuffer()}).promise;let texto='';const imgs=[];
  for(let i=1;i<=pdf.numPages;i++){const pg=await pdf.getPage(i);
    try{const tc=await pg.getTextContent();let last=null;
      for(const it of tc.items){const y=it.transform[5];if(last!==null&&Math.abs(y-last)>4)texto+='\n';else if(last!==null)texto+=' ';texto+=it.str;last=y}
      texto+='\n'}catch(e){}
    if(i<=max){const v0=pg.getViewport({scale:1}),v=pg.getViewport({scale:Math.min(3,2000/v0.width)});const cv=document.createElement('canvas');cv.width=v.width;cv.height=v.height;
      await pg.render({canvasContext:cv.getContext('2d'),viewport:v}).promise;imgs.push(await new Promise(r=>cv.toBlob(r,'image/png')))}}
  return {texto:texto.trim(),imgs,n:pdf.numPages};
}

// Lee un parte (lista de blobs: fotos o un PDF) y devuelve el texto
async function leer(blobs,progreso){
  let texto='';let conf=[];
  if(blobs.length===1&&/pdf/.test(blobs[0].type)){
    const p=await pdfAImagenes(blobs[0],6);
    if(p.texto.replace(/\s/g,'').length>150)return {texto:p.texto,conf:100};
    blobs=p.imgs;
  }
  for(let i=0;i<blobs.length;i++){
    OCR.onProg=x=>progreso&&progreso((i+x)/blobs.length);
    const r=await ocrImagen(blobs[i]);texto+=(i?'\n\n':'')+r.texto;conf.push(r.conf);
  }
  OCR.onProg=null;
  return {texto,conf:conf.length?conf.reduce((a,b)=>a+b,0)/conf.length:0};
}

// ---------- extracción de datos con reglas ----------
const MESES=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
const pad=n=>String(n).padStart(2,'0');
const ESP=[
 ['Cardiología',/cardiolog/i],['Traumatología',/traumatolog|cirug[íi]a ortop/i],['Dermatología',/dermatolog/i],['Neurología',/neurolog/i],
 ['Neurocirugía',/neurocirug/i],['Oftalmología',/oftalmolog/i],['Otorrinolaringología',/otorrino|\bORL\b/i],['Endocrinología',/endocrin/i],
 ['Aparato Digestivo',/digestivo|gastroenterolog/i],['Neumología',/neumolog/i],['Urología',/urolog/i],['Ginecología',/ginecolog|obstetric/i],
 ['Reumatología',/reumatolog/i],['Medicina Interna',/medicina interna/i],['Atención Primaria',/atenci[óo]n primaria|medicina (familiar|de familia)|centro de salud/i],
 ['Psiquiatría',/psiquiatr/i],['Psicología',/psicolog/i],['Rehabilitación',/rehabilitaci/i],['Fisioterapia',/fisioterap/i],['Oncología',/oncolog/i],
 ['Hematología',/hematolog/i],['Nefrología',/nefrolog/i],['Alergología',/alergolog/i],['Cirugía General',/cirug[íi]a general/i],
 ['Radiología',/radiolog|radiodiagn/i],['Análisis clínicos',/an[áa]lisis cl[íi]nicos|laboratorio|bioqu[íi]mica/i],['Urgencias',/urgencias/i],
 ['Odontología',/odontolog|dentista/i],['Unidad del Dolor',/unidad del dolor/i],['Vascular',/angiolog|cirug[íi]a vascular/i],
 ['Inmunología',/i[nm]{1,2}unolog/i],['Pediatría',/pediatr/i],['Geriatría',/geriatr/i],['Enfermedades Infecciosas',/infecciosas|infectolog/i],
 ['Medicina Nuclear',/medicina nuclear/i],['Cirugía Plástica',/cirug[íi]a pl[áa]stica/i],['Cirugía Maxilofacial',/maxilofacial/i],
 ['Cirugía Torácica',/cirug[íi]a tor[áa]cica/i],['Cirugía Cardíaca',/cirug[íi]a card[íi]aca|cardiovascular/i],['Anestesia',/anestesi/i],
 ['Hepatología',/hepatolog/i],['Nutrición',/nutrici[óo]n|diet[ée]tica/i],['Logopedia',/logoped/i],['Podología',/podolog/i],
 ['Salud Mental',/salud mental/i],['Genética',/gen[ée]tica/i],['Medicina Preventiva',/medicina preventiva/i],['Medicina del Deporte',/medicina (del|de la actividad f[íi]sica y el) deporte/i],
 ['Medicina del Trabajo',/medicina del trabajo|salud laboral/i],['Enfermería',/enfermer[íi]a/i],['Matrona',/matrona/i],['Oncología Radioterápica',/radioterap/i],
 ['Unidad del Sueño',/unidad del sue[ñn]o/i],['Endoscopias',/unidad de endoscopia/i]
];
const PRUEBAS=/(anal[íi]tica|an[áa]lisis de (sangre|orina)|hemograma|bioqu[íi]mica|resonancia|\bRMN?\b|\bTAC\b|\bTC\b|esc[áa]ner|ecograf[íi]a|\beco\b|radiograf[íi]a|\bRx\b|electrocardiograma|\bECG\b|ecocardiograma|holter|ergometr[íi]a|prueba de esfuerzo|colonoscopia|gastroscopia|endoscopia|biopsia|mamograf[íi]a|densitometr[íi]a|espirometr[íi]a|citolog[íi]a|electromiograf[íi]a|\bEMG\b|gammagraf[íi]a|audiometr[íi]a|campimetr[íi]a|interconsulta|derivaci[óo]n|volante)/i;
const PIDE=/(solicit|se pide|pedir|pendiente|realizar|programa|se cita|citar|derivo|se deriva|interconsulta|control con|revisi[óo]n con|aportar|traer)/i;
const H={
 diagnostico:/^\s*(diagn[óo]sticos?( principal| de presunci[óo]n| definitivo)?|juicio cl[íi]nico|impresi[óo]n diagn[óo]stica|orientaci[óo]n diagn[óo]stica|j\.\s?c\.)\s*:?\s*/i,
 indicaciones:/^\s*(tratamiento( recomendado| actual)?|plan( terap[ée]utico| de actuaci[óo]n)?|recomendaciones|indicaciones|pauta|actitud|conducta a seguir)\s*:?\s*/i,
 motivo:/^\s*motivo( de (la )?(consulta|ingreso|derivaci[óo]n|solicitud|petici[óo]n))?\s*:\s*/i,
 peticiones:/^\s*(peticiones|pruebas solicitadas|determinaciones|estudios solicitados)\s*:?\s*/i,
 otro:/^\s*(antecedentes|exploraci[óo]n|anamnesis|enfermedad actual|pruebas complementarias|evoluci[óo]n|historia|datos del paciente|resultados?|tubos|observaciones|prioridad|centro peticionario|unidad|m[ée]dico|[áa]mbito|fecha|hora|citar|firma)\b/i
};

function fechas(t){const out=[];let m;
  const r1=/\b(\d{1,2})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{4}|\d{2})\b/g;
  while(m=r1.exec(t)){let d=+m[1],mo=+m[2],y=+m[3];if(y<100)y+=2000;if(mo>=1&&mo<=12&&d>=1&&d<=31&&y>1900&&y<2100)out.push({f:`${y}-${pad(mo)}-${pad(d)}`,i:m.index,len:m[0].length})}
  const AB=['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
  const r2=new RegExp('\\b(\\d{1,2})[\\s\\-./]*(?:de[\\s]+)?('+MESES.join('|')+'|(?:ene|feb|mar|abr|may|jun|jul|ago|sept?|set|oct|nov|dic)(?![a-záéíóúñ]))\\.?(?:[\\s\\-./,]*(?:de(?:l)?\\s+)?(\\d{4}|\\d{2})(?!\\d))?','gi');
  const hy=hoy();
  while(m=r2.exec(t)){const mm=m[2].toLowerCase();let mo=MESES.indexOf(mm)+1;if(!mo)mo=AB.indexOf(mm.slice(0,3)==='set'?'sep':mm.slice(0,3))+1;const d=+m[1];if(!mo||d<1||d>31)continue;
    let y=m[3]?+m[3]:0;if(y&&y<100)y+=2000;
    if(!y){y=+hy.slice(0,4);const f0=`${y}-${pad(mo)}-${pad(d)}`;const dias=(new Date(y,mo-1,d)-new Date())/864e5;if(dias<-60)y++}
    out.push({f:`${y}-${pad(mo)}-${pad(d)}`,i:m.index,len:m[0].length,sinAno:!m[3]})}
  return out.map(x=>({...x,ctx:t.slice(Math.max(0,x.i-70),x.i+x.len+40).toLowerCase(),after:t.slice(x.i+x.len,x.i+x.len+40)}));
}
function norm(x){return String(x).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/1/g,'i').replace(/0/g,'o').replace(/\|/g,'l')}
function lev(a,b){const m=a.length,n=b.length;let p=Array.from({length:n+1},(_,j)=>j);for(let i=1;i<=m;i++){const c=[i];for(let j=1;j<=n;j++)c[j]=Math.min(p[j]+1,c[j-1]+1,p[j-1]+(a[i-1]===b[j-1]?0:1));p=c}return p[n]}
function hoy(){const d=new Date();return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())}

function analizar(texto){
  const t=texto.replace(/[ \t]+/g,' ');const h=hoy();const r={titulo:'',fecha:'',especialidad:'',medico:'',centro:'',diagnostico:'',indicaciones:'',motivo:'',pruebas:[],proxima:null};
  // fechas
  const fs=fechas(t).filter(x=>!/nacim|nac\.|f\.\s?nac|edad|naci[óo]|hospital|universitario|calle|c\/|avda|avenida|plaza|centro de salud/i.test(t.slice(Math.max(0,x.i-28),x.i)));
  const pasadas=fs.filter(x=>x.f<=h&&!x.sinAno).sort((a,b)=>b.f.localeCompare(a.f));
  const conFecha=pasadas.find(x=>/fecha|consulta|informe|alta|visita/.test(x.ctx));
  r.fecha=(conFecha||pasadas[0]||{}).f||'';
  const cap=fs.find(x=>/(citar|pedir cita|cita)\s+a\s+partir\s+del?\s*:?\s*$/i.test(t.slice(Math.max(0,x.i-30),x.i)));
  if(cap)r.citarDesde=cap.f;
  const fut=fs.filter(x=>x.f>h&&x!==cap);
  const prox=fut.find(x=>/cita|revisi|control|pr[óo]xim|consulta|volver|acudir|seguimiento|d[íi]a/.test(x.ctx))||fut[0];
  if(prox){const HR=/\b([01]?\d|2[0-3])\s*[:.h]\s*([0-5]\d)\b/;const hm=HR.exec(prox.after)||HR.exec(t.slice(prox.i,prox.i+80));
    const h1=!hm&&/a las\s+([01]?\d|2[0-3])\b/i.exec(t.slice(prox.i,prox.i+160));
    r.proxima={fecha:prox.f,hora:hm?pad(hm[1])+':'+hm[2]:h1?pad(h1[1])+':00':'',especialidad:'',motivo:''}}
  if(!r.fecha&&prox&&/citaci|cita previa|\bcita\s*:|le recordamos|ha sido citad|tiene (usted )?(una )?cita|fecha de (la )?cita/i.test(t))r.fecha=prox.f;
  // especialidad: la más mencionada
  // 1º: campos con etiqueta (Unidad peticionaria, Servicio solicitante, Especialidad, Agenda…)
  let best=null,bn=0;
  const LAB=/(unidad|servicio|secci[óo]n)\s*(petic\w*|pet[il1]c\w*|solicit\w*|de petici[óo]n|responsable)\s*[:;.,]?|(especialidad|agenda|prestaci[óo]n|servicio|unidad)\s*:/i;
  const ls0=t.split('\n');
  for(let i=0;i<ls0.length&&!best;i++){const m=LAB.exec(ls0[i]);if(!m)continue;
    let v=ls0[i].slice(m.index+m[0].length).replace(/^[\s:.\-]+/,'').trim();if(v.length<3&&ls0[i+1])v=ls0[i+1].trim();if(!v)continue;
    const vn=norm(v);for(const [n,re] of ESP)if(re.test(v)||re.test(vn)){best=n;break}
    if(!best){const ws=norm(v).toLowerCase().match(/[a-z]{6,}/g)||[];let bd=3;
      for(const [n] of ESP){const nn=norm(n).toLowerCase().split(' ')[0];for(const w of ws){const d=lev(w,nn);if(d<bd&&d<=Math.floor(nn.length/5)){bd=d;best=n}}}}
    if(!best&&/^(petic|pet[il1]c|solicit|destino|responsable|especialidad|agenda|prestaci)/i.test(m[0].replace(/^(unidad|servicio|secci[óo]n)\s+/i,''))){const w=v.split(/\s{2,}|[|;]/)[0].replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ ]/g,'').trim().toLowerCase();if(w.length>3)best=w.charAt(0).toUpperCase()+w.slice(1,40)}}
  const tn=norm(t);
  if(!best)for(const [n,re] of ESP){const c=Math.max((t.match(new RegExp(re.source,'gi'))||[]).length,(tn.match(new RegExp(re.source,'gi'))||[]).length);if(c>bn){bn=c;best=n}}
  if(!best){const sm=/(?:servicio|consulta|unidad|departamento|secci[óo]n)\s+de\s+([A-ZÁÉÍÓÚÑa-záéíóúñ][a-záéíóúñA-ZÁÉÍÓÚÑ]{4,}(?:[ \t]+[A-ZÁÉÍÓÚÑa-záéíóúñ]{3,})?)/i.exec(t);if(sm){const w=sm[1].trim().toLowerCase();best=w.charAt(0).toUpperCase()+w.slice(1)}}
  r.especialidad=best||'';if(r.proxima)r.proxima.especialidad=r.especialidad;
  // médico
  const md=/\b(Dra?\.|Dr\b|Doctora?)[ \t]*\.?[ \t]*((?:[A-ZÁÉÍÓÚÑ][A-Za-zÁÉÍÓÚÑáéíóúñ]+\.?[ \t]?){1,4})/.exec(t);
  const mp=/m[ée]dic[oa]\s*(peticionari[oa]|solicitante|responsable|que solicita)?\s*:\s*([^\n]{4,60})/i.exec(t);
  if(mp&&!md){let n=mp[2].replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ, .]/g,'').trim();if(n.includes(',')){const [ap,no]=n.split(',');n=(no.trim()+' '+ap.trim()).trim()}r.medico=('Dr/a. '+n).slice(0,60)}
  if(md)r.medico=(md[1].replace(/octor(a?)/,'r$1').replace(/^D(ra?)$/,'D$1.')+' '+md[2].trim()).replace(/\s+/g,' ').slice(0,60);
  // centro
  const lns=t.split('\n').map(s=>s.trim()).filter(Boolean);
  const cen=lns.find(l=>/(hospital|centro de salud|\bc\.\s?s\.|cl[íi]nica|ambulatorio|centro de especialidades|policl[íi]nica|centro m[ée]dico)/i.test(l));
  if(cen){const mi=/(hospital|centro de salud|\bc\.\s?s\.|cl[íi]nica|ambulatorio|centro de especialidades|policl[íi]nica|centro m[ée]dico)/i.exec(cen);let c=cen.slice(mi.index).replace(/[|\[\]]/g,'').trim();
    if(/(universitario|general|hospital)$/i.test(c)){const nx=lns[lns.indexOf(cen)+1]||'';const runs=nx.match(/[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+(?: (?:de |del |la |y )?[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+)+/g)||[];const best2=runs.sort((a,b)=>b.length-a.length)[0];if(best2)c+=' '+best2}
    r.centro=c.slice(0,80)}
  // secciones
  let sec=null;const S={diagnostico:[],indicaciones:[],motivo:[],peticiones:[]};
  const limpio=l=>{const le=(l.match(/[A-Za-zÁÉÍÓÚÑáéíóúñ]/g)||[]).length;return le>=4&&le/l.length>0.6};
  for(const l of lns){let hit=false;
    for(const k of ['diagnostico','indicaciones','motivo','peticiones']){const m=H[k].exec(l);if(m){sec=k;hit=true;const rest=l.slice(m[0].length).trim();if(rest)S[k].push(rest);break}}
    if(hit)continue;if(H.otro.test(l)){sec=null;continue}
    if(sec&&limpio(l)&&S[sec].join(' ').length<600)S[sec].push(l.replace(/^[^A-Za-zÁÉÍÓÚÑáéíóúñ(]*(?:[A-Z]{1,2}\s+)?(?=[A-ZÁÉÍÓÚÑ][a-záéíóúñ(])/,'').replace(/[\s|—\-_]+[A-Za-zÁÍ]?[\s|—]*$/,'').trim())}
  r.diagnostico=S.diagnostico.join(' ').slice(0,500);r.indicaciones=S.indicaciones.join('\n').slice(0,600);r.motivo=S.motivo.join(' ').slice(0,300);
  if(!r.diagnostico&&r.motivo)r.diagnostico=r.motivo;
  const ayunas=/ayunas/i.test(t);
  const LABT=/(hep[áa]tico|lip[íi]dico|b[áa]sico|linfocitos|hemograma|\big[gam]\b|inmunoglob|complemento|prote[íi]na c|sedimentaci|inmunol[óo]gica|glucosa|colesterol|vitamina|ferritina|hierro|\btsh\b|tiroid|orina|coagulaci|perfil|serolog|hemoglobina|creatinina|[áa]cido [úu]rico|anticuerpos|marcadores|psa\b|transaminasas)/i;
  if(!S.peticiones.length)for(const l of lns)if(LABT.test(l)&&!/^(fecha|motivo|unidad|servicio)/i.test(l)&&!S.motivo.includes(l)&&!S.diagnostico.includes(l)){const le=(l.match(/[A-Za-zÁÉÍÓÚÑáéíóúñ]/g)||[]).length;if(le>=4)S.peticiones.push(l.replace(/^[^A-Za-zÁÉÍÓÚÑáéíóúñ(]*(?:[A-Z]{1,2}\s+)?(?=[A-ZÁÉÍÓÚÑ][a-záéíóúñ(])/,'').replace(/[\s|—\-_,]+[A-Za-zÁÍ]?[\s|—\[\]io]*$/,'').trim())}
  if(S.peticiones.length){const ps=S.peticiones.filter(x=>!/citaci|extracci/i.test(x));r.indicaciones=(r.indicaciones?r.indicaciones+'\n':'')+'Pruebas pedidas'+(ayunas?' (en ayunas)':'')+': '+ps.join('; ')}
  const esAnalitica=/laborator|extracci[óo]n|anal[íi]tica|hemograma/i.test(t);
  if(r.citarDesde){const d=new Date(r.citarDesde+'T12:00');r.pruebas.push(`Pedir cita para ${esAnalitica?'la analítica':'la prueba'}${ayunas?' (en ayunas)':''} a partir del ${d.toLocaleDateString('es-ES',{day:'numeric',month:'long',year:'numeric'})}`)}
  else if(S.peticiones.length&&esAnalitica)r.pruebas.push('Pedir cita y hacer la analítica'+(ayunas?' en ayunas':''));
  if(r.proxima)r.proxima.motivo=r.motivo?('Revisión: '+r.motivo).slice(0,120):'Revisión';
  // pruebas pendientes
  const cand=[...S.indicaciones,...lns.filter(l=>PIDE.test(l))];const vistos=new Set();
  for(const l of cand){if(!PRUEBAS.test(l))continue;const s=l.replace(/^[-•*·\d.)\s]+/,'').slice(0,140);const k=s.toLowerCase();if(!vistos.has(k)&&s.length>3){vistos.add(k);r.pruebas.push(s)}if(r.pruebas.length>=8)break}
  // tipo de documento
  const tipos=[['Solicitud de analítica',/solicitud de asistencia a laborator|solicitud de an[áa]lisis|petici[óo]n de (an[áa]lisis|anal[íi]tica|laboratorio)|unidad receptora:?\s*laborator/i],['Justificante',/justificante|certifica que|hace constar|ha (asistido|acudido|sido atendid)|asistencia a (la )?(consulta|cita)|ha permanecido/i],['Informe de alta',/informe de alta|alta hospitalaria/i],['Resultados de análisis',/resultados? de (laboratorio|an[áa]lisis)|hemograma|bioqu[íi]mica/i],['Informe de radiología',/informe radiol|t[ée]cnica:|hallazgos:/i],
    ['Receta',/receta|prescripci[óo]n/i],['Citación',/citaci[óo]n|cita previa|\bcita\s*:|le recordamos su cita/i],['Volante',/volante|hoja de derivaci[óo]n|interconsulta/i],['Informe de consulta',/informe|consulta/i]];
  const tp=tipos.find(x=>x[1].test(t));r.tipo=!tp?'otro':tp[0]==='Justificante'?'justificante':tp[0]==='Citación'?'citacion':tp[0]==='Receta'?'receta':/análisis|analítica|radiología/.test(tp[0])?'analisis':'informe';r.titulo=(tp?tp[0]:'Documento')+(r.especialidad&&r.especialidad!=='Análisis clínicos'?' de '+r.especialidad:'');
  return r;
}
window.OCR={leer,analizar,mejorar,onProg:null,_fechas:fechas};
})();
