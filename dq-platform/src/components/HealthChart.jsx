import { useState } from 'react'
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, ResponsiveContainer, ReferenceLine,
  BarChart, Bar
} from 'recharts'
 
function fmt(v) {
  if (v == null) return '—'
  if (Math.abs(v) >= 1_000_000) return (v / 1_000_000).toFixed(2) + 'M'
  if (Math.abs(v) >= 1_000)     return (v / 1_000).toFixed(1) + 'k'
  return Number(v).toFixed(0)
}
 
const SEM_COLORS = ['#c4b5fd', '#a78bfa', '#8b5cf6', '#6366f1', '#1e40af']
const SEM_LABELS = ['S-4', 'S-3', 'S-2', 'S-1', 'Aujourd\'hui']
 
export default function HealthChart({ detail, graphe1Only = false }) {
  const kpis = detail.kpis_disponibles || []
  const [activeKpi, setActiveKpi] = useState(kpis[0])
 
  if (!kpis.length) return (
    <div className="font-mono text-xs text-slate-400 py-8 text-center">Aucun KPI disponible</div>
  )
 
  // ── Dédupliquer kpi_data ────────────────────────────────
  const seenDates = new Set()
  const kpiDataDedup = (detail.kpi_data || []).filter(r => {
    if (seenDates.has(r.date)) return false
    seenDates.add(r.date)
    return true
  }).sort((a, b) => a.date.localeCompare(b.date))
 
  // ── comp4 ───────────────────────────────────────────────
  const comp4 = (detail.comparaison_4sem || []).sort((a, b) => a.date.localeCompare(b.date))
 
  // ── Anomalies ───────────────────────────────────────────
  const stats = detail.kpi_stats?.[activeKpi] || {}
  const lows  = new Set(stats.anomalies?.lows  || [])
  const highs = new Set(stats.anomalies?.highs || [])
 
  // ── D-1 ─────────────────────────────────────────────────
  const d1Date = kpiDataDedup[kpiDataDedup.length - 1]?.date
 
  // ── XA par date depuis xa_kpi dans comp4 ────────────────
  const xaByDate = {}
  comp4.forEach(r => {
    const xa = r[`xa_${activeKpi}`]
    if (xa != null) xaByDate[r.date] = xa
  })
 
  const xaVals   = Object.values(xaByDate).filter(v => v != null)
  const xaGlobal = xaVals.length > 0 ? xaVals.reduce((a,b)=>a+b,0)/xaVals.length : null
 
  // ── GRAPHE 1 : Journalier + XA ──────────────────────────
  const mainData = kpiDataDedup.map(r => ({
    date    : r.date.slice(5),
    fullDate: r.date,
    value   : r[activeKpi] ?? null,
    d1      : r.date === d1Date ? (r[activeKpi] ?? null) : null,
    anomaly : lows.has(r.date) || highs.has(r.date),
  }))
 
  // ── GRAPHE 2 : Même jour S-4..S-1 + Aujourd'hui ─────────
  const parSemaine = {}
  comp4.forEach(r => {
    if (!parSemaine[r.semaine]) parSemaine[r.semaine] = {}
    parSemaine[r.semaine][r.date] = r[activeKpi]
  })
 
  const dernierRow = kpiDataDedup[kpiDataDedup.length - 1]
  const aujourdhui = dernierRow ? dernierRow[activeKpi] : null
 
  const s1Rows = comp4.filter(r => r.semaine === 'S-1').sort((a,b) => a.date.localeCompare(b.date))
 
  const sameDay = s1Rows.map((s1row, idx) => {
    const dow   = new Date(s1row.date).getDay()
    const jours = ['Dim','Lun','Mar','Mer','Jeu','Ven','Sam']
    const label = jours[dow]
 
    const point = { jour: label }
    const sems  = ['S-4','S-3','S-2','S-1']
    sems.forEach(s => {
      const rows = comp4.filter(r => r.semaine === s)
      const row  = rows.sort((a,b) => a.date.localeCompare(b.date))[idx]
      point[s]   = row ? (row[activeKpi] ?? null) : null
    })
 
    const matchToday = kpiDataDedup
      .filter(r => new Date(r.date).getDay() === dow)
      .sort((a,b) => b.date.localeCompare(a.date))[0]
    point["Auj."] = matchToday ? (matchToday[activeKpi] ?? null) : null
    point["xa"]   = xaGlobal
 
    return point
  })
 
  // ── Custom components ────────────────────────────────────
  const CustomDot = ({ cx, cy, payload, dataKey }) => {
    if (dataKey !== 'value' || !payload.anomaly || payload.value == null) return null
    return <circle cx={cx} cy={cy} r={5} fill="#ef4444" stroke="#fff" strokeWidth={1.5} />
  }
 
  const TooltipComp = ({ active, payload, label }) => {
    if (!active || !payload?.length) return null
    return (
      <div className="bg-white border border-slate-200 rounded-lg shadow-lg p-3 font-mono text-xs min-w-44">
        <div className="text-slate-500 mb-1 font-semibold">{label}</div>
        {payload.filter(p => p.value != null).map((p, i) => (
          <div key={i} className="flex justify-between gap-4" style={{ color: p.color }}>
            <span>{p.name}</span><span className="font-bold">{fmt(p.value)}</span>
          </div>
        ))}
      </div>
    )
  }
 
  const semColors = { 'S-4': '#c4b5fd', 'S-3': '#a78bfa', 'S-2': '#8b5cf6', 'S-1': '#6366f1', 'Auj.': '#1e40af' }
  const semDash   = { 'S-4': '8 4',     'S-3': '6 3',     'S-2': '4 2',     'S-1': '',         'Auj.': '' }
  const semDispo  = ['S-4','S-3','S-2','S-1','Auj.'].filter(s =>
    sameDay.some(r => r[s] != null)
  )
 
  // ── Graphe 2 : valeurs réelles (pas de conversion en taux) ──
  // On garde sameDay tel quel — les valeurs sont déjà les valeurs brutes du KPI
 
  return (
    <div>
      {/* Tabs KPI */}
      <div className="flex flex-wrap gap-2 mb-5">
        {kpis.map(k => (
          <button key={k} onClick={() => setActiveKpi(k)}
            className={`font-mono text-xs px-3 py-1 rounded-full border transition-colors cursor-pointer
              ${activeKpi === k ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-white text-slate-500 border-slate-200 hover:border-blue-300'}`}>
            {k}
          </button>
        ))}
      </div>
 
      {/* ── Graphe 1 : Évolution journalière ─────────────── */}
      <div className="mb-2 font-mono text-xs text-slate-400 uppercase tracking-wider">
        Évolution journalière (30 jours)
      </div>
      <ResponsiveContainer width="100%" height={220}>
        <LineChart data={mainData} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
          <XAxis dataKey="date" tick={{ fontSize: 10, fontFamily: 'monospace' }}
            tickLine={false} interval="preserveStartEnd" />
          <YAxis tick={{ fontSize: 10, fontFamily: 'monospace' }}
            tickLine={false} tickFormatter={fmt} width={60} />
          <Tooltip content={<TooltipComp />} />
          <Legend wrapperStyle={{ fontSize: 10, fontFamily: 'monospace' }} />
 
          {xaGlobal != null && (
            <ReferenceLine y={xaGlobal} stroke="#3b82f6" strokeDasharray="6 3" strokeWidth={1.5}
              label={{ value: `XA ${fmt(xaGlobal)}`, position: 'insideTopRight',
                fontSize: 9, fill: '#3b82f6', fontFamily: 'monospace' }} />
          )}
 
          <Line type="monotone" dataKey="value" name="Journalier"
            stroke="#1e40af" strokeWidth={2} dot={<CustomDot />}
            connectNulls={false} activeDot={{ r: 4 }} />
 
          <Line type="monotone" dataKey="d1" name="D-1"
            stroke="#f59e0b" strokeWidth={0}
            dot={{ r: 7, fill: '#f59e0b', stroke: '#fff', strokeWidth: 2 }}
            activeDot={{ r: 7 }} />
        </LineChart>
      </ResponsiveContainer>
 
      {/* ── Graphe 2 : Même jour 4 semaines — valeurs réelles ── */}
      {!graphe1Only && sameDay.length > 0 && (
        <div className="mt-5 pt-4 border-t border-slate-100">
          <div className="mb-2 font-mono text-xs text-slate-400 uppercase tracking-wider">
            Même jour — comparaison 4 semaines (valeurs réelles)
          </div>
          <ResponsiveContainer width="100%" height={200}>
            <LineChart data={sameDay} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
              <XAxis dataKey="jour" tick={{ fontSize: 10, fontFamily: 'monospace' }} tickLine={false} />
              <YAxis
                tick={{ fontSize: 10, fontFamily: 'monospace' }}
                tickLine={false}
                tickFormatter={fmt}
                width={60}
              />
              <Tooltip content={<TooltipComp />} />
              <Legend wrapperStyle={{ fontSize: 10, fontFamily: 'monospace' }} />
 
              {/* Ligne de référence XA en valeur absolue */}
              {xaGlobal != null && (
                <ReferenceLine y={xaGlobal} stroke="#3b82f6" strokeDasharray="6 3" strokeWidth={1.5}
                  label={{ value: `XA ${fmt(xaGlobal)}`, position: 'insideTopRight',
                    fontSize: 9, fill: '#3b82f6', fontFamily: 'monospace' }} />
              )}
 
              {semDispo.map(s => (
                <Line key={s} type="monotone" dataKey={s} name={s}
                  stroke={semColors[s]} strokeWidth={s === 'Auj.' ? 2.5 : 1.5}
                  dot={{ r: 4, fill: semColors[s] }}
                  strokeDasharray={semDash[s]}
                  connectNulls={true} />
              ))}
            </LineChart>
          </ResponsiveContainer>
          <div className="flex flex-wrap gap-3 mt-2 font-mono text-xs text-slate-400">
            {Object.entries(semColors).map(([s, c]) => (
              <span key={s}><span className="inline-block w-4 h-0.5 mr-1 align-middle" style={{background:c}}></span>{s}</span>
            ))}
            <span><span className="inline-block w-4 mr-1 align-middle" style={{borderTop:'2px dashed #3b82f6',display:'inline-block'}}></span>XA</span>
            <span><span className="inline-block w-2 h-2 rounded-full bg-red-500 mr-1 align-middle"></span>Anomalie</span>
          </div>
        </div>
      )}
    </div>
  )
}
 
 