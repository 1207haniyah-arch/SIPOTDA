/* ===============  MODUL KENDARAAN BERMOTOR (modular)  =============== */
/* ==================================================================== */
/* Modul ini ditambahkan tanpa mengubah alur kerja modul Perusahaan.
   Seluruh state & fungsi diberi awalan V_/veh agar tidak bentrok.       */

const VKJ = VEH.byKecJen;   /* jumlah unit per kecamatan × jenis (eksak) */

/* ---------- util angka & format ---------- */
const V_fmt = n => Math.round(+n||0).toLocaleString('id-ID');
function V_rp(v){return 'Rp '+V_fmt(Math.round(+v||0));}
function V_rpS(v){v=+v||0;const a=Math.abs(v);
 const f=(x,d)=>x.toFixed(d).replace('.',',');
 if(a>=1e12)return 'Rp '+f(v/1e12,2)+' T';
 if(a>=1e9) return 'Rp '+f(v/1e9,2)+' M';
 if(a>=1e6) return 'Rp '+f(v/1e6,1)+' jt';
 return 'Rp '+V_fmt(v);}
function V_pct(a,b){return b?(a/b*100):0;}
function V_p1(x){return (Math.round(x*10)/10).toString().replace('.',',')+'%';}
const V_MON=['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
const V_MONL=['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
function V_ymLabel(idx){const y=Math.floor(idx/12),m=idx%12;return V_MON[m]+' '+String(y).slice(2);}
function V_ymFull(idx){const y=Math.floor(idx/12),m=idx%12;return V_MONL[m]+' '+y;}

/* ---------- kalender: bucket dihitung terhadap HARI INI (bukan hardcode) ---------- */
function V_nowIdx(){const d=new Date();return d.getFullYear()*12+d.getMonth();}
function V_ymIdx(s){const p=s.split('-');return (+p[0])*12+((+p[1])-1);}
function V_dateIdx(s){if(!s)return null;const p=s.split('-');return (+p[0])*12+((+p[1])-1);}
/* ---- normalisasi tarif PKB agar tampilan konsisten (1,75% lama / 0,8% baru) ----
   Server kadang mengirim 0.018 (salah ketik dari 0.0175) atau kosong; nilai
   dirapikan di sisi tampilan supaya tidak pernah muncul "1,8%". */
function V_tarifLama(meta){
  var t = meta && typeof meta.tarif_lama==='number' ? meta.tarif_lama : null;
  if(t===null || t<=0) return 0.0175;
  if(Math.abs(t-0.018)<1e-6) return 0.0175;   /* koreksi 1,8% -> 1,75% */
  return t;
}
function V_tarifBaru(meta){
  var t = meta && typeof meta.tarif_baru==='number' ? meta.tarif_baru : null;
  if(t===null || t<=0) return 0.008;
  return t;
}
/* format persen khusus tarif: 1 desimal, koma, tanda % */
function V_pTarif(x){ return (Math.round(x*100)/100).toString().replace('.',',')+'%'; }


/* ================= KOREKSI WILAYAH (kecamatan & kelurahan) =================
   V_W menyimpan seluruh perbaikan yang dibuat pengguna. Agregat dihitung ulang
   dari data dasar + koreksi ini, sehingga hasilnya BENAR-BENAR terakumulasi
   ke kecamatan/kelurahan tujuan, bukan sekadar mengganti label baris.        */
let V_ROWMAP={};
const VWKEY='sipotda_wilayah_v1';
let V_W=(function(){try{return JSON.parse(localStorage.getItem(VWKEY))||null;}catch(e){return null;}})()
        ||{kecAdd:[],kelAdd:[],alloc:[],rows:{},kelAlloc:[]};
V_W.kecAdd=V_W.kecAdd||[];V_W.kelAdd=V_W.kelAdd||[];V_W.alloc=V_W.alloc||[];
V_W.rows=V_W.rows||{};V_W.kelAlloc=V_W.kelAlloc||[];
function V_saveW(){
 try{localStorage.setItem(VWKEY,JSON.stringify(V_W));}catch(e){}
 if(typeof SHARED!=='undefined'&&SHARED){try{sSet('wilayah',V_W);}catch(e){}}
 V_clearCache(); V_rebuildKecList();
}
function V_clearCache(){Object.keys(V_CACHE).forEach(k=>delete V_CACHE[k]);}

/* agregat kecamatan SETELAH koreksi: {n,pokok,denda,m} */
function V_kecRaw(k){
 const base=VEH.byKec[k];
 const o={n:0,pokok:0,denda:0,m:{}};
 const addAgg=(src,f)=>{ if(!src)return;
  o.n+=src.n*f; o.pokok+=src.pokok*f; o.denda+=src.denda*f;
  for(const ym in src.m){const v=src.m[ym];const t=o.m[ym]||(o.m[ym]=[0,0,0]);
   t[0]+=v[0]*f; t[1]+=v[1]*f; t[2]+=v[2]*f;} };
 addAgg(base,1);
 /* alokasi massal: pindahkan proporsi dari asal ke tujuan */
 V_W.alloc.forEach(a=>{
  const src=VEH.byKec[a.from]; if(!src||!src.n)return;
  const f=Math.min(1,(+a.n||0)/src.n);
  if(a.from===k)addAgg(src,-f);
  if(a.to===k)  addAgg(src, f);
 });
 /* koreksi per baris: tepat 1 unit, memakai nilai riil baris tsb */
 const addRow=(r,sg)=>{ o.n+=sg; o.pokok+=sg*r.pokok; o.denda+=sg*r.denda;
  const ym=r.jt?r.jt.slice(0,7):null; if(!ym)return;
  const t=o.m[ym]||(o.m[ym]=[0,0,0]); t[0]+=sg; t[1]+=sg*r.pokok; t[2]+=sg*r.denda; };
 for(const nopol in V_W.rows){
  const r=V_ROWMAP[nopol]; if(!r)continue;
  const to=V_W.rows[nopol].kec||r.kec0;
  if(r.kec0===k && to!==k)addRow(r,-1);
  if(to===k && r.kec0!==k)addRow(r, 1);
 }
 if(o.n<0)o.n=0;
 return o;
}
/* daftar kecamatan ikut yang ditambahkan pengguna */
let V_KECALL=[], V_KEC10=[];
function V_rebuildKecList(){
 const extra=V_W.kecAdd.map(x=>x.nama);
 const inti=VEH.meta.kec10.concat(extra);
 V_KEC10 =inti.filter(k=>V_kecRaw(k).n>0.5);
 V_KECALL=inti.concat(['Tidak diketahui','Luar Samarinda']).filter(k=>V_kecRaw(k).n>0.5);
}
/* koordinat peta: bawaan atau yang diisi pengguna */
function V_kecCoord(k){
 if(typeof KECC!=='undefined'&&KECC[k])return KECC[k];
 const a=V_W.kecAdd.find(x=>x.nama===k);
 if(a&&a.lat!=null&&a.lng!=null)return [a.lat,a.lng];
 return [-0.49,117.145];
}

/* ---------- status "Lapor Jual" / non-aktif ----------
   Sumber Excel tidak memuat kolom lapor jual/mutasi. Modul tetap MENDUKUNG-nya:
   nomor polisi yang ditandai non-aktif disimpan & langsung mengubah seluruh KPI. */
const VLKEY='sipotda_veh_lapor_v1';
let VLAPOR = (function(){try{return JSON.parse(localStorage.getItem(VLKEY))||{};}catch(e){return {};}})();
function V_saveLapor(){try{localStorage.setItem(VLKEY,JSON.stringify(VLAPOR));}catch(e){}
 if(typeof SHARED!=='undefined'&&SHARED){try{sSet('vehlapor',VLAPOR);}catch(e){}}}
function V_isAktif(nopol){return !VLAPOR[nopol];}
function V_nonAktifCount(){return Object.keys(VLAPOR).length;}

/* ---------- agregasi bucket dari histogram bulanan ---------- */
function V_z(){return {n:0,pokok:0,denda:0};}
function V_add(a,v){a.n+=v[0];a.pokok+=v[1];a.denda+=v[2];return a;}
function V_sum(){const o=V_z();for(const a of arguments){o.n+=a.n;o.pokok+=a.pokok;o.denda+=a.denda;}return o;}

/* Kategori status pajak (relatif hari ini):
   belum = jatuh tempo di masa depan | ini = jatuh tempo bulan berjalan
   t1 = telat <1 th | t2 = telat 1-2 th | t3 = telat 2-5 th | x5 = telat >5 th
   x5 dianggap DI LUAR POTENSI (kendaraan lama/tak tertagih) bila mode potensial aktif. */
const V_POTMAX=60;   /* batas potensi: 60 bulan = 5 tahun */
let V_potOnly=false; /* toggle "Kendaraan Potensial (<=5 th)" */

/* ---- SISTEM PITA (−2/+9 bulan) untuk daftar & drill-down kendaraan ----
   d = selisih bulan dari jatuh tempo ke hari ini (bulat).
   Pemetaan konsisten dengan kartu Status Kendaraan & agregat_potensi():
     belum · ini(bulan ini) · telat9(1–9 bln) · pita1..pita5 · daluwarsa   */
/* umur_bulan sadar tanggal, meniru age() Postgres di v_pkb_hitung: baru
   genap 1 bulan kalau tanggal-hari-ini sudah melewati tanggal jatuh tempo,
   bukan sekadar selisih angka bulan kalender. pita_max default 5 sesuai
   parameter sipotda_param.pita_daluwarsa saat ini. */
function V_pitaOf(jt, pitaMax){
  if(!jt) return '?';
  const pm = (pitaMax===undefined||pitaMax===null) ? 5 : pitaMax;
  const p = jt.split('-'); const jy=+p[0], jm=+p[1], jd=+p[2];
  const now = new Date(); const cy=now.getFullYear(), cm=now.getMonth()+1, cd=now.getDate();
  if (jy>cy || (jy===cy && jm>cm)) return 'belum';
  if (jy===cy && jm===cm) return 'bulan_ini';
  let y=cy-jy, m=cm-jm, dd=cd-jd;
  if (dd<0) m -= 1;
  if (m<0){ m += 12; y -= 1; }
  const umurBulan = y*12+m;
  const pita = Math.floor((umurBulan+2)/12);
  if (pita<=0) return 'telat9';
  if (pita<=pm) return 'pita'+pita;
  return 'daluwarsa';
}
/* label & kelas warna tiap kode pita untuk tabel/detail */
const V_PITALAB = {
  belum:['Belum jatuh tempo','ok'], bulan_ini:['Jatuh tempo bulan ini','due'],
  telat9:['Telat 1–9 bulan','soon'],
  pita1:['Tunggakan 1 tahun','late'], pita2:['Tunggakan 2 tahun','late'],
  pita3:['Tunggakan 3 tahun','late'], pita4:['Tunggakan 4 tahun','late'],
  pita5:['Tunggakan 5 tahun','late'], daluwarsa:['Daluwarsa (>5 th 9 bln)','late'],
  '?':['-','']
};
/* kode pita yang tergolong "menunggak" (semua telat) */
const V_PITA_MN = ['telat9','pita1','pita2','pita3','pita4','pita5','daluwarsa'];
/* pemetaan kode LAMA (t1/t2/t3/x5) -> kode pita, untuk drill-down dari VEH */
const V_LAMA2PITA = { belum:'belum', ini:'bulan_ini', t1:'telat9', t2:'pita2', t3:'pita3', x5:'daluwarsa', mn:'mn' };
function V_buckets(m){
 const NW=V_nowIdx();
 const o={belum:V_z(),ini:V_z(),t1:V_z(),t2:V_z(),t3:V_z(),x5:V_z()};
 for(const k in m){
  if(k==='0000-00')continue;
  const d=NW-V_ymIdx(k), v=m[k];
  const b = d<0?'belum' : d===0?'ini' : d<12?'t1' : d<24?'t2' : d<V_POTMAX?'t3' : 'x5';
  V_add(o[b],v);
 }
 return o;
}
/* ringkasan lengkap sebuah agregat {n,pokok,denda,m}.
   Seluruh total diturunkan dari bucket agar mode potensial konsisten. */
function V_stat(agg){
 if(!agg)agg={n:0,pokok:0,denda:0,m:{}};
 const adaBucket = agg.m && Object.keys(agg.m).length>0;
 const b=V_buckets(agg.m||{});
 const inPot=V_potOnly;
 const late = inPot ? V_sum(b.t1,b.t2,b.t3) : V_sum(b.t1,b.t2,b.t3,b.x5);
 let tot  = inPot ? V_sum(b.belum,b.ini,b.t1,b.t2,b.t3) : V_sum(b.belum,b.ini,b.t1,b.t2,b.t3,b.x5);
 /* FIX: kalau agregatnya nggak punya breakdown bucket bulanan sama
    sekali (mis. VEH.byOwn -- cuma {n,pokok,denda} polos, tanpa m),
    dulu tot selalu jadi 0 walau n/pokok aslinya ada. Sekarang pakai
    n/pokok/denda apa adanya sbg total kalau memang tidak ada bucket
    utk dipecah -- bucket cuma perlu buat rincian tepat-waktu/menunggak,
    bukan syarat buat total keseluruhan. Aggregat yang MEMANG punya m
    (kecamatan/jenis dst) perilakunya sama sekali tidak berubah. */
 if(!adaBucket && (agg.n||agg.pokok||agg.denda)){
   tot = {n:agg.n||0, pokok:agg.pokok||0, denda:agg.denda||0};
 }
 const jatuhTempo=V_sum(late,b.ini);
 return {
  n:tot.n, pokok:tot.pokok, denda:tot.denda,
  b:b, menunggak:late, jatuhTempo:jatuhTempo,
  tepat:b.belum,
  x5:b.x5,                                     /* kendaraan >5 th (di luar potensi) */
  nAll:agg.n||0, pokokAll:agg.pokok||0,        /* nilai tanpa filter potensi */
  tunggakanRp: late.pokok+late.denda,
  potensiJT: jatuhTempo.pokok
 };
}

/* cache ringkasan — kunci ikut mode potensial agar toggle selalu akurat */
const V_CACHE={};
const V_ck=p=>p+(V_potOnly?'|P':'|A');
/* ── Gabungan "Tidak diketahui" + "Luar Samarinda" ───────────────────────
   Dua kecamatan semu ini digabung jadi SATU baris tampilan di semua
   ranking/breakdown per kecamatan (Top 3 Kecamatan, Ranking Kecamatan,
   Potensi PKB Setahun per Kecamatan, Tunggakan per Kecamatan), supaya
   tidak muncul terpisah-pisah dan bersaing sebagai 2 baris kecil.
   Insight Otomatis sengaja TIDAK memilih baris gabungan ini sebagai
   pemenang (lihat filter V_KEC_GAB_LABEL di bagian insight). */
const V_KEC_UNKNOWN = ['Tidak diketahui','Luar Samarinda'];
const V_KEC_GAB_LABEL = 'Tidak diketahui / Luar Samarinda';
function V_kecRawGabungan(){
  const o={n:0,pokok:0,denda:0,m:{}};
  V_KEC_UNKNOWN.forEach(k=>{
    const src=V_kecRaw(k);
    o.n+=src.n; o.pokok+=src.pokok; o.denda+=src.denda;
    for(const ym in src.m){const v=src.m[ym];const t=o.m[ym]||(o.m[ym]=[0,0,0]);
     t[0]+=v[0]; t[1]+=v[1]; t[2]+=v[2];}
  });
  return o;
}
/* daftar kecamatan untuk TAMPILAN (ranking/chart): 10 kecamatan asli +
   1 baris gabungan "Tidak diketahui / Luar Samarinda" (kalau ada isinya) */
function V_kecDisplayList(){
  const list = V_KEC10.slice();
  if (V_kecRawGabungan().n > 0.5) list.push(V_KEC_GAB_LABEL);
  return list;
}
/* gabung map {kecamatan: number} — dipakai utk data live spt
   V_KEND_KOTA.dist.per_kecamatan / per_kecamatan_pokok */
function V_gabKecMapNum(map){
  if (!map) return map;
  const out={}; let g=0, has=false;
  for (const k in map){
    if (V_KEC_UNKNOWN.includes(k)){ g+=map[k]||0; has=true; }
    else out[k]=map[k];
  }
  if (has) out[V_KEC_GAB_LABEL]=g;
  return out;
}
/* gabung map {kecamatan: {unit,rp}} — dipakai utk data live spt
   V_KEND_KOTA.tunggakan.per_kecamatan */
function V_gabKecMap(map){
  if (!map) return map;
  const out={}; let gu=0, gr=0, has=false;
  for (const k in map){
    if (V_KEC_UNKNOWN.includes(k)){
      const v=map[k]||{unit:0,rp:0}; gu+=v.unit||0; gr+=v.rp||0; has=true;
    } else out[k]=map[k];
  }
  if (has) out[V_KEC_GAB_LABEL]={unit:gu,rp:gr};
  return out;
}
/* gabung map {kecamatan: {semua:{unit,rp}, potensial:{unit,rp}}} —
   dipakai utk RPC potensi_setahun_kecamatan() (V_POTKEC) */
function V_gabKecMapModed(map){
  if (!map) return map;
  const out={}; const g={semua:{unit:0,rp:0},potensial:{unit:0,rp:0}}; let has=false;
  for (const k in map){
    if (V_KEC_UNKNOWN.includes(k)){
      has=true;
      ['semua','potensial'].forEach(m=>{
        const v=(map[k]&&map[k][m])||{unit:0,rp:0};
        g[m].unit+=v.unit||0; g[m].rp+=v.rp||0;
      });
    } else out[k]=map[k];
  }
  if (has) out[V_KEC_GAB_LABEL]=g;
  return out;
}
/* gabung map {kecamatan: {unit_berjalan,pot_berjalan,unit_tunggak,pot_tunggak}}
   — dipakai utk V_POT.data.byKec (agregat_potensi(), sumber KPI) */
function V_gabKecMapBJ(map){
  if (!map) return map;
  const out={}; const g={unit_berjalan:0,pot_berjalan:0,unit_tunggak:0,pot_tunggak:0}; let has=false;
  for (const k in map){
    if (V_KEC_UNKNOWN.includes(k)){
      has=true;
      const v=map[k]||{};
      g.unit_berjalan+=v.unit_berjalan||0; g.pot_berjalan+=v.pot_berjalan||0;
      g.unit_tunggak+=v.unit_tunggak||0;   g.pot_tunggak+=v.pot_tunggak||0;
    } else out[k]=map[k];
  }
  if (has) out[V_KEC_GAB_LABEL]=g;
  return out;
}
/* gabung map {kecamatan: {"<tahun>"|"sebelum_<tahun>": {unit,rp}}} —
   dipakai utk RPC tunggakan_per_tahun_kecamatan() (V_TGTH) */
function V_gabKecMapYears(map){
  if (!map) return map;
  const out={}; const g={}; let has=false;
  for (const k in map){
    if (V_KEC_UNKNOWN.includes(k)){
      has=true;
      const m=map[k]||{};
      for (const yk in m){
        const v=m[yk]||{unit:0,rp:0};
        if (!g[yk]) g[yk]={unit:0,rp:0};
        g[yk].unit+=v.unit||0; g[yk].rp+=v.rp||0;
      }
    } else out[k]=map[k];
  }
  if (has) out[V_KEC_GAB_LABEL]=g;
  return out;
}
function V_kecStat(k){
  if (k===V_KEC_GAB_LABEL){const c=V_ck('kGAB');return V_CACHE[c]||(V_CACHE[c]=V_stat(V_kecRawGabungan()));}
  const c=V_ck('k'+k);return V_CACHE[c]||(V_CACHE[c]=V_stat(V_kecRaw(k)));}
function V_jenStat(j){const c=V_ck('j'+j);return V_CACHE[c]||(V_CACHE[c]=V_stat(VEH.byJen[j]));}
function V_ownStat(o){const c=V_ck('o'+o);return V_CACHE[c]||(V_CACHE[c]=V_stat(VEH.byOwn[o]));}
function V_platStat(p){const c=V_ck('p'+p);return V_CACHE[c]||(V_CACHE[c]=V_stat(VEH.byPlat[p]));}
function V_bbmStat(b){const c=V_ck('b'+b);return V_CACHE[c]||(V_CACHE[c]=V_stat(VEH.byBbm[b]));}
function V_allStat(){const c=V_ck('all');if(V_CACHE[c])return V_CACHE[c];
 /* total kota = penjumlahan seluruh kecamatan (agar koreksi ikut terhitung) */
 const tot={n:0,pokok:0,denda:0,m:{}};
 VEH.meta.kec10.concat(V_W.kecAdd.map(x=>x.nama),['Tidak diketahui','Luar Samarinda']).forEach(k=>{
  const a=V_kecRaw(k); tot.n+=a.n; tot.pokok+=a.pokok; tot.denda+=a.denda;
  for(const ym in a.m){const v=a.m[ym];const t=tot.m[ym]||(tot.m[ym]=[0,0,0]);
   t[0]+=v[0];t[1]+=v[1];t[2]+=v[2];}});
 return V_CACHE[c]=V_stat(tot);}

V_rebuildKecList();
/* Opsen PKB/BBN1 Kaltim = 66% dari pokok (Perda Opsen, berlaku sejak
   Jan 2025). Dihitung di sini (client-side) karena database SIPOTDA
   belum menyimpan nilai opsen tersendiri -- data mentah SMD baru mulai
   menyertakan kolom opsen sejak Juli 2026, dan rasionya konsisten 66%
   pada seluruh data itu (dicek langsung dari file SMD_Juli_2026.xlsx:
   pkb_opsen_pok/bea_pkb_pok rata-rata 0.6600, bbn1_opsen_pok/bea_bbn1_pok
   = 0.6600 tepat). Kalau tarifnya berubah di kemudian hari, ubah angka
   ini saja -- semua export ikut menyesuaikan otomatis. */
const V_TARIF_OPSEN = 0.66;
/* Opsen HANYA berlaku untuk PKB tarif baru (0,8%), efektif sejak
   5 Januari 2025. Sebelum itu (tarif lama 1,75%) TIDAK ADA komponen
   opsen sama sekali -- jangan tempel 66% ke pokok yang masa pajaknya
   sebelum tanggal ini. */
const V_CUTOFF_OPSEN = new Date(2025, 0, 5); // 5 Januari 2025
function V_kenaOpsen(tgl){
  if (!tgl) return false;
  const d = (tgl instanceof Date) ? tgl : new Date(tgl);
  return !isNaN(d) && d >= V_CUTOFF_OPSEN;
}
const V_JEN   = VEH.meta.jenOrder.filter(j=>VEH.byJen[j]&&VEH.byJen[j].n>0);
const V_JLAB  = j => (VEH.meta.jenLabel[j]||j)+' ('+j+')';
const V_OWN   = ['Pribadi','Swasta','Pemerintah','BUMN'].filter(o=>VEH.byOwn[o]&&VEH.byOwn[o].n>0);
const V_PLAT  = ['Hitam','Putih','Kuning','Merah','Tidak diketahui'].filter(p=>VEH.byPlat[p]&&VEH.byPlat[p].n>0);
const V_BBM   = VEH.meta.bbmOrder.filter(b=>VEH.byBbm[b]&&VEH.byBbm[b].n>0);
const V_PLATC = {Hitam:'#1A1206',Putih:'#94A3B8',Kuning:'#E8931B',Merah:'#D81E4A','Tidak diketahui':'#94A3B8'};
const V_BBMC  = {Bensin:'#E35410',Solar:'#8B3FD9',Gas:'#0E7C99',Listrik:'#0B9160','Tidak diketahui':'#94A3B8'};

/* ---------- komponen render kecil ---------- */
function V_kpi(v,l,x,cls){return `<div class="kpi ${cls||''}"><div class="v">${v}</div><div class="l">${l}</div>${x?`<div class="x">${x}</div>`:''}</div>`;}
/* r.dt/r.dv = dimensi & nilai drill-down (kec|jen|own|bk) */
function V_chart(rows,opt){
 opt=opt||{};const max=Math.max(1,...rows.map(r=>r.v));
 return `<div class="chart ${opt.compact?'compact':''}">`+rows.map(r=>{
  const dr=r.dt?` data-dt="${r.dt}" data-dv="${r.dv}" title="Klik untuk lihat daftar kendaraan: ${r.dv}"`:'';
  return `<div class="crow${r.dt?' drill':''}"${dr}><span class="cn">${r.nm}</span>
   <span class="ct"><i style="width:${Math.max(1.5,r.v/max*100)}%${r.c?`;background:${r.c}`:''}"></i></span>
   <span class="cv">${r.lab!==undefined?r.lab:V_fmt(r.v)}</span></div>`;}).join('')+`</div>`;
}
function V_ranks(rows){return `<div class="ranks">`+rows.map((r,i)=>
 `<div class="rk${r.dt?' drill':''}"${r.dt?` data-dt="${r.dt}" data-dv="${r.dv}"`:''}>
   <span class="no ${i===0?'top':''}">${i+1}</span><span class="rn">${r.nm}</span><span class="rv">${r.v}</span></div>`).join('')+`</div>`;}
function V_ins(icon,title,msg,extra,dt,dv){return `<div class="ins${dt?' drill':''}"${dt?` data-dt="${dt}" data-dv="${dv}"`:''}>
 <div class="ic">${icon}</div><div>
 <div class="it">${title}</div><div class="im">${msg}</div>${extra?`<div class="ix">${extra}</div>`:''}</div></div>`;}
/* pasang handler drill-down pada seluruh elemen ber-atribut data-dt */
function V_bindDrill(root){
 (root||document).querySelectorAll('[data-dt]').forEach(el=>{
  el.onclick=e=>{e.stopPropagation();V_drill(el.dataset.dt,el.dataset.dv);};});
}
