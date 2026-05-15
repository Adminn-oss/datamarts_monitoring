import { useState, useEffect } from 'react'
import { getTimeline, getSummary } from '../services/api'
export default function Timeline({ onBack }) {
 const [data, setData]         = useState([])
 const [loading, setLoading]   = useState(true)
 const [dmAttendus, setDmAttendus] = useState([])
 const [openRuns, setOpenRuns] = useState({})
 const [filtreDm, setFiltreDm] = useState('')
 const [filtreStatut, setFiltreStatut] = useState('all')
 useEffect(() => {
   getSummary().then(res => {
     setDmAttendus((res.data.datamarts || []).map(d => d.nom))
   }).catch(() => {})
   getTimeline().then(res => {
     setData(res.data)
     if (res.data.length > 0) {
       setOpenRuns({ [res.data[0].date_key]: true })
     }
     setLoading(false)
   }).catch(() => setLoading(false))
 }, [])
 function toggleRun(date_key) {
   setOpenRuns(prev => ({ ...prev, [date_key]: !prev[date_key] }))
 }
 if (loading) return (
<div className="flex items-center justify-center h-screen bg-slate-50 text-slate-400 font-mono text-sm">
<div className="animate-spin w-4 h-4 border-2 border-slate-200 border-t-blue-500 rounded-full mr-3"></div>
     Chargement de la timeline...
</div>
 )
 const allDatamarts = [...new Set(data.flatMap(r => r.datamarts.map(d => d.nom)))].sort()
 return (
<div className="min-h-screen bg-slate-50 text-slate-800">
     {/* Header */}
<header className="bg-white border-b border-slate-200 px-8 h-14 flex items-center justify-between sticky top-0 z-50 shadow-sm">
<div className="flex items-center gap-3">
<button onClick={onBack} className="font-mono text-xs text-slate-500 hover:text-slate-800 border border-slate-200 hover:border-slate-400 px-3 py-1.5 rounded-md transition-colors cursor-pointer">
           ← Retour
</button>
<span className="text-slate-300">|</span>
<span className="font-mono text-sm font-bold text-slate-700">TIMELINE</span>
<span className="font-mono text-xs text-slate-400">— {data.length} jour(s) archivé(s)</span>
</div>
<div className="flex items-center gap-3">
<input
          type="text"
          placeholder="🔍 Rechercher un datamart..."
          value={filtreDm}
          onChange={e => setFiltreDm(e.target.value)}
          className="font-mono text-xs border border-slate-200 rounded-md px-3 py-1.5 text-slate-600 bg-white w-56 focus:outline-none focus:border-blue-400"
        />
<select value={filtreStatut} onChange={e => setFiltreStatut(e.target.value)}
           className="font-mono text-xs border border-slate-200 rounded-md px-3 py-1.5 text-slate-600 bg-white cursor-pointer">
<option value="all">Tous les statuts</option>
<option value="SUCCESS">✓ Success</option>
<option value="ERROR">❌ Error</option>
</select>
</div>
</header>
<main className="p-8 max-w-screen-xl mx-auto">
       {data.length === 0 ? (
<div className="font-mono text-xs text-slate-400 text-center py-20">
           Aucun log disponible dans dataquality.task_log_check.
</div>
       ) : (
<div className="relative">
           {/* Ligne verticale */}
<div className="absolute left-6 top-0 bottom-0 w-0.5 bg-slate-200"></div>
<div className="space-y-4 ml-16">
             {data.map(run => {
               const isOpen  = !!openRuns[run.date_key]
               const hasError = run.nb_error > 0
               const dotColor = hasError ? 'bg-red-500' : 'bg-emerald-500'
               const dms = run.datamarts.filter(dm => {
                 if (filtreDm && !dm.nom.toLowerCase().includes(filtreDm.toLowerCase())) return false
                 if (filtreStatut !== 'all' && !dm.statut?.toUpperCase().includes(filtreStatut)) return false
                 return true
               })
               if ((filtreDm || filtreStatut !== 'all') && dms.length === 0) return null
               return (
<div key={run.date_key} className="relative">
                   {/* Point timeline */}
<div className={`absolute -left-10 top-4 w-4 h-4 rounded-full border-2 border-white shadow ${dotColor}`}></div>
<div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
                     {/* Header run */}
<div onClick={() => toggleRun(run.date_key)}
                       className="flex items-center justify-between px-5 py-4 cursor-pointer hover:bg-slate-50 transition-colors select-none">
<div className="flex items-center gap-4">
<span className="font-mono text-xs font-bold text-slate-700">
                           {isOpen ? '▾' : '▸'} {run.date_key}
</span>
<span className="font-mono text-xs text-slate-400">{run.nb_datamarts} datamart(s)</span>
</div>
<div className="flex items-center gap-2">
                         {run.nb_success > 0 && (
<span className="font-mono text-xs px-2 py-0.5 rounded bg-emerald-50 text-emerald-600 border border-emerald-200">
                             ✓ {run.nb_success} success
</span>
                         )}
                         {run.nb_error > 0 && (
<span className="font-mono text-xs px-2 py-0.5 rounded bg-red-50 text-red-600 border border-red-200">
                             ❌ {run.nb_error} erreur(s)
</span>
                         )}
</div>
</div>
                     {/* Détail datamarts */}
                     {isOpen && (() => {
                       // Datamarts présents dans ce run
                       const dmPresents = new Set(run.datamarts.map(d => d.nom))
                       // Datamarts attendus mais absents de ce run
                       const dmManquants = dmAttendus.filter(nom => !dmPresents.has(nom))
                       return (
<div className="border-t border-slate-100">
                         {dmManquants.length > 0 && (
                           <div className="px-4 py-2 bg-amber-50 border-b border-amber-100 flex flex-wrap gap-2 items-center">
                             <span className="font-mono text-xs text-amber-700 font-semibold">⚠️ Datamarts sans log :</span>
                             {dmManquants.map(nom => (
                               <span key={nom} className="font-mono text-xs px-2 py-0.5 rounded bg-amber-100 text-amber-700 border border-amber-200">
                                 {nom} — MANQUANT
                               </span>
                             ))}
                           </div>
                         )}
<table className="w-full text-sm">
<thead>
<tr className="bg-slate-50 border-b border-slate-100">
                               {['Datamart', 'Catégorie', 'Owner', 'Statut', 'START', 'END', 'Durée'].map(h => (
<th key={h} className="px-4 py-2 text-left font-mono text-xs text-slate-400 uppercase tracking-wider whitespace-nowrap">{h}</th>
                               ))}
</tr>
</thead>
<tbody>
                             {dms.map(dm => {
                               const isSuccess = dm.statut?.toUpperCase().includes('SUCCESS')
                               const isError   = dm.statut?.toUpperCase().includes('ERROR') || dm.statut?.toUpperCase().includes('FAIL')
                               return (
<tr key={dm.nom} className="border-b border-slate-50 hover:bg-slate-50">
<td className="px-4 py-2 font-mono text-xs font-semibold text-slate-700">{dm.nom}</td>
<td className="px-4 py-2 font-mono text-xs text-slate-500">{dm.categorie}</td>
<td className="px-4 py-2 font-mono text-xs text-slate-500">{dm.owner}</td>
<td className="px-4 py-2">
<span className={`font-mono text-xs px-2 py-0.5 rounded border font-semibold
                                       ${isSuccess ? 'bg-emerald-50 text-emerald-600 border-emerald-200'
                                       : isError   ? 'bg-red-50 text-red-600 border-red-200'
                                       :             'bg-slate-50 text-slate-500 border-slate-200'}`}>
                                       {dm.statut}
</span>
</td>
<td className="px-4 py-2 font-mono text-xs text-slate-400 whitespace-nowrap">
                                     {dm.start ? dm.start.slice(11, 19) : '—'}
</td>
<td className="px-4 py-2 font-mono text-xs text-slate-400 whitespace-nowrap">
                                     {dm.end ? dm.end.slice(11, 19) : '—'}
</td>
<td className="px-4 py-2 font-mono text-xs text-blue-600 font-semibold">
                                     {dm.duree || '—'}
</td>
</tr>
                               )
                             })}
</tbody>
</table>
</div>
                       )
                     })()}
</div>
</div>
               )
             })}
</div>
</div>
       )}
</main>
</div>
 )
}