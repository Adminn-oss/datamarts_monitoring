import { useEffect, useState } from 'react'
import { getHistory } from '../services/api'
import {
 AreaChart, Area, XAxis, YAxis, CartesianGrid,
 Tooltip, ResponsiveContainer, Legend
} from 'recharts'
const CustomTooltip = ({ active, payload, label }) => {
 if (!active || !payload?.length) return null
 return (
<div className="bg-white border border-slate-200 rounded-lg shadow-lg p-3 font-mono text-xs">
<div className="text-slate-500 font-semibold mb-2">{label}</div>
     {payload.map(p => (
<div key={p.dataKey} style={{ color: p.color }} className="flex justify-between gap-4">
<span>{p.name}</span>
<span className="font-bold">{p.value}</span>
</div>
     ))}
</div>
 )
}
export default function HealthHistory() {
 const [data, setData]       = useState([])
 const [loading, setLoading] = useState(true)
 useEffect(() => {
   getHistory()
     .then(res => { setData(res.data); setLoading(false) })
     .catch(() => setLoading(false))
 }, [])
 if (loading) return (
<div className="flex items-center gap-2 font-mono text-xs text-slate-400 py-8 justify-center">
<div className="animate-spin w-3 h-3 border-2 border-slate-200 border-t-blue-500 rounded-full"></div>
     Chargement de l'historique...
</div>
 )
 if (!data.length) return (
<div className="font-mono text-xs text-slate-400 py-8 text-center">
     Aucun historique disponible — lancez plusieurs checkings pour voir l'évolution.
</div>
 )
 return (
<div>
<div className="flex items-center justify-between mb-4">
<div>
<div className="font-mono text-sm font-bold text-slate-700">Historique de santé globale</div>
<div className="font-mono text-xs text-slate-400 mt-1">
           Évolution du statut de tous les datamarts dans le temps
</div>
</div>
<div className="font-mono text-xs text-slate-400">
         {data.length} run(s) archivé(s)
</div>
</div>
<ResponsiveContainer width="100%" height={220}>
<AreaChart data={data} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
<defs>
<linearGradient id="gradFail" x1="0" y1="0" x2="0" y2="1">
<stop offset="5%"  stopColor="#ef4444" stopOpacity={0.15} />
<stop offset="95%" stopColor="#ef4444" stopOpacity={0} />
</linearGradient>
<linearGradient id="gradWarn" x1="0" y1="0" x2="0" y2="1">
<stop offset="5%"  stopColor="#f59e0b" stopOpacity={0.15} />
<stop offset="95%" stopColor="#f59e0b" stopOpacity={0} />
</linearGradient>
<linearGradient id="gradOk" x1="0" y1="0" x2="0" y2="1">
<stop offset="5%"  stopColor="#10b981" stopOpacity={0.15} />
<stop offset="95%" stopColor="#10b981" stopOpacity={0} />
</linearGradient>
</defs>
<CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
<XAxis
           dataKey="date"
           tick={{ fill: '#94a3b8', fontFamily: 'monospace', fontSize: 9 }}
           tickLine={false}
           axisLine={{ stroke: '#e2e8f0' }}
         />
<YAxis
           tick={{ fill: '#94a3b8', fontFamily: 'monospace', fontSize: 9 }}
           tickLine={false}
           axisLine={{ stroke: '#e2e8f0' }}
           allowDecimals={false}
           width={30}
         />
<Tooltip content={<CustomTooltip />} />
<Legend
           wrapperStyle={{ fontFamily: 'monospace', fontSize: '11px', paddingTop: '8px' }}
         />
<Area type="monotone" dataKey="nb_fail" name="Failed"  stroke="#ef4444" fill="url(#gradFail)" strokeWidth={2} />
<Area type="monotone" dataKey="nb_warn" name="Warned"  stroke="#f59e0b" fill="url(#gradWarn)" strokeWidth={2} />
<Area type="monotone" dataKey="nb_ok"   name="Passed"  stroke="#10b981" fill="url(#gradOk)"   strokeWidth={2} />
</AreaChart>
</ResponsiveContainer>
</div>
 )
}