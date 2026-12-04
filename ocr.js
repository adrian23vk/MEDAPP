// Lectura de partes en el propio teléfono: OCR con Tesseract (español) y extracción de datos con reglas.
// Nada sale del dispositivo: las librerías y el idioma se cargan desde la propia app.
(function(){
let workerP=null;
function worker(onProg){
  if(!workerP){
    workerP=Tesseract.createWorker('spa',1,{
      workerPath:'vendor/worker.min.js',corePath:'vendor/core',langPath:'vendor/lang',gzip:true,
      logger:m=>{if(OCR.onProg&&m.status==='recognizing text')OCR.onProg(m.progress)}
    }).catch(e=>{workerP=null;throw e});
  }
  return workerP;
}
async function ocrImagen(blob){const w=await worker();const r=await w.recognize(blob);return {texto:r.data.text||'',conf:r.data.confidence||0}}

async function pdfAImagenes(blob,max){
  pdfjsLib.GlobalWorkerOptions.workerSrc='vendor/pdf.worker.min.js';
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
 ['Odontología',/odontolog|dentista/i],['Unidad del Dolor',/unidad del dolor/i],['Vascular',/angiolog|cirug[íi]a vascular/i]
];
const PRUEBAS=/(anal[íi]tica|an[áa]lisis de (sangre|orina)|hemograma|bioqu[íi]mica|resonancia|\bRMN?\b|\bTAC\b|\bTC\b|esc[áa]ner|ecograf[íi]a|\beco\b|radiograf[íi]a|\bRx\b|electrocardiograma|\bECG\b|ecocardiograma|holter|ergometr[íi]a|prueba de esfuerzo|colonoscopia|gastroscopia|endoscopia|biopsia|mamograf[íi]a|densitometr[íi]a|espirometr[íi]a|citolog[íi]a|electromiograf[íi]a|\bEMG\b|gammagraf[íi]a|audiometr[íi]a|campimetr[íi]a|interconsulta|derivaci[óo]n|volante)/i;
const PIDE=/(solicit|se pide|pedir|pendiente|realizar|programa|se cita|citar|derivo|se deriva|interconsulta|control con|revisi[óo]n con|aportar|traer)/i;
const H={
 diagnostico:/^\s*(diagn[óo]sticos?( principal| de presunci[óo]n| definitivo)?|juicio cl[íi]nico|impresi[óo]n diagn[óo]stica|orientaci[óo]n diagn[óo]stica|j\.\s?c\.)\s*:?\s*/i,
 indicaciones:/^\s*(tratamiento( recomendado| actual)?|plan( terap[ée]utico| de actuaci[óo]n)?|recomendaciones|indicaciones|pauta|actitud|conducta a seguir)\s*:?\s*/i,
 motivo:/^\s*motivo( de (la )?(consulta|ingreso|derivaci[óo]n))?\s*:\s*/i,
 otro:/^\s*(antecedentes|exploraci[óo]n|anamnesis|enfermedad actual|pruebas complementarias|evoluci[óo]n|historia|datos del paciente|resultados?)\b/i
};

function fechas(t){const out=[];let m;
  const r1=/\b(\d{1,2})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{4}|\d{2})\b/g;
  while(m=r1.exec(t)){let d=+m[1],mo=+m[2],y=+m[3];if(y<100)y+=2000;if(mo>=1&&mo<=12&&d>=1&&d<=31&&y>1900&&y<2100)out.push({f:`${y}-${pad(mo)}-${pad(d)}`,i:m.index,len:m[0].length})}
  const r2=new RegExp('\\b(\\d{1,2})\\s+de\\s+('+MESES.join('|')+')\\s+(?:de(?:l)?\\s+)?(\\d{4})\\b','gi');
  while(m=r2.exec(t)){const mo=MESES.indexOf(m[2].toLowerCase())+1;out.push({f:`${m[3]}-${pad(mo)}-${pad(+m[1])}`,i:m.index,len:m[0].length})}
  return out.map(x=>({...x,ctx:t.slice(Math.max(0,x.i-70),x.i+x.len+40).toLowerCase(),after:t.slice(x.i+x.len,x.i+x.len+40)}));
}
function hoy(){const d=new Date();return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())}

function analizar(texto){
  const t=texto.replace(/[ \t]+/g,' ');const h=hoy();const r={titulo:'',fecha:'',especialidad:'',medico:'',centro:'',diagnostico:'',indicaciones:'',motivo:'',pruebas:[],proxima:null};
  // fechas
  const fs=fechas(t).filter(x=>!/nacim|nac\.|f\.\s?nac|edad|naci[óo]/i.test(t.slice(Math.max(0,x.i-28),x.i)));
  const pasadas=fs.filter(x=>x.f<=h).sort((a,b)=>b.f.localeCompare(a.f));
  const conFecha=pasadas.find(x=>/fecha|consulta|informe|alta|visita/.test(x.ctx));
  r.fecha=(conFecha||pasadas[0]||{}).f||'';
  const fut=fs.filter(x=>x.f>h);
  const prox=fut.find(x=>/cita|revisi|control|pr[óo]xim|consulta|volver|acudir|seguimiento|d[íi]a/.test(x.ctx))||fut[0];
  if(prox){const hm=/\b([01]?\d|2[0-3])\s*[:h]\s*([0-5]\d)\b/.exec(prox.after)||/\b([01]?\d|2[0-3])\s*[:h]\s*([0-5]\d)\b/.exec(prox.ctx);
    r.proxima={fecha:prox.f,hora:hm?pad(hm[1])+':'+hm[2]:'',especialidad:'',motivo:''}}
  // especialidad: la más mencionada
  let best=null,bn=0;for(const [n,re] of ESP){const c=(t.match(new RegExp(re.source,'gi'))||[]).length;if(c>bn){bn=c;best=n}}
  r.especialidad=best||'';if(r.proxima)r.proxima.especialidad=r.especialidad;
  // médico
  const md=/\b(Dra?\.|Dr\b|Doctora?)[ \t]*\.?[ \t]*((?:[A-ZÁÉÍÓÚÑ][A-Za-zÁÉÍÓÚÑáéíóúñ]+\.?[ \t]?){1,4})/.exec(t);
  if(md)r.medico=(md[1].replace(/octor(a?)/,'r$1').replace(/^D(ra?)$/,'D$1.')+' '+md[2].trim()).replace(/\s+/g,' ').slice(0,60);
  // centro
  const lns=t.split('\n').map(s=>s.trim()).filter(Boolean);
  const cen=lns.find(l=>/(hospital|centro de salud|\bc\.\s?s\.|cl[íi]nica|ambulatorio|centro de especialidades|policl[íi]nica|centro m[ée]dico)/i.test(l));
  if(cen)r.centro=cen.replace(/^[^A-Za-zÁÉÍÓÚÑáéíóúñ]+/,'').slice(0,80);
  // secciones
  let sec=null;const S={diagnostico:[],indicaciones:[],motivo:[]};
  for(const l of lns){let hit=false;
    for(const k of ['diagnostico','indicaciones','motivo']){const m=H[k].exec(l);if(m){sec=k;hit=true;const rest=l.slice(m[0].length).trim();if(rest)S[k].push(rest);break}}
    if(hit)continue;if(H.otro.test(l)){sec=null;continue}
    if(sec&&S[sec].join(' ').length<500)S[sec].push(l)}
  r.diagnostico=S.diagnostico.join(' ').slice(0,500);r.indicaciones=S.indicaciones.join('\n').slice(0,600);r.motivo=S.motivo.join(' ').slice(0,300);
  if(r.proxima)r.proxima.motivo=r.motivo?('Revisión: '+r.motivo).slice(0,120):'Revisión';
  // pruebas pendientes
  const cand=[...S.indicaciones,...lns.filter(l=>PIDE.test(l))];const vistos=new Set();
  for(const l of cand){if(!PRUEBAS.test(l))continue;const s=l.replace(/^[-•*·\d.)\s]+/,'').slice(0,140);const k=s.toLowerCase();if(!vistos.has(k)&&s.length>3){vistos.add(k);r.pruebas.push(s)}if(r.pruebas.length>=8)break}
  // tipo de documento
  const tipos=[['Informe de alta',/informe de alta|alta hospitalaria/i],['Resultados de análisis',/resultados? de (laboratorio|an[áa]lisis)|hemograma|bioqu[íi]mica/i],['Informe de radiología',/informe radiol|t[ée]cnica:|hallazgos:/i],
    ['Receta',/receta|prescripci[óo]n/i],['Citación',/citaci[óo]n|cita previa|le recordamos su cita/i],['Volante',/volante|hoja de derivaci[óo]n|interconsulta/i],['Justificante',/justificante|certificad/i],['Informe de consulta',/informe|consulta/i]];
  const tp=tipos.find(x=>x[1].test(t));r.titulo=(tp?tp[0]:'Documento')+(r.especialidad&&r.especialidad!=='Análisis clínicos'?' de '+r.especialidad:'');
  return r;
}
window.OCR={leer,analizar,onProg:null,_fechas:fechas};
})();
