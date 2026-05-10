import { useEffect, useRef, useState } from "react";
import Chart from "chart.js/auto";

// Deteksi bulan & tahun dari nama file: assets_report_04_2026__1_.csv
function parsePeriodFromFilename(filename) {
  const m = filename.match(/assets_report_(\d{2})_(\d{4})/i);
  if (m) {
    return { month: parseInt(m[1]), year: parseInt(m[2]), label: formatPeriod(parseInt(m[1]), parseInt(m[2])) };
  }
  const m2 = filename.match(/(\d{2})_(\d{4})/);
  if (m2) return { month: parseInt(m2[1]), year: parseInt(m2[2]), label: formatPeriod(parseInt(m2[1]), parseInt(m2[2])) };
  return { month: 0, year: 0, label: filename };
}

function formatPeriod(month, year) {
  if (!month || !year) return 'Unknown';
  return new Date(year, month - 1).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
}

function periodKey(month, year) {
  return `${year}-${String(month).padStart(2, '0')}`;
}

function parseCSV(text, filename) {
  const { month, year, label } = parsePeriodFromFilename(filename);
  const lines = text.trim().split(/\r?\n/);
  const header = lines[0].split(',').map(h => h.trim().replace(/^"|"$/g, ''));

  const idxOf = (keyword) =>
    header.findIndex(h => h.toLowerCase().includes(keyword.toLowerCase()));

  const iType = idxOf('asset type');
  const iFile = idxOf('file name');
  const iDesc = idxOf('description');
  const iUrl  = idxOf('public url');
  const iDown = idxOf('downloads');
  const iEarn = idxOf('earnings');

  function splitLine(line) {
    const result = [];
    let cur = '', inQ = false;
    for (let c of line) {
      if (c === '"') { inQ = !inQ; }
      else if (c === ',' && !inQ) { result.push(cur); cur = ''; }
      else cur += c;
    }
    result.push(cur);
    return result.map(s => s.trim());
  }

  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    const cols = splitLine(lines[i]);
    const get = (idx) => idx >= 0 ? (cols[idx] || '').replace(/^"|"$/g, '').trim() : '';

    const earning   = parseFloat(get(iEarn)) || 0;
    const downloads = parseInt(get(iDown)) || 0;
    if (earning === 0 && downloads === 0) continue;

    rows.push({
      type:      get(iType) || 'photo',
      file:      get(iFile),
      desc:      get(iDesc),
      url:       get(iUrl),
      downloads,
      earning,
      month,
      year,
      period:    label,
      periodKey: periodKey(month, year),
    });
  }
  return rows;
}

const TYPE_COLORS = {
  vector: { bg: '#E6F1FB', color: '#185FA5' },
  photo:  { bg: '#E1F5EE', color: '#0F6E56' },
  psd:    { bg: '#EEEDFE', color: '#3C3489' },
};

const MONTH_COLORS = [
  '#1273EB','#0F6E56','#3C3489','#D85A30','#1D9E75',
  '#8B5CF6','#EC4899','#F59E0B','#10B981','#EF4444','#6366F1','#14B8A6'
];

function Badge({ type }) {
  const s = TYPE_COLORS[type?.toLowerCase()] || { bg: '#f0f0f0', color: '#555' };
  return (
    <span style={{
      padding: '2px 8px', borderRadius: 20, fontSize: 11, fontWeight: 500,
      background: s.bg, color: s.color, textTransform: 'capitalize', whiteSpace: 'nowrap'
    }}>{type}</span>
  );
}

const th = { textAlign: 'left', padding: '8px 6px', borderBottom: '1px solid #eee', color: '#888', fontWeight: 500, fontSize: 11 };
const td = { padding: '9px 6px', color: '#111' };
const btnPg = { fontSize: 12, padding: '5px 12px', borderRadius: 6, border: '1px solid #ddd', cursor: 'pointer', background: '#fff' };
const card = { background: '#fff', border: '1px solid #eee', borderRadius: 12, padding: '1rem 1.25rem' };

export default function App() {
  const [allData, setAllData]         = useState([]);
  const [loadedFiles, setLoadedFiles] = useState([]);
  const [filterPeriod, setFilterPeriod] = useState('all');
  const [filterType, setFilterType]   = useState('all');
  const [sortBy, setSortBy]           = useState('earn-desc');
  const [page, setPage]               = useState(1);
  const PER_PAGE = 20;

  const chartMonthRef  = useRef(null);
  const chartTypeRef   = useRef(null);
  const chartMonthInst = useRef(null);
  const chartTypeInst  = useRef(null);

  const periods = [...new Map(
    allData.map(d => [d.periodKey, { key: d.periodKey, label: d.period, month: d.month, year: d.year }])
  ).values()].sort((a, b) => a.key.localeCompare(b.key));

  const types = [...new Set(allData.map(d => d.type))].sort();

  const baseFiltered = allData
    .filter(d => filterPeriod === 'all' || d.periodKey === filterPeriod)
    .filter(d => filterType === 'all' || d.type === filterType);

  const filtered = [...baseFiltered].sort((a, b) => {
    if (sortBy === 'earn-desc') return b.earning - a.earning;
    if (sortBy === 'earn-asc')  return a.earning - b.earning;
    if (sortBy === 'dl-desc')   return b.downloads - a.downloads;
    if (sortBy === 'dl-asc')    return a.downloads - b.downloads;
    return 0;
  });

  const totalPages = Math.ceil(filtered.length / PER_PAGE);
  const paginated  = filtered.slice((page - 1) * PER_PAGE, page * PER_PAGE);

  const totalEarning   = baseFiltered.reduce((s, d) => s + d.earning, 0);
  const totalDownloads = baseFiltered.reduce((s, d) => s + d.downloads, 0);
  const totalAssets    = baseFiltered.length;
  const avgEarn        = totalAssets ? totalEarning / totalAssets : 0;

  const top5   = [...baseFiltered].sort((a, b) => b.earning - a.earning).slice(0, 5);
  const maxTop = top5[0]?.earning || 1;

  // Charts update setiap allData berubah
  useEffect(() => {
    if (!allData.length || !chartMonthRef.current || !chartTypeRef.current) return;

    // Bar: earning per bulan
    const byPeriod = {};
    allData.forEach(d => { byPeriod[d.periodKey] = (byPeriod[d.periodKey] || 0) + d.earning; });
    const pKeys = Object.keys(byPeriod).sort();
    const pLabels = pKeys.map(k => {
      const found = periods.find(p => p.key === k);
      return found ? new Date(found.year, found.month - 1).toLocaleDateString('id-ID', { month: 'short', year: '2-digit' }) : k;
    });

    if (chartMonthInst.current) chartMonthInst.current.destroy();
    chartMonthInst.current = new Chart(chartMonthRef.current, {
      type: 'bar',
      data: {
        labels: pLabels,
        datasets: [{
          label: 'Earning (EUR)',
          data: pKeys.map(k => parseFloat(byPeriod[k].toFixed(4))),
          backgroundColor: pKeys.map((_, i) => MONTH_COLORS[i % MONTH_COLORS.length]),
          borderRadius: 5,
          borderSkipped: false,
        }]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          y: { ticks: { callback: v => '€' + v.toFixed(2), font: { size: 10 } }, grid: { color: 'rgba(0,0,0,0.05)' } },
          x: { ticks: { font: { size: 11 }, maxRotation: 0, autoSkip: false }, grid: { display: false } }
        }
      }
    });

    // Doughnut: by type
    const byType = {};
    allData.forEach(d => { byType[d.type] = (byType[d.type] || 0) + d.earning; });
    const typeKeys = Object.keys(byType);

    if (chartTypeInst.current) chartTypeInst.current.destroy();
    chartTypeInst.current = new Chart(chartTypeRef.current, {
      type: 'doughnut',
      data: {
        labels: typeKeys.map(t => t.charAt(0).toUpperCase() + t.slice(1)),
        datasets: [{
          data: typeKeys.map(t => parseFloat(byType[t].toFixed(4))),
          backgroundColor: typeKeys.map(t => TYPE_COLORS[t]?.bg || '#eee'),
          borderColor: typeKeys.map(t => TYPE_COLORS[t]?.color || '#888'),
          borderWidth: 1.5,
        }]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: {
          legend: { position: 'bottom', labels: { font: { size: 11 }, padding: 12 } },
          tooltip: { callbacks: { label: ctx => ` €${ctx.parsed.toFixed(4)}` } }
        },
        cutout: '65%',
      }
    });
  }, [allData]);

  function handleFiles(fileList) {
    const files = Array.from(fileList);
    if (!files.length) return;

    let processed = 0;
    const newRows = [];
    const newLoaded = [];

    files.forEach(file => {
      const reader = new FileReader();
      reader.onload = ev => {
        const rows = parseCSV(ev.target.result, file.name);
        if (!rows.length) {
          processed++;
          return;
        }
        const key = rows[0]?.periodKey || file.name;
        newRows.push(...rows);
        newLoaded.push({
          key,
          filename: file.name,
          period:   rows[0]?.period || file.name,
          rowCount: rows.length,
          earning:  rows.reduce((s, d) => s + d.earning, 0),
        });

        processed++;
        if (processed === files.length) {
          // Replace bulan yang sama, tambah yang baru
          setAllData(prev => {
            const newKeys = new Set(newRows.map(r => r.periodKey));
            return [...prev.filter(r => !newKeys.has(r.periodKey)), ...newRows];
          });
          setLoadedFiles(prev => {
            const newKeys = new Set(newLoaded.map(f => f.key));
            return [...prev.filter(f => !newKeys.has(f.key)), ...newLoaded]
              .sort((a, b) => a.key.localeCompare(b.key));
          });
          setPage(1);
        }
      };
      reader.readAsText(file);
    });
  }

  function removeFile(key) {
    setAllData(prev => prev.filter(d => d.periodKey !== key));
    setLoadedFiles(prev => prev.filter(f => f.key !== key));
    if (filterPeriod === key) setFilterPeriod('all');
    setPage(1);
  }

  const hasData = allData.length > 0;

  return (
    <div style={{ padding: '1.5rem', fontFamily: 'system-ui, sans-serif', maxWidth: 1100, margin: '0 auto', color: '#111' }}>

      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.25rem', flexWrap: 'wrap', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ width: 38, height: 38, background: '#1273EB', borderRadius: 9, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20 }}>🖼️</div>
          <div>
            <div style={{ fontSize: 17, fontWeight: 600 }}>Freepik Contributor</div>
            <div style={{ fontSize: 12, color: '#888' }}>Laporan Penjualan Aset</div>
          </div>
        </div>
        <label style={{
          fontSize: 13, cursor: 'pointer', padding: '7px 14px',
          border: '1px solid #1273EB', borderRadius: 7, color: '#1273EB',
          display: 'flex', alignItems: 'center', gap: 6, fontWeight: 500
        }}>
          📤 Upload CSV {hasData && '(tambah/ganti)'}
          <input type="file" accept=".csv" multiple style={{ display: 'none' }}
            onChange={e => { handleFiles(e.target.files); e.target.value = ''; }} />
        </label>
      </div>

      {/* Upload area kosong */}
      {!hasData && (
        <label style={{
          display: 'block', border: '2px dashed #ccc', borderRadius: 12,
          padding: '3rem', textAlign: 'center', cursor: 'pointer', background: '#fafafa',
        }}
          onDragOver={e => e.preventDefault()}
          onDrop={e => { e.preventDefault(); handleFiles(e.dataTransfer.files); }}
        >
          <div style={{ fontSize: 44, marginBottom: 12 }}>📂</div>
          <div style={{ fontSize: 15, color: '#444', marginBottom: 6, fontWeight: 500 }}>Klik atau drag & drop file CSV laporan Freepik</div>
          <div style={{ fontSize: 12, color: '#aaa', marginBottom: 4 }}>Bisa pilih banyak file sekaligus (Jan, Feb, Mar, Apr…)</div>
          <div style={{ fontSize: 11, color: '#ccc' }}>Format nama file: assets_report_MM_YYYY.csv</div>
          <input type="file" accept=".csv" multiple style={{ display: 'none' }}
            onChange={e => { handleFiles(e.target.files); e.target.value = ''; }} />
        </label>
      )}

      {hasData && <>

        {/* File yang ter-upload */}
        <div style={{ ...card, marginBottom: '1.25rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem', flexWrap: 'wrap', gap: 8 }}>
            <div style={{ fontSize: 13, fontWeight: 600 }}>
              📁 Laporan ter-upload — {loadedFiles.length} bulan
            </div>
            <label style={{ fontSize: 12, cursor: 'pointer', color: '#1273EB', display: 'flex', alignItems: 'center', gap: 4, fontWeight: 500 }}>
              + Tambah bulan lain
              <input type="file" accept=".csv" multiple style={{ display: 'none' }}
                onChange={e => { handleFiles(e.target.files); e.target.value = ''; }} />
            </label>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {loadedFiles.map(f => (
              <div key={f.key}
                style={{
                  display: 'flex', alignItems: 'center', gap: 6,
                  background: filterPeriod === f.key ? '#E6F1FB' : '#f4f6f9',
                  border: `1px solid ${filterPeriod === f.key ? '#1273EB' : 'transparent'}`,
                  borderRadius: 8, padding: '6px 10px', cursor: 'pointer', fontSize: 12,
                  transition: 'all 0.15s'
                }}
                onClick={() => { setFilterPeriod(p => p === f.key ? 'all' : f.key); setPage(1); }}
              >
                <span style={{ fontWeight: 600, color: filterPeriod === f.key ? '#1273EB' : '#333' }}>{f.period}</span>
                <span style={{ color: '#999' }}>· {f.rowCount} aset</span>
                <span style={{ color: '#555', fontWeight: 500 }}>€{f.earning.toFixed(2)}</span>
                <span
                  style={{ color: '#bbb', marginLeft: 4, fontWeight: 700, lineHeight: 1, cursor: 'pointer', fontSize: 13 }}
                  onClick={e => { e.stopPropagation(); removeFile(f.key); }}
                  title={`Hapus laporan ${f.period}`}
                >✕</span>
              </div>
            ))}
          </div>
          <div style={{ fontSize: 11, color: '#bbb', marginTop: 10 }}>
            💡 Klik bulan untuk filter · Upload file yang sama untuk update · ✕ untuk hapus
          </div>
        </div>

        {/* Metrics */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 12, marginBottom: '1.25rem' }}>
          {[
            { label: filterPeriod === 'all' ? 'Total Earning' : `Earning ${periods.find(p => p.key === filterPeriod)?.label || ''}`, value: `€${totalEarning.toFixed(4)}` },
            { label: 'Total Downloads', value: totalDownloads.toLocaleString() },
            { label: 'Total Aset', value: totalAssets.toLocaleString() },
            { label: 'Rata-rata / Aset', value: `€${avgEarn.toFixed(4)}` },
          ].map(m => (
            <div key={m.label} style={{ background: '#f4f6f9', borderRadius: 9, padding: '0.9rem 1rem' }}>
              <div style={{ fontSize: 11, color: '#888', marginBottom: 5 }}>{m.label}</div>
              <div style={{ fontSize: 20, fontWeight: 600 }}>{m.value}</div>
            </div>
          ))}
        </div>

        {/* Charts */}
        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12, marginBottom: '1.25rem' }}>
          <div style={card}>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: '0.75rem' }}>📊 Earning per bulan</div>
            <div style={{ position: 'relative', height: 220 }}>
              <canvas ref={chartMonthRef} role="img" aria-label="Grafik earning per bulan" />
            </div>
          </div>
          <div style={card}>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: '0.75rem' }}>🗂️ Earning per tipe</div>
            <div style={{ position: 'relative', height: 220 }}>
              <canvas ref={chartTypeRef} role="img" aria-label="Doughnut earning per tipe" />
            </div>
          </div>
        </div>

        {/* Top 5 */}
        <div style={{ ...card, marginBottom: '1.25rem' }}>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: '0.75rem' }}>
            🏆 Top 5 earning tertinggi {filterPeriod !== 'all' ? `· ${periods.find(p => p.key === filterPeriod)?.label}` : '· semua bulan'}
          </div>
          {top5.map((d, i) => (
            <div key={i} style={{ marginBottom: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 3 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  <span style={{ fontSize: 12, color: '#bbb', minWidth: 18 }}>#{i + 1}</span>
                  <Badge type={d.type} />
                  <a href={d.url} target="_blank" rel="noreferrer"
                    style={{ fontSize: 12, color: '#1273EB', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 320 }}
                    title={d.desc}>{d.desc || d.file}</a>
                </div>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexShrink: 0, marginLeft: 8 }}>
                  <span style={{ fontSize: 11, color: '#bbb' }}>{d.period}</span>
                  <span style={{ fontSize: 11, color: '#888' }}>{d.downloads} dl</span>
                  <span style={{ fontSize: 13, fontWeight: 600 }}>€{d.earning.toFixed(4)}</span>
                </div>
              </div>
              <div style={{ height: 4, background: '#f0f0f0', borderRadius: 2 }}>
                <div style={{ height: 4, background: '#1273EB', borderRadius: 2, width: `${Math.round(d.earning / maxTop * 100)}%` }} />
              </div>
            </div>
          ))}
        </div>

        {/* Tabel */}
        <div style={card}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem', flexWrap: 'wrap', gap: 8 }}>
            <div style={{ fontSize: 13, fontWeight: 600 }}>
              Semua aset <span style={{ color: '#aaa', fontWeight: 400 }}>({filtered.length} item)</span>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <select value={filterPeriod} onChange={e => { setFilterPeriod(e.target.value); setPage(1); }} style={{ fontSize: 12, padding: '4px 8px', borderRadius: 6, border: '1px solid #ddd' }}>
                <option value="all">Semua bulan</option>
                {periods.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}
              </select>
              <select value={filterType} onChange={e => { setFilterType(e.target.value); setPage(1); }} style={{ fontSize: 12, padding: '4px 8px', borderRadius: 6, border: '1px solid #ddd' }}>
                <option value="all">Semua tipe</option>
                {types.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
              <select value={sortBy} onChange={e => { setSortBy(e.target.value); setPage(1); }} style={{ fontSize: 12, padding: '4px 8px', borderRadius: 6, border: '1px solid #ddd' }}>
                <option value="earn-desc">Earning ↓</option>
                <option value="earn-asc">Earning ↑</option>
                <option value="dl-desc">Downloads ↓</option>
                <option value="dl-asc">Downloads ↑</option>
              </select>
            </div>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, tableLayout: 'fixed' }}>
              <thead>
                <tr style={{ background: '#fafafa' }}>
                  <th style={{ ...th, width: 70 }}>Tipe</th>
                  <th style={{ ...th, width: '35%' }}>Deskripsi</th>
                  <th style={{ ...th, width: 100 }}>Bulan</th>
                  <th style={{ ...th, width: 75, textAlign: 'center' }}>Downloads</th>
                  <th style={{ ...th, width: 95, textAlign: 'right' }}>Earning (EUR)</th>
                  <th style={{ ...th, width: 55, textAlign: 'center' }}>Link</th>
                </tr>
              </thead>
              <tbody>
                {paginated.map((d, i) => (
                  <tr key={i}
                    onMouseEnter={e => e.currentTarget.style.background = '#fafafa'}
                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                    <td style={td}><Badge type={d.type} /></td>
                    <td style={{ ...td, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={d.desc}>{d.desc || d.file}</td>
                    <td style={{ ...td, fontSize: 11, color: '#888' }}>{d.period}</td>
                    <td style={{ ...td, textAlign: 'center' }}>{d.downloads}</td>
                    <td style={{ ...td, textAlign: 'right', fontWeight: 500 }}>€{d.earning.toFixed(4)}</td>
                    <td style={{ ...td, textAlign: 'center' }}>
                      {d.url && <a href={d.url} target="_blank" rel="noreferrer" style={{ color: '#1273EB', fontSize: 11 }}>🔗 buka</a>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 8, marginTop: '1rem' }}>
              <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}
                style={{ ...btnPg, opacity: page === 1 ? 0.4 : 1 }}>‹ Prev</button>
              <span style={{ fontSize: 12, color: '#888' }}>Halaman {page} / {totalPages}</span>
              <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages}
                style={{ ...btnPg, opacity: page === totalPages ? 0.4 : 1 }}>Next ›</button>
            </div>
          )}
        </div>

      </>}
    </div>
  );
}
