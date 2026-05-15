import { useState, useEffect } from 'react'
import { LayoutDashboard, History, Settings, Calendar, Search, Rocket, Clock, TrendingUp } from 'lucide-react'
import { getSummary, getDatamart, lancerChecking, getCheckingStatus } from '../services/api'
import HealthChart from '../components/HealthChart'
import DatamartDetail from '../pages/DatamartDetail'
import HealthHistory from '../components/HealthHistory'
import Timeline from '../pages/Timeline'
 
// ── Barre mini snapshot du jour pour chaque datamart ─────────
function SnapshotBar({ snapshot }) {
  if (!snapshot || !snapshot.length) return null
  const nb_crit = snapshot.filter(c => c.statut === 'critique').length
  const nb_warn = snapshot.filter(c => c.statut === 'warning').length
  const nb_ok   = snapshot.filter(c => c.statut === 'ok').length
  return (
    <div className="flex items-center gap-1 mt-1">
      {snapshot.map((c, i) => (
        <div
          key={i}
          title={`${c.check} — ${c.detail}`}
          className={`h-1.5 flex-1 rounded-full
            ${c.statut === 'critique' ? 'bg-red-400'
            : c.statut === 'warning'  ? 'bg-amber-400'
            :                           'bg-emerald-400'}`}
        />
      ))}
    </div>
  )
}
 
// ── Badge niveau de stabilité ─────────────────────────────────
function NiveauBadge({ niveau, score }) {
  const cfg = {
    stable:   { bg: 'bg-emerald-50 text-emerald-700 border-emerald-200', label: 'Stable' },
    instable: { bg: 'bg-amber-50 text-amber-700 border-amber-200',       label: 'Instable' },
    critique: { bg: 'bg-red-50 text-red-700 border-red-200',             label: 'Critique' },
  }
  const c = cfg[niveau] || cfg.stable
  return (
    <span className={`font-mono text-xs px-2 py-0.5 rounded border ${c.bg}`}>
      {c.label} {score != null ? `(${score})` : ''}
    </span>
  )
}
 
// ── Panneau détail anomalies (réutilisé depuis DatamartDetail) ──
function AnomaliesDetail({ anomalies, titre = "Détail des anomalies" }) {
  const [filtre, setFiltre]         = useState(null)
  const [filtreType, setFiltreType] = useState(null)
 
  if (!anomalies || anomalies.length === 0) return (
    <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-5 mb-6 text-center">
      <span className="font-mono text-xs text-emerald-600">✓ Aucune anomalie détectée sur la période</span>
    </div>
  )
 
  const types    = [...new Set(anomalies.map(a => a.type).filter(Boolean))]
  const filtered = anomalies.filter(a => {
    if (filtre && a.severite !== filtre) return false
    if (filtreType && a.type !== filtreType) return false
    return true
  })
  const nb_crit = anomalies.filter(a => a.severite === 'critique').length
  const nb_warn = anomalies.filter(a => a.severite === 'warning').length
 
  function fmtVal(v) {
    if (v == null) return '—'
    if (Math.abs(v) >= 1_000_000) return (v/1_000_000).toFixed(2) + 'M'
    if (Math.abs(v) >= 1_000)     return (v/1_000).toFixed(1) + 'k'
    return Number(v).toFixed(0)
  }
 
  const kpiTypeBadge = {
    'volume'  : { bg: 'bg-blue-50 text-blue-600 border-blue-200',       label: 'volume' },
    'ratio'   : { bg: 'bg-purple-50 text-purple-600 border-purple-200', label: 'ratio' },
    'volatile': { bg: 'bg-orange-50 text-orange-600 border-orange-200', label: 'volatile' },
  }
 
  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-sm mb-6">
      <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
        <span className="font-mono text-xs font-bold text-slate-600 uppercase tracking-wider">🔍 {titre}</span>
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs text-red-600 font-semibold">{nb_crit} critique(s)</span>
          <span className="font-mono text-xs text-slate-300">·</span>
          <span className="font-mono text-xs text-amber-600">{nb_warn} warning(s)</span>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 px-5 py-3 border-b border-slate-50 bg-slate-50/50">
        {[
          { label: `Tous (${anomalies.length})`, key: null, active: !filtre, onClick: () => setFiltre(null), cls: 'bg-slate-700 text-white border-slate-700' },
          { label: `❌ Critique (${nb_crit})`,   key: 'critique', active: filtre === 'critique', onClick: () => setFiltre(filtre === 'critique' ? null : 'critique'), cls: 'bg-red-600 text-white border-red-600' },
          { label: `⚠️ Warning (${nb_warn})`,    key: 'warning',  active: filtre === 'warning',  onClick: () => setFiltre(filtre === 'warning'  ? null : 'warning'),  cls: 'bg-amber-500 text-white border-amber-500' },
        ].map(b => (
          <button key={b.label} onClick={b.onClick}
            className={`font-mono text-xs px-3 py-1 rounded-full border transition-colors cursor-pointer
              ${b.active ? b.cls : 'bg-white text-slate-500 border-slate-200 hover:border-slate-400'}`}>
            {b.label}
          </button>
        ))}
        <div className="w-px bg-slate-200 mx-1" />
        {types.map(t => (
          <button key={t} onClick={() => setFiltreType(filtreType === t ? null : t)}
            className={`font-mono text-xs px-3 py-1 rounded-full border transition-colors cursor-pointer
              ${filtreType === t ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-500 border-slate-200 hover:border-blue-300'}`}>
            {t}
          </button>
        ))}
      </div>
      <div className="overflow-x-auto">
        {filtered.length === 0 ? (
          <div className="font-mono text-xs text-slate-400 py-6 text-center">Aucune anomalie pour ce filtre</div>
        ) : (
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50">
                {['Date','Datamart','Sévérité','Type check','KPI','Valeur du jour','XA attendu','Variation','Raison'].map(h => (
                  <th key={h} className={`px-4 py-2 text-left font-mono text-xs text-slate-400 uppercase tracking-wider ${h === 'XA attendu' ? 'text-blue-500' : ''} ${['Valeur du jour','XA attendu','Variation'].includes(h) ? 'text-right' : ''}`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((a, i) => {
                const isCrit   = a.severite === 'critique'
                const rowBg    = isCrit ? 'bg-red-50/40' : 'bg-amber-50/30'
                const varColor = a.variation ? (a.variation.startsWith('-') ? 'text-red-600' : 'text-emerald-600') : 'text-slate-400'
                const ktCfg    = a.kpi_type ? kpiTypeBadge[a.kpi_type] : null
                return (
                  <tr key={i} className={`border-b border-slate-50 ${rowBg} hover:brightness-95`}>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-700 font-semibold whitespace-nowrap">{a.date || '—'}</td>
                    <td className="px-4 py-2.5 font-mono text-xs text-blue-600 font-semibold cursor-pointer hover:underline"
                      onClick={() => {/* onSelect sera passé en prop */}}>
                      {a.datamart || '—'}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className={`font-mono text-xs px-2 py-0.5 rounded border font-semibold
                        ${isCrit ? 'bg-red-50 text-red-600 border-red-200' : 'bg-amber-50 text-amber-600 border-amber-200'}`}>
                        {isCrit ? '❌ Critique' : '⚠️ Warning'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-600">{a.type || '—'}</td>
                    <td className="px-4 py-2.5">
                      {a.kpi ? (
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-xs text-slate-700 font-semibold">{a.kpi}</span>
                          {ktCfg && <span className={`font-mono text-xs px-1.5 py-0.5 rounded border ${ktCfg.bg}`}>{ktCfg.label}</span>}
                        </div>
                      ) : <span className="text-slate-300">—</span>}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-700 font-semibold">{fmtVal(a.valeur)}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs text-blue-600 font-semibold">{fmtVal(a.xa)}</td>
                    <td className={`px-4 py-2.5 text-right font-mono text-xs font-bold ${varColor}`}>{a.variation || '—'}</td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-500 max-w-40 truncate" title={a.raison || ''}>{a.raison || '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
 
export default function Dashboard({ onAdmin, initialDatamart = null, initialTimeline = false, onNavigate }) {
  const [summary, setSummary]             = useState(null)
  const [checking, setChecking]           = useState(false)
  const [checkProgress, setCheckProgress] = useState({ progress: 0, total: 0, current: '' })
  const [error, setError]                 = useState(null)
  const [filtre, setFiltre]               = useState(null)
  const [detailPage, setDetailPage]       = useState(initialDatamart)
  const [openProjets, setOpenProjets]     = useState({})
  const [showTimeline, setShowTimeline]   = useState(initialTimeline)
  const [dateDebut, setDateDebut]         = useState(() => {
    const d = new Date(); d.setDate(d.getDate() - 30); return d.toISOString().slice(0, 10)
  })
  const [dateFin, setDateFin] = useState(() => new Date().toISOString().slice(0, 10))
 
  const [showAnomaliesDetail, setShowAnomaliesDetail] = useState(false)
  const [searchDm, setSearchDm] = useState('')
 
  function toggleProjet(p) {
    setOpenProjets(prev => ({ ...prev, [p]: !prev[p] }))
  }
 
  useEffect(() => { fetchSummary() }, [])
 
  async function fetchSummary() {
    try {
      const res = await getSummary()
      setSummary(res.data)
    } catch(e) {
      setError('Impossible de charger le résumé. Le backend est-il démarré ?')
    }
  }
 
  async function handleLancerChecking() {
    setChecking(true)
    try {
      await lancerChecking(dateDebut, dateFin)
      const interval = setInterval(async () => {
        const res = await getCheckingStatus()
        setCheckProgress({
          progress: res.data.progress || 0,
          total:    res.data.total    || 0,
          current:  res.data.current  || '',
        })
        if (res.data.status === 'done') {
          clearInterval(interval)
          setChecking(false)
          setCheckProgress({ progress: 0, total: 0, current: '' })
          fetchSummary()
        }
        if (res.data.status === 'error') {
          clearInterval(interval)
          setChecking(false)
          setCheckProgress({ progress: 0, total: 0, current: '' })
        }
      }, 2000)
    } catch(e) {
      setChecking(false)
    }
  }
 
  function goToDatamart(nom) {
    setDetailPage(nom)
    if (onNavigate) onNavigate('datamart', nom)
  }

  function goToTimeline() {
    setShowTimeline(true)
    if (onNavigate) onNavigate('timeline')
  }

  function backFromTimeline() {
    setShowTimeline(false)
    if (onNavigate) onNavigate('dashboard')
  }

  function backFromDetail() {
    setDetailPage(null)
    if (onNavigate) onNavigate('dashboard')
  }

  if (showTimeline) return <Timeline onBack={backFromTimeline} />
  if (detailPage)   return <DatamartDetail nom={detailPage} onBack={backFromDetail} onSelect={goToDatamart} />
 
  if (error) return (
    <div className="flex items-center justify-center h-screen bg-slate-50 text-red-500 font-mono text-sm">
      {error}
    </div>
  )
  if (!summary) return (
    <div className="flex items-center justify-center h-screen bg-slate-50 text-slate-400 font-mono text-sm">
      <div className="animate-spin w-4 h-4 border-2 border-slate-200 border-t-blue-500 rounded-full mr-3"></div>
      Chargement...
    </div>
  )
 
  const { snapshot_jour, sante_periode, datamarts, run_date } = summary
  // Compatibilité ascendante
  const g = summary.global || snapshot_jour || {}
 
  const nbOk   = datamarts.filter(d => !d.statut?.includes('ANOMALIE') && !d.statut?.includes('WARNING')).length
  const nbFail = datamarts.filter(d => d.statut?.includes('ANOMALIE')).length
  const nbWarn = datamarts.filter(d => d.statut?.includes('WARNING')).length

  // Pourcentages distincts
  const total = datamarts.length
  const pctOk   = total > 0 ? Math.round((nbOk   / total) * 100) : 0
  const pctFail = total > 0 ? Math.round((nbFail / total) * 100) : 0
  const pctWarn = total > 0 ? Math.round((nbWarn / total) * 100) : 0
 
  const datamartsFiltres = datamarts.filter(dm => {
    if (searchDm && !dm.nom.toLowerCase().includes(searchDm.toLowerCase())) return false
    if (!filtre) return true
    const isFail = dm.statut?.includes('ANOMALIE')
    const isWarn = dm.statut?.includes('WARNING')
    if (filtre === 'fail') return isFail
    if (filtre === 'warn') return isWarn
    if (filtre === 'ok')   return !isFail && !isWarn
    return true
  })
 
  const projets  = [...new Set(datamartsFiltres.map(dm => dm.projet || '-'))].sort()
  const parProjet = projets.reduce((acc, p) => {
    acc[p] = datamartsFiltres.filter(dm => (dm.projet || '-') === p)
    return acc
  }, {})
 
  const nbCritiques = datamarts.reduce((a,d) => a + (d.nb_critiques || 0), 0)
  const nbWarnings  = datamarts.reduce((a,d) => a + (d.nb_warnings  || 0), 0)
 
  // Calcul pourcentages globaux de checks
  const totalChecksOk   = datamarts.reduce((a,d) => a + (d.nb_ok       || 0), 0)
  const totalChecksFail = datamarts.reduce((a,d) => a + (d.nb_critiques || 0) + (d.nb_warnings || 0), 0)
  const totalChecks     = totalChecksOk + totalChecksFail
 
  // Toutes les anomalies détaillées agrégées — pour le panneau Dashboard
  const toutesAnomalies = datamarts.flatMap(dm =>
    (dm.anomalies_detail || []).map(a => ({ ...a, datamart: a.datamart || dm.nom }))
  ).sort((a, b) => (b.date || '').localeCompare(a.date || ''))
 
  // Top instables depuis la période
  const topInstables = sante_periode?.top_instables || []
 
    return (
    <div className="min-h-screen bg-slate-50 text-slate-800 flex">
 
      {/* ── SIDEBAR ── */}
      <aside className="w-60 bg-white border-r border-slate-200 flex flex-col fixed top-0 left-0 h-full z-40 shadow-sm">
        {/* Logo */}
        <div className="px-5 py-5 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 shadow-[0_0_8px_#10b981] animate-pulse"></div>
            <span className="font-mono text-base font-bold tracking-wider text-slate-700">DQ PLATFORM</span>
          </div>
          <div className="font-mono text-xs text-slate-400 mt-1 ml-5">MTN BENIN</div>
        </div>
 
        {/* Navigation */}
        <nav className="py-4 px-3 space-y-1">
          <div className="flex items-center gap-3 px-3 py-3 rounded-xl bg-blue-50 text-blue-700 cursor-pointer">
            <LayoutDashboard size={17} />
            <span className="font-mono text-sm font-semibold">Dashboard</span>
          </div>
          <div onClick={goToTimeline}
            className="flex items-center gap-3 px-3 py-3 rounded-xl text-slate-600 hover:bg-slate-50 hover:text-slate-800 cursor-pointer transition-colors">
            <History size={17} />
            <span className="font-mono text-sm">Timeline</span>
          </div>
          <div onClick={onAdmin}
            className="flex items-center gap-3 px-3 py-3 rounded-xl text-slate-600 hover:bg-slate-50 hover:text-slate-800 cursor-pointer transition-colors">
            <Settings size={17} />
            <span className="font-mono text-sm">Admin</span>
          </div>
        </nav>
 
        <div className="mx-4 border-t border-slate-100" />
 
        {/* Calendrier + Checking */}
        <div className="flex-1 px-4 py-4 space-y-3 overflow-y-auto">
          <div className="flex items-center gap-2">
            <Calendar size={14} className="text-slate-400" />
            <span className="font-mono text-xs text-slate-500 uppercase tracking-wider font-semibold">Période</span>
          </div>
          {/* Raccourcis */}
          <div className="flex gap-1.5">
            {[7, 14, 30].map(j => {
              const d = new Date(); d.setDate(d.getDate() - j)
              const isActive = dateDebut === d.toISOString().slice(0, 10)
              return (
                <button key={j}
                  onClick={() => {
                    const d2 = new Date(); d2.setDate(d2.getDate() - j)
                    setDateDebut(d2.toISOString().slice(0, 10))
                    setDateFin(new Date().toISOString().slice(0, 10))
                  }}
                  className={`flex-1 font-mono text-xs py-2 rounded-lg border transition-colors cursor-pointer font-semibold
                    ${isActive ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-600 border-slate-200 hover:border-blue-400 hover:text-blue-600'}`}>
                  {j}j
                </button>
              )
            })}
          </div>
          {/* Dates custom */}
          <div className="space-y-2">
            <div>
              <div className="font-mono text-xs text-slate-400 mb-1">Du</div>
              <input type="date" value={dateDebut} onChange={e => setDateDebut(e.target.value)}
                className="w-full font-mono text-xs text-slate-600 border border-slate-200 rounded-lg px-2 py-2 focus:outline-none focus:border-blue-400 cursor-pointer" />
            </div>
            <div>
              <div className="font-mono text-xs text-slate-400 mb-1">Au</div>
              <input type="date" value={dateFin} onChange={e => setDateFin(e.target.value)}
                className="w-full font-mono text-xs text-slate-600 border border-slate-200 rounded-lg px-2 py-2 focus:outline-none focus:border-blue-400 cursor-pointer" />
            </div>
          </div>
          {/* Bouton checking */}
          {checking ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs text-slate-500 truncate max-w-28">{checkProgress.current || 'En cours...'}</span>
                <span className="font-mono text-xs text-blue-600 font-bold">{checkProgress.progress}/{checkProgress.total}</span>
              </div>
              <div className="w-full bg-slate-200 rounded-full h-2">
                <div className="bg-blue-500 h-2 rounded-full transition-all duration-500"
                  style={{ width: checkProgress.total > 0 ? `${(checkProgress.progress / checkProgress.total) * 100}%` : '0%' }} />
              </div>
            </div>
          ) : (
            <button onClick={handleLancerChecking}
              className="w-full flex items-center justify-center gap-2 font-mono text-sm px-3 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white transition-colors cursor-pointer font-semibold shadow-sm">
              <Rocket size={15} />
              Lancer le checking
            </button>
          )}
        </div>
      </aside>
 
      {/* ── CONTENU PRINCIPAL ── */}
      <div className="flex-1 ml-60 flex flex-col min-h-screen">
 
        {/* Header simplifié */}
        <header className="bg-white border-b border-slate-200 px-8 h-16 flex items-center justify-between sticky top-0 z-30 shadow-sm">
          <div className="flex items-center gap-2">
            <Clock size={15} className="text-slate-400" />
            <span className="font-mono text-sm text-slate-500">
              Dernier run : <span className="text-slate-700 font-semibold">{run_date}</span>
            </span>
          </div>
          <div className="flex-1 max-w-lg mx-8">
            <div className="relative">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Rechercher un datamart..."
                value={searchDm}
                onChange={e => setSearchDm(e.target.value)}
                className="w-full font-mono text-sm border border-slate-200 rounded-xl pl-10 pr-4 py-2.5 focus:outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100 bg-slate-50 transition-all"
              />
            </div>
          </div>
          <div className="font-mono text-sm text-slate-500">
            <span className="font-bold text-slate-700">{datamartsFiltres.length}</span> datamart(s)
          </div>
        </header>
 
<main className="flex-1 p-8 max-w-screen-2xl mx-auto w-full">
        <div className="mb-6">
          <h1 className="text-xl font-bold text-slate-800">Overview</h1>
          <p className="font-mono text-xs text-slate-400 mt-1">État de santé de tous les datamarts</p>
        </div>
 
        {/* ══════════════════════════════════════════════════════
            SECTION 1 — SNAPSHOT DU JOUR
        ══════════════════════════════════════════════════════ */}
        <div className="mb-3 flex items-center gap-2">
          <div className="h-px flex-1 bg-slate-200" />
          <span className="font-mono text-xs text-slate-400 uppercase tracking-widest px-3">
            📅 Snapshot du jour — {snapshot_jour?.run_date?.slice(0, 10) || run_date?.slice(0, 10)}
          </span>
          <div className="h-px flex-1 bg-slate-200" />
        </div>
 
        <div className="grid grid-cols-6 gap-4 mb-8">
          {[
            { label: 'Datamarts KO',     value: snapshot_jour?.nb_fail ?? g.nb_fail,   filtreKey: 'fail',
              color: 'text-red-600',     bg: 'bg-red-50 border-red-200',
              active: 'ring-2 ring-red-400',
              desc: 'Datamarts avec au moins une anomalie critique aujourd\'hui' },
            { label: 'Datamarts Warning', value: snapshot_jour?.nb_warn ?? g.nb_warn,  filtreKey: 'warn',
              color: 'text-amber-600',   bg: 'bg-amber-50 border-amber-200',
              active: 'ring-2 ring-amber-400',
              desc: 'Datamarts en état de vigilance aujourd\'hui' },
            { label: 'Datamarts OK',     value: snapshot_jour?.nb_ok ?? g.nb_ok,       filtreKey: 'ok',
              color: 'text-emerald-600', bg: 'bg-emerald-50 border-emerald-200',
              active: 'ring-2 ring-emerald-400',
              desc: 'Datamarts sans anomalie aujourd\'hui' },
            { label: '% Succès',  value: total > 0 ? pctOk + '%' : '—', filtreKey: 'ok',
              color: 'text-emerald-600', bg: 'bg-white border-slate-200',
              active: 'ring-2 ring-emerald-400',
              desc: 'Pourcentage de datamarts sans aucune anomalie' },
            { label: '% Échec KO', value: total > 0 ? pctFail + '%' : '—', filtreKey: 'fail',
              color: 'text-red-600',     bg: 'bg-white border-slate-200',
              active: 'ring-2 ring-red-400',
              desc: 'Pourcentage de datamarts en anomalie critique' },
            { label: '% Warning',  value: total > 0 ? pctWarn + '%' : '—', filtreKey: 'warn',
              color: 'text-amber-600',   bg: 'bg-white border-slate-200',
              active: 'ring-2 ring-amber-400',
              desc: 'Pourcentage de datamarts en état de vigilance' },
          ].map(c => (
            <div
              key={c.label}
              onClick={() => setFiltre(filtre === c.filtreKey ? null : c.filtreKey)}
              title={c.desc}
              className={`${c.bg} border rounded-xl p-5 shadow-sm cursor-pointer hover:shadow-md transition-all
                ${filtre === c.filtreKey ? c.active : ''}`}
            >
              <div className="font-mono text-sm text-slate-500 uppercase tracking-wider mb-2">{c.label}</div>
              <div className={`font-bold text-5xl ${c.color} leading-none`}>{c.value}</div>
              <div className="text-xs text-slate-400 mt-2">
                {filtre === c.filtreKey ? 'Filtre actif ✓' : 'Cliquer pour filtrer'}
              </div>
            </div>
          ))}
        </div>
 
        {/* ══════════════════════════════════════════════════════
            SECTION 2 — SANTÉ SUR LA PÉRIODE
        ══════════════════════════════════════════════════════ */}
        <div className="mb-3 flex items-center gap-2">
          <div className="h-px flex-1 bg-slate-200" />
          <span className="font-mono text-xs text-slate-400 uppercase tracking-widest px-3">
            📊 Santé sur la période analysée
          </span>
          <div className="h-px flex-1 bg-slate-200" />
        </div>
 
        <div className="grid grid-cols-3 gap-4 mb-8">
 
          {/* Anomalies totales */}
          <div
            className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm cursor-pointer hover:shadow-md transition-all hover:border-red-200"
            onClick={() => setShowAnomaliesDetail(v => !v)}
          >
            <div className="font-mono text-xs text-slate-500 uppercase tracking-wider mb-2">Anomalies totales</div>
            <div className="flex items-end gap-3">
              <div className="font-bold text-4xl text-red-600 leading-none">
                {sante_periode?.nb_anomalies_total ?? '—'}
              </div>
              <div className="font-mono text-xs text-slate-400 mb-1">
                + {sante_periode?.nb_warnings_total ?? 0} warnings
              </div>
            </div>
            <div className="font-mono text-xs text-blue-500 mt-2 flex items-center gap-1">
              {showAnomaliesDetail ? '▾ Masquer le détail' : '▸ Voir le détail'}
            </div>
          </div>
 
          {/* Top datamarts instables */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm col-span-2">
            <div className="font-mono text-xs text-slate-500 uppercase tracking-wider mb-3">
              🏴 Datamarts les plus instables
            </div>
            {topInstables.length === 0 ? (
              <div className="font-mono text-xs text-emerald-600">✓ Aucun datamart instable détecté</div>
            ) : (
              <div className="space-y-2">
                {topInstables.map((dm, i) => {
                  const isFail = dm.statut?.includes('ANOMALIE')
                  const isWarn = dm.statut?.includes('WARNING')
                  return (
                    <div
                      key={dm.nom}
                      onClick={() => goToDatamart(dm.nom)}
                      className="flex items-center gap-3 cursor-pointer hover:bg-slate-50 rounded-lg px-2 py-1.5 transition-colors group"
                    >
                      <span className="font-mono text-xs text-slate-400 w-4">{i + 1}.</span>
                      <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0
                        ${isFail ? 'bg-red-500' : isWarn ? 'bg-amber-400' : 'bg-emerald-500'}`} />
                      <span className="font-mono text-xs font-semibold text-slate-700 flex-1 truncate group-hover:text-blue-600">
                        {dm.nom}
                      </span>
                      <span className="font-mono text-xs text-red-600 font-bold">
                        {dm.nb_anomalies} anomalie{dm.nb_anomalies > 1 ? 's' : ''}
                      </span>
                      <NiveauBadge niveau={dm.niveau} score={dm.score_stabilite} />
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
 
        {/* Panneau détail anomalies — s'affiche si showAnomaliesDetail */}
        {showAnomaliesDetail && (
          <AnomaliesDetail
            anomalies={toutesAnomalies}
            titre={`Toutes les anomalies détectées — ${toutesAnomalies.length} événement(s)`}
          />
        )}
 
        {/* Historique global */}
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-6 mb-8">
          <HealthHistory />
        </div>
 
        {/* ══════════════════════════════════════════════════════
            TABLE — Accordéon par projet
        ══════════════════════════════════════════════════════ */}
        <div className="mb-3 flex items-center gap-2">
          <div className="h-px flex-1 bg-slate-200" />
          <span className="font-mono text-xs text-slate-400 uppercase tracking-widest px-3">
            Tous les datamarts
          </span>
          <div className="h-px flex-1 bg-slate-200" />
        </div>
 
        <div className="mb-1">
          <p className="font-mono text-xs text-slate-400 uppercase tracking-wider mb-3">
            {datamartsFiltres.length} datamart(s)
            {filtre && (
              <button onClick={() => setFiltre(null)} className="ml-3 text-blue-500 hover:text-blue-700 cursor-pointer underline">
                × Effacer le filtre
              </button>
            )}
          </p>
 
          {datamartsFiltres.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center font-mono text-xs text-slate-400 shadow-sm">
              Aucun datamart pour ce filtre
            </div>
          ) : (
            <div className="space-y-2">
              {Object.entries(parProjet).sort(([a],[b]) => a.localeCompare(b)).map(([projet, dms]) => {
                const isOpen = !!openProjets[projet]
                const nbFail = dms.filter(d => d.statut?.includes('ANOMALIE')).length
                const nbWarn = dms.filter(d => d.statut?.includes('WARNING')).length
                const nbOk   = dms.filter(d => !d.statut?.includes('ANOMALIE') && !d.statut?.includes('WARNING')).length
 
                return (
                  <div key={projet} className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
                    <div
                      onClick={() => toggleProjet(projet)}
                      className="flex items-center justify-between px-5 py-4 cursor-pointer hover:bg-slate-50 transition-colors select-none"
                    >
                      <div className="flex items-center gap-3">
                        <span className="font-mono text-sm font-bold text-slate-700 uppercase tracking-wider">
                          {isOpen ? '▾' : '▸'} {projet}
                        </span>
                        <span className="font-mono text-xs text-slate-400">{dms.length} datamart(s)</span>
                      </div>
                      <div className="flex items-center gap-2">
                        {nbFail > 0 && <span className="font-mono text-xs px-2 py-0.5 rounded bg-red-50 text-red-600 border border-red-200">❌ {nbFail}</span>}
                        {nbWarn > 0 && <span className="font-mono text-xs px-2 py-0.5 rounded bg-amber-50 text-amber-600 border border-amber-200">⚠ {nbWarn}</span>}
                        {nbOk   > 0 && <span className="font-mono text-xs px-2 py-0.5 rounded bg-emerald-50 text-emerald-600 border border-emerald-200">✓ {nbOk}</span>}
                      </div>
                    </div>
 
                    {isOpen && (
                      <div className="border-t border-slate-100 overflow-x-auto">
                        <table className="w-full text-sm min-w-max">
                          <thead>
                            <tr className="bg-slate-50 border-b border-slate-200">
                              {['', 'Datamart', 'Statut', 'Crit.', 'Warn.', ' OK',
                                'Snapshot', 'Stabilité',
                                'Nb jours', 'Dernière date', 'Freshness', 'Doublons', 'Jours manquants', 'Détail'
                              ].map(h => (
                                <th key={h} className="px-4 py-3 text-left font-mono text-xs text-slate-500 uppercase tracking-wider whitespace-nowrap">{h}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {dms.map(dm => {
                              const isFail = dm.statut?.includes('ANOMALIE')
                              const isWarn = dm.statut?.includes('WARNING')
                              const sp     = dm.sante_periode || {}
                              return (
                                <tr
                                  key={dm.nom}
                                  onClick={() => goToDatamart(dm.nom)}
                                  className="border-b border-slate-100 cursor-pointer transition-colors hover:bg-slate-50"
                                >
                                  <td className="px-4 py-3 font-mono text-xs text-slate-400 w-8">▶</td>
                                  <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-700">{dm.nom}</td>
                                  <td className="px-4 py-3">
                                    <span className={`font-mono text-xs px-2 py-1 rounded-md border font-semibold
                                      ${isFail ? 'bg-red-50 text-red-600 border-red-200'
                                      : isWarn ? 'bg-amber-50 text-amber-600 border-amber-200'
                                      :          'bg-emerald-50 text-emerald-600 border-emerald-200'}`}>
                                      {isFail ? 'ANOMALIE' : isWarn ? 'WARNING' : 'OK'}
                                    </span>
                                  </td>
                                  <td className={`px-4 py-3 font-mono text-xs font-bold ${dm.nb_critiques > 0 ? 'text-red-600' : 'text-slate-300'}`}>{dm.nb_critiques}</td>
                                  <td className={`px-4 py-3 font-mono text-xs font-bold ${dm.nb_warnings > 0 ? 'text-amber-600' : 'text-slate-300'}`}>{dm.nb_warnings}</td>
                                  <td className="px-4 py-3 font-mono text-xs text-emerald-600 font-semibold">{dm.nb_ok}</td>
                                  {/* Snapshot du jour — barre de 7 checks */}
                                  <td className="px-4 py-3 min-w-32">
                                    <SnapshotBar snapshot={dm.snapshot_jour} />
                                    <div className="font-mono text-xs text-slate-400 mt-1">
                                      {dm.snapshot_jour?.filter(c => c.statut === 'critique').length > 0
                                        ? <span className="text-red-500">{dm.snapshot_jour.filter(c => c.statut === 'critique').length} critique(s)</span>
                                        : dm.snapshot_jour?.filter(c => c.statut === 'warning').length > 0
                                        ? <span className="text-amber-500">{dm.snapshot_jour.filter(c => c.statut === 'warning').length} warning(s)</span>
                                        : <span className="text-emerald-500">✓ OK</span>
                                      }
                                    </div>
                                  </td>
                                  {/* Stabilité sur la période */}
                                  <td className="px-4 py-3">
                                    <NiveauBadge niveau={sp.niveau} score={sp.score_stabilite} />
                                    <div className="font-mono text-xs text-slate-400 mt-1">
                                      {sp.nb_anomalies_total ?? 0} anomalie(s)
                                    </div>
                                  </td>
                                  <td className="px-4 py-3 font-mono text-xs text-slate-500">{dm.nb_jours}</td>
                                  <td className="px-4 py-3 font-mono text-xs text-slate-500">{dm.derniere_date}</td>
                                  <td className="px-4 py-3 text-xs text-slate-500">{dm.freshness}</td>
                                  <td className={`px-4 py-3 font-mono text-xs font-bold ${dm.doublons > 0 ? 'text-red-600' : 'text-slate-300'}`}>{dm.doublons}</td>
                                  <td className={`px-4 py-3 font-mono text-xs font-bold ${dm.jours_manquants > 0 ? 'text-red-600' : 'text-slate-300'}`}>{dm.jours_manquants}</td>
                                  <td className="px-4 py-3 whitespace-nowrap">
                                    <span
                                      onClick={e => { e.stopPropagation(); goToDatamart(dm.nom) }}
                                      className="font-mono text-xs text-blue-600 hover:text-blue-800 cursor-pointer border border-blue-200 hover:border-blue-400 px-2 py-1 rounded transition-colors whitespace-nowrap"
                                    >
                                      voir →
                                    </span>
                                  </td>
                                </tr>
                              )
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </main>
      </div>
    </div>
  )
}