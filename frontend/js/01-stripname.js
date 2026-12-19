function stripName(s){s=(s||"").toUpperCase().trim();s=s.replace(/^(PT|CV|UD|PD|KOPERASI|FIRMA)[.\s]+/, "");
 s=s.replace(/[.,]/g,"");return s.replace(/\s+/g," ").trim();}
const HIDX={};HIST.forEach(v=>{(HIDX[v.key]=HIDX[v.key]||[]).push(v);});
/* auto-klasifikasi jenis usaha -> indikasi objek pajak */
const KW={
 bbm:["BBM","BAHAN BAKAR","SPBU","SPBN","MINYAK","SOLAR","FUEL","PERTASHOP"],
 kb:["LOGISTIK","ANGKUTAN","TRANSPORT","EKSPEDISI","RENTAL","SEWA KENDARAAN","TRUCKING","TRUK","KURIR","FORWARDING","TAKSI","TRAVEL"],
 ab:["INFRASTRUKTUR","KONSTRUKSI","TAMBANG","PERTAMBANGAN","IUP","IUJP","GALIAN","ALAT BERAT","EXCAVATOR","KONTRAKTOR","PUPR","JALAN DAN JEMBATAN","BANGUNAN GEDUNG","PENGERUKAN","PERKEBUNAN","KEHUTANAN","SAWIT"],
 air:["AIR PERMUKAAN","AIR MINUM","AMDK","ISI ULANG","DEPO AIR","PENGOLAHAN AIR","AIR BAKU","AIR BERSIH"]};
function classifyJenis(text){const t=(text||"").toUpperCase();const out={};
 Object.entries(KW).forEach(([k,arr])=>{if(arr.some(w=>t.includes(w)))out[k]=1;});return out;}
function histFor(c){return HIDX[stripName(c.n)]||null;}
function k3For(c){return K3IDX[stripName(c.n)]||null;}
const KECC = {"Samarinda Utara":[-0.4300,117.1600],"Samarinda Ulu":[-0.4850,117.1300],"Samarinda Kota":[-0.5000,117.1450],
 "Samarinda Ilir":[-0.5040,117.1620],"Samarinda Seberang":[-0.5170,117.1450],"Sungai Kunjang":[-0.5000,117.1050],
 "Sungai Pinang":[-0.4650,117.1780],"Sambutan":[-0.5120,117.1950],"Palaran":[-0.5750,117.1550],"Loa Janan Ilir":[-0.5450,117.1050]};
const KECLIST=Object.keys(KECC);
const TYPES={ab:{label:"Alat Berat",color:"#E35410"},kb:{label:"Kend. Bermotor",color:"#2563EB"},
 air:{label:"Air Permukaan",color:"#0E7C99"},bbm:{label:"Bahan Bakar",color:"#8B3FD9"}};
function hash(s){let h=0;for(let i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))>>>0;return h;}
function normName(s){return (s||"").toUpperCase().trim().replace(/\s+/g," ").replace(/^[.,-]+|[.,-]+$/g,"");}
function jitterFor(c){const b=KECC[c.k]||[-0.5,117.14];const h=hash(c.n+(c.id||""));
 return [b[0]+(((h%1000)/1000)-0.5)*0.05, b[1]+((((h>>10)%1000)/1000)-0.5)*0.07];}
function todayStr(){return new Date().toLocaleDateString('id-ID',{day:'numeric',month:'long',year:'numeric'});}

/* storage — MODE BERSAMA (sinkron lintas perangkat) dengan fallback lokal */
function storageOK(){try{localStorage.setItem("__t","1");localStorage.removeItem("__t");return true;}catch(e){return false;}}
const HASLS=storageOK();
const SHARED=!!(window.storage&&window.storage.get&&window.storage.set&&window.storage.list);
async function sGet(k){try{const r=await window.storage.get(k,true);return r&&r.value?JSON.parse(r.value):null;}catch(e){return null;}}
async function sSet(k,v){try{const r=await window.storage.set(k,JSON.stringify(v),true);return !!r;}catch(e){console.error('sSet',k,e);return false;}}
async function sDel(k){try{await window.storage.delete(k,true);}catch(e){}}
async function sList(p){try{const r=await window.storage.list(p,true);return (r&&r.keys)||[];}catch(e){return [];}}
const RKEY="sipotda_reports_v2", PKEY="sipotda_potensi_v2";
let memR=[], memP={added:[],edits:{},lastImport:null};
function loadJSON(k,def,mem){if(HASLS){try{return JSON.parse(localStorage.getItem(k))||def;}catch(e){return def;}}return mem;}
let REPORTS=SHARED?[]:loadJSON(RKEY,[],memR);
let POT=SHARED?{added:[],edits:{},lastImport:null}:loadJSON(PKEY,{added:[],edits:{},lastImport:null},memP);
POT.added=POT.added||[];POT.edits=POT.edits||{};
const REPKEY={};
function saveReports(){if(HASLS){try{localStorage.setItem(RKEY,JSON.stringify(REPORTS));}catch(e){if(!SHARED)alert("Penyimpanan lokal penuh. Ekspor data lalu hapus sebagian laporan/PDF.");}}else memR=REPORTS;}

/* ── Perusahaan LIVE (Supabase) ──────────────────────────────────────
   window.storage (SHARED) cuma jalan kalau file dibuka SEBAGAI artifact
   Claude -- kalau diunduh & dibuka langsung di browser, itu tidak ada,
   dan sebelumnya balik ke localStorage per-browser. Sekarang savePot()
   JUGA menyinkron ke Supabase (perusahaan_koreksi/perusahaan_tambahan),
   supaya beneran live & dibagikan ke semua pengguna, kapan pun dibuka. */
let V_POT_LIVE = false;
async function V_muatPotLive(){
  if (typeof V_srvAktif !== 'function' || !V_srvAktif()) return false;
  try{
    const res = await fetch(V_sbUrl('/rest/v1/rpc/perusahaan_muat_semua'), { method:'POST', headers:V_sbHead(), body:'{}' });
    if (!res.ok) return false;
    const data = await res.json();
    POT.edits = { ...(data.edits||{}), ...POT.edits };
    (data.added||[]).forEach(a=>{ if(!POT.added.find(b=>b.id===a.id)) POT.added.push(a); });
    V_POT_LIVE = true;
    if (typeof buildCompanies==='function') buildCompanies();
    if (typeof refreshAll==='function') refreshAll();
    return true;
  }catch(_){ return false; }
}
async function V_simpanPotLive(){
  if (typeof V_srvAktif !== 'function' || !V_srvAktif()) return false;
  try{
    const res = await fetch(V_sbUrl('/rest/v1/rpc/perusahaan_simpan_semua'), {
      method:'POST', headers:V_sbHead(), body: JSON.stringify({ p_edits: POT.edits, p_added: POT.added })
    });
    return res.ok;
  }catch(_){ return false; }
}
setTimeout(V_muatPotLive, 50); /* muat live segera setelah semua fungsi siap (hoisting) */

function savePot(){if(HASLS){try{localStorage.setItem(PKEY,JSON.stringify(POT));}catch(e){}}else memP=POT;
 if(SHARED)savePotShared();
 V_simpanPotLive(); /* sinkron ke Supabase juga -- ini yang beneran live */}
let potWriting=false;
async function savePotShared(){if(potWriting)return;potWriting=true;
 try{const cur=await sGet("potchanges");
  if(cur){(cur.added||[]).forEach(a=>{if(!POT.added.find(b=>b.id===a.id))POT.added.push(a);});
   POT.edits={...(cur.edits||{}),...POT.edits};if(!POT.lastImport)POT.lastImport=cur.lastImport||null;}
  POT.v=Date.now();await sSet("potchanges",POT);setPill('tersinkron');}
 catch(e){setPill('gagal sinkron');}
 finally{potWriting=false;}}
function slimAtt(a){return a?{name:a.name,shared:1}:null;}
async function syncSaveReport(rep){
 /* --- sinkron ke Supabase (live beneran, jalan walau file dibuka lepas
    dari Claude artifact) --- */
 if (typeof V_srvAktif==='function' && V_srvAktif()){
   try{
     const res = await fetch(V_sbUrl('/rest/v1/rpc/laporan_simpan'), {
       method:'POST', headers:V_sbHead(), body: JSON.stringify({ p_rep: rep })
     });
     if(!res.ok) console.error('laporan_simpan gagal', await res.text());
   }catch(e){ console.error('laporan_simpan error', e); }
 }
 if(!SHARED)return;
 setPill('menyimpan…');
 for(const slot of ['izin_sda','izin_iup','izin_lain']){const f=rep[slot];
  if(f&&f.data){const ok=await sSet('att:'+rep.id+':'+slot,{name:f.name,data:f.data});
   if(!ok)alert('Lampiran '+f.name+' gagal tersinkron (terlalu besar?). Laporan tetap tersimpan.');}}
 const slim={...rep,izin_sda:slimAtt(rep.izin_sda),izin_iup:slimAtt(rep.izin_iup),izin_lain:slimAtt(rep.izin_lain)};
 const old=REPKEY[rep.id];const nk='rep:'+rep.id+':'+Date.now();
 const ok=await sSet(nk,slim);
 if(ok){REPKEY[rep.id]=nk;if(old&&old!==nk)await sDel(old);setPill('tersinkron');}
 else setPill('gagal simpan');}
async function syncDeleteReport(id){
 if (typeof V_srvAktif==='function' && V_srvAktif()){
   try{
     await fetch(V_sbUrl('/rest/v1/rpc/laporan_hapus'), {
       method:'POST', headers:V_sbHead(), body: JSON.stringify({ p_id: id })
     });
   }catch(e){ console.error('laporan_hapus error', e); }
 }
 if(!SHARED)return;
 const k=REPKEY[id];if(k)await sDel(k);delete REPKEY[id];
 for(const slot of ['izin_sda','izin_iup','izin_lain'])await sDel('att:'+id+':'+slot);
 setPill('tersinkron');}

/* muat laporan LIVE dari Supabase saat startup (ringkas, TANPA data PDF
   -- biar cepat; data PDF diambil satu-satu hanya saat tombol "Lampiran"
   diklik, lihat V_muatLampiranLive). */
async function V_muatLaporanLive(){
  if (typeof V_srvAktif !== 'function' || !V_srvAktif()) return false;
  try{
    const res = await fetch(V_sbUrl('/rest/v1/rpc/laporan_semua_ringkas'), { method:'POST', headers:V_sbHead(), body:'{}' });
    if (!res.ok) return false;
    const rows = await res.json();
    rows.forEach(r=>{ const i=REPORTS.findIndex(x=>x.id===r.id); if(i>=0) REPORTS[i]=r; else REPORTS.push(r); });
    RIDX = (typeof reportIndex==='function') ? reportIndex() : RIDX;
    if (typeof refreshAll==='function') refreshAll();
    return true;
  }catch(_){ return false; }
}
async function V_muatLampiranLive(id, slot){
  if (typeof V_srvAktif !== 'function' || !V_srvAktif()) return null;
  try{
    const res = await fetch(V_sbUrl('/rest/v1/rpc/laporan_ambil_lampiran'), {
      method:'POST', headers:V_sbHead(), body: JSON.stringify({ p_id:id, p_slot:slot })
    });
    if (!res.ok) return null;
    return await res.json();
  }catch(_){ return null; }
}
setTimeout(V_muatLaporanLive, 60);
async function loadAttachment(rep,slot){const f=rep[slot];if(!f)return null;
 if(f.data)return f;
 if (typeof V_srvAktif==='function' && V_srvAktif()){
   const live = await V_muatLampiranLive(rep.id, slot);
   if (live && live.data) return live;
 }
 if(SHARED)return await sGet('att:'+rep.id+':'+slot);return null;}
let lastPoll=0;
async function refreshShared(force){if(!SHARED)return;const now=Date.now();
 if(!force&&now-lastPoll<8000)return;lastPoll=now;
 try{const keys=await sList('rep:');const seen={};let changed=false;
  for(const k of keys){const parts=k.split(':');if(parts.length<3)continue;const id=parts[1];seen[id]=k;
   if(REPKEY[id]!==k){const rep=await sGet(k);if(rep){const i=REPORTS.findIndex(r=>r.id===id);
    if(i>=0)REPORTS[i]=rep;else REPORTS.push(rep);REPKEY[id]=k;changed=true;}}}
  for(const id of Object.keys(REPKEY)){if(!seen[id]){const i=REPORTS.findIndex(r=>r.id===id);
   if(i>=0){REPORTS.splice(i,1);changed=true;}delete REPKEY[id];}}
  const pot=await sGet('potchanges');
  if(pot&&pot.v&&pot.v!==POT.v&&!potWriting){POT=pot;POT.added=POT.added||[];POT.edits=POT.edits||{};buildCompanies();changed=true;}
  if(changed){saveReports();RIDX=reportIndex();refreshAll();}
  setPill('tersinkron');}
 catch(e){setPill('offline?');}}
function setPill(t){const el=document.getElementById('syncpill');if(!el)return;
 if(!SHARED){el.textContent='📴 mode lokal';return;}
 const jam=new Date().toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'});
 el.textContent='☁️ '+t+' · '+jam;
 el.style.background=(t.indexOf('gagal')>=0||t.indexOf('offline')>=0)?'#D81E4A':'rgba(255,255,255,.14)';}
async function startSync(){if(!SHARED){setPill('');return;}
 setPill('memuat data bersama…');
 await refreshShared(true);
 setInterval(()=>refreshShared(false),20000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshShared(true);});}
function reportIndex(){const m={};REPORTS.forEach(r=>m[normName(r.nama)]=r);return m;}
let RIDX=reportIndex();
function isTerdata(c){return !!RIDX[normName(c.n)] || !!histFor(c);}
function dataLevel(c){if(RIDX[normName(c.n)])return 2;if(histFor(c))return 1;return 0;}

/* companies */
const BASE=RAW.map((c,i)=>({...c,id:"b"+i}));
(function(){const have=new Set(RAW.map(c=>stripName(c.n)));let j=0;
 Object.keys(HIDX).forEach(k=>{if(!have.has(k)){const v=HIDX[k][0];
  let hn=v.nama.toUpperCase().trim(),hbu="";const hm=hn.match(/^(PT|CV|UD|PD|FIRMA)[.\s]+/);
  if(hm){hbu=hm[1];hn=hn.slice(hm[0].length).trim();}
  BASE.push({n:hn,k:"",a:"",bu:hbu,su:"",j:"(dari histori kunjungan)",cp:"",tel:"",em:"",
   lat:null,lng:null,ab:HIDX[k].reduce((m,x)=>Math.max(m,x.ab||0),0),kb:0,air:0,bbm:0,u:0,det:[],src:"Histori",id:"h"+(j++)});}});})();
let COMPANIES=[],byName={},compById={};
function buildCompanies(){const arr=[];
 BASE.forEach(c=>{const e=POT.edits[c.id];const m=e?{...c,...e}:{...c};m.id=c.id;m.origin="base";arr.push(m);});
 POT.added.forEach(a=>arr.push({...a,origin:"tambahan"}));
 arr.forEach(c=>{["ab","kb","air","bbm","u"].forEach(k=>c[k]=+c[k]||0);c.det=c.det||[];
  if(c.lat==null||c.lng==null||c._rejit===c.k){}
  if(c.lat==null||c.lng==null){const ll=jitterFor(c);c.lat=ll[0];c.lng=ll[1];c.approx=1;}});
 COMPANIES=arr;byName={};compById={};COMPANIES.forEach(c=>{byName[normName(c.n)]=c;compById[c.id]=c;});}
buildCompanies();

/* type filter state */
let typeF="",skalaF="";
function passType(c){return (!typeF || (+c[typeF]>0)) && (!skalaF || (c.su||"")===skalaF);}
function fList(){return COMPANIES.filter(passType);}

/* aggregates */
function kecAgg(){const m={};KECLIST.forEach(k=>m[k]={n:0,td:0,ab:0,kb:0,air:0,bbm:0});
 fList().forEach(c=>{const a=m[c.k];if(!a)return;a.n++;if(isTerdata(c))a.td++;a.ab+=c.ab;a.kb+=c.kb;a.air+=c.air;a.bbm+=c.bbm;});return m;}
function progColor(p){return p>=76?"#0B9160":p>=26?"#E8931B":"#D81E4A";}

/* MAP */
const map=L.map('map',{zoomControl:true}).setView([-0.49,117.145],11.5);
const _tileOSM=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,referrerPolicy:'origin',attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'});
const _tileEsri=L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,attribution:'Tiles &copy; Esri'});
/* server OSM menolak halaman tanpa Referer (mis. file HTML dibuka langsung dari komputer): di situ pakai Esri */
(/^https?:$/.test(location.protocol) ? _tileOSM : _tileEsri).addTo(map);
L.control.layers({'Peta jalan (OpenStreetMap)':_tileOSM,'Esri (bergaris kontur)':_tileEsri},null,{position:'topright',collapsed:true}).addTo(map);
const kecLayer=L.layerGroup().addTo(map);const compLayer=L.layerGroup().addTo(map);
let selKec=null,CURLIST=[],markerById={};
function drawKec(){kecLayer.clearLayers();const ag=kecAgg();
 KECLIST.forEach(k=>{const a=ag[k];const c=KECC[k];const p=a.n?Math.round(a.td/a.n*100):0;const rad=9+Math.sqrt(a.n)*2.2;
  const extra= typeF? `<br>${TYPES[typeF].label}: ${a[typeF]} objek` : `<br>AB:${a.ab} KB:${a.kb} Air:${a.air} BBM:${a.bbm}`;
  const circ=L.circleMarker(c,{radius:rad,color:"#fff",weight:2,fillColor:typeF?TYPES[typeF].color:progColor(p),fillOpacity:.85});
  circ.bindTooltip(`<b>${k}</b><br>${a.n} perusahaan · ${a.td} terdata (${p}%)${extra}`,{sticky:true});
  circ.on('click',()=>selectKec(k));circ.addTo(kecLayer);
  L.marker(c,{icon:L.divIcon({html:`<div style="font:800 11px Plus Jakarta Sans;color:var(--ink3);text-shadow:0 0 3px #fff,0 0 3px #fff;white-space:nowrap;transform:translate(-50%,-50%)">${k} · ${typeF?a.n+' pot':''}${typeF?'':p+'%'}</div>`,iconSize:[0,0]})}).addTo(kecLayer);});}
function mRadius(z){return z>=16?11:z>=15?9:z>=14?7:z>=13?6:5;}
function mFill(c,z){return isTerdata(c)?"#0B9160":(typeF?TYPES[typeF].color:(z>=14?"#E35410":"#94A3B8"));}
function styleComps(){const z=map.getZoom();const perm=(z>=15&&CURLIST.length<=200);
 Object.entries(markerById).forEach(([id,m])=>{const c=compById[id];if(!c)return;
  m.setStyle({radius:mRadius(z),weight:z>=14?2.4:1.2,fillColor:mFill(c,z),color:"#fff",fillOpacity:1});
  if(perm&&!m._perm){m.unbindTooltip();m.bindTooltip(c.n,{permanent:true,direction:"right",offset:[7,0],className:"lbl"});m._perm=1;}
  else if(!perm&&m._perm){m.unbindTooltip();m.bindTooltip(c.n,{direction:"top"});m._perm=0;}});}
map.on('zoomend',styleComps);
function drawComps(list){compLayer.clearLayers();markerById={};CURLIST=list;const z=map.getZoom();
 list=list.filter(c=>KECC[c.k]);
 list.slice(0,900).forEach(c=>{const m=L.circleMarker([c.lat,c.lng],{radius:mRadius(z),color:"#fff",weight:1.4,fillColor:mFill(c,z),fillOpacity:1});
  m.on('click',()=>showDetail(c));m.bindTooltip(c.n,{direction:"top"});m.addTo(compLayer);markerById[c.id]=m;});styleComps();}

/* SIDEBAR */
const listhost=document.getElementById('listhost');
function renderStats(){const ag=kecAgg();let n=0,td=0,ab=0,kb=0,air=0;
 KECLIST.forEach(k=>{n+=ag[k].n;td+=ag[k].td;ab+=ag[k].ab;kb+=ag[k].kb;air+=ag[k].air;});
 const p=n?Math.round(td/n*100):0;
 document.getElementById('stats').innerHTML=
  `<div class="stat"><b>${n}</b><span>${typeF?('Perusahaan '+TYPES[typeF].label):'Perusahaan potensi'}</span></div>
   <div class="stat" id="stat_terdata" style="cursor:pointer" title="Klik untuk lihat daftar perusahaan sudah terdata"><b>${td}</b><span>Sudah terdata (${p}%)</span></div>
   <div class="stat"><b>${ab}</b><span>Objek Alat Berat</span></div>
   <div class="stat"><b>${kb}</b><span>Objek Kend. Bermotor</span></div>`;
 const stTd = document.getElementById('stat_terdata');
 if (stTd) stTd.onclick = () => {
   /* SAMA PERSIS dengan cara kecAgg()/renderStats() menghitung angka
      "Sudah terdata" di atas (jumlah semua kecamatan, TIDAK dibatasi
      selKec) -- supaya jumlah baris di daftar ini selalu sama dengan
      angka yang ditampilkan, apa adanya. */
   const list = fList().filter(c => isTerdata(c));
   renderCompList(list, 'Perusahaan Sudah Terdata');
   drawComps(list);
   const pts = list.map(c=>[c.lat,c.lng]);
   if (pts.length) map.fitBounds(L.latLngBounds(pts).pad(0.1),{maxZoom:14});
 };
}
function renderKecList(){const ag=kecAgg();
 const arr=KECLIST.map(k=>({k,...ag[k],p:ag[k].n?Math.round(ag[k].td/ag[k].n*100):0}));
 arr.sort((a,b)=>a.p-b.p||b.n-a.n);
 let h=`<div class="sec-h">Kecamatan · prioritas${typeF?' · filter: '+TYPES[typeF].label:''}</div>`;
 arr.forEach(a=>{h+=`<div class="kec" data-k="${a.k}"><div class="row1"><span class="nm">${a.k}</span><span class="ct">${a.n} perush · ${a.td} terdata</span></div>
  <div class="bar"><i style="width:${a.p}%;background:${progColor(a.p)}"></i></div>
  <div class="pct">${a.p}% terdata · AB ${a.ab} · KB ${a.kb} · Air ${a.air} · BBM ${a.bbm}</div></div>`;});
 listhost.innerHTML=h;listhost.querySelectorAll('.kec').forEach(el=>el.onclick=()=>selectKec(el.dataset.k));}
function compBadges(c){let s='';["ab","kb","air","bbm"].forEach(t=>{if(c[t])s+=`<span class="mini" style="background:${TYPES[t].color}">${t.toUpperCase()} ${c[t]}</span>`;});return s;}
function renderCompList(list,title){
 let h=`<div class="back" id="backkec">‹ Kembali</div><div class="sec-h">${title} (${list.length})</div>`;
 list.slice(0,400).forEach(c=>{const td=isTerdata(c);
  h+=`<div class="comp" data-id="${c.id}"><span class="dot" style="background:${td?'#0B9160':'#E35410'}"></span>
   <div><div class="nm">${c.n}</div><div class="meta">${c.k} · ${c.bu||'-'}${c.su?' · '+c.su:''}<br>${compBadges(c)}
   <span class="mini" style="background:${dataLevel(c)===2?'#0B9160':dataLevel(c)===1?'#DFA22B':'#94A3B8'}">${dataLevel(c)===2?'✓ TERDATA':dataLevel(c)===1?'✓ HISTORI':'BELUM'}</span></div></div></div>`;});
 if(list.length>400)h+=`<div class="pct" style="padding:8px 14px">Menampilkan 400 dari ${list.length}.</div>`;
 listhost.innerHTML=h;
 const bk=document.getElementById('backkec');if(bk)bk.onclick=()=>{selKec=null;renderKecList();drawComps([]);map.setView([-0.49,117.145],11.5);};
 listhost.querySelectorAll('.comp').forEach(el=>el.onclick=()=>showDetail(compById[el.dataset.id]));}
function selectKec(k){selKec=k;const list=fList().filter(c=>c.k===k);renderCompList(list,'Perusahaan di '+k);drawComps(list);
 /* di HP: tetap tampilkan daftar dulu; user pilih perusahaan atau tutup */
 const pts=list.map(c=>[c.lat,c.lng]);if(pts.length)map.fitBounds(L.latLngBounds(pts).pad(0.1),{maxZoom:14});}
document.getElementById('typefilter').addEventListener('click',e=>{const b=e.target.closest('.tf');if(!b)return;
 document.querySelectorAll('.tf').forEach(x=>x.setAttribute('aria-pressed',x===b));typeF=b.dataset.t;
 renderStats();drawKec();
 if(selKec)selectKec(selKec);else{renderKecList();drawComps([]);}});
document.getElementById('skalafilter').addEventListener('change',e=>{skalaF=e.target.value;
 renderStats();drawKec();
 if(selKec)selectKec(selKec);else{renderKecList();drawComps([]);}});
document.getElementById('q').addEventListener('input',e=>{const v=e.target.value.trim().toUpperCase();
 if(!v){selKec?selectKec(selKec):(renderKecList(),drawComps([]));return;}
 const res=fList().filter(c=>c.n.includes(v)||c.k.toUpperCase().includes(v));
 renderCompList(res,'Hasil pencarian');drawComps(res);
 const exact=res.find(c=>c.n===v);
 if(exact){showDetail(exact);map.setView([exact.lat,exact.lng],15);}
 else{const pts=res.slice(0,900).map(c=>[c.lat,c.lng]);if(pts.length)map.fitBounds(L.latLngBounds(pts).pad(0.2),{maxZoom:14});}});

/* DETAIL */
const detail=document.getElementById('detail');let curDetail=null;
function showDetail(c){if(!c)return;curDetail=c;const td=isTerdata(c);const rep=RIDX[normName(c.n)];
 const hist=histFor(c);const histAB=hist?hist.reduce((m,x)=>Math.max(m,x.ab||0),0):0;
 document.getElementById('dstat').textContent=c.k+(c.origin==='tambahan'?' · data tambahan':'');
 document.getElementById('dname').textContent=c.n;
 const kbDD = rep?(rep.kb_dd!==undefined?rep.kb_dd:rep.kb||0):null;
 const kbLD = rep?(rep.kb_ld||0):null;
 const kbU = rep?((kbDD||0)+(kbLD||0)):c.kb;
 const abU = rep?(rep.ab||0):(histAB||c.u||c.ab);
 const airU= rep?(rep.air||0):c.air;
 const srcNote = rep?'Sumber: hasil pendataan lapangan':(histAB?'Sumber alat berat: histori kunjungan 2026; lainnya perkiraan OSS':'Perkiraan awal (OSS'+(c.u?'/K3':'')+') — belum diverifikasi lapangan');
 let h=`<div style="margin-bottom:8px"><span class="stbadge ${td?'st-yes':'st-no'}">${rep?'✓ SUDAH TERDATA':(hist?'✓ SUDAH DIKUNJUNGI (histori 2026)':'○ BELUM TERDATA')}</span></div>
  <div class="drow"><span class="k">Badan usaha:</span> ${c.bu||'-'}</div>
  <div class="drow"><span class="k">Skala usaha:</span> ${c.su||'-'}</div>
  <div class="drow"><span class="k">Jenis usaha:</span> ${c.j||'-'}</div>
  <div class="drow"><span class="k">Alamat usaha:</span> ${c.a||'-'}</div>
  <div class="drow"><span class="k">Contact person:</span> ${c.cp||'-'}${c.tel?' · '+c.tel:''}${c.em?'<br><span style="font-size:11px">'+c.em+'</span>':''}</div>
  <div style="font-size:11px;color:var(--ink);margin-top:12px;font-weight:800">RINCIAN POTENSI YANG DIMILIKI</div>
  <div style="font-size:9.5px;color:var(--muted);margin-bottom:4px">${srcNote}</div>
  <div class="pot" style="grid-template-columns:1fr 1fr">
   ${rep?`<div class="potc"><b>${kbDD}</b><span>KB DALAM DAERAH (unit)</span></div>
   <div class="potc"><b>${kbLD}</b><span>KB LUAR DAERAH (unit)</span></div>`
   :`<div class="potc" style="grid-column:1/3"><b>${kbU}</b><span>KEND. BERMOTOR (perkiraan)</span></div>`}
   <div class="potc"><b>${abU}</b><span>ALAT BERAT${rep?' (unit)':' (perkiraan)'}</span></div>
   <div class="potc"><b>${airU}</b><span>AIR PERMUKAAN${rep?' (volume)':' (perkiraan)'}</span></div>
  </div>`;
 // indikasi + rincian objek OSS
 const tags=["ab","kb","air","bbm"].filter(t=>c[t]>0);
 h+=`<div style="font-size:11px;color:var(--muted);margin-top:12px;font-weight:800">JENIS PERIZINAN (OSS)</div>
  <div style="margin:5px 0">${tags.length?tags.map(t=>`<span class="mini" style="background:${TYPES[t].color}">${TYPES[t].label} · ${c[t]} objek</span>`).join(' '):'<span style="font-size:11px;color:var(--muted)">—</span>'}</div>`;
 if(c.det&&c.det.length){
  h+=`<div style="font-size:10px;color:var(--muted);margin-top:4px">Rincian kegiatan per izin OSS:</div>`;
  const byT={};c.det.forEach(([t,j,n])=>{(byT[t]=byT[t]||[]).push([j,n]);});
  Object.entries(byT).forEach(([t,items])=>{
   h+=`<div class="oslist"><div style="font-weight:800;font-size:10px;color:${TYPES[t]?TYPES[t].color:'#333'};margin-bottom:3px">${TYPES[t]?TYPES[t].label.toUpperCase():t}</div>`;
   items.forEach(([j,n])=>{h+=`<div class="oi"><span>${j}</span><span class="cnt">×${n}</span></div>`;});
   h+=`</div>`;});
 }
 const k3d=k3For(c);
 if(k3d&&k3d.length){const k3tot=k3d.reduce((m,x)=>m+(x.unit||0),0);
  h+=`<div style="font-size:11px;color:#E35410;margin-top:12px;font-weight:800">INDIKASI OBJEK PAJAK — ALAT BERAT (K3 DISNAKER)</div>
  <div style="margin:5px 0"><span class="mini" style="background:#E35410">Alat Berat · ${k3tot} unit</span></div>`;
  k3d.forEach(r=>{h+=`<div class="oslist" style="border-left:3px solid #E35410">
   <div style="font-weight:800;font-size:10.5px">${r.keg||'-'}${r.unit?` · ${r.unit} unit`:''}</div>
   ${r.sek?`<div style="margin-top:2px;font-size:10.5px">Jenis alat/komoditas: ${r.sek}</div>`:''}
   <div style="margin-top:2px;font-size:10px;color:var(--muted)">Sumber: ${r.src||'-'}${r.kec?` · Kec. ${r.kec}`:''}</div>
   ${r.kon?`<div style="font-size:10px;color:var(--muted)">Kontak: ${r.kon}</div>`:''}</div>`;});}
 if(hist){h+=`<div style="font-size:11px;color:var(--gold);margin-top:12px;font-weight:800">RIWAYAT KUNJUNGAN LAPANGAN (2026)</div>`;
  hist.forEach(v=>{h+=`<div class="oslist" style="border-left:3px solid var(--gold)">
   <div style="font-weight:800;font-size:11px">${v.tgl||v.bulan||'-'} · ${v.upaya||'-'}</div>
   <div style="margin-top:2px">${v.hasil||'-'}</div>
   ${v.jml?`<div style="margin-top:2px"><b>Jumlah alat berat:</b> ${v.jml}</div>`:''}
   ${v.tetap?`<div><b>Penetapan:</b> ${v.tetap}</div>`:''}
   ${v.njab?`<div><b>NJAB:</b> ${v.njab}</div>`:''}
   ${v.sampaikan?`<div><b>Penyampaian data:</b> ${v.sampaikan}</div>`:''}</div>`;});}
 if(td&&rep){h+=`<div style="font-size:10.5px;color:var(--green);font-weight:800;margin-top:12px">DATA LAPANGAN LAINNYA</div>
  <div class="drow"><span class="k">Penanggung jawab:</span> ${rep.pj||'-'}</div>
  <div class="drow"><span class="k">Beli bahan bakar di:</span> ${rep.bbm||'-'}</div>
  <div class="drow"><span class="k">Kondisi lapangan:</span> ${rep.kondisi||'-'}</div>
  <div class="drow"><span class="k">Dokumen izin:</span> ${(rep.izin_sda?1:0)+(rep.izin_iup?1:0)+(rep.izin_lain?1:0)} berkas</div>`;}
 document.getElementById('dbody').innerHTML=h;
 const gm = c.approx? ('https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(c.n+' '+(c.a||'')+' Samarinda'))
                    : ('https://www.google.com/maps/search/?api=1&query='+c.lat+','+c.lng);
 document.getElementById('dgmaps').href=gm;
 document.getElementById('ddata').textContent=td?'📝 Lihat / Edit':'📝 Data sekarang';detail.classList.add('open');
 if(typeof IS_MOBILE==='function'&&IS_MOBILE()&&typeof asideEl!=='undefined')asideEl.classList.remove('show');}
document.getElementById('dclose').onclick=()=>detail.classList.remove('open');
const IS_MOBILE=()=>window.innerWidth<=820;
const asideEl=document.getElementById('mapaside');
document.getElementById('listtoggle').onclick=()=>asideEl.classList.toggle('show');
document.getElementById('ddata').onclick=()=>{if(!curDetail)return;switchView('formview');prefillForm(curDetail);};

/* DATABASE */
const DBk=document.getElementById('db_kec');DBk.innerHTML='<option value="">Semua kecamatan</option>'+KECLIST.map(k=>`<option>${k}</option>`).join('');
function renderDBUpd(){const el=document.getElementById('db_upd');
 el.textContent = POT.lastImport? `📅 Terakhir diperbarui: ${POT.lastImport.date} — ${POT.lastImport.file} (${POT.lastImport.n} baris)` : '📅 Belum ada impor Excel; data dasar dari OSS & Pemetaan Sektor.';}
function renderDB(){const q=(document.getElementById('db_q').value||'').trim().toUpperCase();
 const kf=document.getElementById('db_kec').value, tf=document.getElementById('db_type').value, sf=document.getElementById('db_su').value;
 let list=COMPANIES.filter(c=>(!q||c.n.includes(q))&&(!kf||c.k===kf)&&(!tf||(+c[tf]>0))&&(!sf||(c.su||"")===sf));
 document.getElementById('db_count').textContent=`${list.length} perusahaan (total ${COMPANIES.length}). Kolom AB/KB/Air/BBM = objek terindikasi OSS (bukan unit). Unit riil diisi via Pendataan Lapangan.`;
 let h=`<thead><tr><th>Nama Perusahaan</th><th>Badan Usaha</th><th>Skala Usaha</th><th>Kecamatan</th><th>Jenis Usaha (KBLI/Sektor)</th><th>AB</th><th>KB</th><th>Air</th><th>BBM</th><th>Status</th><th>Update</th><th></th></tr></thead><tbody>`;
 list.slice(0,600).forEach(c=>{const td=isTerdata(c);
  h+=`<tr><td>${c.n}${c.origin==='tambahan'?' <span class="mini" style="background:#DFA22B">baru</span>':''}</td>
   <td>${c.bu||'-'}</td><td>${c.su||'-'}</td><td>${c.k||'-'}</td><td style="max-width:280px">${c.j||'-'}</td>
   <td class="num">${c.ab}</td><td class="num">${c.kb}</td><td class="num">${c.air}</td><td class="num">${c.bbm}</td>
   <td><span class="mini" style="background:${dataLevel(c)===2?'#0B9160':dataLevel(c)===1?'#DFA22B':'#94A3B8'}">${dataLevel(c)===2?'TERDATA':dataLevel(c)===1?'HISTORI':'BELUM'}</span></td>
   <td style="font-size:10px;color:var(--muted)">${c.upd||'-'}</td>
   <td><button class="ed" data-id="${c.id}">✏️</button></td></tr>`;});
 h+=`</tbody>`;
 const t=document.getElementById('db_table');t.innerHTML=h;
 t.querySelectorAll('.ed').forEach(b=>b.onclick=()=>openPotEditor(compById[b.dataset.id]));renderDBUpd();}
['db_q','db_kec','db_type','db_su'].forEach(id=>document.getElementById(id).addEventListener('input',()=>renderDB()));
const PE=id=>document.getElementById(id);
PE('pe_kec').innerHTML='<option value="">— pilih —</option>'+KECLIST.map(k=>`<option>${k}</option>`).join('');
function openPotEditor(c){document.getElementById('poteditor').classList.add('open');
 PE('pe_title').textContent=c?'Revisi Data Potensi':'Tambah Data Potensi';
 PE('pe_id').value=c?c.id:'';PE('pe_nama').value=c?c.n:'';PE('pe_kec').value=c?c.k:'';PE('pe_alamat').value=c?(c.a||''):'';
 PE('pe_bu').value=c?(c.bu||''):'';PE('pe_kontak').value=c?([c.tel,c.em].filter(Boolean).join(' / ')):'';
 PE('pe_jenis').value=c?(c.j||''):'';PE('pe_ab').value=c?c.ab:0;PE('pe_kb').value=c?c.kb:0;PE('pe_air').value=c?c.air:0;PE('pe_bbm').value=c?(c.bbm||0):0;PE('pe_auto').textContent='';}
PE('pe_jenis').addEventListener('input',()=>{const cl=classifyJenis(PE('pe_jenis').value);const set=[];
 [['ab','pe_ab'],['kb','pe_kb'],['air','pe_air'],['bbm','pe_bbm']].forEach(([k,id])=>{
  if(cl[k] && (+PE(id).value||0)===0){PE(id).value=1;set.push(TYPES[k].label);}});
 PE('pe_auto').textContent=set.length?('· otomatis: '+set.join(', ')):'';});
document.getElementById('db_add').onclick=()=>openPotEditor(null);
document.getElementById('pe_cancel').onclick=()=>document.getElementById('poteditor').classList.remove('open');
document.getElementById('pe_save').onclick=()=>{const nama=PE('pe_nama').value.trim();if(!nama){alert('Nama wajib diisi');return;}
 if(!PE('pe_kec').value){alert('Kecamatan wajib dipilih');return;}
 const id=PE('pe_id').value;
 const kont=PE('pe_kontak').value.trim();
 const fields={n:nama.toUpperCase(),k:PE('pe_kec').value,a:PE('pe_alamat').value.trim(),bu:PE('pe_bu').value.trim(),
   j:PE('pe_jenis').value.trim(),tel:kont,ab:+PE('pe_ab').value||0,kb:+PE('pe_kb').value||0,air:+PE('pe_air').value||0,bbm:+PE('pe_bbm').value||0,upd:todayStr()};
 if(id&&id.startsWith('b')){POT.edits[id]={...(POT.edits[id]||{}),...fields};}
 else if(id){const i=POT.added.findIndex(x=>x.id===id);if(i>=0)POT.added[i]={...POT.added[i],...fields,id};}
 else{POT.added.push({...fields,id:'u'+Date.now(),bbm:0,u:0,det:[]});}
 savePot();buildCompanies();document.getElementById('poteditor').classList.remove('open');refreshAll();
 alert('Data potensi tersimpan: '+nama);};

/* Import Excel to database */
document.getElementById('db_import').onclick=()=>document.getElementById('db_xlsx').click();
document.getElementById('db_xlsx').addEventListener('change',e=>{const f=e.target.files[0];if(!f)return;
 const sumberData=(prompt('Data ini dari sumber mana? (mis. "OSS", "Dinas Perhubungan", "Dinas ESDM")','OSS')||'').trim();
 if(sumberData===''){alert('Impor dibatalkan — sumber data wajib diisi (biar bisa dilacak asalnya).');e.target.value='';return;}
 const r=new FileReader();
 r.onload=()=>{try{
  const wb=XLSX.read(r.result,{type:'array'});
  const ws=wb.Sheets[wb.SheetNames[0]];
  /* Deteksi baris header otomatis. Beberapa berkas (mis. hasil kompilasi rekap)
     punya baris JUDUL di atas baris header sebenarnya (mis. "KOMPILASI POTENSI
     ... KOTA SAMARINDA" di baris 1, baru "No, Nama Perusahaan, ..." di baris 2).
     Kalau baris judul itu yang kepakai sebagai nama kolom, semua field gagal
     terbaca. Di sini dicari baris pertama (dari 10 baris teratas) yang punya
     minimal 3 sel terisi DAN mengandung kata kunci umum kolom perusahaan. */
  const raw=XLSX.utils.sheet_to_json(ws,{header:1,raw:false,defval:''});
  if(!raw.length){alert('Sheet pertama kosong.');return;}
  const HDRKW=['nama','kecamatan','alamat','usaha','jenis','kegiatan','unit','sumber','kontak','wilayah'];
  let hdrIdx=0;
  for(let i=0;i<Math.min(raw.length,10);i++){
   const r0=raw[i]||[];
   const filled=r0.filter(c=>String(c||'').trim()!=='').length;
   const hit=r0.some(c=>{const t=String(c||'').toLowerCase();return HDRKW.some(k=>t.includes(k));});
   if(filled>=3&&hit){hdrIdx=i;break;}
  }
  const headerRow=(raw[hdrIdx]||[]).map(h=>String(h||'').trim());
  const rows=raw.slice(hdrIdx+1).filter(rr=>rr.some(c=>String(c||'').trim()!=='')).map(rr=>{
   const o={}; headerRow.forEach((h,i)=>{if(h)o[h]=rr[i]!==undefined?rr[i]:'';}); return o;
  });
  if(!rows.length){alert('Sheet pertama kosong (tidak ada baris data di bawah header).');return;}
  const keys=Object.keys(rows[0]).map(k=>[k,k.toLowerCase()]);
  /* Pencocokan kolom "klaim eksklusif": begitu satu kolom Excel dipakai untuk satu field,
     kolom itu tidak bisa dipakai lagi untuk field lain. Juga dicoba PERSIS SAMA dulu
     (exact match) sebelum coba cocok sebagian (substring), supaya kolom umum seperti
     "Jumlah Jenis Alat Berat" tidak "dibajak" oleh pencarian kata kunci pendek semacam
     "ab" atau "jenis" yang harusnya menunjuk ke kolom lain (mis. "Jumlah Unit" atau
     "Kegiatan Usaha"). Ini yang tadinya bikin jumlah alat berat nyasar ke kolom Jenis Usaha. */
  const usedCols=new Set();
  function col(...cands){
   for(const [orig,low] of keys){ if(usedCols.has(orig))continue; if(cands.includes(low)){usedCols.add(orig);return orig;} }
   for(const [orig,low] of keys){ if(usedCols.has(orig))continue;
    for(const c of cands){ if(low.includes(c)){usedCols.add(orig);return orig;} } }
   return null;
  }
  const cn=col('nama perusahaan','nama'),
        ck=col('kecamatan','indikasi wilayah'),
        ca=col('alamat','alamat usaha','lokasi kegiatan','lokasi'),
        cb=col('badan usaha','badan'),
        cj=col('kegiatan usaha','jenis usaha','kbli'),
        csek=col('sektor/komoditas','sektor','komoditas'),
        cab=col('jml unit alat berat','jumlah unit alat berat','jumlah unit','unit alat berat','alat berat','ab'),
        ckb=col('kendaraan','kb'),
        cair=col('air'),
        ctel=col('kontak','telp','no hp','hp','contact'),
        cem=col('email'),
        csk=col('skala usaha','skala'),
        ccp=col('narahubung','penanggung jawab','pic','contact person'),
        csrc=col('sumber data','sumber');
  if(!cn){alert('Kolom "Nama Perusahaan" tidak ditemukan di Excel.');return;}
  if(!csk){/* wajar kalau tidak ada -- skala usaha memang cuma ada di data OSS, sumber lain boleh tanpa kolom ini */}
  let upd=0,added=0;const tgl=todayStr();
  rows.forEach(row=>{const nm=normName(String(row[cn]||''));if(!nm)return;
   const kec=ck?String(row[ck]||'').trim():'';
   const kecOK=KECLIST.find(k=>k.toUpperCase()===kec.toUpperCase())||'';
   const srcRow=(csrc&&row[csrc])?String(row[csrc]).trim():sumberData;
   const fields={upd:tgl,src:srcRow};
   if(kecOK)fields.k=kecOK;
   if(ca&&row[ca])fields.a=String(row[ca]).trim();
   if(cb&&row[cb])fields.bu=String(row[cb]).trim();
   if(csk&&row[csk])fields.su=String(row[csk]).trim(); /* skala usaha -- opsional, cuma ada di OSS */
   if(cj&&row[cj]){fields.j=String(row[cj]).trim();
    if(csek&&row[csek])fields.j+=' — '+String(row[csek]).trim();} /* gabung kegiatan usaha + sektor/komoditas kalau ada */
   if(ccp&&row[ccp])fields.cp=String(row[ccp]).trim();
   if(ctel&&row[ctel])fields.tel=String(row[ctel]).trim();
   if(cem&&row[cem])fields.em=String(row[cem]).trim();
   if(cab&&row[cab]!=='')fields.ab=+row[cab]||0;
   if(ckb&&row[ckb]!=='')fields.kb=+row[ckb]||0;
   if(cair&&row[cair]!=='')fields.air=+row[cair]||0;
   if(fields.j){const cl=classifyJenis(fields.j);
    if(cl.ab&&fields.ab===undefined)fields.ab=1;
    if(cl.kb&&fields.kb===undefined)fields.kb=1;
    if(cl.air&&fields.air===undefined)fields.air=1;
    if(cl.bbm)fields.bbm=Math.max(1,+fields.bbm||0);}
   const ex=byName[nm];
   if(ex){ if(ex.origin==='base'){POT.edits[ex.id]={...(POT.edits[ex.id]||{}),...fields};}
     else{const i=POT.added.findIndex(x=>x.id===ex.id);if(i>=0)POT.added[i]={...POT.added[i],...fields};}
     upd++; }
   else{ POT.added.push({n:nm,k:fields.k||KECLIST[0],a:fields.a||'',bu:fields.bu||'',su:fields.su||'',j:fields.j||'',
     cp:fields.cp||'',tel:fields.tel||'',em:fields.em||'',
     ab:fields.ab||0,kb:fields.kb||0,air:fields.air||0,bbm:0,u:0,det:[],id:'u'+Date.now()+Math.floor(Math.random()*999),
     upd:tgl,src:srcRow}); added++; }});
  POT.lastImport={date:tgl,file:f.name,n:rows.length,sumber:sumberData};
  savePot();buildCompanies();refreshAll();
  alert(`Impor selesai: ${upd} diperbarui, ${added} ditambahkan (${rows.length} baris dibaca).\nSumber: ${sumberData} · Tanggal update: ${tgl}`);
 }catch(err){alert('Gagal membaca Excel: '+err.message);}
 e.target.value='';};
 r.readAsArrayBuffer(f);});

/* FORM */
const F=id=>document.getElementById(id);
F('f_kec').innerHTML='<option value="">— pilih —</option>'+KECLIST.map(k=>`<option>${k}</option>`).join('');
function refreshDatalist(){F('complist').innerHTML=COMPANIES.map(c=>`<option value="${c.n.replace(/"/g,'')}">`).join('');}
refreshDatalist();
F('f_pick').addEventListener('input',e=>{const c=byName[normName(e.target.value)];if(c)prefillForm(c);});
function prefillForm(c){const rep=RIDX[normName(c.n)];
 F('f_pick').value=c.n;F('f_kec').value=c.k||'';F('f_alamat').value=(rep&&rep.alamat)||c.a||'';
 F('f_jenis').value=(rep&&rep.jenis)||c.j||'';F('f_cp').value=(rep&&rep.cp)||[c.cp,c.tel].filter(Boolean).join(' · ')||'';
 F('f_pj').value=rep?rep.pj||'':'';
 F('f_kb_dd').value=rep?(rep.kb_dd!==undefined?rep.kb_dd:rep.kb||0):0;F('f_kb_ld').value=rep?(rep.kb_ld||0):0;
 F('f_air').value=rep?rep.air||0:0;F('f_ab').value=rep?rep.ab||c.u||0:c.u||0;
 F('f_bbm').value=rep?rep.bbm||'':'';F('f_kondisi').value=rep?rep.kondisi||'':'';F('f_lain').value=rep?rep.lain||'':'';
 F('f_petugas').value=rep?rep.petugas||'':'';F('f_tgl').value=rep?rep.tgl||'':'';F('f_id').value=rep?rep.id:'';}
let pendingFiles={};
function readPdf(inp,key){const f=inp.files[0];if(!f)return;if(f.size>3000000)alert('PDF '+f.name+' >3MB — berisiko gagal tersimpan/tersinkron. Mohon kompres dulu.');
 const r=new FileReader();r.onload=()=>{pendingFiles[key]={name:f.name,data:r.result};};r.readAsDataURL(f);}
F('f_izin_sda').addEventListener('change',e=>readPdf(e.target,'izin_sda'));
F('f_izin_iup').addEventListener('change',e=>readPdf(e.target,'izin_iup'));
F('f_izin_lain').addEventListener('change',e=>readPdf(e.target,'izin_lain'));
F('f_save').onclick=()=>{const nama=(F('f_pick').value||'').trim();if(!nama){alert('Nama perusahaan wajib diisi');return;}
 if(!F('f_kec').value){alert('Kecamatan wajib dipilih');return;}
 const eid=F('f_id').value;const id=eid||('r'+Date.now());const existing=eid?REPORTS.find(r=>r.id===eid):null;
 const rep={id,nama,alamat:F('f_alamat').value.trim(),kecamatan:F('f_kec').value,jenis:F('f_jenis').value.trim(),
  pj:F('f_pj').value.trim(),cp:F('f_cp').value.trim(),
  kb_dd:+F('f_kb_dd').value||0,kb_ld:+F('f_kb_ld').value||0,
  kb:(+F('f_kb_dd').value||0)+(+F('f_kb_ld').value||0),air:+F('f_air').value||0,ab:+F('f_ab').value||0,
  bbm:F('f_bbm').value.trim(),kondisi:F('f_kondisi').value.trim(),lain:F('f_lain').value.trim(),
  petugas:F('f_petugas').value.trim(),tgl:F('f_tgl').value.trim(),
  izin_sda:pendingFiles.izin_sda||(existing&&existing.izin_sda)||null,
  izin_iup:pendingFiles.izin_iup||(existing&&existing.izin_iup)||null,
  izin_lain:pendingFiles.izin_lain||(existing&&existing.izin_lain)||null};
 if(eid){REPORTS[REPORTS.findIndex(r=>r.id===eid)]=rep;}else REPORTS.push(rep);
 /* sinkron indikasi jenis pajak perusahaan dari isi laporan + kata kunci jenis usaha */
 (function(){const ex=byName[normName(nama)];const cl=classifyJenis(rep.jenis);
  const flags={};
  if(rep.ab>0||cl.ab)flags.ab=1; if(rep.kb>0||cl.kb)flags.kb=1; if(rep.air>0||cl.air)flags.air=1; if(cl.bbm||rep.bbm)flags.bbm=1;
  if(ex){const cur=ex.origin==='base'?(POT.edits[ex.id]||{}):null;const tgt=ex;
   const upd={};Object.keys(flags).forEach(k=>{if((+tgt[k]||0)===0)upd[k]=1;});
   if(Object.keys(upd).length){upd.upd=todayStr();
    if(ex.origin==='base')POT.edits[ex.id]={...(POT.edits[ex.id]||{}),...upd};
    else{const i=POT.added.findIndex(x=>x.id===ex.id);if(i>=0)POT.added[i]={...POT.added[i],...upd};}
    savePot();buildCompanies();}}
  else{POT.added.push({n:nama.toUpperCase(),k:rep.kecamatan,a:rep.alamat,bu:'',j:rep.jenis,tel:'',em:'',
    ab:flags.ab?Math.max(1,rep.ab):rep.ab||0,kb:flags.kb?Math.max(1,rep.kb):rep.kb||0,
    air:flags.air?Math.max(1,rep.air):rep.air||0,bbm:flags.bbm?1:0,u:0,det:[],id:'u'+Date.now(),upd:todayStr()});
   savePot();buildCompanies();}})();
 saveReports();RIDX=reportIndex();pendingFiles={};refreshAll();resetForm();
 syncSaveReport(rep);
 alert('Laporan tersimpan: '+nama+(SHARED?'\n☁️ Disinkronkan ke semua perangkat.':''));};
F('f_reset').onclick=resetForm;
function resetForm(){['f_pick','f_alamat','f_jenis','f_pj','f_cp','f_bbm','f_kondisi','f_lain','f_petugas','f_tgl','f_id'].forEach(i=>F(i).value='');
 F('f_kec').value='';F('f_kb_dd').value=0;F('f_kb_ld').value=0;F('f_air').value=0;F('f_ab').value=0;F('f_izin_sda').value='';F('f_izin_iup').value='';F('f_izin_lain').value='';pendingFiles={};}
const rq=F('rq');rq.addEventListener('input',renderReports);
function renderReports(){const q=rq.value.trim().toUpperCase();
 const list=REPORTS.filter(r=>!q||r.nama.toUpperCase().includes(q)||(r.kecamatan||'').toUpperCase().includes(q));
 F('rcount').textContent=REPORTS.length;let h='';
 list.slice().reverse().forEach(r=>{h+=`<div class="rcard"><div class="rn">${r.nama}</div>
  <div class="rm">${r.kecamatan||'-'} · ${r.jenis||'-'} · ${r.tgl||'tanpa tanggal'}</div>
  <div class="rbadges"><span class="mini" style="background:#E35410">AB ${r.ab||0}</span>
   <span class="mini" style="background:#2563EB">KB DD ${(r.kb_dd!==undefined?r.kb_dd:r.kb)||0}</span><span class="mini" style="background:#60A5FA">KB LD ${r.kb_ld||0}</span><span class="mini" style="background:#0E7C99">Air ${r.air||0}</span>
   ${r.izin_sda?'<span class="mini" style="background:#0E7C99">SDA</span>':''}${r.izin_iup?'<span class="mini" style="background:#8B3FD9">IUP</span>':''}${r.izin_lain?'<span class="mini" style="background:#7C3AED">LAIN</span>':''}</div>
  <div class="racts"><button data-e="${r.id}">✏️ Edit</button><button data-p="${r.id}">🖨️ Cetak PDF</button>
   ${(r.izin_sda||r.izin_iup||r.izin_lain)?`<button data-f="${r.id}">📎 Lampiran</button>`:''}
   <button class="del" data-d="${r.id}">🗑️ Hapus</button></div></div>`;});
 F('reportslist').innerHTML=h||'<div class="rm">Belum ada laporan.</div>';
 F('reportslist').querySelectorAll('[data-e]').forEach(b=>b.onclick=()=>editReport(REPORTS.find(x=>x.id===b.dataset.e)));
 F('reportslist').querySelectorAll('[data-p]').forEach(b=>b.onclick=()=>printReport(REPORTS.find(x=>x.id===b.dataset.p)));
 F('reportslist').querySelectorAll('[data-d]').forEach(b=>b.onclick=()=>{if(confirm('Hapus laporan ini?')){const _id=b.dataset.d;REPORTS=REPORTS.filter(x=>x.id!==_id);saveReports();RIDX=reportIndex();refreshAll();syncDeleteReport(_id);}});
 F('reportslist').querySelectorAll('[data-f]').forEach(b=>b.onclick=()=>{const r=REPORTS.find(x=>x.id===b.dataset.f);
  [['izin_sda','Izin SDA'],['izin_iup','IUP/IUJP'],['izin_lain','Perizinan Lainnya']].forEach(([k,lbl])=>{if(r[k]){
   const w=window.open();w.document.write(`<title>${lbl} - ${r.nama}</title><p style="font-family:sans-serif;padding:16px">Memuat lampiran…</p>`);
   loadAttachment(r,k).then(a=>{if(a&&a.data)w.document.body.innerHTML=`<iframe src="${a.data}" style="width:100%;height:100vh;border:0"></iframe>`;
    else w.document.body.innerHTML='<p style="font-family:sans-serif;padding:16px">Lampiran tidak ditemukan di penyimpanan bersama.</p>';});}});});}
function editReport(r){switchView('formview');F('f_pick').value=r.nama;F('f_kec').value=r.kecamatan||'';
 F('f_alamat').value=r.alamat||'';F('f_jenis').value=r.jenis||'';F('f_pj').value=r.pj||'';F('f_cp').value=r.cp||'';
 F('f_kb_dd').value=(r.kb_dd!==undefined?r.kb_dd:r.kb||0);F('f_kb_ld').value=r.kb_ld||0;F('f_air').value=r.air||0;F('f_ab').value=r.ab||0;F('f_bbm').value=r.bbm||'';
 F('f_kondisi').value=r.kondisi||'';F('f_lain').value=r.lain||'';F('f_petugas').value=r.petugas||'';F('f_tgl').value=r.tgl||'';F('f_id').value=r.id;}
function printReport(r){const rows=[['Nama Perusahaan',r.nama],['Alamat',r.alamat],['Kecamatan',r.kecamatan],['Jenis Usaha',r.jenis],
  ['Penanggung Jawab',r.pj],['Contact Person',r.cp],
  ['Potensi Kend. Bermotor Dalam Daerah',((r.kb_dd!==undefined?r.kb_dd:r.kb)||0)+' unit'],
  ['Potensi Kend. Bermotor Luar Daerah',(r.kb_ld||0)+' unit'],
  ['Potensi Air Permukaan',(r.air||0)+' (m³/volume)'],['Potensi Alat Berat',(r.ab||0)+' unit'],
  ['Izin Pengusahaan SDA',r.izin_sda?('Ada — '+r.izin_sda.name):'Tidak ada'],['IUP / IUJP',r.izin_iup?('Ada — '+r.izin_iup.name):'Tidak ada'],
  ['Perizinan Lainnya',r.izin_lain?('Ada — '+r.izin_lain.name):'Tidak ada'],
  ['Pembelian Bahan Bakar',r.bbm],['Uraian Kondisi Lapangan',r.kondisi],['Dan lain-lain',r.lain]]
  .map(([k,v])=>`<tr><td class="l">${k}</td><td>${v||'-'}</td></tr>`).join('');
 document.getElementById('printArea').innerHTML=`<div class="p-head"><h2>LAPORAN HASIL PENDATAAN LAPANGAN</h2>
  <div>UPTD Pelayanan Pajak dan Retribusi Daerah Wilayah Kota Samarinda</div>
  <div>Badan Pendapatan Daerah Provinsi Kalimantan Timur</div></div>
  <table class="p-tbl"><tbody>${rows}</tbody></table>
  <div class="p-sign">Samarinda, ${r.tgl||'..................'}<br>Petugas Pendata,<br><br><br><br><b>${r.petugas||'..........................'}</b></div>`;
 window.print();}
F('exp').onclick=()=>{const blob=new Blob([JSON.stringify({reports:REPORTS,potensi:POT},null,2)],{type:'application/json'});
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='sipotda_backup_samarinda.json';a.click();};
F('imp').addEventListener('change',e=>{const f=e.target.files[0];if(!f)return;const r=new FileReader();
 r.onload=()=>{try{const o=JSON.parse(r.result);
  if(Array.isArray(o)){const ids=new Set(REPORTS.map(x=>x.id));o.forEach(x=>{if(!ids.has(x.id))REPORTS.push(x);});}
  else{if(o.reports){const ids=new Set(REPORTS.map(x=>x.id));o.reports.forEach(x=>{if(!ids.has(x.id))REPORTS.push(x);});}
   if(o.potensi){POT.added=POT.added.concat((o.potensi.added||[]).filter(a=>!POT.added.find(b=>b.id===a.id)));POT.edits={...POT.edits,...(o.potensi.edits||{})};POT.lastImport=o.potensi.lastImport||POT.lastImport;}}
  saveReports();savePot();RIDX=reportIndex();buildCompanies();refreshAll();
  if(SHARED){(async()=>{for(const r of REPORTS){if(!REPKEY[r.id])await syncSaveReport(r);}})();}
  alert('Impor selesai.'+(SHARED?' Data disinkronkan ke semua perangkat.':''));}catch(err){alert('File JSON tidak valid.');}};
 r.readAsText(f);});

function switchView(v){document.querySelectorAll('.view').forEach(s=>s.classList.toggle('active',s.id===v));
 document.querySelectorAll('.tab').forEach(t=>t.classList.toggle('active',t.dataset.v===v));
 if(v==='mapview')setTimeout(()=>map.invalidateSize(),80);if(v==='dbview')renderDB();}
document.querySelectorAll('.tab').forEach(t=>t.onclick=()=>switchView(t.dataset.v));
function refreshAll(){renderStats();drawKec();if(selKec)selectKec(selKec);else renderKecList();
 renderReports();renderDB();refreshDatalist();
 if(curDetail&&detail.classList.contains('open'))showDetail(byName[normName(curDetail.n)]||curDetail);}
const sw=document.getElementById('storagewarn');
if(SHARED){sw.style.display='block';
 sw.innerHTML='☁️ <b>Mode bersama aktif:</b> laporan, revisi database, dan lampiran otomatis tersinkron real-time ke seluruh perangkat yang membuka aplikasi/link yang sama — dan <b>terlihat oleh semua penggunanya</b>.';}
else if(!HASLS){sw.style.display='block';}
else{sw.style.display='block';sw.innerHTML='📴 <b>Mode lokal:</b> file ini dibuka dari unduhan, data hanya tersimpan di perangkat ini. Untuk sinkron antar-perangkat, buka aplikasi lewat <b>link Artifact Claude yang sama</b> di tiap perangkat.';}
renderStats();drawKec();renderKecList();renderReports();renderDB();startSync();


/* ==================================================================== */
