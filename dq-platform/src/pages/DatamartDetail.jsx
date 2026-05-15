import { useState, useEffect } from 'react'
import { getDatamart, getSummary } from '../services/api'
import axios from 'axios'

const API = import.meta.env.VITE_API_URL?.replace('/api', '') || 'http://localhost:8000'
import HealthChart from '../components/HealthChart'
import Tooltip from '../components/Tooltip'

// ── Descriptions des datamarts ───────────────────────────────
const DATAMART_DESCRIPTIONS = {
  "PROD_IT_CGI_DATA": "Trafic voix, data et usages des abonnés MTN par jour. Contient le volume d'appels, les durées, les données consommées et les usages MoMo, répartis par destination (On-Net, Off-Net, International, Roaming).",
  "KYC_PRIMARY_SIM_SCORING": "Score de probabilité qu'un numéro MTN soit la SIM principale de l'abonné. Basé sur les comportements d'usage (appels sortants, data, MoMo) et les caractéristiques du terminal.",
  "KYC_HIGH_CLTV_SCORING": "Score de valeur client à long terme (Customer Lifetime Value). Identifie les abonnés à fort potentiel selon leur profil de recharge, d'usage et d'adoption des offres.",
  "PROD_CXO_HOURLY_ANALYSIS": "Analyse horaire des KPIs MoMo (CASH_IN, CASH_OUT, P2P, AIRTIME...). Permet de suivre l'évolution des transactions heure par heure et de détecter des anomalies intra-journalières.",
  "BENIN_WHO_SEES_WHO_V2": "Interactions entre abonnés MTN et numéros compétiteurs (MOOV, SBIN). Mesure le trafic voix et SMS échangé avec la concurrence pour évaluer le risque de churn.",
  "PROD_RGS_COMPETITORS": "Abonnés MTN détectés comme multi-SIM avec un compétiteur actif (MOOV ou SBIN). Indicateur clé de fidélisation et de risque de désabonnement.",
  "LOCATION_SUBS": "Snapshot quotidien de la localisation des abonnés actifs par cellule réseau. Associe chaque abonné à une antenne, une commune, un département et une région géographique.",
  "LOCATION_SUBS_HIST": "Historique de localisation des abonnés par cellule et par site. Permet de suivre les évolutions de couverture réseau et de mobilité des abonnés dans le temps.",
  "PROD_MSISDN_RGS_SNAP": "Snapshot des indicateurs RGS (Revenue Generating Subscribers) par abonné. Contient les statuts d'activité sur 1, 7, 30, 60 et 90 jours ainsi que les mouvements (churn, gross add, returner).",
  "PROD_CUSTOMER_DATA_KPIS": "KPIs data et voix par abonné sur différentes fenêtres temporelles (1, 7, 30, 60, 90 jours). Permet d'identifier les utilisateurs data only, voice only et les tendances d'adoption.",
  "PROD_CXO_BI": "KPIs CXO journaliers agrégés : RGS, MAU, churn, gross add, net add, MAB et C2B. Vue de synthèse pour le management sur la santé globale de la base abonnés.",
  "FACT_MOMO_ALL_POWER_BI": "Transactions MoMo financières par type (CASH_IN, CASH_OUT, P2P, REMITTANCE, BILL_PAYMENT...). Contient les volumes, valeurs et frais par jour et par région.",
  "FACT_MOMO_NON_FINAN": "Indicateurs non financiers MoMo : utilisateurs actifs (MAU), abonnés actifs (RGA), utilisateurs app (APP_USER) sur plusieurs fenêtres temporelles.",
  "FACT_MOMO_NON_FINAN_VALUE": "Valeurs monétaires associées aux indicateurs non financiers MoMo. Complète FACT_MOMO_NON_FINAN avec la dimension financière des usages.",
  "FACT_MOMO_PARTNE": "Transactions MoMo par partenaire commercial (dealer, région). Permet d'analyser la performance des canaux de distribution et des partenaires MoMo.",
  "PROD_HD_MOMO_REFILL_TRX": "Transactions de recharge MoMo — AIRTIME et BUNDLE. Suivi des rechargements par type, montant, profil émetteur et contexte de transaction.",
  "PROD_BANDEVALUE_CELL": "Trafic réseau détaillé par cellule radio (antenne). Contient les appels, durées, volumes data et usages par destination et type de trafic, à la granularité cellule.",
  "PROD_EBU_CUG_TRAFFIC": "Trafic des clients entreprises (EBU) et groupes fermés (CUG). Analyse la voix, la data et les usages des abonnés professionnels par type de destination.",
}

const CHECK_DESCRIPTIONS = {
  "Doublons": "Des lignes identiques ont été trouvées sur la même date. Indique un double chargement des données source.",
  "Jours manquants": "Des dates sont absentes dans la série temporelle. Le chargement a peut-être sauté certains jours.",
  "Volumétrie KO": "La quantité de données a varié de plus de 50% par rapport à la référence XA. Variation anormale.",
  "Volumétrie WARN": "La quantité de données a varié entre 25% et 50% par rapport à la référence XA. À surveiller.",
  "Freshness": "Mesure le retard entre aujourd'hui et la dernière date disponible dans les données.",
  "Trend anomalies": "Des jours où la valeur s'écarte de plus de 30% de la moyenne des 7 derniers jours.",
  "Trend warnings": "Des jours avec un écart entre 18% et 30% de la moyenne mobile. Moins grave mais à surveiller.",
  "Complétude": "Vérifie qu'aucune valeur nulle n'est présente sur les colonnes KPIs.",
  "Outliers": "Détecte les valeurs statistiquement aberrantes via z-score. Les points trop éloignés de la moyenne sont signalés.",
}

const ACTIONS = {
  doublons: {
    titre: "Doublons détectés", icon: "🔄", couleur: "red",
    actions: [
      "Vérifier le script ETL — un double chargement a probablement eu lieu",
      "Exécuter DELETE FROM prod_datamart_kpi_trend WHERE datamart = '...' AND date_key IN (...dates...)",
      "Relancer l'INSERT pour les dates concernées",
      "Vérifier les logs du pipeline source",
    ]
  },
  jours_manquants: {
    titre: "Jours manquants", icon: "📅", couleur: "red",
    actions: [
      "Vérifier si le job de chargement a tourné sur les dates manquantes",
      "Contrôler les logs du scheduler (crontab / Airflow / SSIS)",
      "Charger manuellement les dates manquantes via le script INSERT",
      "Vérifier si la source était disponible ces jours-là",
    ]
  },
  freshness: {
    titre: "Données non à jour", icon: "⏰", couleur: "red",
    actions: [
      "Vérifier que le job de chargement quotidien s'est exécuté",
      "Contrôler les logs d'erreur du pipeline ETL",
      "Vérifier la disponibilité de la source (table Hive / Presto)",
      "Contacter l'équipe ETL si le retard dépasse 2 jours",
    ]
  },
  volumetrie: {
    titre: "Anomalie de volumétrie", icon: "📊", couleur: "amber",
    actions: [
      "Comparer le volume du jour concerné avec les jours précédents",
      "Vérifier si un événement métier explique la variation (promo, panne...)",
      "Contrôler la table source pour ce jour-là",
      "Vérifier si le filtre de chargement est correct",
    ]
  },
  trend: {
    titre: "Anomalie de tendance", icon: "📈", couleur: "amber",
    actions: [
      "Vérifier si l'anomalie correspond à un événement métier connu",
      "Analyser le KPI concerné sur le graphe pour identifier la date exacte",
      "Comparer avec les mêmes jours les semaines précédentes",
      "Escalader à l'équipe métier si aucune explication trouvée",
    ]
  },
  completude: {
    titre: "Valeurs nulles détectées", icon: "⚠️", couleur: "amber",
    actions: [
      "Identifier les colonnes concernées dans les métriques détaillées",
      "Vérifier la source pour ces colonnes sur les dates concernées",
      "Contrôler si le calcul de la colonne a changé dans le script ETL",
      "Vérifier si la table source contient des NULLs",
    ]
  },
  outliers: {
    titre: "Valeurs aberrantes (LOWS/HIGHS)", icon: "🎯", couleur: "amber",
    actions: [
      "Visualiser les points aberrants sur le graphe (points rouges)",
      "Vérifier si ces valeurs extrêmes sont réelles ou dues à un bug ETL",
      "Comparer avec la source pour ces dates précises",
      "Si réelles, documenter l'événement pour éviter de futures alertes",
    ]
  },
}

function ActionPanel({ details, resume }) {
  const actionsAfficher = []
  if (details?.doublons > 0) actionsAfficher.push(ACTIONS.doublons)
  if (details?.jours_manquants > 0) actionsAfficher.push(ACTIONS.jours_manquants)
  if (details?.freshness?.includes('❌') || details?.freshness?.includes('retard'))
    actionsAfficher.push(ACTIONS.freshness)
  if (details?.volumetrie_ko > 0) actionsAfficher.push(ACTIONS.volumetrie)
  if (details?.trend_anomalies > 0) actionsAfficher.push(ACTIONS.trend)
  if (details?.completude?.includes('critique') && !details?.completude?.startsWith('0'))
    actionsAfficher.push(ACTIONS.completude)
  if (details?.lows > 0 || details?.highs > 0)
    actionsAfficher.push(ACTIONS.outliers)

  if (actionsAfficher.length === 0) return (
    <div className="p-6 text-center">
      <div className="text-2xl mb-3">✅</div>
      <div className="font-mono text-xs font-semibold text-emerald-600 mb-1">Aucune action requise</div>
      <div className="font-mono text-xs text-slate-400">Toutes les vérifications sont passées.</div>
    </div>
  )

  return (
    <div className="p-4 space-y-4">
      {actionsAfficher.map((a, i) => {
        const colors = {
          red: { bg: 'bg-red-50', border: 'border-red-200', title: 'text-red-700', dot: 'bg-red-500' },
          amber: { bg: 'bg-amber-50', border: 'border-amber-200', title: 'text-amber-700', dot: 'bg-amber-500' },
        }
        const c = colors[a.couleur]
        return (
          <div key={i} className={`${c.bg} border ${c.border} rounded-xl p-4`}>
            <div className="flex items-center gap-2 mb-3">
              <span className="text-base">{a.icon}</span>
              <span className={`font-mono text-xs font-bold ${c.title} uppercase tracking-wider`}>{a.titre}</span>
            </div>
            <ol className="space-y-2">
              {a.actions.map((act, j) => (
                <li key={j} className="flex items-start gap-2">
                  <span className={`w-4 h-4 rounded-full ${c.dot} text-white font-mono text-xs flex items-center justify-center flex-shrink-0 mt-0.5`}>
                    {j + 1}
                  </span>
                  <span className="font-mono text-xs text-slate-600 leading-relaxed">{act}</span>
                </li>
              ))}
            </ol>
          </div>
        )
      })}
    </div>
  )
}

function CheckBadge({ label, type, details }) {
  const [show, setShow] = useState(false)
  const match = label.match(/^(.+?)(?:\s*\((\d+)\))?$/)
  const checkKey = match?.[1]?.trim()
  const desc = CHECK_DESCRIPTIONS[checkKey]

  const bgBadge = type === 'critique'
    ? 'bg-red-50 text-red-700 border-red-100'
    : type === 'warning'
      ? 'bg-amber-50 text-amber-700 border-amber-100'
      : 'bg-emerald-50 text-emerald-700 border-emerald-100'

  const icon = type === 'critique' ? '❌' : type === 'warning' ? '⚠' : '✓'

  return (
    <div className="relative" onMouseEnter={() => setShow(true)} onMouseLeave={() => setShow(false)}>
      <div className={`flex items-center gap-2 font-mono text-xs p-2 rounded-lg border ${desc ? 'cursor-help' : ''} ${bgBadge}`}>
        <span>{icon}</span>
        <span>{label}</span>
        {desc && <span className="ml-auto text-slate-300 text-xs">ⓘ</span>}
      </div>
      {show && desc && (
        <div className="absolute left-0 top-full mt-1 z-50 w-72 bg-slate-800 text-white text-xs rounded-xl shadow-xl px-4 py-3 leading-relaxed">
          {desc}
          <div className="absolute bottom-full left-4 border-4 border-transparent border-b-slate-800"></div>
        </div>
      )}
    </div>
  )
}


// ── Snapshot du jour — grille des 7 checks ───────────────────
// Explications et actions par check — pour le tooltip enrichi
const CHECK_TOOLTIP_INFO = {
  "Complétude": {
    explication: "Vérifie qu'aucune valeur KPI n'est nulle sur la dernière date. Des nulls indiquent un chargement incomplet des données.",
    action_ok: "Toutes les valeurs KPI sont présentes sur cette date.",
    action_warn: "Certaines colonnes KPI contiennent des valeurs nulles. Vérifier la source.",
    action_critique: "Plusieurs colonnes KPI sont vides (≥ 5% nulls). Le chargement est probablement incomplet — relancer l'ETL.",
  },
  "Doublons": {
    explication: "Vérifie qu'il n'y a pas de lignes en double sur la date du jour. Un doublon indique un double chargement.",
    action_ok: "Aucun doublon détecté sur cette date.",
    action_critique: "Des doublons existent sur cette date. Supprimer les doublons et vérifier le script ETL.",
  },
  "Jours manquants": {
    explication: "Vérifie que toutes les dates récentes sont présentes. Des jours manquants indiquent un saut dans le chargement.",
    action_ok: "La série de dates est continue jusqu'à aujourd'hui.",
    action_critique: "Des jours sont absents depuis la dernière date. Vérifier les logs du scheduler ETL.",
  },
  "Freshness": {
    explication: "Mesure le retard entre la dernière date disponible et aujourd'hui. J-1 est normal après un ETL quotidien.",
    action_ok: "Les données sont à jour — dernier chargement hier (J-1).",
    action_warn: "2 à 3 jours de retard. Le chargement a peut-être sauté — vérifier les logs.",
    action_critique: "Plus de 3 jours sans mise à jour. Le pipeline ETL est probablement en erreur — action urgente.",
  },
  "Volumétrie": {
    explication: "Compare le volume du jour à XA (moyenne du même jour sur les 4 semaines précédentes). Détecte les chutes à zéro et les variations brutales confirmées.",
    action_ok: "Le volume est dans les seuils attendus par rapport à XA.",
    action_warn: "Variation > 50% mais non confirmée par le z-score. À surveiller.",
    action_critique: "Chute vers zéro détectée OU variation > 100% confirmée par z-score. Vérifier la source immédiatement.",
  },
  "Outliers Z-score": {
    explication: "Détecte les valeurs statistiquement aberrantes via z-score (|z| > 4). Une valeur est aberrante si elle s'éloigne trop de la moyenne historique.",
    action_ok: "Aucune valeur aberrante détectée sur cette date.",
    action_warn: "Valeur suspecte détectée (z-score élevé mais non confirmé).",
    action_critique: "Valeur aberrante confirmée sur cette date. Vérifier si réelle ou due à un bug ETL.",
  },
  "Trend MM7": {
    explication: "Compare la valeur du jour à la moyenne mobile des 7 derniers jours. Détecte les ruptures de tendance brutales (> 30%).",
    action_ok: "La tendance est normale — valeur cohérente avec les 7 derniers jours.",
    action_warn: "Légère rupture de tendance (18-30%). À surveiller.",
    action_critique: "Rupture de tendance > 30% sur cette date. Vérifier si un événement métier l'explique.",
  },
}

// Carte tooltip enrichie pour un check
function CheckTooltipCard({ check }) {
  const [visible, setVisible] = useState(false)
  const info = CHECK_TOOLTIP_INFO[check.check] || {}

  const cfg = {
    critique: { bg: 'bg-red-100', icon: '❌', color: 'text-red-700', border: 'border-red-200', tooltipBorder: 'border-red-400' },
    warning: { bg: 'bg-amber-100', icon: '⚠️', color: 'text-amber-700', border: 'border-amber-200', tooltipBorder: 'border-amber-400' },
    ok: { bg: 'bg-emerald-100', icon: '✅', color: 'text-emerald-700', border: 'border-emerald-200', tooltipBorder: 'border-emerald-400' },
  }
  const c = cfg[check.statut] || cfg.ok

  // Action à afficher selon le statut
  const action = check.statut === 'critique' ? info.action_critique
    : check.statut === 'warning' ? (info.action_warn || info.action_ok)
      : info.action_ok

  return (
    <div
      className="relative"
      onMouseEnter={() => setVisible(true)}
      onMouseLeave={() => setVisible(false)}
    >
      {/* Case du check */}
      <div className={`${c.bg} px-3 py-3 flex flex-col items-center gap-1 cursor-help h-full`}>
        <span className="text-sm">{c.icon}</span>
        <span className={`font-mono text-xs font-semibold text-center leading-tight ${c.color}`}>
          {check.check}
        </span>
        <span className="font-mono text-xs text-slate-500 text-center leading-tight line-clamp-2">
          {check.detail}
        </span>
      </div>

      {/* Tooltip enrichi */}
      {visible && (
        <div className={`absolute left-full top-0 ml-2 z-[9999] w-72
          bg-slate-900 text-white rounded-xl shadow-2xl border ${c.tooltipBorder}
          text-xs font-mono overflow-hidden`}>
          {/* Header tooltip */}
          <div className={`px-4 py-2 flex items-center gap-2
            ${check.statut === 'critique' ? 'bg-red-900/60'
              : check.statut === 'warning' ? 'bg-amber-900/60'
                : 'bg-emerald-900/60'}`}>
            <span>{c.icon}</span>
            <span className={`font-bold uppercase tracking-wider ${c.color}`}>
              {check.check} — {check.statut === 'critique' ? 'ANOMALIE' : check.statut === 'warning' ? 'WARNING' : 'OK'}
            </span>
          </div>
          {/* Détail du jour */}
          <div className="px-4 py-2 border-b border-slate-700">
            <div className="text-slate-400 text-xs mb-1 uppercase tracking-wider">Ce qui s'est passé</div>
            <div className="text-white leading-relaxed">{check.detail}</div>
          </div>
          {/* Explication du check */}
          {info.explication && (
            <div className="px-4 py-2 border-b border-slate-700">
              <div className="text-slate-400 text-xs mb-1 uppercase tracking-wider">Ce que vérifie ce check</div>
              <div className="text-slate-300 leading-relaxed">{info.explication}</div>
            </div>
          )}
          {/* Action recommandée */}
          {action && check.statut !== 'ok' && (
            <div className="px-4 py-2">
              <div className="text-slate-400 text-xs mb-1 uppercase tracking-wider">Action recommandée</div>
              <div className={`leading-relaxed font-semibold
                ${check.statut === 'critique' ? 'text-red-300' : 'text-amber-300'}`}>
                → {action}
              </div>
            </div>
          )}
          {check.statut === 'ok' && action && (
            <div className="px-4 py-2">
              <div className="text-emerald-400 leading-relaxed">{action}</div>
            </div>
          )}
          {/* Flèche pointant vers la case */}
          <div className="absolute top-full left-1/2 -translate-x-1/2 border-8 border-transparent border-t-slate-900" />
        </div>
      )}
    </div>
  )
}

function SnapshotJour({ snapshot, derniere_date }) {
  if (!snapshot || !snapshot.length) return null

  const nb_crit = snapshot.filter(c => c.statut === 'critique').length
  const nb_warn = snapshot.filter(c => c.statut === 'warning').length
  const nb_ok = snapshot.filter(c => c.statut === 'ok').length

  const statut_global =
    nb_crit > 0 ? 'critique' :
      nb_warn > 0 ? 'warning' : 'ok'

  const headerCfg = {
    critique: { bg: 'bg-red-50 border-red-200', icon: '❌', label: 'ANOMALIE', color: 'text-red-700' },
    warning: { bg: 'bg-amber-50 border-amber-200', icon: '⚠️', label: 'WARNING', color: 'text-amber-700' },
    ok: { bg: 'bg-emerald-50 border-emerald-200', icon: '✅', label: 'OK', color: 'text-emerald-700' },
  }
  const h = headerCfg[statut_global]

  return (
    <div className={`border rounded-xl overflow-visible ${h.bg} mb-6`}>
      {/* En-tête */}
      <div className="flex items-center justify-between px-5 py-3 border-b border-inherit">
        <div className="flex items-center gap-2">
          <span className="text-base">{h.icon}</span>
          <span className={`font-mono text-xs font-bold uppercase tracking-wider ${h.color}`}>
            État du jour — {derniere_date}
          </span>
        </div>
        <div className="flex items-center gap-3 font-mono text-xs">
          {nb_crit > 0 && <span className="text-red-600 font-bold">{nb_crit} critique(s)</span>}
          {nb_warn > 0 && <span className="text-amber-600 font-semibold">{nb_warn} warning(s)</span>}
          {nb_ok > 0 && <span className="text-emerald-600">{nb_ok} OK</span>}
        </div>
      </div>

      {/* Grille des 7 checks — chacun avec tooltip enrichi */}
      <div className="grid grid-cols-7 divide-x divide-white/60">
        {snapshot.map((check, i) => (
          <CheckTooltipCard key={i} check={check} />
        ))}
      </div>
    </div>
  )
}


// ── Panneau détail des anomalies ────────────────────────────
function AnomaliesDetail({ anomalies, titre = "Détail des anomalies" }) {
  const [filtre, setFiltre] = useState(null)   // null | 'critique' | 'warning'
  const [filtreType, setFiltreType] = useState(null) // null | 'Volumétrie' | 'Trend MM7' | ...

  if (!anomalies || anomalies.length === 0) return (
    <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-5 mb-6 text-center">
      <span className="font-mono text-xs text-emerald-600">✓ Aucune anomalie détectée sur la période</span>
    </div>
  )

  const types = [...new Set(anomalies.map(a => a.type).filter(Boolean))]

  const filtered = anomalies.filter(a => {
    if (filtre && a.severite !== filtre) return false
    if (filtreType && a.type !== filtreType) return false
    return true
  })

  const nb_crit = anomalies.filter(a => a.severite === 'critique').length
  const nb_warn = anomalies.filter(a => a.severite === 'warning').length

  function fmtVal(v) {
    if (v == null) return '—'
    if (Math.abs(v) >= 1_000_000) return (v / 1_000_000).toFixed(2) + 'M'
    if (Math.abs(v) >= 1_000) return (v / 1_000).toFixed(1) + 'k'
    return Number(v).toFixed(0)
  }

  const kpiTypeBadge = {
    'volume': { bg: 'bg-blue-50 text-blue-600 border-blue-200', label: 'volume' },
    'ratio': { bg: 'bg-purple-50 text-purple-600 border-purple-200', label: 'ratio' },
    'volatile': { bg: 'bg-orange-50 text-orange-600 border-orange-200', label: 'volatile' },
  }

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-sm mb-6">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
        <span className="font-mono text-xs font-bold text-slate-600 uppercase tracking-wider">
          🔍 {titre}
        </span>
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs text-red-600 font-semibold">{nb_crit} critique(s)</span>
          <span className="font-mono text-xs text-slate-300">·</span>
          <span className="font-mono text-xs text-amber-600">{nb_warn} warning(s)</span>
        </div>
      </div>

      {/* Filtres */}
      <div className="flex flex-wrap gap-2 px-5 py-3 border-b border-slate-50 bg-slate-50/50">
        <button
          onClick={() => setFiltre(null)}
          className={`font-mono text-xs px-3 py-1 rounded-full border transition-colors cursor-pointer
            ${!filtre ? 'bg-slate-700 text-white border-slate-700' : 'bg-white text-slate-500 border-slate-200 hover:border-slate-400'}`}
        >Tous ({anomalies.length})</button>
        <button
          onClick={() => setFiltre(filtre === 'critique' ? null : 'critique')}
          className={`font-mono text-xs px-3 py-1 rounded-full border transition-colors cursor-pointer
            ${filtre === 'critique' ? 'bg-red-600 text-white border-red-600' : 'bg-white text-red-500 border-red-200 hover:border-red-400'}`}
        >❌ Critique ({nb_crit})</button>
        <button
          onClick={() => setFiltre(filtre === 'warning' ? null : 'warning')}
          className={`font-mono text-xs px-3 py-1 rounded-full border transition-colors cursor-pointer
            ${filtre === 'warning' ? 'bg-amber-500 text-white border-amber-500' : 'bg-white text-amber-500 border-amber-200 hover:border-amber-400'}`}
        >⚠️ Warning ({nb_warn})</button>
        <div className="w-px bg-slate-200 mx-1" />
        {types.map(t => (
          <button key={t}
            onClick={() => setFiltreType(filtreType === t ? null : t)}
            className={`font-mono text-xs px-3 py-1 rounded-full border transition-colors cursor-pointer
              ${filtreType === t ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-500 border-slate-200 hover:border-blue-300'}`}
          >{t}</button>
        ))}
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        {filtered.length === 0 ? (
          <div className="font-mono text-xs text-slate-400 py-6 text-center">Aucune anomalie pour ce filtre</div>
        ) : (
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50">
                <th className="px-4 py-2 text-left font-mono text-xs text-slate-400 uppercase tracking-wider">Date</th>
                <th className="px-4 py-2 text-left font-mono text-xs text-slate-400 uppercase tracking-wider">Sévérité</th>
                <th className="px-4 py-2 text-left font-mono text-xs text-slate-400 uppercase tracking-wider">Type check</th>
                <th className="px-4 py-2 text-left font-mono text-xs text-slate-400 uppercase tracking-wider">KPI</th>
                <th className="px-4 py-2 text-right font-mono text-xs text-slate-400 uppercase tracking-wider">Valeur du jour</th>
                <th className="px-4 py-2 text-right font-mono text-xs text-blue-500 uppercase tracking-wider">XA attendu</th>
                <th className="px-4 py-2 text-right font-mono text-xs text-slate-400 uppercase tracking-wider">Variation</th>
                <th className="px-4 py-2 text-left font-mono text-xs text-slate-400 uppercase tracking-wider">Raison</th>
                {anomalies[0]?.datamart && (
                  <th className="px-4 py-2 text-left font-mono text-xs text-slate-400 uppercase tracking-wider">Datamart</th>
                )}
              </tr>
            </thead>
            <tbody>
              {filtered.map((a, i) => {
                const isCrit = a.severite === 'critique'
                const rowBg = isCrit ? 'bg-red-50/40' : 'bg-amber-50/30'
                const varColor = a.variation
                  ? (a.variation.startsWith('-') ? 'text-red-600' : 'text-emerald-600')
                  : 'text-slate-400'
                const ktCfg = a.kpi_type ? kpiTypeBadge[a.kpi_type] : null
                return (
                  <tr key={i} className={`border-b border-slate-50 ${rowBg} hover:brightness-95`}>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-700 font-semibold whitespace-nowrap">{a.date || '—'}</td>
                    <td className="px-4 py-2.5">
                      <span className={`font-mono text-xs px-2 py-0.5 rounded border font-semibold
                        ${isCrit
                          ? 'bg-red-50 text-red-600 border-red-200'
                          : 'bg-amber-50 text-amber-600 border-amber-200'}`}>
                        {isCrit ? '❌ Critique' : '⚠️ Warning'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-600">{a.type || '—'}</td>
                    <td className="px-4 py-2.5">
                      {a.kpi ? (
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-xs text-slate-700 font-semibold">{a.kpi}</span>
                          {ktCfg && (
                            <span className={`font-mono text-xs px-1.5 py-0.5 rounded border ${ktCfg.bg}`}>
                              {ktCfg.label}
                            </span>
                          )}
                        </div>
                      ) : <span className="text-slate-300">—</span>}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-700 font-semibold">
                      {fmtVal(a.valeur)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs text-blue-600 font-semibold">
                      {fmtVal(a.xa)}
                    </td>
                    <td className={`px-4 py-2.5 text-right font-mono text-xs font-bold ${varColor}`}>
                      {a.variation || '—'}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-500 max-w-xs truncate" title={a.raison || ''}>
                      {a.raison || '—'}
                    </td>
                    {a.datamart && (
                      <td className="px-4 py-2.5 font-mono text-xs text-slate-600">{a.datamart}</td>
                    )}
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


// ── Santé sur la période ─────────────────────────────────────
function SantePeriode({ sante_periode, nb_jours, anomalies_detail }) {
  const [showDetail, setShowDetail] = useState(false)
  if (!sante_periode) return null

  const niveauCfg = {
    stable: { bg: 'bg-emerald-50 border-emerald-200', color: 'text-emerald-700', label: '✅ Stable' },
    instable: { bg: 'bg-amber-50 border-amber-200', color: 'text-amber-700', label: '⚠️ Instable' },
    critique: { bg: 'bg-red-50 border-red-200', color: 'text-red-700', label: '❌ Critique' },
  }
  const cfg = niveauCfg[sante_periode.niveau] || niveauCfg.stable

  // Barre de score visuelle
  const score = sante_periode.score_stabilite ?? 100
  const barColor =
    score >= 90 ? 'bg-emerald-500' :
      score >= 70 ? 'bg-amber-500' : 'bg-red-500'

  return (
    <div className={`border rounded-xl p-5 mb-6 ${cfg.bg}`}>
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <span className={`font-mono text-xs font-bold uppercase tracking-wider ${cfg.color}`}>
            📊 Santé sur la période — {nb_jours} jour(s) analysé(s)
          </span>
        </div>
        <span className={`font-mono text-xs font-bold px-3 py-1 rounded-lg border ${cfg.bg} ${cfg.color}`}>
          {cfg.label}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-6">
        {/* Score de stabilité */}
        <div>
          <div className="font-mono text-xs text-slate-500 mb-2">Score de stabilité</div>
          <div className={`font-bold text-3xl ${cfg.color} leading-none mb-2`}>{score}<span className="text-base font-normal">/100</span></div>
          <div className="w-full bg-white/70 rounded-full h-2">
            <div className={`${barColor} h-2 rounded-full transition-all`} style={{ width: `${score}%` }} />
          </div>
        </div>

        {/* Anomalies détectées */}
        <div>
          <div className="font-mono text-xs text-slate-500 mb-2">Anomalies détectées</div>
          <div className="font-bold text-3xl text-red-600 leading-none">
            {sante_periode.nb_anomalies_total}
          </div>
          <div className="font-mono text-xs text-slate-400 mt-1">
            + {sante_periode.nb_warnings_total} warning(s)
          </div>
        </div>

        {/* Interprétation */}
        <div>
          <div className="font-mono text-xs text-slate-500 mb-2">Interprétation</div>
          <div className={`font-mono text-xs ${cfg.color} leading-relaxed`}>
            {sante_periode.niveau === 'stable' && 'Ce datamart est fiable sur la période. Peu ou pas d\'anomalies détectées.'}
            {sante_periode.niveau === 'instable' && 'Ce datamart présente des irrégularités. Surveiller l\'évolution.'}
            {sante_periode.niveau === 'critique' && 'Ce datamart est fortement dégradé sur la période. Action requise.'}
          </div>
          {anomalies_detail?.length > 0 && (
            <button
              onClick={() => setShowDetail(v => !v)}
              className="mt-3 font-mono text-xs px-3 py-1.5 rounded-lg border border-current cursor-pointer hover:opacity-80 transition-opacity flex items-center gap-1"
            >
              {showDetail ? '▾ Masquer le détail' : `▸ Voir le détail (${anomalies_detail.length} événement(s))`}
            </button>
          )}
        </div>
      </div>

      {showDetail && anomalies_detail?.length > 0 && (
        <div className="mt-4 pt-4 border-t border-white/40">
          <AnomaliesDetail anomalies={anomalies_detail} titre="Détail des anomalies sur la période" />
        </div>
      )}
    </div>
  )
}


// ── Tableau comparaison 4 semaines ───────────────────────────
function Tableau4Semaines({ detail }) {
  const comp = detail.comparaison_4sem || []
  const kpis = detail.kpis_disponibles || []

  const seen = new Set()
  const kpiDataDedup = (detail.kpi_data || []).filter(r => {
    if (seen.has(r.date)) return false
    seen.add(r.date)
    return true
  })

  const last8 = kpiDataDedup.slice(-8)

  if (!last8.length) return (
    <div className="font-mono text-xs text-slate-400 py-4 text-center">
      Données insuffisantes pour le tableau.
    </div>
  )

  function getXAForRow(row, kpi) {
    const xaKey = 'xa_' + kpi
    const val = row[xaKey]
    if (val != null && !isNaN(val)) return val
    const vals = (detail.kpi_data || []).map(r => r[xaKey]).filter(v => v != null && !isNaN(v))
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null
  }

  function getXA(kpi) {
    const xaKey = 'xa_' + kpi
    const vals = last8.map(r => r[xaKey]).filter(v => v != null && !isNaN(v))
    if (!vals.length) {
      const compVals = comp.map(r => r[xaKey]).filter(v => v != null && !isNaN(v))
      if (compVals.length) return compVals.reduce((a, b) => a + b, 0) / compVals.length
      return null
    }
    return vals.reduce((a, b) => a + b, 0) / vals.length
  }

  function getTaux(val, xa) {
    if (xa == null || xa === 0 || val == null) return null
    return ((val - xa) / Math.abs(xa)) * 100
  }

  function tauxStyle(t) {
    if (t == null) return { color: 'text-slate-400', bg: '' }
    const abs = Math.abs(t)
    if (abs <= 10) return { color: 'text-emerald-600 font-semibold', bg: 'bg-emerald-50' }
    if (abs <= 30) return { color: 'text-amber-600 font-bold',       bg: 'bg-amber-50'   }
    return               { color: 'text-red-600 font-bold',         bg: 'bg-red-50'     }
  }

  function fmtTaux(t) {
    if (t == null) return '—'
    return `${t >= 0 ? '+' : ''}${t.toFixed(2)}%`
  }

  function getAnalyse(taux8) {
    const valid = taux8.filter(t => t != null)
    if (valid.length < 3) return { text: '—', color: 'text-slate-400', icon: '—' }
    const n = valid.length
    const mean = valid.reduce((a, b) => a + b, 0) / n
    const slope = valid.reduce((sum, t, i) => sum + (i - (n - 1) / 2) * (t - mean), 0) /
      valid.reduce((sum, _, i) => sum + Math.pow(i - (n - 1) / 2, 2), 0)
    const lastTaux = valid[valid.length - 1]
    const absLast = Math.abs(lastTaux)
    if (Math.abs(slope) < 2 && absLast < 20) {
      return { text: 'Stable', color: 'text-emerald-600 font-semibold', icon: '→' }
    } else if (slope > 2) {
      return { text: 'Increase', color: 'text-blue-600 font-semibold', icon: '↗' }
    } else if (slope < -2) {
      return { text: 'Decrease', color: 'text-red-600 font-semibold', icon: '↘' }
    } else if (absLast >= 50) {
      return { text: 'Anomalie', color: 'text-red-600 font-bold', icon: '⚠' }
    }
    return { text: 'Stable', color: 'text-emerald-600 font-semibold', icon: '→' }
  }

  const nbJours = last8.length
  const labels = last8.map((_, i) => `D-${nbJours - i}`)

  return (
    <div className="overflow-x-auto">
      <div className="flex gap-6 mb-3 font-mono text-xs text-slate-500">
        <span><span className="text-blue-600 font-semibold">XA</span> = moyenne du même jour sur les 4 dernières semaines</span>
        <span><span className="text-slate-700 font-semibold">TAUX</span> = (valeur − XA) / XA</span>
        <span className="text-emerald-600">→ Stable</span>
        <span className="text-blue-600">↗ Increase</span>
        <span className="text-red-600">↘ Decrease</span>
      </div>
      <table className="w-full text-xs border border-slate-200 rounded-lg overflow-hidden">
        <thead>
          <tr className="bg-slate-50 border-b border-slate-200">
            <th className="px-3 py-2 text-left font-mono text-xs text-slate-500 uppercase tracking-wider min-w-44 sticky left-0 bg-slate-50">KPI</th>
            {labels.map(l => (
              <th key={l} className="px-3 py-2 text-right font-mono text-xs text-slate-400 whitespace-nowrap">{l}</th>
            ))}
            <th className="px-3 py-2 text-right font-mono text-xs text-blue-600 font-bold whitespace-nowrap border-l border-slate-200">XA</th>
            <th className="px-3 py-2 text-right font-mono text-xs text-slate-700 font-bold whitespace-nowrap">Analyse</th>
          </tr>
        </thead>
        <tbody>
          {kpis.map((kpi, idx) => {
            const xa = getXA(kpi)
            const taux8 = last8.map(row => getTaux(row[kpi] ?? null, getXAForRow(row, kpi)))
            const analyse = getAnalyse(taux8)
            return (
              <tr key={kpi} className={`border-b border-slate-50 ${idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/30'} hover:bg-blue-50/20`}>
                <td className="px-3 py-2 font-mono text-xs text-slate-700 font-semibold sticky left-0 bg-inherit">{kpi}</td>
                {taux8.map((t, i) => {
                  const s = tauxStyle(t)
                  return (
                    <td key={i} className={`px-3 py-2 text-right font-mono text-xs whitespace-nowrap ${s.bg} ${s.color}`}>
                      {fmtTaux(t)}
                    </td>
                  )
                })}
                <td className="px-3 py-2 text-right font-mono text-xs text-blue-600 font-semibold border-l border-slate-200">
                  {xa != null ? (Math.abs(xa) >= 1_000_000 ? (xa / 1_000_000).toFixed(2) + 'M' : Math.abs(xa) >= 1_000 ? (xa / 1_000).toFixed(1) + 'k' : xa.toFixed(0)) : '—'}
                </td>
                <td className={`px-3 py-2 text-right font-mono text-xs ${analyse.color}`}>
                  {analyse.icon} {analyse.text}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}


// ── Tableau détail check (volumétrie ou trend) ───────────────
function TableauDetailCheck({ data, type }) {
  if (!data || !data.length) return (
    <div className="font-mono text-xs text-slate-400 py-4 text-center">Aucune donnée disponible.</div>
  )

  const varKey = type === 'trend' ? 'ecart_mm7' : 'variation'
  const dates = [...new Set(data.map(r => r.date_key))].sort()
  const kpis = [...new Set(data.map(r => r.kpi))]
  const idx = {}
  data.forEach(r => { idx[`${r.date_key}|${r.kpi}`] = r })

  function cellStyle(statut, valeur) {
    if (!statut || statut === '—') return { bg: '', color: 'text-slate-300' }
    const abs = Math.abs(parseFloat(valeur) || 0)
    if (abs > 30) return { bg: 'bg-red-50',     color: 'text-red-600 font-bold' }
    if (abs > 10) return { bg: 'bg-amber-50',   color: 'text-amber-600 font-semibold' }
    return               { bg: 'bg-emerald-50', color: 'text-emerald-600' }
  }

  function fmt(v) {
    if (v == null) return '—'
    if (Math.abs(v) >= 1_000_000) return (v / 1_000_000).toFixed(1) + 'M'
    if (Math.abs(v) >= 1_000) return (v / 1_000).toFixed(0) + 'k'
    return Number(v).toFixed(0)
  }

  return (
    <div className="overflow-x-auto mt-3">
      <table className="text-xs border border-slate-200 rounded-lg overflow-hidden" style={{ minWidth: '100%' }}>
        <thead>
          <tr className="bg-slate-50 border-b border-slate-200">
            <th className="px-3 py-2 text-left font-mono text-xs text-slate-500 uppercase tracking-wider sticky left-0 bg-slate-50 min-w-40">KPI</th>
            {dates.map(d => (
              <th key={d} className="px-2 py-2 text-right font-mono text-xs text-slate-400 whitespace-nowrap">{d.slice(5)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {kpis.map((kpi, ki) => (
            <tr key={kpi} className={ki % 2 === 0 ? 'bg-white' : 'bg-slate-50/30'}>
              <td className="px-3 py-2 font-mono text-xs text-slate-700 font-semibold sticky left-0 bg-inherit whitespace-nowrap">{kpi}</td>
              {dates.map(d => {
                const row = idx[`${d}|${kpi}`]
                if (!row) return <td key={d} className="px-2 py-2 text-right font-mono text-xs text-slate-200">—</td>
                const s = cellStyle(row.statut, row[varKey])
                const val = row[varKey] || fmt(row.valeur)
                return (
                  <td key={d} className={`px-2 py-2 text-right font-mono text-xs whitespace-nowrap ${s.bg} ${s.color}`}
                    title={`Valeur: ${fmt(row.valeur)}`}>
                    {val || '—'}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}


// ── Composant principal ──────────────────────────────────────
export default function DatamartDetail({ nom, onBack, onSelect }) {
  const [detail, setDetail] = useState(null)
  const [loading, setLoading] = useState(true)
  const [allDatamarts, setAllDatamarts] = useState([])
  const [openSidebar, setOpenSidebar] = useState({})
  const [openCheck, setOpenCheck] = useState(null)

  const [retraitementTrend, setRetraitementTrend] = useState(null) // null | 'loading' | 'done' | 'error'
  const [retraitementMsg, setRetraitementMsg] = useState('')

  async function handleRetraiterTrend() {
    setRetraitementTrend('loading')
    setRetraitementMsg('')
    try {
      const res = await axios.post(`${API}/api/retraiter-trend/${nom}`)
      setRetraitementTrend('done')
      setRetraitementMsg(`✅ ${res.data.trend_anomalies} anomalie(s), ${res.data.trend_warnings} warning(s)`)
      // Recharger les données du datamart
      const updated = await getDatamart(nom)
      setDetail(updated.data)
    } catch (e) {
      setRetraitementTrend('error')
      setRetraitementMsg('❌ Erreur lors du retraitement')
    }
  }

  const [showModal, setShowModal] = useState(false)
  const [searchSidebar, setSearchSidebar] = useState('')

  function toggleSidebar(p) {
    setOpenSidebar(prev => ({ ...prev, [p]: !prev[p] }))
  }

  useEffect(() => {
    getSummary().then(res => {
      setAllDatamarts(res.data.datamarts || [])
    }).catch(() => { })
  }, [])

  useEffect(() => {
    setLoading(true)
    getDatamart(nom).then(res => {
      setDetail(res.data)
      setLoading(false)
    })
    // Actualisation automatique toutes les 30 secondes
    const interval = setInterval(() => {
      getDatamart(nom).then(res => setDetail(res.data)).catch(() => {})
    }, 30000)
    return () => clearInterval(interval)
  }, [nom])

  const parProjet = allDatamarts.reduce((acc, dm) => {
    const p = dm.projet || '-'
    if (!acc[p]) acc[p] = []
    acc[p].push(dm)
    return acc
  }, {})

  if (loading) return (
    <div className="flex items-center justify-center h-screen bg-slate-50 text-slate-400 font-mono text-sm">
      <div className="animate-spin w-4 h-4 border-2 border-slate-200 border-t-blue-500 rounded-full mr-3"></div>
      Chargement...
    </div>
  )

  if (!detail) return null

  const { resume, details, nom: dmNom, statut, snapshot_jour, sante_periode } = detail
  const isFail = statut?.includes('ANOMALIE')
  const isWarn = statut?.includes('WARNING')

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 flex flex-col">

      {/* Header */}
      <header className="bg-white border-b border-slate-200 px-8 h-14 flex items-center justify-between sticky top-0 z-50 shadow-sm">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="font-mono text-xs text-slate-500 hover:text-slate-800 border border-slate-200 hover:border-slate-400 px-3 py-1.5 rounded-md transition-colors cursor-pointer"
          >
            ← Retour
          </button>
          <span className="text-slate-300">|</span>
          <span className="font-mono text-sm font-bold text-slate-700">{dmNom}</span>
          {DATAMART_DESCRIPTIONS[dmNom] && (
            <span className="font-mono text-xs text-slate-400 max-w-md truncate hidden lg:block" title={DATAMART_DESCRIPTIONS[dmNom]}>
              — {DATAMART_DESCRIPTIONS[dmNom].slice(0, 80)}...
            </span>
          )}
          <Tooltip text={isFail ? "Ce datamart a au moins une anomalie critique." : isWarn ? "Ce datamart a des points de vigilance." : "Toutes les vérifications sont passées."}>
            <span className={`font-mono text-xs px-2 py-1 rounded-md border font-semibold
              ${isFail ? 'bg-red-50 text-red-600 border-red-200'
                : isWarn ? 'bg-amber-50 text-amber-600 border-amber-200'
                  : 'bg-emerald-50 text-emerald-600 border-emerald-200'}`}>
              {isFail ? 'ANOMALIE' : isWarn ? 'WARNING' : 'OK'}
            </span>
          </Tooltip>
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden">

        {/* Sidebar gauche */}
        <aside className="w-64 bg-white border-r border-slate-200 overflow-y-auto flex-shrink-0">
          <div className="p-4 border-b border-slate-100">
            <div className="font-mono text-xs text-slate-500 uppercase tracking-wider mb-2">Datamarts</div>
            <input
              type="text"
              placeholder="🔍 Rechercher..."
              value={searchSidebar}
              onChange={e => setSearchSidebar(e.target.value)}
              className="w-full font-mono text-xs border border-slate-200 rounded-md px-2 py-1.5 text-slate-600 bg-slate-50 focus:outline-none focus:border-blue-400"
            />
          </div>
          <div className="py-2">
            {Object.entries(parProjet).sort(([a], [b]) => a.localeCompare(b)).map(([projet, dms]) => {
              const dmsFiltres = searchSidebar
                ? dms.filter(d => d.nom.toLowerCase().includes(searchSidebar.toLowerCase()))
                : dms
              if (dmsFiltres.length === 0) return null
              const isOpen = openSidebar[projet] !== false && (
                openSidebar[projet] === true ||
                dms.some(d => d.nom === dmNom)
              )
              return (
                <div key={projet} className="mb-1">
                  <button
                    onClick={() => toggleSidebar(projet)}
                    className="w-full flex items-center justify-between px-4 py-2 hover:bg-slate-50 transition-colors cursor-pointer select-none"
                  >
                    <span className="font-mono text-xs font-bold text-slate-500 uppercase tracking-wider">
                      {isOpen ? '▾' : '▸'} {projet}
                    </span>
                  </button>
                  {isOpen && dmsFiltres.map(dm => {
                    const isCurrent = dm.nom === dmNom
                    const isFail = dm.statut?.includes('ANOMALIE')
                    const isWarn = dm.statut?.includes('WARNING')
                    return (
                      <button
                        key={dm.nom}
                        onClick={() => onSelect && onSelect(dm.nom)}
                        className={`w-full text-left px-6 py-2 font-mono text-xs transition-colors cursor-pointer flex items-center gap-2
                          ${isCurrent
                            ? 'bg-blue-50 text-blue-700 border-r-2 border-blue-500'
                            : 'text-slate-600 hover:bg-slate-50'}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0
                          ${isFail ? 'bg-red-500' : isWarn ? 'bg-amber-400' : 'bg-emerald-500'}`}></span>
                        <span className="truncate">{dm.nom}</span>
                      </button>
                    )
                  })}
                </div>
              )
            })}
          </div>
        </aside>

        {/* Contenu principal */}
        <main className="flex-1 overflow-y-auto p-8 flex gap-6">
          <div className="flex-1 min-w-0">

            {/* ── SNAPSHOT DU JOUR ── */}
            <SnapshotJour
              snapshot={snapshot_jour}
              derniere_date={details?.derniere_date}
            />

            {/* KPI Cards + bouton analyse complète */}
            <div className="grid grid-cols-5 gap-4 mb-6">
              {[
                {
                  label: 'Critiques', value: resume?.nb_crit ?? 0, color: 'text-red-600', bg: 'bg-red-50 border-red-200',
                  tooltip: "Nombre de checks ayant détecté une anomalie critique."
                },
                {
                  label: 'Warnings', value: resume?.nb_warn ?? 0, color: 'text-amber-600', bg: 'bg-amber-50 border-amber-200',
                  tooltip: "Nombre de checks ayant détecté un point de vigilance."
                },
                {
                  label: 'OK', value: resume?.nb_ok ?? 0, color: 'text-emerald-600', bg: 'bg-emerald-50 border-emerald-200',
                  tooltip: "Nombre de checks passés avec succès."
                },
                {
                  label: 'Jours analysés', value: details?.nb_jours ?? 0, color: 'text-blue-600', bg: 'bg-white border-slate-200',
                  tooltip: "Nombre de jours de données disponibles."
                },
              ].map(c => (
                <div key={c.label} className={`${c.bg} border rounded-xl p-5 shadow-sm`}>
                  <div className="font-mono text-xs text-slate-500 uppercase tracking-wider mb-2">
                    <Tooltip text={c.tooltip}>{c.label}</Tooltip>
                  </div>
                  <div className={`font-bold text-4xl ${c.color} leading-none`}>{c.value}</div>
                </div>
              ))}
              {/* Bouton analyse complète */}
              <div
                onClick={() => setShowModal(true)}
                className="bg-blue-600 border border-blue-700 rounded-xl p-5 shadow-sm cursor-pointer hover:bg-blue-700 transition-colors flex flex-col items-center justify-center gap-2"
              >
                <span className="text-white text-2xl">📊</span>
                <span className="font-mono text-xs font-bold text-white text-center leading-tight">Analyse complète</span>
                <span className="font-mono text-xs text-blue-200">voir →</span>
              </div>
            </div>

            {/* Description du datamart */}
            {DATAMART_DESCRIPTIONS[dmNom] && (
              <div className="bg-blue-50 border border-blue-100 rounded-xl p-4 mb-6 flex items-start gap-3">
                <span className="text-blue-400 text-lg mt-0.5">ℹ</span>
                <div>
                  <div className="font-mono text-xs font-semibold text-blue-700 mb-1 uppercase tracking-wider">À propos de ce datamart</div>
                  <p className="text-sm text-blue-800 leading-relaxed">{DATAMART_DESCRIPTIONS[dmNom]}</p>
                </div>
              </div>
            )}

            {/* Tableau comparaison 4 semaines */}
            <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-6 mb-6">
              <div className="font-mono text-xs font-bold text-slate-600 uppercase tracking-wider mb-4">
                📊 Comparaison 4 semaines
                <span className="ml-2 text-slate-300 font-normal normal-case">— même jour de la semaine · XA = moyenne · TAUX = (D-1 - XA) / XA</span>
              </div>
              <Tableau4Semaines detail={detail} />
            </div>

            {/* Graphe 1 — évolution journalière */}
            <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-6 mb-6">
              <HealthChart detail={detail} graphe1Only={true} />
              {/* Résumé des checks */}
              <div className="mt-4 pt-4 border-t border-slate-100">
                <div className="flex items-center justify-between mb-3">
                  <div className="font-mono text-xs text-slate-400 uppercase tracking-wider">Résumé des checks</div>
                  <span className="font-mono text-xs text-slate-300 italic">sur {details?.nb_jours ?? 30} jour(s) analysé(s)</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {resume?.critiques?.map(c => <CheckBadge key={c} label={c} type="critique" details={details} />)}
                  {resume?.warnings?.map(w => <CheckBadge key={w} label={w} type="warning" details={details} />)}
                  {resume?.ok?.map(o => <CheckBadge key={o} label={o} type="ok" details={details} />)}
                </div>
              </div>
            </div>

          </div>

          {/* Sidebar droite — Actions */}
          <aside className="w-72 flex-shrink-0">
            <div className="bg-white border border-slate-200 rounded-xl shadow-sm sticky top-6">
              <div className="p-4 border-b border-slate-100">
                <div className="font-mono text-xs font-bold text-slate-600 uppercase tracking-wider">
                  🔧 Actions recommandées
                </div>
              </div>
              <ActionPanel details={details} resume={resume} />

              {/* Bouton retraiter le trend */}
              <div className="p-4 border-t border-slate-100">
                <div className="font-mono text-xs font-bold text-slate-600 uppercase tracking-wider mb-3">
                  📈 Retraiter le trend
                </div>
                <p className="font-mono text-xs text-slate-400 mb-3 leading-relaxed">
                  Recalcule le trend MM7+MM30 pour ce datamart avec les données les plus récentes.
                </p>
                <button
                  onClick={handleRetraiterTrend}
                  disabled={retraitementTrend === 'loading'}
                  className={`w-full font-mono text-xs px-3 py-2 rounded-lg border transition-colors cursor-pointer
                    ${retraitementTrend === 'loading'
                      ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                      : 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100'}`}
                >
                  {retraitementTrend === 'loading'
                    ? '⏳ Retraitement en cours...'
                    : '🔄 Relancer le calcul du trend'}
                </button>
                {retraitementMsg && (
                  <div className={`mt-2 font-mono text-xs px-3 py-2 rounded-lg
                    ${retraitementTrend === 'done'
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-red-50 text-red-600'}`}>
                    {retraitementMsg}
                  </div>
                )}
              </div>
            </div>
          </aside>
        </main>
      </div>

      {/* ── MODAL ANALYSE COMPLÈTE ── */}
      {showModal && (
        <div className="fixed inset-0 z-[9999] flex items-start justify-center bg-black/50 overflow-y-auto py-8">
          <div className="bg-slate-50 rounded-2xl shadow-2xl w-full max-w-6xl mx-4 flex flex-col">

            {/* Header modal */}
            <div className="flex items-center justify-between px-8 py-5 bg-white rounded-t-2xl border-b border-slate-200 sticky top-0 z-10">
              <div className="flex items-center gap-3">
                <span className="font-mono text-sm font-bold text-slate-700">📊 Analyse complète — {dmNom}</span>
                <span className={`font-mono text-xs px-2 py-1 rounded-md border font-semibold
                  ${isFail ? 'bg-red-50 text-red-600 border-red-200'
                    : isWarn ? 'bg-amber-50 text-amber-600 border-amber-200'
                      : 'bg-emerald-50 text-emerald-600 border-emerald-200'}`}>
                  {isFail ? 'ANOMALIE' : isWarn ? 'WARNING' : 'OK'}
                </span>
              </div>
              <button
                onClick={() => setShowModal(false)}
                className="font-mono text-xs text-slate-500 hover:text-slate-800 border border-slate-200 hover:border-slate-400 px-3 py-1.5 rounded-md transition-colors cursor-pointer"
              >
                ✕ Fermer
              </button>
            </div>

            {/* Contenu modal */}
            <div className="p-8 space-y-6">

              {/* Santé sur la période */}
              <SantePeriode
                sante_periode={sante_periode}
                nb_jours={details?.nb_jours}
                anomalies_detail={detail.anomalies_detail}
              />

              {/* Métriques avancées */}
              <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-6">
                <div className="font-mono text-xs text-slate-500 uppercase tracking-wider mb-4">Métriques avancées</div>
                <div className="space-y-1">
                  {details?.dates_manquantes?.length > 0 && (
                    <div className="py-3 border-b border-slate-50">
                      <div className="font-mono text-xs text-slate-400 mb-2">Dates manquantes :</div>
                      <div className="flex flex-wrap gap-1">
                        {details.dates_manquantes.map(d => (
                          <span key={d} className="font-mono text-xs px-2 py-0.5 rounded bg-red-50 text-red-600 border border-red-100">{d}</span>
                        ))}
                      </div>
                    </div>
                  )}
                  {details?.dates_doublons?.length > 0 && (
                    <div className="py-3 border-b border-slate-50">
                      <div className="font-mono text-xs text-slate-400 mb-2">Dates avec doublons :</div>
                      <div className="flex flex-wrap gap-1">
                        {details.dates_doublons.map(d => (
                          <span key={d} className="font-mono text-xs px-2 py-0.5 rounded bg-orange-50 text-orange-600 border border-orange-100">{d}</span>
                        ))}
                      </div>
                    </div>
                  )}
                  {/* Volumétrie — toujours visible */}
                  <div className="border-b border-slate-50">
                    <div className="flex justify-between items-center py-2">
                      <span className="font-mono text-xs text-slate-500">Volumétrie</span>
                      <div className="flex items-center gap-3">
                        <span className="font-mono text-xs font-semibold text-red-600">{details?.volumetrie_ko} KO</span>
                        <span className="font-mono text-xs font-semibold text-amber-600">{details?.volumetrie_warn} warn</span>
                      </div>
                    </div>
                    <div className="pb-4">
                      <TableauDetailCheck
                        data={detail.volumetrie || []}
                        type="vol"
                      />
                    </div>
                  </div>
                  {/* Trend — toujours visible */}
                  <div className="border-b border-slate-50">
                    <div className="flex justify-between items-center py-2">
                      <span className="font-mono text-xs text-slate-500">Trend</span>
                      <div className="flex items-center gap-3">
                        <span className="font-mono text-xs font-semibold text-red-600">{details?.trend_anomalies} KO</span>
                        <span className="font-mono text-xs font-semibold text-amber-600">{details?.trend_warnings} warn</span>
                      </div>
                    </div>
                    <div className="pb-4">
                      <TableauDetailCheck
                        data={detail.trend_detail || []}
                        type="trend"
                      />
                    </div>
                  </div>
                </div>
              </div>

            </div>
          </div>
        </div>
      )}
    </div>
  )
}

