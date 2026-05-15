import { useState, useEffect } from 'react'
import axios from 'axios'

const API = import.meta.env.VITE_API_URL?.replace('/api', '') || 'http://localhost:8000'

const SCHEMAS = ['feeds', 'bsl', 'itbi_ess', 'mfs_bi', 'cxo_bi', 'snd_bi', 'reports']
const PROJETS = ['MOMO', 'KYC', 'CGI', 'CXO', 'EBU', 'GEO', 'GSM', 'IRM', 'RGS', 'BSL', 'DATA', 'COMP', 'RESEAU', 'ECW', 'EWP', 'FIN', 'AIR', 'AUDIT']

const empty = {
  datamart: '', schema_: 'feeds', owner: 'IT', refresh: '06',
  projet: 'MOMO', severity: '2', weight: '', dailytrend: '', nombreoccuenremin: '1H'
}

export default function Admin({ onBack }) {
  const [datamarts, setDatamarts]   = useState([])
  const [loading, setLoading]       = useState(true)
  const [search, setSearch]         = useState('')
  const [showForm, setShowForm]     = useState(false)
  const [editMode, setEditMode]     = useState(false)
  const [form, setForm]             = useState(empty)
  const [saving, setSaving]         = useState(false)
  const [msg, setMsg]               = useState(null)  // { type: 'ok'|'error', text }
  const [confirmDelete, setConfirmDelete] = useState(null)

  useEffect(() => { fetchDatamarts() }, [])

  async function fetchDatamarts() {
    setLoading(true)
    try {
      const res = await axios.get(`${API}/api/admin/datamarts`)
      setDatamarts(res.data)
    } catch (e) {
      setMsg({ type: 'error', text: 'Impossible de charger les datamarts.' })
    }
    setLoading(false)
  }

  function openAdd() {
    setForm(empty)
    setEditMode(false)
    setShowForm(true)
    setMsg(null)
  }

  function openEdit(dm) {
    setForm({
      datamart          : dm.datamart,
      schema_           : dm.schema || 'feeds',
      owner             : dm.owner  || 'IT',
      refresh           : dm.refresh || '06',
      projet            : dm.projet  || 'MOMO',
      severity          : String(dm.severity || '2'),
      weight            : String(dm.weight   || ''),
      dailytrend        : String(dm.dailytrend || ''),
      nombreoccuenremin : dm.nombreoccuenremin || '1H',
    })
    setEditMode(true)
    setShowForm(true)
    setMsg(null)
  }

  async function handleSave() {
    if (!form.datamart || !form.weight || !form.dailytrend) {
      setMsg({ type: 'error', text: 'Nom, Weight et Daily Trend sont obligatoires.' })
      return
    }
    setSaving(true)
    setMsg(null)
    try {
      const payload = { ...form, weight: parseInt(form.weight), dailytrend: parseInt(form.dailytrend) }
      if (editMode) {
        await axios.put(`${API}/api/admin/datamart/${form.datamart}`, payload)
        setMsg({ type: 'ok', text: `Datamart '${form.datamart}' mis à jour avec succès.` })
      } else {
        await axios.post(`${API}/api/admin/datamart`, payload)
        setMsg({ type: 'ok', text: `Datamart '${form.datamart}' ajouté avec succès.` })
      }
      setShowForm(false)
      fetchDatamarts()
    } catch (e) {
      setMsg({ type: 'error', text: e.response?.data?.detail || 'Erreur lors de la sauvegarde.' })
    }
    setSaving(false)
  }

  async function handleDelete(nom) {
    try {
      await axios.delete(`${API}/api/admin/datamart/${nom}`)
      setMsg({ type: 'ok', text: `Datamart '${nom}' supprimé.` })
      setConfirmDelete(null)
      fetchDatamarts()
    } catch (e) {
      setMsg({ type: 'error', text: e.response?.data?.detail || 'Erreur lors de la suppression.' })
      setConfirmDelete(null)
    }
  }

  const filtered = datamarts.filter(d =>
    d.datamart?.toLowerCase().includes(search.toLowerCase()) ||
    d.projet?.toLowerCase().includes(search.toLowerCase())
  )

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800">

      {/* Header */}
      <header className="bg-white border-b border-slate-200 px-8 h-14 flex items-center justify-between sticky top-0 z-50 shadow-sm">
        <div className="flex items-center gap-3">
          <button onClick={onBack}
            className="font-mono text-xs text-slate-500 hover:text-slate-800 border border-slate-200 hover:border-slate-400 px-3 py-1.5 rounded-md transition-colors cursor-pointer">
            ← Retour
          </button>
          <span className="text-slate-300">|</span>
          <span className="font-mono text-sm font-bold text-slate-700">⚙️ Administration</span>
          <span className="font-mono text-xs text-slate-400">— Gestion des datamarts</span>
        </div>
        <button onClick={openAdd}
          className="font-mono text-xs bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg transition-colors cursor-pointer font-semibold">
          + Ajouter un datamart
        </button>
      </header>

      <main className="p-8 max-w-screen-xl mx-auto">

        {/* Message feedback */}
        {msg && (
          <div className={`mb-6 px-4 py-3 rounded-xl font-mono text-xs font-semibold border
            ${msg.type === 'ok'
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-red-50 text-red-700 border-red-200'}`}>
            {msg.type === 'ok' ? '✅ ' : '❌ '}{msg.text}
          </div>
        )}

        {/* Barre de recherche + stats */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <input
              type="text"
              placeholder="🔍 Rechercher un datamart ou projet..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="font-mono text-xs border border-slate-200 rounded-lg px-4 py-2 w-72 focus:outline-none focus:border-blue-400 bg-white"
            />
            <span className="font-mono text-xs text-slate-400">{filtered.length} datamart(s)</span>
          </div>
        </div>

        {/* Tableau */}
        {loading ? (
          <div className="flex items-center justify-center py-20 font-mono text-xs text-slate-400">
            <div className="animate-spin w-4 h-4 border-2 border-slate-200 border-t-blue-500 rounded-full mr-3"></div>
            Chargement...
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200">
                  {['Datamart', 'Schéma', 'Projet', 'Sévérité', 'Weight', 'Daily Trend', 'Refresh', 'Actions'].map(h => (
                    <th key={h} className="px-4 py-3 text-left font-mono text-xs text-slate-400 uppercase tracking-wider whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center font-mono text-xs text-slate-400">
                      Aucun datamart trouvé.
                    </td>
                  </tr>
                ) : filtered.map((dm, i) => (
                  <tr key={dm.datamart} className={`border-b border-slate-50 hover:bg-slate-50 ${i % 2 === 0 ? 'bg-white' : 'bg-slate-50/30'}`}>
                    <td className="px-4 py-3 font-mono text-xs font-bold text-slate-700">{dm.datamart}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">{dm.schema}</td>
                    <td className="px-4 py-3">
                      <span className="font-mono text-xs px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-100">{dm.projet}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`font-mono text-xs px-2 py-0.5 rounded border font-semibold
                        ${dm.severity === '1' ? 'bg-red-50 text-red-600 border-red-200' : 'bg-amber-50 text-amber-600 border-amber-200'}`}>
                        {dm.severity === '1' ? '🔴 Critique' : '🟡 Modéré'}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">{Number(dm.weight).toLocaleString()}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">{Number(dm.dailytrend).toLocaleString()}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">{dm.refresh}h</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <button onClick={() => openEdit(dm)}
                          className="font-mono text-xs px-3 py-1 rounded-lg border border-slate-200 text-slate-600 hover:border-blue-400 hover:text-blue-600 transition-colors cursor-pointer">
                          ✏️ Modifier
                        </button>
                        <button onClick={() => setConfirmDelete(dm.datamart)}
                          className="font-mono text-xs px-3 py-1 rounded-lg border border-slate-200 text-slate-600 hover:border-red-400 hover:text-red-600 transition-colors cursor-pointer">
                          🗑️ Supprimer
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>

      {/* Modal formulaire Ajouter / Modifier */}
      {showForm && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg mx-4">

            {/* Header modal */}
            <div className="flex items-center justify-between px-6 py-5 border-b border-slate-200">
              <span className="font-mono text-sm font-bold text-slate-700">
                {editMode ? `✏️ Modifier — ${form.datamart}` : '➕ Ajouter un datamart'}
              </span>
              <button onClick={() => setShowForm(false)}
                className="font-mono text-xs text-slate-500 hover:text-slate-800 border border-slate-200 px-3 py-1.5 rounded-md cursor-pointer">
                ✕
              </button>
            </div>

            {/* Formulaire */}
            <div className="p-6 space-y-4">

              {/* Nom */}
              <div>
                <label className="font-mono text-xs text-slate-500 uppercase tracking-wider mb-1 block">
                  Nom du datamart <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={form.datamart}
                  onChange={e => setForm(f => ({ ...f, datamart: e.target.value.toUpperCase() }))}
                  disabled={editMode}
                  placeholder="ex: PROD_IT_CGI_DATA_ALL"
                  className={`w-full font-mono text-xs border rounded-lg px-3 py-2 focus:outline-none focus:border-blue-400
                    ${editMode ? 'bg-slate-50 text-slate-400 border-slate-100' : 'border-slate-200 bg-white'}`}
                />
              </div>

              {/* Schéma + Projet */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="font-mono text-xs text-slate-500 uppercase tracking-wider mb-1 block">Schéma</label>
                  <select value={form.schema_} onChange={e => setForm(f => ({ ...f, schema_: e.target.value }))}
                    className="w-full font-mono text-xs border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:border-blue-400 bg-white cursor-pointer">
                    {SCHEMAS.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label className="font-mono text-xs text-slate-500 uppercase tracking-wider mb-1 block">Projet</label>
                  <select value={form.projet} onChange={e => setForm(f => ({ ...f, projet: e.target.value }))}
                    className="w-full font-mono text-xs border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:border-blue-400 bg-white cursor-pointer">
                    {PROJETS.map(p => <option key={p} value={p}>{p}</option>)}
                  </select>
                </div>
              </div>

              {/* Weight + Daily Trend */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="font-mono text-xs text-slate-500 uppercase tracking-wider mb-1 block">
                    Weight <span className="text-red-500">*</span>
                    <span className="text-slate-300 ml-1 normal-case">(volume attendu max)</span>
                  </label>
                  <input type="number" value={form.weight}
                    onChange={e => setForm(f => ({ ...f, weight: e.target.value }))}
                    placeholder="ex: 50000000"
                    className="w-full font-mono text-xs border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:border-blue-400" />
                </div>
                <div>
                  <label className="font-mono text-xs text-slate-500 uppercase tracking-wider mb-1 block">
                    Daily Trend <span className="text-red-500">*</span>
                    <span className="text-slate-300 ml-1 normal-case">(volume attendu min)</span>
                  </label>
                  <input type="number" value={form.dailytrend}
                    onChange={e => setForm(f => ({ ...f, dailytrend: e.target.value }))}
                    placeholder="ex: 48000000"
                    className="w-full font-mono text-xs border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:border-blue-400" />
                </div>
              </div>

              {/* Sévérité + Refresh */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="font-mono text-xs text-slate-500 uppercase tracking-wider mb-1 block">Sévérité</label>
                  <select value={form.severity} onChange={e => setForm(f => ({ ...f, severity: e.target.value }))}
                    className="w-full font-mono text-xs border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:border-blue-400 bg-white cursor-pointer">
                    <option value="1">1 — Critique</option>
                    <option value="2">2 — Modéré</option>
                  </select>
                </div>
                <div>
                  <label className="font-mono text-xs text-slate-500 uppercase tracking-wider mb-1 block">Refresh (heure)</label>
                  <input type="text" value={form.refresh}
                    onChange={e => setForm(f => ({ ...f, refresh: e.target.value }))}
                    placeholder="ex: 06"
                    className="w-full font-mono text-xs border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:border-blue-400" />
                </div>
              </div>

              {/* Owner + Fréquence */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="font-mono text-xs text-slate-500 uppercase tracking-wider mb-1 block">Owner</label>
                  <input type="text" value={form.owner}
                    onChange={e => setForm(f => ({ ...f, owner: e.target.value }))}
                    className="w-full font-mono text-xs border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:border-blue-400" />
                </div>
                <div>
                  <label className="font-mono text-xs text-slate-500 uppercase tracking-wider mb-1 block">Fréquence</label>
                  <select value={form.nombreoccuenremin} onChange={e => setForm(f => ({ ...f, nombreoccuenremin: e.target.value }))}
                    className="w-full font-mono text-xs border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:border-blue-400 bg-white cursor-pointer">
                    <option value="1H">1H</option>
                    <option value="6H">6H</option>
                    <option value="12H">12H</option>
                    <option value="24H">24H</option>
                  </select>
                </div>
              </div>

              {/* Message erreur inline */}
              {msg?.type === 'error' && showForm && (
                <div className="bg-red-50 text-red-700 border border-red-200 rounded-lg px-4 py-2 font-mono text-xs">
                  ❌ {msg.text}
                </div>
              )}
            </div>

            {/* Footer modal */}
            <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-100">
              <button onClick={() => setShowForm(false)}
                className="font-mono text-xs px-4 py-2 rounded-lg border border-slate-200 text-slate-600 hover:border-slate-400 transition-colors cursor-pointer">
                Annuler
              </button>
              <button onClick={handleSave} disabled={saving}
                className={`font-mono text-xs px-4 py-2 rounded-lg font-semibold transition-colors cursor-pointer
                  ${saving ? 'bg-slate-100 text-slate-400 border border-slate-200' : 'bg-blue-600 hover:bg-blue-700 text-white'}`}>
                {saving ? '⏳ Sauvegarde...' : editMode ? '✅ Mettre à jour' : '➕ Ajouter'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal confirmation suppression */}
      {confirmDelete && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm mx-4 p-6">
            <div className="text-center mb-5">
              <div className="text-4xl mb-3">⚠️</div>
              <div className="font-mono text-sm font-bold text-slate-700 mb-2">Confirmer la suppression</div>
              <div className="font-mono text-xs text-slate-500 leading-relaxed">
                Voulez-vous vraiment supprimer <span className="text-red-600 font-bold">{confirmDelete}</span> de prod_datamart_definition ?
                <br/>Cette action est irréversible.
              </div>
            </div>
            <div className="flex gap-3">
              <button onClick={() => setConfirmDelete(null)}
                className="flex-1 font-mono text-xs px-4 py-2 rounded-lg border border-slate-200 text-slate-600 hover:border-slate-400 transition-colors cursor-pointer">
                Annuler
              </button>
              <button onClick={() => handleDelete(confirmDelete)}
                className="flex-1 font-mono text-xs px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold transition-colors cursor-pointer">
                🗑️ Supprimer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
