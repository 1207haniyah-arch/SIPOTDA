/* ================= DASHBOARD KENDARAAN ================= */
let V_kecF='';            /* filter kecamatan dashboard */
let V_mapOn=false, V_map=null, V_mapLayer=null;

function V_scope(){ return V_kecF ? V_kecStat(V_kecF) : V_allStat(); }
function V_scopeLabel(){ return V_kecF||'Seluruh Samarinda'; }

/* trend: 18 bulan ke belakang + 9 bulan ke depan */
function V_trendRows(m){
 const NW=V_nowIdx(), from=NW-18, to=NW+9, out=[];
 for(let i=from;i<=to;i++)out.push({i:i,n:0,pokok:0});
 for(const k in m){ if(k==='0000-00')continue;
  const idx=V_ymIdx(k); if(idx<from||idx>to)continue;
  const o=out[idx-from]; o.n+=m[k][0]; o.pokok+=m[k][1]; }
 return out;
}
function V_trendSVG(rows){
 const NW=V_nowIdx(), W=1000, H=150, pad=24;
 const max=Math.max(1,...rows.map(r=>r.n));
 const bw=(W-pad*2)/rows.length;
 let bars='',labs='';
 rows.forEach((r,i)=>{
  const h=(r.n/max)*(H-pad-18), x=pad+i*bw, y=H-18-h;
  const past=r.i<NW, cur=r.i===NW;
  const col=cur?'#2563EB':(past?'#D81E4A':'#0B9160');
  bars+=`<rect x="${x+1.5}" y="${y}" width="${Math.max(2,bw-3)}" height="${Math.max(1,h)}" rx="2" fill="${col}">
   <title>${V_ymFull(r.i)}: ${V_fmt(r.n)} kendaraan · ${V_rpS(r.pokok)}</title></rect>`;
  if(i%3===0||cur)labs+=`<text x="${x+bw/2}" y="${H-5}" text-anchor="middle" font-size="9" fill="#5A6E68" font-weight="${cur?800:600}">${V_ymLabel(r.i)}</text>`;
 });
 return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
  <line x1="${pad}" y1="${H-18}" x2="${W-pad}" y2="${H-18}" stroke="#DAE4E1" stroke-width="1"/>${bars}${labs}</svg>`;
}

/* ── Total/Aktif/Tidak Aktif + Status Pajak (6 bucket) LIVE dari
   database (bukan VEH beku). Dipicu otomatis di awal renderVehDash();
   saat hasilnya datang, render ulang sekali. Digabung jadi 1 pasang
   fetch (2 RPC, dipanggil bareng) per kecamatan yg sedang difilter. */
let V_KEND = { siap:false, kecPakai:undefined, data:null, bucket:null, komp:null, listrik:null };
let V_KEND_memuat = false; /* penjaga supaya tidak dipanggil dobel/numpuk */
let V_KEND_KOTA = { siap:false, dist:null, tunggakan:null };
let V_KOMPWIL = { siap:false, data:null, memuat:false, err:'' };
let V_POTSETAHUN = { siap:false, data:null, memuat:false, err:'' };

async function V_ambilKomposisiWilayah(){
  if (!(typeof V_srvAktif === 'function' && V_srvAktif())){ V_KOMPWIL.siap=false; V_KOMPWIL.err='offline'; return false; }
  V_KOMPWIL.memuat = true;
  try{
    const res = await fetch(V_sbUrl('/rest/v1/rpc/komposisi_per_wilayah_live'), { method:'POST', headers:V_sbHead(), body:'{}' });
    if (!res.ok){ V_KOMPWIL.err = 'HTTP '+res.status; V_KOMPWIL.siap=false; return false; }
    V_KOMPWIL.data = await res.json(); V_KOMPWIL.siap = true; V_KOMPWIL.err = '';
    return true;
  }catch(err){ V_KOMPWIL.err = err.message||String(err); V_KOMPWIL.siap=false; return false; }
  finally{ V_KOMPWIL.memuat = false; }
}

async function V_ambilPotensiSetahunJenisPlat(){
  if (!(typeof V_srvAktif === 'function' && V_srvAktif())){ V_POTSETAHUN.siap=false; V_POTSETAHUN.err='offline'; return false; }
  V_POTSETAHUN.memuat = true;
  try{
    const res = await fetch(V_sbUrl('/rest/v1/rpc/potensi_setahun_jenis_plat_live'), { method:'POST', headers:V_sbHead(), body:'{}' });
    if (!res.ok){ V_POTSETAHUN.err = 'HTTP '+res.status; V_POTSETAHUN.siap=false; return false; }
    V_POTSETAHUN.data = await res.json(); V_POTSETAHUN.siap = true; V_POTSETAHUN.err = '';
    return true;
  }catch(err){ V_POTSETAHUN.err = err.message||String(err); V_POTSETAHUN.siap=false; return false; }
  finally{ V_POTSETAHUN.memuat = false; }
}

let V_KEND_KOTA_memuat = false; /* dipertahankan spy V_KEND_KOTA.siap dst di render tetap kompatibel */
let V_BUNDEL_TIDAK_ADA = false; /* true kalau dashboard_kendaraan_bundel() belum di-deploy -> fallback ke cara lama */

/* ── PERBAIKAN PERFORMA ───────────────────────────────────────────────
   Sekarang SATU RPC (dashboard_kendaraan_bundel) membungkus 6 RPC lama
   jadi 1 request HTTP -- bukan 6 -- karena semuanya baca cache/tabel
   ber-index dalam hitungan milidetik di sisi database, jadi biaya utama
   yg tersisa murni jumlah round-trip jaringan. Kalau RPC gabungan ini
   belum dijalankan SQL-nya di Supabase (404), otomatis fallback ke cara
   lama (2 grup, 6 fetch) supaya dashboard tetap jalan. */
async function V_ambilKendaraanRingkas(kec){
  if (!V_srvAktif || !V_srvAktif()) return;
  if (V_KEND_memuat) return;
  V_KEND_memuat = true;
  try{
    if (!V_BUNDEL_TIDAK_ADA){
      const rb = await fetch(V_sbUrl('/rest/v1/rpc/dashboard_kendaraan_bundel'), {
        method:'POST', headers:V_sbHead(), body: JSON.stringify({ p_kecamatan: kec||null }) });
      if (rb.ok){
        const bd = await rb.json();
        V_KEND = { siap:true, kecPakai:kec, data:bd.ringkas, bucket:bd.status_pajak, komp:bd.komposisi, listrik:bd.status_pajak_listrik };
        V_KEND_KOTA = { siap:true, dist:bd.distribusi, tunggakan:bd.tunggakan };
        if (typeof renderVehDash === 'function') renderVehDash();
        return;
      }
      if (rb.status === 404) V_BUNDEL_TIDAK_ADA = true; /* jalankan 01_fix_rpc_anti_pattern.sql; sementara fallback di bawah */
      else return;
    }
    /* fallback -- RPC gabungan belum ada di server */
    const [r1, r2, r4, r6] = await Promise.all([
      fetch(V_sbUrl('/rest/v1/rpc/kendaraan_ringkas'), {
        method:'POST', headers:V_sbHead(), body: JSON.stringify({ p_kecamatan: kec||null }) }),
      fetch(V_sbUrl('/rest/v1/rpc/status_pajak_kendaraan'), {
        method:'POST', headers:V_sbHead(), body: JSON.stringify({ p_kecamatan: kec||null }) }),
      fetch(V_sbUrl('/rest/v1/rpc/komposisi_kendaraan'), {
        method:'POST', headers:V_sbHead(), body: JSON.stringify({ p_kecamatan: kec||null }) }),
      fetch(V_sbUrl('/rest/v1/rpc/status_pajak_kendaraan'), {
        method:'POST', headers:V_sbHead(), body: JSON.stringify({ p_kecamatan: kec||null, p_bbm:'Listrik' }) })
    ]);
    if (!r1.ok || !r2.ok || !r4.ok || !r6.ok) return;
    const data       = await r1.json();
    const bucket     = await r2.json();
    const komp       = await r4.json();
    const listrik    = await r6.json();
    V_KEND = { siap:true, kecPakai:kec, data, bucket, komp, listrik };
    if (typeof renderVehDash === 'function') renderVehDash();
  }catch(_){ console.error('V_ambilKendaraanRingkas gagal:', _); /* tetap pakai angka VEH beku sbg fallback, tapi error kelihatan di console skrg */ }
  finally{ V_KEND_memuat = false; }
}

async function V_ambilKendaraanKota(){
  if (!V_srvAktif || !V_srvAktif()) return;
  if (V_KEND_KOTA.siap || V_KEND_KOTA_memuat) return; /* dulu 2 RPC full-scan kota terpisah;
     sekarang sudah ikut kebawa di dashboard_kendaraan_bundel() lewat V_ambilKendaraanRingkas,
     jadi fungsi ini cuma jaring pengaman kalau bundel gagal & fallback lama dipakai */
  V_KEND_KOTA_memuat = true;
  try{
    const [r3, r5] = await Promise.all([
      fetch(V_sbUrl('/rest/v1/rpc/distribusi_kendaraan'), {
        method:'POST', headers:V_sbHead(), body: '{}' }),
      fetch(V_sbUrl('/rest/v1/rpc/tunggakan_kendaraan'), {
        method:'POST', headers:V_sbHead(), body: '{}' })
    ]);
    if (!r3.ok || !r5.ok) return;
    const dist       = await r3.json();
    const tunggakan  = await r5.json();
    V_KEND_KOTA = { siap:true, dist, tunggakan };
    if (typeof renderVehDash === 'function') renderVehDash();
  }catch(_){ }
  finally{ V_KEND_KOTA_memuat = false; }
}

function renderVehDash(){
 if ((!V_KEND.siap || V_KEND.kecPakai !== V_kecF) && !V_KEND_memuat) V_ambilKendaraanRingkas(V_kecF);
 if (V_BUNDEL_TIDAK_ADA && !V_KEND_KOTA.siap && !V_KEND_KOTA_memuat) V_ambilKendaraanKota();
 const ALL=V_allStat(), S=V_scope();
 const totalAll=ALL.n, nonAktif=V_nonAktifCount();
 const aktif=S.n-(V_kecF?0:nonAktif);
 const b=S.b;

 /* live overlay: kalau kendaraan_ringkas() sudah datang utk cakupan yg
    SAMA dgn filter kecamatan saat ini, pakai itu (update tiap impor).
    Kalau belum/gagal, fallback ke angka dari VEH (beku) spy tidak kosong. */
 const kLive = V_KEND.siap && V_KEND.kecPakai === V_kecF;
 let kTotal    = kLive ? V_KEND.data.total       : S.n;
 let kAktif    = kLive ? V_KEND.data.aktif       : aktif;
 const kNonAktif = kLive ? V_KEND.data.tidak_aktif : (V_kecF?0:nonAktif);

 /* live overlay bucket status pajak (belum/ini/t1/t2/t3/x5) */
 const bkLive = kLive && V_KEND.bucket;
 const bLive = bkLive ? V_KEND.bucket : null;
 const bkSum = (...ks) => bkLive
   ? ks.reduce((a,k)=>({unit:a.unit+bLive[k].unit,pokok:a.pokok+bLive[k].pokok,denda:a.denda+(bLive[k].denda||0)}),{unit:0,pokok:0,denda:0})
   : null;

 /* toggle "Kendaraan Potensial": Total & Aktif harus ikut mengecil kalau
    aktif, sama seperti perilaku lama -- kurangi kendaraan AKTIF yg sudah
    daluwarsa (>5th9bln, bucket x5). bLive sudah discope ke kendaraan
    AKTIF saja (status_pajak_kendaraan filter status_aktif=true), jadi
    aman langsung dikurangkan dari kTotal & kAktif. */
 if (V_potOnly && bkLive){
   const x5n = bLive.x5.unit;
   kTotal -= x5n;
   kAktif -= x5n;
 }

 const liveTepat     = bkSum('belum','ini');
 const liveMenunggak = bkSum('t1','t2','t3', ...(V_potOnly?[]:['x5']));
 const livePotensi   = bkSum('belum','ini','t1','t2','t3', ...(V_potOnly?[]:['x5']));

 const vTepatN     = bkLive ? liveTepat.unit     : S.tepat.n;
 const vMenunggakN = bkLive ? liveMenunggak.unit : S.menunggak.n;
 const vPokok       = bkLive ? livePotensi.pokok  : S.pokok;
 const vTunggakanPokok = bkLive ? liveMenunggak.pokok : S.menunggak.pokok;
 const vTunggakanDenda = bkLive ? liveMenunggak.denda : S.menunggak.denda;
 const vTunggakanRp    = vTunggakanPokok + vTunggakanDenda;

 /* ---- Banner status live -- supaya jelas kalau angka di bawah masih
    snapshot lama & sedang diganti, bukan berubah diam-diam yg bikin
    bingung pemangku kepentingan ---- */
 const bannerLive = (!kLive && typeof V_srvAktif==='function' && V_srvAktif())
   ? `<div class="notebox" style="margin-bottom:12px;background:#FFF8E6;border-color:#F0C36B">
       ⏳ <b>Memuat data langsung dari database...</b> Sebagian angka di bawah masih dari snapshot
       ${VEH.meta.snapshot} dan akan otomatis diperbarui begitu proses ini selesai (beberapa detik).
       Tunggu sampai muncul tanda <b>🟢 live</b> sebelum menyampaikan angka ke pemangku kepentingan.
      </div>`
   : '';

 /* ---- KPI ---- */
 let h=`<div class="pagehead">
   <h2>Dashboard Kendaraan Bermotor</h2>
   ${bannerLive}
   <span class="sub">${V_scopeLabel()} · data ${V_fmt(kTotal)} kendaraan · snapshot ${VEH.meta.snapshot}${kLive?' · 🟢 Total/Aktif/Tidak Aktif live':''}</span></div>
  <div class="vbar">
   <select id="v_kecf"><option value="">Semua kecamatan (${V_fmt((kLive && !V_kecF) ? kTotal : totalAll)})</option>
    ${V_KECALL.map(k=>`<option value="${k}" ${k===V_kecF?'selected':''}>${k} (${V_fmt(V_kecStat(k).n)})</option>`).join('')}</select>
   <button class="maptoggle" id="v_maptgl">${V_mapOn?'🗺️ Sembunyikan peta':'🗺️ Tampilkan peta sebaran'}</button>
   <div class="segwrap"><button class="seg ${V_potOnly?'':'on'}" data-pot="0">Semua Data</button><button class="seg ${V_potOnly?'on':''}" data-pot="1">⭐ Kendaraan Potensial (≤5 th)</button></div>
   <span class="refnote">Status pajak dihitung terhadap hari ini: <b>${new Date().toLocaleDateString('id-ID',{day:'numeric',month:'long',year:'numeric'})}</b></span>
  </div>
  ${V_potOnly?`<div class="notebox" style="margin-bottom:12px">⭐ <b>Mode Kendaraan Potensial aktif.</b>
   ${V_fmt(S.x5.n)} kendaraan dengan masa pajak berakhir lebih dari 5 tahun lalu (${V_rpS(S.x5.pokok+S.x5.denda)}) <b>dikeluarkan</b> dari seluruh KPI, grafik, dan tabel di bawah — biasanya kendaraan sudah tidak beroperasi, mutasi keluar, atau layak dihapus dari basis data.</div>`:''}

  <div class="sec" style="background:#0B2447;border-color:#0B2447;margin-bottom:16px">
   <h3 style="color:#fff">🔍 Cari Nopol (Live — Seluruh Database, untuk Cek di Lapangan)</h3>
   <div class="d" style="color:#B8C8E0">Ketik nomor polisi (boleh sebagian, boleh tanpa spasi) — hasil langsung dari database, bukan sampel.</div>
   <div class="vbar" style="align-items:flex-end;gap:10px;margin-top:8px">
    <input id="v_carinopol" type="text" placeholder="mis. KT 1234 AB" style="flex:1;min-width:200px;padding:10px 12px;border-radius:8px;border:none;font-size:15px">
    <button class="fbtn pri" id="v_caribtn" style="padding:10px 20px">Cari</button>
   </div>
   <div id="v_carihasil" style="margin-top:10px"></div>
  </div>

  <div class="kpis">
   ${V_kpi(V_fmt(kTotal),'Total Kendaraan',(kLive?'🟢 live · ':'')+(V_kecF?V_p1(V_pct(kTotal,totalAll))+' dari total kota':'seluruh wilayah terdata'),'b')}
   ${V_kpi(V_fmt(kAktif),'Aktif',(kLive?'🟢 live · ':'')+V_p1(V_pct(kAktif,kTotal))+' dari cakupan','g')}
   ${V_kpi(V_fmt(V_kecF?0:kNonAktif),'Tidak Aktif',(kLive?'🟢 live · ':'')+'lapor jual / mutasi / nonaktif','')}
   ${V_kpi(V_fmt(vTepatN),'Tepat Waktu',(bkLive?'🟢 live · ':'')+'masa pajak masih berlaku','g')}
   ${V_kpi(V_fmt(vMenunggakN),'Menunggak',(bkLive?'🟢 live · ':'')+V_p1(V_pct(vMenunggakN,kTotal))+' dari cakupan','r')}
   ${V_kpi(V_rpS(S.pokok),'Total Potensi PKB','pokok setahun, aktif + tunggakan','a')}
   ${V_kpi(V_rpS(S.tunggakanRp),'Total Tunggakan PKB','pokok '+V_rpS(S.menunggak.pokok)+' + denda '+V_rpS(S.menunggak.denda),'r')}
   ${V_kpi(V_fmt(V_bbmStat('Listrik').n),'Kendaraan Listrik ⚡',V_p1(V_pct(V_bbmStat('Listrik').n,V_allStat().n))+' dari seluruh kendaraan','g')}
  </div>`;

 /* ---- STATUS PAJAK ---- */
 const bSrc = bkLive ? {
   belum:{n:bLive.belum.unit,pokok:bLive.belum.pokok}, ini:{n:bLive.ini.unit,pokok:bLive.ini.pokok},
   t1:{n:bLive.t1.unit,pokok:bLive.t1.pokok}, t2:{n:bLive.t2.unit,pokok:bLive.t2.pokok},
   t3:{n:bLive.t3.unit,pokok:bLive.t3.pokok}, x5:{n:bLive.x5.unit,pokok:bLive.x5.pokok}
 } : b;
 const bl=[['belum','Belum Jatuh Tempo',bSrc.belum,'belum'],['ini','Jatuh Tempo Bulan Ini',bSrc.ini,'ini'],
           ['t1','Telat < 1 Tahun',bSrc.t1,'t1'],['t2','Telat 1–2 Tahun',bSrc.t2,'t2'],
           ['t3','Telat 2–5 Tahun',bSrc.t3,'t3']].concat(V_potOnly?[]:[['x5','Telat > 5 Tahun',bSrc.x5,'x5']]);
 h+=`<div class="sec"><h3>Status Pajak Kendaraan</h3>
  <div class="d">Dikelompokkan dari kolom <b>Akhir Jatuh Tempo PKB</b> terhadap tanggal hari ini.${bkLive?' <span style="color:var(--green,#0B9160)">🟢 live</span>':''}</div>
  <div class="buckets">${bl.map(([c,nm,v,dv])=>`<div class="bkt ${c} drill" data-dt="bk" data-dv="${dv}">
   <div class="bn">${nm}</div><div class="bv">${V_fmt(v.n)}</div>
   <div class="bp">${V_p1(V_pct(v.n,kTotal))} · ${V_rpS(v.pokok)}</div></div>`).join('')}</div>
  <div style="font-size:10.5px;color:var(--muted);margin-top:8px">💡 Klik kartu mana pun untuk membuka daftar kendaraannya.</div></div>`;

 /* ---- DISTRIBUSI ---- */
 const distLive = V_KEND_KOTA.siap && V_KEND_KOTA.dist;
 h+=`<div class="sec"><h3>Distribusi Kendaraan
  <button onclick="V_exportNopolGenerik({p_kecamatan:${V_kecF?`'${V_kecF.replace(/'/g,"\\'")}'`:'null'}}, 'Distribusi_Kendaraan${V_kecF?'_'+V_kecF.replace(/[^a-zA-Z0-9]+/g,'_'):''}', 'Distribusi', this)"
   style="float:right;font-size:10px;font-weight:700;padding:4px 10px;border-radius:6px;border:1px solid var(--ink);background:#fff;cursor:pointer">⬇ Export Excel</button></h3>
  <div class="d">Sebaran unit per wilayah administratif.${distLive?' <span style="color:var(--green,#0B9160)">🟢 live</span>':''}</div>
  <div class="grid-2c">
   <div><div class="it" style="font-size:10px;font-weight:800;color:var(--muted);text-transform:uppercase;margin-bottom:7px">Per Kecamatan</div>
    ${distLive
      ? V_chart(V_kecDisplayList().map(k=>({nm:k,v:(V_gabKecMapNum(V_KEND_KOTA.dist.per_kecamatan||{})[k]||0),c:k===V_kecF?'#DFA22B':undefined,dt:'kec',dv:k})))
      : V_chart(V_kecDisplayList().map(k=>({nm:k,v:V_kecStat(k).n,c:k===V_kecF?'#DFA22B':undefined,dt:'kec',dv:k})))}</div>
   <div><div class="it" style="font-size:10px;font-weight:800;color:var(--muted);text-transform:uppercase;margin-bottom:7px">Per Kelurahan — 15 terbesar${V_kecF?' di '+V_kecF:''}</div>
    ${(function(){
      const kl = distLive
        ? (function(){
            const raw = V_KEND_KOTA.dist.per_kelurahan.filter(x=>!V_kecF||x.kecamatan===V_kecF);
            /* "Tidak diketahui" kelurahan muncul TERPISAH per kombinasi
               kecamatan (beda dari kecamatan yang cuma 1 baris) — gabung
               jadi SATU baris di sini sebelum diurutkan/dipotong top 15 */
            const out=[]; let takUnit=0, takHas=false;
            raw.forEach(x=>{
              if (x.kelurahan==='Tidak diketahui'){ takUnit+=x.unit||0; takHas=true; }
              else out.push({kel:x.kelurahan, n:x.unit});
            });
            if (takHas) out.push({kel:'Tidak diketahui', n:takUnit});
            return out.sort((a,b)=>b.n-a.n).slice(0,15);
          })()
        : V_kelAgg().filter(x=>!V_kecF||x.kec===V_kecF).slice(0,15);
      return kl.length?V_chart(kl.map(x=>({nm:x.kel,v:x.n,dt:'kel',dv:x.kel})),{compact:1})
       :'<div style="font-size:11.5px;color:var(--muted)">Tidak ada data kelurahan pada cakupan ini.</div>';})()}</div>
  </div>
  <div id="v_mapbox" style="margin-top:14px;${V_mapOn?'':'display:none'}"><div id="vehmap"></div>
   <div style="font-size:10.5px;color:var(--muted);margin-top:5px">Ukuran lingkaran = jumlah kendaraan · warna = tingkat tunggakan (merah lebih tinggi).</div></div>
 </div>`;

 /* ---- KOMPOSISI PER KECAMATAN & KELURAHAN (BARU) ---- */
 if (!V_KOMPWIL.siap && !V_KOMPWIL.memuat && !V_KOMPWIL.err){ V_ambilKomposisiWilayah().then(()=>{ if (typeof renderVehDash==='function') renderVehDash(); }); }
 if (V_KOMPWIL.siap && V_KOMPWIL.data){
   const kw = V_KOMPWIL.data;
   const kecRows = V_kecDisplayList().map(k=>{
     const per = kw.per_kecamatan[k] || {};
     const total = V_JEN.reduce((a,j)=>a+(per[j]||0),0);
     return { k, per, total };
   }).filter(r=>r.total>0);
   const kelRows = Object.values(kw.per_kelurahan||{});
   h += `<div class="sec"><h3>Komposisi Kendaraan per Kecamatan &amp; Kelurahan
    <button onclick="V_exportNopolGenerik({}, 'Komposisi_per_Wilayah', 'Komposisi Wilayah', this)"
     style="float:right;font-size:10px;font-weight:700;padding:4px 10px;border-radius:6px;border:1px solid var(--ink);background:#fff;cursor:pointer">⬇ Export Excel</button></h3>
    <div class="d">Sebaran jenis kendaraan (kolom <b>kd_jenis</b>) per wilayah. <span style="color:var(--green,#0B9160)">🟢 live</span></div>
    <div class="it" style="font-size:10px;font-weight:800;color:var(--muted);text-transform:uppercase;margin:10px 0 6px">Per Kecamatan</div>
    <div class="vtablewrap" style="max-height:340px"><table class="vtable">
     <thead><tr><th>Kecamatan</th>${V_JEN.map(j=>`<th style="text-align:right">${V_JLAB(j)}</th>`).join('')}<th style="text-align:right">Total</th></tr></thead>
     <tbody>${kecRows.map(r=>`<tr${r.k===V_kecF?' style="background:var(--gold-soft,#fff3cd)"':''}>
       <td><b>${r.k}</b></td>${V_JEN.map(j=>`<td style="text-align:right">${V_fmt(r.per[j]||0)}</td>`).join('')}
       <td style="text-align:right;font-weight:700">${V_fmt(r.total)}</td>
      </tr>`).join('')}</tbody>
    </table></div>
    <div class="it" style="font-size:10px;font-weight:800;color:var(--muted);text-transform:uppercase;margin:14px 0 6px">Per Kelurahan — Semua (${kelRows.length})</div>
    <div class="vtablewrap" style="max-height:500px"><table class="vtable">
     <thead><tr><th>Kelurahan</th><th>Kecamatan</th>${V_JEN.map(j=>`<th style="text-align:right">${V_JLAB(j)}</th>`).join('')}<th style="text-align:right">Total</th></tr></thead>
     <tbody>${kelRows.sort((a,b)=>b.total-a.total).map(r=>`<tr>
       <td><b>${r.kelurahan}</b></td><td style="color:var(--muted)">${r.kecamatan}</td>
       ${V_JEN.map(j=>`<td style="text-align:right">${V_fmt((r.per_jenis||{})[j]||0)}</td>`).join('')}
       <td style="text-align:right;font-weight:700">${V_fmt(r.total)}</td>
      </tr>`).join('')}</tbody>
    </table></div>
   </div>`;
 } else if (V_KOMPWIL.err){
   h += `<div class="sec"><div class="notebox" style="border-color:var(--red)">⚠ Komposisi per wilayah: ${V_KOMPWIL.err}</div></div>`;
 }

 /* ---- ANALISIS ---- */
 const kompLive = kLive && V_KEND.komp;
 const jenRows = kompLive
   ? Object.entries(V_KEND.komp.jenis).map(([j,n])=>({j,n})).filter(r=>r.n>0).sort((a,b2)=>b2.n-a.n)
   : V_JEN.map(j=>({j:j,n:V_kecF?((VKJ[V_kecF]&&VKJ[V_kecF][j])||0):((VEH.byJen[j]&&VEH.byJen[j].n)||0)}))
     .filter(r=>r.n>0).sort((a,b2)=>b2.n-a.n);
 h+=`<div class="sec"><h3>Analisis Komposisi Kendaraan
  <button onclick="V_exportNopolGenerik({p_kecamatan:${V_kecF?`'${V_kecF.replace(/'/g,"\\'")}'`:'null'}}, 'Komposisi_Kendaraan${V_kecF?'_'+V_kecF.replace(/[^a-zA-Z0-9]+/g,'_'):''}', 'Komposisi', this)"
   style="float:right;font-size:10px;font-weight:700;padding:4px 10px;border-radius:6px;border:1px solid var(--ink);background:#fff;cursor:pointer">⬇ Export Excel</button></h3>
  <div class="d">Kode jenis, warna TNKB, dan status kepemilikan — seluruhnya dari kolom resmi pada data sumber.${kompLive?' <span style="color:var(--green,#0B9160)">🟢 live</span>':''}</div>
  <div class="grid-3c">
   <div><div style="font-size:10px;font-weight:800;color:var(--muted);text-transform:uppercase;margin-bottom:7px">Kode Jenis Kendaraan</div>
    ${V_chart(jenRows.map(r=>({nm:V_JLAB(r.j),v:r.n,dt:'jen',dv:r.j})),{compact:1})}</div>
   <div><div style="font-size:10px;font-weight:800;color:var(--muted);text-transform:uppercase;margin-bottom:7px">Warna TNKB <span style="color:var(--green)">· data asli</span></div>
    ${kompLive
      ? V_chart(V_PLAT.map(p=>({nm:p,v:(V_KEND.komp.plat[p]||0),c:V_PLATC[p],dt:'plat',dv:p})),{compact:1})
      : V_chart(V_PLAT.map(p=>({nm:(VEH.meta.platLabel[p]||p),v:V_platStat(p).n,c:V_PLATC[p],dt:'plat',dv:p})),{compact:1})}
    <div style="font-size:10.5px;color:var(--muted);margin-top:6px">Dari kolom <b>kd_plat</b> (1 hitam · 2 kuning · 3 merah · 4 putih). Hitam &amp; putih = pribadi, kuning = angkutan umum, merah = instansi pemerintah.</div></div>
   <div><div style="font-size:10px;font-weight:800;color:var(--muted);text-transform:uppercase;margin-bottom:7px">Status Kepemilikan</div>
    ${kompLive
      ? V_chart(V_OWN.map(o=>({nm:o,v:(V_KEND.komp.kepemilikan[o]||0),dt:'own',dv:o})),{compact:1})
      : V_chart(V_OWN.map(o=>({nm:o,v:V_ownStat(o).n,dt:'own',dv:o})),{compact:1})}
    <div style="font-size:10.5px;color:var(--muted);margin-top:6px">Instansi pemerintah diambil pasti dari TNKB merah; badan usaha dikenali dari awalan nama (PT/CV/UD/Koperasi).</div></div>
  </div></div>`;

 /* ---- BAHAN BAKAR & KENDARAAN LISTRIK ---- */
 const lis=V_bbmStat('Listrik'), allN=V_allStat().n;
 const lisLive = kLive && V_KEND.listrik;
 const lb = lisLive ? V_KEND.listrik : null;
 const lisSum = (...ks) => lb ? ks.reduce((a,k)=>({unit:a.unit+lb[k].unit,pokok:a.pokok+lb[k].pokok,denda:a.denda+(lb[k].denda||0)}),{unit:0,pokok:0,denda:0}) : null;
 const lisTepat     = lisSum('belum','ini');
 const lisMenunggak = lisSum('t1','t2','t3','x5');
 const lisTotal      = lisSum('belum','ini','t1','t2','t3','x5');
 h+=`<div class="sec"><h3>Bahan Bakar &amp; Elektrifikasi
  <button onclick="V_exportNopolGenerik({p_kecamatan:${V_kecF?`'${V_kecF.replace(/'/g,"\\'")}'`:'null'}}, 'Bahan_Bakar_Elektrifikasi${V_kecF?'_'+V_kecF.replace(/[^a-zA-Z0-9]+/g,'_'):''}', 'Bahan Bakar', this)"
   style="float:right;font-size:10px;font-weight:700;padding:4px 10px;border-radius:6px;border:1px solid var(--ink);background:#fff;cursor:pointer">⬇ Export Excel</button></h3>
  <div class="d">Dari kolom <b>kd_bbm</b> (1 bensin · 2 solar · 3 gas · 4 listrik).${kompLive?' <span style="color:var(--green,#0B9160)">🟢 komposisi live</span>':''}</div>
  <div class="grid-2c">
   <div><div style="font-size:10px;font-weight:800;color:var(--muted);text-transform:uppercase;margin-bottom:7px">Komposisi Bahan Bakar</div>
    ${kompLive
      ? V_chart(V_BBM.map(b=>({nm:b,v:(V_KEND.komp.bahan_bakar[b]||0),c:V_BBMC[b],
          lab:V_fmt(V_KEND.komp.bahan_bakar[b]||0)+' · '+V_p1(V_pct(V_KEND.komp.bahan_bakar[b]||0,kTotal)),dt:'bbm',dv:b})),{compact:1})
      : V_chart(V_BBM.map(b=>({nm:b,v:V_bbmStat(b).n,c:V_BBMC[b],lab:V_fmt(V_bbmStat(b).n)+' · '+V_p1(V_pct(V_bbmStat(b).n,allN)),dt:'bbm',dv:b})),{compact:1})}</div>
   <div>
    <div style="font-size:10px;font-weight:800;color:var(--muted);text-transform:uppercase;margin-bottom:7px">Kendaraan Listrik ⚡${lisLive?' <span style="color:var(--green,#0B9160)">🟢 live</span>':''}</div>
    <div class="buckets">
     <div class="bkt belum drill" data-dt="bbm" data-dv="Listrik"><div class="bn">Total Unit</div>
      <div class="bv">${V_fmt(lisLive?lisTotal.unit:(kompLive?(V_KEND.komp.bahan_bakar['Listrik']||0):lis.n))}</div><div class="bp">${V_p1(V_pct(lisLive?lisTotal.unit:(kompLive?(V_KEND.komp.bahan_bakar['Listrik']||0):lis.n),kompLive?kTotal:allN))} dari seluruh kendaraan</div></div>
     <div class="bkt jtb"><div class="bn">Potensi PKB</div><div class="bv">${V_rpS(lisLive?lisTotal.pokok:lis.pokok)}</div>
      <div class="bp">pokok setahun</div></div>
     <div class="bkt t1"><div class="bn">Menunggak</div><div class="bv">${V_fmt(lisLive?lisMenunggak.unit:lis.menunggak.n)}</div>
      <div class="bp">${V_p1(V_pct(lisLive?lisMenunggak.unit:lis.menunggak.n,lisLive?lisTotal.unit:lis.n))} · ${V_rpS(lisLive?(lisMenunggak.pokok+lisMenunggak.denda):lis.tunggakanRp)}</div></div>
     <div class="bkt belum"><div class="bn">Masih Berlaku</div><div class="bv">${V_fmt(lisLive?lisTepat.unit:lis.tepat.n)}</div>
      <div class="bp">${V_p1(V_pct(lisLive?lisTepat.unit:lis.tepat.n,lisLive?lisTotal.unit:lis.n))}</div></div>
    </div>
    <div style="font-size:10.5px;color:var(--muted);margin-top:7px">Klik kartu Total Unit untuk melihat daftar lengkap kendaraan listriknya.</div>
   </div>
  </div>
  <div style="margin-top:14px"><div style="font-size:10px;font-weight:800;color:var(--muted);text-transform:uppercase;margin-bottom:7px">Kendaraan Listrik per Kecamatan${distLive?' 🟢':''}</div>
   ${(function(){
     const rows = distLive && V_KEND_KOTA.dist.per_kecamatan_listrik
       ? V_KECALL.map(k=>({k:k,n:(V_KEND_KOTA.dist.per_kecamatan_listrik[k]||0)})).filter(x=>x.n>0).sort((a,b)=>b.n-a.n)
       : V_KECALL.map(k=>({k:k,n:(VEH.byKecBbm[k]&&VEH.byKecBbm[k]['Listrik'])||0})).filter(x=>x.n>0).sort((a,b)=>b.n-a.n);
     return rows.length?V_chart(rows.map(x=>({nm:x.k,v:x.n,c:'#0B9160',dt:'kec',dv:x.k})),{compact:1})
      :'<div style="font-size:11.5px;color:var(--muted)">Belum ada.</div>';})()}</div>
 </div>`;

 /* ---- POTENSI PKB ---- */
 /* SUMBER: agregat_potensi() untuk bagian "tahun berjalan" (materialized,
    belum ada RPC live penggantinya) + V_TGTH (tunggakan_per_tahun_kecamatan,
    LIVE, sumber sama dengan KPI "Total Tunggakan PKB") untuk bagian
    tunggakan. Sebelumnya bagian tunggakan di sini masih dari
    agregat_potensi() juga (stale, beda dari KPI Tunggakan) — sekarang
    dibetulkan pakai live supaya total di sini SELALU rekonsil dengan KPI
    "Total Potensi PKB" di atas (yang juga sudah dibetulkan sama). */
 /* FIX: header total sekarang dihitung dari SUMBER YANG SAMA PERSIS
    dengan bar per-jenis di bawahnya (potensi_per_jenis_kendaraan_v2,
    full live dari v_pkb_hitung, cutoff tanggal = hari ini, SAMA dengan
    KPI Total Potensi PKB) -- bukan lagi dari agregat_potensi()/mv_potensi_pkb
    yang cuma refresh 1x/hari, jadi nggak akan selisih lagi karena beda
    umur data walau kendaraan-nya sendiri tidak berubah. */
 const bjJenBSiap = V_POTJENB.siap && V_POTJENB.data;
 const potJenBJB = bjJenBSiap
   ? V_JEN.map(j=>{
       const r = V_POTJENB.data[j] || {};
       const rp   = (r.pot_berjalan||0)  + (r.pot_tunggak||0)  + (V_potOnly?0:(r.pot_daluwarsa||0));
       const unit = (r.unit_berjalan||0) + (r.unit_tunggak||0) + (V_potOnly?0:(r.unit_daluwarsa||0));
       return { j, rp, unit };
     }).filter(r=>r.rp>0).sort((a,c)=>c.rp-a.rp)
   : null;
 const potJen=V_JEN.map(j=>({j:j,rp:V_jenStat(j).pokok})).filter(r=>r.rp>0).sort((a,c)=>c.rp-a.rp);

 const potLiveSiap = bjJenBSiap;
 const totalLiveNilai = potLiveSiap ? potJenBJB.reduce((a,r)=>a+r.rp,0) : null;
 const totalLiveUnit  = potLiveSiap ? potJenBJB.reduce((a,r)=>a+r.unit,0) : null;


 /* Top 3 Kecamatan — sama pola: dulu byKecKPI.unit_berjalan (sudah
    mencakup telat 0-9 bln) digabung LAGI sama tgKecLiveMap (JUGA mencakup
    telat 0-9 bln) -> dobel hitung. byKecKPI sendiri sudah punya
    unit_tunggak/pot_tunggak (kohort tunggakan+daluwarsa, tidak overlap
    dgn unit_berjalan) dari fix agregat_potensi sebelumnya -- cukup pakai
    itu saja, tidak perlu gabung ke tgKecLiveMap lagi. */
 const byKecKPI  = (potLiveSiap) ? V_gabKecMapBJ(V_POT.data.byKec||{}) : null;
 const potKecB = byKecKPI
   ? V_kecDisplayList().map(k=>{
       const b = byKecKPI[k] || {};
       return { k, rp: (b.pot_berjalan||0)+(b.pot_tunggak||0),
                    unit: (b.unit_berjalan||0)+(b.unit_tunggak||0) };
     }).filter(r=>r.rp>0).sort((a,c)=>c.rp-a.rp)
   : null;
 const potKec=V_kecDisplayList().map(k=>({k:k,s:V_kecStat(k)})).sort((a,c)=>c.s.pokok-a.s.pokok);

 const mScope=(V_kecF?VEH.byKec[V_kecF]:VEH.overall).m||{};
 h+=`<div class="sec"><h3>Potensi PKB
  <button onclick="V_exportNopolGenerik({p_kecamatan:${V_kecF?`'${V_kecF.replace(/'/g,"\\'")}'`:'null'}}, 'Potensi_PKB${V_kecF?'_'+V_kecF.replace(/[^a-zA-Z0-9]+/g,'_'):''}', 'Potensi PKB', this)"
   style="float:right;font-size:10px;font-weight:700;padding:4px 10px;border-radius:6px;border:1px solid var(--ink);background:#fff;cursor:pointer">⬇ Export Excel</button></h3>
  <div class="d">Nilai pokok PKB (kolom <b>PKB Pokok</b>). Total potensi tahun berjalan + tunggakan berjenjang pada cakupan ini:
   <b style="color:var(--ink)">${potLiveSiap ? V_rp(totalLiveNilai) : V_rp(S.potensiJT)}</b> dari ${V_fmt(potLiveSiap ? totalLiveUnit : S.jatuhTempo.n)} unit.
   ${potLiveSiap ? ' <span style="color:var(--green,#0B9160)">🟢 tunggakan live · samadgn KPI Total Potensi PKB</span>' : ''}</div>
  <div style="margin-top:10px"><div style="font-size:10px;font-weight:800;color:var(--muted);text-transform:uppercase;margin-bottom:7px">Potensi PKB per Jenis Kendaraan <span style="color:var(--gold)">· seluruh Samarinda · ${V_potOnly?'⭐ Kendaraan Potensial':'Semua Data'}</span>${bjJenBSiap?' <span style="color:var(--green,#0B9160)">🟢 live · samadgn KPI</span>':''}</div>
    ${bjJenBSiap
      ? V_chart(potJenBJB.map(r=>({nm:V_JLAB(r.j),v:r.rp,lab:V_rpS(r.rp),dt:'jen',dv:r.j})),{compact:1})
      : V_chart(potJen.map(r=>({nm:V_JLAB(r.j),v:r.rp,lab:V_rpS(r.rp),dt:'jen',dv:r.j})),{compact:1})}
    <div style="font-size:10.5px;color:var(--muted);margin-top:6px">${bjJenBSiap
      ? 'Nilai = potensi tahun berjalan + tunggakan berjenjang, keduanya <span style="color:var(--green,#0B9160)">🟢 live</span> dari v_pkb_hitung (cutoff tanggal = hari ini, sama dengan KPI). Jumlahkan semua baris di sini dan hasilnya sama dengan total di atas.'
      : 'RPC live belum siap — masih tampil sumber cadangan (mv_potensi_pkb / snapshot beku), belum tentu rekonsil dengan KPI di atas.'}</div></div>
  <div style="margin-top:14px"><div style="font-size:10px;font-weight:800;color:var(--muted);text-transform:uppercase;margin-bottom:7px">Top 3 Kecamatan — Potensi PKB Terbesar${potKecB?' <span style="color:var(--green,#0B9160)">🟢 live · samadgn KPI</span>':' (aktif + menunggak)'}</div>
   ${potKecB
     ? V_ranks(potKecB.slice(0,3).map(x=>({nm:x.k,v:V_rpS(x.rp),dt:'kec',dv:x.k})))
     : V_ranks(potKec.slice(0,3).map(x=>({nm:x.k,v:V_rpS(x.s.pokok),dt:'kec',dv:x.k})))}</div>
 </div>`;

 /* ---- POTENSI PKB SETAHUN PER JENIS & WARNA PLAT (BARU) ---- */
 if (!V_POTSETAHUN.siap && !V_POTSETAHUN.memuat && !V_POTSETAHUN.err){ V_ambilPotensiSetahunJenisPlat().then(()=>{ if (typeof renderVehDash==='function') renderVehDash(); }); }
 if (V_POTSETAHUN.siap && V_POTSETAHUN.data){
   const ps = V_POTSETAHUN.data;
   const psJen = V_JEN.map(j=>({j, rp:(ps.per_jenis[j]||{}).pkb_setahun||0, unit:(ps.per_jenis[j]||{}).unit||0})).filter(r=>r.rp>0).sort((a,b)=>b.rp-a.rp);
   const psPlat = V_PLAT.map(p=>({p, rp:(ps.per_plat[p]||{}).pkb_setahun||0, unit:(ps.per_plat[p]||{}).unit||0})).filter(r=>r.rp>0).sort((a,b)=>b.rp-a.rp);
   const totPsJen = psJen.reduce((a,r)=>a+r.rp,0), totPsPlat = psPlat.reduce((a,r)=>a+r.rp,0);
   h += `<div class="sec"><h3>Potensi PKB Setahun — per Jenis Kendaraan &amp; Warna Plat
    <button onclick="V_exportNopolGenerik({}, 'Potensi_PKB_Setahun', 'Potensi Setahun', this)"
     style="float:right;font-size:10px;font-weight:700;padding:4px 10px;border-radius:6px;border:1px solid var(--ink);background:#fff;cursor:pointer">⬇ Export Excel</button></h3>
    <div class="d">Nilai <b>pkb_setahun</b> (kalau semua kendaraan bayar 1x tahun ini, TANPA akumulasi tunggakan berjenjang —
     beda dari kartu "Potensi PKB" di atas yang sudah termasuk tunggakan). <span style="color:var(--green,#0B9160)">🟢 live</span></div>
    <div class="grid-2c" style="margin-top:8px">
     <div><div class="it" style="font-size:10px;font-weight:800;color:var(--muted);text-transform:uppercase;margin-bottom:7px">Per Jenis Kendaraan — total ${V_rpS(totPsJen)}</div>
      ${V_chart(psJen.map(r=>({nm:V_JLAB(r.j),v:r.rp,lab:V_rpS(r.rp),dt:'jen',dv:r.j})),{compact:1})}</div>
     <div><div class="it" style="font-size:10px;font-weight:800;color:var(--muted);text-transform:uppercase;margin-bottom:7px">Per Warna Plat — total ${V_rpS(totPsPlat)}</div>
      ${V_chart(psPlat.map(r=>({nm:r.p,v:r.rp,c:V_PLATC[r.p],lab:V_rpS(r.rp),dt:'plat',dv:r.p})),{compact:1})}</div>
    </div>
   </div>`;
 } else if (V_POTSETAHUN.err){
   h += `<div class="sec"><div class="notebox" style="border-color:var(--red)">⚠ Potensi PKB setahun: ${V_POTSETAHUN.err}</div></div>`;
 }

 /* ---- TUNGGAKAN ---- */
 const tgLive = V_KEND_KOTA.siap && V_KEND_KOTA.tunggakan;
 const tgKec=V_kecDisplayList().map(k=>({k:k,s:V_kecStat(k)})).sort((a,c)=>c.s.tunggakanRp-a.s.tunggakanRp);
 const tgJen=V_JEN.map(j=>({j:j,s:V_jenStat(j)})).filter(r=>r.s.menunggak.n>0).sort((a,c)=>c.s.menunggak.n-a.s.menunggak.n);
 const tgOwn=V_OWN.map(o=>({o:o,s:V_ownStat(o)})).sort((a,c)=>c.s.menunggak.n-a.s.menunggak.n);
 const tgPlat=V_PLAT.map(p=>({p:p,s:V_platStat(p)})).sort((a,c)=>c.s.menunggak.n-a.s.menunggak.n);
 /* per_kecamatan/per_jenis/per_kepemilikan sekarang punya split
    semua/potensial (sama pola dgn tunggakan_per_jenis) -- ikut toggle
    V_potOnly, bukan selalu "semua" kayak sebelumnya */
 const tgMode = V_potOnly ? 'potensial' : 'semua';
 const tgKecRaw = tgLive ? Object.fromEntries(Object.entries(V_KEND_KOTA.tunggakan.per_kecamatan||{}).map(([k,v])=>[k,(v&&v[tgMode])||{unit:0,rp:0}])) : null;
 const tgKecMapGab = tgKecRaw ? V_gabKecMap(tgKecRaw) : null;
 const tgKecLive = tgLive ? V_kecDisplayList().map(k=>({k,v:(tgKecMapGab[k]||{unit:0,rp:0})})).sort((a,c)=>c.v.rp-a.v.rp) : null;
 /* fallback live lama (bukan berjenjang, nominal 1 tahun terakhir) —
    dipertahankan sebagai lapisan cadangan kalau RPC berjenjang belum siap */
 const tgJenLive = tgLive ? Object.entries(V_KEND_KOTA.tunggakan.per_jenis).map(([j,v])=>({j,v:(v&&v[tgMode])||{unit:0,rp:0}})).filter(r=>r.v.unit>0).sort((a,c)=>c.v.unit-a.v.unit) : null;
 const tgOwnLive = tgLive ? V_OWN.map(o=>({o,v:((V_KEND_KOTA.tunggakan.per_kepemilikan[o]||{})[tgMode])||{unit:0,rp:0}})).sort((a,c)=>c.v.unit-a.v.unit) : null;
 /* berjenjang: sumbernya sama persis dengan KPI "Total Tunggakan PKB"
    (RPC tunggakan_per_jenis / tunggakan_per_kepemilikan). Ini yang bikin
    grafik di bawah akhirnya rekonsil dengan KPI di atas — sebelumnya beda
    karena V_KEND_KOTA.tunggakan cuma nominal 1 tahun terakhir per unit, bukan
    akumulasi seluruh tahun tunggakannya. */
 const tgJenBjSiap = V_TGJEN.siap && V_TGJEN.data;
 const tgOwnBjSiap = V_TGOWN.siap && V_TGOWN.data;
 const tgJenBJ = tgJenBjSiap
   ? V_JEN.map(j=>({j, v:V_tgJenisOf(j)})).filter(r=>r.v.unit>0).sort((a,c)=>c.v.unit-a.v.unit) : null;
 const tgOwnBJ = tgOwnBjSiap
   ? V_OWN.map(o=>({o, v:V_tgOwnOf(o)})).filter(r=>r.v.unit>0).sort((a,c)=>c.v.unit-a.v.unit) : null;
 h+=`<div class="sec"><h3>Analisis Tunggakan
  <button onclick="V_exportNopolGenerik({p_kecamatan:${V_kecF?`'${V_kecF.replace(/'/g,"\\'")}'`:'null'}, p_gol_status:['telat9','pita1','pita2','pita3','pita4','pita5','daluwarsa']}, 'Analisis_Tunggakan${V_kecF?'_'+V_kecF.replace(/[^a-zA-Z0-9]+/g,'_'):''}', 'Tunggakan', this)"
   style="float:right;font-size:10px;font-weight:700;padding:4px 10px;border-radius:6px;border:1px solid var(--ink);background:#fff;cursor:pointer">⬇ Export Excel</button></h3>
  <div class="d">Kendaraan dengan akhir masa pajak sebelum bulan berjalan — jumlah unit dan nilai rupiah (pokok akumulasi berjenjang + denda).${(tgJenBjSiap||tgOwnBjSiap)?' <span style="color:var(--green,#0B9160)">🟢 live · berjenjang, samadgn KPI</span>':(tgLive?' <span style="color:var(--green,#0B9160)">🟢 live</span>':'')}</div>
  <div class="grid-2c">
   <div><div style="font-size:10px;font-weight:800;color:var(--muted);text-transform:uppercase;margin-bottom:7px">Per Jenis Kendaraan</div>
    ${tgJenBjSiap
      ? V_chart(tgJenBJ.map(x=>({nm:V_JLAB(x.j),v:x.v.unit,lab:V_fmt(x.v.unit)+'u · '+V_rpS(x.v.rp),c:'#E35410',dt:'jenmn',dv:x.j})),{compact:1})
      : tgLive
        ? V_chart(tgJenLive.map(x=>({nm:V_JLAB(x.j),v:x.v.unit,lab:V_fmt(x.v.unit)+'u · '+V_rpS(x.v.rp),c:'#E35410',dt:'jenmn',dv:x.j})),{compact:1})
        : V_chart(tgJen.map(x=>({nm:V_JLAB(x.j),v:x.s.menunggak.n,lab:V_fmt(x.s.menunggak.n)+'u · '+V_rpS(x.s.tunggakanRp),c:'#E35410',dt:'jenmn',dv:x.j})),{compact:1})}</div>
   <div><div style="font-size:10px;font-weight:800;color:var(--muted);text-transform:uppercase;margin-bottom:7px">Per Warna Plat</div>
    ${V_chart(tgPlat.map(x=>({nm:VEH.meta.platLabel[x.p]||x.p,v:x.s.menunggak.n,lab:V_fmt(x.s.menunggak.n)+'u · '+V_rpS(x.s.tunggakanRp),c:V_PLATC[x.p],dt:'platmn',dv:x.p})),{compact:1})}</div>
  </div></div>`;

 /* ---- RANKING ---- */
 const rkTerbanyak=V_kecDisplayList().map(k=>({k,s:V_kecStat(k)})).sort((a,c)=>c.s.n-a.s.n).slice(0,5);
 const rkTerbanyakLive = distLive ? V_kecDisplayList().map(k=>({k,v:(V_gabKecMapNum(V_KEND_KOTA.dist.per_kecamatan)[k]||0)})).sort((a,c)=>c.v-a.v).slice(0,5) : null;
 h+=`<div class="sec"><h3>Ranking Kecamatan</h3><div class="grid-3c">
   <div><div style="font-size:10px;font-weight:800;color:var(--muted);text-transform:uppercase;margin-bottom:7px">Kendaraan Terbanyak${distLive?' 🟢':''}</div>
    ${rkTerbanyakLive
      ? V_ranks(rkTerbanyakLive.map(x=>({nm:x.k,v:V_fmt(x.v),dt:'kec',dv:x.k})))
      : V_ranks(rkTerbanyak.map(x=>({nm:x.k,v:V_fmt(x.s.n),dt:'kec',dv:x.k})))}</div>
   <div><div style="font-size:10px;font-weight:800;color:var(--muted);text-transform:uppercase;margin-bottom:7px">Tunggakan Terbesar${tgLive?' 🟢':''}</div>
    ${tgLive
      ? V_ranks(tgKecLive.slice(0,5).map(x=>({nm:x.k,v:V_rpS(x.v.rp),dt:'kecmn',dv:x.k})))
      : V_ranks(tgKec.slice(0,5).map(x=>({nm:x.k,v:V_rpS(x.s.tunggakanRp),dt:'kecmn',dv:x.k})))}</div>
   <div><div style="font-size:10px;font-weight:800;color:var(--muted);text-transform:uppercase;margin-bottom:7px">Potensi PKB Terbesar${potKecB?' <span style="color:var(--green,#0B9160)">🟢 live · samadgn KPI</span>':''}</div>
    ${potKecB
      ? V_ranks(potKecB.slice(0,5).map(x=>({nm:x.k,v:V_rpS(x.rp),dt:'kec',dv:x.k})))
      : V_ranks(potKec.slice(0,5).map(x=>({nm:x.k,v:V_rpS(x.s.pokok),dt:'kec',dv:x.k})))}</div>
  </div></div>`;

 /* ---- INSIGHT OTOMATIS ----
    Baris gabungan "Tidak diketahui / Luar Samarinda" TIDAK PERNAH dipilih
    sebagai pemenang insight (kecamatan padat/tunggakan/potensi/rasio
    terburuk) — insight harus selalu menunjuk kecamatan sungguhan yang bisa
    ditindaklanjuti, bukan kategori data yang tidak lengkap. */
 const insLive = kLive && distLive && tgLive;
 const notGab = x => x.k !== V_KEC_GAB_LABEL;
 const topPadat=rkTerbanyak.filter(notGab)[0], topTung=tgKec.filter(notGab)[0], topJen=tgJen[0], topPot=potKec.filter(notGab)[0];
 const topKel=V_kelAgg().filter(x=>!V_kecF||x.kec===V_kecF).filter(x=>x.kel!=='Tidak diketahui')[0];
 const worstRatio=V_KEC10.map(k=>({k,s:V_kecStat(k)})).filter(x=>x.s.n>500)
   .sort((a,c)=>V_pct(c.s.menunggak.n,c.s.n)-V_pct(a.s.menunggak.n,a.s.n))[0];
 /* "Jenis paling banyak menunggak" — pakai sumber berjenjang (tgJenBJ)
    kalau sudah siap, sama seperti chart Analisis Tunggakan di atas.
    tgJenBJ dibangun dari V_JEN.map(...) yaitu cuma kode jenis resmi
    (Sepeda Motor, Minibus, dst), jadi kendaraan yang kd_jenis-nya tidak
    diketahui/kosong otomatis tidak pernah ikut terpilih di sini —
    bukan cuma disembunyikan belakangan, memang tidak pernah dihitung. */
 const topJenBJ = (tgJenBjSiap && tgJenBJ.length) ? tgJenBJ[0] : null;

 /* versi live (dari rkTerbanyakLive/tgKecLive/potKecLive/dist yg sudah dihitung di atas) */
 let insHTML;
 if (insLive){
   const topPadatL = rkTerbanyakLive.filter(notGab)[0];
   const topTungL  = tgKecLive.filter(notGab)[0];
   const topJenL   = tgJenLive[0];
   const topPotBJ  = potKecB ? potKecB.filter(notGab)[0] : null;
   /* worstRatioL & topKelL: dulu dipakai tapi nggak pernah didefinisikan
      di jalur live -> ReferenceError, seluruh dashboard gagal digambar.
      "Rasio kepatuhan terendah" versi live pakai total+menunggak per
      kecamatan dari sumber live yang sudah ada di atas. */
   const distTotalMapIns = V_gabKecMapNum(V_KEND_KOTA.dist.per_kecamatan||{});
   const tgKecLiveMapIns = {}; tgKecLive.forEach(x=>{ tgKecLiveMapIns[x.k] = x.v.unit; });
   const worstRatioL = V_KEC10
     .map(k=>({k, total:distTotalMapIns[k]||0, menunggak:tgKecLiveMapIns[k]||0}))
     .filter(x=>x.total>500)
     .map(x=>({k:x.k, pct:V_pct(x.menunggak,x.total)}))
     .sort((a,b)=>b.pct-a.pct)[0] || null;
   /* "Kelurahan terpadat" versi live: dist per_kelurahan cuma punya unit
      (tidak ada nilai rupiah per kelurahan di sumber live), pokok
      di sini 0 sbg placeholder. */
   const kelRawIns = (V_KEND_KOTA.dist.per_kelurahan||[]).filter(x=>x.kelurahan!=='Tidak diketahui' && (!V_kecF||x.kecamatan===V_kecF));
   const topKelL = kelRawIns.length
     ? (() => { const top = kelRawIns.slice().sort((a,b)=>(b.unit||0)-(a.unit||0))[0];
                return { kelurahan:top.kelurahan, kecamatan:top.kecamatan, unit:top.unit, pokok:0 }; })()
     : null;
   insHTML = `
   ${V_ins('🏙️','Kepadatan kendaraan tertinggi',topPadatL.k,
     `${V_fmt(topPadatL.v)} unit · ${V_p1(V_pct(topPadatL.v,kTotal))} dari seluruh kendaraan kota`,'kec',topPadatL.k)}
   ${V_ins('⚠️','Tunggakan tertinggi',topTungL.k,
     `${V_rp(topTungL.v.rp)} dari ${V_fmt(topTungL.v.unit)} unit menunggak`,'kecmn',topTungL.k)}
   ${topJenBJ
     ? V_ins('🚙','Jenis paling banyak menunggak',V_JLAB(topJenBJ.j),
         `${V_fmt(topJenBJ.v.unit)} unit · ${V_rp(topJenBJ.v.rp)} (akumulasi berjenjang)`,'jenmn',topJenBJ.j)
     : (topJenL?V_ins('🚙','Jenis paling banyak menunggak',V_JLAB(topJenL.j),
         `${V_fmt(topJenL.v.unit)} unit · ${V_rp(topJenL.v.rp)}`,'jenmn',topJenL.j):'')}
   ${topPotBJ?V_ins('💰','Potensi penerimaan terbesar',topPotBJ.k,
     `${V_rp(topPotBJ.rp)} (tahun berjalan + tunggakan berjenjang, samadgn KPI)`,'kec',topPotBJ.k):''}
   ${worstRatioL?V_ins('📉','Rasio kepatuhan terendah',worstRatioL.k,
     `${V_p1(worstRatioL.pct)} kendaraannya menunggak — tertinggi antar kecamatan`,'kecmn',worstRatioL.k):''}
   ${topKelL?V_ins('📍','Kelurahan terpadat',topKelL.kelurahan,
     `${V_fmt(topKelL.unit)} unit · Kec. ${topKelL.kecamatan} · potensi ${V_rpS(topKelL.pokok)}`,'kel',topKelL.kelurahan):''}
   ${V_ins('📊','Beban tunggakan kota',V_p1(V_pct(vMenunggakN,kTotal))+' kendaraan menunggak',
     `${V_fmt(vMenunggakN)} dari ${V_fmt(kTotal)} unit · nilai ${V_rp(vTunggakanRp)}`)}
   ${V_ins('✅','Kendaraan taat pajak',V_p1(V_pct(vTepatN,kTotal)),
     `${V_fmt(vTepatN)} unit masa pajaknya masih berlaku`)}`;
 } else {
   const topPotBJ  = potKecB ? potKecB.filter(notGab)[0] : null;
   insHTML = `
   ${V_ins('🏙️','Kepadatan kendaraan tertinggi',topPadat.k,
     `${V_fmt(topPadat.s.n)} unit · ${V_p1(V_pct(topPadat.s.n,V_allStat().n))} dari seluruh kendaraan kota`,'kec',topPadat.k)}
   ${V_ins('⚠️','Tunggakan tertinggi',topTung.k,
     `${V_rp(topTung.s.tunggakanRp)} dari ${V_fmt(topTung.s.menunggak.n)} unit menunggak`,'kecmn',topTung.k)}
   ${topJenBJ
     ? V_ins('🚙','Jenis paling banyak menunggak',V_JLAB(topJenBJ.j),
         `${V_fmt(topJenBJ.v.unit)} unit · ${V_rp(topJenBJ.v.rp)} (akumulasi berjenjang)`,'jenmn',topJenBJ.j)
     : V_ins('🚙','Jenis paling banyak menunggak',topJen?V_JLAB(topJen.j):'-',
         topJen?`${V_fmt(topJen.s.menunggak.n)} unit · ${V_rp(topJen.s.tunggakanRp)} · ${V_p1(V_pct(topJen.s.menunggak.n,topJen.s.n))} dari populasi jenis ini`:'','jenmn',topJen?topJen.j:'')}
   ${topPotBJ
     ? V_ins('💰','Potensi penerimaan terbesar',topPotBJ.k,
         `${V_rp(topPotBJ.rp)} (tahun berjalan + tunggakan berjenjang, samadgn KPI)`,'kec',topPotBJ.k)
     : V_ins('💰','Potensi penerimaan terbesar',topPot.k,
         `${V_rp(topPot.s.pokok)} total pokok · potensi dari yang telah jatuh tempo ${V_rp(topPot.s.potensiJT)}`,'kec',topPot.k)}
   ${worstRatio?V_ins('📉','Rasio kepatuhan terendah',worstRatio.k,
     `${V_p1(V_pct(worstRatio.s.menunggak.n,worstRatio.s.n))} kendaraannya menunggak — tertinggi antar kecamatan`,'kecmn',worstRatio.k):''}
   ${topKel?V_ins('📍','Kelurahan terpadat',topKel.kel,
     `${V_fmt(topKel.n)} unit · Kec. ${topKel.kec} · potensi ${V_rpS(topKel.pokok)}`,'kel',topKel.kel):''}
   ${V_ins('📊','Beban tunggakan kota',V_p1(V_pct(ALL.menunggak.n,ALL.n))+' kendaraan menunggak',
     `${V_fmt(ALL.menunggak.n)} dari ${V_fmt(ALL.n)} unit · nilai ${V_rp(ALL.tunggakanRp)}`)}
   ${V_ins('✅','Kendaraan taat pajak',V_p1(V_pct(ALL.tepat.n,ALL.n)),
     `${V_fmt(ALL.tepat.n)} unit masa pajaknya masih berlaku`)}`;
 }
 h+=`<div class="sec"><h3>Insight Otomatis</h3>
  <div class="d">Dihitung ulang setiap kali dashboard dibuka.${insLive?' <span style="color:var(--green,#0B9160)">🟢 live</span>':''}</div>
  <div class="insights">${insHTML}</div></div>`;

 document.getElementById('vehdashwrap').innerHTML=h;

 /* handler */
 document.getElementById('v_kecf').onchange=e=>{V_kecF=e.target.value;renderVehDash();};

 /* ---- Cari Nopol Live ---- */
 const V_jalankanCariNopol = async () => {
   const q = (document.getElementById('v_carinopol').value||'').trim();
   const hasilEl = document.getElementById('v_carihasil');
   if (!hasilEl) return;
   if (!q){ hasilEl.innerHTML = ''; return; }
   hasilEl.innerHTML = '<div style="color:#B8C8E0;font-size:12px">Mencari…</div>';
   try{
     const res = await fetch(V_sbUrl('/rest/v1/rpc/cari_kendaraan_nopol'), {
       method:'POST', headers:V_sbHead(), body: JSON.stringify({ p_nopol: q })
     });
     if (!res.ok){
       hasilEl.innerHTML = `<div style="color:#FFB4B4;font-size:12px">⚠ Gagal mencari: ${(await res.text()).slice(0,150)}</div>`;
       return;
     }
     const rows = await res.json();
     if (!rows.length){
       hasilEl.innerHTML = '<div style="color:#B8C8E0;font-size:12px">Tidak ditemukan. Coba tanpa spasi atau sebagian nomor saja.</div>';
       return;
     }
     const bulanIni = new Date();
     hasilEl.innerHTML = rows.map(r=>{
       const jt = r.akhir_pkb ? new Date(r.akhir_pkb) : null;
       const telat = jt && jt < bulanIni;
       const jenLab = (typeof VEH!=='undefined' && VEH.meta && VEH.meta.jenLabel && VEH.meta.jenLabel[r.kd_jenis]) || r.kd_jenis || '-';
       return `<div style="background:#fff;border-radius:10px;padding:12px 14px;margin-top:8px">
         <div style="font-weight:800;font-size:16px;color:#0B2447">${r.no_polisi}</div>
         <div style="font-size:13px;color:#333;margin-top:4px"><b>${r.nama_pemilik||'(nama tidak ada)'}</b></div>
         <div style="font-size:11.5px;color:#666;margin-top:6px;display:grid;grid-template-columns:1fr 1fr;gap:4px 12px">
          <div>Kecamatan: <b>${r.kecamatan||'-'}</b></div>
          <div>Kelurahan: <b>${r.kelurahan||'-'}</b></div>
          <div>Jenis: <b>${jenLab}</b></div>
          <div>Status: <b>${r.status_aktif===false?'Tidak Aktif':'Aktif'}</b></div>
          <div>Akhir PKB: <b style="color:${telat?'#D81E4A':'#0B9160'}">${r.akhir_pkb||'-'}${telat?' (TELAT)':''}</b></div>
          <div>PKB Pokok: <b>${V_rpS(r.pkb_pokok||0)}</b></div>
          <div>Denda: <b>${V_rpS(r.pkb_denda||0)}</b></div>
          <div>Total Tagihan: <b>${V_rpS((r.pkb_pokok||0)+(r.pkb_denda||0))}</b></div>
         </div>
        </div>`;
     }).join('') + (rows.length===25?'<div style="color:#B8C8E0;font-size:11px;margin-top:6px">Menampilkan 25 hasil teratas — ketik lebih lengkap kalau tidak ketemu.</div>':'');
   }catch(err){
     hasilEl.innerHTML = `<div style="color:#FFB4B4;font-size:12px">⚠ ${err.message||err}</div>`;
   }
 };
 document.getElementById('v_caribtn').onclick = V_jalankanCariNopol;
 document.getElementById('v_carinopol').onkeydown = e => { if(e.key==='Enter') V_jalankanCariNopol(); };
 document.getElementById('v_maptgl').onclick=()=>{V_mapOn=!V_mapOn;renderVehDash();};
 document.querySelectorAll('[data-pot]').forEach(b=>b.onclick=()=>{
  const nv=b.dataset.pot==='1';
  if(nv!==V_potOnly){V_potOnly=nv;V_busy(()=>renderVehDash());}});
 V_bindDrill(document.getElementById('vehdashwrap'));
 if(V_mapOn)setTimeout(V_drawMap,60);
}

/* peta sebaran kendaraan (memakai koordinat KECC yang sudah ada) */
function V_drawMap(){
 const el=document.getElementById('vehmap'); if(!el)return;
 if(!V_map){ V_map=L.map(el,{zoomControl:true}).setView([-0.49,117.145],11);
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,attribution:'Tiles &copy; Esri'}).addTo(V_map);
  V_mapLayer=L.layerGroup().addTo(V_map); }
 V_map.invalidateSize();
 V_mapLayer.clearLayers();
 const mapLive = V_KEND.siap && V_KEND.bucket && V_KEND.kecPakai===V_kecF;
 const statOf = k => {
   if (!mapLive) return V_kecStat(k);
   const d = V_KEND_KOTA.dist && V_KEND_KOTA.dist.per_kecamatan ? (V_KEND_KOTA.dist.per_kecamatan[k]||0) : V_kecStat(k).n;
   const pokok = V_KEND_KOTA.dist && V_KEND_KOTA.dist.per_kecamatan_pokok ? (V_KEND_KOTA.dist.per_kecamatan_pokok[k]||0) : 0;
   const tgRaw = V_KEND_KOTA.tunggakan && V_KEND_KOTA.tunggakan.per_kecamatan ? (V_KEND_KOTA.tunggakan.per_kecamatan[k]||null) : null;
   const tg = tgRaw ? (tgRaw[V_potOnly?'potensial':'semua']||{unit:0,rp:0}) : {unit:0,rp:0};
   return { n:d, pokok, menunggak:{n:tg.unit}, tunggakanRp:tg.rp };
 };
 const maxN=Math.max(...V_KEC10.map(k=>statOf(k).n));
 V_KEC10.forEach(k=>{ const c=V_kecCoord(k); if(!c)return;
  const s=statOf(k), r=V_pct(s.menunggak.n,s.n);
  const col=r>=45?'#D81E4A':r>=35?'#E35410':r>=28?'#E8931B':'#0B9160';
  L.circleMarker(c,{radius:10+Math.sqrt(s.n/maxN)*26,color:'#fff',weight:2,fillColor:col,fillOpacity:.82})
   .bindTooltip(`<b>${k}</b>${mapLive?' 🟢':''}<br>${V_fmt(s.n)} kendaraan<br>Menunggak: ${V_fmt(s.menunggak.n)} (${V_p1(r)})<br>Tunggakan: ${V_rpS(s.tunggakanRp)}<br>Potensi PKB: ${V_rpS(s.pokok)}`,{sticky:true})
   .on('click',()=>{V_kecF=k;renderVehDash();})
   .addTo(V_mapLayer);
 });
}


/* ================= DAFTAR KENDARAAN ================= */
/* Sumber baris rinci = sampel sistematis (1 dari setiap N baris) agar aplikasi
   tetap satu file & ringan. Seluruh angka dashboard memakai agregat 758.143 baris. */
const V_ROWS = VEH.sample.map((r,i)=>({
 id:'v'+i, nopol:r[0], nama:r[1], alamat:r[2],
 kel0:r[3], kec0:r[4], kel:r[3], kec:r[4],
 jen:r[5], merek:r[6], model:r[7], jt:r[8], pokok:r[9], denda:r[10], plat:r[11], bbm:r[12]
}));
V_ROWS.forEach(r=>V_ROWMAP[r.nopol]=r);
/* terapkan koreksi wilayah ke baris (kec0/kel0 = data asli, kec/kel = setelah koreksi) */
function V_applyRowFix(){
 V_ROWS.forEach(r=>{
  const c=V_W.rows[r.nopol];
  r.kec=(c&&c.kec)||r.kec0;
  r.kel=(c&&c.kel!==undefined&&c.kel!=='')?c.kel:r.kel0;
  r.fixed=!!c;
 });
}
V_applyRowFix();
function V_ownOf(nm){ const u=(nm||'').toUpperCase();
 if(/(PEMERINTAH|PEMDA|PEMKOT|PEMPROV|PEMKAB|DINAS |BADAN |KANTOR|SEKRETARIAT|KODAM|POLRI|POLDA|POLRES|KEJAKSAAN|PENGADILAN|DPRD|PUSKESMAS|UPTD|KOREM|KODIM)/.test(u))return 'Pemerintah';
 if(/(PERSERO|PERTAMINA|TELKOM|BANK RAKYAT|BANK NEGARA|BANK MANDIRI|PEGADAIAN|BULOG|ANGKASA PURA|PELINDO|JASA RAHARJA|TASPEN)/.test(u))return 'BUMN';
 if(/^(PT|CV|UD|PD|KOPERASI|YAYASAN|FIRMA|PERKUMPULAN)[\s.]/.test(u)||/ TBK/.test(u))return 'Swasta';
 return 'Pribadi'; }
V_ROWS.forEach(r=>{ r.own=V_ownOf(r.nama);
 const idx=V_dateIdx(r.jt), NW=V_nowIdx(), d=idx===null?null:NW-idx;
 r.d=d; r.bk = V_pitaOf(r.jt);
});
/* V_BKLAB kini memakai kosakata pita; kode lama tetap dipetakan agar tidak
   ada tampilan '-' bila ada sisa data lama. */
const V_BKLAB = Object.assign({}, V_PITALAB, {
  t1:['Telat 1–9 bulan','soon'], t2:['Tunggakan 2 tahun','late'],
  t3:['Tunggakan 3 tahun','late'], x5:['Daluwarsa (>5 th 9 bln)','late']
});
const V_LATE = V_PITA_MN.slice();

const V_F0=()=>({q:'',kec:'',jen:'',bk:'',own:'',st:'',kel:'',plat:'',bbm:'',ownerKey:''});
let V_f=V_F0(), V_sort={c:'jt',a:1}, V_page=300;
let V_drillNote='';

function V_bkMatch(r){
 if(!V_f.bk)return true;
 if(V_f.bk==='mn')return V_PITA_MN.indexOf(r.bk)>=0 && !(V_potOnly&&r.bk==='daluwarsa');
 return r.bk===V_f.bk;
}
function V_filtered(){
 const q=V_f.q.trim().toUpperCase();
 let L=V_ROWS.filter(r=>
   (!V_onlyKosong||(!r.kel||r.kec==='Tidak diketahui'||r.kec==='Luar Samarinda'))&&
   (!(V_potOnly&&r.bk==='daluwarsa'))&&
   (!V_f.kec||r.kec===V_f.kec)&&(!V_f.jen||r.jen===V_f.jen)&&
   (!V_f.kel||r.kel===V_f.kel)&&
   V_bkMatch(r)&&(!V_f.own||r.own===V_f.own)&&
   (!V_f.plat||r.plat===V_f.plat)&&(!V_f.bbm||r.bbm===V_f.bbm)&&
   (!V_f.ownerKey||(r.own!=='Pribadi'&&V_ownMatch(r.nama)&&V_ownMatch(r.nama).key===V_f.ownerKey))&&
   (!V_f.st||(V_f.st==='aktif'?V_isAktif(r.nopol):!V_isAktif(r.nopol)))&&
   (!q||r.nopol.toUpperCase().includes(q)||(r.nama||'').toUpperCase().includes(q)
      ||(r.kel||'').toUpperCase().includes(q)||(r.merek||'').toUpperCase().includes(q)
      ||(r.model||'').toUpperCase().includes(q)));
 const c=V_sort.c,a=V_sort.a;
 L.sort((x,y)=>{let vx=x[c],vy=y[c];
  if(c==='pokok'||c==='denda')return (vy-vx)*a*-1*-1===0?0:(vx-vy)*a;
  vx=(vx===null||vx===undefined)?'':vx; vy=(vy===null||vy===undefined)?'':vy;
  return (vx<vy?-1:vx>vy?1:0)*a;});
 return L;
}
/* Ringkasan EKSAK dari agregat 758.143 baris bila filter memakai satu dimensi. */
function V_exactFor(){
 const f=V_f;
 if(f.ownerKey){
  const o=VOWN[f.ownerKey];
  if(o)return {s:{n:o.n,pokok:o.pokok,denda:o.denda||0,menunggak:{n:o.mn},tunggakanRp:o.mnrp},
               lbl:'Perusahaan (terhubung): '+(o.nm||f.ownerKey)};
 }
 const dims=[f.kec?'kec':'',f.jen?'jen':'',f.own?'own':''].filter(Boolean);
 const noBk=!f.bk;
 if(f.q.trim()||f.kel||f.st)return null;
 if(dims.length===0&&noBk)return {s:V_allStat(),lbl:'Seluruh Samarinda'};
 if(dims.length===1&&noBk){
  if(f.kec)return {s:V_kecStat(f.kec),lbl:'Kecamatan '+f.kec};
  if(f.jen)return {s:V_jenStat(f.jen),lbl:'Jenis '+V_JLAB(f.jen)};
  if(f.own)return {s:V_ownStat(f.own),lbl:'Kepemilikan '+f.own};
 }
 if(dims.length===1&&f.bk==='mn'){
  const s=f.kec?V_kecStat(f.kec):f.jen?V_jenStat(f.jen):V_ownStat(f.own);
  return {s:s,mn:1,lbl:(f.kec||(f.jen?V_JLAB(f.jen):'')||f.own)+' — menunggak'};
 }
 if(dims.length===0&&f.bk==='mn')return {s:V_allStat(),mn:1,lbl:'Seluruh Samarinda — menunggak'};
 if(dims.length===2&&f.kec&&f.jen&&noBk){
  const n=(VKJ[f.kec]&&VKJ[f.kec][f.jen])||0;
  return {unitsOnly:n,lbl:f.kec+' × '+V_JLAB(f.jen)};
 }
 return null;
}
function V_summaryStrip(){
 const e=V_exactFor();
 if(!e)return `<div class="sumstrip est">Kombinasi filter ini belum tersedia pada agregat pra-hitung —
   angka di bawah berasal dari <b>baris contoh 1:${VEH.sampleStep}</b>. Gunakan sebagai indikasi, bukan angka resmi.</div>`;
 if(e.unitsOnly!==undefined)return `<div class="sumstrip"><b>${e.lbl}</b>
   <span class="sv">${V_fmt(e.unitsOnly)} unit</span>
   <span class="sn">✔ jumlah unit eksak · nilai rupiah untuk kombinasi ini belum tersedia</span></div>`;
 const s=e.s, mn=e.mn;
 return `<div class="sumstrip"><b>${e.lbl}</b>
  <span class="sv">${V_fmt(mn?s.menunggak.n:s.n)} unit</span>
  <span class="sv">${V_rp(mn?s.tunggakanRp:s.pokok)}</span>
  ${mn?'':`<span class="sv" style="color:var(--red)">Menunggak ${V_fmt(s.menunggak.n)} (${V_p1(V_pct(s.menunggak.n,s.n))})</span>`}
  <span class="sn">✔ eksak — seluruh ${V_fmt(VEH.meta.total)} baris${V_potOnly?' · mode potensial ≤5 th':''}</span></div>`;
}
/* drill-down dari dashboard ke daftar kendaraan */
function V_drill(dt,dv){
 if(!dv)return;
 V_f=V_F0(); V_page=300; V_onlyKosong=false;
 const mn=dt.endsWith('mn'), base=mn?dt.slice(0,-2):dt;
 if(base==='plat')V_f.plat=dv;
 else if(base==='bbm')V_f.bbm=dv;
 else if(base==='kec')V_f.kec=dv;
 else if(base==='jen')V_f.jen=dv;
 else if(base==='own')V_f.own=dv;
 else if(base==='kel')V_f.kel=dv;
 else if(base==='bk')V_f.bk=(V_LAMA2PITA[dv]||dv);
 if(mn)V_f.bk='mn';
 const lbl={kec:'Kecamatan',jen:'Jenis kendaraan',own:'Kepemilikan',kel:'Kelurahan',bk:'Status pajak',plat:'Warna TNKB',bbm:'Bahan bakar'}[base]||base;
 const _bkKode=base==='bk'?(V_LAMA2PITA[dv]||dv):dv;
 const shown=base==='jen'?V_JLAB(dv):(base==='bk'&&V_BKLAB[_bkKode])?V_BKLAB[_bkKode][0]:dv;
 V_drillNote=`${lbl}: <b>${shown}</b>${mn?' · hanya yang menunggak':''}`;
 V_busy(()=>{V_setMode('kendaraan','vehlist');_origSwitchView('vehlist');renderVehList();V_syncFilterUI();V_renderTable();});
}
function V_syncFilterUI(){
 const g=id=>document.getElementById(id);
 if(!g('vf_kec'))return;
 g('vf_q').value=V_f.q; g('vf_kec').value=V_f.kec; g('vf_jen').value=V_f.jen;
 g('vf_bk').value=V_f.bk; g('vf_own').value=V_f.own; g('vf_st').value=V_f.st;
 if(g('vf_kel'))g('vf_kel').value=V_f.kel;
 if(g('vf_plat'))g('vf_plat').value=V_f.plat;
 if(g('vf_bbm'))g('vf_bbm').value=V_f.bbm;
}
/* ekspor hasil filter ke Excel */
function V_exportXLS(){
 const L=V_filtered();
 const data=L.map(r=>({'No. Polisi':r.nopol,'Pemilik':r.nama,'Alamat':r.alamat,'Kelurahan':r.kel,
  'Kecamatan':r.kec,'Kode Jenis':r.jen,'Jenis':VEH.meta.jenLabel[r.jen]||'','Merek':r.merek,'Model':r.model,
  'Warna TNKB':r.plat,'Bahan Bakar':r.bbm,'Kepemilikan':r.own,'Akhir Jatuh Tempo':r.jt,'Status Pajak':(V_BKLAB[r.bk]||['-'])[0],
  'Status Kendaraan':V_isAktif(r.nopol)?'Aktif':'Tidak Aktif',
  'PKB Pokok (Rp)':r.pokok,'Denda (Rp)':r.denda,'Total (Rp)':r.pokok+r.denda}));
 const wb=XLSX.utils.book_new();
 XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(data),'Kendaraan');
 const e=V_exactFor();
 const info=[['SIPOTDA — Ekspor Daftar Kendaraan'],['Tanggal ekspor',new Date().toLocaleString('id-ID')],
  ['Sumber','Snapshot '+VEH.meta.snapshot+' · '+VEH.meta.total+' baris'],
  ['Mode',V_potOnly?'Kendaraan Potensial (<=5 tahun)':'Semua data'],
  ['Filter aktif',[V_f.kec&&('Kec: '+V_f.kec),V_f.jen&&('Jenis: '+V_f.jen),V_f.kel&&('Kel: '+V_f.kel),
    V_f.own&&('Milik: '+V_f.own),V_f.bk&&('Status: '+V_f.bk),V_f.st&&('Kendaraan: '+V_f.st),V_f.q&&('Cari: '+V_f.q)].filter(Boolean).join(' | ')||'(tidak ada)'],
  ['Baris diekspor',L.length],
  ['CATATAN','Baris rinci adalah contoh sistematis 1:'+VEH.sampleStep+'. Angka agregat resmi ada di baris di bawah.'],
  ['Agregat eksak',e&&e.s?(V_fmt(e.s.n)+' unit · '+V_rp(e.s.pokok)+' · menunggak '+V_fmt(e.s.menunggak.n)):'(kombinasi filter tidak tersedia)']];
 XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(info),'Info');
 XLSX.writeFile(wb,'sipotda_kendaraan_'+new Date().toISOString().slice(0,10)+'.xlsx');
}
function renderVehList(){
 const fb=document.getElementById('vfilters');
 if(!fb.dataset.built){
  fb.innerHTML=`<input class="q" id="vf_q" type="text" placeholder="🔍 Cari no. polisi, pemilik, kelurahan, merek…" autocomplete="off">
   <select id="vf_kec"><option value="">Semua kecamatan</option>${V_KECALL.map(k=>`<option>${k}</option>`).join('')}</select>
   <select id="vf_jen"><option value="">Semua jenis</option>${V_JEN.map(j=>`<option value="${j}">${V_JLAB(j)}</option>`).join('')}</select>
   <select id="vf_bk"><option value="">Semua status pajak</option>
    <option value="mn">⚠ Menunggak — semua telat (1 hari–5 th 9 bln)</option>
    <option value="belum">Belum jatuh tempo</option><option value="bulan_ini">Jatuh tempo bulan ini</option>
    <option value="telat9">Telat 1–9 bulan</option>
    <option value="pita1">Tunggakan 1 tahun (10 bln–1 th 9 bln)</option>
    <option value="pita2">Tunggakan 2 tahun</option>
    <option value="pita3">Tunggakan 3 tahun</option>
    <option value="pita4">Tunggakan 4 tahun</option>
    <option value="pita5">Tunggakan 5 tahun (4 th 10 bln–5 th 9 bln)</option>
    <option value="daluwarsa">Daluwarsa (&gt;5 th 9 bln)</option></select>
   <select id="vf_kel"><option value="">Semua kelurahan</option>${V_kelAgg().map(x=>`<option>${x.kel}</option>`).join('')}</select>
   <select id="vf_own"><option value="">Semua kepemilikan</option>${V_OWN.map(o=>`<option>${o}</option>`).join('')}</select>
   <select id="vf_plat"><option value="">Semua warna TNKB</option>${V_PLAT.map(p=>`<option value="${p}">${VEH.meta.platLabel[p]||p}</option>`).join('')}</select>
   <select id="vf_bbm"><option value="">Semua bahan bakar</option>${V_BBM.map(b=>`<option>${b}</option>`).join('')}</select>
   <select id="vf_st"><option value="">Semua status kendaraan</option><option value="aktif">Aktif</option><option value="non">Tidak aktif</option></select>
   <div class="segwrap"><button class="seg ${V_potOnly?'':'on'}" data-lpot="0">Semua</button><button class="seg ${V_potOnly?'on':''}" data-lpot="1">⭐ Potensial ≤5 th</button></div>
   <button class="maptoggle" id="vf_reset">↺ Reset</button>
   <button class="maptoggle" id="vf_xls" style="border-color:var(--ink);background:var(--ink);color:#fff">⬇️ Ekspor Excel</button>`;
  fb.dataset.built='1';
  fb.querySelector('#vf_reset').onclick=()=>{V_f=V_F0();V_drillNote='';V_onlyKosong=false;V_page=300;V_syncFilterUI();V_renderTable();};
  fb.querySelector('#vf_xls').onclick=V_exportXLS;
  fb.querySelectorAll('[data-lpot]').forEach(b=>b.onclick=()=>{const nv=b.dataset.lpot==='1';
   if(nv!==V_potOnly){V_potOnly=nv;fb.dataset.built='';V_busy(()=>renderVehList());}});
  fb.querySelector('#vf_q').addEventListener('input',e=>{V_f.q=e.target.value;V_page=400;V_renderTable();});
  [['vf_kec','kec'],['vf_kel','kel'],['vf_jen','jen'],['vf_bk','bk'],['vf_own','own'],['vf_st','st'],['vf_plat','plat'],['vf_bbm','bbm']].forEach(([id,k])=>
   fb.querySelector('#'+id).addEventListener('change',e=>{V_f[k]=e.target.value;V_page=400;V_renderTable();}));
 }
 V_renderTable();
}
function V_renderTable(){
 const L=V_filtered(), show=L.slice(0,V_page);
 const nonAktif=V_nonAktifCount();
 const catatanKosong = (V_f.ownerKey && L.length===0)
  ? `<div style="font-size:11px;color:var(--muted);margin-top:4px">Baris rinci di bawah kosong bukan berarti tidak ada kendaraan —
     jumlahnya sudah benar dan eksak pada ringkasan di atas. Tabel rinci hanya memuat <b>contoh 1:${VEH.sampleStep}</b> baris,
     jadi perusahaan dengan sedikit unit sering tidak kebagian baris contoh.</div>` : '';
 document.getElementById('vcount').innerHTML=
  (V_drillNote?`<div class="drillbar">🔎 Drill-down aktif — ${V_drillNote}
    <button class="dclr" id="vf_clr">✕ hapus</button></div>`:'')
  + V_summaryStrip()
  + `<div style="margin-top:6px"><b>${V_fmt(L.length)}</b> baris rinci cocok dari ${V_fmt(V_ROWS.length)} baris contoh
   · <span style="color:var(--gold);font-weight:700">contoh sistematis 1 : ${VEH.sampleStep}</span>${nonAktif?` · <b>${nonAktif}</b> ditandai tidak aktif`:''}</div>`
  + catatanKosong;
 const clr=document.getElementById('vf_clr');
 if(clr)clr.onclick=()=>{V_f=V_F0();V_drillNote='';V_onlyKosong=false;V_page=300;V_syncFilterUI();V_renderTable();};
 const cols=[['nopol','No. Polisi'],['nama','Pemilik'],['kec','Kecamatan'],['kel','Kelurahan'],
  ['jen','Jenis'],['plat','TNKB'],['bbm','BBM'],['merek','Merek / Model'],['jt','Jatuh Tempo'],
  ['bk','Status'],['pokok','PKB Pokok'],['denda','Denda']];
 let h=`<thead><tr>${cols.map(([c,l])=>`<th data-c="${c}">${l}${V_sort.c===c?(V_sort.a>0?' ▲':' ▼'):''}</th>`).join('')}</tr></thead><tbody>`;
 show.forEach(r=>{const [lab,cls]=V_BKLAB[r.bk]||['-','']; const aktif=V_isAktif(r.nopol);
  h+=`<tr data-id="${r.id}"><td><b>${r.nopol}</b>${aktif?'':' <span class="tag" style="background:#94A3B8">NON-AKTIF</span>'}</td>
   <td>${(r.nama||'-').slice(0,28)}</td><td>${r.kec}</td><td>${r.kel||'-'}</td>
   <td><span class="jbadge">${r.jen}</span></td>
   <td><span class="tag" style="background:${V_PLATC[r.plat]||'#94A3B8'}">${r.plat||'-'}</span></td>
   <td>${r.bbm==='Listrik'?'<span class="tag ok">⚡ Listrik</span>':(r.bbm||'-')}</td>
   <td>${r.merek} ${(r.model||'').slice(0,16)}</td>
   <td>${r.jt||'-'}</td><td><span class="tag ${cls}">${lab}</span></td>
   <td class="num">${V_fmt(r.pokok)}</td><td class="num">${r.denda?V_fmt(r.denda):'-'}</td></tr>`;});
 h+=`</tbody>`;
 const t=document.getElementById('vtable'); t.innerHTML=h;
 t.querySelectorAll('th').forEach(th=>th.onclick=()=>{const c=th.dataset.c;
  if(V_sort.c===c)V_sort.a*=-1;else{V_sort.c=c;V_sort.a=1;} V_renderTable();});
 t.querySelectorAll('tbody tr').forEach(tr=>tr.onclick=()=>V_showDetail(tr.dataset.id));
 if(L.length>V_page){
  const tb=t.querySelector('tbody');
  const tr=document.createElement('tr');
  tr.innerHTML=`<td colspan="12" style="text-align:center;padding:10px">
   <button class="maptoggle" id="vmore">Tampilkan ${V_fmt(Math.min(300,L.length-V_page))} baris lagi — ditampilkan ${V_fmt(V_page)} dari ${V_fmt(L.length)}</button></td>`;
  tb.appendChild(tr);
  document.getElementById('vmore').onclick=e=>{e.stopPropagation();V_page+=300;V_busy(()=>V_renderTable());};
 }
}
/* detail kendaraan */
function V_showDetail(id){
 const r=V_ROWS.find(x=>x.id===id); if(!r)return;
 const [lab,cls]=V_BKLAB[r.bk]||['-',''], aktif=V_isAktif(r.nopol);
 const telat=r.d>0?`${r.d} bulan`:r.d===0?'bulan ini':'-';
 document.getElementById('vdst').textContent=r.kec+(r.kel?' · '+r.kel:'');
 document.getElementById('vdname').textContent=r.nopol;
 document.getElementById('vdbody').innerHTML=`
  <div style="margin-bottom:9px"><span class="tag ${cls}" style="font-size:10.5px;padding:3px 9px">${lab}</span>
   <span class="tag" style="font-size:10.5px;padding:3px 9px;background:${aktif?'#0B9160':'#94A3B8'}">${aktif?'AKTIF':'TIDAK AKTIF'}</span></div>
  <div class="drow"><span class="k">Pemilik:</span> ${r.nama||'-'}</div>
  <div class="drow"><span class="k">Alamat:</span> ${r.alamat||'-'}</div>
  <div class="drow"><span class="k">Kecamatan:</span> ${r.kec}</div>
  <div class="drow"><span class="k">Kelurahan:</span> ${r.kel||'-'}</div>
  <div class="drow"><span class="k">Kode jenis:</span> ${V_JLAB(r.jen)}</div>
  <div class="drow"><span class="k">Warna TNKB:</span> ${VEH.meta.platLabel[r.plat]||r.plat||'-'}</div>
  <div class="drow"><span class="k">Bahan bakar:</span> ${r.bbm==='Listrik'?'⚡ Listrik':(r.bbm||'-')}</div>
  <div class="drow"><span class="k">Merek / model:</span> ${r.merek} ${r.model||''}</div>
  <div class="drow"><span class="k">Kepemilikan:</span> ${r.own}</div>
  <div class="drow"><span class="k">Akhir masa pajak:</span> ${r.jt||'-'}</div>
  <div class="drow"><span class="k">Keterlambatan:</span> ${telat}</div>
  <div class="pot" style="grid-template-columns:1fr 1fr;margin-top:11px">
   <div class="potc"><b>${V_fmt(r.pokok)}</b><span>PKB POKOK (Rp)</span></div>
   <div class="potc"><b>${V_fmt(r.denda)}</b><span>DENDA (Rp)</span></div>
   <div class="potc" style="grid-column:1/3"><b>${V_fmt(r.pokok+r.denda)}</b><span>TOTAL TAGIHAN (Rp)</span></div>
  </div>
  <div style="font-size:11px;color:var(--ink);margin-top:13px;font-weight:800">STATUS KENDARAAN</div>
  <div style="font-size:10.5px;color:var(--muted);margin-bottom:6px">Tandai bila kendaraan telah dilaporkan jual / mutasi keluar / nonaktif. Perubahan langsung memengaruhi KPI, tersimpan di server (terlihat semua orang).</div>
  ${V_wilayahEditorHTML(r)}
  <div style="margin-top:11px"><a class="btn pri" style="display:block" target="_blank" rel="noopener"
   href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent((r.kel||'')+' '+r.kec+' Samarinda')}">📍 Lihat wilayah di Google Maps</a></div>`;
 V_bindWilayahEditor(r,()=>V_showDetail(id));
 document.getElementById('vdetail').classList.add('open');
}

/* ================= DASHBOARD EKSEKUTIF ================= */
let V_execTab='perusahaan';
function renderExec(){
 if ((!V_KEND.siap || V_KEND.kecPakai !== V_kecF) && !V_KEND_memuat) V_ambilKendaraanRingkas(V_kecF);
 if (V_BUNDEL_TIDAK_ADA && !V_KEND_KOTA.siap && !V_KEND_KOTA_memuat) V_ambilKendaraanKota();
 const A=V_allStat(), tot=A.n, nonAktif=V_nonAktifCount(), aktif=tot-nonAktif;
 const nPerush=(typeof COMPANIES!=='undefined')?COMPANIES.length:0;
 const nAktifP=(typeof COMPANIES!=='undefined')?COMPANIES.filter(c=>isTerdata(c)).length:0;
 const nKec=(typeof KECLIST!=='undefined')?KECLIST.length:V_KEC10.length;

 /* live overlay -- sama persis dgn yg dipakai renderVehDash */
 const kLive = V_KEND.siap && V_KEND.kecPakai === V_kecF;
 const kTotal = kLive ? V_KEND.data.total : tot;
 const kAktif = kLive ? V_KEND.data.aktif : aktif;
 const bkLive = kLive && V_KEND.bucket;
 const bLive = bkLive ? V_KEND.bucket : null;
 const bkSum = (...ks) => bkLive
   ? ks.reduce((a,k)=>({unit:a.unit+bLive[k].unit,pokok:a.pokok+bLive[k].pokok,denda:a.denda+(bLive[k].denda||0)}),{unit:0,pokok:0,denda:0})
   : null;
 const liveTepat     = bkSum('belum','ini');
 const liveMenunggak = bkSum('t1','t2','t3', ...(V_potOnly?[]:['x5']));
 const livePotensi   = bkSum('belum','ini','t1','t2','t3', ...(V_potOnly?[]:['x5']));
 const vTepatN = bkLive ? liveTepat.unit : A.tepat.n;
 const vMenunggakN = bkLive ? liveMenunggak.unit : A.menunggak.n;
 const vPokok = bkLive ? livePotensi.pokok : A.pokok;
 const vTunggakanRp = bkLive ? (liveMenunggak.pokok+liveMenunggak.denda) : A.tunggakanRp;

 let h=`<div class="pagehead"><h2>Dashboard Eksekutif</h2>
   <span class="sub">Ringkasan dua objek potensi: perusahaan &amp; kendaraan bermotor${kLive?' · 🟢 data kendaraan live':''}</span></div>
  <div class="kpis">
   ${V_kpi(V_fmt(nPerush),'Total Perusahaan','sumber OSS · sektor · histori','b')}
   ${V_kpi(V_fmt(kTotal),'Total Kendaraan',(kLive?'🟢 live':(V_potOnly?'mode potensial ≤5 th':'snapshot '+VEH.meta.snapshot)),'b')}
   ${V_kpi(V_fmt(nKec),'Total Kecamatan','wilayah Kota Samarinda','')}
   ${V_kpi(V_rpS(vPokok),'Potensi PKB Setahun',(bkLive?'🟢 live':'pokok setahun seluruh kendaraan'),'a')}
   ${V_kpi(V_rpS(vPokok),'Potensi Tahun Berjalan',(bkLive?'🟢 live':'menunggu rekap server'),'b')}
   ${V_kpi(V_rpS(vTunggakanRp),'Total Tunggakan PKB',(bkLive?'🟢 live':'menunggu rekap server'),'r')}
   ${V_kpi(V_fmt(vMenunggakN),'Kendaraan Menunggak',V_rpS(vTunggakanRp)+' nilai tunggakan','r')}
   ${V_kpi(V_p1(V_pct(vMenunggakN,kTotal)),'% Kendaraan Menunggak','terhadap seluruh kendaraan','r')}
   ${V_kpi(V_p1(V_pct(kAktif,kTotal)),'% Kendaraan Aktif','belum lapor jual / mutasi','g')}
   ${V_kpi(V_fmt(nAktifP),'Perusahaan Aktif','sudah terdata / dikunjungi','g')}
  </div>
  <div class="vbar" style="margin-bottom:12px">
   <div class="tabs" style="margin:0;background:var(--panel);padding:4px;border-radius:11px;border:1px solid var(--line)">
    <button class="modebtn ${V_execTab==='perusahaan'?'active':''}" data-et="perusahaan" style="color:${V_execTab==='perusahaan'?'':'var(--muted)'}">🏢 Tab Perusahaan</button>
    <button class="modebtn ${V_execTab==='kendaraan'?'active':''}" data-et="kendaraan" style="color:${V_execTab==='kendaraan'?'':'var(--muted)'}">🚗 Tab Kendaraan</button>
   </div></div>`;

 if(V_execTab==='perusahaan'){
  const ag=(typeof kecAgg==='function')?kecAgg():{};
  const rows=Object.keys(ag).map(k=>({k:k,...ag[k]})).sort((a,b)=>b.n-a.n);
  const totAB=rows.reduce((s,r)=>s+r.ab,0), totKB=rows.reduce((s,r)=>s+r.kb,0),
        totAir=rows.reduce((s,r)=>s+r.air,0), totBBM=rows.reduce((s,r)=>s+r.bbm,0),
        totTd=rows.reduce((s,r)=>s+r.td,0), totN=rows.reduce((s,r)=>s+r.n,0);
  h+=`<div class="sec"><h3>Objek Pajak Terindikasi (Perusahaan)</h3>
   <div class="d">Jumlah objek dari perizinan OSS &amp; pemetaan sektor — bukan unit riil.
    <span style="color:var(--muted)">(⚠ belum live — sistem data Perusahaan terpisah dari kendaraan/PKB, perlu proyek tersendiri)</span></div>
   <div class="buckets">
    <div class="bkt belum"><div class="bn">Alat Berat</div><div class="bv">${V_fmt(totAB)}</div><div class="bp">objek terindikasi</div></div>
    <div class="bkt jtb"><div class="bn">Kend. Bermotor</div><div class="bv">${V_fmt(totKB)}</div><div class="bp">objek terindikasi</div></div>
    <div class="bkt t1"><div class="bn">Air Permukaan</div><div class="bv">${V_fmt(totAir)}</div><div class="bp">objek terindikasi</div></div>
    <div class="bkt t2"><div class="bn">Bahan Bakar</div><div class="bv">${V_fmt(totBBM)}</div><div class="bp">objek terindikasi</div></div>
    <div class="bkt t3"><div class="bn">Progres Pendataan</div><div class="bv">${V_p1(V_pct(totTd,totN))}</div><div class="bp">${V_fmt(totTd)} dari ${V_fmt(totN)} perusahaan</div></div>
   </div>
   <div class="grid-2c" style="margin-top:14px">
    <div><div style="font-size:10px;font-weight:800;color:var(--muted);text-transform:uppercase;margin-bottom:7px">Perusahaan per Kecamatan</div>
     ${V_chart(rows.map(r=>({nm:r.k,v:r.n})))}</div>
    <div><div style="font-size:10px;font-weight:800;color:var(--muted);text-transform:uppercase;margin-bottom:7px">Progres Pendataan per Kecamatan</div>
     ${V_chart(rows.map(r=>({nm:r.k,v:r.n?Math.round(r.td/r.n*100):0,lab:(r.n?Math.round(r.td/r.n*100):0)+'% · '+r.td+'/'+r.n,
       c:progColor(r.n?Math.round(r.td/r.n*100):0)})))}</div>
   </div></div>`;
 } else {
  /* SUMBER SAMA dengan Dashboard Kendaraan: "berjalan" dari V_POT.data.byKec
     (materialized) + "tunggakan" dari V_TGTH.data.per_kecamatan (LIVE) —
     jadi rekonsil dengan Top 3 Kecamatan di Dashboard Kendaraan. */
  /* FIX sama seperti Dashboard Kendaraan: byKecKPIe sudah punya
     unit_tunggak/pot_tunggak (kohort tunggakan+daluwarsa, TIDAK overlap
     dgn unit_berjalan) -- tidak perlu digabung lagi ke V_TGTH (gol_status,
     overlap di telat 0-9 bln, dulu bikin dobel hitung). */
  const scPotKPIe = (typeof V_potScope === 'function') ? V_potScope() : null;
  const byKecKPIe = (scPotKPIe && V_POT.siap && V_POT.data) ? V_gabKecMapBJ(V_POT.data.byKec||{}) : null;
  const potKecB = byKecKPIe
    ? V_kecDisplayList().map(k=>{
        const b = byKecKPIe[k] || {};
        return { k, rp: (b.pot_berjalan||0)+(b.pot_tunggak||0) };
      }).filter(r=>r.rp>0).sort((a,c)=>c.rp-a.rp)
    : null;
  const potKec=V_kecDisplayList().map(k=>({k,s:V_kecStat(k)})).sort((a,c)=>c.s.pokok-a.s.pokok);
  const distLiveE = V_KEND_KOTA.siap && V_KEND_KOTA.dist;
  h+=`<div class="sec"><h3>Ringkasan Kendaraan Bermotor</h3>
   <div class="d">Klik “🚗 Kendaraan” di atas untuk dashboard lengkap.${bkLive?' <span style="color:var(--green,#0B9160)">🟢 live</span>':''}</div>
   <div class="buckets">
    <div class="bkt belum drill" data-dt="bk" data-dv="belum"><div class="bn">Tepat Waktu</div><div class="bv">${V_fmt(vTepatN)}</div><div class="bp">${V_p1(V_pct(vTepatN,kTotal))} · masih berlaku</div></div>
    <div class="bkt jtb drill" data-dt="bk" data-dv="ini"><div class="bn">Jatuh Tempo Bulan Ini</div><div class="bv">${V_fmt(bkLive?bLive.ini.unit:A.b.ini.n)}</div><div class="bp">${V_rpS(bkLive?bLive.ini.pokok:A.b.ini.pokok)}</div></div>
    <div class="bkt t1 drill" data-dt="bk" data-dv="t1"><div class="bn">Telat &lt; 1 Tahun</div><div class="bv">${V_fmt(bkLive?bLive.t1.unit:A.b.t1.n)}</div><div class="bp">${V_rpS(bkLive?bLive.t1.pokok:A.b.t1.pokok)}</div></div>
    <div class="bkt t2 drill" data-dt="bk" data-dv="t2"><div class="bn">Telat 1–2 Tahun</div><div class="bv">${V_fmt(bkLive?bLive.t2.unit:A.b.t2.n)}</div><div class="bp">${V_rpS(bkLive?bLive.t2.pokok:A.b.t2.pokok)}</div></div>
    <div class="bkt t3 drill" data-dt="bk" data-dv="t3"><div class="bn">Telat 2–5 Tahun</div><div class="bv">${V_fmt(bkLive?bLive.t3.unit:A.b.t3.n)}</div><div class="bp">${V_rpS(bkLive?bLive.t3.pokok:A.b.t3.pokok)}</div></div>
    ${V_potOnly?'':`<div class="bkt t3 drill" data-dt="bk" data-dv="x5"><div class="bn">Telat &gt; 5 Tahun</div><div class="bv">${V_fmt(bkLive?bLive.x5.unit:A.b.x5.n)}</div><div class="bp">${V_rpS(bkLive?bLive.x5.pokok:A.b.x5.pokok)}</div></div>`}
   </div>
   <div class="grid-2c" style="margin-top:14px">
    <div><div style="font-size:10px;font-weight:800;color:var(--muted);text-transform:uppercase;margin-bottom:7px">Kendaraan per Kecamatan${distLiveE?' 🟢':''}</div>
     ${distLiveE
       ? V_chart(V_kecDisplayList().map(k=>({nm:k,v:(V_gabKecMapNum(V_KEND_KOTA.dist.per_kecamatan||{})[k]||0),dt:'kec',dv:k})))
       : V_chart(V_kecDisplayList().map(k=>({nm:k,v:V_kecStat(k).n,dt:'kec',dv:k})))}</div>
    <div><div style="font-size:10px;font-weight:800;color:var(--muted);text-transform:uppercase;margin-bottom:7px">Potensi PKB per Kecamatan${potKecB?' <span style="color:var(--green,#0B9160)">🟢 live · samadgn KPI</span>':''}</div>
     ${potKecB
       ? V_chart(potKecB.map(x=>({nm:x.k,v:x.rp,lab:V_rpS(x.rp),dt:'kec',dv:x.k})))
       : V_chart(potKec.map(x=>({nm:x.k,v:x.s.pokok,lab:V_rpS(x.s.pokok),dt:'kec',dv:x.k})))}</div>
   </div></div>`;
 }
 document.getElementById('execwrap').innerHTML=h;
 document.querySelectorAll('[data-et]').forEach(b=>b.onclick=()=>{V_execTab=b.dataset.et;renderExec();});
 V_bindDrill(document.getElementById('execwrap'));
}


/* ==================================================================== */
/* ==============  DATA WILAYAH — kecamatan & kelurahan  ============== */
/* ==================================================================== */

/* agregat kelurahan setelah koreksi */
function V_kelAgg(){
 const m={};
 const put=(nama,kec,n,pokok)=>{ if(!nama)return;
  const k=m[nama]||(m[nama]={kel:nama,kec:kec||'',n:0,pokok:0});
  if(kec)k.kec=kec; k.n+=n; k.pokok+=pokok; };
 VEH.topKel.forEach(x=>put(x.kel,x.kec,x.n,x.pokok));
 V_W.kelAdd.forEach(x=>put(x.nama,x.kec,0,0));
 /* pemindahan massal antar kelurahan */
 V_W.kelAlloc.forEach(a=>{
  const src=m[a.from]; const n=+a.n||0;
  if(src){ const f=src.n? Math.min(1,n/src.n):0;
   const rp=src.pokok*f; src.n-=n; src.pokok-=rp; put(a.to,a.toKec,n,rp); }
  else put(a.to,a.toKec,n,0);
 });
 /* koreksi per baris: 1 unit */
 for(const nopol in V_W.rows){
  const r=V_ROWMAP[nopol]; if(!r)continue;
  const c=V_W.rows[nopol];
  const to=(c.kel!==undefined&&c.kel!=='')?c.kel:r.kel0;
  if(r.kel0&&to!==r.kel0&&m[r.kel0]){m[r.kel0].n-=1;m[r.kel0].pokok-=r.pokok;}
  if(to&&to!==r.kel0)put(to,c.kec||r.kec0,1,r.pokok);
 }
 return Object.values(m).filter(x=>x.n>0.5).sort((a,b)=>b.n-a.n);
}
/* sisa kuota kecamatan yang belum dialokasikan */
function V_sisaAlok(from){
 const src=VEH.byKec[from]; if(!src)return 0;
 const used=V_W.alloc.filter(a=>a.from===from).reduce((s,a)=>s+(+a.n||0),0);
 return Math.max(0,src.n-used);
}
/* kelurahan "belum terdata" pada satu kecamatan */
function V_kelSisa(kec){
 const tot=V_kecRaw(kec).n;
 const named=V_kelAgg().filter(x=>x.kec===kec).reduce((s,x)=>s+x.n,0);
 return Math.max(0,tot-named);
}

/* ── Data Wilayah LIVE (ganti localStorage V_W) ─────────────────────────
   Semua koreksi/tambahan wilayah sekarang tersimpan di Supabase
   (alokasi_kecamatan, alokasi_kelurahan, koreksi_wilayah, wilayah_tambahan)
   -- dibagikan ke SEMUA pengguna, bukan cuma per-browser lagi. */
let V_WIL = { siap:false, kecamatan:null, kelurahan:null, tambahan:null, alokasi:null };

async function V_ambilWilayah(){
  if (!V_srvAktif || !V_srvAktif()) return false;
  try{
    const [r1,r2,r3,r4] = await Promise.all([
      fetch(V_sbUrl('/rest/v1/rpc/wilayah_kecamatan_live'), { method:'POST', headers:V_sbHead(), body:'{}' }),
      fetch(V_sbUrl('/rest/v1/rpc/wilayah_kelurahan_live'), { method:'POST', headers:V_sbHead(), body:'{}' }),
      fetch(V_sbUrl('/rest/v1/rpc/wilayah_tambahan_daftar'), { method:'POST', headers:V_sbHead(), body:'{}' }),
      fetch(V_sbUrl('/rest/v1/rpc/wilayah_alokasi_daftar'), { method:'POST', headers:V_sbHead(), body:'{}' })
    ]);
    if (!r1.ok||!r2.ok||!r3.ok||!r4.ok) return false;
    V_WIL.kecamatan = await r1.json();
    V_WIL.kelurahan = await r2.json();
    V_WIL.tambahan  = await r3.json();
    V_WIL.alokasi   = await r4.json();
    V_WIL.siap = true;
    return true;
  }catch(_){ return false; }
}

function renderWilayah(){
 const host=document.getElementById('wilwrap');
 if (!V_WIL.siap){
  V_ambilWilayah().then(ok=>{ if(ok) renderWilayah(); });
 }
 const wLive = V_WIL.siap;
 const kelA = wLive ? V_WIL.kelurahan : V_kelAgg();
 const kecList = wLive
   ? Object.keys(V_WIL.kecamatan).sort((a,b)=>(V_WIL.kecamatan[b].unit)-(V_WIL.kecamatan[a].unit))
   : V_KECALL;
 const sumberTak=['Tidak diketahui','Luar Samarinda'].filter(k=>VEH.byKec[k]);
 const totalTak=sumberTak.reduce((s,k)=>s+V_kecRaw(k).n,0);

 let h=`<div class="pagehead"><h2>Data Wilayah</h2>
   <span class="sub">Perbaiki kecamatan &amp; kelurahan yang kosong — hasilnya langsung terakumulasi ke seluruh KPI, grafik, dan tabel${wLive?' · <span style="color:var(--green,#0B9160)">🟢 live, dibagikan ke semua pengguna</span>':' · ⏳ memuat...'}</span></div>`;

 h+=`<div class="sec"><h3>1 · Master Kecamatan</h3>
  <div class="d">Tambahkan kecamatan yang belum ada. Kecamatan baru langsung muncul di seluruh filter, grafik, dan peta.</div>
  <div class="vbar" style="align-items:flex-end;gap:10px">
   <div><label style="font-size:10.5px">Nama kecamatan baru</label><input id="w_kecnm" type="text" placeholder="mis. Samarinda Baru"></div>
   <div><label style="font-size:10.5px">Lintang (opsional)</label><input id="w_kelat" type="text" placeholder="-0.49" style="min-width:110px"></div>
   <div><label style="font-size:10.5px">Bujur (opsional)</label><input id="w_kelng" type="text" placeholder="117.145" style="min-width:110px"></div>
   <button class="fbtn pri" id="w_addkec">➕ Tambah</button>
  </div>
  <div class="vtablewrap" style="margin-top:12px;max-height:none"><table class="vtable">
   <thead><tr><th>Kecamatan</th><th>Kendaraan</th><th>Potensi PKB</th><th>Menunggak</th><th>Asal</th><th></th></tr></thead><tbody>
   ${wLive
     ? kecList.map(k=>{const s=V_WIL.kecamatan[k];
       return `<tr><td><b>${k}</b></td><td class="num">${V_fmt(s.unit)}</td>
        <td class="num">${V_rpS(s.pokok)}</td><td class="num">${V_fmt(s.menunggak_unit)}</td>
        <td>${s.ditambahkan?'<span class="tag due">ditambahkan</span>':'<span class="tag ok">bawaan</span>'}</td>
        <td>${s.ditambahkan?`<button class="maptoggle" data-delkec="${k}" style="color:var(--red)">✕ hapus</button>`:''}</td></tr>`;}).join('')
     : V_KECALL.map(k=>{const s=V_kecStat(k);const add=V_W.kecAdd.find(x=>x.nama===k);
       return `<tr><td><b>${k}</b></td><td class="num">${V_fmt(s.n)}</td>
        <td class="num">${V_rpS(s.pokok)}</td><td class="num">${V_fmt(s.menunggak.n)}</td>
        <td>${add?'<span class="tag due">ditambahkan</span>':'<span class="tag ok">bawaan</span>'}</td>
        <td>${add?`<button class="maptoggle" data-delkec="${k}" style="color:var(--red)">✕ hapus</button>`:''}</td></tr>`;}).join('')}
   </tbody></table></div></div>`;

 /* ---- 2. MASTER KELURAHAN ---- */
 const kecPilihanList = wLive ? kecList : V_KEC10;
 h+=`<div class="sec"><h3>2 · Master Kelurahan</h3>
  <div class="d">Tambahkan kelurahan baru, lalu pindahkan sebagian unit dari kelurahan lain atau dari sisa yang belum terdata.</div>
  <div class="vbar" style="align-items:flex-end;gap:10px">
   <div><label style="font-size:10.5px">Nama kelurahan baru</label><input id="w_kelnm" type="text" placeholder="mis. HARAPAN BARU"></div>
   <div><label style="font-size:10.5px">Kecamatan induk</label>
    <select id="w_kelkec">${kecPilihanList.map(k=>`<option>${k}</option>`).join('')}</select></div>
   <button class="fbtn pri" id="w_addkel">➕ Tambah</button>
  </div>
  <div class="vbar" style="align-items:flex-end;gap:10px;margin-top:4px">
   <div><label style="font-size:10.5px">Pindahkan dari</label>
    <select id="w_kfrom"><option value="">— sisa belum terdata —</option>${kelA.map(x=>`<option>${x.kelurahan||x.kel}</option>`).join('')}</select></div>
   <div><label style="font-size:10.5px">Ke kelurahan</label>
    <select id="w_kto">${kelA.map(x=>`<option>${x.kelurahan||x.kel}</option>`).join('')}</select></div>
   <div><label style="font-size:10.5px">Jumlah unit</label><input id="w_kn" type="number" min="1" step="1" style="min-width:110px"></div>
   <button class="fbtn sec" id="w_kalok">➕ Pindahkan</button>
  </div>
  <div class="vtablewrap" style="margin-top:12px;max-height:420px"><table class="vtable">
   <thead><tr><th>Kelurahan</th><th>Kecamatan</th><th>Kendaraan</th><th>Potensi PKB</th></tr></thead><tbody>
   ${kelA.slice(0,60).map(x=>`<tr><td><b>${x.kelurahan||x.kel}</b></td><td>${x.kecamatan||x.kec||'-'}</td>
     <td class="num">${V_fmt(x.unit!==undefined?x.unit:x.n)}</td><td class="num">${V_rpS(x.pokok)}</td></tr>`).join('')}
   </tbody></table></div>
  <div style="font-size:10.5px;color:var(--muted);margin-top:6px">Menampilkan ${Math.min(60,kelA.length)} dari ${kelA.length} kelurahan.</div>
  </div>`;

  host.innerHTML=h;

 /* ---------- handler (LIVE, panggil RPC) ---------- */
 const g=id=>document.getElementById(id);

 g('w_addkec').onclick=()=>{
  const nm=(g('w_kecnm').value||'').trim(); if(!nm){alert('Nama kecamatan wajib diisi.');return;}
  if(wLive && kecList.includes(nm)){alert('Kecamatan itu sudah ada.');return;}
  const lat=parseFloat(g('w_kelat').value), lng=parseFloat(g('w_kelng').value);
  V_busy(async ()=>{
    const res = await fetch(V_sbUrl('/rest/v1/rpc/wilayah_tambah_kecamatan'), {
      method:'POST', headers:V_sbHead(),
      body: JSON.stringify({ p_nama:nm, p_lat:isNaN(lat)?null:lat, p_lng:isNaN(lng)?null:lng })
    });
    if(!res.ok){ alert('Gagal menambah kecamatan: '+(await res.text()).slice(0,200)); return; }
    V_WIL.siap=false; await V_ambilWilayah(); renderWilayah();
  },'Menambahkan kecamatan…');
 };

 host.querySelectorAll('[data-delkec]').forEach(b=>b.onclick=()=>{
  const k=b.dataset.delkec;
  const item = wLive ? (V_WIL.tambahan||[]).find(x=>x.tingkat==='kecamatan'&&x.nama===k) : null;
  if(!item){alert('Data kecamatan tambahan tidak ditemukan (mungkin sedang dimuat ulang, coba lagi).');return;}
  if(!confirm(`Hapus kecamatan "${k}"?`))return;
  V_busy(async ()=>{
    const res = await fetch(V_sbUrl('/rest/v1/rpc/wilayah_hapus_tambahan'), {
      method:'POST', headers:V_sbHead(), body: JSON.stringify({ p_id: item.id })
    });
    if(!res.ok){ alert('Gagal menghapus: '+(await res.text()).slice(0,200)); return; }
    V_WIL.siap=false; await V_ambilWilayah(); renderWilayah();
  },'Menghapus kecamatan…');
 });

 g('w_addkel').onclick=()=>{
  const nm=(g('w_kelnm').value||'').trim().toUpperCase(); if(!nm){alert('Nama kelurahan wajib diisi.');return;}
  V_busy(async ()=>{
    const res = await fetch(V_sbUrl('/rest/v1/rpc/wilayah_tambah_kelurahan'), {
      method:'POST', headers:V_sbHead(),
      body: JSON.stringify({ p_nama:nm, p_kecamatan_induk:g('w_kelkec').value })
    });
    if(!res.ok){ alert('Gagal menambah kelurahan: '+(await res.text()).slice(0,200)); return; }
    V_WIL.siap=false; await V_ambilWilayah(); renderWilayah();
  },'Menambahkan kelurahan…');
 };

 g('w_kalok').onclick=()=>{
  const from=g('w_kfrom').value, to=g('w_kto').value, n=+g('w_kn').value||0;
  if(n<=0){alert('Isi jumlah unit lebih dari 0.');return;}
  if(from===to){alert('Kelurahan asal dan tujuan sama.');return;}
  const tgt = wLive ? kelA.find(x=>(x.kelurahan||x.kel)===to) : kelA.find(x=>x.kel===to);
  const toKec = (tgt && (tgt.kecamatan||tgt.kec)) || '';
  V_busy(async ()=>{
    const res = await fetch(V_sbUrl('/rest/v1/rpc/wilayah_alokasi_kelurahan'), {
      method:'POST', headers:V_sbHead(),
      body: JSON.stringify({ p_dari: from||null, p_ke: to, p_ke_kecamatan: toKec, p_jumlah: n })
    });
    if(!res.ok){ alert('Gagal memindahkan: '+(await res.text()).slice(0,200)); return; }
    V_WIL.siap=false; await V_ambilWilayah(); renderWilayah();
  },'Memindahkan kelurahan…');
 };

 const gk=g('w_gokosong');
 if(gk)gk.onclick=()=>{
  V_f=V_F0(); V_page=300;
  V_drillNote='Baris dengan wilayah kosong / tak dikenal';
  V_onlyKosong=true;
  V_busy(()=>{V_setMode('kendaraan','vehlist');_origSwitchView('vehlist');renderVehList();V_syncFilterUI();V_renderTable();});
 };
}

/* filter khusus "wilayah kosong" pada daftar */
let V_onlyKosong=false;

/* ---- editor wilayah di panel detail kendaraan ---- */
let V_KOREKSI_CACHE = {}; /* nopol -> {kecamatan,kelurahan} | null (live) */
function V_wilayahEditorHTML(r){
 const kelA=V_kelAgg();
 const kecOpts=V_KECALL.map(k=>`<option ${k===r.kec?'selected':''}>${k}</option>`).join('');
 const kelOpts='<option value="">— kosong —</option>'+
   kelA.map(x=>`<option ${x.kel===r.kel?'selected':''}>${x.kel}</option>`).join('');
 const cached = V_KOREKSI_CACHE[r.nopol];
 const diubah = cached!==undefined ? !!cached : !!V_W.rows[r.nopol];
 return `<div style="font-size:11px;color:var(--ink);margin-top:13px;font-weight:800">KOREKSI WILAYAH</div>
  <div style="font-size:9.5px;color:var(--muted);margin-bottom:5px">
   Asli: ${r.kec0}${r.kel0?' · '+r.kel0:' · kelurahan kosong'}${diubah?' <b style="color:var(--gold)">· sudah dikoreksi</b>':''}</div>
  <div class="vehbox">
   <div class="fg" style="margin-bottom:7px"><label>Kecamatan</label><select id="wr_kec">${kecOpts}</select></div>
   <div class="fg" style="margin-bottom:7px"><label>Kelurahan</label><select id="wr_kel">${kelOpts}</select></div>
   <div class="fg" style="margin-bottom:7px"><label>atau ketik kelurahan baru</label>
    <input id="wr_kelbaru" type="text" placeholder="kosongkan bila memilih dari daftar"></div>
   <div class="formbtns"><button class="fbtn pri" id="wr_save" style="font-size:11.5px;padding:7px 12px">💾 Simpan koreksi</button>
    ${diubah?`<button class="fbtn sec" id="wr_undo" style="font-size:11.5px;padding:7px 12px">↺ Kembalikan</button>`:''}</div>
  </div>`;
}
function V_bindWilayahEditor(r,reopen){
 const g=id=>document.getElementById(id);
 if(!g('wr_save'))return;

 /* ambil status koreksi LIVE di background (badge 'sudah dikoreksi') */
 if (V_KOREKSI_CACHE[r.nopol]===undefined && V_srvAktif && V_srvAktif()){
   fetch(V_sbUrl('/rest/v1/rpc/wilayah_koreksi_get'), {
     method:'POST', headers:V_sbHead(), body: JSON.stringify({ p_no_polisi:r.nopol })
   }).then(res=>res.ok?res.json():null).then(data=>{
     V_KOREKSI_CACHE[r.nopol] = data || null;
     if (data) reopen();
   }).catch(()=>{});
 }

 g('wr_save').onclick=()=>{
  const kec=g('wr_kec').value;
  const baru=(g('wr_kelbaru').value||'').trim().toUpperCase();
  const kel=baru||g('wr_kel').value;
  V_busy(async ()=>{
    if(baru){
      await fetch(V_sbUrl('/rest/v1/rpc/wilayah_tambah_kelurahan'), {
        method:'POST', headers:V_sbHead(), body: JSON.stringify({ p_nama:baru, p_kecamatan_induk:kec })
      }).catch(()=>{});
    }
    const res = await fetch(V_sbUrl('/rest/v1/rpc/wilayah_koreksi_baris'), {
      method:'POST', headers:V_sbHead(),
      body: JSON.stringify({ p_no_polisi:r.nopol, p_kecamatan:kec, p_kelurahan:kel })
    });
    if(!res.ok){ alert('Gagal menyimpan koreksi: '+(await res.text()).slice(0,200)); return; }
    V_KOREKSI_CACHE[r.nopol] = {kecamatan:kec, kelurahan:kel};
    V_WIL.siap=false;
    if (typeof V_renderTable==='function') V_renderTable();
    reopen();
  },'Menyimpan koreksi…');
 };
 const u=g('wr_undo');
 if(u)u.onclick=()=>{
  V_busy(async ()=>{
    const res = await fetch(V_sbUrl('/rest/v1/rpc/wilayah_hapus_koreksi_baris'), {
      method:'POST', headers:V_sbHead(), body: JSON.stringify({ p_no_polisi:r.nopol })
    });
    if(!res.ok){ alert('Gagal mengembalikan: '+(await res.text()).slice(0,200)); return; }
    V_KOREKSI_CACHE[r.nopol] = null;
    V_WIL.siap=false;
    if (typeof V_renderTable==='function') V_renderTable();
    reopen();
  },'Mengembalikan…');
 };
}


/* ==================================================================== */
/* ==========  PENYEMPURNAAN DAFTAR POTENSI PERUSAHAAN  =============== */
/* Sortir per jenis potensi + sembunyikan badan usaha "Perorangan".      */
/* renderDB digantikan versi lengkap (bukan ditumpuk) agar urutan dan    */
/* penyaringan ikut berlaku pada data, bukan sekadar tampilan tabel.     */
/* ==================================================================== */
const VPKEY='sipotda_perus_v1';
let V_P=(function(){try{return JSON.parse(localStorage.getItem(VPKEY))||null;}catch(e){return null;}})()
       ||{sort:'',hidePer:true};
if(V_P.hidePer===undefined)V_P.hidePer=true;
function V_saveP(){try{localStorage.setItem(VPKEY,JSON.stringify(V_P));}catch(e){}}

const V_PERORANGAN=c=>/^perorangan$/i.test((c.bu||'').trim());

/* sisipkan kontrol baru ke toolbar Database Potensi */
(function(){
 const bar=document.querySelector('#dbview .dbbar'); if(!bar)return;
 const wrap=document.createElement('select'); wrap.id='db_sort';
 wrap.innerHTML=`<option value="">Urutan: nama (A–Z)</option>
  <option value="ab">⬇ Potensi Alat Berat terbesar</option>
  <option value="kb">⬇ Potensi Kend. Bermotor terbesar</option>
  <option value="air">⬇ Potensi Air Permukaan terbesar</option>
  <option value="bbm">⬇ Potensi Bahan Bakar terbesar</option>
  <option value="tot">⬇ Total objek terbesar</option>`;
 wrap.value=V_P.sort||'';
 const lbl=document.createElement('label');
 lbl.style.cssText='display:flex;align-items:center;gap:6px;font-size:11.5px;font-weight:700;color:var(--muted);flex:none;white-space:nowrap;cursor:pointer';
 lbl.innerHTML=`<input type="checkbox" id="db_hideper" style="width:auto;flex:none;margin:0"> Sembunyikan Perorangan`;
 const addBtn=document.getElementById('db_add');
 bar.insertBefore(wrap, addBtn||null);
 bar.insertBefore(lbl, addBtn||null);
 lbl.querySelector('#db_hideper').checked=!!V_P.hidePer;
 wrap.addEventListener('change',e=>{V_P.sort=e.target.value;V_saveP();renderDB();});
 lbl.querySelector('#db_hideper').addEventListener('change',e=>{V_P.hidePer=e.target.checked;V_saveP();
  renderDB(); if(typeof renderStats==='function')renderStats();
  if(typeof drawKec==='function')drawKec(); if(typeof renderKecList==='function')renderKecList();});
})();

/* daftar perusahaan efektif — dipakai juga oleh peta & statistik agar konsisten */
function V_compList(){
 return V_P.hidePer? COMPANIES.filter(c=>!V_PERORANGAN(c)) : COMPANIES.slice();
}

renderDB=function(){
 const q=(document.getElementById('db_q').value||'').trim().toUpperCase();
 const kf=document.getElementById('db_kec').value, tf=document.getElementById('db_type').value,
       sf=document.getElementById('db_su').value;
 let list=V_compList().filter(c=>(!q||c.n.includes(q))&&(!kf||c.k===kf)&&(!tf||(+c[tf]>0))&&(!sf||(c.su||"")===sf));

 const s=V_P.sort;
 if(s==='tot')list.sort((a,b)=>((+b.ab+ +b.kb+ +b.air+ +(b.bbm||0))-(+a.ab+ +a.kb+ +a.air+ +(a.bbm||0)))||a.n.localeCompare(b.n));
 else if(s)   list.sort((a,b)=>((+b[s]||0)-(+a[s]||0))||a.n.localeCompare(b.n));
 else         list.sort((a,b)=>a.n.localeCompare(b.n));

 const nPer=COMPANIES.filter(V_PERORANGAN).length;
 const sortLbl={ab:'Alat Berat',kb:'Kend. Bermotor',air:'Air Permukaan',bbm:'Bahan Bakar',tot:'total objek'}[s];
 document.getElementById('db_count').innerHTML=
  `${list.length} perusahaan${V_P.hidePer?` <span style="color:var(--muted)">(${nPer} Perorangan disembunyikan dari ${COMPANIES.length} total)</span>`:` (total ${COMPANIES.length})`}.
   ${sortLbl?`Diurutkan menurut <b>potensi ${sortLbl}</b> terbesar. `:''}
   Kolom AB/KB/Air/BBM = objek terindikasi OSS (bukan unit). Unit riil diisi via Pendataan Lapangan.`;

 let h=`<thead><tr><th>Nama Perusahaan</th><th>Badan Usaha</th><th>Skala Usaha</th><th>Kecamatan</th>
   <th>Jenis Usaha (KBLI/Sektor)</th>
   <th${s==='ab'?' style="background:var(--gold);color:#231806"':''}>AB</th>
   <th${s==='kb'?' style="background:var(--gold);color:#231806"':''}>KB</th>
   <th${s==='air'?' style="background:var(--gold);color:#231806"':''}>Air</th>
   <th${s==='bbm'?' style="background:var(--gold);color:#231806"':''}>BBM</th>
   <th>Status</th><th>Update</th><th></th></tr></thead><tbody>`;
 list.slice(0,600).forEach(c=>{
  const hi=v=>s&&s!=='tot'?' style="font-weight:800;color:var(--ink)"':'';
  h+=`<tr><td>${c.n}${c.origin==='tambahan'?' <span class="mini" style="background:#DFA22B">baru</span>':''}</td>
   <td>${c.bu||'-'}</td><td>${c.su||'-'}</td><td>${c.k||'-'}</td><td style="max-width:280px">${c.j||'-'}</td>
   <td class="num"${s==='ab'?hi():''}>${c.ab}</td><td class="num"${s==='kb'?hi():''}>${c.kb}</td>
   <td class="num"${s==='air'?hi():''}>${c.air}</td><td class="num"${s==='bbm'?hi():''}>${c.bbm||0}</td>
   <td><span class="mini" style="background:${dataLevel(c)===2?'#0B9160':dataLevel(c)===1?'#DFA22B':'#94A3B8'}">${dataLevel(c)===2?'TERDATA':dataLevel(c)===1?'HISTORI':'BELUM'}</span></td>
   <td style="font-size:10px;color:var(--muted)">${c.upd||'-'}</td>
   <td><button class="ed" data-id="${c.id}">✏️</button></td></tr>`;});
 h+=`</tbody>`;
 const t=document.getElementById('db_table'); t.innerHTML=h;
 t.querySelectorAll('.ed').forEach(b=>b.onclick=()=>openPotEditor(compById[b.dataset.id]));
 renderDBUpd();

 /* keterangan keterhubungan dengan basis kendaraan */
 const host=document.getElementById('db_count');
 if(host&&!document.getElementById('db_vehnote')){
  /* CATATAN: V_ownStat/V_stat() ngitung dari breakdown bucket bulanan
     (agg.m), tapi VEH.byOwn TIDAK PUNYA field m sama sekali -- cuma
     {n,pokok,denda} polos. Jadi V_stat() selalu dapat bucket kosong dan
     hasilnya 0, meski n/pokok aslinya ada. Baca langsung dari n/pokok,
     jangan lewat V_ownStat/V_stat utk banner ini. */
  const A=VEH.byOwn.Swasta||{n:0,pokok:0}, B=VEH.byOwn.BUMN||{n:0,pokok:0}, C=VEH.byOwn.Pemerintah||{n:0,pokok:0};
  host.insertAdjacentHTML('afterend',
   `<div id="db_vehnote" class="sumstrip est" style="margin:6px 0">🚗 <b>Keterhubungan dengan basis kendaraan.</b>
     ${V_fmt(VEH.meta.total)} kendaraan terdaftar; ${V_fmt(A.n+B.n+C.n)} atas nama badan usaha/instansi
     dengan potensi PKB ${V_rpS(A.pokok+B.pokok+C.pokok)}. Rincian per perusahaan ada di panel detail masing-masing.</div>`);
 }
};


/* ==================================================================== */
/* =====================  MODUL IMPOR DATA  =========================== */
/* Tiga jalur impor: Lapor Jual · Master Kendaraan · Transaksi PKB.      */
/* Berkas dibaca & divalidasi sepenuhnya di sisi klien. Penyimpanan      */
/* permanen menunggu sambungan Supabase (lihat status di tiap kartu).    */
/* ==================================================================== */
const VIKEY='sipotda_impor_v1';
let V_IMP=(function(){try{return JSON.parse(localStorage.getItem(VIKEY))||null;}catch(e){return null;}})()
        ||{riwayat:[],supabase:{url:'',key:''}};
V_IMP.riwayat=V_IMP.riwayat||[]; V_IMP.supabase=V_IMP.supabase||{url:'',key:''};
function V_saveImp(){try{localStorage.setItem(VIKEY,JSON.stringify(V_IMP));}catch(e){}}
const V_SB_ON=()=>!!(V_IMP.supabase.url&&V_IMP.supabase.key);

/* skema kolom tiap jalur — dipakai untuk validasi & pemetaan */
const V_IMPORT_SPEC={
 lapor:{
  nm:'Lapor Jual / Mutasi', ic:'🚫', tbl:'lapor_jual', rpc:'apply_lapor_jual',
  desc:'Menonaktifkan kendaraan yang sudah dilaporkan jual, mutasi keluar, atau dihapus.',
  wajib:['no_polisi'],
  kolom:{no_polisi:['no polisi','nopol','no_polisi','nomor polisi','tnkb'],
         tgl_lapor:['tgl lapor','tanggal lapor','tgl_lapor','tanggal'],
         jenis:['jenis','status','keterangan status'],
         keterangan:['keterangan','catatan','ket']},
  efek:'Status kendaraan → tidak aktif. KPI Aktif/Tidak Aktif, tunggakan, dan potensi ikut menyesuaikan.'},
 master:{
  nm:'Master Kendaraan', ic:'🚗', tbl:'kendaraan', rpc:'upsert_kendaraan',
  desc:'Menambah kendaraan baru dan memperbarui data kendaraan lama (UPSERT per nomor polisi).',
  wajib:['no_polisi'],
  kolom:{no_polisi:['no polisi','nopol','no_polisi','nomor polisi'],
         nama_pemilik:['nama pemilik','pemilik','nama'],
         alamat:['alamat'], kode_pos:['kode pos','kodepos','kd_pos'],
         kelurahan:['kelurahan','kel'], kecamatan:['kecamatan','kec'],
         kd_jenis:['jenis','kd_jenis','kode jenis'], merek:['merek','merk'], model:['model','tipe'],
         kd_plat:['kd_plat','kode plat','warna tnkb','plat'],
         kd_bbm:['kd_bbm','kode bbm','bahan bakar','bbm'],
         akhir_pkb:['akhir jatuh tempo pkb','akhir_pkb','jatuh tempo','masa berlaku'],
         awal_pkb:['awal pkb','awal_pkb','awal jatuh tempo pkb','mulai masa pajak','awal masa pajak'],
         pkb_pokok:['pkb pokok','pkb_pokok','bea_pkb_pok','pokok'],
         pkb_denda:['pkb denda','pkb_denda','denda']},
  efek:'Kendaraan baru ditambahkan, yang lama diperbarui. Seluruh dashboard dihitung ulang.'},
 transaksi:{
  nm:'Transaksi PKB (Pembayaran)', ic:'💳', tbl:'transaksi_pkb', rpc:'upsert_transaksi',
  desc:'Mencatat pembayaran bulanan dan memajukan jatuh tempo kendaraan yang membayar. Mendukung file sederhana (pkb_pokok/pkb_denda) MAUPUN file lengkap (bea_pkb_pok, tgk2-4, opsen, BBN1, dll) — otomatis dipakai mana yang ada.',
  wajib:['no_polisi','tgl_bayar'],
  kolom:{no_polisi:['no polisi','nopol','no_polisi'],
         tgl_bayar:['tgl bayar','tanggal bayar','tgl_bayar','tanggal pembayaran','tg_bayar','tg bayar'],
         awal_pkb:['awal pkb','awal_pkb','tg awal pkb','tg_awal_pkb','tgl awal pkb','masa awal','mulai masa pajak'],
         masa_akhir:['masa akhir','masa_akhir','akhir pkb','akhir_pkb','tg akhir pkb','tg_akhir_pkb','jatuh tempo baru','akhir masa pajak','tg_akhir_pkb'],
         /* v133: file September ("clean_datamaster_smd") memakai nama kolom
            "bea_pkb_pok" buat pokok PKB, bukan "pkb_pokok" seperti file
            Juli/Agustus -- ditambah sebagai alias literal, bukan cuma field
            bea_pkb_pok terpisah di bawah, supaya pkb_pokok (dipakai RPC
            upsert_transaksi) tetap terisi dari file format ini juga. */
         pkb_pokok:['pkb pokok','pkb_pokok','bea_pkb_pok','pokok'],
         /* v87: bea_pkb_den (tanpa embel-embel) ternyata dipakai di file Agustus
            buat denda umum, beda dari bea_pkb_den1 (denda khusus tgk1) yang
            sudah ada alias-nya sendiri di bawah -- ditambah literal, bukan
            cuma pola, biar pasti kebaca lewat jalur impor manapun */
         pkb_denda:['pkb denda','denda','bea_pkb_den','bea_pkb_denda'],
         swdkllj:['swdkllj','jasa raharja'], no_skpd:['no skpd','skpd','no notice','no_notice','nomor notice'], kanal:['kanal','channel','loket'],
         /* kolom untuk melengkapi data pemilik & wilayah kendaraan BARU yang
            masuk lewat jalur ini (v73) -- nama alternatif literal nama kolom
            di file Excel SMD_Bulan_Tahun.xlsx, supaya V_tebakKolom langsung
            kenal. Tidak menimpa data lama, lihat catatan efek di bawah. */
         nama_pemilik:['nama pemilik','pemilik','nama','nm_pemilik'],
         alamat:['alamat','al_pemilik'], kode_pos:['kode pos','kodepos','kd_pos'],
         /* v80: identitas kendaraan -- ada di file transaksi bulanan (bukan cuma
            file "Master Kendaraan"), literal nama kolom persis dari Excel */
         kd_jenis:['kd_jenis_kb','kd jenis','jenis kb'],
         merek:['nm_merek_kb','kd_merek_kb','merek'],
         model:['nm_model_kb','model'],
         kd_plat:['kd_plat'], kd_bbm:['kd_bbm'],
         /* kolom file LENGKAP (format sama seperti SMD_Bulan_Tahun.xlsx) --
            nama alternatif = literal nama kolom di file Excel, biar
            V_tebakKolom langsung kenal tanpa perlu tebak-tebakan */
         tg_daftar_kb:['tg_daftar_kb','tg_daftar','tanggal daftar'],
         bea_pkb_pok:['bea_pkb_pok'], bea_pkb_den1:['bea_pkb_den1'], bea_pkb_tgk1:['bea_pkb_tgk1'],
         bea_pkb_tgk2:['bea_pkb_tgk2'], bea_pkb_tgk3:['bea_pkb_tgk3'], bea_pkb_tgk4:['bea_pkb_tgk4'],
         pkb_opsen_pok:['pkb_opsen_pok'], pkb_opsen_den:['pkb_opsen_den'],
         pkb_opsen_tgk1:['pkb_opsen_tgk1'], pkb_opsen_tgk2:['pkb_opsen_tgk2'],
         pkb_opsen_tgk3:['pkb_opsen_tgk3'], pkb_opsen_tgk4:['pkb_opsen_tgk4'],
         bea_bbn1_pok:['bea_bbn1_pok'], bea_bbn1_den:['bea_bbn1_den'],
         bbn1_opsen_pok:['bbn1_opsen_pok'], bbn1_opsen_den:['bbn1_opsen_den'],
         bea_swdkllj_pok:['bea_swdkllj_pok'],
         bea_adm:['bea_adm'], bea_plat_nomor:['bea_plat_nomor'],
         kd_bill:['kd_bill']},
  efek:'Status menunggak diperbarui, dan grafik “kendaraan membayar per bulan” menjadi bisa dihitung. Kalau file yang diupload adalah file lengkap (ada kolom tgk1-4/opsen/BBN1), nilai-nilai itu ikut tersimpan (bukan cuma pkb_pokok). Untuk kendaraan yang BARU muncul lewat impor ini, nama pemilik/alamat/kode pos/jenis/merek/model/kode plat/kode BBM ikut disimpan (tidak menimpa yang sudah ada) supaya kecamatan bisa langsung dilengkapi otomatis dari kode pos, dan kelurahan bisa dicocokkan dari alamat lewat panel di bawah.'},
 awalpkb:{
  nm:'Transaksi Lengkap (Isi Awal PKB + Lengkapi yang Kurang)', ic:'📅', tbl:'transaksi_pkb', rpc:'upsert_transaksi_lengkap',
  desc:'Mencocokkan lewat no_polisi + tgl_bayar. Kalau transaksinya SUDAH ADA, hanya melengkapi awal_pkb '
      +'(dan masa_akhir/pkb_pokok/opsen_pokok kalau kebetulan kosong — tidak pernah menimpa yang sudah ada). Kalau BELUM '
      +'ADA sama sekali, baris baru ditambahkan. TIDAK menyentuh tabel kendaraan.',
  wajib:['no_polisi','tgl_bayar','masa_akhir','awal_pkb','pkb_pokok'],
  kolom:{no_polisi:['no polisi','nopol','no_polisi'],
         tgl_bayar:['tgl bayar','tanggal bayar','tgl_bayar','tanggal pembayaran','tg_bayar','tg bayar'],
         masa_akhir:['masa akhir','masa_akhir','akhir pkb','akhir_pkb','tg akhir pkb','tg_akhir_pkb'],
         awal_pkb:['awal pkb','awal_pkb','tg awal pkb','tg_awal_pkb','tgl awal pkb','masa awal'],
         pkb_pokok:['pkb pokok','pkb_pokok','bea_pkb_pok','bea_pkb_pokok','pokok'],
         opsen_pokok:['opsen pkb','opsen_pkb','pkb_opsen_pok','pkb opsen pok','opsen pokok','opsen_pokok']},
  efek:'awal_pkb terisi pada transaksi yang cocok; transaksi yang belum pernah tercatat ditambahkan sebagai '
      +'baris baru. Kolom opsen_pokok (kalau ada di file) ikut disimpan RIIL — dipakai di export nopol '
      +'(Jatuh Tempo per Bulan), menggantikan estimasi 66%. Kartu Realisasi Telat & Tunggakan jadi lebih '
      +'lengkap & akurat setelahnya.'}
};

let V_impJalur='transaksi', V_impPrev=null;

function V_tebakKolom(headers,spec){
 const low=headers.map(h=>String(h||'').toLowerCase().trim());
 const map={};
 for(const field in spec.kolom){
  const kand=spec.kolom[field];
  let idx=-1;
  for(const k of kand){ idx=low.findIndex(h=>h===k); if(idx>=0)break; }
  if(idx<0)for(const k of kand){ idx=low.findIndex(h=>h.includes(k)); if(idx>=0)break; }
  if(idx>=0)map[field]=idx;
 }
 return map;
}

function renderImpor(){
 const host=document.getElementById('impwrap');
 const spec=V_IMPORT_SPEC[V_impJalur];
 let h=`<div class="pagehead"><h2>Impor Data</h2>
   <span class="sub">Perbarui data kendaraan &amp; transaksi secara berkala — berkas divalidasi di sini, disimpan permanen lewat Supabase</span></div>`;

 /* status sambungan */
 h+=`<div class="sumstrip ${V_SB_ON()?'':'est'}" style="margin-bottom:14px">
   <b>${V_SB_ON()?'🟢 Supabase tersambung':'🟡 Supabase belum tersambung'}</b>
   <span class="sn">${V_SB_ON()?'Impor akan ditulis permanen ke basis data.'
     :'Berkas tetap bisa dibaca, divalidasi, dan dipratinjau. Penulisan permanen aktif setelah tersambung.'}</span></div>`;

 /* pilih jalur */
 h+=`<div class="grid-3c" style="margin-bottom:14px">
  ${Object.entries(V_IMPORT_SPEC).map(([k,s])=>`
   <div class="sec ${k===V_impJalur?'':''}" data-jalur="${k}" style="cursor:pointer;margin:0;
     ${k===V_impJalur?'border-color:var(--gold);box-shadow:0 0 0 2px var(--gold-soft)':''}">
    <h3>${s.ic} ${s.nm}</h3><div class="d" style="margin:0">${s.desc}</div>
    <div style="font-size:10px;color:var(--muted);margin-top:7px">tabel <b>${s.tbl}</b></div></div>`).join('')}
 </div>`;

 /* panel unggah */
 h+=`<div class="sec"><h3>${spec.ic} Unggah berkas — ${spec.nm}</h3>
  <div class="d">${spec.desc} Kolom wajib: ${spec.wajib.map(w=>`<b>${w}</b>`).join(', ')}.
   Format .xlsx atau .csv; nama kolom dikenali otomatis.</div>
  <div class="vbar">
   <input type="file" id="imp_file" accept=".xlsx,.xls,.csv" style="flex:1 1 260px">
   <button class="fbtn sec" id="imp_tmpl">⬇️ Unduh templat kolom</button>
  </div>
  <div id="imp_hasil"></div>
  <div class="notebox" style="margin-top:12px"><b>Yang terjadi setelah impor:</b> ${spec.efek}</div>
 </div>`;

 /* pengaturan supabase */
 h+=`<div class="sec"><h3>🔌 Sambungan Supabase</h3>
  <div class="d">Isi URL proyek dan kunci publik (anon). Skema tabel &amp; fungsi UPSERT sudah disiapkan pada berkas SQL terpisah.</div>
  <div class="vbar">
   <input id="sb_url" type="text" placeholder="https://xxxx.supabase.co" value="${V_IMP.supabase.url||''}" style="flex:1 1 260px">
   <input id="sb_key" type="password" placeholder="anon public key" value="${V_IMP.supabase.key||''}" style="flex:1 1 220px">
   <button class="fbtn pri" id="sb_save">💾 Simpan</button>
   ${V_SB_ON()?`<button class="fbtn sec" id="sb_test">🔍 Uji sambungan</button>`:''}
  </div>
  <div id="sb_status" style="font-size:11.5px;color:var(--muted);margin-top:7px"></div>
  <div style="font-size:10.5px;color:var(--muted);margin-top:7px">Fungsi yang dipanggil untuk jalur ini:
   <b>${spec.rpc}()</b> — tersedia pada berkas <i>supabase_schema_sipotda.sql</i>.</div>
 </div>`;

 /* riwayat */
 h+=`<div class="sec"><h3>📜 Riwayat Impor</h3>
  <div class="d">Setiap impor tercatat lengkap: jalur, berkas, jumlah baris, dan hasil validasinya.</div>
  ${V_IMP.riwayat.length?`<div class="vtablewrap" style="max-height:320px"><table class="vtable">
   <thead><tr><th>Waktu</th><th>Jalur</th><th>Berkas</th><th>Baris</th><th>Valid</th><th>Ditolak</th><th>Status</th></tr></thead><tbody>
   ${V_IMP.riwayat.slice().reverse().map(r=>`<tr><td>${r.ts}</td><td>${V_IMPORT_SPEC[r.jalur]?V_IMPORT_SPEC[r.jalur].nm:r.jalur}</td>
     <td>${r.file}</td><td class="num">${V_fmt(r.n)}</td><td class="num">${V_fmt(r.valid)}</td>
     <td class="num">${V_fmt(r.tolak)}</td>
     <td><span class="tag ${r.status==='tersimpan'?'ok':'soon'}">${r.status}</span></td></tr>`).join('')}
   </tbody></table></div>
   <button class="fbtn sec" id="imp_clear" style="margin-top:10px;color:var(--red)">🗑️ Kosongkan riwayat</button>`
  :`<div style="font-size:12px;color:var(--muted)">Belum ada impor.</div>`}
 </div>`;

 host.innerHTML=h;

 host.querySelectorAll('[data-jalur]').forEach(el=>el.onclick=()=>{V_impJalur=el.dataset.jalur;renderImpor();});
 document.getElementById('imp_file').onchange=e=>V_bacaBerkas(e.target.files[0]);
 document.getElementById('imp_tmpl').onclick=()=>V_unduhTemplat(spec);
 document.getElementById('sb_save').onclick=()=>{
  V_IMP.supabase={url:(document.getElementById('sb_url').value||'').trim(),
                  key:(document.getElementById('sb_key').value||'').trim()};
  V_saveImp(); renderImpor();
  document.getElementById('sb_status').textContent='Tersimpan di perangkat ini.';
 };
 const st=document.getElementById('sb_test');
 if(st)st.onclick=V_ujiSupabase;
 const cl=document.getElementById('imp_clear');
 if(cl)cl.onclick=()=>{if(confirm('Kosongkan seluruh riwayat impor?')){V_IMP.riwayat=[];V_saveImp();renderImpor();}};
}

function V_unduhTemplat(spec){
 const cols=Object.keys(spec.kolom);
 const wb=XLSX.utils.book_new();
 XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([cols]),'Data');
 XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([
  ['Templat impor — '+spec.nm],['Tabel tujuan',spec.tbl],['Fungsi',spec.rpc+'()'],
  ['Kolom wajib',spec.wajib.join(', ')],[''],
  ['Kolom','Nama alternatif yang dikenali'],
  ...cols.map(c=>[c,spec.kolom[c].join(' / ')])]),'Petunjuk');
 XLSX.writeFile(wb,'templat_'+spec.tbl+'.xlsx');
}

function V_bacaBerkas(file){
 if(!file)return;
 const spec=V_IMPORT_SPEC[V_impJalur];
 const out=document.getElementById('imp_hasil');
 out.innerHTML=`<div class="skel" style="height:16px;margin-top:12px"></div>
   <div class="skel" style="height:16px;width:70%"></div><div class="skel" style="height:16px;width:45%"></div>`;
 const rd=new FileReader();
 rd.onload=ev=>{
  try{
   const wb=XLSX.read(ev.target.result,{type:'array',cellDates:true});
   const ws=wb.Sheets[wb.SheetNames[0]];
   const rows=XLSX.utils.sheet_to_json(ws,{header:1,raw:false,defval:''});
   if(!rows.length){out.innerHTML='<div class="sumstrip est">Berkas kosong.</div>';return;}
   const headers=rows[0], body=rows.slice(1).filter(r=>r.some(c=>String(c||'').trim()!==''));
   const map=V_tebakKolom(headers,spec);
   const hilang=spec.wajib.filter(w=>map[w]===undefined);
   const valid=[],tolak=[];
   body.forEach((r,i)=>{
    const rec={}; for(const f in map)rec[f]=String(r[map[f]]||'').trim();
    const kurang=spec.wajib.filter(w=>!rec[w]);
    if(kurang.length)tolak.push({baris:i+2,alasan:'kosong: '+kurang.join(', ')});
    else valid.push(rec);
   });
   V_impPrev={file:file.name,spec:spec,map:map,valid:valid,tolak:tolak,n:body.length};
   let h=`<div class="sumstrip ${hilang.length?'est':''}" style="margin-top:12px">
     <b>${file.name}</b><span class="sv">${V_fmt(body.length)} baris</span>
     <span class="sv" style="color:var(--green)">${V_fmt(valid.length)} valid</span>
     ${tolak.length?`<span class="sv" style="color:var(--red)">${V_fmt(tolak.length)} ditolak</span>`:''}
     <span class="sn">${hilang.length?'kolom wajib belum terdeteksi':'pemetaan kolom otomatis berhasil'}</span></div>`;
   h+=`<div style="font-size:10px;font-weight:800;color:var(--muted);text-transform:uppercase;margin:12px 0 6px">Pemetaan kolom</div>
     <div class="vehbox">${Object.keys(spec.kolom).map(f=>`<div class="vrow">
       <span>${f}${spec.wajib.includes(f)?' <b style="color:var(--red)">*</b>':''}</span>
       <span class="vv" style="font-size:11px">${map[f]!==undefined?headers[map[f]]:'<span style="color:var(--muted)">— tidak ada —</span>'}</span></div>`).join('')}</div>`;
   if(hilang.length)h+=`<div class="notebox" style="margin-top:10px">Kolom wajib <b>${hilang.join(', ')}</b> tidak ditemukan. Periksa judul kolom, atau unduh templat di atas.</div>`;
   if(valid.length){
    h+=`<div style="font-size:10px;font-weight:800;color:var(--muted);text-transform:uppercase;margin:12px 0 6px">Pratinjau 5 baris pertama</div>
     <div class="vtablewrap"><table class="vtable"><thead><tr>${Object.keys(spec.kolom).map(f=>`<th>${f}</th>`).join('')}</tr></thead><tbody>
     ${valid.slice(0,5).map(v=>`<tr>${Object.keys(spec.kolom).map(f=>`<td>${v[f]||'-'}</td>`).join('')}</tr>`).join('')}
     </tbody></table></div>`;
   }
   if(tolak.length)h+=`<div class="notebox" style="margin-top:10px"><b>${tolak.length} baris ditolak.</b>
     Contoh: ${tolak.slice(0,3).map(t=>`baris ${t.baris} (${t.alasan})`).join(' · ')}</div>`;
   h+=`<div class="formbtns" style="margin-top:12px">
     <button class="fbtn pri" id="imp_kirim" ${(!valid.length||hilang.length)?'disabled style="opacity:.5;cursor:not-allowed"':''}>
      ${V_SB_ON()?'⬆️ Kirim ke Supabase':'⬆️ Kirim (butuh Supabase)'}</button>
     <button class="fbtn sec" id="imp_uji" ${(!valid.length||hilang.length||!V_SB_ON())?'disabled style="opacity:.5;cursor:not-allowed"':''}
       title="Kirim 1 baris pertama dan tampilkan payload + jawaban mentah server untuk menemukan penyebab impor gagal">🧪 Uji Kirim (1 baris)</button>
     <button class="fbtn sec" id="imp_batal">✕ Batal</button></div>
     <div id="imp_diag"></div>`;
   out.innerHTML=h;
   const kirim=document.getElementById('imp_kirim');
   if(kirim&&valid.length&&!hilang.length)kirim.onclick=V_kirimImpor;
   const uji=document.getElementById('imp_uji');
   if(uji&&valid.length&&!hilang.length&&V_SB_ON())uji.onclick=V_ujiKirim;
   document.getElementById('imp_batal').onclick=()=>{V_impPrev=null;out.innerHTML='';
    document.getElementById('imp_file').value='';};
  }catch(err){
   out.innerHTML=`<div class="sumstrip est" style="margin-top:12px">Gagal membaca berkas: ${err.message}</div>`;
  }
 };
 rd.readAsArrayBuffer(file);
}

/* Rapikan tanggal jadi ISO (YYYY-MM-DD). Menerima "12/01/2025", "2025-01-12",
   objek Date, atau serial Excel. Mengembalikan '' bila tidak bisa dibaca.
   PENTING: untuk objek Date, pakai komponen tanggal LOKAL (getFullYear/
   getMonth/getDate), BUKAN toISOString() — toISOString() selalu memakai UTC,
   sehingga di zona waktu UTC+ (mis. WITA/WIB), tengah malam lokal berubah
   jadi "kemarin" di UTC dan tanggalnya mundur 1 hari. Ini penyebab bug
   tanggal mundur 1 hari saat impor CSV (SheetJS membaca sel tanggal CSV
   sebagai objek Date lokal, lalu toISOString() menggesernya). */
function V_toISODateLokal(v){
 const p=n=>String(n).padStart(2,'0');
 return `${v.getFullYear()}-${p(v.getMonth()+1)}-${p(v.getDate())}`;
}
function V_toISODate(v){
 if(v===null||v===undefined)return '';
 if(v instanceof Date && !isNaN(v)) return V_toISODateLokal(v);
 let s=String(v).trim(); if(!s)return '';
 /* serial Excel (angka murni) */
 if(/^\d{4,6}$/.test(s)){
  const base=new Date(Date.UTC(1899,11,30)); base.setUTCDate(base.getUTCDate()+(+s));
  return base.toISOString().slice(0,10);
 }
 s=s.replace(/[.]/g,'-').replace(/\//g,'-');
 let m=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);      /* YYYY-MM-DD */
 if(m)return `${m[1]}-${String(m[2]).padStart(2,'0')}-${String(m[3]).padStart(2,'0')}`;
 m=s.match(/^(\d{1,2})-(\d{1,2})-(\d{4})/);           /* DD-MM-YYYY */
 if(m)return `${m[3]}-${String(m[2]).padStart(2,'0')}-${String(m[1]).padStart(2,'0')}`;
 const dt=new Date(s); return isNaN(dt)?'':V_toISODateLokal(dt);
}

/* Bentuk baris siap-kirim: buang spasi, ubah field bertanda "tgl"/"masa" ke ISO,
   dan hapus baris yang kolom wajibnya kosong (ini penyebab umum RPC menerima
   array kosong: seluruh isi jadi string kosong setelah pembacaan Excel). */
function V_rowsSiapKirim(spec, rows){
 const out=[];
 for(const r of rows){
  const rec={};
  for(const f in r){
   let val=r[f];
   if(/tgl|tanggal|masa_akhir|akhir|awal|tg_/.test(f)) val=V_toISODate(val);
   else val=(val===null||val===undefined)?'':String(val).trim();
   if(val!=='') rec[f]=val;
  }
  const kurang=spec.wajib.filter(w=>!rec[w]);
  if(!kurang.length) out.push(rec);
 }
 return out;
}

async function V_kirimRPC(spec, rows){
 const res=await fetch(V_IMP.supabase.url.replace(/\/$/,'')+'/rest/v1/rpc/'+spec.rpc,{
  method:'POST',
  headers:{'Content-Type':'application/json','apikey':V_IMP.supabase.key,
           'Authorization':'Bearer '+V_IMP.supabase.key,'Prefer':'return=representation'},
  body:JSON.stringify({p_import_id:Date.now(),p_rows:rows})});
 const teks=await res.text();
 return {ok:res.ok, status:res.status, teks:teks};
}

/* --- Uji Kirim: 1 baris pertama, tampilkan payload & jawaban mentah --- */
async function V_ujiKirim(){
 if(!V_impPrev)return;
 const p=V_impPrev, spec=p.spec;
 const box=document.getElementById('imp_diag');
 const bersih=V_rowsSiapKirim(spec, p.valid);
 if(!bersih.length){
  box.innerHTML=`<div class="notebox" style="margin-top:10px;border-color:var(--red)">
   <b>Tidak ada baris yang lolos setelah dirapikan.</b> Semua kolom wajib
   (${spec.wajib.join(', ')}) kosong setelah pembacaan berkas. Periksa apakah
   judul kolom pada berkas cocok, atau kolom tanggal terbaca sebagai teks kosong.</div>`;
  return;
 }
 const satu=[bersih[0]];
 const payload={p_import_id:Date.now(), p_rows:satu};
 box.innerHTML=`<div class="notebox" style="margin-top:10px">Mengirim 1 baris uji ke <b>${spec.rpc}()</b>…</div>`;
 try{
  const r=await V_kirimRPC(spec, satu);
  const potongan=(r.teks||'').slice(0,600).replace(/[<>]/g,c=>c==='<'?'&lt;':'&gt;');
  box.innerHTML=`<div class="notebox" style="margin-top:10px;border-color:${r.ok?'#0B9160':'var(--red)'}">
   <b>${r.ok?'🟢 1 baris uji berhasil dikirim':'🔴 Uji gagal (HTTP '+r.status+')'}</b>
   <div style="margin-top:8px;font-size:10px;font-weight:800;color:var(--muted);text-transform:uppercase">Payload yang dikirim (p_rows[0])</div>
   <pre style="white-space:pre-wrap;font-size:11px;background:var(--panel);padding:8px;border-radius:8px;margin:4px 0;overflow:auto">${JSON.stringify(satu[0],null,2)}</pre>
   <div style="font-size:10px;font-weight:800;color:var(--muted);text-transform:uppercase">Jawaban mentah server</div>
   <pre style="white-space:pre-wrap;font-size:11px;background:var(--panel);padding:8px;border-radius:8px;margin:4px 0;overflow:auto">${potongan||'(kosong)'}</pre>
   ${r.ok?'':`<div style="font-size:11px;color:var(--muted)">Petunjuk: jika jawaban menyebut kolom/tipe, cocokkan nama & tipe parameter fungsi <b>${spec.rpc}(p_import_id bigint, p_rows jsonb)</b> di SQL Editor. Jika berstatus 404, fungsi belum dibuat.</div>`}
   </div>`;
 }catch(err){
  box.innerHTML=`<div class="notebox" style="margin-top:10px;border-color:var(--red)">
   🔴 Tidak dapat menghubungi server: ${err.message}</div>`;
 }
}

async function V_kirimImpor(){
 if(!V_impPrev)return;
 const p=V_impPrev, spec=p.spec;
 const catat=(status,ket)=>{
  V_IMP.riwayat.push({ts:new Date().toLocaleString('id-ID'),jalur:V_impJalur,file:p.file,
    n:p.n,valid:p.valid.length,tolak:p.tolak.length,status:status,ket:ket||''});
  V_saveImp();
 };
 if(!V_SB_ON()){
  catat('tertunda','menunggu sambungan Supabase');
  alert(`Berkas sudah divalidasi: ${p.valid.length} baris siap kirim.\n\n`
   +`Penulisan permanen memerlukan sambungan Supabase. Isi URL & kunci pada bagian "Sambungan Supabase",\n`
   +`lalu jalankan berkas supabase_schema_sipotda.sql di SQL Editor agar fungsi ${spec.rpc}() tersedia.\n\n`
   +`Impor ini tercatat di Riwayat dengan status "tertunda".`);
  renderImpor(); return;
 }
 const rows=V_rowsSiapKirim(spec, p.valid);
 if(!rows.length){
  alert('Setelah dirapikan, tidak ada baris yang lolos (kolom wajib kosong). '
   +'Gunakan tombol "Uji Kirim" untuk melihat detailnya.');
  return;
 }
 V_busy(()=>{},'Mengirim ke Supabase…');
 try{
  const r=await V_kirimRPC(spec, rows);
  if(!r.ok)throw new Error('HTTP '+r.status+' — '+(r.teks||'').slice(0,140));

  /* Kalau RPC mengembalikan JSON dengan rincian (mis. upsert_awal_pkb:
     baris_diterima/baris_cocok/baris_terupdate/baris_tak_ketemu), tampilkan
     apa adanya — jangan cuma bilang "berhasil" tanpa detail. */
  let rincian = '';
  try{
    const j = JSON.parse(r.teks);
    const obj = Array.isArray(j) ? j[0] : j;
    if (obj && typeof obj === 'object'){
      const baris = Object.entries(obj).map(([k,v])=>`  • ${k}: ${v}`).join('\n');
      if (baris) rincian = '\n\nRincian dari server:\n'+baris;
    }
  }catch(_e){ /* bukan JSON / bentuk lain — abaikan, tetap tampilkan pesan umum */ }

  catat('tersimpan', rows.length+' baris (dari '+p.valid.length+' valid)'+(rincian?' · lihat rincian':''));
  alert(`Berhasil. ${rows.length} baris terkirim ke tabel ${spec.tbl}.`
   +(rows.length!==p.valid.length?`\n(${p.valid.length-rows.length} baris dilewati karena kolom wajib kosong setelah dirapikan.)`:'')
   +rincian);
 }catch(err){
  catat('gagal',err.message);
  alert('Gagal mengirim: '+err.message+'\n\nGunakan "Uji Kirim" untuk melihat payload & jawaban server.');
 }
 V_impPrev=null; renderImpor();
}

async function V_ujiSupabase(){
 const el=document.getElementById('sb_status');
 el.textContent='Menguji…';
 try{
  const res=await fetch(V_IMP.supabase.url.replace(/\/$/,'')+'/rest/v1/kendaraan?select=id&limit=1',{
   headers:{'apikey':V_IMP.supabase.key,'Authorization':'Bearer '+V_IMP.supabase.key}});
  el.innerHTML=res.ok?'🟢 Tersambung — tabel <b>kendaraan</b> terbaca.'
   :`🔴 Gagal (HTTP ${res.status}). Pastikan skema SQL sudah dijalankan dan RLS mengizinkan baca.`;
 }catch(err){ el.textContent='🔴 Tidak dapat menghubungi: '+err.message; }
}


/* ================= CSS TAMBAHAN (disuntik runtime, tidak mengubah CSS asli) ================= */
(function(){const st=document.createElement('style');st.textContent=`
.crow.drill,.rk.drill,.ins.drill,.bkt.drill{cursor:pointer;transition:transform .12s,box-shadow .12s}
.crow.drill:hover .cn{color:var(--gold);text-decoration:underline}
.crow.drill:hover .ct{outline:2px solid var(--gold-soft)}
.rk.drill:hover,.ins.drill:hover,.bkt.drill:hover{transform:translateX(2px);box-shadow:0 2px 10px rgba(14,51,46,.13)}
.bkt.drill:hover{border-color:var(--gold)}
.segwrap{display:inline-flex;gap:3px;background:var(--tintb);padding:3px;border-radius:9px}
.seg{font:inherit;font-size:11.5px;font-weight:800;border:0;background:transparent;color:var(--muted);
 padding:6px 11px;border-radius:7px;cursor:pointer;white-space:nowrap}
.seg.on{background:var(--ink);color:#fff}
.sumstrip{display:flex;flex-wrap:wrap;align-items:baseline;gap:10px;background:var(--panel);
 border:1px solid var(--line);border-left:5px solid var(--green);border-radius:10px;padding:9px 13px;font-size:12px;margin-bottom:2px}
.sumstrip.est{border-left-color:var(--amber);color:#7A5A0E;background:#FFFAEF;display:block}
.sumstrip b{font-size:12.5px;color:var(--ink)}
.sumstrip .sv{font-weight:800;color:var(--ink);font-size:13px}
.sumstrip .sn{font-size:10.5px;color:var(--muted);margin-left:auto;font-weight:600}
.drillbar{display:flex;align-items:center;gap:9px;background:var(--gold-soft);border:1px solid #F0DCA5;
 border-radius:10px;padding:7px 12px;font-size:12px;color:#7A5A0E;margin-bottom:7px}
.drillbar .dclr{margin-left:auto;font:inherit;font-size:11px;font-weight:800;border:1px solid #E6CE99;
 background:#fff;color:#7A5A0E;border-radius:7px;padding:4px 9px;cursor:pointer}
#vbusy{position:fixed;inset:0;z-index:5000;background:rgba(238,241,239,.72);display:none;
 align-items:center;justify-content:center;backdrop-filter:blur(1.5px)}
#vbusy.on{display:flex}
#vbusy .bx{background:#fff;border:1px solid var(--line);border-radius:14px;padding:18px 26px;
 box-shadow:var(--shadow);text-align:center;font-size:12.5px;font-weight:700;color:var(--ink)}
#vbusy .sp{width:26px;height:26px;margin:0 auto 9px;border:3px solid var(--gold-soft);
 border-top-color:var(--gold);border-radius:50%;animation:vspin .7s linear infinite}
@keyframes vspin{to{transform:rotate(360deg)}}
.skel{background:linear-gradient(90deg,#E6EFEC 25%,#F3FAF8 50%,#E6EFEC 75%);background-size:200% 100%;
 animation:vskel 1.1s infinite;border-radius:8px;height:14px;margin:7px 0}
@keyframes vskel{0%{background-position:200% 0}100%{background-position:-200% 0}}
.vehbox{border:1px solid var(--line);border-radius:11px;padding:10px 12px;background:#fff;margin-top:6px}
.vehbox .vrow{display:flex;justify-content:space-between;font-size:11.5px;padding:3px 0;border-bottom:1px dotted var(--tintb)}
.vehbox .vrow:last-child{border-bottom:0}
.vehbox .vv{font-weight:800;color:var(--ink)}

/* ============ LAPISAN VIBRANT ============
   Latar tetap netral-terang; warna disimpan untuk DATA, bukan untuk dekorasi.
   Tint lembut + gradien halus dipakai agar elemen penting menonjol
   tanpa menaikkan kontras sampai menyilaukan.                          */
header{background:linear-gradient(102deg,var(--ink3) 0%,var(--ink2) 55%,var(--ink) 100%)}
.seal{box-shadow:inset 0 0 0 2px rgba(255,255,255,.4),0 2px 10px rgba(223,162,43,.45)}
.tab.active{box-shadow:0 2px 8px rgba(0,0,0,.18)}
.modebtn.active{background:linear-gradient(135deg,#F2B440,#DFA22B);box-shadow:0 2px 9px rgba(223,162,43,.4)}

/* KPI — tint sesuai makna, garis aksen lebih tebal, angka lebih besar */
.kpi{background:linear-gradient(180deg,#FFFFFF 0%,#FBFCFE 100%)}
.kpi::before{width:5px}
.kpi .v{font-size:23px}
.kpi.g{background:linear-gradient(180deg,#EDFBF4 0%,#FFFFFF 72%)}
.kpi.r{background:linear-gradient(180deg,#FFF0F4 0%,#FFFFFF 72%)}
.kpi.a{background:linear-gradient(180deg,#FFF7E6 0%,#FFFFFF 72%)}
.kpi.b{background:linear-gradient(180deg,#EEF4FF 0%,#FFFFFF 72%)}
.kpi.g .v{color:#046C4E}.kpi.r .v{color:#B01441}.kpi.a .v{color:#9A6208}.kpi.b .v{color:#1D4ED8}

/* kartu status pajak — ramp berurutan hijau→biru→amber→oranye→merah */
.bkt{background:linear-gradient(180deg,#FFFFFF,#FCFDFF)}
.bkt.belum{border-left-color:#0B9160;background:linear-gradient(180deg,#EDFBF4,#FFFFFF 70%)}
.bkt.jtb  {border-left-color:#2563EB;background:linear-gradient(180deg,#EEF4FF,#FFFFFF 70%)}
.bkt.t1   {border-left-color:#E8931B;background:linear-gradient(180deg,#FFF7E6,#FFFFFF 70%)}
.bkt.t2   {border-left-color:#E35410;background:linear-gradient(180deg,#FFF1E8,#FFFFFF 70%)}
.bkt.t3   {border-left-color:#D81E4A;background:linear-gradient(180deg,#FFF0F4,#FFFFFF 70%)}
.bkt.belum .bv{color:#046C4E}.bkt.jtb .bv{color:#1D4ED8}.bkt.t1 .bv{color:#9A6208}
.bkt.t2 .bv{color:#B24308}.bkt.t3 .bv{color:#B01441}

/* batang grafik: gradien halus supaya terbaca "berisi", bukan blok datar */
.crow .ct{background:var(--tintb)}
.crow .ct i{background:linear-gradient(90deg,var(--ink2),var(--ink))}
.crow.drill:hover .ct i{filter:saturate(1.25) brightness(1.06)}

/* badge teks: versi lebih pekat agar teks putih tetap terbaca (kontras) */
.tag.ok{background:#047857}.tag.due{background:#1D4ED8}
.tag.soon{background:#B45309}.tag.late{background:#BE123C}
.jbadge{background:#FDF2D9;color:#8F5E0C}
/* peringkat #1: teks gelap di atas emas (putih terlalu tipis kontrasnya) */
.rk .no{background:var(--ink2)}
.rk .no.top{background:linear-gradient(135deg,#F2B440,#DFA22B);color:#231806}

/* tabel: kepala bergradien, baris hover lebih hidup */
.vtable th,.dbtable th{background:linear-gradient(180deg,var(--ink2),var(--ink))}
.vtable tbody tr:hover td{background:var(--tint)}
.dbtable tr:hover td{background:var(--tint)}

/* ringkasan & drill */
.sumstrip{background:linear-gradient(90deg,#EDFBF4,#FFFFFF 60%);border-left-color:#0B9160}
.sumstrip.est{background:linear-gradient(90deg,#FFF7E6,#FFFDF7 60%);border-left-color:#E8931B}
.drillbar{background:linear-gradient(90deg,#FDF2D9,#FFFCF4)}
.seg.on{background:linear-gradient(135deg,var(--ink2),var(--ink))}

/* insight & panel */
.ins{background:linear-gradient(180deg,#FFFFFF,#FBFCFE)}
.ins .ic{background:linear-gradient(135deg,#FDF2D9,#F7E3B8)}
.ins.drill:hover{border-color:#DFA22B}
.sec{box-shadow:0 1px 3px rgba(20,30,45,.07),0 6px 18px rgba(20,30,45,.05)}
.detail .top,.vdetail .vtop{background:linear-gradient(120deg,var(--ink2),var(--ink))}
.legend{box-shadow:0 6px 22px rgba(20,30,45,.17)}
.btn.pri,.fbtn.pri{background:linear-gradient(135deg,var(--ink2),var(--ink))}
.notebox{background:linear-gradient(180deg,#FFFAEF,#FFFDF8)}
`;document.head.appendChild(st);})();

/* ================= INDIKATOR LOADING ================= */
(function(){const d=document.createElement('div');d.id='vbusy';
 d.innerHTML='<div class="bx"><div class="sp"></div><span id="vbusytxt">Menghitung…</span></div>';
 document.body.appendChild(d);})();
function V_busy(fn,msg){
 const el=document.getElementById('vbusy');
 document.getElementById('vbusytxt').textContent=msg||'Menghitung ulang…';
 el.classList.add('on');
 setTimeout(()=>{try{fn();}finally{el.classList.remove('on');}},16);
}

/* ================= PENGHUBUNG PERUSAHAAN ↔ KENDARAAN =================
   Memakai indeks pemilik badan usaha dari SELURUH 758.143 baris (bukan contoh).
   Pencocokan toleran typo: normalisasi → indeks token → skor kemiripan.       */
function V_normOwn(s){
 let u=(s||'').toUpperCase();
 u=u.replace(/^(PT|CV|UD|PD|KOPERASI|YAYASAN|FIRMA|PERKUMPULAN)[.\s]+/,'');
 return u.replace(/[.,\-]/g,' ').replace(/\s+/g,' ').trim();
}
/* indeks token dibangun sekali, saat pertama dibutuhkan */
let V_TOK=null;
function V_buildTok(){
 if(V_TOK)return V_TOK; V_TOK={};
 for(const k in VOWN){
  const seen={};
  k.split(' ').forEach(t=>{ if(t.length<4||seen[t])return; seen[t]=1;
   (V_TOK[t]=V_TOK[t]||[]).push(k); });
 }
 return V_TOK;
}
function V_lev(a,b){
 if(a===b)return 0;
 const m=a.length,n=b.length;
 if(!m||!n)return Math.max(m,n);
 if(Math.abs(m-n)>4)return 99;
 let prev=Array.from({length:n+1},(_,i)=>i),cur=new Array(n+1);
 for(let i=1;i<=m;i++){cur[0]=i;
  for(let j=1;j<=n;j++)cur[j]=Math.min(prev[j]+1,cur[j-1]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1));
  const t=prev;prev=cur;cur=t;}
 return prev[n];
}
function V_sim(a,b){
 if(a===b)return 1;
 const A=a.split(' ').filter(Boolean), B=b.split(' ').filter(Boolean);
 const setB=new Set(B); let hit=0;
 A.forEach(t=>{if(setB.has(t))hit++;});
 const jac=hit/Math.max(1,new Set(A.concat(B)).size);
 const L=V_lev(a,b), lev=1-L/Math.max(a.length,b.length,1);
 return Math.max(jac*0.55+lev*0.45, (a.indexOf(b)>=0||b.indexOf(a)>=0)&&Math.min(a.length,b.length)>=9?0.9:0);
}
const V_MCACHE={};
function V_ownMatch(name){
 const k=V_normOwn(name);
 if(!k||k.length<5)return null;
 if(V_MCACHE[k]!==undefined)return V_MCACHE[k];
 let res=null;
 if(VOWN[k])res={key:k,score:1,exact:true};
 else{
  const TOK=V_buildTok(), cand={}; 
  k.split(' ').forEach(t=>{ if(t.length<4)return;
   (TOK[t]||[]).forEach(ok=>cand[ok]=(cand[ok]||0)+1); });
  let best=null,bs=0,cnt=0;
  for(const ok in cand){ if(++cnt>400)break;
   const sc=V_sim(k,ok); if(sc>bs){bs=sc;best=ok;} }
  if(best&&bs>=0.82)res={key:best,score:bs,exact:false};
 }
 return V_MCACHE[k]=res;
}
function V_compVeh(name){
 const m=V_ownMatch(name); if(!m)return null;
 const o=VOWN[m.key]; if(!o)return null;
 return {n:o.n,pokok:o.pokok,denda:o.denda,menunggak:o.mn,tunggakanRp:o.mnrp,
         kec:o.kec,nopol:o.np||[],nama:o.nm,match:m};
}
/* sisipkan blok kendaraan ke panel detail perusahaan */
const _origShowDetail=showDetail;
showDetail=function(c){
 _origShowDetail(c);
 if(!c)return;
 const host=document.getElementById('dbody'); if(!host)return;
 const v=V_compVeh(c.n);
 host.insertAdjacentHTML('beforeend',
  `<div style="font-size:11px;color:#2563EB;margin-top:13px;font-weight:800">KENDARAAN BERMOTOR TERDAFTAR</div>
   <div style="font-size:9.5px;color:var(--muted);margin-bottom:4px">Dicocokkan dengan nama pemilik pada seluruh ${V_fmt(VEH.meta.total)} kendaraan.</div>
   ${v?`<div class="vehbox">
     <div class="vrow"><span>Terdaftar atas nama</span><span class="vv" style="font-size:11px">${v.nama}</span></div>
     <div class="vrow"><span>Jumlah kendaraan</span><span class="vv">${V_fmt(v.n)} unit</span></div>
     <div class="vrow"><span>Kecamatan dominan</span><span class="vv">${v.kec||'-'}</span></div>
     <div class="vrow"><span>Menunggak</span><span class="vv" style="color:var(--red)">${V_fmt(v.menunggak)} unit</span></div>
     <div class="vrow"><span>Potensi PKB setahun</span><span class="vv">${V_rp(v.pokok)}</span></div>
     <div class="vrow"><span>Nilai tunggakan</span><span class="vv" style="color:var(--red)">${V_rp(v.tunggakanRp)}</span></div>
    </div>
    <div style="font-size:10px;color:var(--muted);margin-top:5px">
     ${v.match.exact?'<span class="tag ok">cocok persis</span>':`<span class="tag soon">cocok ~${Math.round(v.match.score*100)}%</span> ejaan berbeda, dianggap perusahaan yang sama`}
     &nbsp;${v.nopol.slice(0,5).join(' · ')}${v.n>5?' …':''}</div>
    <button class="fbtn sec" style="margin-top:7px;font-size:11.5px;padding:7px 12px" onclick="V_drillComp('${(c.n||'').replace(/'/g,"\\'")}')">🚗 Lihat daftar kendaraannya</button>`
   :`<div class="vehbox"><div style="font-size:11.5px;color:var(--muted)">
      Tidak ditemukan kendaraan atas nama ini pada basis ${V_fmt(VEH.meta.total)} kendaraan.</div></div>`}`);
};
function V_drillComp(name){
 const v=V_compVeh(name);
 V_f=V_F0(); V_page=300;
 if(v&&v.match)V_f.ownerKey=v.match.key;      /* kunci sama persis dgn yg dipakai panel detail -> agregat eksak */
 V_drillNote=`Perusahaan: <b>${name}</b>${v?` — ${V_fmt(v.n)} unit, ${V_rp(v.pokok)}`:' — tidak ditemukan kecocokan'}`;
 V_busy(()=>{V_setMode('kendaraan','vehlist');_origSwitchView('vehlist');renderVehList();V_syncFilterUI();V_renderTable();});
}



/* ==================================================================== */
/* =====================  TEMA WARNA DASAR (modular)  ================= */
/* Basis diubah lewat CSS variable, jadi seluruh komponen ikut berganti  */
/* tanpa menyentuh logika apa pun. Warna semantik (hijau/merah/amber)    */
/* sengaja TIDAK ikut berganti agar makna status pajak tetap konsisten.  */
const V_THEMES={
 navy:  {nm:'Biru Laut', sw:'#0E2E52',
   v:{'--ink':'#0E2E52','--ink2':'#17457A','--ink3':'#0A2340','--paper':'#F1F4F8','--panel':'#FFFFFF',
      '--line':'#DCE3EC','--line2':'#EBF0F6','--tint':'#EAF1F9','--tintb':'#E1E9F3',
      '--text':'#111A24','--muted':'#5A6675','--gold':'#E0A72E','--gold-soft':'#FDF2D9',
      '--shadow':'0 10px 34px rgba(14,46,82,.16)'}},
 grafit:{nm:'Grafit', sw:'#1E293B',
   v:{'--ink':'#1E293B','--ink2':'#33455E','--ink3':'#131C29','--paper':'#F2F4F7','--panel':'#FFFFFF',
      '--line':'#DDE2E9','--line2':'#EBEEF2','--tint':'#EAEEF4','--tintb':'#E2E7EE',
      '--text':'#131A22','--muted':'#5B6673','--gold':'#DFA22B','--gold-soft':'#FDF2D9',
      '--shadow':'0 10px 34px rgba(19,28,41,.16)'}},
 nila:  {nm:'Nila', sw:'#2B2A6E',
   v:{'--ink':'#2B2A6E','--ink2':'#3E3B9B','--ink3':'#1E1C4F','--paper':'#F3F2FA','--panel':'#FFFFFF',
      '--line':'#E0DEEE','--line2':'#EEEDF7','--tint':'#EEECFA','--tintb':'#E4E2F2',
      '--text':'#17162B','--muted':'#605D77','--gold':'#E5AC33','--gold-soft':'#FDF2D9',
      '--shadow':'0 10px 34px rgba(30,28,79,.17)'}},
 marun: {nm:'Marun', sw:'#4E1128',
   v:{'--ink':'#4E1128','--ink2':'#74203E','--ink3':'#380B1C','--paper':'#F9F2F4','--panel':'#FFFFFF',
      '--line':'#EBDCE1','--line2':'#F5EBEE','--tint':'#F8EDF1','--tintb':'#F0E1E6',
      '--text':'#241217','--muted':'#6E5A61','--gold':'#D99A25','--gold-soft':'#FBEFD6',
      '--shadow':'0 10px 34px rgba(56,11,28,.17)'}},
 kopi:  {nm:'Kopi', sw:'#3B2A1E',
   v:{'--ink':'#3B2A1E','--ink2':'#5A412E','--ink3':'#2A1D14','--paper':'#F6F3EF','--panel':'#FFFFFF',
      '--line':'#E5DDD4','--line2':'#F1ECE6','--tint':'#F4EEE7','--tintb':'#EAE2D8',
      '--text':'#1E1710','--muted':'#6A5E52','--gold':'#C98A1E','--gold-soft':'#FAEFD5',
      '--shadow':'0 10px 34px rgba(42,29,20,.17)'}},
 teal:  {nm:'Teal (lama)', sw:'#07423A',
   v:{'--ink':'#07423A','--ink2':'#0A5D51','--ink3':'#052F28','--paper':'#F1F5F4','--panel':'#FFFFFF',
      '--line':'#DAE4E1','--line2':'#ECF3F1','--tint':'#EAF6F2','--tintb':'#E3EDEA',
      '--text':'#0E1B18','--muted':'#5A6E68','--gold':'#DFA22B','--gold-soft':'#FDF2D9',
      '--shadow':'0 10px 34px rgba(7,66,58,.16)'}}
};
const VTKEY='sipotda_tema_v1';
let V_theme=(function(){try{return localStorage.getItem(VTKEY)||'navy';}catch(e){return 'navy';}})();
if(!V_THEMES[V_theme])V_theme='navy';
function V_applyTheme(id){
 const t=V_THEMES[id]; if(!t)return;
 V_theme=id;
 const r=document.documentElement.style;
 Object.entries(t.v).forEach(([k,v])=>r.setProperty(k,v));
 try{localStorage.setItem(VTKEY,id);}catch(e){}
 const sel=document.getElementById('v_tema'); if(sel&&sel.value!==id)sel.value=id;
 /* peta memakai warna dari CSS var saat digambar ulang */
 if(typeof V_mapOn!=='undefined'&&V_mapOn&&typeof V_drawMap==='function')setTimeout(V_drawMap,30);
}
/* pemilih tema disisipkan ke header (tidak mengubah markup asli) */
(function(){
 const st=document.createElement('style');
 st.textContent=`.temawrap{display:flex;align-items:center;gap:6px;margin-left:10px}
 .temawrap select{width:auto;font:inherit;font-size:11.5px;font-weight:700;padding:6px 9px;border-radius:9px;
  background:rgba(255,255,255,.14);color:#fff;border:1px solid rgba(255,255,255,.22);cursor:pointer}
 .temawrap select option{background:#fff;color:#222;font-weight:600}
 @media(max-width:820px){.temawrap{margin-left:0}.temawrap select{padding:7px}}`;
 document.head.appendChild(st);
 const hdr=document.querySelector('header'); if(!hdr)return;
 const w=document.createElement('div'); w.className='temawrap';
 w.innerHTML='<select id="v_tema" title="Warna dasar tampilan" aria-label="Warna dasar tampilan">'+
  Object.entries(V_THEMES).map(([k,t])=>`<option value="${k}">🎨 ${t.nm}</option>`).join('')+'</select>';
 const mb=document.getElementById('modebar');
 if(mb&&mb.parentNode)mb.parentNode.insertBefore(w,mb); else hdr.appendChild(w);
 const sel=w.querySelector('#v_tema');
 sel.value=V_theme;
 sel.onchange=e=>V_applyTheme(e.target.value);
})();
V_applyTheme(V_theme);


/* ================= MODE SWITCH (SPA, tanpa reload) ================= */
/* Memperluas switchView yang sudah ada — perilaku lama dipertahankan penuh. */
const V_MODEVIEW={perusahaan:['mapview','dbview','formview'],kendaraan:['vehdash','vehlist','vehbayar','vehwil','vehimp'],exec:['execview']};
let V_mode='perusahaan';
const _origSwitchView = switchView;
switchView = function(v){
 _origSwitchView(v);
 if(v==='execview')renderExec();
 if(v==='vehdash')renderVehDash();
 if(v==='vehlist')renderVehList();
 if(v==='vehbayar')renderBayarBulan();
 if(v==='vehwil')renderWilayah();
 if(v==='vehimp')renderImpor();
 /* pastikan grup tab yang tampil sesuai view aktif */
 for(const m in V_MODEVIEW){ if(V_MODEVIEW[m].indexOf(v)>=0 && m!==V_mode) V_setMode(m,v); }
};
function V_setMode(m,view){
 V_mode=m;
 document.querySelectorAll('#modebar .modebtn').forEach(b=>b.classList.toggle('active',b.dataset.mode===m));
 document.getElementById('tabsPerush').style.display = (m==='perusahaan')?'':'none';
 document.getElementById('tabsVeh').style.display    = (m==='kendaraan') ?'':'none';
 const target = view || V_MODEVIEW[m][0];
 if(!view) switchView(target);
}
document.getElementById('modebar').addEventListener('click',e=>{
 const b=e.target.closest('.modebtn'); if(!b)return; V_setMode(b.dataset.mode);
});
document.getElementById('vdclose').onclick=()=>document.getElementById('vdetail').classList.remove('open');

/* muat penanda lapor-jual dari penyimpanan bersama bila tersedia */
if(typeof SHARED!=='undefined'&&SHARED){
 (async()=>{try{const v=await sGet('vehlapor'); if(v&&typeof v==='object'){VLAPOR={...v,...VLAPOR};}}catch(e){}
   try{const w=await sGet('wilayah'); if(w&&typeof w==='object'&&(w.alloc||w.rows)){
    V_W={...V_W,...w}; V_clearCache(); V_applyRowFix(); V_rebuildKecList();}}catch(e){}})();
}


/* =====================================================================
   MODUL SUMBER DATA SUPABASE — daftar kendaraan rinci
   ---------------------------------------------------------------------
   Tanpa modul ini, tabel rinci membaca VEH.sample (contoh sistematis
   1:200), sehingga drill-down ke satu perusahaan sering menghasilkan
   "0 baris rinci cocok". Modul ini mengalihkan sumber baris rinci ke
   RPC daftar_kendaraan() di Supabase, yang membaca seluruh populasi.

   Sifatnya menimpa (override) di akhir berkas:
   - Supabase tersambung  -> tabel rinci memakai data server (eksak)
   - Supabase belum aktif -> otomatis kembali ke perilaku lama
   Kode asli tidak diubah sama sekali.
   ===================================================================== */

const V_SRV = { rows:[], total:0, offset:0, size:300, loading:false, err:'', partial:false };
const V_SRVMAP = Object.create(null);
let V_SRV_MODE = (localStorage.getItem('sipotda_srvmode') !== '0');

function V_srvAktif(){ return V_SRV_MODE && (typeof V_SB_ON === 'function') && V_SB_ON(); }

function V_sbUrl(path){
  return String(V_IMP.supabase.url || '').replace(/\/$/,'') + path;
}
function V_sbHead(){
  const k = V_IMP.supabase.key || '';
  return { 'Content-Type':'application/json', 'apikey':k, 'Authorization':'Bearer '+k };
}

/* ---------- pemetaan filter aplikasi -> parameter RPC ---------- */
function V_srvArgs(limit, offset){
  const f = V_f || {};
  const st = f.st === 'aktif' ? 'aktif' : (f.st === 'non' ? 'nonaktif' : null);
  return {
    p_kecamatan : f.kec  || null,
    p_kelurahan : f.kel  || null,
    p_jenis     : f.jen  || null,
    p_plat      : f.plat || null,
    p_bbm       : f.bbm  || null,
    p_bucket    : (f.bk ? (V_LAMA2PITA[f.bk]||f.bk) : null),
    p_pemilik   : (f.ownerKey && typeof VOWN !== 'undefined' && VOWN[f.ownerKey])
                    ? (VOWN[f.ownerKey].nm || f.ownerKey) : null,
    p_status    : st,
    p_cari      : (f.q && f.q.trim()) ? f.q.trim() : null,
    p_potensial : !!V_potOnly,
    p_kosong    : !!V_onlyKosong,
    p_limit     : limit,
    p_offset    : offset
  };
}

/* ---------- ubah baris server jadi bentuk baris aplikasi ---------- */
function V_srvRow(o, i){
  const jt  = o.akhir_pkb || null;
  const idx = jt ? V_dateIdx(jt) : null;
  const NW  = V_nowIdx();
  const d   = (idx === null) ? null : NW - idx;
  const kec = o.kecamatan || 'Tidak diketahui';
  const r = {
    id:'s'+i,
    nopol : o.no_polisi,
    nama  : o.nama_pemilik || '',
    alamat: o.alamat || '',
    kel0  : o.kelurahan || '', kec0: kec,
    kel   : o.kelurahan || '', kec : kec,
    jen   : o.kd_jenis || 'Lainnya',
    merek : o.merek || '', model: o.model || '',
    jt    : jt,
    pokok : Number(o.pkb_pokok) || 0,
    denda : Number(o.pkb_denda) || 0,
    plat  : o.kd_plat || 'Tidak diketahui',
    bbm   : o.kd_bbm  || 'Tidak diketahui',
    srv   : true,
    aktifDB : (o.status_aktif !== false)
  };
  r.own = V_ownOf(r.nama);
  r.d   = d;
  /* server boleh mengirim kode pita langsung; jika tidak, hitung dari umur.
     Kode lama (t1/t2/t3/x5) yang mungkin masih dikirim ikut dipetakan. */
  let bk = (o.bucket && o.bucket !== '?') ? o.bucket : V_pitaOf(jt);
  if (V_LAMA2PITA[bk]) bk = V_LAMA2PITA[bk];
  r.bk = bk;
  return r;
}

/* status aktif gabungan: penanda lokal (lapor jual) + status di basis data */
function V_srvIsAktif(r){
  if (!r) return true;
  if (r.srv && r.aktifDB === false) return false;
  return V_isAktif(r.nopol);
}

/* ---------- ambil data dari Supabase ---------- */
async function V_srvLoad(reset){
  if (reset){ V_SRV.rows = []; V_SRV.offset = 0; V_SRV.total = 0; }
  V_SRV.loading = true; V_SRV.err = ''; V_SRV.partial = false;
  V_srvRender();
  try{
    const res = await fetch(V_sbUrl('/rest/v1/rpc/daftar_kendaraan'), {
      method:'POST', headers:V_sbHead(),
      body: JSON.stringify(V_srvArgs(V_SRV.size, V_SRV.offset))
    });
    if (!res.ok) throw new Error('HTTP '+res.status+' — '+(await res.text()).slice(0,160));
    let data = await res.json();
    if (!Array.isArray(data)) data = [];
    V_SRV.total = data.length ? Number(data[0].total_baris) || data.length : (V_SRV.offset ? V_SRV.total : 0);

    const mulai = V_SRV.rows.length;
    let baris = data.map((o,i)=>V_srvRow(o, mulai+i));

    /* filter kepemilikan (Pribadi/Swasta/Pemerintah/BUMN) disimpulkan dari
       pola nama, bukan kolom basis data, jadi diterapkan di sisi klien */
    if (V_f.own){
      const sblm = baris.length;
      baris = baris.filter(r => r.own === V_f.own);
      if (baris.length !== sblm) V_SRV.partial = true;
    }

    baris.forEach(r => { V_SRVMAP[r.id] = r; });
    V_SRV.rows = V_SRV.rows.concat(baris);
    V_SRV.offset += data.length;
  }catch(err){
    V_SRV.err = err.message || String(err);
  }
  V_SRV.loading = false;
  V_srvRender();
}

/* ---------- penggambaran tabel mode server ---------- */
function V_srvRender(){
  const L = V_SRV.rows;
  const nonAktif = V_nonAktifCount();
  const sisa = Math.max(0, V_SRV.total - V_SRV.offset);

  let info;
  if (V_SRV.err){
    info = `<div class="notebox" style="border-color:#D81E4A;margin-top:6px">
      <b>Gagal mengambil data dari Supabase.</b><br>${V_SRV.err}
      <div style="margin-top:6px;font-size:10.5px;color:var(--muted)">
      Periksa URL dan kunci pada menu Impor Data, dan pastikan berkas
      supabase_schema_sipotda.sql sudah dijalankan sehingga fungsi
      <b>daftar_kendaraan()</b> tersedia.</div></div>`;
  } else if (V_SRV.loading && !L.length){
    info = `<div style="margin-top:6px">Mengambil data dari basis data…</div>`;
  } else {
    const totalAkurat = (V_SRV.rk && V_SRV.rk.n !== undefined) ? +V_SRV.rk.n : null;
    const totalTampil = totalAkurat !== null ? totalAkurat : V_SRV.total;
    const catatanDibatasi = (totalAkurat === null && V_SRV.total >= 5000)
      ? ' <span style="color:var(--muted)">(dibatasi 5000 sementara ringkasan eksak dimuat)</span>' : '';
    info = `<div style="margin-top:6px"><b>${V_fmt(totalTampil)}</b> kendaraan cocok${catatanDibatasi}
      · <span style="color:#0B9160;font-weight:700">sumber: basis data (seluruh populasi)</span>
      · ditampilkan ${V_fmt(L.length)}${nonAktif?` · <b>${nonAktif}</b> ditandai tidak aktif`:''}</div>`
      + (V_SRV.partial
         ? `<div style="font-size:11px;color:var(--muted);margin-top:4px">
            Filter kepemilikan disimpulkan dari pola nama pemilik, sehingga
            diterapkan pada baris yang sudah dimuat. Angka total di atas belum
            memperhitungkan filter tersebut.</div>` : '');
  }

  document.getElementById('vcount').innerHTML =
    (V_drillNote ? `<div class="drillbar">🔎 Drill-down aktif — ${V_drillNote}
      <button class="dclr" id="vf_clr">✕ hapus</button></div>` : '')
    + V_summaryStrip()
    + info
    + `<div style="margin-top:6px"><button class="maptoggle" id="vsrc_tgl">🗄️ Sumber: Basis data — klik untuk memakai data contoh</button></div>`;

  const clr = document.getElementById('vf_clr');
  if (clr) clr.onclick = () => { V_f = V_F0(); V_drillNote=''; V_onlyKosong=false; V_page=300; V_syncFilterUI(); V_renderTable(); };
  const tgl = document.getElementById('vsrc_tgl');
  if (tgl) tgl.onclick = () => { V_SRV_MODE=false; localStorage.setItem('sipotda_srvmode','0'); V_renderTable(); };

  const cols=[['nopol','No. Polisi'],['nama','Pemilik'],['kec','Kecamatan'],['kel','Kelurahan'],
    ['jen','Jenis'],['plat','TNKB'],['bbm','BBM'],['merek','Merek / Model'],['jt','Jatuh Tempo'],
    ['bk','Status'],['pokok','PKB Pokok'],['denda','Denda']];
  let h = `<thead><tr>${cols.map(([c,l])=>`<th data-c="${c}">${l}</th>`).join('')}</tr></thead><tbody>`;

  if (!L.length && !V_SRV.loading && !V_SRV.err){
    h += `<tr><td colspan="12" style="text-align:center;padding:14px;color:var(--muted)">
      Tidak ada kendaraan yang cocok dengan filter ini.</td></tr>`;
  }
  L.forEach(r=>{
    const [lab,cls] = V_PITALAB[r.bk] || V_BKLAB[r.bk] || ['-',''];
    const aktif = V_srvIsAktif(r);
    h += `<tr data-id="${r.id}"><td><b>${r.nopol}</b>${aktif?'':' <span class="tag" style="background:#94A3B8">NON-AKTIF</span>'}</td>
      <td>${(r.nama||'-').slice(0,28)}</td><td>${r.kec}</td><td>${r.kel||'-'}</td>
      <td><span class="jbadge">${r.jen}</span></td>
      <td><span class="tag" style="background:${V_PLATC[r.plat]||'#94A3B8'}">${r.plat||'-'}</span></td>
      <td>${r.bbm==='Listrik'?'<span class="tag ok">⚡ Listrik</span>':(r.bbm||'-')}</td>
      <td>${r.merek} ${(r.model||'').slice(0,16)}</td>
      <td>${r.jt||'-'}</td><td><span class="tag ${cls}">${lab}</span></td>
      <td class="num">${V_fmt(r.pokok)}</td><td class="num">${r.denda?V_fmt(r.denda):'-'}</td></tr>`;
  });
  h += `</tbody>`;

  const t = document.getElementById('vtable');
  t.innerHTML = h;
  t.querySelectorAll('tbody tr').forEach(tr=>{
    if (tr.dataset.id) tr.onclick = () => V_showDetail(tr.dataset.id);
  });

  if (sisa > 0 && !V_SRV.err){
    const tb = t.querySelector('tbody');
    const tr = document.createElement('tr');
    tr.innerHTML = `<td colspan="12" style="text-align:center;padding:10px">
      <button class="maptoggle" id="vmore" ${V_SRV.loading?'disabled':''}>
      ${V_SRV.loading ? 'Memuat…' : `Muat ${V_fmt(Math.min(V_SRV.size, sisa))} baris lagi — ditampilkan ${V_fmt(L.length)} dari ${V_fmt(V_SRV.total)}`}
      </button></td>`;
    tb.appendChild(tr);
    const b = document.getElementById('vmore');
    if (b) b.onclick = e => { e.stopPropagation(); V_srvLoad(false); };
  }
}

/* ---------- override: penggambaran tabel ---------- */
const _V_renderTable_lokal = V_renderTable;
V_renderTable = function(){
  if (!V_srvAktif()){
    _V_renderTable_lokal();
    /* tawarkan kembali ke mode basis data bila sambungan tersedia */
    if (typeof V_SB_ON === 'function' && V_SB_ON() && !V_SRV_MODE){
      const c = document.getElementById('vcount');
      if (c) c.insertAdjacentHTML('beforeend',
        `<div style="margin-top:6px"><button class="maptoggle" id="vsrc_tgl2"
         style="border-color:#0B9160;color:#0B9160">🗄️ Pakai data basis data (seluruh populasi)</button></div>`);
      const b = document.getElementById('vsrc_tgl2');
      if (b) b.onclick = () => { V_SRV_MODE=true; localStorage.setItem('sipotda_srvmode','1'); V_renderTable(); };
    }
    return;
  }
  V_srvLoad(true);
};

/* ---------- override: panel detail agar mengenali baris server ---------- */
const _V_showDetail_lokal = V_showDetail;
V_showDetail = function(id){
  const r = V_SRVMAP[id];
  if (!r) return _V_showDetail_lokal(id);
  const [lab,cls] = V_PITALAB[r.bk] || V_BKLAB[r.bk] || ['-',''];
  const aktif = V_srvIsAktif(r);
  const telat = r.d > 0 ? `${r.d} bulan` : (r.d === 0 ? 'bulan ini' : '-');
  document.getElementById('vdst').textContent   = r.kec + (r.kel ? ' · ' + r.kel : '');
  document.getElementById('vdname').textContent = r.nopol;
  document.getElementById('vdbody').innerHTML = `
    <div style="margin-bottom:9px">
      <span class="tag ${cls}" style="font-size:10.5px;padding:3px 9px">${lab}</span>
      <span class="tag" style="font-size:10.5px;padding:3px 9px;background:${aktif?'#0B9160':'#94A3B8'}">${aktif?'Aktif':'Tidak aktif'}</span>
      <span class="tag" style="font-size:10.5px;padding:3px 9px;background:#2563EB">Basis data</span>
    </div>
    <div class="vehbox">
      <div class="vrow"><span>Pemilik</span><span class="vv" style="font-size:11px">${r.nama||'-'}</span></div>
      <div class="vrow"><span>Golongan pemilik</span><span class="vv">${r.own}</span></div>
      <div class="vrow"><span>Alamat</span><span class="vv" style="font-size:10.5px">${r.alamat||'-'}</span></div>
      <div class="vrow"><span>Kecamatan</span><span class="vv">${r.kec}</span></div>
      <div class="vrow"><span>Kelurahan</span><span class="vv">${r.kel||'-'}</span></div>
      <div class="vrow"><span>Jenis</span><span class="vv">${V_JLAB(r.jen)}</span></div>
      <div class="vrow"><span>Merek / Model</span><span class="vv">${r.merek} ${r.model||''}</span></div>
      <div class="vrow"><span>Warna TNKB</span><span class="vv">${r.plat||'-'}</span></div>
      <div class="vrow"><span>Bahan bakar</span><span class="vv">${r.bbm||'-'}</span></div>
      <div class="vrow"><span>Jatuh tempo PKB</span><span class="vv">${r.jt||'-'}</span></div>
      <div class="vrow"><span>Keterlambatan</span><span class="vv">${telat}</span></div>
      <div class="vrow"><span>PKB pokok</span><span class="vv">${V_fmt(r.pokok)}</span></div>
      <div class="vrow"><span>Denda</span><span class="vv">${V_fmt(r.denda)}</span></div>
      <div class="vrow"><span>Total</span><span class="vv">${V_fmt(r.pokok + r.denda)}</span></div>
    </div>`;
  document.getElementById('vdetail').classList.add('open');
};

/* ---------- override: ekspor Excel (v67: SEMUA baris sesuai filter, tanpa batas 20 ribu) ---------- */
const _V_exportXLS_lokal = V_exportXLS;
V_exportXLS = function(){ return V_exportKendaraanSemua(_V_exportXLS_lokal); };





/* =====================================================================
   ALAT DI KEPALA HALAMAN
   Hanya menyediakan wadah untuk tombol masuk/keluar. Tidak mengubah
   warna apa pun; seluruh tampilan mengikuti gaya asli aplikasi.
   ===================================================================== */
(function(){
  const st = document.createElement('style');
  st.textContent = `
.hdrtools{display:flex;align-items:center;gap:6px;margin-left:6px}
.hdrtools button{font:inherit;font-size:11px;font-weight:800;padding:6px 10px;border-radius:8px;
  border:1px solid rgba(255,255,255,.28);background:rgba(255,255,255,.14);color:#fff;cursor:pointer}
.hdrtools button:hover{background:rgba(255,255,255,.24)}
`;
  document.head.appendChild(st);

  const bar = document.createElement('div');
  bar.className = 'hdrtools';
  bar.innerHTML = `<button id="admBtn" title="Masuk">🔑 Masuk</button>`;
  const hdr = document.querySelector('header');
  const anchor = document.getElementById('modebar');
  if (hdr) hdr.insertBefore(bar, anchor || null);
})();





/* =====================================================================
   MODUL AUTENTIKASI SUPABASE (v9)
   ---------------------------------------------------------------------
   Dipakai ketika aplikasi dipasang di alamat publik seperti Netlify.
   Seluruh akses data memerlukan login. Wewenang ditegakkan di sisi
   server lewat kebijakan RLS dan trigger, bukan di peramban, sehingga
   tidak dapat dilewati dengan mengubah kode di sisi pengguna.

   Peran:
     admin   — boleh mengubah data (impor, koreksi wilayah, lapor jual)
     petugas — hanya boleh melihat

   SEBELUM DIUNGGAH KE NETLIFY, isi V_SB_CONF di bawah ini.
   Anon key memang wajib tertulis di sini dan itu tidak apa-apa: setelah
   supabase_auth_sipotda.sql dijalankan, anon key sendirian tidak bisa
   membaca maupun menulis apa pun. Yang TIDAK BOLEH ditulis di sini
   adalah service_role key.
   ===================================================================== */

const V_SB_CONF = window.SIPOTDA_CONFIG || { url: '', key: '' };   /* diatur di js/00-config.js */

const V_AUTH = {
  tok:null, ref:null, exp:0, email:'', peran:'tamu', siap:false,
  KEY:'sipotda_auth',

  simpan(){
    try{ localStorage.setItem(this.KEY, JSON.stringify({
      tok:this.tok, ref:this.ref, exp:this.exp, email:this.email, peran:this.peran
    })); }catch(e){}
  },
  muat(){
    try{
      const d = JSON.parse(localStorage.getItem(this.KEY)||'null');
      if(d){ this.tok=d.tok; this.ref=d.ref; this.exp=d.exp||0; this.email=d.email||''; this.peran=d.peran||'tamu'; }
    }catch(e){}
  },
  bersih(){
    this.tok=null; this.ref=null; this.exp=0; this.email=''; this.peran='tamu';
    try{ localStorage.removeItem(this.KEY); }catch(e){}
  },
  masuk(){ return !!this.tok && Date.now() < this.exp; },
  admin(){ return this.masuk() && this.peran === 'admin'; },
  basis(){ return String((V_IMP.supabase && V_IMP.supabase.url) || '').replace(/\/$/,''); },
  kunci(){ return (V_IMP.supabase && V_IMP.supabase.key) || ''; }
};

window.V_isAdmin = () => V_AUTH.admin();

/* ---------- pasang konfigurasi bawaan bila berkas sudah disiapkan ---------- */
(function(){
  if (V_SB_CONF.url && V_SB_CONF.key){
    V_IMP.supabase = V_IMP.supabase || {};
    V_IMP.supabase.url = V_SB_CONF.url;
    V_IMP.supabase.key = V_SB_CONF.key;
    try{ V_saveImp && V_saveImp(); }catch(e){}
  }
})();

/* ---------- sisipkan token pada setiap permintaan ke Supabase ---------- */
(function(){
  const _fetch = window.fetch;
  window.fetch = function(input, init){
    try{
      const url  = (typeof input === 'string') ? input : (input && input.url) || '';
      const basis = V_AUTH.basis();
      if (basis && url.indexOf(basis) === 0 && url.indexOf('/auth/v1/') < 0 && V_AUTH.tok){
        init = init || {};
        const h = new Headers((init && init.headers) || (typeof input !== 'string' && input.headers) || {});
        h.set('apikey', V_AUTH.kunci());
        h.set('Authorization', 'Bearer ' + V_AUTH.tok);
        if (!h.has('Content-Type') && init.method && init.method.toUpperCase() === 'POST')
          h.set('Content-Type','application/json');
        init = Object.assign({}, init, {headers:h});
        if (typeof input !== 'string') input = url;
      }
    }catch(e){}
    return _fetch.call(this, input, init);
  };
})();

/* ---------- panggilan ke titik akhir autentikasi ---------- */
async function V_authPost(jalur, badan){
  const res = await fetch(V_AUTH.basis() + '/auth/v1/' + jalur, {
    method:'POST',
    headers:{'Content-Type':'application/json','apikey':V_AUTH.kunci()},
    body:JSON.stringify(badan)
  });
  const data = await res.json().catch(()=>({}));
  if (!res.ok) throw new Error(data.error_description || data.msg || data.error || ('HTTP '+res.status));
  return data;
}

async function V_ambilPeran(){
  try{
    const res = await fetch(V_AUTH.basis() + '/rest/v1/rpc/peran_saya', {
      method:'POST', headers:{'Content-Type':'application/json'}, body:'{}'
    });
    if (res.ok){
      const p = await res.json();
      V_AUTH.peran = (typeof p === 'string') ? p : 'petugas';
    } else {
      V_AUTH.peran = 'petugas';
    }
  }catch(e){ V_AUTH.peran = 'petugas'; }
  V_AUTH.simpan();
}

async function V_login(email, sandi){
  const d = await V_authPost('token?grant_type=password', {email:email, password:sandi});
  V_AUTH.tok = d.access_token;
  V_AUTH.ref = d.refresh_token;
  V_AUTH.exp = Date.now() + ((d.expires_in || 3600) * 1000) - 30000;
  V_AUTH.email = (d.user && d.user.email) || email;
  V_AUTH.simpan();
  await V_ambilPeran();
}

async function V_segarkan(){
  if (!V_AUTH.ref) return false;
  try{
    const d = await V_authPost('token?grant_type=refresh_token', {refresh_token:V_AUTH.ref});
    V_AUTH.tok = d.access_token;
    V_AUTH.ref = d.refresh_token || V_AUTH.ref;
    V_AUTH.exp = Date.now() + ((d.expires_in || 3600) * 1000) - 30000;
    V_AUTH.simpan();
    return true;
  }catch(e){ return false; }
}

async function V_logout(){
  try{
    await fetch(V_AUTH.basis() + '/auth/v1/logout', {
      method:'POST', headers:{'apikey':V_AUTH.kunci(),'Authorization':'Bearer '+V_AUTH.tok}
    });
  }catch(e){}
  V_AUTH.bersih();
  location.reload();
}

/* ---------- tampilan gerbang masuk ---------- */
(function(){
  const st = document.createElement('style');
  st.textContent = `
#loginwrap{position:fixed;inset:0;z-index:9000;display:none;align-items:center;justify-content:center;
  background:linear-gradient(135deg,#0E2E52,#17457A 55%,#1B4F8F);padding:20px}
#loginwrap.on{display:flex}
#loginwrap .kotak{background:#fff;border-radius:18px;padding:28px 30px;width:360px;max-width:100%;
  box-shadow:0 24px 60px rgba(0,0,0,.34)}
#loginwrap .seal2{width:46px;height:46px;border-radius:50%;margin-bottom:12px;
  background:radial-gradient(circle at 50% 40%,#F2B440,#AE7B15);display:grid;place-items:center;
  color:#1A1206;font-weight:800;font-size:12px}
#loginwrap h2{margin:0 0 3px;font-size:17px;color:#0E2E52}
#loginwrap .sub2{font-size:11px;color:#5A6675;margin-bottom:16px;line-height:1.5}
#loginwrap label{display:block;font-size:11px;font-weight:800;color:#5A6675;margin:0 0 4px}
#loginwrap input{width:100%;padding:10px 12px;border:1px solid #DCE3EC;border-radius:10px;
  font:inherit;font-size:13px;margin-bottom:11px}
#loginwrap input:focus{outline:0;border-color:#17457A;box-shadow:0 0 0 3px rgba(23,69,122,.13)}
#loginwrap button.masuk{width:100%;font:inherit;font-size:13px;font-weight:800;padding:11px;
  border-radius:10px;border:0;background:linear-gradient(135deg,#17457A,#0E2E52);color:#fff;cursor:pointer}
#loginwrap button.masuk:disabled{opacity:.6;cursor:default}
#loginwrap .pesan{font-size:11.5px;font-weight:700;margin-bottom:10px;display:none;
  padding:8px 10px;border-radius:8px}
#loginwrap .pesan.err{display:block;background:#FFF0F4;color:#B01441;border:1px solid #F5C2D0}
#loginwrap .pesan.info{display:block;background:#FFFAEF;color:#7A5A0E;border:1px solid #F6DA9C}
#loginwrap .kaki{font-size:10px;color:#8A94A2;margin-top:14px;line-height:1.55;text-align:center}
.userpill{display:flex;align-items:center;gap:6px;font-size:10.5px;font-weight:800;
  padding:5px 10px;border-radius:999px;background:rgba(255,255,255,.16);color:#fff;white-space:nowrap}
.userpill .pr{background:var(--gold);color:#221806;padding:1px 7px;border-radius:999px;font-size:9.5px}
.userpill button{font:inherit;font-size:10px;font-weight:800;border:0;background:transparent;
  color:#fff;cursor:pointer;opacity:.75;padding:0 0 0 3px}
.userpill button:hover{opacity:1}
body:not(.adm) [data-adm]{display:none !important}
body:not(.adm) .dbtable .ed{display:none !important}
body:not(.adm) #vd_toggle{display:none !important}
`;
  document.head.appendChild(st);

  const w = document.createElement('div');
  w.id = 'loginwrap';
  w.innerHTML = `
    <div class="kotak">
      <div class="seal2">PPRD</div>
      <h2>SIPOTDA</h2>
      <div class="sub2">Peta Potensi &amp; Pendataan Pajak Daerah<br>
        UPTD PPRD Wilayah Kota Samarinda</div>
      <div class="pesan" id="lg_pesan"></div>
      <label for="lg_em">Surel</label>
      <input type="email" id="lg_em" autocomplete="username" placeholder="nama@kaltimprov.go.id">
      <label for="lg_pw">Kata sandi</label>
      <input type="password" id="lg_pw" autocomplete="current-password" placeholder="••••••••">
      <button class="masuk" id="lg_ok">Masuk</button>
      <div class="kaki">Akses dibatasi untuk petugas yang terdaftar.<br>
        Hubungi Tim Pendataan UPTD PPRD Samarinda bila memerlukan akun.</div>
    </div>`;
  document.body.appendChild(w);

  function pesan(teks, jenis){
    const el = document.getElementById('lg_pesan');
    el.className = 'pesan ' + (jenis || 'err');
    el.textContent = teks;
    el.style.display = teks ? 'block' : 'none';
  }

  window.V_bukaLogin = function(catatan){
    w.classList.add('on');
    if (catatan) pesan(catatan, 'info');
    setTimeout(()=>{ const e=document.getElementById('lg_em'); if(e) e.focus(); }, 60);
  };
  window.V_tutupLogin = function(){ w.classList.remove('on'); };

  async function coba(){
    const em = document.getElementById('lg_em').value.trim();
    const pw = document.getElementById('lg_pw').value;
    if (!em || !pw) return pesan('Surel dan kata sandi wajib diisi.');
    const b = document.getElementById('lg_ok');
    b.disabled = true; b.textContent = 'Memeriksa…';
    try{
      await V_login(em, pw);
      V_tutupLogin();
      V_terapkanPeran();
      location.reload();
    }catch(err){
      const m = String(err.message||'');
      pesan(/Invalid login/i.test(m)
        ? 'Surel atau kata sandi tidak cocok.'
        : ('Gagal masuk: ' + m));
    }
    b.disabled = false; b.textContent = 'Masuk';
  }

  document.getElementById('lg_ok').onclick = coba;
  document.getElementById('lg_pw').addEventListener('keydown', e=>{ if(e.key==='Enter') coba(); });
  document.getElementById('lg_em').addEventListener('keydown', e=>{ if(e.key==='Enter') document.getElementById('lg_pw').focus(); });
})();

/* ---------- penerapan peran ke antarmuka ---------- */
function V_terapkanPeran(){
  document.body.classList.toggle('adm', V_AUTH.admin());

  document.querySelectorAll('#tabsVeh .tab').forEach(b=>{
    if (['vehwil','vehimp'].indexOf(b.dataset.v) >= 0) b.setAttribute('data-adm','1');
  });
  document.querySelectorAll('#tabsPerush .tab').forEach(b=>{
    if (b.dataset.v === 'formview') b.setAttribute('data-adm','1');
  });

  const btn = document.getElementById('admBtn');
  if (btn){
    if (V_AUTH.masuk()){
      const pill = document.createElement('div');
      pill.className = 'userpill';
      pill.innerHTML = `<span>${V_AUTH.email}</span>
        <span class="pr">${V_AUTH.peran === 'admin' ? 'ADMIN' : 'PETUGAS'}</span>
        <button id="lg_out" title="Keluar">Keluar</button>`;
      btn.replaceWith(pill);
      const out = document.getElementById('lg_out');
      if (out) out.onclick = () => { if (confirm('Keluar dari SIPOTDA?')) V_logout(); };
    } else {
      btn.textContent = '🔑 Masuk';
      btn.onclick = () => V_bukaLogin();
    }
  }
}

/* ---------- kunci fungsi pengubah data ---------- */
(function(){
  function tolak(){
    alert(V_AUTH.masuk()
      ? 'Akun Anda berperan petugas, sehingga hanya dapat melihat data.\n\nHubungi admin bila memerlukan wewenang mengubah data.'
      : 'Silakan masuk terlebih dahulu.');
    return false;
  }
  ['V_saveLapor','V_saveW','V_kirimImpor'].forEach(function(nama){
    const asli = window[nama];
    if (typeof asli !== 'function') return;
    window[nama] = function(){
      if (!V_AUTH.admin()) return tolak();
      return asli.apply(this, arguments);
    };
  });
  if (typeof switchView === 'function'){
    const asli = switchView;
    window.switchView = function(v){
      if (!V_AUTH.admin() && ['vehwil','vehimp','formview'].indexOf(v) >= 0) return tolak();
      return asli.apply(this, arguments);
    };
  }
})();

/* ---------- penyalaan ---------- */
(function(){
  V_AUTH.muat();

  /* Tanpa konfigurasi Supabase, aplikasi berjalan sebagai peraga lokal:
     memakai data contoh bawaan berkas dan seluruh penyuntingan dimatikan.
     Ini yang terjadi bila berkas dibuka langsung dari komputer tanpa
     mengisi V_SB_CONF. */
  if (!V_AUTH.basis() || !V_AUTH.kunci()){
    V_AUTH.peran = 'tamu';
    V_terapkanPeran();
    return;
  }

  (async function(){
    if (V_AUTH.tok && Date.now() >= V_AUTH.exp){
      const ok = await V_segarkan();
      if (!ok) V_AUTH.bersih();
    }
    if (V_AUTH.masuk()){
      await V_ambilPeran();
      V_terapkanPeran();
      /* perbarui token secara berkala selama tab terbuka */
      setInterval(()=>{ if (V_AUTH.ref) V_segarkan(); }, 25 * 60 * 1000);
      if (typeof V_renderTable === 'function'){ try{ V_renderTable(); }catch(e){} }
    } else {
      V_terapkanPeran();
      V_bukaLogin();
    }
  })();
})();



/* =====================================================================
   MODUL DRILL-DOWN DASHBOARD EKSEKUTIF (v9)
   ---------------------------------------------------------------------
   1. Menjelaskan selisih hitungan perusahaan terdata.
      Peta Potensi menghitung lewat kecAgg(), yang hanya menjumlah
      perusahaan dengan kecamatan dikenali. Dashboard Eksekutif menghitung
      seluruh isi COMPANIES. Perusahaan yang lahir dari histori kunjungan
      dibentuk dengan kecamatan kosong, sehingga ikut terhitung di
      eksekutif tetapi tidak muncul di peta. Angka tidak diubah karena
      keduanya benar untuk maksudnya masing-masing; yang ditambahkan
      hanya keterangan rinciannya.

   2. Membuat kartu ringkas, blok objek pajak, dan batang grafik dapat
      diklik menuju rinciannya, mengikuti pola drill yang sudah ada.
   ===================================================================== */

function V_rincianTerdata(){
  if (typeof COMPANIES === 'undefined' || typeof isTerdata !== 'function')
    return {total:0, berpeta:0, tanpaKec:0};
  const td = COMPANIES.filter(c => isTerdata(c));
  const adaKec = c => !!(c.k && typeof KECC !== 'undefined' && KECC[c.k]);
  return {
    total    : td.length,
    berpeta  : td.filter(adaKec).length,
    tanpaKec : td.filter(c => !adaKec(c)).length
  };
}

/* ---------- pindah ke Database Potensi dengan filter ---------- */
function V_keDB(opsi){
  opsi = opsi || {};
  V_busy(()=>{
    V_setMode('perusahaan','dbview');
    _origSwitchView('dbview');
    const q  = document.getElementById('db_q');
    const kf = document.getElementById('db_kec');
    const tf = document.getElementById('db_type');
    const sf = document.getElementById('db_su');
    if (q)  q.value  = opsi.q    || '';
    if (kf) kf.value = opsi.kec  || '';
    if (tf) tf.value = opsi.tipe || '';
    if (sf) sf.value = opsi.su   || '';
    renderDB();
  });
}

/* ---------- pindah ke Peta Potensi, boleh langsung ke satu kecamatan ---------- */
function V_kePeta(kec){
  V_busy(()=>{
    V_setMode('perusahaan','mapview');
    _origSwitchView('mapview');
    setTimeout(()=>{
      try{
        if (typeof map !== 'undefined') map.invalidateSize();
        if (kec && typeof selectKec === 'function') selectKec(kec);
      }catch(e){}
    }, 140);
  });
}

/* ---------- pindah ke Daftar Kendaraan ---------- */
function V_keKendaraan(ubah, catatan){
  V_busy(()=>{
    V_f = V_F0(); V_page = 300; V_onlyKosong = false;
    if (typeof ubah === 'function') ubah(V_f);
    V_drillNote = catatan || '';
    V_setMode('kendaraan','vehlist');
    _origSwitchView('vehlist');
    renderVehList(); V_syncFilterUI(); V_renderTable();
  });
}

/* ---------- perilaku tambahan setelah dashboard digambar ---------- */
const _renderExec_asli = renderExec;
renderExec = function(){
  _renderExec_asli();

  const wrap = document.getElementById('execwrap');
  if (!wrap) return;
  const kpi = wrap.querySelectorAll('.kpis .kpi');

  /* --- keterangan kartu Perusahaan Aktif --- */
  const r = V_rincianTerdata();
  const kartuAktif = Array.from(kpi).find(el=>{
    const l = el.querySelector('.l');
    return l && l.textContent.trim() === 'Perusahaan Aktif';
  });
  if (kartuAktif && r.total){
    const x = kartuAktif.querySelector('.x');
    if (x) x.innerHTML = r.tanpaKec
      ? `${r.berpeta} tampil di peta · ${r.tanpaKec} dari histori (kecamatan kosong)`
      : `sudah terdata / dikunjungi`;
  }

  /* --- kartu ringkas dapat diklik --- */
  const aksi = {
    'Total Perusahaan'      : ()=>V_keDB({}),
    'Perusahaan Aktif'      : ()=>V_keDB({}),
    'Total Kendaraan'       : ()=>V_keKendaraan(null,''),
    'Total Kecamatan'       : ()=>V_kePeta(null),
    'Total Potensi PKB'     : ()=>V_keKendaraan(null,'Seluruh kendaraan — dasar potensi PKB'),
    'Kendaraan Menunggak'   : ()=>V_keKendaraan(f=>f.bk='mn','Status: <b>menunggak</b>'),
    '% Kendaraan Menunggak' : ()=>V_keKendaraan(f=>f.bk='mn','Status: <b>menunggak</b>'),
    '% Kendaraan Aktif'     : ()=>V_keKendaraan(f=>f.st='aktif','Status: <b>aktif</b> — belum lapor jual')
  };
  kpi.forEach(el=>{
    const l = el.querySelector('.l');
    if (!l) return;
    const fn = aksi[l.textContent.trim()];
    if (!fn) return;
    el.classList.add('kpi-klik');
    el.title = 'Klik untuk melihat rinciannya';
    el.onclick = e => { e.stopPropagation(); fn(); };
  });

  /* --- blok objek pajak pada tab Perusahaan --- */
  const petaTipe = {
    'Alat Berat'     : 'ab',
    'Kend. Bermotor' : 'kb',
    'Air Permukaan'  : 'air',
    'Bahan Bakar'    : 'bbm'
  };
  wrap.querySelectorAll('.bkt').forEach(el=>{
    if (el.hasAttribute('data-dt')) return;   /* sudah punya drill bawaan */
    const bn = el.querySelector('.bn');
    if (!bn) return;
    const nama = bn.textContent.trim();
    if (petaTipe[nama]){
      el.classList.add('kpi-klik');
      el.title = 'Klik untuk melihat daftar perusahaannya';
      el.onclick = e => { e.stopPropagation(); V_keDB({tipe:petaTipe[nama]}); };
    } else if (nama === 'Progres Pendataan'){
      el.classList.add('kpi-klik');
      el.title = 'Klik untuk membuka peta progres pendataan';
      el.onclick = e => { e.stopPropagation(); V_kePeta(null); };
    }
  });

  /* --- batang grafik pada tab Perusahaan menuju peta --- */
  if (V_execTab === 'perusahaan'){
    wrap.querySelectorAll('.chart .crow').forEach(row=>{
      if (row.hasAttribute('data-dt')) return;
      const cn = row.querySelector('.cn');
      if (!cn) return;
      const kec = cn.textContent.trim();
      if (typeof KECC === 'undefined' || !KECC[kec]) return;
      row.classList.add('drill');
      row.title = 'Klik untuk melihat perusahaan di ' + kec;
      row.onclick = e => { e.stopPropagation(); V_kePeta(kec); };
    });
  }
};

/* ---------- penanda visual ---------- */
(function(){
  const st = document.createElement('style');
  st.textContent = `
.kpi-klik{position:relative;cursor:pointer;transition:transform .12s,box-shadow .12s}
.kpi-klik:hover{transform:translateY(-2px);box-shadow:0 8px 20px rgba(14,46,82,.14)}
.kpi-klik::after{content:'\\203A';position:absolute;right:10px;top:6px;font-size:16px;
  font-weight:800;color:var(--muted);opacity:.45}
`;
  document.head.appendChild(st);
})();



/* =====================================================================
   MODUL NAVIGASI & PENANDA STATUS (v9)
   ---------------------------------------------------------------------
   1. Mengganti penanda "mode lokal" bawaan v8 dengan status yang sesuai
      keadaan sekarang: tersambung Supabase, sudah masuk, dan perannya.
      Penanda lama menyesatkan karena mengacu pada mekanisme berbagi
      versi lama yang sudah tidak dipakai.

   2. Menampilkan pengarah ke Data Wilayah. Menunya sebenarnya sudah ada
      sejak v8 (tab "⚙️ Data Wilayah", berisi alokasi wilayah, master
      kecamatan, master kelurahan, dan koreksi baris satuan), hanya
      tersembunyi ketika pengguna belum masuk sebagai admin. Yang
      ditambahkan di sini adalah keterangan supaya tidak terkesan hilang.

   3. Tombol kembali setelah menelusuri rincian, sehingga pengguna tidak
      perlu mencari sendiri jalan pulang ke halaman sebelumnya.
   ===================================================================== */

/* ================= 1. PENANDA STATUS ================= */
function V_statusTeks(){
  const adaKonf = (typeof V_AUTH !== 'undefined') && V_AUTH.basis() && V_AUTH.kunci();
  if (!adaKonf) return {t:'⚠️ belum tersambung', w:'#D81E4A',
    d:'Alamat Supabase belum diisi pada berkas ini.'};
  if (!V_AUTH.masuk()) return {t:'🔒 belum masuk', w:'#E8931B',
    d:'Masuk untuk melihat data.'};
  return {
    t: (V_AUTH.peran === 'admin' ? '🔓 admin' : '👤 petugas') + ' · tersambung',
    w: '#0B9160',
    d: V_AUTH.peran === 'admin'
       ? 'Perubahan yang Anda simpan berlaku untuk semua pengguna.'
       : 'Mode lihat saja. Perubahan data hanya dapat dilakukan admin.'
  };
}

function V_pasangStatus(){
  const s = V_statusTeks();
  const el = document.getElementById('syncpill');
  if (el){
    el.textContent = s.t;
    el.style.background = s.w;
    el.title = s.d;
  }
  /* peringatan penyimpanan lokal pada Pendataan Lapangan */
  const sw = document.getElementById('storagewarn');
  if (sw){
    if (typeof V_AUTH !== 'undefined' && V_AUTH.masuk()){
      sw.style.display = 'none';
    } else {
      sw.style.display = 'block';
      sw.innerHTML = '🔒 Masuk terlebih dahulu untuk menyimpan laporan.';
    }
  }
}

/* setPill bawaan dipakai oleh mekanisme sinkron lama; dialihkan ke sini */
if (typeof setPill === 'function'){
  setPill = function(){ V_pasangStatus(); };
}

/* keterangan pada Pendataan Lapangan yang masih menyebut perangkat ini */
(function(){
  document.querySelectorAll('.desc').forEach(el=>{
    if (/Tersimpan otomatis di perangkat ini/i.test(el.textContent)){
      el.innerHTML = 'Input hasil kunjungan lapangan. Tersimpan pada basis data '
                   + 'dan dapat dilihat seluruh petugas yang sudah masuk.';
    }
  });
})();


/* ================= 2. PENGARAH KE DATA WILAYAH ================= */
/* Ditampilkan pada Daftar Kendaraan supaya jalan menuju koreksi wilayah
   terlihat, termasuk bagi pengguna yang belum masuk sebagai admin. */
function V_pasangPengarahWilayah(){
  const host = document.getElementById('vcount');
  if (!host || document.getElementById('lnk_wil')) return;
  const adm = (typeof V_AUTH !== 'undefined') && V_AUTH.admin();
  const el = document.createElement('div');
  el.id = 'lnk_wil';
  el.style.cssText = 'margin-top:6px;font-size:11px';
  el.innerHTML = adm
    ? `<button class="maptoggle" id="go_wil">⚙️ Koreksi kecamatan &amp; kelurahan</button>`
    : `<span style="color:var(--muted)">Koreksi kecamatan dan kelurahan tersedia
       pada menu <b>Data Wilayah</b> setelah masuk sebagai admin.</span>`;
  host.appendChild(el);
  const b = document.getElementById('go_wil');
  if (b) b.onclick = () => { V_navPush(); V_setMode('kendaraan','vehwil'); switchView('vehwil'); };
}


/* ================= 3. TOMBOL KEMBALI ================= */
const V_NAV = [];

function V_viewAktif(){
  const v = document.querySelector('.view.active');
  return v ? v.id : null;
}
function V_modeDari(view){
  for (const m in V_MODEVIEW)
    if (V_MODEVIEW[m].indexOf(view) >= 0) return m;
  return 'perusahaan';
}

/* dipanggil sesaat sebelum berpindah karena menelusuri rincian */
function V_navPush(catatan){
  const v = V_viewAktif();
  if (!v) return;
  V_NAV.push({
    view : v,
    mode : V_mode,
    f    : (typeof V_f !== 'undefined') ? Object.assign({}, V_f) : null,
    note : (typeof V_drillNote !== 'undefined') ? V_drillNote : '',
    tab  : (typeof V_execTab !== 'undefined') ? V_execTab : null,
    label: catatan || ''
  });
  setTimeout(V_navGambar, 60);
}

function V_navKembali(){
  const p = V_NAV.pop();
  if (!p) return V_navGambar();
  if (p.f && typeof V_f !== 'undefined'){ V_f = p.f; V_page = 300; }
  if (typeof V_drillNote !== 'undefined') V_drillNote = p.note || '';
  if (p.tab && typeof V_execTab !== 'undefined') V_execTab = p.tab;
  V_busy(()=>{
    V_setMode(p.mode, p.view);
    switchView(p.view);
    if (p.view === 'vehlist'){
      try{ V_syncFilterUI(); V_renderTable(); }catch(e){}
    }
    V_navGambar();
  });
}

function V_navGambar(){
  let bar = document.getElementById('navback');
  if (!V_NAV.length){ if (bar) bar.style.display = 'none'; return; }
  if (!bar){
    bar = document.createElement('button');
    bar.id = 'navback';
    document.body.appendChild(bar);
    bar.onclick = V_navKembali;
  }
  const p = V_NAV[V_NAV.length - 1];
  const nama = {
    execview:'Dashboard Eksekutif', mapview:'Peta Potensi', dbview:'Database Potensi',
    formview:'Pendataan Lapangan', vehdash:'Dashboard Kendaraan', vehlist:'Daftar Kendaraan',
    vehwil:'Data Wilayah', vehimp:'Impor Data'
  }[p.view] || 'halaman sebelumnya';
  bar.innerHTML = `‹ Kembali ke ${nama}` + (V_NAV.length > 1 ? ` <b>(${V_NAV.length})</b>` : '');
  bar.style.display = '';
}

/* --- pasang pada seluruh jalur penelusuran rincian --- */
(function(){
  const bungkus = (nama)=>{
    const asli = window[nama];
    if (typeof asli !== 'function') return;
    window[nama] = function(){
      V_navPush();
      return asli.apply(this, arguments);
    };
  };
  ['V_drill','V_drillComp','V_keDB','V_kePeta','V_keKendaraan'].forEach(bungkus);

  /* berpindah lewat tab atau tombol mode berarti pengguna memilih tujuan
     sendiri, sehingga riwayat penelusuran dikosongkan */
  document.querySelectorAll('.tab').forEach(t=>{
    t.addEventListener('click', ()=>{ V_NAV.length = 0; V_navGambar(); }, true);
  });
  const mb = document.getElementById('modebar');
  if (mb) mb.addEventListener('click', ()=>{ V_NAV.length = 0; V_navGambar(); }, true);
})();

/* --- pasang ulang penanda setiap kali daftar kendaraan digambar --- */
(function(){
  const asli = V_renderTable;
  V_renderTable = function(){
    const h = asli.apply(this, arguments);
    setTimeout(()=>{ V_pasangPengarahWilayah(); V_navGambar(); }, 30);
    return h;
  };
})();

/* --- gaya tombol --- */
(function(){
  const st = document.createElement('style');
  st.textContent = `
#navback{position:fixed;left:14px;bottom:16px;z-index:5000;display:none;
  font:inherit;font-size:12px;font-weight:800;padding:10px 16px;border-radius:999px;
  border:0;cursor:pointer;color:#fff;background:var(--ink);
  box-shadow:0 8px 24px rgba(14,46,82,.32)}
#navback:hover{filter:brightness(1.12)}
#navback b{opacity:.65;font-weight:800}
@media (max-width:760px){#navback{left:10px;bottom:10px;font-size:11.5px;padding:9px 14px}}
`;
  document.head.appendChild(st);
})();

/* --- penyalaan --- */
setTimeout(()=>{ V_pasangStatus(); V_pasangPengarahWilayah(); }, 300);



/* =====================================================================
   MODUL RINGKASAN EKSAK (v9)
   ---------------------------------------------------------------------
   Menggantikan V_summaryStrip() ketika sumber data adalah basis data.

   Sebelumnya ringkasan dihitung dari agregat pra-hitung yang tertanam di
   berkas. Agregat itu hanya menyediakan kombinasi filter tertentu,
   sehingga untuk kombinasi lain aplikasi jatuh ke baris contoh 1:200 dan
   memunculkan peringatan "bukan angka resmi". Peringatan itu benar untuk
   mode lokal, tetapi keliru setelah data ditarik dari Supabase.

   Sekarang ringkasan diambil lewat RPC ringkasan_kendaraan(), yang
   menghitung langsung dari seluruh populasi memakai parameter filter yang
   sama dengan daftar_kendaraan(). Hasilnya eksak untuk kombinasi apa pun.
   Mode lokal tidak diubah dan tetap memakai perilaku lama.
   ===================================================================== */

V_SRV.rk = null;      /* hasil ringkasan terakhir */
V_SRV.rkErr = '';

async function V_srvRingkasAmbil(){
  V_SRV.rk = null; V_SRV.rkErr = '';
  try{
    const a = V_srvArgs(1, 0);
    delete a.p_limit; delete a.p_offset;
    const res = await fetch(V_sbUrl('/rest/v1/rpc/ringkasan_kendaraan'), {
      method:'POST', headers:V_sbHead(), body:JSON.stringify(a)
    });
    if (!res.ok){
      const t = (await res.text()).slice(0,150);
      throw new Error(res.status === 404
        ? 'fungsi ringkasan_kendaraan() belum dibuat'
        : 'HTTP ' + res.status + ' — ' + t);
    }
    V_SRV.rk = await res.json();
  }catch(err){
    V_SRV.rkErr = err.message || String(err);
  }
}

function V_srvRingkasStrip(){
  if (V_SRV.rkErr){
    return `<div class="sumstrip est">Ringkasan eksak belum tersedia — ${V_SRV.rkErr}.
      Jalankan <b>supabase_ringkasan_kendaraan.sql</b> pada SQL Editor.
      Jumlah baris pada tabel di bawah tetap eksak.</div>`;
  }
  if (!V_SRV.rk){
    return `<div class="sumstrip"><b>Menghitung ringkasan…</b></div>`;
  }
  const r  = V_SRV.rk;
  const n  = +r.n || 0;
  const mn = +r.menunggak_n || 0;
  const lbl = V_srvLabelFilter();
  return `<div class="sumstrip"><b>${lbl}</b>
    <span class="sv">${V_fmt(n)} unit</span>
    <span class="sv">${V_rp(+r.pokok || 0)}</span>
    <span class="sv" style="color:var(--red)">Menunggak ${V_fmt(mn)} (${V_p1(V_pct(mn, n))})</span>
    <span class="sv" style="color:var(--red)">${V_rp(+r.tunggakan_rp || 0)}</span>
    <span class="sn">✔ dihitung dari seluruh populasi di basis data</span></div>`;
}

/* label yang menerangkan filter aktif */
function V_srvLabelFilter(){
  const f = V_f || {}, b = [];
  if (f.kec)  b.push('Kecamatan ' + f.kec);
  if (f.kel)  b.push('Kelurahan ' + f.kel);
  if (f.jen)  b.push('Jenis ' + (typeof V_JLAB === 'function' ? V_JLAB(f.jen) : f.jen));
  if (f.own)  b.push('Kepemilikan ' + f.own);
  if (f.plat) b.push('TNKB ' + f.plat);
  if (f.bbm)  b.push('BBM ' + f.bbm);
  if (f.st)   b.push(f.st === 'aktif' ? 'Aktif' : 'Tidak aktif');
  if (f.q)    b.push('Pencarian "' + f.q + '"');
  if (f.ownerKey && typeof VOWN !== 'undefined' && VOWN[f.ownerKey])
    b.push('Perusahaan ' + (VOWN[f.ownerKey].nm || f.ownerKey));
  if (f.bk){
    const nm = {belum:'belum jatuh tempo', ini:'jatuh tempo bulan ini',
                t1:'telat < 1 tahun', t2:'telat 1–2 tahun',
                t3:'telat 2–5 tahun', x5:'telat > 5 tahun', mn:'menunggak'}[f.bk];
    if (nm) b.push('Status ' + nm);
  }
  return b.length ? b.join(' · ') : 'Seluruh Samarinda';
}

/* --- ambil ringkasan bersamaan dengan pemuatan halaman pertama --- */
(function(){
  const asli = V_srvLoad;
  V_srvLoad = async function(reset){
    if (reset){
      V_srvRingkasAmbil().then(()=>{ if (V_srvAktif()) V_srvRender(); });
    }
    return asli.apply(this, arguments);
  };
})();

/* --- pakai ringkasan eksak saat menggambar tabel mode basis data --- */
(function(){
  const asli = V_srvRender;
  V_srvRender = function(){
    const simpan = window.V_summaryStrip;
    window.V_summaryStrip = V_srvRingkasStrip;   /* sementara, hanya di sini */
    try{ return asli.apply(this, arguments); }
    finally{ window.V_summaryStrip = simpan; }
  };
})();




/* =====================================================================
   MODUL DRILL-DOWN PER PEMILIK (v9, revisi)
   ---------------------------------------------------------------------
   Saat daftar disaring per perusahaan (V_f.ownerKey terisi), pengambilan
   diarahkan ke RPC kendaraan_pemilik() dan ringkasannya ke
   ringkasan_pemilik(). Kedua RPC membakukan nama (buang PT/CV, titik,
   koma) sehingga seluruh variasi penulisan satu perusahaan ikut terhitung.

   Revisi: bila RPC pemilik gagal, tampilkan error apa adanya, JANGAN
   diam-diam jatuh ke jalur lama yang memberi angka lebih kecil. Seluruh
   baris pemilik dimuat sekali karena jumlahnya selalu kecil, mencegah
   gejala "ditampilkan 18" padahal total 9.
   ===================================================================== */

function V_ownerNama(){
  const f = V_f || {};
  if (!f.ownerKey) return null;
  if (typeof VOWN !== 'undefined' && VOWN[f.ownerKey])
    return VOWN[f.ownerKey].nm || f.ownerKey;
  return f.ownerKey;
}

function V_modePemilik(){ return !!V_ownerNama(); }

(function(){
  const asli = V_srvLoad;
  V_srvLoad = async function(reset){
    const nama = V_ownerNama();
    if (!nama) return asli.apply(this, arguments);

    V_SRV.rows = []; V_SRV.offset = 0; V_SRV.total = 0;
    V_SRV.loading = true; V_SRV.err = ''; V_SRV.partial = false;
    V_srvRingkasPemilik(nama).then(()=>{ if (V_srvAktif()) V_srvRender(); });
    V_srvRender();

    try{
      const res = await fetch(V_sbUrl('/rest/v1/rpc/kendaraan_pemilik'), {
        method:'POST', headers:V_sbHead(),
        body: JSON.stringify({ p_nama:nama, p_limit:5000, p_offset:0 })
      });
      if (!res.ok){
        const t = (await res.text()).slice(0,200);
        throw new Error(res.status===404
          ? 'fungsi kendaraan_pemilik() belum ada — jalankan supabase_pemilik.sql lalu supabase_perbaikan_pemilik.sql'
          : (res.status===500
             ? 'query pemilik melebihi batas waktu (500) — jalankan supabase_perbaikan_pemilik.sql'
             : 'HTTP '+res.status+' — '+t));
      }
      let data = await res.json();
      if (!Array.isArray(data)) data = [];
      V_SRV.total = data.length ? Number(data[0].total_baris)||data.length : 0;
      const baris = data.map((o,i)=>V_srvRow(o, i));
      baris.forEach(r=>{ V_SRVMAP[r.id]=r; });
      V_SRV.rows = baris;
      V_SRV.offset = data.length;
    }catch(err){
      V_SRV.err = err.message || String(err);
    }
    V_SRV.loading = false;
    V_srvRender();
  };
})();

async function V_srvRingkasPemilik(nama){
  V_SRV.rk = null; V_SRV.rkErr = '';
  try{
    const res = await fetch(V_sbUrl('/rest/v1/rpc/ringkasan_pemilik'), {
      method:'POST', headers:V_sbHead(), body:JSON.stringify({ p_nama:nama })
    });
    if (!res.ok) throw new Error('HTTP '+res.status);
    V_SRV.rk = await res.json();
  }catch(err){ V_SRV.rkErr = err.message || String(err); }
}

(function(){
  const asli = V_srvRingkasStrip;
  V_srvRingkasStrip = function(){
    const nama = V_ownerNama();
    if (!nama) return asli.apply(this, arguments);
    if (V_SRV.rkErr)
      return `<div class="sumstrip est">Ringkasan pemilik belum tersedia — ${V_SRV.rkErr}.</div>`;
    if (!V_SRV.rk) return `<div class="sumstrip"><b>Menghitung…</b></div>`;
    const r=V_SRV.rk, n=+r.n||0, mn=+r.menunggak_n||0;
    return `<div class="sumstrip"><b>Perusahaan: ${nama}</b>
      <span class="sv">${V_fmt(n)} unit</span>
      <span class="sv">${V_rp(+r.pokok||0)}</span>
      <span class="sv" style="color:var(--red)">Menunggak ${V_fmt(mn)} (${V_p1(V_pct(mn,n))})</span>
      <span class="sv" style="color:var(--red)">${V_rp(+r.tunggakan_rp||0)}</span>
      <span class="sn">✔ seluruh variasi penulisan nama ikut terhitung</span></div>`;
  };
})();

(function(){
  const asli = V_srvRender;
  V_srvRender = function(){
    const h = asli.apply(this, arguments);
    if (V_modePemilik()){
      const b = document.getElementById('vmore');
      if (b){ const tr = b.closest('tr'); if (tr) tr.remove(); }
    }
    return h;
  };
})();



/* =====================================================================
   MODUL KOREKSI WILAYAH KE SUPABASE (v9)
   ---------------------------------------------------------------------
   Menyambungkan koreksi kecamatan/kelurahan ke basis data, dua cara:
   - per kendaraan, lewat tombol di panel detail Daftar Kendaraan
   - massal, lewat menu Data Wilayah

   Semua tersimpan di server (koreksi_kendaraan_wilayah / koreksi_massal_
   wilayah), sehingga hasilnya terlihat di semua perangkat. Hanya admin
   yang dapat menyimpan; penegakan sesungguhnya di sisi server.
   ===================================================================== */

let V_WILREF = null;   /* cache daftar wilayah dari server */

async function V_wilAmbil(){
  if (V_WILREF) return V_WILREF;
  try{
    const res = await fetch(V_sbUrl('/rest/v1/rpc/daftar_wilayah'), {
      method:'POST', headers:V_sbHead(), body:'{}'
    });
    if (res.ok) V_WILREF = await res.json();
  }catch(e){}
  return V_WILREF || {kecamatan:[], kelurahan:[]};
}

async function V_wilRpc(jalur, badan){
  const res = await fetch(V_sbUrl('/rest/v1/rpc/'+jalur), {
    method:'POST', headers:V_sbHead(), body:JSON.stringify(badan)
  });
  const data = await res.json().catch(()=>({}));
  if (!res.ok) throw new Error(data.message || data.hint || ('HTTP '+res.status));
  return data;
}

/* ============ 1. EDIT PER KENDARAAN DI PANEL DETAIL ============ */
function V_pasangEditWilayah(id, r){
  if (typeof V_isAdmin !== 'function' || !V_isAdmin()) return;
  const body = document.getElementById('vdbody');
  if (!body || document.getElementById('wil_edit_btn')) return;

  const btn = document.createElement('button');
  btn.id = 'wil_edit_btn';
  btn.className = 'fbtn sec';
  btn.style.cssText = 'margin-top:10px;width:100%';
  btn.textContent = '📍 Koreksi kecamatan / kelurahan';
  body.appendChild(btn);

  const form = document.createElement('div');
  form.id = 'wil_edit_form';
  form.style.cssText = 'display:none;margin-top:10px;padding:11px;border:1px solid var(--line);border-radius:10px;background:var(--tint)';
  form.innerHTML = `
    <label style="font-size:11px;font-weight:800;color:var(--muted)">Kecamatan</label>
    <input id="wil_kec" list="wil_kec_list" value="${r.kec||''}"
      style="width:100%;padding:8px 10px;border:1px solid var(--line);border-radius:8px;margin:3px 0 8px;font:inherit;font-size:13px">
    <datalist id="wil_kec_list"></datalist>
    <label style="font-size:11px;font-weight:800;color:var(--muted)">Kelurahan</label>
    <input id="wil_kel" value="${r.kel||''}"
      style="width:100%;padding:8px 10px;border:1px solid var(--line);border-radius:8px;margin:3px 0 10px;font:inherit;font-size:13px">
    <div style="display:flex;gap:7px">
      <button id="wil_simpan" class="fbtn pri" style="flex:1">Simpan ke basis data</button>
      <button id="wil_batal" class="fbtn sec">Batal</button>
    </div>
    <div id="wil_pesan" style="font-size:11px;margin-top:8px;display:none"></div>`;
  body.appendChild(form);

  V_wilAmbil().then(ref=>{
    const dl = document.getElementById('wil_kec_list');
    if (dl && ref.kecamatan)
      dl.innerHTML = ref.kecamatan.map(k=>`<option value="${k.nama}">`).join('');
  });

  btn.onclick = ()=>{ form.style.display = form.style.display==='none'?'block':'none'; };
  document.getElementById('wil_batal').onclick = ()=>{ form.style.display='none'; };

  document.getElementById('wil_simpan').onclick = async ()=>{
    const kec = document.getElementById('wil_kec').value.trim();
    const kel = document.getElementById('wil_kel').value.trim();
    const pesan = document.getElementById('wil_pesan');
    const b = document.getElementById('wil_simpan');
    b.disabled = true; b.textContent = 'Menyimpan…';
    try{
      await V_wilRpc('koreksi_kendaraan_wilayah',
        { p_no_polisi:r.nopol, p_kecamatan:kec||null, p_kelurahan:kel||null });
      /* perbarui baris di memori & tabel */
      r.kec = kec || r.kec; r.kel = kel || r.kel;
      const rr = V_SRVMAP[id]; if (rr){ rr.kec = r.kec; rr.kel = r.kel; }
      pesan.style.display='block'; pesan.style.color='#0B9160';
      pesan.textContent='✔ Tersimpan. Perubahan berlaku di semua perangkat.';
      setTimeout(()=>{ V_showDetail(id); }, 700);
    }catch(err){
      pesan.style.display='block'; pesan.style.color='var(--red)';
      pesan.textContent='Gagal: '+err.message;
    }
    b.disabled = false; b.textContent = 'Simpan ke basis data';
  };
}

/* selipkan ke panel detail server */
(function(){
  const asli = V_showDetail;
  V_showDetail = function(id){
    const h = asli.apply(this, arguments);
    const r = V_SRVMAP[id];
    if (r) setTimeout(()=>V_pasangEditWilayah(id, r), 20);
    return h;
  };
})();


/* ============ 2. KOREKSI MASSAL DI MENU DATA WILAYAH ============ */
function V_pasangMassalWilayah(){
  if (typeof V_isAdmin !== 'function' || !V_isAdmin()) return;
  const host = document.getElementById('vehwil');
  if (!host || document.getElementById('wilmassal')) return;

  const sec = document.createElement('div');
  sec.className = 'sec';
  sec.id = 'wilmassal';
  sec.innerHTML = `
    <h3>⚡ Koreksi Massal ke Basis Data</h3>
    <div class="d">Memindahkan seluruh kendaraan dari satu kecamatan ke kecamatan lain,
      langsung pada data sebenarnya di server. Kosongkan kelurahan asal untuk memindahkan
      seluruh kecamatan. Tersimpan permanen dan terlihat di semua perangkat.</div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:9px;margin-top:11px">
      <div>
        <label style="font-size:11px;font-weight:800;color:var(--muted)">Dari kecamatan</label>
        <input id="wm_dk" list="wm_kec" style="width:100%;padding:8px;border:1px solid var(--line);border-radius:8px;margin-top:3px;font:inherit">
      </div>
      <div>
        <label style="font-size:11px;font-weight:800;color:var(--muted)">Ke kecamatan</label>
        <input id="wm_tk" list="wm_kec" style="width:100%;padding:8px;border:1px solid var(--line);border-radius:8px;margin-top:3px;font:inherit">
      </div>
      <div>
        <label style="font-size:11px;font-weight:800;color:var(--muted)">Dari kelurahan (opsional)</label>
        <input id="wm_dl" style="width:100%;padding:8px;border:1px solid var(--line);border-radius:8px;margin-top:3px;font:inherit">
      </div>
      <div>
        <label style="font-size:11px;font-weight:800;color:var(--muted)">Ke kelurahan (opsional)</label>
        <input id="wm_tl" style="width:100%;padding:8px;border:1px solid var(--line);border-radius:8px;margin-top:3px;font:inherit">
      </div>
    </div>
    <datalist id="wm_kec"></datalist>
    <button id="wm_go" class="fbtn pri" style="margin-top:11px">Pindahkan &amp; simpan</button>
    <div id="wm_pesan" style="font-size:12px;margin-top:9px;display:none"></div>
    <hr style="border:0;border-top:1px solid var(--line);margin:14px 0">
    <div class="d">Tinjau kendaraan yang kecamatan atau kelurahannya masih kosong,
      lalu koreksi satu per satu dari panel detail.</div>
    <button id="wm_kosong" class="fbtn sec" style="margin-top:9px">🔎 Buka daftar wilayah kosong</button>`;
  host.insertBefore(sec, host.firstChild);

  V_wilAmbil().then(ref=>{
    const dl = document.getElementById('wm_kec');
    if (dl && ref.kecamatan)
      dl.innerHTML = ref.kecamatan.map(k=>`<option value="${k.nama}">${k.nama} (${V_fmt(k.jml)})</option>`).join('');
  });

  document.getElementById('wm_go').onclick = async ()=>{
    const dk=document.getElementById('wm_dk').value.trim();
    const tk=document.getElementById('wm_tk').value.trim();
    const dl=document.getElementById('wm_dl').value.trim();
    const tl=document.getElementById('wm_tl').value.trim();
    const pesan=document.getElementById('wm_pesan');
    if(!dk||!tk){ pesan.style.display='block'; pesan.style.color='var(--red)';
      pesan.textContent='Kecamatan asal dan tujuan wajib diisi.'; return; }
    if(!confirm(`Pindahkan semua kendaraan dari "${dk}"${dl?' kelurahan '+dl:''} ke "${tk}"?\n\nTindakan ini mengubah data sebenarnya di server.`)) return;
    const b=document.getElementById('wm_go');
    b.disabled=true; b.textContent='Memindahkan…';
    try{
      const h = await V_wilRpc('koreksi_massal_wilayah',
        { p_dari_kec:dk, p_ke_kec:tk, p_dari_kel:dl||null, p_ke_kel:tl||null });
      pesan.style.display='block'; pesan.style.color='#0B9160';
      pesan.innerHTML=`✔ <b>${V_fmt(h.dipindahkan)}</b> kendaraan dipindahkan dari ${h.dari} ke ${h.ke}.`;
      V_WILREF=null;  /* segarkan daftar wilayah */
    }catch(err){
      pesan.style.display='block'; pesan.style.color='var(--red)';
      pesan.textContent='Gagal: '+err.message;
    }
    b.disabled=false; b.textContent='Pindahkan & simpan';
  };

  const bk=document.getElementById('wm_kosong');
  if(bk)bk.onclick=()=>{
    V_f=V_F0(); V_page=300; V_onlyKosong=true;
    V_drillNote='Wilayah kosong / tak dikenal';
    if(typeof V_navPush==='function')V_navPush();
    V_setMode('kendaraan','vehlist'); switchView('vehlist');
    if(typeof renderVehList==='function')renderVehList();
    V_syncFilterUI(); V_renderTable();
  };
}

/* pasang tiap kali menu Data Wilayah dibuka */
(function(){
  if (typeof renderWilayah === 'function'){
    const asli = renderWilayah;
    window.renderWilayah = function(){
      const h = asli.apply(this, arguments);
      setTimeout(V_pasangMassalWilayah, 30);
      return h;
    };
  }
})();



/* =====================================================================
   MODUL EDIT KOLOM PENUH + TOMBOL KEMBALI DI FILTER (v9)
   ---------------------------------------------------------------------
   1. Panel detail kendaraan: seluruh kolom dapat dikoreksi. Wilayah
      (kecamatan/kelurahan) bebas; data pokok pajak (jenis, TNKB, BBM,
      nominal) diberi peringatan karena menyangkut ketetapan.
   2. Tombol kembali diletakkan tepat di bawah baris filter Daftar
      Kendaraan, selain tombol melayang di kiri bawah.

   Semua koreksi tersimpan ke Supabase lewat koreksi_kendaraan_full(),
   sehingga berlaku di semua perangkat. Hanya admin.
   ===================================================================== */

const V_EDITKOLOM = [
  {k:'kec',   label:'Kecamatan',       tipe:'wil'},
  {k:'kel',   label:'Kelurahan',       tipe:'wil'},
  {k:'jen',   label:'Jenis',           tipe:'pokok',
    opsi:['R','C','F','G','B','A','D','E']},
  {k:'plat',  label:'Warna TNKB',      tipe:'pokok',
    opsi:['Hitam','Putih','Kuning','Merah','Tidak diketahui']},
  {k:'bbm',   label:'Bahan bakar',     tipe:'pokok',
    opsi:['Bensin','Solar','Gas','Listrik','Tidak diketahui']},
  {k:'merek', label:'Merek',           tipe:'pokok'},
  {k:'model', label:'Model',           tipe:'pokok'},
  {k:'jt',    label:'Jatuh tempo PKB', tipe:'pokok', input:'date'},
  {k:'pokok', label:'PKB pokok (Rp)',  tipe:'pokok', input:'number'},
  {k:'denda', label:'Denda (Rp)',      tipe:'pokok', input:'number'}
];

/* pemetaan field aplikasi -> kolom basis data */
const V_KOLDB = {kec:'kecamatan', kel:'kelurahan', jen:'kd_jenis', plat:'kd_plat',
  bbm:'kd_bbm', merek:'merek', model:'model', jt:'akhir_pkb', pokok:'pkb_pokok', denda:'pkb_denda'};

function V_pasangEditPenuh(id, r){
  if (typeof V_isAdmin !== 'function' || !V_isAdmin()) return;
  const body = document.getElementById('vdbody');
  if (!body || document.getElementById('edp_btn')) return;

  const btn = document.createElement('button');
  btn.id = 'edp_btn';
  btn.className = 'fbtn sec';
  btn.style.cssText = 'margin-top:10px;width:100%';
  btn.textContent = '✏️ Edit data kendaraan ini';
  body.appendChild(btn);

  const form = document.createElement('div');
  form.id = 'edp_form';
  form.style.cssText = 'display:none;margin-top:10px;padding:12px;border:1px solid var(--line);border-radius:10px;background:var(--tint)';

  let inner = `<div style="font-size:11px;color:var(--muted);margin-bottom:9px">
    Ubah nilai lalu simpan. Bagian <b>wilayah</b> aman dikoreksi kapan saja.</div>`;

  V_EDITKOLOM.filter(c=>c.tipe==='wil').forEach(c=>{
    inner += V_edpField(c, r);
  });

  inner += `<div style="font-size:11px;color:#B45309;margin:12px 0 8px;padding:7px 9px;
    background:#FEF6E7;border:1px solid #F5D98B;border-radius:8px">
    ⚠️ Bagian di bawah adalah <b>data pokok ketetapan pajak</b> (jenis, TNKB, BBM,
    nominal). Ubah hanya bila yakin ada kesalahan input, karena memengaruhi
    perhitungan potensi.</div>`;

  V_EDITKOLOM.filter(c=>c.tipe==='pokok').forEach(c=>{
    inner += V_edpField(c, r);
  });

  inner += `<div style="display:flex;gap:7px;margin-top:11px">
      <button id="edp_simpan" class="fbtn pri" style="flex:1">Simpan ke basis data</button>
      <button id="edp_batal" class="fbtn sec">Batal</button>
    </div>
    <div id="edp_pesan" style="font-size:11px;margin-top:8px;display:none"></div>`;
  form.innerHTML = inner;
  body.appendChild(form);

  /* isi datalist kecamatan */
  if (typeof V_wilAmbil === 'function'){
    V_wilAmbil().then(ref=>{
      const dl = document.getElementById('edp_dl_kec');
      if (dl && ref.kecamatan)
        dl.innerHTML = ref.kecamatan.map(k=>`<option value="${k.nama}">`).join('');
    });
  }

  btn.onclick = ()=>{ form.style.display = form.style.display==='none'?'block':'none'; };
  document.getElementById('edp_batal').onclick = ()=>{ form.style.display='none'; };

  document.getElementById('edp_simpan').onclick = async ()=>{
    const patch = {};
    V_EDITKOLOM.forEach(c=>{
      const el = document.getElementById('edp_'+c.k);
      if (!el) return;
      let v = el.value;
      if (c.input==='number') v = v===''? null : Number(String(v).replace(/[^0-9-]/g,''));
      else v = (v===''? null : v);
      patch[V_KOLDB[c.k]] = v;
    });
    const pesan = document.getElementById('edp_pesan');
    const b = document.getElementById('edp_simpan');
    b.disabled = true; b.textContent = 'Menyimpan…';
    try{
      await V_wilRpc('koreksi_kendaraan_full', { p_no_polisi:r.nopol, p_data:patch });
      /* perbarui memori */
      const rr = V_SRVMAP[id];
      const petakan = {kecamatan:'kec',kelurahan:'kel',kd_jenis:'jen',kd_plat:'plat',
        kd_bbm:'bbm',merek:'merek',model:'model',akhir_pkb:'jt',pkb_pokok:'pokok',pkb_denda:'denda'};
      for (const dbcol in patch){
        const fk = petakan[dbcol];
        if (fk && rr && patch[dbcol]!==null){
          rr[fk] = (fk==='pokok'||fk==='denda') ? Number(patch[dbcol])||0 : patch[dbcol];
        }
      }
      pesan.style.display='block'; pesan.style.color='#0B9160';
      pesan.textContent='✔ Tersimpan. Berlaku di semua perangkat.';
      setTimeout(()=>{ V_showDetail(id); }, 700);
    }catch(err){
      pesan.style.display='block'; pesan.style.color='var(--red)';
      pesan.textContent='Gagal: '+err.message;
    }
    b.disabled=false; b.textContent='Simpan ke basis data';
  };
}

function V_edpField(c, r){
  const val = (r[c.k]===null||r[c.k]===undefined) ? '' : r[c.k];
  const lab = `<label style="font-size:11px;font-weight:800;color:var(--muted)">${c.label}</label>`;
  const gaya = 'width:100%;padding:8px 10px;border:1px solid var(--line);border-radius:8px;margin:3px 0 9px;font:inherit;font-size:13px';
  if (c.opsi){
    return lab + `<select id="edp_${c.k}" style="${gaya}">`
      + c.opsi.map(o=>`<option value="${o}" ${o===val?'selected':''}>${o}</option>`).join('')
      + `</select>`;
  }
  if (c.k==='kec'){
    return lab + `<input id="edp_kec" list="edp_dl_kec" value="${val}" style="${gaya}">
      <datalist id="edp_dl_kec"></datalist>`;
  }
  const tipe = c.input==='date' ? 'date' : (c.input==='number' ? 'text' : 'text');
  return lab + `<input id="edp_${c.k}" type="${tipe}" value="${val}" style="${gaya}">`;
}

/* selipkan ke panel detail server, gantikan editor wilayah-saja sebelumnya */
(function(){
  const asli = V_showDetail;
  V_showDetail = function(id){
    const h = asli.apply(this, arguments);
    const r = V_SRVMAP[id];
    if (r) setTimeout(()=>{
      /* buang tombol wilayah-saja bila ada, pakai editor penuh */
      const lama = document.getElementById('wil_edit_btn');
      if (lama) lama.remove();
      const lamaF = document.getElementById('wil_edit_form');
      if (lamaF) lamaF.remove();
      V_pasangEditPenuh(id, r);
    }, 25);
    return h;
  };
})();


/* ============ TOMBOL KEMBALI DI BAWAH FILTER ============ */
function V_pasangKembaliFilter(){
  const host = document.getElementById('vcount');
  if (!host) return;
  let bar = document.getElementById('vkembali');
  const ada = (typeof V_NAV !== 'undefined') && V_NAV.length > 0;
  if (!ada){ if (bar) bar.remove(); return; }
  if (!bar){
    bar = document.createElement('div');
    bar.id = 'vkembali';
    bar.style.cssText = 'margin-top:8px';
    host.insertBefore(bar, host.firstChild);
  }
  const p = V_NAV[V_NAV.length-1];
  const nama = {
    execview:'Dashboard Eksekutif', mapview:'Peta Potensi', dbview:'Database Potensi',
    vehdash:'Dashboard Kendaraan', vehlist:'Daftar Kendaraan', vehwil:'Data Wilayah'
  }[p.view] || 'sebelumnya';
  bar.innerHTML = `<button class="fbtn sec" id="vkbtn" style="color:var(--ink)">‹ Kembali ke ${nama}</button>`;
  const b = document.getElementById('vkbtn');
  if (b) b.onclick = ()=>{ if (typeof V_navKembali==='function') V_navKembali(); };
}

(function(){
  const asli = V_srvRender;
  V_srvRender = function(){
    const h = asli.apply(this, arguments);
    setTimeout(V_pasangKembaliFilter, 25);
    return h;
  };
})();



/* =====================================================================
   MODUL STATUS AKTIF DARI SERVER (v9)
   ---------------------------------------------------------------------
   Sebelumnya penanda "tidak aktif" dibaca dari VLAPOR, yaitu penyimpanan
   peramban. Akibatnya penandaan hanya terlihat pada perangkat yang
   melakukannya, dan hilang bila dibuka dari perangkat atau akun lain.

   Modul ini memindahkan sumbernya ke basis data:
   - Penanda per baris memakai kolom status_aktif dari server.
   - Jumlah kendaraan tidak aktif diambil lewat RPC jumlah_nonaktif().
   - Tombol lapor jual pada panel detail menulis ke tabel penanda_lapor
     lewat RPC, sehingga hasilnya terlihat semua orang.
   ===================================================================== */

let V_NONAKTIF = null;   /* hasil hitungan server */

async function V_ambilNonaktif(){
  try{
    const res = await fetch(V_sbUrl('/rest/v1/rpc/jumlah_nonaktif'), {
      method:'POST', headers:V_sbHead(), body:'{}'
    });
    if (res.ok) V_NONAKTIF = await res.json();
  }catch(e){}
  return V_NONAKTIF;
}

/* status aktif murni dari server, tidak lagi melihat penyimpanan lokal */
V_srvIsAktif = function(r){
  if (!r) return true;
  return r.aktifDB !== false;
};

/* jumlah tidak aktif: pakai angka server bila tersedia */
(function(){
  const asli = V_nonAktifCount;
  window.V_nonAktifCount = function(){
    if (V_srvAktif() && V_NONAKTIF && V_NONAKTIF.nonaktif !== undefined)
      return Number(V_NONAKTIF.nonaktif) || 0;
    return asli.apply(this, arguments);
  };
})();

/* segarkan angka saat daftar dimuat ulang */
(function(){
  const asli = V_srvLoad;
  V_srvLoad = async function(reset){
    if (reset) V_ambilNonaktif().then(()=>{ if (V_srvAktif()) V_srvRender(); });
    return asli.apply(this, arguments);
  };
})();

/* ---------- tombol lapor jual pada panel detail, tersimpan di server ---------- */
function V_pasangTombolLapor(id, r){
  if (typeof V_isAdmin !== 'function' || !V_isAdmin()) return;
  const body = document.getElementById('vdbody');
  if (!body || document.getElementById('lap_btn')) return;

  const aktif = (r.aktifDB !== false);
  const btn = document.createElement('button');
  btn.id = 'lap_btn';
  btn.className = 'fbtn ' + (aktif ? 'sec' : 'pri');
  btn.style.cssText = 'margin-top:10px;width:100%';
  btn.textContent = aktif ? '🏷️ Tandai sudah lapor jual' : '↩️ Batalkan penanda lapor jual';
  body.appendChild(btn);

  const pesan = document.createElement('div');
  pesan.id = 'lap_pesan';
  pesan.style.cssText = 'font-size:11px;margin-top:7px;display:none';
  body.appendChild(pesan);

  btn.onclick = async ()=>{
    let alasan = 'lapor jual';
    if (aktif){
      const a = prompt('Alasan non-aktif (lapor jual / mutasi / lainnya):','lapor jual');
      if (a === null) return;
      alasan = a || 'lapor jual';
    } else {
      if (!confirm('Aktifkan kembali kendaraan ini?')) return;
    }
    btn.disabled = true; btn.textContent = 'Menyimpan…';
    try{
      const jalur = aktif ? 'tandai_lapor_jual' : 'batal_lapor_jual';
      const badan = aktif ? {p_no_polisi:r.nopol, p_alasan:alasan} : {p_no_polisi:r.nopol};
      await V_wilRpc(jalur, badan);
      const rr = V_SRVMAP[id];
      if (rr) rr.aktifDB = !aktif;
      r.aktifDB = !aktif;
      V_ambilNonaktif();
      pesan.style.display='block'; pesan.style.color='#0B9160';
      pesan.textContent='✔ Tersimpan. Berlaku di semua perangkat.';
      setTimeout(()=>{ V_showDetail(id); if (V_srvAktif()) V_srvRender(); }, 700);
    }catch(err){
      pesan.style.display='block'; pesan.style.color='var(--red)';
      pesan.textContent='Gagal: '+err.message;
      btn.disabled=false;
      btn.textContent = aktif ? '🏷️ Tandai sudah lapor jual' : '↩️ Batalkan penanda lapor jual';
    }
  };
}

(function(){
  const asli = V_showDetail;
  V_showDetail = function(id){
    const h = asli.apply(this, arguments);
    const r = V_SRVMAP[id];
    if (r) setTimeout(()=>V_pasangTombolLapor(id, r), 30);
    return h;
  };
})();

/* ambil angka awal */
setTimeout(()=>{ if (typeof V_srvAktif==='function' && V_srvAktif()) V_ambilNonaktif(); }, 900);



/* =====================================================================
   MODUL AGREGAT DASHBOARD DARI SERVER (Tahap 2)
   ---------------------------------------------------------------------
   Mengganti isi variabel VEH dengan agregat yang dihitung Supabase,
   sehingga dashboard, peta, dan grafik memakai POTENSI PKB, bukan nominal
   pembayaran terakhir.

   Kode dashboard tidak diubah. Yang berganti hanya sumber angkanya:
   struktur JSON dari server dibuat serupa dengan VEH, lalu disalin ke
   dalamnya sebelum dashboard pertama kali digambar.

   Bila server belum siap (SQL Tahap 2 belum dijalankan atau materialized
   view masih kosong), agregat bawaan berkas tetap dipakai dan diberi
   keterangan, sehingga aplikasi tidak berhenti bekerja.
   ===================================================================== */

let V_AGR = { siap:false, err:'', dari:'berkas', meta:null };

async function V_ambilAgregat(){
  if (!V_srvAktif || !V_srvAktif()) return false;
  try{
    const res = await fetch(V_sbUrl('/rest/v1/rpc/agregat_kendaraan'), {
      method:'POST', headers:V_sbHead(), body:'{}'
    });
    if (!res.ok){
      const t = (await res.text()).slice(0,160);
      throw new Error(res.status===404
        ? 'fungsi agregat_kendaraan() belum ada — jalankan supabase_agregat_tahap2.sql'
        : 'HTTP '+res.status+' — '+t);
    }
    const a = await res.json();
    if (!a || !a.overall || !a.overall.m || !Object.keys(a.overall.m).length)
      throw new Error('agregat masih kosong — jalankan refresh materialized view');

    /* meta bawaan dipertahankan (kec10, jenOrder, label) lalu ditimpa
       sebagian, karena dashboard bergantung pada daftar itu */
    const metaLama = VEH.meta;
    VEH.overall  = a.overall;
    VEH.byKec    = a.byKec    || VEH.byKec;
    VEH.byJen    = a.byJen    || VEH.byJen;
    VEH.byOwn    = a.byOwn    || VEH.byOwn;
    VEH.byPlat   = a.byPlat   || VEH.byPlat;
    VEH.byBbm    = a.byBbm    || VEH.byBbm;
    /* byKecJen dimutasi di tempat, bukan diganti rujukannya, karena
       konstanta VKJ menunjuk ke objek yang sama sejak berkas dimuat */
    if (a.byKecJen){
      for (const kk in VEH.byKecJen) delete VEH.byKecJen[kk];
      Object.assign(VEH.byKecJen, a.byKecJen);
    }
    VEH.byKecBbm = a.byKecBbm || VEH.byKecBbm;
    VEH.topKel   = (a.topKel && a.topKel.length) ? a.topKel : VEH.topKel;
    VEH.meta     = Object.assign({}, metaLama, {
      total    : (a.meta && a.meta.total) || metaLama.total,
      snapshot : (a.meta && a.meta.snapshot) || metaLama.snapshot,
      dasar    : 'potensi PKB'
    });

    /* kosongkan singgahan agar seluruh turunan dihitung ulang */
    for (const k in V_CACHE) delete V_CACHE[k];

    V_AGR = { siap:true, err:'', dari:'basis data', meta:a.meta || null };
    return true;
  }catch(err){
    V_AGR = { siap:false, err:err.message || String(err), dari:'berkas', meta:null };
    return false;
  }
}

/* keterangan sumber angka, dipasang di kepala tiap dashboard */
function V_labelSumber(){
  if (V_AGR.siap)
    return `<div class="notebox" style="border-color:#0B9160;color:#0B6B47;margin-bottom:10px">
      ✔ Angka potensi dihitung dari basis data (${V_AGR.meta && V_AGR.meta.snapshot || ''}).
      Nilai potensi memakai PKB tahunan dikali jumlah tahun tertunggak,
      dengan tarif 1,75% sampai 4 Januari 2025 dan 0,8% sesudahnya.</div>`;
  return `<div class="notebox" style="margin-bottom:10px">
    ⚠️ Angka masih memakai agregat bawaan berkas, yaitu nominal pembayaran
    terakhir, bukan potensi.${V_AGR.err ? ' <b>'+V_AGR.err+'</b>' : ''}</div>`;
}

(function(){
  ['renderVehDash','renderExec'].forEach(function(nama){
    const asli = window[nama];
    if (typeof asli !== 'function') return;
    window[nama] = function(){
      const h = asli.apply(this, arguments);
      setTimeout(()=>{
        const id = nama==='renderExec' ? 'execwrap' : 'vehdashwrap';
        const host = document.getElementById(id);
        if (host && !host.querySelector('.sumberagr')){
          const d = document.createElement('div');
          d.className='sumberagr'; d.innerHTML = V_labelSumber();
          host.insertBefore(d, host.firstChild);
        }
      }, 40);
      return h;
    };
  });
})();

/* tombol penyegar agregat pada menu Impor Data */
function V_pasangTombolSegar(){
  if (typeof V_isAdmin !== 'function' || !V_isAdmin()) return;
  const host = document.getElementById('impwrap');
  if (!host || document.getElementById('agr_sec')) return;
  const sec = document.createElement('div');
  sec.className='sec'; sec.id='agr_sec';
  sec.innerHTML = `
    <h3>🔄 Segarkan Agregat Dashboard</h3>
    <div class="d">Dashboard, peta, dan grafik memakai rekap yang disimpan di server.
      Segarkan setelah impor data baru. Perlu juga dijalankan berkala walau tidak ada
      impor, karena potensi bertambah sendiri ketika kendaraan melewati masa pajak
      berikutnya.</div>
    <button id="agr_go" class="fbtn pri" style="margin-top:10px">Segarkan sekarang</button>
    <button id="jt_go" class="fbtn sec" style="margin-top:10px;margin-left:8px">Segarkan Jatuh Tempo Bulanan</button>
    <button id="dc_go" class="fbtn sec" style="margin-top:10px;margin-left:8px">Segarkan Dashboard Kendaraan</button>
    <div id="agr_pesan" style="font-size:12px;margin-top:9px;display:none"></div>
    <div id="jt_pesan" style="font-size:12px;margin-top:9px;display:none"></div>
    <div id="dc_pesan" style="font-size:12px;margin-top:9px;display:none"></div>`;
  host.appendChild(sec);

  document.getElementById('agr_go').onclick = async ()=>{
    const b=document.getElementById('agr_go'), p=document.getElementById('agr_pesan');
    b.disabled=true; b.textContent='Menghitung ulang…';
    p.style.display='block'; p.style.color='var(--muted)';
    p.textContent='Sedang menghitung seluruh kendaraan, mohon tunggu.';
    try{
      const h = await V_wilRpc('segarkan_agregat', {});
      await V_ambilAgregat();
      p.style.color='#0B9160';
      p.innerHTML=`✔ Selesai dalam ${h.detik} detik, ${V_fmt(h.baris)} baris rekap.
        Buka kembali dashboard untuk melihat angka terbaru.`;
    }catch(err){
      p.style.color='var(--red)';
      p.textContent='Gagal: '+err.message;
    }
    b.disabled=false; b.textContent='Segarkan sekarang';
  };

  /* tombol terpisah khusus kartu "Jatuh Tempo per Bulan-Tahun" — RPC-nya
     baca dari materialized view (mv_jatuh_tempo_nunggak/mv_jatuh_tempo_bayar),
     jadi perlu disegarkan sendiri lewat refresh_jatuh_tempo_bulanan().
     Lihat supabase_fix_timeout_jatuh_tempo_bulanan_v3.sql. */
  document.getElementById('jt_go').onclick = async ()=>{
    const b=document.getElementById('jt_go'), p=document.getElementById('jt_pesan');
    b.disabled=true; b.textContent='Menyegarkan…';
    p.style.display='block'; p.style.color='var(--muted)';
    p.textContent='Sedang menyegarkan rekap jatuh tempo per bulan, mohon tunggu.';
    try{
      await V_wilRpc('refresh_jatuh_tempo_bulanan', {});
      if (typeof V_ambilJatuhTempoBulanan === 'function') await V_ambilJatuhTempoBulanan();
      const v = document.querySelector('.view.active');
      if (v && v.id==='vehdash' && typeof renderVehDash==='function') renderVehDash();
      p.style.color='#0B9160';
      p.textContent='✔ Rekap jatuh tempo per bulan sudah disegarkan.';
    }catch(err){
      p.style.color='var(--red)';
      p.textContent='Gagal: '+err.message+' — pastikan sudah menjalankan supabase_fix_timeout_jatuh_tempo_bulanan_v3.sql';
    }
    b.disabled=false; b.textContent='Segarkan Jatuh Tempo Bulanan';
  };

  /* tombol khusus dashboard_cache (kendaraan_ringkas, status_pajak_kendaraan,
     distribusi/komposisi/tunggakan_kendaraan, dst) -- biasanya sudah
     otomatis lewat pg_cron tiap 15 menit, tombol ini utk paksa segarkan
     kalau baru selesai impor & tidak mau nunggu jadwal cron. Lihat
     supabase_fix_cache_listrik.sql. */
  document.getElementById('dc_go').onclick = async ()=>{
    const b=document.getElementById('dc_go'), p=document.getElementById('dc_pesan');
    b.disabled=true; b.textContent='Menyegarkan…';
    p.style.display='block'; p.style.color='var(--muted)';
    p.textContent='Sedang menyegarkan cache dashboard kendaraan (kendaraan_ringkas, status_pajak_kendaraan, dst), mohon tunggu.';
    try{
      await V_wilRpc('refresh_dashboard_cache', {});
      V_KEND = { siap:false, kecPakai:undefined, data:null, bucket:null, komp:null, listrik:null };
      V_KEND_KOTA = { siap:false, dist:null, tunggakan:null }; /* cache kota juga wajib ikut direset, bukan cuma V_KEND */
      const v = document.querySelector('.view.active');
      if (v && v.id==='vehdash' && typeof renderVehDash==='function') renderVehDash();
      p.style.color='#0B9160';
      p.textContent='✔ Cache dashboard kendaraan sudah disegarkan.';
    }catch(err){
      p.style.color='var(--red)';
      p.textContent='Gagal: '+err.message+' — pastikan sudah menjalankan supabase_fix_cache_listrik.sql (atau minimal supabase_dashboard_cache.sql)';
    }
    b.disabled=false; b.textContent='Segarkan Dashboard Kendaraan';
  };
}

(function(){
  if (typeof renderImpor === 'function'){
    const asli = renderImpor;
    window.renderImpor = function(){
      const h = asli.apply(this, arguments);
      setTimeout(V_pasangTombolSegar, 40);
      return h;
    };
  }
})();

/* ambil agregat sekali saat aplikasi siap */
setTimeout(()=>{
  V_ambilAgregat().then(ok=>{
    if (!ok) return;
    try{
      const v = document.querySelector('.view.active');
      if (v && v.id==='vehdash' && typeof renderVehDash==='function') renderVehDash();
      if (v && v.id==='execview' && typeof renderExec==='function') renderExec();
    }catch(e){}
  });
}, 1200);


/* =====================================================================
   TAMPILAN: POTENSI MENGGANTIKAN POKOK PADA DAFTAR KENDARAAN
   ---------------------------------------------------------------------
   Kolom "PKB Pokok" diganti "Potensi PKB". Nominal pembayaran terakhir
   tetap dapat dilihat pada panel rincian, lengkap dengan jumlah tahun
   yang dibayar dan jumlah tahun potensi, supaya angkanya bisa ditelusuri.
   ===================================================================== */

/* baris server: tampung field baru dari RPC */
(function(){
  const asli = V_srvRow;
  V_srvRow = function(o, i){
    const r = asli.call(this, o, i);
    r.awal      = o.awal_pkb   || null;
    r.tahunan   = Number(o.pkb_tahunan) || 0;
    r.thBayar   = Number(o.th_dibayar)  || 1;
    r.thPotensi = Number(o.th_potensi)  || 0;
    r.potensi   = Number(o.potensi)     || 0;
    return r;
  };
})();

/* ganti judul kolom dan isinya */
(function(){
  const asli = V_srvRender;
  V_srvRender = function(){
    const h = asli.apply(this, arguments);
    setTimeout(()=>{
      const t = document.getElementById('vtable');
      if (!t) return;
      const th = t.querySelectorAll('thead th');
      th.forEach(el=>{
        if (el.textContent.trim()==='PKB Pokok') el.textContent='Potensi PKB';
        if (el.textContent.trim()==='Denda')     el.textContent='Tahun';
      });
      t.querySelectorAll('tbody tr').forEach(tr=>{
        const id = tr.dataset.id; if (!id) return;
        const r = V_SRVMAP[id]; if (!r) return;
        const td = tr.querySelectorAll('td');
        if (td.length >= 12){
          td[10].innerHTML = r.potensi ? '<b>'+V_fmt(r.potensi)+'</b>'
                                       : '<span style="color:var(--muted)">-</span>';
          td[11].innerHTML = r.thPotensi
            ? r.thPotensi+' th'
            : '<span style="color:var(--muted)">belum</span>';
        }
      });
    }, 20);
    return h;
  };
})();

/* rincian perhitungan pada panel detail */
(function(){
  const asli = V_showDetail;
  V_showDetail = function(id){
    const h = asli.apply(this, arguments);
    const r = V_SRVMAP[id];
    if (!r || r.potensi === undefined) return h;
    setTimeout(()=>{
      const body = document.getElementById('vdbody');
      if (!body || document.getElementById('pot_box')) return;
      const box = document.createElement('div');
      box.id='pot_box'; box.className='vehbox'; box.style.marginTop='10px';
      box.innerHTML = `
        <div class="vrow" style="border-bottom:2px solid var(--line)">
          <span><b>Perhitungan Potensi</b></span><span class="vv"></span></div>
        <div class="vrow"><span>Awal PKB</span><span class="vv">${r.awal||'-'}</span></div>
        <div class="vrow"><span>Akhir PKB</span><span class="vv">${r.jt||'-'}</span></div>
        <div class="vrow"><span>Nominal terakhir dibayar</span><span class="vv">${V_fmt(r.pokok)}</span></div>
        <div class="vrow"><span>Tercakup</span><span class="vv">${r.thBayar} tahun</span></div>
        <div class="vrow"><span>PKB tahunan</span><span class="vv">${V_fmt(r.tahunan)}</span></div>
        <div class="vrow"><span>Tahun tertunggak</span><span class="vv">${r.thPotensi||0} tahun</span></div>
        <div class="vrow" style="background:var(--tint)">
          <span><b>Potensi PKB</b></span>
          <span class="vv"><b>${V_fmt(r.potensi)}</b></span></div>`;
      body.appendChild(box);
    }, 30);
    return h;
  };
})();



/* =====================================================================
   PERBAIKAN: LABEL SUMBER ANGKA & PENGAMBILAN AGREGAT
   ---------------------------------------------------------------------
   Masalah sebelumnya: kalimat keterangan sumber angka ("Angka potensi
   dihitung dari basis data" vs "Angka masih memakai agregat bawaan
   berkas") dicetak sekali saat view digambar, lalu dibekukan. Agregat
   dari server juga hanya diambil sekali pada timer 1,2 detik, dan hanya
   view yang kebetulan sedang aktif yang digambar ulang.

   Akibatnya Dashboard Kendaraan bisa tertinggal memakai keterangan lama
   sementara Menu Eksekutif sudah memakai yang baru, karena keduanya
   digambar pada momen yang berbeda.

   Yang diperbaiki:
   1. Keterangan sumber diperbarui di tempat setiap kali statusnya
      berubah dan setiap kali pengguna berpindah view.
   2. Agregat dicoba ulang sampai berhasil, tidak lagi sekali tembak.
   3. Bila sambungan server memang tidak aktif, sebabnya ditampilkan,
      tidak lagi gagal diam-diam.

   Tidak ada logika perhitungan potensi yang diubah.
   ===================================================================== */
(function(){

  /* --- perbarui keterangan tanpa menggambar ulang seluruh view --- */
  window.V_segarkanLabel = function(){
    ['execwrap','vehdashwrap'].forEach(function(id){
      var host = document.getElementById(id);
      if (!host) return;
      var el = host.querySelector('.sumberagr');
      if (el) el.innerHTML = V_labelSumber();
    });
  };

  /* --- selaraskan daftar kategori dengan agregat yang baru masuk ---
     V_JEN, V_OWN, V_PLAT dan V_BBM disusun sekali saat berkas dimuat.
     Bila agregat server memuat kategori yang berbeda, daftar lama bisa
     menunjuk kunci yang tidak ada lagi. Isi array dimutasi di tempat
     karena keempatnya dideklarasikan sebagai const. */
  function V_selarasDaftar(){
    function selaras(arr, sumber, urutan){
      if (!arr || !sumber) return;
      var kunci = (urutan && urutan.length ? urutan : Object.keys(sumber));
      var baru  = kunci.filter(function(k){ return sumber[k] && sumber[k].n > 0; });
      arr.length = 0;
      baru.forEach(function(k){ arr.push(k); });
    }
    try{
      selaras(V_JEN,  VEH.byJen,  VEH.meta.jenOrder);
      selaras(V_OWN,  VEH.byOwn,  ['Pribadi','Swasta','Pemerintah','BUMN']);
      selaras(V_PLAT, VEH.byPlat, ['Hitam','Putih','Kuning','Merah','Tidak diketahui']);
      selaras(V_BBM,  VEH.byBbm,  VEH.meta.bbmOrder);
    }catch(e){}
  }

  /* --- jaring pengaman: dashboard tidak boleh berakhir kosong ---
     Isi vehdashwrap baru ditulis pada baris terakhir renderVehDash.
     Bila ada satu saja galat sebelum itu, wadahnya tetap kosong dan
     halaman tampak tidak mau memuat. Di sini galatnya ditampilkan. */
  if (typeof renderVehDash === 'function'){
    var V_rvdAsli = renderVehDash;
    renderVehDash = function(){
      try{
        return V_rvdAsli.apply(this, arguments);
      }catch(e){
        var host = document.getElementById('vehdashwrap');
        if (host && !host.innerHTML.trim()){
          host.innerHTML =
            '<div class="pagehead"><h2>Dashboard Kendaraan Bermotor</h2></div>' +
            '<div class="notebox" style="border-color:#D81E4A;color:#8A1230">' +
            '<b>Dashboard gagal digambar.</b><br>' +
            (e && e.message ? String(e.message) : String(e)) +
            '<br><br>Menu lain tetap dapat dipakai. Bila ini muncul setelah agregat ' +
            'server masuk, kemungkinan besar ada kategori pada rekap server yang ' +
            'tidak sama dengan kategori pada berkas.</div>';
        }
        return null;
      }
    };
  }

  /* --- gambar ulang view yang sedang aktif, apa pun itu --- */
  function V_gambarUlangAktif(){
    var v = document.querySelector('.view.active');
    try{
      if (v && v.id === 'vehdash' && typeof renderVehDash === 'function') renderVehDash();
      else if (v && v.id === 'execview' && typeof renderExec === 'function') renderExec();
      else window.V_segarkanLabel();
    }catch(e){
      window.V_segarkanLabel();
    }
  }

  /* --- coba ulang pengambilan agregat, bukan sekali tembak --- */
  var V_SISA = 10;     /* maksimal 10 percobaan */
  var V_JEDA = 3000;   /* jarak antar percobaan, milidetik */

  function V_galatPermanen(){
    /* percuma diulang bila fungsi atau relasi di server memang belum ada */
    return /belum ada|404/i.test(V_AGR.err || '');
  }

  function V_cobaAgregat(){
    if (V_AGR.siap) return;

    if (V_SISA-- <= 0){
      if (!V_AGR.err){
        V_AGR.err = 'sambungan server tidak aktif - isi URL dan key Supabase di menu Impor Data';
      }
      window.V_segarkanLabel();
      return;
    }

    if (typeof V_srvAktif !== 'function' || !V_srvAktif()){
      setTimeout(V_cobaAgregat, V_JEDA);
      return;
    }

    V_ambilAgregat().then(function(ok){
      if (ok){ V_selarasDaftar(); V_gambarUlangAktif(); return; }
      window.V_segarkanLabel();
      if (!V_galatPermanen()) setTimeout(V_cobaAgregat, V_JEDA);
    });
  }

  setTimeout(V_cobaAgregat, 1500);

  /* --- setiap pindah view, keterangan disamakan dengan status terkini --- */
  if (typeof switchView === 'function'){
    var V_swAsli = switchView;
    switchView = function(v){
      var h = V_swAsli.apply(this, arguments);
      setTimeout(window.V_segarkanLabel, 60);
      return h;
    };
  }

})();

let V_POT = { siap:false, err:'', data:null, memuat:false };

/* ── PERBAIKAN PERFORMA ───────────────────────────────────────────────
   Sebelumnya render ulang dashboard (renderVehDash/renderExec) HANYA
   dipanggil setelah SELURUH 13 RPC di V_ambilPotensi() (agregat_potensi
   + Promise.allSettled 12 RPC lain) selesai -- padahal 12 RPC itu sudah
   jalan paralel & independen satu sama lain, jadi RPC yang cepat (mis.
   tunggakan_per_tahun_kecamatan) hasilnya sudah siap jauh lebih awal
   tapi tidak pernah ditampilkan sampai RPC PALING LAMBAT di daftar itu
   ikut kelar. Sekarang tiap RPC memicu render ulang begitu DIRINYA
   SENDIRI selesai (di-debounce dikit spy tidak numpuk kalau beberapa
   selesai hampir bersamaan), jadi kartu "Potensi PKB per Jenis
   Kendaraan", Insight, dll ikut jadi 🟢 live satu-satu begitu siap --
   tidak perlu nunggu yang paling lambat. */
let V_renderTimer = null;
function V_renderAktifJikaVehdash(){
  clearTimeout(V_renderTimer);
  V_renderTimer = setTimeout(()=>{
    const v = document.querySelector('.view.active');
    if (v && v.id === 'vehdash' && typeof renderVehDash === 'function') renderVehDash();
    else if (v && v.id === 'execview' && typeof renderExec === 'function') renderExec();
  }, 120);
}

async function V_ambilPotensi(){
  if (!V_srvAktif || !V_srvAktif()){
    V_POT.err = 'Sambungan Supabase belum aktif. Isi URL dan API key di menu Impor Data.';
    V_POT.siap = false;
    return false;
  }
  V_POT.memuat = true;
  try{
    /* PERBAIKAN: dulu agregat_potensi() di-await SENDIRIAN dulu, baru 12
       RPC lain mulai jalan setelahnya -- jadi kalau agregat_potensi()
       lambat (pernah 16 detik), 12 RPC lain ikut nunggu tanpa alasan,
       padahal semuanya independen. Sekarang ke-13 nya ditembak BERSAMAAN
       dalam SATU Promise.allSettled, sama seperti 12 yang lain. */
    const ambilAgregat = (async ()=>{
      const res = await fetch(V_sbUrl('/rest/v1/rpc/agregat_potensi'), {
        method:'POST', headers:V_sbHead(), body:'{}'
      });
      if (!res.ok){
        const t = (await res.text()).slice(0,200);
        throw new Error(res.status===404
          ? 'fungsi agregat_potensi() belum ada di basis data — jalankan supabase_potensi_pkb_berjenjang.sql lebih dulu'
          : 'HTTP '+res.status+' — '+t);
      }
      V_POT.data = await res.json();
      V_POT.siap = true; V_POT.err = '';
    })().catch(err=>{ V_POT.err = err.message || String(err); V_POT.siap = false; })
      .then(V_renderAktifJikaVehdash);

    await Promise.allSettled([
      ambilAgregat,
      V_ambilRealisasi().then(V_renderAktifJikaVehdash),
      V_ambilBulanJatuhTempo().then(V_renderAktifJikaVehdash),
      V_ambilJatuhTempoBulanan().then(V_renderAktifJikaVehdash),
      V_ambilRoda4().then(V_renderAktifJikaVehdash),
      V_ambilBBN1().then(V_renderAktifJikaVehdash),
      V_ambilTunggakanTahun().then(V_renderAktifJikaVehdash),
      V_ambilPotensiSetahunKec().then(V_renderAktifJikaVehdash),
      V_ambilPotensiPerJenisB().then(V_renderAktifJikaVehdash),
      V_ambilTunggakanJenisLive().then(V_renderAktifJikaVehdash),
      V_ambilTunggakanJenis().then(V_renderAktifJikaVehdash),
      V_ambilPotensiSetahunJenis().then(V_renderAktifJikaVehdash),
      V_ambilTunggakanKepemilikan().then(V_renderAktifJikaVehdash),
      V_ambilPotensiSetahunKepemilikan().then(V_renderAktifJikaVehdash)
    ]);
    return V_POT.siap;
  }catch(err){
    V_POT.err = err.message || String(err);
    V_POT.siap = false;
    return false;
  }finally{
    V_POT.memuat = false;
  }
}

/* ── Realisasi & Potensi Tahun Berjalan (per kecamatan) ────────────────
   Sumber: RPC realisasi_pkb_ringkas(p_tahun) — satu panggilan, per
   kecamatan + total, berisi 4 bucket:
     belum     : master kendaraan.akhir_pkb th berjalan yg BELUM bayar
                 (= Sisa; kendaraan yg sudah bayar sudah maju ke th depan)
     berjalan  : transaksi, span (tg_akhir−tg_awal)=1 th, tg_akhir th ini,
                 tgl_bayar th ini  (perpanjangan normal)
     telat     : transaksi, span >1 th s/d <10 bln, tgl_bayar th ini
     tunggakan : transaksi, span ≥10 bln, tgl_bayar th ini
     (v74: ambang diperbaiki dari 22 bln/1th10bln jadi 10 bln, lihat
     supabase_v74_fix_ambang_tunggakan.sql)
   Identitas yang dijaga:
       Potensi Tahun Berjalan (bruto) = belum + berjalan
       Sisa = belum
   Angka pkb pokok (bukan denda). */
let V_REAL = { siap:false, err:'', data:null, memuat:false };

async function V_ambilRealisasi(){
  if (!V_srvAktif || !V_srvAktif()){ V_REAL.siap = false; return false; }
  V_REAL.memuat = true;
  try{
    const res = await fetch(V_sbUrl('/rest/v1/rpc/realisasi_pkb_ringkas'), {
      method:'POST', headers:V_sbHead(), body:'{}'
    });
    if (!res.ok){
      const t = (await res.text()).slice(0,200);
      V_REAL.err = res.status===404
        ? 'fungsi realisasi_pkb_ringkas() belum ada — jalankan supabase_realisasi_cache.sql'
        : 'HTTP '+res.status+' — '+t;
      V_REAL.siap = false;
      return false;
    }
    V_REAL.data = await res.json();
    V_REAL.siap = true; V_REAL.err = '';
    return true;
  }catch(err){
    V_REAL.err = err.message || String(err);
    V_REAL.siap = false;
    return false;
  }finally{
    V_REAL.memuat = false;
  }
}

/* realisasi sesuai cakupan (kecamatan aktif atau seluruh kota).
   Sekarang {tepat_waktu,telat,tunggakan} dgn {unit,nilai} — 3 kategori
   yang menutup SEMUA pembayaran tahun ini (identitas: total = jumlah
   ketiganya). Bruto/Sisa/Realisasi Berjalan (soal kendaraan mana yg
   jatuh tempo tahun ini) tetap datang dari agregat_potensi(), beda dimensi. */
function V_realScope(){
  if (!V_REAL.siap || !V_REAL.data) return null;
  const d = V_REAL.data;
  const src = V_kecF ? (d.byKec||{})[V_kecF] : d.total;
  const g = b => ({ unit:(b&&b.unit)||0, nilai:(b&&b.pokok)||0 });
  return { tepat_waktu:g(src&&src.tepat_waktu), telat:g(src&&src.telat), tunggakan:g(src&&src.tunggakan),
            tidak_diketahui:g(src&&src.tidak_diketahui) };
}
function V_z0(){ return { unit:0, nilai:0 }; }

/* angka sesuai cakupan yang sedang dipilih */
/* ── Potensi PKB per Bulan Jatuh Tempo (dinamis per hari ini) ──────────
   Sumber: RPC potensi_per_bulan_jatuh_tempo() — mengelompokkan SEMUA
   kendaraan aktif menurut BULAN akhir_pkb-nya (apapun tahunnya, karena
   PKB berulang tahunan di bulan yang sama), lalu menjumlah pkb_pokok.
   Status daluwarsa dihitung ulang tiap panggilan berdasar tanggal HARI
   INI, jadi otomatis berubah tiap hari. Toggle "Kendaraan Potensial
   (≤5 th)" yang sudah ada dipakai ulang utk include/exclude daluwarsa. */
let V_BULAN = { siap:false, err:'', data:null, memuat:false };

async function V_ambilBulanJatuhTempo(){
  if (!V_srvAktif || !V_srvAktif()){ V_BULAN.siap = false; return false; }
  V_BULAN.memuat = true;
  try{
    const res = await fetch(V_sbUrl('/rest/v1/rpc/potensi_per_bulan_jatuh_tempo'), {
      method:'POST', headers:V_sbHead(), body:'{}'
    });
    if (!res.ok){
      const t = (await res.text()).slice(0,200);
      V_BULAN.err = res.status===404
        ? 'fungsi potensi_per_bulan_jatuh_tempo() belum ada — jalankan supabase_potensi_per_bulan_jatuh_tempo.sql'
        : 'HTTP '+res.status+' — '+t;
      V_BULAN.siap = false;
      return false;
    }
    V_BULAN.data = await res.json();
    V_BULAN.siap = true; V_BULAN.err = '';
    return true;
  }catch(err){
    V_BULAN.err = err.message || String(err);
    V_BULAN.siap = false;
    return false;
  }finally{
    V_BULAN.memuat = false;
  }
}

const V_NAMA_BULAN = ['','Januari','Februari','Maret','April','Mei','Juni',
                       'Juli','Agustus','September','Oktober','November','Desember'];

function V_bulanJatuhTempoCardHTML(){
  if (!V_BULAN.siap || !V_BULAN.data){
    return V_BULAN.err
      ? `<div class="sec"><h3>Trend Jatuh Tempo per Bulan</h3>
          <div class="notebox" style="color:var(--red)">⚠ ${V_BULAN.err}</div></div>`
      : '';
  }
  const potOnly = typeof V_potOnly !== 'undefined' && V_potOnly;
  const d = V_BULAN.data;
  const rows = (d.bulan||[]).map(b=>{
    const unit  = b.non_daluwarsa.unit  + (potOnly?0:b.daluwarsa.unit);
    const nilai = b.non_daluwarsa.potensi + (potOnly?0:b.daluwarsa.potensi);
    const bulanIni = (new Date().getMonth()+1) === b.bulan;
    return `<tr${bulanIni?' style="font-weight:700;background:var(--gold-soft,#fff3cd)"':''}>
      <td>${V_NAMA_BULAN[b.bulan]}${bulanIni?' <span style="font-weight:400;color:var(--muted)">(bulan ini)</span>':''}</td>
      <td style="text-align:right">${V_fmt(unit)}</td>
      <td style="text-align:right">${V_rpS(nilai)}</td>
    </tr>`;
  }).join('');
  const totUnit  = (d.bulan||[]).reduce((a,b)=>a+b.non_daluwarsa.unit+(potOnly?0:b.daluwarsa.unit),0);
  const totNilai = (d.bulan||[]).reduce((a,b)=>a+b.non_daluwarsa.potensi+(potOnly?0:b.daluwarsa.potensi),0);
  return `<div class="sec"><h3 style="display:flex;align-items:center;justify-content:space-between;gap:10px">
    <span>Trend Jatuh Tempo per Bulan</span>
    <button onclick="V_exportNopolGenerik({}, 'Trend_Jatuh_Tempo_per_Bulan', 'Jatuh Tempo', this)"
     style="background:#1e3a5f;color:#fff;border:none;padding:6px 14px;border-radius:6px;cursor:pointer;font-size:12.5px;font-weight:600;white-space:nowrap">
     ⬇ Export Excel</button>
   </h3>
   <div class="d">Semua kendaraan AKTIF, dikelompokkan menurut <b>bulan</b> akhir masa pajaknya
    (apapun tahunnya — PKB berulang tiap tahun di bulan yang sama). Nilai = jumlah <b>pkb_pokok</b>
    kalau seluruhnya dibayar 1x tahun ini (bukan akumulasi tunggakan bertahun-tahun). Dihitung ulang
    per hari ini (<b>${d.per_tanggal}</b>) — kendaraan yang baru masuk daluwarsa hari ini otomatis
    ikut berubah. ${potOnly
      ? 'Kendaraan daluwarsa (&gt;5 th 9 bln) DIKELUARKAN (mode Kendaraan Potensial aktif).'
      : 'Kendaraan daluwarsa (&gt;5 th 9 bln) IKUT dihitung (nonaktifkan lewat toggle "Kendaraan Potensial" bila mau dikeluarkan).'}
   </div>
   <div class="vtablewrap" style="margin-top:8px"><table class="vtable">
    <thead><tr><th>Bulan Jatuh Tempo</th><th style="text-align:right">Unit</th><th style="text-align:right">Potensi PKB</th><th></th></tr></thead>
    <tbody>${(d.bulan||[]).map(b=>{
      const unit  = b.non_daluwarsa.unit  + (potOnly?0:b.daluwarsa.unit);
      const nilai = b.non_daluwarsa.potensi + (potOnly?0:b.daluwarsa.potensi);
      const bulanIni = (new Date().getMonth()+1) === b.bulan;
      return `<tr${bulanIni?' style="font-weight:700;background:var(--gold-soft,#fff3cd)"':''}>
        <td>${V_NAMA_BULAN[b.bulan]}${bulanIni?' <span style="font-weight:400;color:var(--muted)">(bulan ini)</span>':''}</td>
        <td style="text-align:right">${V_fmt(unit)}</td>
        <td style="text-align:right">${V_rpS(nilai)}</td>
        <td style="text-align:center"><button onclick="V_exportNopolGenerik({p_bulan_jatuh_tempo:${b.bulan}}, 'Jatuh_Tempo_${V_NAMA_BULAN[b.bulan]}', '${V_NAMA_BULAN[b.bulan]}', this)"
         style="background:#eef2f7;color:#1e3a5f;border:1px solid #c9d3e0;padding:4px 10px;border-radius:5px;cursor:pointer;font-size:11.5px;font-weight:600;white-space:nowrap">⬇ Nopol</button></td>
      </tr>`;
    }).join('')}
     <tr style="font-weight:700;border-top:2px solid var(--line,#ccc)">
      <td>TOTAL (setahun)</td><td style="text-align:right">${V_fmt(totUnit)}</td><td style="text-align:right">${V_rpS(totNilai)}</td><td></td>
     </tr>
    </tbody>
   </table></div>
  </div>`;
}

/* ── Jatuh Tempo per Bulan-Tahun Spesifik (Sudah Bayar vs Nunggak) ─────
   Sumber: RPC jatuh_tempo_bulanan() — beda dari kartu di atas: di sini
   TIDAK digabung lintas tahun ("Juli 2026" ≠ "Juli 2025"), dan tiap
   bulan-tahun dipecah jadi "sudah bayar" vs "nunggak", biar bisa
   dipantau progress per periode. Dihitung langsung dari database
   (bukan data browser), jadi tidak kena bug chart lama yang bulan
   depannya selalu kosong. */
let V_JT = { siap:false, err:'', data:null, memuat:false };

async function V_ambilJatuhTempoBulanan(){
  if (!V_srvAktif || !V_srvAktif()){ V_JT.siap = false; return false; }
  V_JT.memuat = true;
  try{
    const res = await fetch(V_sbUrl('/rest/v1/rpc/jatuh_tempo_bulanan'), {
      method:'POST', headers:V_sbHead(),
      body: JSON.stringify({ p_bulan_mundur:12, p_bulan_maju:12, p_kecamatan: V_kecF||null })
    });
    if (!res.ok){
      const t = (await res.text()).slice(0,200);
      V_JT.err = res.status===404
        ? 'fungsi jatuh_tempo_bulanan() belum ada — jalankan supabase_jatuh_tempo_bulanan.sql'
        : 'HTTP '+res.status+' — '+t;
      V_JT.siap = false;
      return false;
    }
    V_JT.data = await res.json();
    V_JT.siap = true; V_JT.err = '';
    return true;
  }catch(err){
    V_JT.err = err.message || String(err);
    V_JT.siap = false;
    return false;
  }finally{
    V_JT.memuat = false;
  }
}

/* Export daftar NOPOL yang MENUNGGAK di 1 kecamatan. Sumber: RPC
   tunggakan_kecamatan_daftar(kecamatan) -- lihat file
   supabase_tunggakan_kecamatan_daftar.sql */
/* Export generik: nopol + identitas kendaraan + PKB + opsen, dipakai
   ulang di semua kartu yang belum ada tombol export-nya. Filter apa pun
   yang dikirim (kecamatan/jenis/kepemilikan/bbm/plat/gol_status/bulan)
   diteruskan langsung ke RPC export_nopol_kendaraan() -- kirim {} kalau
   mau semua data tanpa filter. Opsen pakai nilai RIIL dari transaksi
   terakhir kalau ada; kalau belum pernah bayar, pakai estimasi 66%
   (sama seperti export2 lain yang sudah ada), dan kolom "Sumber Opsen"
   nunjukin mana yang riil mana yang estimasi -- supaya nggak ketuker. */
async function V_exportNopolGenerik(filter, namaFile, sheetName, btn){
  const teksAsli = btn ? btn.textContent : '';
  if (btn){ btn.textContent = '...'; btn.disabled = true; }
  try{
    /* Ambil SEMUA baris via paging, bukan cuma 20rb pertama -- cache
       tabel (kendaraan_export_cache) sudah cepat & terindeks, jadi
       ambil per 20rb baris sampai habis itu aman & nggak berat. */
    const PER_HALAMAN = 20000;
    let rows = [];
    let offset = 0;
    while (true){
      if (btn) btn.textContent = `...(${V_fmt ? V_fmt(rows.length) : rows.length})`;
      let halaman = null;
      let percobaanTerakhir = null;
      // Retry sampai 3x per halaman -- "Failed to fetch" di tengah proses
      // panjang (bisa 15-40 panggilan) sering cuma putus sesaat, bukan
      // gagal total.
      for (let percobaan=1; percobaan<=3; percobaan++){
        try{
          const res = await fetch(V_sbUrl('/rest/v1/rpc/export_nopol_kendaraan'), {
            method:'POST', headers:V_sbHead(),
            body: JSON.stringify(Object.assign({ p_limit: PER_HALAMAN, p_offset: offset }, filter||{}))
          });
          if (!res.ok){
            const t = (await res.text()).slice(0,300);
            if (res.status===404){
              alert('Fungsi export_nopol_kendaraan() belum ada di database — jalankan dulu file supabase_export_nopol_kendaraan.sql di Supabase SQL Editor.');
              return;
            }
            throw new Error('HTTP '+res.status+' — '+t);
          }
          halaman = await res.json();
          percobaanTerakhir = null;
          break;
        }catch(err){
          percobaanTerakhir = err;
          if (percobaan < 3){
            if (btn) btn.textContent = `...ulang(${percobaan})`;
            await new Promise(r=>setTimeout(r, 1500*percobaan));
          }
        }
      }
      if (percobaanTerakhir){
        alert('Gagal ambil data nopol setelah 3x coba (offset '+offset+'): '+(percobaanTerakhir.message||percobaanTerakhir)+
              '\n\nData yang sudah terkumpul: '+rows.length+' baris. Coba export ulang, atau persempit filter (misal per kecamatan) biar lebih ringan.');
        return;
      }
      if (!halaman || !halaman.length) break;
      rows = rows.concat(halaman);
      if (halaman.length < PER_HALAMAN) break; // halaman terakhir
      offset += PER_HALAMAN;
    }
    if (!rows.length){
      alert('Tidak ada data nopol untuk filter ini.');
      return;
    }
    const dataExcel = rows.map(r=>{
      const kenaOpsen = V_kenaOpsen(r.awal_pkb ? new Date(r.awal_pkb) : null);
      const adaRiil = (r.opsen_riil_terakhir!==null && r.opsen_riil_terakhir!==undefined);
      const opsenPokok = adaRiil ? r.opsen_riil_terakhir : (kenaOpsen ? Math.round((r.pkb_setahun||0) * V_TARIF_OPSEN) : 0);
      return {
        'No Polisi': r.no_polisi,
        'Nama Pemilik': r.nama_pemilik || '-',
        'Alamat': r.alamat || '-',
        'Kecamatan': r.kecamatan || '-',
        'Kelurahan': r.kelurahan || '-',
        'Jenis Kendaraan': r.kd_jenis || '-',
        'Merek': r.merek || '-',
        'Model': r.model || '-',
        'Plat': r.kd_plat || '-',
        'Bahan Bakar': r.kd_bbm || '-',
        'Kepemilikan': r.kepemilikan || '-',
        'Akhir PKB': r.akhir_pkb || '-',
        'Status': r.gol_status || '-',
        'PKB Setahun (Rp)': r.pkb_setahun || 0,
        'Potensi Berjenjang (Rp)': r.potensi_berjenjang || 0,
        'Denda Terakhir (Rp)': r.denda_terakhir || 0,
        'Opsen (Rp)': opsenPokok,
        'Sumber Opsen': adaRiil ? 'Riil' : (kenaOpsen ? 'Estimasi 66%' : 'Tidak berlaku (tarif lama)'),
        'Transaksi Bayar Terakhir': r.transaksi_terakhir || '-'
      };
    });
    /* Excel/SheetJS nyimpen tiap sel sebagai 1 properti objek JS terpisah
       -- sheet dengan ratusan ribu baris bisa nyentuh batas "too many
       properties to enumerate" di beberapa browser. Pecah per KECAMATAN
       (lebih rapi dibanding potongan baris sembarang); kalau 1 kecamatan
       masih kegedean (>MAKS_PER_SHEET), baru itu dipecah lagi jadi
       beberapa bagian. */
    const MAKS_PER_SHEET = 50000;
    const wb = XLSX.utils.book_new();
    const lebarKolom = [{wch:12},{wch:22},{wch:28},{wch:16},{wch:16},{wch:10},{wch:14},{wch:16},{wch:8},{wch:10},{wch:12},{wch:12},{wch:12},{wch:16},{wch:18},{wch:16},{wch:14},{wch:20},{wch:14}];
    const kolomAngka = ['N','O','P','Q'];

    function tulisSheet(potongan, namaSheet){
      const ws = XLSX.utils.json_to_sheet(potongan);
      ws['!cols'] = lebarKolom;
      for (let R=1; R<=potongan.length; R++){
        kolomAngka.forEach(col=>{
          const alamat = col + (R+1);
          if (ws[alamat]) ws[alamat].z = '#,##0';
        });
      }
      XLSX.utils.book_append_sheet(wb, ws, namaSheet.slice(0,31));
    }

    /* Kelompokkan dataExcel per kecamatan (kolom 'Kecamatan' di data
       yang sudah dipetakan), jaga urutan kemunculan kecamatan pertama. */
    const grupKec = new Map();
    dataExcel.forEach(row=>{
      const kec = row['Kecamatan'] || 'Tidak diketahui';
      if (!grupKec.has(kec)) grupKec.set(kec, []);
      grupKec.get(kec).push(row);
    });

    /* v67: kalau baris terlalu banyak untuk satu workbook (memori browser), pecah jadi beberapa berkas */
    if (dataExcel.length > V_BERKAS_MAKS){
      const grupBanyak = grupKec.size <= 1 ? [[(sheetName||'Nopol'), dataExcel]] : Array.from(grupKec);
      const berkas = await V_tulisBerkasBanyak(grupBanyak, namaFile, potongan => {
        const ws = XLSX.utils.json_to_sheet(potongan);
        ws['!cols'] = lebarKolom;
        for (let R=1; R<=potongan.length; R++){ kolomAngka.forEach(col=>{ const c = ws[col+(R+1)]; if (c) c.z = '#,##0'; }); }
        return ws;
      }, { btn });
      alert('Selesai: ' + V_fmt(dataExcel.length) + ' baris ditulis ke ' + berkas.length + ' berkas (dipecah otomatis agar tidak melebihi kemampuan browser):\n' + berkas.join('\n'));
      return;
    }
    if (grupKec.size <= 1){
      // Data sudah 1 kecamatan (atau filter kecamatan tunggal) -- sheet tunggal/pecah baris biasa
      const semua = dataExcel;
      const jumlahBagian = Math.max(1, Math.ceil(semua.length / MAKS_PER_SHEET));
      for (let s=0; s<jumlahBagian; s++){
        const potongan = semua.slice(s*MAKS_PER_SHEET, (s+1)*MAKS_PER_SHEET);
        const nama = jumlahBagian>1 ? `${(sheetName||'Nopol').slice(0,25)} ${s+1}` : (sheetName||'Nopol');
        tulisSheet(potongan, nama);
      }
    } else {
      for (const [kec, baris] of grupKec){
        const jumlahBagian = Math.max(1, Math.ceil(baris.length / MAKS_PER_SHEET));
        for (let s=0; s<jumlahBagian; s++){
          const potongan = baris.slice(s*MAKS_PER_SHEET, (s+1)*MAKS_PER_SHEET);
          const nama = jumlahBagian>1 ? `${kec.slice(0,25)} ${s+1}` : kec;
          tulisSheet(potongan, nama);
        }
      }
    }
    XLSX.writeFile(wb, `${namaFile}.xlsx`);
  }catch(err){
    alert('Error: '+(err.message||err));
  }finally{
    if (btn){ btn.textContent = teksAsli; btn.disabled = false; }
  }
}

async function V_exportNopolTunggakanKec(kecamatan, btn){
  const teksAsli = btn ? btn.textContent : '';
  if (btn){ btn.textContent = '...'; btn.disabled = true; }
  try{
    /* 'kecamatan' bisa berupa satu nama (string) ATAU array 2+ nama
       (khusus baris gabungan "Tidak diketahui / Luar Samarinda") --
       RPC-nya nerima array, jadi normalisasi ke array di sini. */
    const daftarKec = Array.isArray(kecamatan) ? kecamatan : [kecamatan];
    const namaTampil = Array.isArray(kecamatan) ? kecamatan.join(' + ') : kecamatan;
    const rows = await V_ambilSemuaHalaman('tunggakan_kecamatan_daftar', { p_kecamatan: daftarKec }, btn, {
      pesan404: 'Fungsi tunggakan_kecamatan_daftar() belum ada di database — jalankan dulu file supabase_tunggakan_kecamatan_daftar.sql di Supabase SQL Editor.' });
    if (rows === null) return;
    if (!rows || !rows.length){
      alert('Tidak ada data nopol menunggak untuk '+namaTampil+'.');
      return;
    }
    const dataExcel = rows.map(r=>{
      /* PRESISI: tarif (dan opsen) ditentukan dari AWAL_PKB, bukan
         akhir_pkb -- lihat sipotda_tarif() di database (awal_pkb =
         akhir_pkb - 1 tahun). Kolom r.awal_pkb dikirim RPC (lihat
         supabase_opsen_presisi.sql); fallback ke akhir_pkb-1th kalau
         RPC lama belum diperbarui. */
      const awalPkbUtkTarif = r.awal_pkb ? new Date(r.awal_pkb)
        : (r.akhir_pkb ? new Date(new Date(r.akhir_pkb).setFullYear(new Date(r.akhir_pkb).getFullYear()-1)) : null);
      const kenaOpsen = V_kenaOpsen(awalPkbUtkTarif);
      return {
        'No Polisi': r.no_polisi,
        'Nama Pemilik': r.nama_pemilik || '-',
        'Kecamatan': r.kecamatan || '-',
        'Jenis Kendaraan': r.kd_jenis || '-',
        'Merek': r.merek || '-',
        'Model': r.model || '-',
        'Alamat': r.alamat || '-',
        'Akhir PKB': r.akhir_pkb || '-',
        'Tahun Akhir': r.thn_akhir || '-',
        'Pokok Terakhir (Rp)': r.pokok_terakhir || 0,
        'Opsen Pokok Terakhir (Rp)': kenaOpsen ? Math.round((r.pokok_terakhir||0) * V_TARIF_OPSEN) : 0,
        'Tunggakan Berjenjang (Rp)': r.tunggakan_berjenjang || 0,
        'Opsen Tunggakan Berjenjang (Rp, estimasi)': kenaOpsen ? Math.round((r.tunggakan_berjenjang||0) * V_TARIF_OPSEN) : 0,
        'Status': r.gol_status || '-'
      };
    });
    const wb = XLSX.utils.book_new();
    V_sheetTerbagi(wb, dataExcel, namaTampil, [{wch:14},{wch:22},{wch:20},{wch:14},{wch:14},{wch:16},{wch:26},{wch:14},{wch:11},{wch:18},{wch:20},{wch:20},{wch:26},{wch:12}], ['J','K','L','M']);
    const namaFile = namaTampil.replace(/[^a-zA-Z0-9]+/g,'_');
    XLSX.writeFile(wb, `Nopol_Tunggakan_${namaFile}.xlsx`);
  }catch(err){
    alert('Error: '+(err.message||err));
  }finally{
    if (btn){ btn.textContent = teksAsli; btn.disabled = false; }
  }
}

/* Export daftar NOPOL yang BELUM PERNAH BAYAR PKB sejak BBN1 di 1
   kecamatan. Sumber: RPC bbn1_belum_bayar_daftar(kecamatan) -- ini RPC
   YANG SUDAH ADA (dibuat sesi sebelumnya), tidak perlu SQL tambahan. */
async function V_exportNopolBBN1Kec(kecamatan, btn){
  const teksAsli = btn ? btn.textContent : '';
  if (btn){ btn.textContent = '...'; btn.disabled = true; }
  try{
    const rows = await V_ambilSemuaHalaman('bbn1_belum_bayar_daftar', { p_kecamatan: kecamatan }, btn, {
      pesan404: 'Fungsi bbn1_belum_bayar_daftar() belum ada di database.' });
    if (rows === null) return;
    if (!rows || !rows.length){
      alert('Tidak ada data nopol untuk '+kecamatan+'.');
      return;
    }
    const dataExcel = rows.map(r=>{
      /* PRESISI: untuk BBN1, tanggal yang relevan adalah tgl_awal_pkb
         (awal kewajiban PKB pertama), BUKAN tgl_faktur. Fallback ke
         tgl_faktur kalau RPC lama belum diperbarui (belum ada kolom
         tgl_awal_pkb). */
      const kenaOpsen = V_kenaOpsen(r.tgl_awal_pkb ? new Date(r.tgl_awal_pkb) : (r.tgl_faktur ? new Date(r.tgl_faktur) : null));
      return {
        'No Polisi': r.no_polisi,
        'Nama Pemilik': r.nama_pemilik || '-',
        'Alamat': r.alamat || '-',
        'Kecamatan': r.kecamatan || '-',
        'Kelurahan': r.kelurahan || '-',
        'Jenis Kendaraan': r.kd_jenis || '-',
        'Merek': r.merek || '-',
        'Model': r.model || '-',
        'Kategori': r.kategori || '-',
        'Tgl BBN1 (sekaligus bayar PKB pertama)': r.tgl_faktur || r.tgl_awal_pkb || '-',
        'Keterangan': 'Belum pernah bayar PKB lagi sejak BBN1 di atas',
        'PKB Pokok (Rp)': r.pkb_pokok_saat_bbn1 || 0,
        'Opsen PKB (Rp)': kenaOpsen ? Math.round((r.pkb_pokok_saat_bbn1||0) * V_TARIF_OPSEN) : 0,
        'BEA BBN1 Pokok (Rp)': r.bea_bbn1_pokok || 0,
        'Opsen BBN1 (Rp)': kenaOpsen ? Math.round((r.bea_bbn1_pokok||0) * V_TARIF_OPSEN) : 0
      };
    });
    const wb = XLSX.utils.book_new();
    V_sheetTerbagi(wb, dataExcel, kecamatan, [{wch:14},{wch:22},{wch:26},{wch:16},{wch:18},{wch:12},{wch:14},{wch:14},{wch:10},{wch:12},{wch:34},{wch:14},{wch:18},{wch:16},{wch:18}], ['L','M','N','O']);
    const namaFile = kecamatan.replace(/[^a-zA-Z0-9]+/g,'_');
    XLSX.writeFile(wb, `Nopol_BBN1_BelumBayar_${namaFile}.xlsx`);
  }catch(err){
    alert('Error: '+(err.message||err));
  }finally{
    if (btn){ btn.textContent = teksAsli; btn.disabled = false; }
  }
}


/* Export daftar NOPOL satu-satu untuk 1 bulan-tahun jatuh tempo spesifik
   (Sudah Bayar walau bayarnya bulan lain + Belum Bayar/nunggak).
   Sumber: RPC jatuh_tempo_bulanan_detail(tahun, bulan, kecamatan) --
   lihat file supabase_jatuh_tempo_bulanan_detail.sql */
async function V_exportNopolBulan(tahun, bulan, btn){
  const teksAsli = btn ? btn.textContent : '';
  if (btn){ btn.textContent = '...'; btn.disabled = true; }
  try{
    const res = await fetch(V_sbUrl('/rest/v1/rpc/jatuh_tempo_bulanan_detail'), {
      method:'POST', headers:V_sbHead(),
      body: JSON.stringify({ p_tahun:tahun, p_bulan:bulan, p_kecamatan: V_kecF||null })
    });
    if (!res.ok){
      const t = (await res.text()).slice(0,300);
      alert(res.status===404
        ? 'Fungsi jatuh_tempo_bulanan_detail() belum ada di database — jalankan dulu file supabase_jatuh_tempo_bulanan_detail.sql di Supabase SQL Editor.'
        : 'Gagal ambil data nopol: HTTP '+res.status+' — '+t);
      return;
    }
    const rows = await res.json();
    if (!rows || !rows.length){
      alert('Tidak ada data nopol untuk '+V_NAMA_BULAN[bulan]+' '+tahun+'.');
      return;
    }
    const dataExcel = rows.map(r=>{
      const opsenRiil = (r.opsen_pkb_riil!==null && r.opsen_pkb_riil!==undefined);
      const kenaOpsen = V_kenaOpsen(new Date(tahun, bulan-1, 1));
      let opsenNilai, sumberOpsen;
      if (opsenRiil){
        opsenNilai = r.opsen_pkb_riil; sumberOpsen = 'Data Riil';
      } else if (kenaOpsen){
        opsenNilai = Math.round((r.pkb_pokok||0) * V_TARIF_OPSEN); sumberOpsen = 'Estimasi 66%';
      } else {
        opsenNilai = 0; sumberOpsen = 'Tidak Berlaku (Tarif Lama)';
      }
      return {
        'No Polisi': r.no_polisi,
        'Kecamatan': r.kecamatan || '-',
        'Status': r.status,
        'Nilai Pokok (Rp)': r.pkb_pokok || 0,
        'Opsen PKB (Rp)': opsenNilai,
        'Sumber Opsen': sumberOpsen,
        'Tanggal Bayar': r.tgl_bayar || '-',
        'Akhir PKB Terbaru': r.akhir_pkb_terbaru || '-'
      };
    });
    const ws = XLSX.utils.json_to_sheet(dataExcel);
    ws['!cols'] = [{wch:14},{wch:20},{wch:13},{wch:16},{wch:16},{wch:14},{wch:14},{wch:16}];
    const range = XLSX.utils.decode_range(ws['!ref']);
    for (let R=1; R<=range.e.r; R++){ ['D','E'].forEach(col=>{ const c=ws[col+(R+1)]; if(c) c.z='#,##0'; }); }

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, (V_NAMA_BULAN[bulan]+' '+tahun).slice(0,31));
    const cakupan = (V_kecF||'Seluruh_Samarinda').replace(/[^a-zA-Z0-9]+/g,'_');
    XLSX.writeFile(wb, `Nopol_JatuhTempo_${V_NAMA_BULAN[bulan]}_${tahun}_${cakupan}.xlsx`);
  }catch(err){
    alert('Error: '+(err.message||err));
  }finally{
    if (btn){ btn.textContent = teksAsli; btn.disabled = false; }
  }
}

function V_exportJatuhTempoBulananExcel(){
  if (!V_JT.siap || !V_JT.data || !(V_JT.data.data||[]).length){
    alert('Data belum siap / kosong — tunggu data selesai dimuat lalu coba lagi.');
    return;
  }
  const d = V_JT.data;
  const bulanIniIdx = (()=>{ const b=new Date(d.bulan_ini); return b.getFullYear()*12+b.getMonth(); })();
  const dataExcel = (d.data||[]).map(r=>{
    const idx = r.tahun*12 + (r.bulan-1);
    const status = idx < bulanIniIdx ? 'Lewat (menunggak)' : idx === bulanIniIdx ? 'Bulan Ini' : 'Akan Datang';
    const totUnit = r.bayar.unit + r.nunggak.unit;
    const pctBayar = totUnit>0 ? Math.round(r.bayar.unit/totUnit*1000)/10 : 0;
    const kenaOpsen = V_kenaOpsen(new Date(r.tahun, r.bulan-1, 1));
    return {
      'Bulan': V_NAMA_BULAN[r.bulan],
      'Tahun': r.tahun,
      'Bulan-Tahun': `${V_NAMA_BULAN[r.bulan]} ${r.tahun}`,
      'Sudah Bayar (Unit)': r.bayar.unit,
      'Sudah Bayar (Rp)': r.bayar.pokok,
      'Opsen Sudah Bayar (Rp)': kenaOpsen ? Math.round(r.bayar.pokok * V_TARIF_OPSEN) : 0,
      'Belum Bayar / Nunggak (Unit)': r.nunggak.unit,
      'Belum Bayar / Nunggak (Rp)': r.nunggak.pokok,
      'Opsen Belum Bayar (Rp)': kenaOpsen ? Math.round(r.nunggak.pokok * V_TARIF_OPSEN) : 0,
      '% Bayar': pctBayar,
      'Status': status,
      'Berlaku Opsen?': kenaOpsen ? 'Ya (tarif baru)' : 'Tidak (tarif lama, sebelum 5 Jan 2025)'
    };
  });

  const ws = XLSX.utils.json_to_sheet(dataExcel);
  ws['!cols'] = [{wch:12},{wch:8},{wch:16},{wch:16},{wch:16},{wch:20},{wch:20},{wch:20},{wch:20},{wch:9},{wch:16},{wch:26}];
  const range = XLSX.utils.decode_range(ws['!ref']);
  for (let R=1; R<=range.e.r; R++){
    ['E','F','H','I'].forEach(col=>{ const c=ws[col+(R+1)]; if(c) c.z='#,##0'; });
    const h=ws['J'+(R+1)]; if(h) h.z='0.0"%"';
  }

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Jatuh Tempo Bulanan');
  const cakupan = (V_kecF||'Seluruh Samarinda').replace(/[^a-zA-Z0-9]+/g,'_');
  const tgl = new Date().toISOString().slice(0,10);
  XLSX.writeFile(wb, `Jatuh_Tempo_Bulanan_${cakupan}_${tgl}.xlsx`);
}

function V_jatuhTempoBulananCardHTML(){
  if (!V_JT.siap || !V_JT.data){
    return V_JT.err
      ? `<div class="sec"><h3>Jatuh Tempo per Bulan-Tahun (Sudah Bayar vs Nunggak)</h3>
          <div class="notebox" style="color:var(--red)">⚠ ${V_JT.err}</div></div>`
      : '';
  }
  const d = V_JT.data;
  const bulanIniIdx = (()=>{ const b=new Date(d.bulan_ini); return b.getFullYear()*12+b.getMonth(); })();
  const rows = (d.data||[]).map(r=>{
    const idx = r.tahun*12 + (r.bulan-1);
    const status = idx < bulanIniIdx ? 'lewat' : idx === bulanIniIdx ? 'ini' : 'depan';
    const totUnit = r.bayar.unit + r.nunggak.unit;
    const persenBayar = totUnit>0 ? V_p1(r.bayar.unit/totUnit*100) : '-';
    const rowStyle = status==='ini' ? 'font-weight:700;background:var(--gold-soft,#fff3cd)' : '';
    const labelStatus = status==='lewat'
      ? '<span style="color:var(--red)">⚠ lewat</span>'
      : status==='ini' ? '<span style="color:var(--blue,#2563EB)">● bulan ini</span>'
      : '<span style="color:var(--muted)">akan datang</span>';
    return `<tr style="${rowStyle}">
      <td>${V_NAMA_BULAN[r.bulan]} ${r.tahun}</td>
      <td style="text-align:right">${V_fmt(r.bayar.unit)}<br><span style="font-size:11px;color:var(--muted)">${V_rpS(r.bayar.pokok)}</span></td>
      <td style="text-align:right">${V_fmt(r.nunggak.unit)}<br><span style="font-size:11px;color:var(--muted)">${V_rpS(r.nunggak.pokok)}</span></td>
      <td style="text-align:right">${persenBayar}%</td>
      <td>${labelStatus}</td>
      <td style="text-align:center">
       <button onclick="V_exportNopolBulan(${r.tahun},${r.bulan},this)"
        style="background:#eef2f7;color:#1e3a5f;border:1px solid #c9d3e0;padding:4px 10px;border-radius:5px;cursor:pointer;font-size:11.5px;font-weight:600;white-space:nowrap">
        ⬇ Nopol</button>
      </td>
     </tr>`;
  }).join('');
  return `<div class="sec"><h3 style="display:flex;align-items:center;justify-content:space-between;gap:10px">
     <span>Jatuh Tempo per Bulan-Tahun (Sudah Bayar vs Nunggak)</span>
     <button onclick="V_exportJatuhTempoBulananExcel()"
      style="background:#1e3a5f;color:#fff;border:none;padding:6px 14px;border-radius:6px;cursor:pointer;font-size:12.5px;font-weight:600;white-space:nowrap">
      ⬇ Export Excel</button>
    </h3>
   <div class="d">Cakupan <b>${V_kecF||'Seluruh Samarinda'}</b>. Beda dari kartu di atas: di sini tiap
    bulan-tahun DIHITUNG TERPISAH (Juli 2026 ≠ Juli 2025), supaya bisa dipantau progress penagihan
    per periode. <b>Sudah Bayar</b> = transaksi yang awal_pkb-nya jatuh di bulan itu. <b>Belum Bayar</b>
    = kendaraan di master yang akhir_pkb-nya masih di bulan itu. Untuk bulan yang SUDAH LEWAT, ini
    berarti menunggak; untuk bulan yang MASIH AKAN DATANG, ini wajar (belum waktunya bayar) — lihat
    kolom Status. Dihitung ulang per hari ini (<b>${d.per_tanggal}</b>).</div>
   <div class="vtablewrap" style="margin-top:8px;max-height:480px"><table class="vtable">
    <thead><tr><th>Bulan-Tahun</th><th style="text-align:right">Sudah Bayar</th>
     <th style="text-align:right">Belum Bayar</th><th style="text-align:right">% Bayar</th><th>Status</th>
     <th style="text-align:center">Daftar Nopol</th></tr></thead>
    <tbody>${rows}</tbody>
   </table></div>
  </div>`;
}

/* ── Sebaran Kendaraan Roda 4 per Kecamatan ─────────────────────────────
   RPC roda4_per_kecamatan() -- semua jenis KECUALI 'R' (Sepeda Motor),
   diurutkan dari kecamatan dgn jumlah roda-4 terbanyak. */
let V_R4 = { siap:false, err:'', data:null, memuat:false };

async function V_ambilRoda4(){
  if (!V_srvAktif || !V_srvAktif()){ V_R4.siap = false; return false; }
  V_R4.memuat = true;
  try{
    const res = await fetch(V_sbUrl('/rest/v1/rpc/roda4_per_kecamatan'), {
      method:'POST', headers:V_sbHead(), body:'{}'
    });
    if (!res.ok){
      const t = (await res.text()).slice(0,200);
      V_R4.err = res.status===404
        ? 'fungsi roda4_per_kecamatan() belum ada — jalankan supabase_roda4_per_kecamatan.sql'
        : 'HTTP '+res.status+' — '+t;
      V_R4.siap = false;
      return false;
    }
    V_R4.data = await res.json();
    V_R4.siap = true; V_R4.err = '';
    return true;
  }catch(err){
    V_R4.err = err.message || String(err);
    V_R4.siap = false;
    return false;
  }finally{
    V_R4.memuat = false;
  }
}

const V_JENLAB4 = {C:'Minibus/MPV', F:'Pickup Ringan', G:'Truk', B:'Jeep/SUV', A:'Sedan', D:'Mikrobus', E:'Bus', Lainnya:'Lainnya', 'Tidak diketahui':'Tidak diketahui'};

function V_roda4CardHTML(){
  if (!V_R4.siap || !V_R4.data){
    return V_R4.err
      ? `<div class="sec"><h3>Sebaran Kendaraan Roda 4 per Kecamatan</h3>
          <div class="notebox" style="color:var(--red)">⚠ ${V_R4.err}</div></div>`
      : '';
  }
  const rows = (V_R4.data.per_kecamatan||[]);
  const maxTotal = rows.length ? rows[0].total : 1;
  const rowsHTML = rows.map((r,i)=>{
    const jenisStr = Object.entries(r.jenis||{}).sort((a,b)=>b[1]-a[1])
      .map(([j,n])=>`${V_JENLAB4[j]||j} ${V_fmt(n)}`).join(' · ');
    const pct = maxTotal>0 ? (r.total/maxTotal*100) : 0;
    return `<tr>
      <td>${i+1}. ${r.kecamatan}</td>
      <td style="text-align:right;font-weight:700">${V_fmt(r.total)}</td>
      <td><div style="background:var(--line,#eee);border-radius:4px;overflow:hidden;height:8px">
        <div style="background:#2563EB;width:${pct}%;height:100%"></div></div></td>
      <td style="font-size:11px;color:var(--muted)">${jenisStr}</td>
     </tr>`;
  }).join('');
  const totalSemua = rows.reduce((a,r)=>a+r.total,0);
  return `<div class="sec"><h3>Sebaran Kendaraan Roda 4 per Kecamatan
   <button onclick="V_exportNopolGenerik({}, 'Roda4_per_Kecamatan', 'Roda 4', this)"
    style="float:right;font-size:10px;font-weight:700;padding:4px 10px;border-radius:6px;border:1px solid var(--ink);background:#fff;cursor:pointer">⬇ Export Excel</button></h3>
   <div class="d">Semua jenis kendaraan KECUALI Sepeda Motor (Minibus/MPV, Pickup, Truk, Jeep/SUV,
    Sedan, Mikrobus, Bus, dst), diurutkan dari kecamatan dengan jumlah terbanyak. Total roda 4 se-Samarinda:
    <b>${V_fmt(totalSemua)}</b> unit.
    <br><span style="color:var(--muted);font-size:10.5px">💡 Export di atas berisi SEMUA jenis kendaraan (termasuk roda 2) — filter kolom "Jenis Kendaraan" di Excel kalau cuma butuh roda 4.</span></div>
   <div class="vtablewrap" style="margin-top:8px;max-height:480px"><table class="vtable">
    <thead><tr><th>Kecamatan</th><th style="text-align:right">Unit</th><th style="width:120px"></th><th>Rincian Jenis</th></tr></thead>
    <tbody>${rowsHTML}</tbody>
   </table></div>
  </div>`;
}

/* ── Kendaraan Belum Pernah Bayar PKB Sejak BBN1 ────────────────────────
   RPC bbn1_belum_bayar_ringkas() -- LIVE: begitu ada transaksi masuk utk
   nopol itu di transaksi_pkb, otomatis hilang dari daftar ini (dihitung
   ulang tiap panggilan, bukan disimpan/dihapus manual). */
let V_BBN1 = { siap:false, err:'', data:null, memuat:false };

async function V_ambilBBN1(){
  if (!V_srvAktif || !V_srvAktif()){ V_BBN1.siap = false; return false; }
  V_BBN1.memuat = true;
  try{
    const res = await fetch(V_sbUrl('/rest/v1/rpc/bbn1_belum_bayar_ringkas'), {
      method:'POST', headers:V_sbHead(), body:'{}'
    });
    if (!res.ok){
      const t = (await res.text()).slice(0,200);
      V_BBN1.err = res.status===404
        ? 'fungsi bbn1_belum_bayar_ringkas() belum ada — jalankan supabase_bbn1_belum_bayar.sql'
        : 'HTTP '+res.status+' — '+t;
      V_BBN1.siap = false;
      return false;
    }
    V_BBN1.data = await res.json();
    V_BBN1.siap = true; V_BBN1.err = '';
    return true;
  }catch(err){
    V_BBN1.err = err.message || String(err);
    V_BBN1.siap = false;
    return false;
  }finally{
    V_BBN1.memuat = false;
  }
}

function V_bbn1CardHTML(){
  if (!V_BBN1.siap || !V_BBN1.data){
    return V_BBN1.err
      ? `<div class="sec"><h3>Kendaraan Belum Pernah Bayar PKB Sejak BBN1</h3>
          <div class="notebox" style="color:var(--red)">⚠ ${V_BBN1.err}</div></div>`
      : '';
  }
  const d = V_BBN1.data;
  const kat = d.per_kategori || {};
  const kec = Object.entries(d.per_kecamatan||{}).sort((a,b)=>b[1].unit-a[1].unit);
  const rowsHTML = kec.map(([nm,v],i)=>`<tr>
      <td>${i+1}. ${nm}</td>
      <td style="text-align:right">${V_fmt(v.unit)}</td>
      <td style="text-align:right">${V_rpS(v.potensi)}</td>
      <td style="text-align:center">${
        (nm === 'Tidak diketahui' || nm === 'Luar Samarinda') ? '-' :
        `<button onclick="V_exportNopolBBN1Kec('${nm.replace(/'/g,"\\'")}',this)"
          style="background:#eef2f7;color:#1e3a5f;border:1px solid #c9d3e0;padding:4px 10px;border-radius:5px;cursor:pointer;font-size:11.5px;font-weight:600;white-space:nowrap">
          ⬇ Nopol</button>`
      }</td>
     </tr>`).join('');
  return `<div class="sec"><h3>Kendaraan Belum Pernah Bayar PKB Sejak BBN1</h3>
   <div class="d">Kendaraan yang TIDAK PERNAH membayar PKB satu kali pun sejak pendaftaran awal (BBN1).
    <span style="color:var(--green,#0B9160)">🟢 live</span> — begitu salah satu nopol ini bayar
    (muncul di transaksi_pkb), otomatis hilang dari daftar ini di pembukaan berikutnya, tanpa perlu
    dihapus manual.</div>
   <div class="kpis">
    ${V_kpi(V_fmt(d.total.unit),'Total Belum Pernah Bayar','dari 55.091 data BBN1 awal','r')}
    ${V_kpi(V_rpS(d.total.potensi),'Potensi PKB (Berjenjang s.d. Hari Ini)','tarif 0,8%/0,5%, dihitung dari BBN1 sampai hari ini','a')}
    ${V_kpi(V_rpS(d.total.bea_bbn1_pokok),'Potensi BBN1 Pokok','nilai BBN1 awal (histori, bukan piutang aktif)','')}
    ${V_kpi(V_fmt((kat['Roda 2']&&kat['Roda 2'].unit)||0)+' / '+V_fmt((kat['Roda 4']&&kat['Roda 4'].unit)||0),'Roda 2 / Roda 4','pembagian kategori','g')}
   </div>
   <div class="vtablewrap" style="margin-top:8px;max-height:400px"><table class="vtable">
    <thead><tr><th>Kecamatan</th><th style="text-align:right">Unit</th><th style="text-align:right">Potensi PKB</th><th>Nopol</th></tr></thead>
    <tbody>${rowsHTML}</tbody>
   </table></div>
   <div style="font-size:10.5px;color:var(--muted);margin-top:7px">💡 Klik <b>⬇ Nopol</b> di tiap baris untuk export daftar nopol yang belum pernah bayar di kecamatan itu ke Excel.</div>
   ${V_bbn1TahunKecTableHTML(d)}
  </div>`;
}

function V_bbn1TahunKecTableHTML(d){
  if (!d.per_tahun_kecamatan || !d.thn_min) return '';
  const thnMin = d.thn_min, thnMax = d.thn_max;
  const years = []; for (let y=thnMin; y<=thnMax; y++) years.push(y);
  const labelSebelum = 'sebelum_'+thnMin;
  const perKec = d.per_tahun_kecamatan || {};
  const kecList = (typeof V_KECALL !== 'undefined' ? V_KECALL : Object.keys(perKec));

  const rows = kecList.map(k=>{
    const m = perKec[k] || {};
    const sebelum = m[labelSebelum] || {unit:0, potensi:0};
    const tdk = m['tidak_diketahui'] || {unit:0, potensi:0};
    const perTahun = years.map(y => m[String(y)] || {unit:0, potensi:0});
    const totalUnit = sebelum.unit + tdk.unit + perTahun.reduce((a,x)=>a+x.unit,0);
    const totalRp   = sebelum.potensi + tdk.potensi + perTahun.reduce((a,x)=>a+x.potensi,0);
    return { k, sebelum, tdk, perTahun, totalUnit, totalRp };
  }).filter(r=>r.totalUnit>0).sort((a,b)=>b.totalUnit-a.totalUnit);

  const totalPerTahunKota = years.map((y,i)=>rows.reduce((a,r)=>a+r.perTahun[i].unit,0));
  const totalSebelumKota  = rows.reduce((a,r)=>a+r.sebelum.unit,0);
  const totalTdkKota      = rows.reduce((a,r)=>a+r.tdk.unit,0);
  const totalSemuaKota    = totalSebelumKota + totalTdkKota + totalPerTahunKota.reduce((a,v)=>a+v,0);

  const thHead = `<th style="text-align:right">&lt; ${thnMin}</th>` +
    years.map(y=>`<th style="text-align:right">${y}</th>`).join('') +
    `<th style="text-align:right">Tdk diketahui</th><th style="text-align:right">Total</th>`;

  const rowsHTML = rows.map((r,i)=>`<tr>
      <td>${i+1}. ${r.k}</td>
      <td style="text-align:right;color:var(--muted)">${V_fmt(r.sebelum.unit)}u<br><span style="font-size:10px">${V_rpS(r.sebelum.potensi)}</span></td>
      ${r.perTahun.map(x=>`<td style="text-align:right">${V_fmt(x.unit)}u<br><span style="font-size:10px;color:var(--muted)">${V_rpS(x.potensi)}</span></td>`).join('')}
      <td style="text-align:right;color:var(--muted)">${V_fmt(r.tdk.unit)}u</td>
      <td style="text-align:right;font-weight:700">${V_fmt(r.totalUnit)}u<br><span style="font-size:10px;color:var(--muted)">${V_rpS(r.totalRp)}</span></td>
     </tr>`).join('');

  return `<div style="margin-top:14px">
   <div style="font-size:10px;font-weight:800;color:var(--muted);text-transform:uppercase;margin-bottom:7px">Belum Pernah Bayar Sejak BBN1 — per Kecamatan × Tahun BBN1</div>
   <div class="d" style="margin-top:0">Dikelompokkan menurut <b>tahun BBN1 (tgl_awal_pkb)</b> — pendaftaran pertama kendaraan itu. "2021" berarti kendaraan
    yang pertama kali didaftarkan (BBN1) tahun 2021 dan sampai sekarang belum pernah sekalipun bayar PKB.
    <span style="color:var(--green,#0B9160)">🟢 live</span> — begitu salah satu nopol ini akhirnya bayar, otomatis hilang dari
    bucket tahunnya di pembukaan berikutnya.</div>
   <div class="vtablewrap" style="margin-top:8px;max-height:480px"><table class="vtable">
    <thead><tr><th>Kecamatan</th>${thHead}</tr></thead>
    <tbody>${rowsHTML}</tbody>
    <tfoot><tr style="font-weight:700;border-top:2px solid var(--line,#ccc)">
      <td>Total Kota</td>
      <td style="text-align:right">${V_fmt(totalSebelumKota)}u</td>
      ${totalPerTahunKota.map(v=>`<td style="text-align:right">${V_fmt(v)}u</td>`).join('')}
      <td style="text-align:right">${V_fmt(totalTdkKota)}u</td>
      <td style="text-align:right">${V_fmt(totalSemuaKota)}u</td>
    </tr></tfoot>
   </table></div>
  </div>`;
}

/* ── Tunggakan per Kecamatan — 5 Tahun Terakhir (live) ──────────────────
   RPC tunggakan_per_tahun_kecamatan() -- dipecah per tahun AKHIR PKB
   (akhir_pkb) terakhir kalinya kendaraan itu berlaku, bukan snapshot HTML.
   Lihat supabase_tunggakan_potensi_kecamatan.sql. */
let V_TGTH = { siap:false, err:'', data:null, memuat:false };

async function V_ambilTunggakanTahun(){
  if (!V_srvAktif || !V_srvAktif()){ V_TGTH.siap = false; return false; }
  V_TGTH.memuat = true;
  try{
    const res = await fetch(V_sbUrl('/rest/v1/rpc/tunggakan_per_tahun_kecamatan'), {
      method:'POST', headers:V_sbHead(), body:'{}'
    });
    if (!res.ok){
      const t = (await res.text()).slice(0,200);
      V_TGTH.err = res.status===404
        ? 'fungsi tunggakan_per_tahun_kecamatan() belum ada — jalankan supabase_tunggakan_potensi_kecamatan.sql'
        : 'HTTP '+res.status+' — '+t;
      V_TGTH.siap = false;
      return false;
    }
    V_TGTH.data = await res.json();
    V_TGTH.siap = true; V_TGTH.err = '';
    return true;
  }catch(err){
    V_TGTH.err = err.message || String(err);
    V_TGTH.siap = false;
    return false;
  }finally{
    V_TGTH.memuat = false;
  }
}

function V_tunggakanTahunCardHTML(){
  if (!V_TGTH.siap || !V_TGTH.data){
    return V_TGTH.err
      ? `<div class="sec"><h3>Tunggakan per Kecamatan — 5 Tahun Terakhir</h3>
          <div class="notebox" style="color:var(--red)">⚠ ${V_TGTH.err}</div></div>`
      : '';
  }
  const d = V_TGTH.data;
  const thnMin = d.thn_min, thnMax = d.thn_max;
  const years = []; for (let y=thnMin; y<=thnMax; y++) years.push(y);
  const labelSebelum = 'sebelum_'+thnMin;
  const perKec = (typeof V_gabKecMapYears==='function') ? V_gabKecMapYears(d.per_kecamatan||{}) : (d.per_kecamatan||{});
  const kecList = (typeof V_kecDisplayList === 'function' ? V_kecDisplayList() : Object.keys(perKec));

  const rows = kecList.map(k=>{
    const m = perKec[k] || {};
    const sebelum = m[labelSebelum] || {unit:0, rp:0};
    const perTahun = years.map(y => m[String(y)] || {unit:0, rp:0});
    const totalRp = sebelum.rp + perTahun.reduce((a,x)=>a+x.rp,0);
    const totalUnit = sebelum.unit + perTahun.reduce((a,x)=>a+x.unit,0);
    return { k, sebelum, perTahun, totalRp, totalUnit };
  }).filter(r=>r.totalUnit>0).sort((a,b)=>b.totalRp-a.totalRp);

  const totalPerTahunKota = years.map((y,i)=>rows.reduce((a,r)=>a+r.perTahun[i].rp,0));
  const totalSebelumKota  = rows.reduce((a,r)=>a+r.sebelum.rp,0);
  const totalSemuaKota    = totalSebelumKota + totalPerTahunKota.reduce((a,v)=>a+v,0);

  const thHead = `<th style="text-align:right">&lt; ${thnMin}</th>` +
    years.map(y=>`<th style="text-align:right">${y}</th>`).join('') +
    `<th style="text-align:right">Total</th><th>Nopol</th>`;

  const rowsHTML = rows.map((r,i)=>`<tr>
      <td>${i+1}. ${r.k}</td>
      <td style="text-align:right;color:var(--muted)">${V_rpS(r.sebelum.rp)}<br><span style="font-size:10px">${V_fmt(r.sebelum.unit)}u</span></td>
      ${r.perTahun.map(x=>`<td style="text-align:right">${V_rpS(x.rp)}<br><span style="font-size:10px;color:var(--muted)">${V_fmt(x.unit)}u</span></td>`).join('')}
      <td style="text-align:right;font-weight:700">${V_rpS(r.totalRp)}<br><span style="font-size:10px;color:var(--muted)">${V_fmt(r.totalUnit)}u</span></td>
      <td style="text-align:center">${
        r.k === (typeof V_KEC_GAB_LABEL!=='undefined'?V_KEC_GAB_LABEL:'')
        ? `<button onclick="V_exportNopolTunggakanKec(['Tidak diketahui','Luar Samarinda'],this)"
            style="background:#eef2f7;color:#1e3a5f;border:1px solid #c9d3e0;padding:4px 10px;border-radius:5px;cursor:pointer;font-size:11.5px;font-weight:600;white-space:nowrap">
            ⬇ Nopol</button>`
        : `<button onclick="V_exportNopolTunggakanKec('${r.k.replace(/'/g,"\\'")}',this)"
          style="background:#eef2f7;color:#1e3a5f;border:1px solid #c9d3e0;padding:4px 10px;border-radius:5px;cursor:pointer;font-size:11.5px;font-weight:600;white-space:nowrap">
          ⬇ Nopol</button>`
      }</td>
     </tr>`).join('');

  return `<div class="sec"><h3>Tunggakan per Kecamatan — 5 Tahun Terakhir</h3>
   <div class="d">Dipecah menurut <b>tahun akhir masa pajak (akhir_pkb)</b> terakhir kalinya kendaraan itu berlaku —
    "Tunggakan ${thnMax}" berarti kendaraan yang masa pajaknya berakhir tahun ${thnMax} dan belum diperpanjang sampai
    sekarang. Nilai = <b>pokok akumulasi berjenjang</b> (tidak termasuk denda) — kalau nunggak 3 tahun, dihitung ~3×
    pokok tahunan (tarif lama/baru dipisah sesuai tahunnya, dibatasi 5 tahun), sama seperti sistem PKB Berjenjang yang
    dipakai KPI di atas — bukan cuma nilai 1 tahun terakhir. Mencakup seluruh kendaraan yang telat bayar mulai dari
    1 hari. <span style="color:var(--green,#0B9160)">🟢 live</span> — begitu
    kendaraannya membayar, otomatis hilang dari bucket tahun ini di pembukaan berikutnya, bukan angka yang dibekukan
    di berkas ini.</div>
   <div class="vtablewrap" style="margin-top:8px;max-height:520px"><table class="vtable">
    <thead><tr><th>Kecamatan</th>${thHead}</tr></thead>
    <tbody>${rowsHTML}</tbody>
    <tfoot><tr style="font-weight:700;border-top:2px solid var(--line,#ccc)">
      <td>Total Kota</td>
      <td style="text-align:right">${V_rpS(totalSebelumKota)}</td>
      ${totalPerTahunKota.map(v=>`<td style="text-align:right">${V_rpS(v)}</td>`).join('')}
      <td style="text-align:right">${V_rpS(totalSemuaKota)}</td>
      <td></td>
    </tr></tfoot>
   </table></div>
   <div style="font-size:10.5px;color:var(--muted);margin-top:7px">💡 KPI <b>Total Tunggakan PKB</b> di bagian atas dashboard sekarang mengambil angka dari sumber yang sama persis
    dengan tabel ini (live, bukan materialized view) — jadi otomatis rekonsil. Total Kota di tabel ini mencakup
    <b>seluruh riwayat</b> (termasuk bucket "&lt; ${thnMin}"), sedangkan saat toggle di atas ada di
    <b>"⭐ Kendaraan Potensial"</b>, KPI di atas membuang kendaraan daluwarsa (&gt;5 th 9 bln) dari totalnya — jadi
    kalau toggle itu aktif, KPI akan sedikit lebih kecil dari Total Kota di sini (memang disengaja, bukan salah hitung).
    Klik <b>⬇ Nopol</b> di tiap baris untuk export daftar nopol yang menunggak di kecamatan itu ke Excel (baris
    "Tidak diketahui / Luar Samarinda" tidak bisa di-export gabungan — filter dari dropdown kecamatan di atas untuk
    lihat masing-masing).</div>
  </div>`;
}

/* ── Potensi PKB Setahun per Kecamatan (live) ────────────────────────────
   RPC potensi_setahun_kecamatan() -- pokok PKB kalau SELURUH kendaraan
   terdaftar di kecamatan itu bayar untuk masa pajak 1 tahun (tahun
   berjalan) saja, tarif yang berlaku SEKARANG (bukan tarif lama yang
   melekat di transaksi terakhir). Dua varian dikembalikan sekaligus
   (semua / potensial) -- dipilih sesuai toggle "Semua Data / ⭐ Kendaraan
   Potensial" yang sudah ada di dashboard, jadi tidak perlu toggle baru. */
let V_POTKEC = { siap:false, err:'', data:null, memuat:false };

async function V_ambilPotensiSetahunKec(){
  if (!V_srvAktif || !V_srvAktif()){ V_POTKEC.siap = false; return false; }
  V_POTKEC.memuat = true;
  try{
    const res = await fetch(V_sbUrl('/rest/v1/rpc/potensi_setahun_kecamatan'), {
      method:'POST', headers:V_sbHead(), body:'{}'
    });
    if (!res.ok){
      const t = (await res.text()).slice(0,200);
      V_POTKEC.err = res.status===404
        ? 'fungsi potensi_setahun_kecamatan() belum ada — jalankan supabase_tunggakan_potensi_kecamatan.sql'
        : 'HTTP '+res.status+' — '+t;
      V_POTKEC.siap = false;
      return false;
    }
    V_POTKEC.data = await res.json();
    V_POTKEC.siap = true; V_POTKEC.err = '';
    return true;
  }catch(err){
    V_POTKEC.err = err.message || String(err);
    V_POTKEC.siap = false;
    return false;
  }finally{
    V_POTKEC.memuat = false;
  }
}

function V_potensiSetahunKecCardHTML(){
  if (!V_POTKEC.siap || !V_POTKEC.data){
    return V_POTKEC.err
      ? `<div class="sec"><h3>Potensi PKB Setahun per Kecamatan</h3>
          <div class="notebox" style="color:var(--red)">⚠ ${V_POTKEC.err}</div></div>`
      : '';
  }
  const d = V_POTKEC.data;
  const potOnly = typeof V_potOnly !== 'undefined' && V_potOnly;
  const mode = potOnly ? 'potensial' : 'semua';
  const perKec = (typeof V_gabKecMapModed==='function') ? V_gabKecMapModed(d.per_kecamatan||{}) : (d.per_kecamatan||{});
  const kecList = (typeof V_kecDisplayList === 'function' ? V_kecDisplayList() : Object.keys(perKec));

  const rows = kecList.map(k=>{
    const v = (perKec[k] && perKec[k][mode]) || {unit:0, rp:0};
    return { k, unit:v.unit, rp:v.rp };
  }).filter(r=>r.unit>0).sort((a,b)=>b.rp-a.rp);
  const totalRp = rows.reduce((a,r)=>a+r.rp,0);
  const totalUnit = rows.reduce((a,r)=>a+r.unit,0);
  const tarifPct = (typeof V_pTarif==='function') ? V_pTarif((d.tarif||0)*100) : (((d.tarif||0)*100).toFixed(2)+'%');

  return `<div class="sec"><h3>Potensi PKB Setahun per Kecamatan${potOnly?' — ⭐ Kendaraan Potensial':''}</h3>
   <div class="d">Nominal PKB kalau <b>SELURUH kendaraan${potOnly?' potensial (≤5 th)':''} terdaftar</b> di tiap kecamatan
    membayar untuk masa pajak <b>1 tahun (tahun berjalan) saja</b> — bukan akumulasi tunggakan bertahun-tahun — dihitung
    memakai tarif yang berlaku sekarang (<b>${tarifPct}</b>), bukan tarif lama yang melekat di transaksi terakhir kendaraan
    tsb. Ikut toggle <b>${potOnly?'⭐ Kendaraan Potensial':'Semua Data'}</b> di atas — klik toggle itu untuk beralih varian.
    <span style="color:var(--green,#0B9160)">🟢 live</span>.</div>
   <div class="kpis" style="margin-top:8px">
    ${V_kpi(V_rpS(totalRp),'Total Potensi Setahun (kota)','bila seluruh kendaraan'+(potOnly?' potensial':'')+' bayar tahun berjalan','a')}
    ${V_kpi(V_fmt(totalUnit),'Unit Kendaraan',(potOnly?'kendaraan potensial (≤5 th)':'seluruh kendaraan aktif'),'b')}
   </div>
   ${V_chart(rows.map(r=>({nm:r.k, v:r.rp, lab:V_rpS(r.rp)+' · '+V_fmt(r.unit)+'u', dt:'kec', dv:r.k})))}
  </div>`;
}

/* ── Tunggakan & Potensi per Jenis Kendaraan / Kepemilikan (berjenjang) ──
   Sumbernya RPC tunggakan_per_jenis(), potensi_setahun_jenis(),
   tunggakan_per_kepemilikan(), potensi_setahun_kepemilikan() —
   lihat supabase_tunggakan_potensi_jenis.sql dan
   supabase_tunggakan_potensi_kepemilikan.sql. Cara hitungnya SAMA
   PERSIS dengan tunggakan_per_tahun_kecamatan()/potensi_setahun_kecamatan()
   yang jadi sumber KPI "Total Tunggakan PKB" di atas dashboard, cuma
   di-group by kd_jenis / kepemilikan, bukan kecamatan. Dipakai untuk
   menggantikan V_jenStat()/V_KEND_KOTA.tunggakan pada section "Potensi PKB"
   dan "Analisis Tunggakan" supaya kedua bagian itu rekonsil dengan KPI. */
let V_TGJEN = { siap:false, err:'', data:null, memuat:false };
let V_POTJEN = { siap:false, err:'', data:null, memuat:false };
let V_TGOWN = { siap:false, err:'', data:null, memuat:false };
let V_POTOWN = { siap:false, err:'', data:null, memuat:false };
/* RPC potensi_per_jenis_kendaraan() -- baca dari mv_potensi_pkb YANG SAMA
   PERSIS dengan agregat_potensi() (sumber KPI "Total Potensi PKB" di
   atas dashboard). Beda dari V_POTJEN (potensi_setahun_jenis, konsepnya
   "kalau SEMUA kendaraan bayar 1 tahun" -- bukan yang dipakai KPI).
   Lihat supabase_potensi_per_jenis_kendaraan.sql */
let V_POTJENB = { siap:false, err:'', data:null, memuat:false };
async function V_ambilPotensiPerJenisB(){
  if (!V_srvAktif || !V_srvAktif()){ V_POTJENB.siap = false; return false; }
  V_POTJENB.memuat = true;
  try{
    /* FIX: pindah dari potensi_per_jenis_kendaraan() (mv_potensi_pkb,
       refresh 1x/hari) ke potensi_per_jenis_kendaraan_v2() (v_pkb_hitung,
       LIVE, tanggal acuan selalu hari ini) -- biar cutoff tanggalnya
       selalu sama dgn KPI Total Potensi PKB di atas, nggak selisih lagi
       gara-gara MV yang telat refresh. */
    const res = await fetch(V_sbUrl('/rest/v1/rpc/potensi_per_jenis_kendaraan_v2'), {
      method:'POST', headers:V_sbHead(), body:'{}'
    });
    if (!res.ok){
      const t = (await res.text()).slice(0,200);
      V_POTJENB.err = res.status===404
        ? 'fungsi potensi_per_jenis_kendaraan_v2() belum ada — jalankan supabase_potensi_per_jenis_v2.sql'
        : 'HTTP '+res.status+' — '+t;
      V_POTJENB.siap = false;
      return false;
    }
    V_POTJENB.data = await res.json();
    V_POTJENB.siap = true; V_POTJENB.err = '';
    return true;
  }catch(err){
    V_POTJENB.err = err.message || String(err);
    V_POTJENB.siap = false;
    return false;
  }finally{
    V_POTJENB.memuat = false;
  }
}

/* Tunggakan per jenis kendaraan LIVE — tunggakan_per_jenis_live(),
   metodologi sama dengan tunggakan_per_tahun_kecamatan() (V_TGTH).
   Dipakai untuk melengkapi bagian tunggakan di kartu "Potensi PKB per
   Jenis Kendaraan" supaya tidak lagi materialized. Lihat
   supabase_tunggakan_per_jenis_live.sql */
let V_TGJENLV = { siap:false, err:'', data:null, memuat:false };
async function V_ambilTunggakanJenisLive(){
  if (!V_srvAktif || !V_srvAktif()){ V_TGJENLV.siap = false; return false; }
  V_TGJENLV.memuat = true;
  try{
    const res = await fetch(V_sbUrl('/rest/v1/rpc/tunggakan_per_jenis_live'), {
      method:'POST', headers:V_sbHead(), body:'{}'
    });
    if (!res.ok){
      const t = (await res.text()).slice(0,200);
      V_TGJENLV.err = res.status===404
        ? 'fungsi tunggakan_per_jenis_live() belum ada — jalankan supabase_tunggakan_per_jenis_live.sql'
        : 'HTTP '+res.status+' — '+t;
      V_TGJENLV.siap = false;
      return false;
    }
    V_TGJENLV.data = await res.json();
    V_TGJENLV.siap = true; V_TGJENLV.err = '';
    return true;
  }catch(err){
    V_TGJENLV.err = err.message || String(err);
    V_TGJENLV.siap = false;
    return false;
  }finally{
    V_TGJENLV.memuat = false;
  }
}

async function V_ambilTunggakanJenis(){
  if (!V_srvAktif || !V_srvAktif()){ V_TGJEN.siap = false; return false; }
  V_TGJEN.memuat = true;
  try{
    const res = await fetch(V_sbUrl('/rest/v1/rpc/tunggakan_per_jenis'), {
      method:'POST', headers:V_sbHead(), body:'{}'
    });
    if (!res.ok){
      const t = (await res.text()).slice(0,200);
      V_TGJEN.err = res.status===404
        ? 'fungsi tunggakan_per_jenis() belum ada — jalankan supabase_tunggakan_potensi_jenis.sql'
        : 'HTTP '+res.status+' — '+t;
      V_TGJEN.siap = false;
      return false;
    }
    V_TGJEN.data = await res.json();
    V_TGJEN.siap = true; V_TGJEN.err = '';
    return true;
  }catch(err){
    V_TGJEN.err = err.message || String(err);
    V_TGJEN.siap = false;
    return false;
  }finally{
    V_TGJEN.memuat = false;
  }
}

async function V_ambilPotensiSetahunJenis(){
  if (!V_srvAktif || !V_srvAktif()){ V_POTJEN.siap = false; return false; }
  V_POTJEN.memuat = true;
  try{
    const res = await fetch(V_sbUrl('/rest/v1/rpc/potensi_setahun_jenis'), {
      method:'POST', headers:V_sbHead(), body:'{}'
    });
    if (!res.ok){
      const t = (await res.text()).slice(0,200);
      V_POTJEN.err = res.status===404
        ? 'fungsi potensi_setahun_jenis() belum ada — jalankan supabase_tunggakan_potensi_jenis.sql'
        : 'HTTP '+res.status+' — '+t;
      V_POTJEN.siap = false;
      return false;
    }
    V_POTJEN.data = await res.json();
    V_POTJEN.siap = true; V_POTJEN.err = '';
    return true;
  }catch(err){
    V_POTJEN.err = err.message || String(err);
    V_POTJEN.siap = false;
    return false;
  }finally{
    V_POTJEN.memuat = false;
  }
}

async function V_ambilTunggakanKepemilikan(){
  if (!V_srvAktif || !V_srvAktif()){ V_TGOWN.siap = false; return false; }
  V_TGOWN.memuat = true;
  try{
    const res = await fetch(V_sbUrl('/rest/v1/rpc/tunggakan_per_kepemilikan'), {
      method:'POST', headers:V_sbHead(), body:'{}'
    });
    if (!res.ok){
      const t = (await res.text()).slice(0,200);
      V_TGOWN.err = res.status===404
        ? 'fungsi tunggakan_per_kepemilikan() belum ada — jalankan supabase_tunggakan_potensi_kepemilikan.sql'
        : 'HTTP '+res.status+' — '+t;
      V_TGOWN.siap = false;
      return false;
    }
    V_TGOWN.data = await res.json();
    V_TGOWN.siap = true; V_TGOWN.err = '';
    return true;
  }catch(err){
    V_TGOWN.err = err.message || String(err);
    V_TGOWN.siap = false;
    return false;
  }finally{
    V_TGOWN.memuat = false;
  }
}

async function V_ambilPotensiSetahunKepemilikan(){
  if (!V_srvAktif || !V_srvAktif()){ V_POTOWN.siap = false; return false; }
  V_POTOWN.memuat = true;
  try{
    const res = await fetch(V_sbUrl('/rest/v1/rpc/potensi_setahun_kepemilikan'), {
      method:'POST', headers:V_sbHead(), body:'{}'
    });
    if (!res.ok){
      const t = (await res.text()).slice(0,200);
      V_POTOWN.err = res.status===404
        ? 'fungsi potensi_setahun_kepemilikan() belum ada — jalankan supabase_tunggakan_potensi_kepemilikan.sql'
        : 'HTTP '+res.status+' — '+t;
      V_POTOWN.siap = false;
      return false;
    }
    V_POTOWN.data = await res.json();
    V_POTOWN.siap = true; V_POTOWN.err = '';
    return true;
  }catch(err){
    V_POTOWN.err = err.message || String(err);
    V_POTOWN.siap = false;
    return false;
  }finally{
    V_POTOWN.memuat = false;
  }
}

/* helper: ambil {unit,rp,denda} untuk 1 kd_jenis / 1 kepemilikan, sesuai
   toggle Semua Data / Kendaraan Potensial, dengan fallback aman kalau
   RPC belum siap */
/* helper: ambil {unit,rp,denda} untuk 1 kd_jenis / 1 kepemilikan, sesuai
   toggle Semua Data / Kendaraan Potensial, dengan fallback aman kalau
   RPC belum siap. forcePotensial=true memaksa mode "potensial" (dipakai
   kartu "Potensi PKB per Jenis Kendaraan" supaya selalu sinkron dengan
   KPI Total Potensi PKB mode Kendaraan Potensial, terlepas dari toggle
   global yang sedang aktif). */
function V_tgJenisOf(kode, forcePotensial){
  const potOnly = forcePotensial || (typeof V_potOnly !== 'undefined' && V_potOnly);
  const m = (V_TGJEN.data && V_TGJEN.data.per_jenis && V_TGJEN.data.per_jenis[kode]) || null;
  if (!m) return {unit:0, rp:0, denda:0};
  const v = m[potOnly?'potensial':'semua'] || {unit:0, rp:0, denda:0};
  return v;
}
function V_potJenisOf(kode, forcePotensial){
  const potOnly = forcePotensial || (typeof V_potOnly !== 'undefined' && V_potOnly);
  const m = (V_POTJEN.data && V_POTJEN.data.per_jenis && V_POTJEN.data.per_jenis[kode]) || null;
  if (!m) return {unit:0, rp:0};
  return m[potOnly?'potensial':'semua'] || {unit:0, rp:0};
}
function V_tgOwnOf(kode){
  const potOnly = typeof V_potOnly !== 'undefined' && V_potOnly;
  const m = (V_TGOWN.data && V_TGOWN.data.per_kepemilikan && V_TGOWN.data.per_kepemilikan[kode]) || null;
  if (!m) return {unit:0, rp:0, denda:0};
  return m[potOnly?'potensial':'semua'] || {unit:0, rp:0, denda:0};
}

function V_potScope(){
  if (!V_POT.siap || !V_POT.data) return null;
  const d = V_POT.data;

  if (V_kecF){
    const k = (d.byKec||{})[V_kecF];
    if (!k) return null;
    const status = k.status || {};
    return {
      berjalan : { unit:k.unit_berjalan||0, nilai:k.pot_berjalan||0 },
      sisa     : { unit:k.unit_sisa||0,     nilai:k.pot_sisa||0 },
      tunggakan: { unit:k.unit_tunggak||0,  nilai:k.pot_tunggak||0, denda:k.denda_tunggak||0,
                   per_tahun:k.per_tahun||[] },
      daluwarsa: status.daluwarsa || {unit:0,nilai:0,denda:0},
      status   : status,
      lingkup  : V_kecF
    };
  }

  const th = d.tahun_berjalan||{}, s = d.sisa||{}, t = d.tunggakan||{}, dal = d.daluwarsa||{};
  return {
    berjalan : { unit:th.unit_bruto||0, nilai:th.nilai_bruto||0 },
    sisa     : { unit:s.unit||0,        nilai:s.nilai||0 },
    tunggakan: { unit:t.unit||0,        nilai:t.nilai||0, denda:t.denda||0,
                 per_tahun:t.per_tahun||[] },
    daluwarsa: { unit:dal.unit||0, nilai:dal.nilai||0, denda:dal.denda||0 },
    status   : d.status || {},
    lingkup  : 'Seluruh Samarinda'
  };
}

/* gabungkan tunggakan (pita 1-5) dengan daluwarsa, tergantung toggle
   "Kendaraan Potensial (≤5 th)". Toggle aktif -> daluwarsa dianggap 0.
   CATATAN: sejak fix tarif 12/08, sc.tunggakan dari server SUDAH
   termasuk daluwarsa (bukan terpisah lagi seperti sebelumnya) -- jadi
   sekarang KURANGI daluwarsa saat toggle aktif, BUKAN tambahkan saat
   toggle nonaktif (dulu kebalik, sempat dobel-hitung daluwarsa). */
function V_potGabungTunggakan(sc){
  const pakai = !(typeof V_potOnly !== 'undefined' && V_potOnly);
  return {
    unit : sc.tunggakan.unit  - (pakai ? 0 : sc.daluwarsa.unit),
    nilai: sc.tunggakan.nilai - (pakai ? 0 : sc.daluwarsa.nilai),
    denda: sc.tunggakan.denda - (pakai ? 0 : sc.daluwarsa.denda),
    pakai
  };
}

/* =====================================================================
   LAPISAN STATUS PITA — sumber tunggal untuk KPI "Menunggak" & "Total"
   ---------------------------------------------------------------------
   Semua turunan diambil dari status pita server (agregat_potensi):
     belum · bulan_ini · telat9 · pita1..pita5 · daluwarsa
   Bila server belum siap, pemanggil memakai angka VEH sebagai cadangan.
   ===================================================================== */
function V_pitaStatus(){
  const sc = V_potScope();
  if (!sc || !sc.status) return null;
  const st = sc.status;
  const g  = k => st[k] || {unit:0, potensi:0, setahun:0, denda:0};
  return {
    belum     : g('belum'),
    bulan_ini : g('bulan_ini'),
    telat9    : g('telat9'),
    pita1     : g('pita1'),
    pita2     : g('pita2'),
    pita3     : g('pita3'),
    pita4     : g('pita4'),
    pita5     : g('pita5'),
    daluwarsa : g('daluwarsa'),
    lingkup   : sc.lingkup
  };
}
/* Menunggak menurut definisi baru = SEMUA yang telat, dari 1 hari sampai
   5 th 9 bln (telat9 + pita1..pita5). Daluwarsa ikut hanya bila mode
   Kendaraan Potensial (<=5 th) sedang non-aktif. */
function V_pitaMenunggak(ps){
  if (!ps) return null;
  const potOnly = typeof V_potOnly !== 'undefined' && V_potOnly;
  const acc = {unit:0, potensi:0, denda:0};
  const tambah = x => { acc.unit += x.unit||0; acc.potensi += x.potensi||0; acc.denda += x.denda||0; };
  ['telat9','pita1','pita2','pita3','pita4','pita5'].forEach(k=>tambah(ps[k]));
  if (!potOnly) tambah(ps.daluwarsa);
  return acc;
}
/* Total kendaraan menurut master (server): jumlah seluruh pita. Bila mode
   potensial aktif, daluwarsa dikeluarkan agar konsisten dengan VEH. */
function V_pitaTotal(ps){
  if (!ps) return null;
  const potOnly = typeof V_potOnly !== 'undefined' && V_potOnly;
  const acc = {unit:0, potensi:0, denda:0};
  const tambah = x => { acc.unit += x.unit||0; acc.potensi += x.potensi||0; acc.denda += x.denda||0; };
  ['belum','bulan_ini','telat9','pita1','pita2','pita3','pita4','pita5'].forEach(k=>tambah(ps[k]));
  if (!potOnly) tambah(ps.daluwarsa);
  return acc;
}



function V_potCardHTML(){
  if (V_POT.memuat && !V_POT.siap){
    return `<div class="sec"><h3>Potensi PKB Berjenjang</h3>
      <div class="d">Mengambil rekap dari basis data…</div></div>`;
  }
  const sc = V_potScope();
  if (!sc){
    return `<div class="sec"><h3>Potensi PKB Berjenjang</h3>
      <div class="notebox" style="color:var(--red)">⚠ ${V_POT.err||'Rekap belum tersedia untuk cakupan ini.'}
      <br><button id="pot_retry" class="fbtn sec" style="margin-top:8px">Coba ambil lagi</button></div></div>`;
  }

  const meta   = V_POT.data.meta || {};
  const kosong = meta.data_kosong || { unit:0, unit_tunggakan:0 };
  const tgl = meta.dihitung
    ? new Date(meta.dihitung).toLocaleString('id-ID',
        {day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'})
    : '-';
  const pct = (a,b)=> b>0 ? V_p1(a/b*100) : '0%';
  const tg = V_potGabungTunggakan(sc);

  /* Kartu utama: Potensi Berjalan (bruto) / Realisasi Berjalan / Potensi
     Aktif / Potensi Tunggakan — SEMUA dari agregat_potensi() (mv_potensi_pkb,
     sudah di-cache & cepat).
     v101 (permintaan user): "Potensi Tunggakan" dipersempit jadi HANYA
     telat9 (1 hari s.d. <10bln) -- pita1 DIBUANG dari kartu ini, karena
     pita1 sudah masuk kohort tunggakan lama (DI LUAR Bruto tahun berjalan).
     Dengan ini keempat kartu jadi PARTISI BERSIH dari populasi yang sama
     (kendaraan akhir masa pajak tahun ini): Bruto = Realisasi + Aktif +
     Tunggakan, pas persis -- tidak lagi nyampur kohort tunggakan lama. */
  const stt = sc.status || {};
  const gS = (k,f) => (stt[k] && stt[k][f]) || 0;
  const potAktif = {
    unit:  gS('belum','unit')  + gS('bulan_ini','unit'),
    nilai: gS('belum','setahun') + gS('bulan_ini','setahun')
  };
  const potTunggakBaru = {
    unit:  gS('telat9','unit'),
    nilai: gS('telat9','potensi'),
    denda: gS('telat9','denda')
  };
  const brutoNilai = sc.berjalan.nilai, brutoUnit = sc.berjalan.unit;
  const realisasiNilai = Math.max(0, brutoNilai - sc.sisa.nilai);
  const realisasiUnit  = Math.max(0, brutoUnit  - sc.sisa.unit);

  const kartuUtama = `<div class="sec"><h3>Potensi & Realisasi Tahun Berjalan
   <button onclick="V_exportNopolGenerik({p_kecamatan:${sc.lingkup==='Seluruh Samarinda'?'null':`'${sc.lingkup.replace(/'/g,"\\'")}'`}, p_gol_status:['belum','bulan_ini']}, 'Potensi_Aktif', 'Potensi Aktif', this)"
    style="float:right;margin-left:6px;font-size:10px;font-weight:700;padding:4px 10px;border-radius:6px;border:1px solid var(--ink);background:#fff;cursor:pointer">⬇ Nopol Potensi Aktif</button>
   <button onclick="V_exportNopolGenerik({p_kecamatan:${sc.lingkup==='Seluruh Samarinda'?'null':`'${sc.lingkup.replace(/'/g,"\\'")}'`}, p_gol_status:['telat9']}, 'Potensi_Tunggakan_Telat_Bayar', 'Telat Bayar', this)"
    style="float:right;font-size:10px;font-weight:700;padding:4px 10px;border-radius:6px;border:1px solid var(--ink);background:#fff;cursor:pointer">⬇ Nopol Tunggakan Telat Bayar</button></h3>
   <div class="d">Tarif ${V_pTarif(V_tarifLama(meta)*100)} dipakai untuk masa pajak yang mulai sebelum
    ${meta.tarif_ganti||'5 Januari 2025'}, dan ${V_pTarif(V_tarifBaru(meta)*100)} untuk yang sesudahnya.
    <b>Potensi Berjalan (bruto)</b> = semua kendaraan yang akhir masa pajaknya tahun ini, sudah maupun
    belum bayar. <b>Realisasi Berjalan</b> = yang sudah bayar (akhir_pkb-nya sudah maju ke tahun depan).
    <b>Potensi Aktif</b> = masa pajak tahun ini, belum lewat jatuh tempo (belum menunggak).
    <b>Potensi Tunggakan</b> = telat bayar 1 hari s.d. &lt;10bln, masih dalam cakupan tahun berjalan
    (tunggakan ≥10bln sudah masuk kelompok tunggakan lama, dihitung terpisah — lihat kartu "Status
    Kendaraan"). Keempat kartu ini partisi bersih dari populasi yang sama: <b>Bruto = Realisasi +
    Aktif + Tunggakan</b>.
    <br>Cakupan <b>${sc.lingkup}</b> · rekap terakhir disegarkan <b>${tgl}</b>.
    ${kosong.unit>0 ? `<br><span style="color:var(--red)">⚠ ${V_fmt(kosong.unit)} kendaraan se-Samarinda
      belum punya nominal PKB pokok (${V_fmt(kosong.unit_tunggakan)} di antaranya menunggak), sehingga
      potensinya belum ikut terhitung.</span>` : ''}
   </div>
   <div class="kpis">
    ${V_kpi(V_rpS(brutoNilai),'Potensi Tahun Berjalan (Bruto)',
       V_fmt(brutoUnit)+' unit · masa pajak '+(meta.thn||''),'b')}
    ${V_kpi(V_rpS(realisasiNilai),'Realisasi Berjalan (Sudah Bayar)',
       V_fmt(realisasiUnit)+' unit · '+pct(realisasiNilai, brutoNilai)+' dari bruto','g')}
    ${V_kpi(V_rpS(potAktif.nilai),'Potensi Aktif',
       V_fmt(potAktif.unit)+' unit · masa pajak '+(meta.thn||'')+', belum lewat jatuh tempo','a')}
    ${V_kpi(V_rpS(potTunggakBaru.nilai),'Potensi Tunggakan (Telat Bayar)',
       V_fmt(potTunggakBaru.unit)+' unit · telat 1 hari s.d. <10bln · denda '+V_rpS(potTunggakBaru.denda),'r')}
   </div>
   <div class="d" style="margin-top:6px">Cakupan <b>${sc.lingkup}</b>: <b>Potensi Aktif</b> = kendaraan
    masa pajak ${meta.thn||'tahun ini'} yang belum lewat jatuh tempo. Begitu lewat jatuh tempo tanpa
    dibayar, otomatis masuk <b>Potensi Tunggakan</b> (telat 1 hari s.d. &lt;1th10bln). Beda dari
    "Realisasi Tunggakan" di kartu bawah (uang yang SUDAH masuk dari pembayaran rapel).</div>
  </div>`;

  /* Kartu kedua: Realisasi Pembayaran dipilah Tepat Waktu / Telat / Tunggakan
     (dari cache transaksi_pkb). Ini SEMUA transaksi yg tgl_bayar-nya tahun
     ini, dari kendaraan manapun (beda dimensi dari kartu utama yg soal
     kendaraan mana yg JATUH TEMPO tahun ini). Identitas: Total Pembayaran
     Tahun Ini = Tepat Waktu + Telat + Tunggakan. */
  const real = V_realScope();
  const kartuTelatTunggakan = real
    ? (()=>{
        const totalReal = real.tepat_waktu.nilai + real.telat.nilai + real.tunggakan.nilai + real.tidak_diketahui.nilai;
        const totalUnit = real.tepat_waktu.unit + real.telat.unit + real.tunggakan.unit + real.tidak_diketahui.unit;
        return `<div class="sec"><h3>Realisasi Pembayaran — Tepat Waktu / Telat / Tunggakan</h3>
        <div class="d">Cakupan <b>${sc.lingkup}</b>${(V_REAL.data&&V_REAL.data.tahun)?' · tahun '+V_REAL.data.tahun:''}.
         SEMUA uang yang MASUK tahun ini (dari kendaraan manapun, apapun tahun jatuh temponya — beda
         dari kartu Potensi/Realisasi Berjalan di atas yang khusus kendaraan jatuh tempo tahun ini),
         dipilah dari selisih <b>tgl_bayar − awal_pkb</b>: Tepat Waktu = bayar pada/sebelum jatuh
         tempo · Telat = 1 hari s/d &lt;1 th 10 bln · Tunggakan = ≥1 th 10 bln.
         ${totalUnit===0
           ? ` <span style="color:var(--red)">⚠ Masih 0 — jalankan
              <code>select refresh_realisasi_pkb_cache();</code> di Supabase, dan pastikan kolom
              <code>awal_pkb</code> di transaksi_pkb sudah terisi.</span>` : ''}
        </div>
        <div class="kpis">
         ${V_kpi(V_rpS(real.tepat_waktu.nilai),'Tepat Waktu',
            V_fmt(real.tepat_waktu.unit)+' unit · bayar pada/sebelum jatuh tempo','g')}
         ${V_kpi(V_rpS(real.telat.nilai),'Telat',
            V_fmt(real.telat.unit)+' unit · 1 hari s/d &lt;1 th 10 bln','')}
         ${V_kpi(V_rpS(real.tunggakan.nilai),'Tunggakan',
            V_fmt(real.tunggakan.unit)+' unit · ≥1 th 10 bln','r')}
        </div>
        <div class="d" style="margin-top:6px">Identitas cakupan <b>${sc.lingkup}</b>: Total Pembayaran
         Tahun Ini <b>${V_rpS(totalReal)}</b> (${V_fmt(totalUnit)} unit) = Tepat Waktu
         <b>${V_rpS(real.tepat_waktu.nilai)}</b> + Telat <b>${V_rpS(real.telat.nilai)}</b> + Tunggakan
         <b>${V_rpS(real.tunggakan.nilai)}</b>.
         Bandingkan dengan total di kartu "Pembayaran per Bulan" — seharusnya cocok (sumbernya sama-sama
         transaksi_pkb tahun ini).</div>
       </div>`;
      })()
    : (V_REAL.err ? `<div class="sec"><h3>Realisasi Pembayaran — Tepat Waktu / Telat / Tunggakan</h3>
        <div class="notebox" style="color:var(--red)">⚠ ${V_REAL.err}</div></div>` : '');

  return kartuUtama + kartuTelatTunggakan;
}

/* ---------- kartu status kendaraan ---------- */
function V_statCardHTML(){
  const sc = V_potScope();
  if (!sc || !sc.status) return '';

  const st = sc.status;
  const g  = k => st[k] || { unit:0, potensi:0, setahun:0, denda:0 };

  /* menunggak menurut kesepakatan = pita 2 sampai 5 */
  const mn = [2,3,4,5].reduce((a,i)=>{
    const x = g('pita'+i);
    a.unit += x.unit||0; a.nilai += x.potensi||0; a.denda += x.denda||0; return a;
  }, {unit:0, nilai:0, denda:0});

  const totUnit = Object.keys(st).reduce((a,k)=>a+(st[k].unit||0),0);
  const pct = n => totUnit>0 ? V_p1(n/totUnit*100) : '0%';
  const potOnlyAktif = typeof V_potOnly !== 'undefined' && V_potOnly;

  /* menunggak SEMUA tingkat = telat9 + pita1..pita5 (dan daluwarsa bila mode
     potensial non-aktif). Ini yang dipakai kartu "Menunggak" di Dashboard
     Kendaraan, ditampilkan juga di sini agar dua panel sinkron. */
  const mnSemua = ['telat9','pita1','pita2','pita3','pita4','pita5'].reduce((a,k)=>{
    const x = g(k); a.unit += x.unit||0; a.nilai += x.potensi||0; a.denda += x.denda||0; return a;
  }, {unit:0, nilai:0, denda:0});
  if (!potOnlyAktif){
    const dl = g('daluwarsa');
    mnSemua.unit += dl.unit||0; mnSemua.nilai += dl.potensi||0; mnSemua.denda += dl.denda||0;
  }

  /* kolom: [nama, unit, ket, nilai, cls, kodePita] — kodePita untuk drill-down */
  const utama = [
    ['Belum Jatuh Tempo',     g('belum').unit,     'masa pajak masih berlaku',        0,                     'belum','belum'],
    ['Jatuh Tempo Bulan Ini', g('bulan_ini').unit, 'berakhir dalam bulan berjalan',   g('bulan_ini').potensi, 'ini','bulan_ini'],
    ['Telat 1–9 Bulan',       g('telat9').unit,    'lewat tempo, belum sampai 10 bln', g('telat9').potensi,   'soon','telat9'],
    ['Menunggak 2–5 Th',      mn.unit,             '1 th 10 bln – 5 th 9 bln',        mn.nilai,               'late','mn25']
  ];
  if (!potOnlyAktif){
    utama.push(['Daluwarsa', g('daluwarsa').unit, 'lewat 5 th 10 bln, nilai dicap 5 th', g('daluwarsa').potensi, 'late','daluwarsa']);
  }

  const rinci = [1,2,3,4,5].map(i=>{
    const x = g('pita'+i);
    return ['Tunggakan '+i+' Tahun', x.unit,
      i===1 ? '10 bln – 1 th 9 bln' : (i-1)+' th 10 bln – '+i+' th 9 bln',
      x.potensi, 'late', 'pita'+i];
  });

  /* kartu drillable: klik -> daftar kendaraan dengan filter pita terkait.
     'mn25' bukan kode pita valid (gabungan pita2..5) jadi tidak di-drill. */
  const kartu = ([nama,unit,ket,nilai,cls,kode]) => {
    const bisa = kode && kode!=='mn25';
    return `<div class="bkt ${cls}${bisa?' drill':''}"${bisa?` data-dt="bk" data-dv="${kode}"`:''}>
    <div class="bn">${nama}</div>
    <div class="bv">${V_fmt(unit)}</div>
    <div class="bp">${pct(unit)}${nilai ? ' · '+V_rpS(nilai) : ''}</div>
    <div class="bp" style="opacity:.75">${ket}</div></div>`;
  };

  const kartuMn = `<div class="bkt late drill" data-dt="bk" data-dv="mn" style="border-width:2px">
    <div class="bn">Menunggak (semua telat)</div>
    <div class="bv">${V_fmt(mnSemua.unit)}</div>
    <div class="bp">${pct(mnSemua.unit)}${mnSemua.nilai ? ' · '+V_rpS(mnSemua.nilai) : ''}</div>
    <div class="bp" style="opacity:.75">telat 1 hari – 5 th 9 bln${potOnlyAktif?'' : ' + daluwarsa'}</div></div>`;

  return `<div class="sec"><h3 style="display:flex;align-items:center;justify-content:space-between;gap:10px">
    <span>Status Kendaraan</span>
    <button onclick="V_exportNopolGenerik({}, 'Status_Kendaraan_per_Pita', 'Status Pita', this)"
     style="background:#1e3a5f;color:#fff;border:none;padding:6px 14px;border-radius:6px;cursor:pointer;font-size:12.5px;font-weight:600;white-space:nowrap">
     ⬇ Export Excel</button>
   </h3>
   <div class="d">Dikelompokkan memakai <b>pita umur −2/+9 bulan</b> terhadap tanggal hari ini,
    sama dengan yang dipakai perhitungan potensi di atas. Lima kartu pertama saling lepas dan
    jumlahnya sama dengan total kendaraan pada cakupan ini.</div>
   <div class="buckets">${utama.map(kartu).join('')}</div>

   <div style="font-size:10px;font-weight:800;color:var(--muted);text-transform:uppercase;margin:16px 0 7px">
    Ringkasan Menunggak (dipakai Dashboard Kendaraan)</div>
   <div class="buckets">${kartuMn}</div>

   <div style="font-size:10px;font-weight:800;color:var(--muted);text-transform:uppercase;margin:16px 0 7px">
    Rincian Tunggakan per Tahun</div>
   <div class="buckets">${rinci.map(kartu).join('')}</div>
   <div style="font-size:10.5px;color:var(--muted);margin-top:9px">
    Ada dua angka "menunggak" yang berbeda cakupan, jadi <b>jangan disamakan</b>:
    <br>• <b>Menunggak 2–5 Th</b> (kartu utama) hanya pita 2 sampai 5 (umur telat 1 th 10 bln – 5 th 9 bln).
    <b>Tunggakan 1 Tahun tidak termasuk</b>, jadi kartu utama dan baris rincian jangan dijumlahkan.
    <br>• <b>Menunggak (semua telat)</b> mencakup seluruh yang lewat tempo, dari 1 hari sampai 5 th 9 bln
    (telat9 + pita 1–5${potOnlyAktif?'' : ' + daluwarsa'}). Inilah angka yang tampil pada kartu
    <b>Menunggak</b> di Dashboard Kendaraan, memakai sistem pita yang sama, bukan snapshot lama.
    ${potOnlyAktif
      ? ' Kartu Daluwarsa disembunyikan karena mode Kendaraan Potensial (≤5 th) sedang aktif.'
      : ' Nilai pada kartu Daluwarsa dicap di 5 tahun, tidak terus bertambah walau makin lama tertunggak.'}
    </div>
  </div>`;
}

function V_potPasangRetry(){
  const b = document.getElementById('pot_retry');
  if (!b) return;
  b.onclick = async ()=>{
    b.disabled = true; b.textContent = 'Mengambil…';
    await V_ambilPotensi();
    if (typeof renderVehDash === 'function') renderVehDash();
  };
}

/* ---------- ambil alih dua KPI di baris atas ---------- */
function V_potTimpaKPI(wrap){
  const sc = V_potScope();
  if (!sc) return;
  const tg = V_potGabungTunggakan(sc);
  const total = sc.berjalan.nilai + tg.nilai;

  /* status pita untuk menimpa kartu "Menunggak" & "Total Kendaraan" */
  const ps  = V_pitaStatus();
  const mn  = ps ? V_pitaMenunggak(ps) : null;   /* semua telat 1 hari–5th9bln */
  const tt  = ps ? V_pitaTotal(ps)     : null;   /* total = jumlah master (server) */
  const potOnly = typeof V_potOnly !== 'undefined' && V_potOnly;
  const catatanMn = potOnly
    ? 'telat 1 hari – 5 th 9 bln (pita, tanpa daluwarsa)'
    : 'telat 1 hari – 5 th 9 bln + daluwarsa (pita)';

  wrap.querySelectorAll('.kpi').forEach(el=>{
    const lab = ((el.querySelector('.l')||{}).textContent || '').trim();
    const v = el.querySelector('.v'), x = el.querySelector('.x');
    if (!v) return;

    if (lab === 'Total Potensi PKB'){
      v.textContent = V_rpS(total);
      if (x) x.innerHTML = 'tahun berjalan '+V_rpS(sc.berjalan.nilai)+
                           ' + tunggakan '+V_rpS(tg.nilai)+
                           (tg.pakai ? ' (termasuk daluwarsa)' : '');
    }
    if (lab === 'Total Tunggakan PKB'){
      v.textContent = V_rpS(tg.nilai);
      if (x) x.innerHTML = V_fmt(tg.unit)+' unit · denda '+V_rpS(tg.denda)+
                           (tg.pakai ? ' · termasuk daluwarsa' : '');
    }
    /* --- Menunggak & Total Kendaraan: TIDAK ditimpa lagi di sini.
       Sejak ada RPC status_pajak_kendaraan()/kendaraan_ringkas() (live,
       langsung dari tabel master), dua KPI itu sudah lebih akurat dari
       agregat_potensi()/mv_potensi_pkb (yg coverage-nya tidak selalu
       100% -- itu penyebab bug "Total < Aktif" sebelumnya). Kalau mau
       kembalikan perilaku lama, un-comment blok di bawah. */
    /*
    if (lab === 'Menunggak' && mn){ ... }
    if (lab === 'Total Kendaraan' && tt){ ... }
    */
  });
}

/* ---------- buang kartu Status Pajak Kendaraan yang lama ---------- */
function V_potBuangStatusLama(wrap){
  wrap.querySelectorAll('.sec').forEach(s=>{
    const h = s.querySelector('h3');
    if (h && h.textContent.trim().indexOf('Status Pajak Kendaraan') === 0) s.remove();
  });
}

/* ---------- pasang seluruhnya setiap dashboard digambar ---------- */
/* ---------- timpa lagi KPI "Total Tunggakan PKB" pakai angka LIVE dari
   v_pkb_hitung (RPC tunggakan_per_tahun_kecamatan -> field ringkasan),
   bukan agregat_potensi() yang materialized (butuh disegarkan manual dan
   bisa beda definisi pita). Dipanggil SETELAH V_potTimpaKPI supaya jadi
   kata akhir di layar. Otomatis ikut toggle Semua Data / Kendaraan
   Potensial (pakai kohort<>'daluwarsa' persis seperti potensi_setahun_kecamatan). */
function V_tgthTimpaKPI(wrap){
  if (!V_TGTH.siap || !V_TGTH.data || !V_TGTH.data.ringkasan) return;
  const potOnly = typeof V_potOnly !== 'undefined' && V_potOnly;
  const r = V_TGTH.data.ringkasan[potOnly ? 'potensial' : 'semua'];
  if (!r) return;
  const nilai = r.pokok||0; /* FIX: pokok saja -- denda TIDAK ditambahkan ke
     nilai utama lagi (dulu nilai = pokok+denda). Denda tetap ditampilkan
     di keterangan kecil di bawah angka, cuma bukan bagian dari headline. */

  wrap.querySelectorAll('.kpi').forEach(el=>{
    const lab = ((el.querySelector('.l')||{}).textContent || '').trim();
    const v = el.querySelector('.v'), x = el.querySelector('.x');
    if (!v || lab !== 'Total Tunggakan PKB') return;
    v.textContent = V_rpS(nilai);
    if (x) x.innerHTML = V_fmt(r.unit)+' unit · pokok '+V_rpS(r.pokok)+' (denda '+V_rpS(r.denda)+' terpisah)'+
                         ' · <span style="color:var(--green,#0B9160)">🟢 live</span>'+
                         (potOnly ? '' : ' · termasuk daluwarsa');
  });
}

/* ---------- timpa LAGI KPI "Total Potensi PKB" (bagian tunggakan-nya
   saja) pakai sumber live yang SAMA PERSIS dengan "Total Tunggakan PKB"
   (V_TGTH / tunggakan_per_tahun_kecamatan). Sebelumnya bagian tunggakan
   di "Total Potensi PKB" masih dari agregat_potensi() yang materialized
   (butuh klik "Segarkan sekarang" manual) -- itu sebabnya angkanya bisa
   beda dari "Total Tunggakan PKB" yang sudah live. Bagian "tahun
   berjalan" TETAP dari agregat_potensi() (belum ada RPC live untuk itu),
   tapi bagian tunggakan sekarang selalu sinkron. Dipanggil SETELAH
   V_tgthTimpaKPI supaya jadi kata akhir di layar. */
function V_potTunggakanLiveTimpaKPI(wrap){
  const sc = V_potScope();
  if (!sc || !V_TGTH.siap || !V_TGTH.data || !V_TGTH.data.ringkasan) return;
  const potOnly = typeof V_potOnly !== 'undefined' && V_potOnly;
  const r = V_TGTH.data.ringkasan[potOnly ? 'potensial' : 'semua'];
  if (!r) return;
  const totalLive = sc.berjalan.nilai + (r.pokok||0);

  wrap.querySelectorAll('.kpi').forEach(el=>{
    const lab = ((el.querySelector('.l')||{}).textContent || '').trim();
    const v = el.querySelector('.v'), x = el.querySelector('.x');
    if (!v || lab !== 'Total Potensi PKB') return;
    v.textContent = V_rpS(totalLive);
    if (x) x.innerHTML = 'tahun berjalan '+V_rpS(sc.berjalan.nilai)+
                         ' + tunggakan '+V_rpS(r.pokok)+
                         ' · <span style="color:var(--green,#0B9160)">🟢 tunggakan live, samadgn Total Tunggakan PKB</span>';
  });
}

(function(){
  if (typeof renderVehDash !== 'function') return;
  const asli = renderVehDash;
  renderVehDash = function(){
    const h = asli.apply(this, arguments);
    try{
      const wrap = document.getElementById('vehdashwrap');
      if (wrap){
        V_potTimpaKPI(wrap);
        V_potBuangStatusLama(wrap);
        V_tgthTimpaKPI(wrap);
        V_potTunggakanLiveTimpaKPI(wrap);

        let box = document.getElementById('potcard_box');
        if (!box){
          box = document.createElement('div');
          box.id = 'potcard_box';
        }
        box.innerHTML = V_potCardHTML() + V_statCardHTML() + V_bulanJatuhTempoCardHTML() + V_jatuhTempoBulananCardHTML() + V_roda4CardHTML() + V_bbn1CardHTML() + V_tunggakanTahunCardHTML() + V_potensiSetahunKecCardHTML();

        /* diletakkan tepat setelah baris KPI */
        const kpis = wrap.querySelector('.kpis');
        if (kpis && kpis.parentNode){
          kpis.parentNode.insertBefore(box, kpis.nextSibling);
        }else{
          wrap.appendChild(box);
        }
        setTimeout(V_potPasangRetry, 20);
        if (typeof V_bindDrill === 'function') V_bindDrill(box);
      }
    }catch(e){}
    return h;
  };
})();

/* ================= DASHBOARD EKSEKUTIF: pakai angka berjenjang ================
   Eksekutif selalu bicara tingkat kota, jadi ia TIDAK ikut filter kecamatan
   yang sedang aktif di Dashboard Kendaraan. */

function V_potScopeKota(){
  if (!V_POT.siap || !V_POT.data) return null;
  const d   = V_POT.data;
  const th  = d.tahun_berjalan || {};
  const t   = d.tunggakan      || {};
  const dal = d.daluwarsa      || {};
  return {
    berjalan : { unit:th.unit_bruto||0, nilai:th.nilai_bruto||0 },
    tunggakan: { unit:t.unit||0,  nilai:t.nilai||0,  denda:t.denda||0 },
    daluwarsa: { unit:dal.unit||0, nilai:dal.nilai||0, denda:dal.denda||0 },
    status   : d.status || {},
    meta     : d.meta   || {}
  };
}

/* Pokok setahun seandainya SELURUH kendaraan membayar masa pajak tahun
   berjalan saja, memakai tarif yang berlaku (0,8%). Diambil dari field
   `setahun` tiap pita status pada rekap server; null bila server belum
   mengirimkannya. */
function V_potSetahunKota(sc){
  const st = (sc && sc.status) || {};
  let total = 0, ketemu = false;
  for (const k in st){
    const v = st[k];
    if (v && typeof v.setahun === 'number'){ total += v.setahun; ketemu = true; }
  }
  return ketemu ? total : null;
}

function V_potTimpaKPIExec(wrap){
  const sc = V_potScopeKota();
  if (!sc) return;

  const tg      = V_potGabungTunggakan(sc);
  const setahun = V_potSetahunKota(sc);
  const tarif   = V_pTarif(V_tarifBaru(sc.meta||{})*100);

  wrap.querySelectorAll('.kpi').forEach(el=>{
    const lab = ((el.querySelector('.l')||{}).textContent || '').trim();
    const v = el.querySelector('.v'), x = el.querySelector('.x');
    if (!v) return;

    if (lab === 'Potensi PKB Setahun'){
      if (setahun !== null){
        v.textContent = V_rpS(setahun);
        if (x) x.innerHTML = 'bila seluruh kendaraan bayar masa pajak tahun berjalan · tarif '+tarif;
      }else if (x){
        x.innerHTML = '<span style="color:var(--red)">⚠ rekap server belum mengirim pokok setahun — '+
                      'angka ini masih nominal bayar terakhir, bukan tarif '+tarif+'</span>';
      }
    }

    if (lab === 'Potensi Tahun Berjalan'){
      v.textContent = V_rpS(sc.berjalan.nilai);
      if (x) x.innerHTML = V_fmt(sc.berjalan.unit)+' unit · masa pajak '+(sc.meta.thn||'')+
                           ' · sama dengan Dashboard Kendaraan';
    }

    if (lab === 'Total Tunggakan PKB'){
      v.textContent = V_rpS(tg.nilai);
      if (x) x.innerHTML = V_fmt(tg.unit)+' unit · denda '+V_rpS(tg.denda)+
                           (tg.pakai ? ' · termasuk daluwarsa' : '');
    }

    if (lab === 'Kendaraan Menunggak' && x){
      x.innerHTML = V_rpS(tg.nilai)+' nilai tunggakan berjenjang';
    }
  });
}

/* ---------- timpa lagi KPI "Potensi PKB Setahun" di Eksekutif pakai
   RPC potensi_setahun_kecamatan() (V_POTKEC, LIVE per kecamatan) —
   dipanggil SETELAH V_potTimpaKPIExec supaya jadi kata akhir. Sumbernya
   PERSIS sama dengan kartu "Potensi PKB Setahun per Kecamatan" di
   Dashboard Kendaraan, jadi angka Eksekutif dan Kendaraan selalu
   rekonsil satu sama lain (tidak lagi pakai 'setahun' dari agregat_potensi
   yang materialized dan beda definisi). */
function V_potensiSetahunKotaLive(){
  if (!V_POTKEC.siap || !V_POTKEC.data) return null;
  const potOnly = typeof V_potOnly !== 'undefined' && V_potOnly;
  const mode = potOnly ? 'potensial' : 'semua';
  const perKec = V_POTKEC.data.per_kecamatan || {};
  let totalRp = 0, totalUnit = 0;
  for (const k in perKec){
    const v = (perKec[k] && perKec[k][mode]) || {unit:0, rp:0};
    totalRp += v.rp||0; totalUnit += v.unit||0;
  }
  return { rp: totalRp, unit: totalUnit };
}
function V_potensiSetahunExecTimpaLive(wrap){
  const t = V_potensiSetahunKotaLive();
  if (!t) return;
  wrap.querySelectorAll('.kpi').forEach(el=>{
    const lab = ((el.querySelector('.l')||{}).textContent || '').trim();
    const v = el.querySelector('.v'), x = el.querySelector('.x');
    if (!v || lab !== 'Potensi PKB Setahun') return;
    v.textContent = V_rpS(t.rp);
    if (x) x.innerHTML = V_fmt(t.unit)+' unit · bila seluruh kendaraan bayar masa pajak tahun berjalan · '+
                         '<span style="color:var(--green,#0B9160)">🟢 live · sama dengan Dashboard Kendaraan (Potensi PKB Setahun per Kecamatan)</span>';
  });
}

/* ---------- timpa lagi "Total Tunggakan PKB" & "Kendaraan Menunggak" di
   Eksekutif pakai sumber live yang sama (V_TGTH) -- SAMA seperti
   V_potTunggakanLiveTimpaKPI di Dashboard Kendaraan, supaya angka di
   Eksekutif tidak lagi materialized/stale. */
function V_tgthTimpaKPIExec(wrap){
  if (!V_TGTH.siap || !V_TGTH.data || !V_TGTH.data.ringkasan) return;
  const potOnly = typeof V_potOnly !== 'undefined' && V_potOnly;
  const r = V_TGTH.data.ringkasan[potOnly ? 'potensial' : 'semua'];
  if (!r) return;
  const nilai = r.pokok||0; /* FIX: pokok saja, sama seperti Dashboard Kendaraan */

  wrap.querySelectorAll('.kpi').forEach(el=>{
    const lab = ((el.querySelector('.l')||{}).textContent || '').trim();
    const v = el.querySelector('.v'), x = el.querySelector('.x');
    if (!v) return;
    if (lab === 'Total Tunggakan PKB'){
      v.textContent = V_rpS(nilai);
      if (x) x.innerHTML = V_fmt(r.unit)+' unit · pokok '+V_rpS(r.pokok)+' (denda '+V_rpS(r.denda)+' terpisah)'+
                           ' · <span style="color:var(--green,#0B9160)">🟢 live</span>';
    }
    if (lab === 'Kendaraan Menunggak' && x){
      x.innerHTML = V_rpS(r.pokok)+' nilai tunggakan berjenjang · <span style="color:var(--green,#0B9160)">🟢 live</span>';
    }
  });
}

(function(){
  if (typeof renderExec !== 'function') return;
  const asli = renderExec;
  renderExec = function(){
    const h = asli.apply(this, arguments);
    try{
      const wrap = document.getElementById('execwrap');
      if (wrap){
        V_potTimpaKPIExec(wrap);
        V_potensiSetahunExecTimpaLive(wrap);
        V_tgthTimpaKPIExec(wrap);
      }
    }catch(e){}
    return h;
  };
})();

/* ambil rekap saat aplikasi siap, dicoba ulang bila sambungan belum aktif */
(function(){
  let sisa = 5;
  const coba = ()=>{
    V_ambilPotensi().then(ok=>{
      if (!ok && --sisa > 0){ setTimeout(coba, 2500); return; }
      const v = document.querySelector('.view.active');
      if (v && v.id==='vehdash' && typeof renderVehDash==='function') renderVehDash();
      else if (v && v.id==='execview' && typeof renderExec==='function') renderExec();
    });
  };
  setTimeout(coba, 1400);
})();

/* =====================================================================
   SEGARKAN POTENSI IKUT TOMBOL "Segarkan sekarang"
   ---------------------------------------------------------------------
   Rekap potensi disimpan sebagai materialized view, jadi tidak berubah
   sendiri sampai disegarkan. Selain jadwal harian di server, penyegaran
   juga ikut dipicu dari tombol yang sudah ada di menu Impor Data.
   ===================================================================== */
(function(){
  if (typeof V_pasangTombolSegar !== 'function') return;
  const asliPasang = V_pasangTombolSegar;
  window.V_pasangTombolSegar = function(){
    asliPasang.apply(this, arguments);
    const btn = document.getElementById('agr_go');
    if (!btn || btn.dataset.potHooked) return;
    btn.dataset.potHooked = '1';

    const asliClick = btn.onclick;
    btn.onclick = async ()=>{
      if (typeof asliClick === 'function') await asliClick();
      const p = document.getElementById('agr_pesan');
      if (p){
        p.style.display='block';
        p.innerHTML += `<br><span style="color:var(--muted)">Menghitung ulang potensi berjenjang…</span>`;
      }
      try{
        const hp = await V_wilRpc('segarkan_potensi', {});
        await V_ambilPotensi();
        const v = document.querySelector('.view.active');
        if (v && v.id==='vehdash' && typeof renderVehDash==='function') renderVehDash();
        else if (v && v.id==='execview' && typeof renderExec==='function') renderExec();
        if (p) p.innerHTML += `<br><span style="color:#0B9160">✔ Potensi berjenjang disegarkan
          dalam ${hp.detik} detik, ${V_fmt(hp.baris)} baris rekap.</span>`;
      }catch(err){
        if (p) p.innerHTML += `<br><span style="color:var(--red)">⚠ Potensi berjenjang gagal
          disegarkan: ${err.message}</span>`;
      }
    };
  };
})();


/* =====================================================================
   MODUL PEMBAYARAN PKB PER BULAN
   ---------------------------------------------------------------------
   Membaca tabel transaksi_pkb lewat RPC pembayaran_per_bulan(), yang
   mengembalikan rekap jumlah unit membayar, pokok, dan denda per bulan.
   Bila Supabase belum tersambung atau fungsi belum ada, ditampilkan
   penjelasan, bukan tabel kosong.
   ===================================================================== */
const V_BAYAR = { data:null, siap:false, memuat:false, err:'', tahun:null };
const V_BAYARTW = { data:null, siap:false, memuat:false, err:'', tahun:null };

async function V_ambilBayarTW(){
  if (!(typeof V_SB_ON === 'function' && V_SB_ON())){
    V_BAYARTW.err = 'offline'; V_BAYARTW.siap = false; return false;
  }
  V_BAYARTW.memuat = true;
  try{
    const res = await fetch(V_sbUrl('/rest/v1/rpc/ringkasan_transaksi_bulanan_v2'), {
      method:'POST', headers:V_sbHead(),
      body: JSON.stringify({ p_tahun: V_BAYARTW.tahun ? Number(V_BAYARTW.tahun) : null })
    });
    if (!res.ok){
      const t = (await res.text()).slice(0,180);
      throw new Error(res.status===404
        ? 'fungsi ringkasan_transaksi_bulanan_v2() belum ada — jalankan supabase_ringkasan_transaksi.sql lebih dulu'
        : 'HTTP '+res.status+' — '+t);
    }
    V_BAYARTW.data = await res.json();
    V_BAYARTW.siap = true; V_BAYARTW.err = '';
    return true;
  }catch(err){
    V_BAYARTW.err = err.message || String(err);
    V_BAYARTW.siap = false;
    return false;
  }finally{
    V_BAYARTW.memuat = false;
  }
}

async function V_ambilBayar(){
  if (!(typeof V_SB_ON === 'function' && V_SB_ON())){
    V_BAYAR.err = 'offline'; V_BAYAR.siap = false; return false;
  }
  V_BAYAR.memuat = true;
  try{
    const res = await fetch(V_sbUrl('/rest/v1/rpc/pembayaran_per_bulan'), {
      method:'POST', headers:V_sbHead(),
      body: JSON.stringify({ p_tahun: V_BAYAR.tahun || null, p_kecamatan: null })
    });
    if (!res.ok){
      const t = (await res.text()).slice(0,180);
      throw new Error(res.status===404
        ? 'fungsi pembayaran_per_bulan() belum ada di basis data — jalankan supabase_pembayaran_per_bulan.sql lebih dulu'
        : 'HTTP '+res.status+' — '+t);
    }
    V_BAYAR.data = await res.json();
    V_BAYAR.siap = true; V_BAYAR.err = '';
    return true;
  }catch(err){
    V_BAYAR.err = err.message || String(err);
    V_BAYAR.siap = false;
    return false;
  }finally{
    V_BAYAR.memuat = false;
  }
}

function renderBayarBulan(){
  const wrap = document.getElementById('bayarwrap');
  if (!wrap) return;

  const head = `<div class="pagehead"><h2>Pembayaran PKB per Bulan</h2>
    <span class="sub">Rekap pembayaran dari tabel transaksi_pkb — jumlah kendaraan membayar, pokok, dan denda tiap bulan</span></div>`;

  if (!(typeof V_SB_ON === 'function' && V_SB_ON())){
    wrap.innerHTML = head + `<div class="sec"><div class="notebox">
      🟡 <b>Supabase belum tersambung.</b> Menu ini membaca pembayaran langsung dari
      tabel <b>transaksi_pkb</b> di basis data. Sambungkan dulu pada menu
      <b>Impor Data → Sambungan Supabase</b>, lalu jalankan berkas
      <b>supabase_pembayaran_per_bulan.sql</b> agar fungsi <b>pembayaran_per_bulan()</b> tersedia.</div></div>`;
    return;
  }

  if (V_BAYAR.memuat && !V_BAYAR.siap){
    wrap.innerHTML = head + `<div class="sec"><div class="d">Mengambil rekap pembayaran dari basis data…</div></div>`;
    return;
  }

  if (!V_BAYAR.siap){
    /* belum pernah dicoba -> ambil sekali lalu render ulang */
    if (!V_BAYAR.err && !V_BAYAR.memuat){
      wrap.innerHTML = head + `<div class="sec"><div class="d">Mengambil rekap pembayaran dari basis data…</div></div>`;
      V_ambilBayar().then(()=>renderBayarBulan());
      return;
    }
    wrap.innerHTML = head + `<div class="sec"><div class="notebox" style="border-color:var(--red)">
      ⚠ ${V_BAYAR.err || 'Rekap pembayaran belum tersedia.'}
      <br><button id="bayar_retry" class="fbtn sec" style="margin-top:8px">Coba ambil lagi</button></div></div>`;
    const b = document.getElementById('bayar_retry');
    if (b) b.onclick = async ()=>{ b.disabled=true; b.textContent='Mengambil…'; V_BAYAR.err=''; await V_ambilBayar(); renderBayarBulan(); };
    return;
  }

  const d = V_BAYAR.data || {};
  const bulanan = Array.isArray(d.bulanan) ? d.bulanan : (Array.isArray(d) ? d : []);
  /* tiap baris diharapkan: {bulan:'YYYY-MM', unit, pokok, denda} */
  const norm = bulanan.map(r=>({
    bulan: r.bulan || r.ym || '',
    unit : Number(r.unit || r.n || 0),
    pokok: Number(r.pokok || 0),
    denda: Number(r.denda || 0)
  })).filter(r=>r.bulan).sort((a,b)=>a.bulan<b.bulan?-1:1);

  const tahunAda = Array.from(new Set(norm.map(r=>r.bulan.slice(0,4)))).sort();
  const totUnit = norm.reduce((s,r)=>s+r.unit,0);
  const totPokok= norm.reduce((s,r)=>s+r.pokok,0);
  const totDenda= norm.reduce((s,r)=>s+r.denda,0);
  const maxUnit = Math.max(1, ...norm.map(r=>r.unit));

  /* tunggakan terbayar (bea_pkb_tgk2+tgk3+tgk4) per bulan, dari RPC ringkasan_transaksi_bulanan_v2()
     -- sama seperti kartu "Tepat Waktu vs Tunggakan Terbayar" di bawah, hanya digabung ke sini supaya
     "Pokok PKB" tidak berhenti di pkb_pokok saja. Hanya valid kalau SATU tahun spesifik dipilih dan
     tahun itu sudah disinkronkan ke V_BAYARTW (lihat pembaruan pada select#bayar_thn). */
  const tgkSiap = !!V_BAYAR.tahun && V_BAYARTW.siap && String(V_BAYARTW.tahun)===String(V_BAYAR.tahun) && Array.isArray(V_BAYARTW.data);
  const tgkPerBulan = tgkSiap ? Object.fromEntries(V_BAYARTW.data.map(r=>[Number(r.bulan), Number(r.total_tunggakan_terbayar||0)])) : {};
  const tgkOf = ym => tgkSiap ? (tgkPerBulan[Number(ym.slice(5,7))]||0) : null;
  const totTgkBerjenjang = tgkSiap ? norm.reduce((s,r)=>s+(tgkOf(r.bulan)||0),0) : null;

  const bulanID = ym => {
    const [y,m] = ym.split('-');
    const nm = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'][(+m)-1] || m;
    return nm+' '+y;
  };

  let h = head;
  h += `<div class="kpis">
    ${V_kpi(V_fmt(totUnit),'Total Transaksi','kendaraan membayar (seluruh periode)','b')}
    ${V_kpi(V_rpS(totPokok),'Total Pokok PKB','pkb_pokok tahun berjalan · terkumpul dari pembayaran','a')}
    ${tgkSiap ? V_kpi(V_rpS(totPokok+totTgkBerjenjang),'Total Termasuk Tunggakan',
        'pokok + bea_pkb_tgk2-4 · tahun '+V_BAYAR.tahun,'a') : ''}
    ${V_kpi(V_rpS(totDenda),'Total Denda','terkumpul dari pembayaran','r')}
  </div>`;

  h += `<div class="sec"><h3>Pembayaran per Bulan</h3>
    <div class="vbar">
      <select id="bayar_thn"><option value="">Semua tahun</option>
        ${tahunAda.map(t=>`<option value="${t}" ${t===V_BAYAR.tahun?'selected':''}>${t}</option>`).join('')}</select>
      <button class="maptoggle" id="bayar_refresh">↻ Segarkan dari basis data</button>
    </div>`;

  if (!norm.length){
    h += `<div class="notebox" style="margin-top:10px">Belum ada pembayaran tercatat pada tabel transaksi_pkb untuk cakupan ini.</div></div>`;
    wrap.innerHTML = h;
  } else {
    /* grafik batang sederhana */
    const W=1000,H=180,pad=26,bw=(W-pad*2)/norm.length;
    let bars='';
    norm.forEach((r,i)=>{
      const bh=(r.unit/maxUnit)*(H-pad-20), x=pad+i*bw, y=H-20-bh;
      bars+=`<rect x="${x+1.5}" y="${y}" width="${Math.max(2,bw-3)}" height="${Math.max(1,bh)}" rx="2" fill="#0B9160">
        <title>${bulanID(r.bulan)}: ${V_fmt(r.unit)} transaksi · ${V_rpS(r.pokok)} pokok · ${V_rpS(r.denda)} denda</title></rect>`;
      if (i%3===0) bars+=`<text x="${x+bw/2}" y="${H-6}" text-anchor="middle" font-size="9" fill="#5A6E68" font-weight="600">${bulanID(r.bulan).replace(' ',"\\n")}</text>`;
    });
    h += `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="width:100%;height:180px;margin-top:8px">
      <line x1="${pad}" y1="${H-20}" x2="${W-pad}" y2="${H-20}" stroke="#DAE4E1" stroke-width="1"/>${bars}</svg>`;

    h += `<div class="vtablewrap" style="max-height:420px;margin-top:12px"><table class="vtable">
      <thead><tr><th>Bulan</th><th>Transaksi</th><th>Pokok PKB</th>${tgkSiap?'<th>Tunggakan Terbayar (tgk2-4)</th><th>Total</th>':''}</tr></thead><tbody>
      ${norm.slice().reverse().map(r=>{const tg=tgkOf(r.bulan);return `<tr>
        <td><b>${bulanID(r.bulan)}</b></td>
        <td class="num">${V_fmt(r.unit)}</td>
        <td class="num">${V_fmt(r.pokok)}</td>
        ${tgkSiap?`<td class="num">${V_fmt(tg)}</td><td class="num"><b>${V_fmt(r.pokok+tg)}</b></td>`:''}</tr>`;}).join('')}
      <tr style="font-weight:800;border-top:2px solid var(--line)">
        <td>TOTAL</td><td class="num">${V_fmt(totUnit)}</td>
        <td class="num">${V_fmt(totPokok)}</td>
        ${tgkSiap?`<td class="num">${V_fmt(totTgkBerjenjang)}</td><td class="num">${V_fmt(totPokok+totTgkBerjenjang)}</td>`:''}</tr>
      </tbody></table></div>
      <div style="font-size:10.5px;color:var(--muted);margin-top:9px">
        Sumber: tabel <b>transaksi_pkb</b> lewat fungsi <b>pembayaran_per_bulan()</b>${tgkSiap?' dan <b>ringkasan_transaksi_bulanan_v2()</b> (kolom Tunggakan Terbayar/Total)':''}.
        Angka bertambah setiap ada impor Transaksi PKB baru; tekan Segarkan untuk memuat ulang.
        ${!V_BAYAR.tahun ? '<br>Kolom Tunggakan Terbayar/Total hanya tampil kalau satu tahun dipilih (bukan "Semua tahun"), karena sumbernya (ringkasan_transaksi_bulanan_v2) dihitung per tahun.' : (!tgkSiap ? '<br>⚠ Kolom Tunggakan Terbayar/Total belum tampil untuk tahun ini -- klik Segarkan.' : '')}</div>
    </div>`;

    /* Kartu tambahan: pecah pembayaran per bulan jadi "tepat waktu"
       (pokok tahun berjalan murni, tidak ada tunggakan tahun lalu dalam
       transaksi yang sama) vs "tunggakan terbayar" (bagian tgk2/3/4 yang
       ikut dilunasi dalam transaksi yang sama). BEDA dari kartu
       "Realisasi Pembayaran — Tepat Waktu/Telat/Tunggakan" di halaman
       depan (itu klasifikasi berdasar SEBERAPA TELAT tgl_bayar vs
       awal_pkb; kartu ini klasifikasi berdasar ISI transaksinya sendiri
       -- apakah membayar tunggakan tahun lalu atau tidak). */
    if (!V_BAYARTW.siap && !V_BAYARTW.memuat && !V_BAYARTW.err){
      V_ambilBayarTW().then(()=>renderBayarBulan());
    }
    if (V_BAYARTW.siap && V_BAYARTW.data){
      const bt = Array.isArray(V_BAYARTW.data) ? V_BAYARTW.data : [];
      const namaBulan = ['','Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
      const totTW = bt.reduce((a,r)=>a+(r.total_tepat_waktu||0),0);
      const totTGKisi = bt.reduce((a,r)=>a+(r.total_tunggakan_terbayar||0),0);
      const totPokokTgk = bt.reduce((a,r)=>a+(r.total_pokok_dgn_tunggakan||0),0);
      const totDendaTW = bt.reduce((a,r)=>a+(r.total_denda||0),0);
      h += `<div class="sec"><h3>Pembayaran per Bulan — Tepat Waktu vs Tunggakan Terbayar</h3>
        <div class="d">Pecahan ISI TRANSAKSI (bukan seberapa telat bayarnya): <b>Tepat Waktu</b> = pokok tahun
         berjalan pada transaksi yang TIDAK membawa tunggakan tahun lalu (kolom tgk2/tgk3/tgk4 dari file impor
         kosong). <b>Tunggakan Terbayar</b> = akumulasi tgk2+tgk3+tgk4 yang ikut dilunasi bareng transaksi itu.
         <b>Pokok (dgn Tunggakan)</b> = pokok tahun berjalan PADA transaksi yang JUGA membawa tunggakan.
         ⚠ Data ini baru terisi lengkap untuk transaksi yang diimpor SETELAH kolom tunggakan dipisah —
         transaksi lama perlu diimpor ulang dari filenya supaya ikut terhitung di sini.</div>
        <div class="kpis">
          ${V_kpi(V_rpS(totTW),'Tepat Waktu (murni)','tidak ada tunggakan dalam transaksi','g')}
          ${V_kpi(V_rpS(totPokokTgk),'Pokok (dgn Tunggakan)','pokok pada transaksi yang jg bayar tunggakan','a')}
          ${V_kpi(V_rpS(totTGKisi),'Tunggakan Terbayar','tgk2+tgk3+tgk4 yang ikut dilunasi','r')}
          ${V_kpi(V_rpS(totDendaTW),'Denda','terkumpul dari pembayaran','b')}
        </div>
        <div class="vtablewrap" style="max-height:360px;margin-top:10px"><table class="vtable">
          <thead><tr><th>Bulan</th><th style="text-align:right">Transaksi</th>
            <th style="text-align:right">Tepat Waktu</th><th style="text-align:right">Pokok (dgn Tunggakan)</th>
            <th style="text-align:right">Tunggakan Terbayar</th><th style="text-align:right">Denda</th></tr></thead>
          <tbody>${bt.map(r=>`<tr>
              <td><b>${namaBulan[r.bulan]||r.bulan}</b></td>
              <td style="text-align:right">${V_fmt(r.unit)}</td>
              <td style="text-align:right">${V_rpS(r.total_tepat_waktu)}</td>
              <td style="text-align:right">${V_rpS(r.total_pokok_dgn_tunggakan)}</td>
              <td style="text-align:right;${r.total_tunggakan_terbayar>0?'font-weight:700;color:var(--red)':''}">${V_rpS(r.total_tunggakan_terbayar)}</td>
              <td style="text-align:right">${V_rpS(r.total_denda)}</td>
            </tr>`).join('')}
          </tbody></table></div>
      </div>`;
    } else if (V_BAYARTW.err){
      h += `<div class="sec"><div class="notebox" style="border-color:var(--red)">⚠ ${V_BAYARTW.err}</div></div>`;
    }
    wrap.innerHTML = h;

    const sel = document.getElementById('bayar_thn');
    if (sel) sel.onchange = async e => { V_BAYAR.tahun = e.target.value || null; V_BAYARTW.tahun = V_BAYAR.tahun; V_BAYARTW.siap = false; V_BAYARTW.err = ''; await Promise.all([V_ambilBayar(), V_ambilBayarTW()]); renderBayarBulan(); };
    const rf = document.getElementById('bayar_refresh');
    if (rf) rf.onclick = async ()=>{ rf.disabled=true; rf.textContent='Menyegarkan…'; V_BAYARTW.siap=false; V_BAYARTW.err=''; await Promise.all([V_ambilBayar(), V_ambilBayarTW()]); renderBayarBulan(); };
  }
}

/* ==== init ==== */
V_rebuildKecList();
V_setMode('perusahaan','mapview');
renderDB();
