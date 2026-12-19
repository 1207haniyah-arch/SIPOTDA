/* ============================================================================
   PATCH v61 -- Modul 3 (Database Perusahaan): tambah kolom "Asal Data" &
   "Kendaraan Terdaftar" pada tabel renderDB, plus sortir dengan klik header
   kolom (termasuk kolom-kolom lama). renderDB ditimpa lagi di sini mengikuti
   pola yang sudah dipakai sebelumnya (lihat komentar di baris ~2744), jadi
   TIDAK mengubah kode asli, hanya menambah lapisan baru di paling akhir.

   - "Asal Data" diambil dari field c.src yang sudah ada di data perusahaan
     (terisi otomatis saat impor Excel / OSS / histori kunjungan).
   - "Kendaraan Terdaftar" memakai fungsi pencocokan V_compVeh() yang sudah
     ada (dipakai juga di panel detail perusahaan), jadi logikanya konsisten
     dengan yang sudah berjalan -- termasuk toleransi typo nama perusahaan.
   ============================================================================ */
let V_COLSORT = { key: null, dir: 1 };

function V_dbSortVal(c, key) {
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
    case 'veh': {
      const v = (typeof V_compVeh === 'function') ? V_compVeh(c.n) : null;
      return v ? v.n : -1;
    }
    case 'status': return (typeof dataLevel === 'function') ? dataLevel(c) : 0;
    case 'upd': return c.upd || '';
    default: return '';
  }
}

renderDB = function () {
  const q = (document.getElementById('db_q').value || '').trim().toUpperCase();
  const kf = document.getElementById('db_kec').value, tf = document.getElementById('db_type').value,
        sf = document.getElementById('db_su').value;
  let list = V_compList().filter(c => (!q || c.n.includes(q)) && (!kf || c.k === kf) && (!tf || (+c[tf] > 0)) && (!sf || (c.su || "") === sf));

  const s = V_P.sort;
  if (V_COLSORT.key) {
    const key = V_COLSORT.key, dir = V_COLSORT.dir;
    list.sort((a, b) => {
      const va = V_dbSortVal(a, key), vb = V_dbSortVal(b, key);
      let cmp;
      if (typeof va === 'number' && typeof vb === 'number') cmp = va - vb;
      else cmp = String(va).localeCompare(String(vb));
      return (dir * cmp) || a.n.localeCompare(b.n);
    });
  } else if (s === 'tot') list.sort((a, b) => ((+b.ab + +b.kb + +b.air + +(b.bbm || 0)) - (+a.ab + +a.kb + +a.air + +(a.bbm || 0))) || a.n.localeCompare(b.n));
  else if (s) list.sort((a, b) => ((+b[s] || 0) - (+a[s] || 0)) || a.n.localeCompare(b.n));
  else list.sort((a, b) => a.n.localeCompare(b.n));

  const nPer = COMPANIES.filter(V_PERORANGAN).length;
  const sortLbl = { ab: 'Alat Berat', kb: 'Kend. Bermotor', air: 'Air Permukaan', bbm: 'Bahan Bakar', tot: 'total objek' }[s];
  document.getElementById('db_count').innerHTML =
    `${list.length} perusahaan${V_P.hidePer ? ` <span style="color:var(--muted)">(${nPer} Perorangan disembunyikan dari ${COMPANIES.length} total)</span>` : ` (total ${COMPANIES.length})`}.
     ${(!V_COLSORT.key && sortLbl) ? `Diurutkan menurut <b>potensi ${sortLbl}</b> terbesar. ` : ''}
     Kolom AB/KB/Air/BBM = objek terindikasi OSS (bukan unit). Unit riil diisi via Pendataan Lapangan.
     Klik judul kolom untuk mengurutkan tabel.`;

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
    const vehCell = veh
      ? `<span title="Dicocokkan dgn nama pemilik kendaraan (kemiripan ${vehPct}%)">${V_fmt(veh.n)} unit${veh.menunggak ? ` <span style="color:var(--red)">(${V_fmt(veh.menunggak)} nunggak)</span>` : ''}</span>`
      : '<span style="color:var(--muted)">-</span>';
    h += `<tr><td class="v-namacell" data-id="${c.id}" style="cursor:pointer;color:#2563EB;text-decoration:underline;text-decoration-style:dotted" title="Klik untuk lihat data perusahaan">${c.n}${c.origin === 'tambahan' ? ' <span class="mini" style="background:#DFA22B">baru</span>' : ''}</td>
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
    if (c && typeof showDetail === 'function') showDetail(c);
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
if (document.getElementById('db_table')) renderDB();
