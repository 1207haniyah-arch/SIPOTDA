/* ============================================================================
   PATCH v63 -- 4 perbaikan atas permintaan terbaru:

   1. FIX: kolom nama perusahaan di tabel Database Perusahaan belum bisa
      diklik secara VISUAL -- penyebabnya panel detail (#detail) berada di
      dalam <section id="mapview">, yang di-display:none kalau tab aktif
      bukan Peta. showDetail(c) tetap jalan (curDetail keisi, dbody keisi),
      tapi tidak kelihatan karena parent-nya tersembunyi. Solusi: saat klik
      nama di tab Database Perusahaan, aplikasi pindah dulu ke tab Peta baru
      panggil showDetail -- konsisten dgn cara panel ini dipakai di tempat
      lain, tidak perlu bikin panel duplikat baru.

   2. Grouping duplikat nama perusahaan (termasuk typo) jadi SATU baris di
      tabel Database Perusahaan, memakai infrastruktur alias yang SUDAH ADA
      (V_resolveKey/V_ALIAS/V_gabungkanNama, dibangun di Modul 1/2/3).
      Ditambahkan juga tombol "Tinjau kemungkinan duplikat" yang memakai
      V_saranDuplikat() (deteksi mirip + toleransi typo, dgn pengecualian
      angka pembeda spt "DAP" vs "DAP 2") supaya data LAMA yang belum
      digabung bisa ditinjau & dikonfirmasi manual.

   3. Cek duplikat juga dipasang di jalur EDIT (sebelumnya hanya jalur
      tambah baru yang dicek) -- kalau hasil edit nama ternyata sama dengan
      perusahaan lain, muncul konfirmasi untuk menggabungkan.

   4. Pencocokan Kendaraan Bermotor sekarang bisa multi-kandidat (bukan cuma
      ambil 1 hasil terbaik otomatis) -- ditampilkan di panel detail kalau
      cocoknya tidak 100%, pengguna pilih mana yang benar, dan pilihannya
      diingat (tersimpan) supaya kendaraan itu otomatis kehitung ke
      perusahaan tsb selanjutnya.

   Semua ditambahkan lewat WRAP/override ulang (pola yang sudah dipakai di
   seluruh file ini), tidak menyentuh kode asli maupun patch-patch sebelumnya.
   ============================================================================ */

/* ---------------------------------------------------------------------------
   4a. Tautan manual "kendaraan ini milik perusahaan ini" -- override V_compVeh
       supaya tautan yang sudah dikonfirmasi user didahulukan drpd pencocokan
       otomatis. Disimpan terpisah dari V_ALIAS (beda semantik: ini menautkan
       ke pemilik pada basis KENDARAAN, bukan menggabung 2 nama perusahaan).
   --------------------------------------------------------------------------- */
const V_KBLINKKEY = 'sipotda_kb_link_v1';
let V_KBLINK = (function () { try { return JSON.parse(localStorage.getItem(V_KBLINKKEY)) || {}; } catch (e) { return {}; } })();
function V_saveKBLink() { try { localStorage.setItem(V_KBLINKKEY, JSON.stringify(V_KBLINK)); } catch (e) {} }

function V_ownCandidates(nama, max) {
  max = max || 5;
  const k = V_normOwn(nama);
  if (!k || k.length < 5) return [];
  const TOK = V_buildTok(), cand = {};
  k.split(' ').forEach(t => { if (t.length < 4) return; (TOK[t] || []).forEach(ok => cand[ok] = (cand[ok] || 0) + 1); });
  const scored = [];
  let cnt = 0;
  for (const ok in cand) { if (++cnt > 800) break; const sc = V_sim(k, ok); if (sc >= 0.55) scored.push({ key: ok, score: sc }); }
  if (VOWN[k]) scored.unshift({ key: k, score: 1 });
  scored.sort((a, b) => b.score - a.score);
  const seen = new Set(), out = [];
  for (const s of scored) { if (seen.has(s.key)) continue; seen.add(s.key); out.push(s); if (out.length >= max) break; }
  return out;
}

const V_compVehOtomatis = V_compVeh;
V_compVeh = function (nama) {
  const key = V_resolveKey(nama);
  const linked = V_KBLINK[key];
  if (linked && VOWN[linked]) {
    const o = VOWN[linked];
    return { n: o.n, pokok: o.pokok, denda: o.denda, menunggak: o.mn, tunggakanRp: o.mnrp, kec: o.kec, nopol: o.np || [], nama: o.nm, match: { key: linked, score: 1, exact: true, manual: true } };
  }
  return V_compVehOtomatis(nama);
};

/* ---------------------------------------------------------------------------
   4b. Panel pemilihan kandidat kendaraan -- ditambahkan di bawah kotak
       "KENDARAAN BERMOTOR TERDAFTAR" yang sudah ada, hanya muncul kalau
       belum ada tautan manual & kecocokan otomatis tidak 100% (atau tidak
       ketemu sama sekali).
   --------------------------------------------------------------------------- */
const V_showDetailSblmV63 = showDetail;
showDetail = function (c) {
  V_showDetailSblmV63(c);
  if (!c) return;
  const host = document.getElementById('dbody'); if (!host) return;
  const key = V_resolveKey(c.n);
  const sudahManual = !!(V_KBLINK[key] && VOWN[V_KBLINK[key]]);
  const v = V_compVeh(c.n);
  const perluPilih = !sudahManual && (!v || !v.match || !v.match.exact);
  if (!perluPilih) return;
  const kandidat = V_ownCandidates(c.n, 5).filter(x => !v || x.key !== (v.match && v.match.key));
  if (v && v.match && !kandidat.some(x => x.key === v.match.key)) kandidat.unshift({ key: v.match.key, score: v.match.score });
  const div = document.createElement('div');
  if (!kandidat.length) {
    div.innerHTML = `<div style="font-size:9.5px;color:var(--muted);margin-top:4px">Tidak ada kandidat pemilik kendaraan lain yang cukup mirip untuk disarankan.</div>`;
    host.appendChild(div); return;
  }
  div.innerHTML = `<div style="font-size:10.5px;color:var(--ink);margin-top:8px;font-weight:700">🔎 Pilih pemilik kendaraan yang benar (kecocokan belum 100%)</div>
   <div style="font-size:9.5px;color:var(--muted);margin-bottom:5px">Kalau salah satu ini memang perusahaan yang sama, klik untuk menautkan -- kendaraannya akan ikut terhitung ke perusahaan ini seterusnya.</div>
   <div id="v_kbcand"></div>`;
  host.appendChild(div);
  const box = div.querySelector('#v_kbcand');
  kandidat.forEach(cand => {
    const o = VOWN[cand.key]; if (!o) return;
    const row = document.createElement('div');
    row.className = 'vehbox'; row.style.marginBottom = '5px'; row.style.cursor = 'pointer';
    row.innerHTML = `<div class="vrow"><span style="font-size:11px">${o.nm} <span class="tag soon" style="font-size:9px">~${Math.round(cand.score * 100)}%</span></span>
      <span class="vv">${V_fmt(o.n)} unit</span></div>`;
    row.title = 'Klik untuk menautkan perusahaan ini ke pemilik kendaraan tersebut';
    row.onclick = () => {
      V_KBLINK[key] = cand.key; V_saveKBLink();
      showDetail(c);
      if (typeof renderDB === 'function') renderDB();
    };
    box.appendChild(row);
  });
  if (sudahManual || v) {
    const reset = document.createElement('button');
    reset.className = 'fbtn sec'; reset.style.marginTop = '5px'; reset.style.fontSize = '10.5px';
    reset.textContent = '↺ Kembalikan ke pencocokan otomatis';
    reset.onclick = () => { delete V_KBLINK[key]; V_saveKBLink(); showDetail(c); if (typeof renderDB === 'function') renderDB(); };
    box.appendChild(reset);
  }
};

/* ---------------------------------------------------------------------------
   3. Cek duplikat juga di jalur EDIT (bukan cuma tambah baru) -- override
      ulang tombol pe_save (menimpa versi Modul 3 sebelumnya yg cuma
      mengecek di jalur tambah baru).
   --------------------------------------------------------------------------- */
(function () {
  const btn = document.getElementById('pe_save');
  if (!btn) return;
  btn.onclick = () => {
    const nama = PE('pe_nama').value.trim();
    if (!nama) { alert('Nama wajib diisi'); return; }
    if (!PE('pe_kec').value) { alert('Kecamatan wajib dipilih'); return; }
    const id = PE('pe_id').value;
    const kont = PE('pe_kontak').value.trim();
    const fields = {
      n: nama.toUpperCase(), k: PE('pe_kec').value, a: PE('pe_alamat').value.trim(), bu: PE('pe_bu').value.trim(),
      j: PE('pe_jenis').value.trim(), tel: kont, ab: +PE('pe_ab').value || 0, kb: +PE('pe_kb').value || 0,
      air: +PE('pe_air').value || 0, bbm: +PE('pe_bbm').value || 0, upd: todayStr()
    };
    if (id) {
      /* jalur EDIT (baik perusahaan dasar maupun yg ditambahkan manual) --
         kalau nama baru hasil edit ternyata sama dgn perusahaan LAIN,
         tawarkan penggabungan (alias), bukan langsung disimpan begitu saja. */
      const kBaru = V_kunciWP(nama), kResolvedBaru = V_resolveKey(nama);
      const dupe = COMPANIES.find(c => c.id !== id && (V_kunciWP(c.n) === kBaru || V_resolveKey(c.n) === kResolvedBaru));
      if (dupe) {
        const gabung = confirm(`Nama hasil edit "${nama}" sepertinya sama dengan perusahaan lain yang sudah ada: "${dupe.n}".\n\nKlik OK untuk MENGGABUNGKAN (keduanya akan tampil sebagai satu baris di Database Perusahaan; data tetap tersimpan, tidak ada yang hilang), atau Cancel untuk tetap menyimpan sebagai entri terpisah.`);
        if (gabung) { V_gabungkanNama(dupe.n, [nama]); }
      }
      if (id.startsWith('b')) POT.edits[id] = { ...(POT.edits[id] || {}), ...fields };
      else { const i = POT.added.findIndex(x => x.id === id); if (i >= 0) POT.added[i] = { ...POT.added[i], ...fields, id }; }
    } else {
      const kw = V_kunciWP(nama);
      const kResolved = V_resolveKey(nama);
      const existing = COMPANIES.find(c => V_kunciWP(c.n) === kw || V_resolveKey(c.n) === kResolved);
      if (existing) {
        const gabung = confirm(`Perusahaan "${existing.n}" sepertinya sudah ada di database (kemungkinan cuma beda penulisan dengan "${nama}").\n\nKlik OK untuk MEMPERBARUI data perusahaan yang sudah ada itu (disarankan, supaya tidak dobel), atau Cancel untuk tetap membuat entri terpisah.`);
        if (gabung) {
          if (existing.origin === 'base') POT.edits[existing.id] = { ...(POT.edits[existing.id] || {}), ...fields };
          else { const i = POT.added.findIndex(x => x.id === existing.id); if (i >= 0) POT.added[i] = { ...POT.added[i], ...fields, id: existing.id }; }
          savePot(); buildCompanies(); document.getElementById('poteditor').classList.remove('open'); refreshAll();
          alert('Data perusahaan yang sudah ada diperbarui: ' + existing.n);
          return;
        }
      }
      POT.added.push({ ...fields, id: 'u' + Date.now(), bbm: 0, u: 0, det: [] });
    }
    savePot(); buildCompanies(); document.getElementById('poteditor').classList.remove('open'); refreshAll();
    alert('Data potensi tersimpan: ' + nama);
  };
})();

/* ---------------------------------------------------------------------------
   2. renderDB ditimpa ULANG (lapisan ke-3, mengikuti pola yg sudah ada) --
      menambahkan: (a) grouping baris yg sudah dialiaskan jadi satu baris,
      (b) fix klik nama supaya pindah ke tab Peta dulu baru showDetail,
      (c) tombol "Tinjau kemungkinan duplikat".
   --------------------------------------------------------------------------- */
function V_dbSortValV63(c, key) {
  switch (key) {
    case 'nama': return c.n || '';
    case 'bu': return c.bu || '';
    case 'su': return c.su || '';
    case 'kec': return c.k || '';
    case 'jenis': return c.j || '';
    case 'ab': return +c.ab || 0;
    case 'kb': return +c.kb || 0;
    case 'air': return +c.air || 0;
    case 'bbm': return +c.bbm || 0;
    case 'src': return c.src || '';
    case 'veh': { const v = (typeof V_compVeh === 'function') ? V_compVeh(c.n) : null; return v ? v.n : -1; }
    case 'status': return (typeof dataLevel === 'function') ? dataLevel(c) : 0;
    case 'upd': return c.upd || '';
    default: return '';
  }
}

/* kelompokkan baris yg sudah dialiaskan (V_gabungkanNama) jadi satu baris
   gabungan -- angka OSS (AB/KB/Air/BBM) dijumlahkan, nama dipakai yg
   kanonik kalau sudah ditentukan lewat "Tinjau kemungkinan duplikat". */
function V_dbKelompokkan(list) {
  const grp = {};
  list.forEach(c => { const k = V_resolveKey(c.n); (grp[k] || (grp[k] = [])).push(c); });
  return Object.keys(grp).map(k => {
    const members = grp[k];
    if (members.length === 1) return members[0];
    const kanonik = V_namaKanonik(k);
    const rep = members.slice().sort((a, b) => (b.origin === 'base' ? 1 : 0) - (a.origin === 'base' ? 1 : 0) || (b.n || '').length - (a.n || '').length)[0];
    return {
      ...rep,
      n: kanonik || rep.n,
      ab: members.reduce((s, m) => s + (+m.ab || 0), 0),
      kb: members.reduce((s, m) => s + (+m.kb || 0), 0),
      air: members.reduce((s, m) => s + (+m.air || 0), 0),
      bbm: members.reduce((s, m) => s + (+m.bbm || 0), 0),
      _anggota: members
    };
  });
}

renderDB = function () {
  const q = (document.getElementById('db_q').value || '').trim().toUpperCase();
  const kf = document.getElementById('db_kec').value, tf = document.getElementById('db_type').value,
        sf = document.getElementById('db_su').value;
  let list = V_compList().filter(c => (!q || c.n.includes(q)) && (!kf || c.k === kf) && (!tf || (+c[tf] > 0)) && (!sf || (c.su || "") === sf));
  list = V_dbKelompokkan(list);

  const s = V_P.sort;
  if (V_COLSORT.key) {
    const key = V_COLSORT.key, dir = V_COLSORT.dir;
    list.sort((a, b) => {
      const va = V_dbSortValV63(a, key), vb = V_dbSortValV63(b, key);
      let cmp;
      if (typeof va === 'number' && typeof vb === 'number') cmp = va - vb;
      else cmp = String(va).localeCompare(String(vb));
      return (dir * cmp) || a.n.localeCompare(b.n);
    });
  } else if (s === 'tot') list.sort((a, b) => ((+b.ab + +b.kb + +b.air + +(b.bbm || 0)) - (+a.ab + +a.kb + +a.air + +(a.bbm || 0))) || a.n.localeCompare(b.n));
  else if (s) list.sort((a, b) => ((+b[s] || 0) - (+a[s] || 0)) || a.n.localeCompare(b.n));
  else list.sort((a, b) => a.n.localeCompare(b.n));

  const nPer = COMPANIES.filter(V_PERORANGAN).length;
  const nGabung = list.filter(c => c._anggota).length;
  const sortLbl = { ab: 'Alat Berat', kb: 'Kend. Bermotor', air: 'Air Permukaan', bbm: 'Bahan Bakar', tot: 'total objek' }[s];
  document.getElementById('db_count').innerHTML =
    `${list.length} perusahaan${V_P.hidePer ? ` <span style="color:var(--muted)">(${nPer} Perorangan disembunyikan dari ${COMPANIES.length} total)</span>` : ` (total ${COMPANIES.length})`}
     ${nGabung ? ` · <span style="color:#2563EB">${nGabung} baris gabungan dari beberapa entri duplikat</span>` : ''}.
     ${(!V_COLSORT.key && sortLbl) ? `Diurutkan menurut <b>potensi ${sortLbl}</b> terbesar. ` : ''}
     Kolom AB/KB/Air/BBM = objek terindikasi OSS (bukan unit). Unit riil diisi via Pendataan Lapangan.
     Klik judul kolom untuk mengurutkan tabel. <button id="db_reviewdupe" class="fbtn sec" style="font-size:10.5px;padding:3px 9px;margin-left:4px">🔗 Tinjau kemungkinan duplikat</button>`;

  const arrow = k => V_COLSORT.key === k ? (V_COLSORT.dir > 0 ? ' \u25B2' : ' \u25BC') : '';
  const th = (key, label, extraStyle) => `<th class="v-sortable" data-sortkey="${key}"${extraStyle ? ` style="${extraStyle}"` : ''}>${label}${arrow(key)}</th>`;

  let h = `<thead><tr>${th('nama', 'Nama Perusahaan')}${th('bu', 'Badan Usaha')}${th('su', 'Skala Usaha')}${th('kec', 'Kecamatan')}
    ${th('jenis', 'Jenis Usaha (KBLI/Sektor)')}
    ${th('ab', 'AB', s === 'ab' ? 'background:var(--gold);color:#231806' : '')}
    ${th('kb', 'KB', s === 'kb' ? 'background:var(--gold);color:#231806' : '')}
    ${th('air', 'Air', s === 'air' ? 'background:var(--gold);color:#231806' : '')}
    ${th('bbm', 'BBM', s === 'bbm' ? 'background:var(--gold);color:#231806' : '')}
    ${th('src', 'Asal Data')}
    ${th('veh', 'Kendaraan Terdaftar')}
    ${th('status', 'Status')}${th('upd', 'Update')}<th></th></tr></thead><tbody>`;
  list.slice(0, 600).forEach(c => {
    const hi = v => s && s !== 'tot' ? ' style="font-weight:800;color:var(--ink)"' : '';
    const veh = (typeof V_compVeh === 'function') ? V_compVeh(c.n) : null;
    const vehPct = (veh && veh.match && veh.match.score) ? Math.round(veh.match.score * 100) : (veh ? 100 : null);
    const vehManual = veh && veh.match && veh.match.manual;
    const vehCell = veh
      ? `<span title="${vehManual ? 'Ditautkan manual' : `Dicocokkan dgn nama pemilik kendaraan (kemiripan ${vehPct}%)`}">${V_fmt(veh.n)} unit${veh.menunggak ? ` <span style="color:var(--red)">(${V_fmt(veh.menunggak)} nunggak)</span>` : ''}${vehManual ? ' 🔗' : ''}</span>`
      : '<span style="color:var(--muted)">-</span>';
    const gabungTag = c._anggota ? ` <span class="mini" style="background:#2563EB" title="Digabung dari: ${c._anggota.map(m => m.n).join(' · ').replace(/"/g, '&quot;')}">${c._anggota.length}× digabung</span>` : '';
    h += `<tr><td class="v-namacell" data-id="${c.id}" style="cursor:pointer;color:#2563EB;text-decoration:underline;text-decoration-style:dotted" title="Klik untuk lihat data perusahaan">${c.n}${gabungTag}${c.origin === 'tambahan' ? ' <span class="mini" style="background:#DFA22B">baru</span>' : ''}</td>
     <td>${c.bu || '-'}</td><td>${c.su || '-'}</td><td>${c.k || '-'}</td><td style="max-width:280px">${c.j || '-'}</td>
     <td class="num"${s === 'ab' ? hi() : ''}>${c.ab}</td><td class="num"${s === 'kb' ? hi() : ''}>${c.kb}</td>
     <td class="num"${s === 'air' ? hi() : ''}>${c.air}</td><td class="num"${s === 'bbm' ? hi() : ''}>${c.bbm || 0}</td>
     <td style="font-size:10.5px">${c.src || '<span style="color:var(--muted)">-</span>'}</td>
     <td class="num">${vehCell}</td>
     <td><span class="mini" style="background:${dataLevel(c) === 2 ? '#0B9160' : dataLevel(c) === 1 ? '#DFA22B' : '#94A3B8'}">${dataLevel(c) === 2 ? 'TERDATA' : dataLevel(c) === 1 ? 'HISTORI' : 'BELUM'}</span></td>
     <td style="font-size:10px;color:var(--muted)">${c.upd || '-'}</td>
     <td><button class="ed" data-id="${c.id}">\u270F\uFE0F</button></td></tr>`;
  });
  h += `</tbody>`;
  const t = document.getElementById('db_table'); t.innerHTML = h;
  t.querySelectorAll('.ed').forEach(b => b.onclick = () => openPotEditor(compById[b.dataset.id]));
  t.querySelectorAll('.v-namacell').forEach(el => el.onclick = () => {
    const c = compById[el.dataset.id];
    if (!c) return;
    if (typeof switchView === 'function') switchView('mapview');
    if (typeof showDetail === 'function') showDetail(c);
  });
  t.querySelectorAll('th.v-sortable').forEach(el => {
    el.style.cursor = 'pointer';
    el.onclick = () => {
      const k = el.dataset.sortkey;
      if (V_COLSORT.key === k) V_COLSORT.dir *= -1; else { V_COLSORT.key = k; V_COLSORT.dir = 1; }
      renderDB();
    };
  });
  renderDBUpd();

  const reviewBtn = document.getElementById('db_reviewdupe');
  if (reviewBtn) reviewBtn.onclick = V_bukaReviewDuplikat;

  /* keterangan keterhubungan dengan basis kendaraan */
  const host = document.getElementById('db_count');
  if (host && !document.getElementById('db_vehnote')) {
    const A = VEH.byOwn.Swasta || { n: 0, pokok: 0 }, B = VEH.byOwn.BUMN || { n: 0, pokok: 0 }, C = VEH.byOwn.Pemerintah || { n: 0, pokok: 0 };
    host.insertAdjacentHTML('afterend',
      `<div id="db_vehnote" class="sumstrip est" style="margin:6px 0">\uD83D\uDE97 <b>Keterhubungan dengan basis kendaraan.</b>
       ${V_fmt(VEH.meta.total)} kendaraan terdaftar; ${V_fmt(A.n + B.n + C.n)} atas nama badan usaha/instansi
       dengan potensi PKB ${V_rpS(A.pokok + B.pokok + C.pokok)}. Rincian per perusahaan ada di panel detail masing-masing.</div>`);
  }
};

/* ---------------------------------------------------------------------------
   2b. Reviewer duplikat -- pakai V_saranDuplikat() yg sudah ada (Levenshtein
       + toleransi typo, angka pembeda spt "DAP"/"DAP 2" TIDAK disarankan
       gabung). Ditampilkan lewat modal sederhana; konfirmasi manual per
       kelompok, tidak ada yg otomatis digabung.
   --------------------------------------------------------------------------- */
function V_bukaReviewDuplikat() {
  const keys = COMPANIES.map(c => V_kunciWP(c.n));
  const grup = V_saranDuplikat(keys, null).filter(g => {
    /* buang kelompok yg semua anggotanya sudah 1 kunci resolve (sudah pernah digabung) */
    const resolved = new Set(g.map(x => V_resolveKey(x.nama)));
    return resolved.size > 1;
  });
  let overlay = document.getElementById('v_dupeoverlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'v_dupeoverlay';
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(20,20,25,.55);z-index:3000;display:flex;align-items:center;justify-content:center;padding:16px';
    document.body.appendChild(overlay);
  }
  const isi = !grup.length
    ? `<div style="padding:16px;font-size:12.5px;color:var(--muted)">Tidak ada kemungkinan duplikat baru terdeteksi saat ini. 👍</div>`
    : grup.map((g, i) => `
      <div style="border:1px solid var(--line);border-radius:10px;padding:10px;margin-bottom:8px">
       <div style="font-size:11px;color:var(--muted);margin-bottom:4px">Kemungkinan duplikat (${g.length} entri):</div>
       ${g.map(x => `<div style="font-size:12px;padding:2px 0">• ${x.nama}</div>`).join('')}
       <div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap">
        ${g.map((x, j) => `<button class="fbtn pri v_dupe_pilih" data-grp="${i}" data-idx="${j}" style="font-size:10.5px;padding:5px 9px">Gabungkan → jadikan "${x.nama.length > 28 ? x.nama.slice(0, 28) + '…' : x.nama}"</button>`).join('')}
       </div>
      </div>`).join('');
  overlay.innerHTML = `<div style="background:#fff;border-radius:14px;max-width:560px;width:100%;max-height:82vh;overflow:auto;padding:16px">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
     <b style="font-size:14px">🔗 Tinjau Kemungkinan Duplikat Nama Perusahaan</b>
     <button id="v_dupeclose" class="fbtn sec" style="font-size:12px;padding:4px 10px">✕ Tutup</button>
    </div>
    <div style="font-size:10.5px;color:var(--muted);margin-bottom:10px">Terdeteksi lewat kemiripan ejaan (toleransi typo ringan). Angka pembeda seperti "DAP" vs "DAP 2" TIDAK disarankan gabung. Klik salah satu nama untuk menjadikannya nama kanonik -- entri lain di kelompok itu akan tampil sebagai satu baris dengannya, datanya tetap tersimpan.</div>
    ${isi}
   </div>`;
  overlay.style.display = 'flex';
  document.getElementById('v_dupeclose').onclick = () => { overlay.style.display = 'none'; };
  overlay.onclick = e => { if (e.target === overlay) overlay.style.display = 'none'; };
  overlay.querySelectorAll('.v_dupe_pilih').forEach(b => {
    b.onclick = () => {
      const gi = +b.dataset.grp, ji = +b.dataset.idx;
      const g = grup[gi];
      const kanonik = g[ji];
      const variasi = g.filter((_, k) => k !== ji).map(x => x.nama);
      V_gabungkanNama(kanonik.nama, variasi);
      overlay.style.display = 'none';
      if (typeof renderDB === 'function') renderDB();
      alert(`Digabungkan ke "${kanonik.nama}". Cek tabel Database Perusahaan -- entri-entri terkait sekarang tampil sebagai satu baris.`);
    };
  });
}

if (document.getElementById('db_table')) renderDB();
