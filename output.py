# ============================================================
# OUTPUT — Génération du JSON de résultats pour l'app web
# Structure deux niveaux :
#   - dataquality_latest.json         → résumé global (léger)
#   - datamarts/<NOM>_latest.json     → détail complet par datamart
# ============================================================
 
import json
import os
import pandas as pd
import numpy as np
from datetime import datetime
 
from config import KPI_PRINCIPAUX, Z_THR
from checks import calcul_resume
 
 
def _serialize(obj):
    if isinstance(obj, (pd.Timestamp, datetime)):
        return str(obj)[:10]
    if isinstance(obj, float) and (np.isnan(obj) or np.isinf(obj)):
        return None
    if isinstance(obj, np.integer):
        return int(obj)
    if isinstance(obj, np.floating):
        return float(obj)
    if isinstance(obj, np.bool_):
        return bool(obj)
    raise TypeError(f"Type non sérialisable : {type(obj)}")
 
 
def _save(path, data):
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2, default=_serialize)
 
 
# ── Calcul de la santé sur la période ───────────────────────
 
def _calcul_sante_periode(details, nb_jours):
    """
    Agrège les checks sur toute la période analysée pour calculer
    un score de stabilité et un nombre total d'anomalies.
    """
    nb_anomalies = 0
    nb_warnings  = 0
 
    # Compter toutes les anomalies volumétrie + trend sur la période
    nb_anomalies += int(details.get("Volumétrie KO",    0))
    nb_anomalies += int(details.get("Trend anomalies",  0))
    nb_anomalies += int(details.get("Doublons",         0))
    nb_anomalies += int(details.get("Jours manquants",  0))
    nb_anomalies += int(details.get("LOWS",             0))
    nb_anomalies += int(details.get("HIGHS",            0))
 
    nb_warnings  += int(details.get("Volumétrie WARN",  0))
    nb_warnings  += int(details.get("Trend warnings",   0))
 
    # Score de stabilité : 100 - pénalités (par jour analysé)
    # Chaque anomalie coûte 5 pts, chaque warning 2 pts, plafonné à 0
    if nb_jours and nb_jours > 0:
        penalite = (nb_anomalies * 5 + nb_warnings * 2)
        score    = max(0, 100 - penalite)
    else:
        score = 100 if nb_anomalies == 0 else 0
 
    if score >= 90:
        niveau = "stable"
    elif score >= 70:
        niveau = "instable"
    else:
        niveau = "critique"
 
    return {
        "nb_anomalies_total": nb_anomalies,
        "nb_warnings_total" : nb_warnings,
        "score_stabilite"   : score,
        "niveau"            : niveau,   # "stable" | "instable" | "critique"
    }
 
 
def build_summary(all_results, run_date, dm_meta=None):
    nb_ok   = sum(1 for s, *_ in all_results.values() if "OK" in s and "WARNING" not in s)
    nb_warn = sum(1 for s, *_ in all_results.values() if "WARNING"  in s)
    nb_fail = sum(1 for s, *_ in all_results.values() if "ANOMALIE" in s)
 
    # ── Snapshot du jour (statuts du dernier run) ────────────
    snapshot_jour = {
        "nb_ok"  : nb_ok,
        "nb_warn": nb_warn,
        "nb_fail": nb_fail,
        "run_date": run_date,
    }
 
    # ── Santé sur la période (agrégats) ─────────────────────
    total_anomalies  = 0
    total_warnings   = 0
    instabilite_dms  = []  # liste triée des datamarts les plus instables
 
    datamarts_summary = []
    for datamart, result in all_results.items():
        # Compatibilité : result peut avoir 7 ou 8 éléments (avec snapshot_jour)
        if len(result) >= 8:
            statut, details, df, df_vol, df_trend, df_4sem, xa_par_date, snapshot = result[:8]
        else:
            statut, details, df, df_vol, df_trend, df_4sem = result[:6]
            xa_par_date = None
            snapshot    = []
 
        resume        = calcul_resume(details)
        nb_jours      = int(details.get("Nb jours", 0))
        sante_periode = _calcul_sante_periode(details, nb_jours)
 
        # Reconstruire anomalies_detail allégé pour le summary (sans kpi_stats lourds)
        anomalies_detail_summary = []
        for a in details.get("Vol alertes detail", []):
            anomalies_detail_summary.append({
                "date": a.get("date"), "type": "Volumétrie", "severite": "critique",
                "kpi": a.get("kpi"), "kpi_type": a.get("kpi_type"),
                "valeur": a.get("valeur"), "xa": a.get("xa"), "variation": a.get("variation"),
                "datamart": datamart,
            })
        for a in details.get("Vol warnings detail", []):
            anomalies_detail_summary.append({
                "date": a.get("date"), "type": "Volumétrie", "severite": "warning",
                "kpi": a.get("kpi"), "kpi_type": a.get("kpi_type"),
                "valeur": a.get("valeur"), "xa": a.get("xa"), "variation": a.get("variation"),
                "datamart": datamart,
            })
        for d in details.get("Dates doublons", []):
            anomalies_detail_summary.append({
                "date": d, "type": "Doublons", "severite": "critique",
                "kpi": None, "valeur": None, "xa": None, "variation": None,
                "datamart": datamart,
            })
        for d in details.get("Dates manquantes", []):
            anomalies_detail_summary.append({
                "date": d, "type": "Jours manquants", "severite": "critique",
                "kpi": None, "valeur": None, "xa": None, "variation": None,
                "datamart": datamart,
            })
        fresh = details.get("Freshness", "")
        if "Critique" in fresh or "Warning" in fresh:
            anomalies_detail_summary.append({
                "date": details.get("Dernière date"), "type": "Freshness",
                "severite": "critique" if "Critique" in fresh else "warning",
                "kpi": None, "valeur": None, "xa": None, "variation": None,
                "datamart": datamart, "msg": fresh,
            })
        anomalies_detail_summary.sort(key=lambda x: x.get("date") or "", reverse=True)
 
        total_anomalies += sante_periode["nb_anomalies_total"]
        total_warnings  += sante_periode["nb_warnings_total"]
 
        instabilite_dms.append({
            "nom"           : datamart,
            "nb_anomalies"  : sante_periode["nb_anomalies_total"],
            "score_stabilite": sante_periode["score_stabilite"],
            "niveau"        : sante_periode["niveau"],
            "statut"        : statut,
        })
 
        datamarts_summary.append({
            "nom"            : datamart,
            "statut"         : statut,
            "nb_critiques"   : resume["nb_crit"],
            "nb_warnings"    : resume["nb_warn"],
            "nb_ok"          : resume["nb_ok"],
            "critiques"      : resume["critiques"],
            "warnings"       : resume["warnings"],
            "freshness"      : details.get("Freshness", "-"),
            "derniere_date"  : details.get("Dernière date", "-"),
            "nb_jours"       : nb_jours,
            "doublons"       : int(details.get("Doublons", 0)),
            "jours_manquants": int(details.get("Jours manquants", 0)),
            "projet"         : (dm_meta or {}).get(datamart, {}).get("projet", "-"),
            "description"    : (dm_meta or {}).get(datamart, {}).get("description", ""),
            # Snapshot du jour pour chaque datamart (les 7 checks sur derniere_date)
            "snapshot_jour"  : snapshot,
            # Anomalies détaillées pour le panneau Dashboard
            "anomalies_detail": anomalies_detail_summary,
            # Score de stabilité sur la période
            "sante_periode"  : sante_periode,
        })
 
    # Top 5 datamarts les plus instables (plus d'anomalies = plus instable)
    top_instables = sorted(instabilite_dms, key=lambda x: x["nb_anomalies"], reverse=True)[:5]
 
    # Santé globale sur la période
    sante_globale_periode = {
        "nb_anomalies_total" : total_anomalies,
        "nb_warnings_total"  : total_warnings,
        "top_instables"      : top_instables,
    }
 
    return {
        "run_date"           : run_date,
        "nb_datamarts"       : len(all_results),
        # Vue du jour (dernier run)
        "snapshot_jour"      : snapshot_jour,
        # Vue période (agrégats sur toutes les dates analysées)
        "sante_periode"      : sante_globale_periode,
        # Champ global conservé pour compatibilité ascendante
        "global"             : {"nb_ok": nb_ok, "nb_warn": nb_warn, "nb_fail": nb_fail},
        "datamarts"          : datamarts_summary,
    }
 
 
def build_detail(datamart, statut, details, df, df_vol, df_trend, df_4sem, run_date, xa_par_date=None, snapshot_jour=None):
    resume     = calcul_resume(details)
    exclude    = {"date_key", "datamart"}
    kpis_dispo = [c for c in df.columns if c not in exclude and pd.api.types.is_numeric_dtype(df[c])] if df is not None else []
 
    nb_jours      = int(details.get("Nb jours", 0))
    sante_periode = _calcul_sante_periode(details, nb_jours)
 
    kpi_data = []
    if df is not None and not df.empty:
        df_sorted = df.sort_values("date_key").reset_index(drop=True)
        for _, row in df_sorted.iterrows():
            date_str = str(row["date_key"])[:10]
            record   = {"date": date_str}
            for kpi in kpis_dispo:
                val = row.get(kpi)
                record[kpi] = float(val) if pd.notna(val) else None
            if xa_par_date and date_str in xa_par_date:
                for kpi, xa_val in xa_par_date[date_str].items():
                    record[f"xa_{kpi}"] = xa_val
            kpi_data.append(record)
 
    kpi_stats = {}
    if df is not None and not df.empty:
        df_sorted = df.sort_values("date_key").reset_index(drop=True)
        for kpi in kpis_dispo:
            serie    = df_sorted[kpi].astype(float)
            mean_val = float(serie.mean())
            std_val  = float(serie.std(ddof=0))
            trend_s  = serie.rolling(window=7, min_periods=2).mean().shift(1)
            zsc      = (serie - mean_val) / std_val if std_val > 0 else pd.Series([0.0]*len(serie))
            kpi_stats[kpi] = {
                "mean"      : round(mean_val, 2),
                "std"       : round(std_val, 2),
                "min"       : round(float(serie.min()), 2),
                "max"       : round(float(serie.max()), 2),
                "upper_band": round(mean_val + std_val * 2, 2),
                "lower_band": round(max(0.0, mean_val - std_val * 2), 2),
                "trend"     : [round(float(v), 2) if pd.notna(v) else None for v in trend_s],
                "anomalies" : {
                    "lows" : [str(df_sorted.iloc[i]["date_key"])[:10] for i, z in enumerate(zsc) if z <= -Z_THR],
                    "highs": [str(df_sorted.iloc[i]["date_key"])[:10] for i, z in enumerate(zsc) if z >=  Z_THR],
                }
            }
 
    vol_data = []
    if df_vol is not None and not df_vol.empty:
        df_vol = df_vol.where(pd.notna(df_vol), None)
        vol_data = json.loads(df_vol.to_json(orient="records", date_format="iso", default_handler=str))
 
    trend_data = []
    if df_trend is not None and not df_trend.empty:
        df_trend = df_trend.where(pd.notna(df_trend), None)
        trend_data = json.loads(df_trend.to_json(orient="records", date_format="iso", default_handler=str))
 
    comp_4sem = []
    if df_4sem is not None and not df_4sem.empty:
        for _, row in df_4sem.iterrows():
            record = {
                "date"   : str(row["date_key"])[:10],
                "semaine": str(row.get("semaine", ""))
            }
            for kpi in kpis_dispo:
                val = row.get(kpi)
                record[kpi] = float(val) if pd.notna(val) else None
                xa_val = row.get(f"xa_{kpi}")
                if xa_val is not None and pd.notna(xa_val):
                    record[f"xa_{kpi}"] = float(xa_val)
            comp_4sem.append(record)
 
    # ── Liste détaillée des anomalies pour le panneau cliquable ──
    # Chaque entrée : { date, type_check, kpi, valeur, xa, variation, severite }
    anomalies_detail = []
 
    # Doublons
    for d in details.get("Dates doublons", []):
        anomalies_detail.append({
            "date"     : d,
            "type"     : "Doublons",
            "severite" : "critique",
            "kpi"      : None,
            "valeur"   : None,
            "xa"       : None,
            "variation": None,
            "msg"      : f"Doublon détecté le {d}",
        })
 
    # Jours manquants
    for d in details.get("Dates manquantes", []):
        anomalies_detail.append({
            "date"     : d,
            "type"     : "Jours manquants",
            "severite" : "critique",
            "kpi"      : None,
            "valeur"   : None,
            "xa"       : None,
            "variation": None,
            "msg"      : f"Jour manquant : {d}",
        })
 
    # Volumétrie KO
    for a in details.get("Vol alertes detail", []):
        anomalies_detail.append({
            "date"     : a.get("date"),
            "type"     : "Volumétrie",
            "severite" : "critique",
            "kpi"      : a.get("kpi"),
            "kpi_type" : a.get("kpi_type"),
            "valeur"   : a.get("valeur"),
            "xa"       : a.get("xa"),
            "variation": a.get("variation"),
            "msg"      : a.get("msg", ""),
        })
 
    # Volumétrie WARNING
    for a in details.get("Vol warnings detail", []):
        anomalies_detail.append({
            "date"     : a.get("date"),
            "type"     : "Volumétrie",
            "severite" : "warning",
            "kpi"      : a.get("kpi"),
            "kpi_type" : a.get("kpi_type"),
            "valeur"   : a.get("valeur"),
            "xa"       : a.get("xa"),
            "variation": a.get("variation"),
            "msg"      : a.get("msg", ""),
        })
 
    # Trend anomalies
    for a in (details.get("Trend alertes detail") or []):
        anomalies_detail.append({
            "date"     : a.get("date"),
            "type"     : "Trend MM7",
            "severite" : "critique",
            "kpi"      : a.get("kpi"),
            "kpi_type" : None,
            "valeur"   : None,
            "xa"       : None,
            "variation": a.get("ecart"),
            "msg"      : f"Trend anomalie {a.get('kpi')} le {a.get('date')} ({a.get('ecart','')})",
        })
 
    # Freshness
    fresh = details.get("Freshness", "")
    if "Critique" in fresh or "Warning" in fresh:
        severite_f = "critique" if "Critique" in fresh else "warning"
        anomalies_detail.append({
            "date"     : details.get("Dernière date"),
            "type"     : "Freshness",
            "severite" : severite_f,
            "kpi"      : None,
            "valeur"   : None,
            "xa"       : None,
            "variation": None,
            "msg"      : fresh,
        })
 
    # Trier par date décroissante
    anomalies_detail.sort(key=lambda x: x.get("date") or "", reverse=True)
 
    anomalies = []
    if int(details.get("Doublons", 0)) > 0:
        anomalies.append({"type": "CRITIQUE", "check": "Doublons",
                          "message": f"{details['Doublons']} doublon(s) détecté(s)"})
    if int(details.get("Jours manquants", 0)) > 0:
        anomalies.append({"type": "CRITIQUE", "check": "Jours manquants",
                          "message": f"{details['Jours manquants']} jour(s) manquant(s)"})
    if int(details.get("Volumétrie KO", 0)) > 0:
        anomalies.append({"type": "CRITIQUE", "check": "Volumétrie",
                          "message": f"{details['Volumétrie KO']} variation(s) anormale(s)"})
    if "Critique" in details.get("Freshness", ""):
        anomalies.append({"type": "CRITIQUE", "check": "Freshness", "message": details["Freshness"]})
    if int(details.get("Volumétrie WARN", 0)) > 0:
        anomalies.append({"type": "WARNING", "check": "Volumétrie",
                          "message": f"{details['Volumétrie WARN']} variation(s) suspecte(s)"})
    if "Warning" in details.get("Freshness", ""):
        anomalies.append({"type": "WARNING", "check": "Freshness", "message": details["Freshness"]})
    if int(details.get("Trend anomalies", 0)) > 0:
        anomalies.append({"type": "WARNING", "check": "Trend",
                          "message": f"{details['Trend anomalies']} anomalie(s) de tendance"})
 
    return {
        "run_date"        : run_date,
        "nom"             : datamart,
        "statut"          : statut,
        "resume"          : resume,
        # Snapshot du jour — 7 checks sur la dernière date uniquement
        "snapshot_jour"   : snapshot_jour or [],
        # Santé sur la période analysée
        "sante_periode"   : sante_periode,
        "details"         : {
            "completude"      : details.get("Complétude", "-"),
            "doublons"        : int(details.get("Doublons", 0)),
            "dates_doublons"  : details.get("Dates doublons", []),
            "jours_manquants" : int(details.get("Jours manquants", 0)),
            "dates_manquantes": details.get("Dates manquantes", []),
            "lows"            : int(details.get("LOWS", 0)),
            "highs"           : int(details.get("HIGHS", 0)),
            "freshness"       : details.get("Freshness", "-"),
            "volumetrie_ko"   : int(details.get("Volumétrie KO", 0)),
            "volumetrie_warn" : int(details.get("Volumétrie WARN", 0)),
            "trend_anomalies" : int(details.get("Trend anomalies", 0)),
            "trend_warnings"  : int(details.get("Trend warnings", 0)),
            "nb_jours"        : nb_jours,
            "derniere_date"   : details.get("Dernière date", "-"),
        },
        "kpis_disponibles": kpis_dispo,
        "kpi_data"        : kpi_data,
        "kpi_stats"       : kpi_stats,
        "volumetrie"      : vol_data,
        "trend_detail"    : trend_data,
        "comparaison_4sem": comp_4sem,
        "anomalies"       : anomalies,
        "anomalies_detail": anomalies_detail,
    }
 
 
def generer_json(all_results, output_dir=".", dm_meta=None):
    run_date = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    date_tag = datetime.now().strftime("%Y-%m-%d_%H-%M")
    date_day = datetime.now().strftime("%Y-%m-%d")
 
    summary = build_summary(all_results, run_date, dm_meta=dm_meta)
    _save(os.path.join(output_dir, "dataquality_latest.json"),       summary)
    _save(os.path.join(output_dir, f"dataquality_{date_tag}.json"),  summary)
 
    dm_dir = os.path.join(output_dir, "datamarts")
    for datamart, result in all_results.items():
        if len(result) >= 8:
            statut, details, df, df_vol, df_trend, df_4sem, xa_par_date, snapshot_jour = result[:8]
        elif len(result) == 7:
            statut, details, df, df_vol, df_trend, df_4sem, xa_par_date = result
            snapshot_jour = []
        else:
            statut, details, df, df_vol, df_trend, df_4sem = result
            xa_par_date   = None
            snapshot_jour = []
 
        detail = build_detail(
            datamart, statut, details, df, df_vol, df_trend, df_4sem,
            run_date, xa_par_date, snapshot_jour,
        )
        _save(os.path.join(dm_dir, f"{datamart}_latest.json"),     detail)
        _save(os.path.join(dm_dir, f"{datamart}_{date_day}.json"), detail)
 
    return os.path.join(output_dir, "dataquality_latest.json")
 