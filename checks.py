# ============================================================
# CHECKS — Fonctions de vérification qualité des datamarts
# ============================================================
 
import pandas as pd
import numpy as np
import os
import csv
from datetime import datetime
 
from config import Z_THR, NB_JOURS, HISTORIQUE_FILE, KPI_PRINCIPAUX
 
 
# ── Récupération des données ─────────────────────────────────
 
def get_datamarts(sql):
    df = sql("SELECT * FROM dataquality.prod_datamart_definition")
    return df.drop_duplicates(subset=["datamart"], keep="first")
 
 
def get_kpi_trend(sql, datamart, nb_jours=NB_JOURS):
    if nb_jours is not None:
        filtre = f"""AND date_key >= (
            SELECT date_add('day', -{nb_jours}, MAX(date_key))
            FROM dataquality.prod_datamart_kpi_trend
            WHERE datamart = '{datamart}'
        )"""
    else:
        filtre = ""
 
    df = sql(f"""
        SELECT *
        FROM dataquality.prod_datamart_kpi_trend
        WHERE datamart = '{datamart}'
        {filtre}
        ORDER BY date_key
    """)
 
    if df.empty:
        return None
 
    rows = []
    for _, row in df.iterrows():
        record = {"date_key": row["date_key"], "datamart": row["datamart"]}
        for i in range(1, 17):
            kpi_name = row.get(f"kpi{i}")
            kpi_val  = row.get(f"valeur{i}")
            if pd.notna(kpi_name) and kpi_name != "":
                record[kpi_name] = kpi_val
        rows.append(record)
 
    return pd.DataFrame(rows)
 
 
def get_num_cols(df):
    exclude = ["date_key", "datamart"]
    return [c for c in df.columns if c not in exclude and pd.api.types.is_numeric_dtype(df[c])]
 
 
def get_comparaison_4semaines(df):
    """Retourne les données des 4 dernières semaines complètes (28 jours) avec label S-1..S-4.
    XA = moyenne du même jour de semaine sur les 4 semaines précédentes (cohérent avec check_volumetrie)."""
    try:
        df = df.copy()
        df["date_key"] = pd.to_datetime(df["date_key"])
        last_date = df["date_key"].max()
 
        # 28 jours complets pour les 4 courbes
        date_debut = last_date - pd.Timedelta(days=28)
        df_4sem = df[df["date_key"] > date_debut].copy()
        df_4sem = df_4sem.sort_values("date_key")
 
        def get_semaine(date):
            delta = (last_date - date).days
            if delta < 7:    return "S-1"
            elif delta < 14: return "S-2"
            elif delta < 21: return "S-3"
            else:            return "S-4"
 
        df_4sem["semaine"] = df_4sem["date_key"].apply(get_semaine)
 
        num_cols = [c for c in df_4sem.columns
                    if c not in ["date_key","datamart","semaine"]
                    and pd.api.types.is_numeric_dtype(df_4sem[c])]
 
        for col in num_cols:
            xa_vals = []
            for _, row in df_4sem.iterrows():
                dow = row["date_key"].dayofweek
                meme_jour = df_4sem[
                    (df_4sem["date_key"].dt.dayofweek == dow) &
                    (df_4sem["date_key"] != row["date_key"])
                ][col].dropna()
                xa = meme_jour.mean() if len(meme_jour) > 0 else None
                xa_vals.append(xa)
            df_4sem[f"xa_{col}"] = xa_vals
 
        return df_4sem if not df_4sem.empty else None
    except Exception:
        return None
 
 
# ── Checks qualité ───────────────────────────────────────────
 
def check_completude(df, num_cols):
    nb_total = len(df)
    critique, warning = 0, 0
    details = {}
    for col in num_cols:
        n   = df[col].isna().sum()
        pct = (n / nb_total * 100) if nb_total > 0 else 0
        if pct >= 5:
            critique += 1
            details[col] = {"nulls": int(n), "pct": round(pct, 2), "statut": "critique"}
        elif pct > 0:
            warning += 1
            details[col] = {"nulls": int(n), "pct": round(pct, 2), "statut": "warning"}
        else:
            details[col] = {"nulls": 0, "pct": 0.0, "statut": "ok"}
    return critique, warning, details
 
 
def check_jours_manquants(df):
    dates_parsed = pd.to_datetime(df["date_key"])
    dates_set    = set(dates_parsed.dt.date)
    tous         = pd.date_range(dates_parsed.min(), dates_parsed.max(), freq="D")
    return [d for d in tous if d.date() not in dates_set]
 
 
def check_doublons(df):
    return df[df.duplicated(["date_key"], keep=False)]
 
 
def check_outliers(df, num_cols):
    """Z-score global — anomalies par rapport à la moyenne sur toute la période."""
    def zscore(s):
        s   = s.astype(float)
        std = s.std(ddof=0)
        return (s - s.mean()) / std if std and std > 0 else pd.Series([np.nan]*len(s), index=s.index)
 
    LOWS, HIGHS = [], []
    for c in num_cols:
        z     = zscore(df[c])
        lows  = df[z <= -Z_THR][["date_key", c]].copy(); lows["colonne"]  = c
        highs = df[z >=  Z_THR][["date_key", c]].copy(); highs["colonne"] = c
        LOWS.append(lows); HIGHS.append(highs)
 
    empty = pd.DataFrame(columns=["date_key", "colonne"])
    lows_df  = pd.concat(LOWS,  ignore_index=True) if any(len(x) > 0 for x in LOWS)  else empty
    highs_df = pd.concat(HIGHS, ignore_index=True) if any(len(x) > 0 for x in HIGHS) else empty
    return lows_df, highs_df
 
 
def check_freshness(df):
    derniere_date = pd.to_datetime(df["date_key"]).max()
    aujourd_hui   = pd.Timestamp.today().normalize()
    retard        = (aujourd_hui - derniere_date).days
    if retard <= 1:   return "✅ OK",      f"À jour — {derniere_date.date()}"
    elif retard <= 3: return "⚠️ Warning", f"{retard}j retard — {derniere_date.date()}"
    else:             return "❌ Critique", f"❌ {retard}j sans mise à jour — {derniere_date.date()}"
 
 
def classifier_kpi(serie):
    """
    Classifie un KPI selon son comportement sur la période :
      - 'skip'     : moyenne quasi-nulle (< 1) — XA non fiable, KPI ignoré
      - 'ratio'    : valeurs ≤ 100 ET coefficient de variation > 0.1
      - 'volatile' : coefficient de variation > 0.8
      - 'volume'   : tout le reste
    Tous les types ont les mêmes seuils : WARNING > 50%, ANOMALIE > 100%
    """
    serie = serie.dropna().astype(float)
    if len(serie) == 0:
        return "skip"
    max_val  = serie.max()
    mean_val = serie.mean()
 
    # Moyenne quasi-nulle → XA sera non fiable → on ignore ce KPI
    if abs(mean_val) < 1:
        return "skip"
 
    cv = serie.std() / abs(mean_val)
 
    if max_val <= 100 and cv > 0.1:
        return "ratio"
    elif cv > 0.8:
        return "volatile"
    return "volume"
 
 
def check_volumetrie(df, num_cols):
    """
    Variation vs XA avec double confirmation (Option 4 + Option 3) :
 
    ANOMALIE si :
      (A) Chute vers zéro  : valeur < 10% de XA  (filet de sécurité absolu)
      (B) Double confirmation : variation > 100% ET z-score du jour |z| > 2.0
 
    WARNING si :
      variation > 50% mais z-score ne confirme pas (signal faible)
 
    KPIs type 'skip' (moyenne < 1) ignorés — XA non fiable.
    XA quasi-nul (abs < 1) ignoré — référence non fiable.
    """
    df       = df.sort_values("date_key").copy()
    df["date_key"] = pd.to_datetime(df["date_key"])
    alertes     = []
    warnings    = []
    resultats   = []
    xa_par_date = {}
 
    # Classifier chaque KPI une seule fois
    kpi_types = {col: classifier_kpi(df[col]) for col in num_cols}
 
    # Précalculer le z-score de chaque KPI sur toute la période
    # z-score local : (valeur - moyenne_série) / std_série
    zscore_par_kpi = {}
    for col in num_cols:
        serie     = df[col].astype(float)
        mean_s    = serie.mean()
        std_s     = serie.std(ddof=0)
        if std_s > 0:
            zscore_par_kpi[col] = ((serie - mean_s) / std_s).values
        else:
            zscore_par_kpi[col] = np.zeros(len(serie))
 
    # Index date → position dans df pour accès rapide au z-score
    df_index = {str(row["date_key"].date()): i for i, (_, row) in enumerate(df.iterrows())}
 
    for col in num_cols:
        if kpi_types[col] == "skip":
            continue
 
        for _, row in df.iterrows():
            date        = row["date_key"]
            day_of_week = date.dayofweek
            valeur      = row[col]
            date_str    = str(date.date())
 
            meme_jour = df[
                (df["date_key"].dt.dayofweek == day_of_week) &
                (df["date_key"] < date)
            ].sort_values("date_key").tail(4)
 
            if meme_jour.empty or meme_jour[col].isna().all():
                continue
 
            xa = meme_jour[col].dropna().mean()
            if pd.isna(xa) or abs(xa) < 1:
                continue
 
            if date_str not in xa_par_date:
                xa_par_date[date_str] = {}
            xa_par_date[date_str][col] = float(xa)
 
            if pd.isna(valeur):
                continue
 
            var     = ((valeur - xa) / abs(xa)) * 100
            abs_var = abs(var)
 
            # Z-score de ce jour pour ce KPI
            idx_jour = df_index.get(date_str)
            z_jour   = abs(zscore_par_kpi[col][idx_jour]) if idx_jour is not None else 0.0
 
            # ── Logique de détection ─────────────────────────
            # (A) Chute vers zéro : valeur < 10% de XA
            chute_zero = (valeur >= 0) and (valeur < abs(xa) * 0.10)
 
            # (B) Double confirmation : variation > 100% ET z-score > 2.0
            double_confirm = (abs_var > 100) and (z_jour > 2.0)
 
            # Warning : variation > 50% sans confirmation z-score
            signal_faible = (abs_var > 50) and (z_jour <= 2.0)
 
            if chute_zero or double_confirm:
                raison = "chute vers zéro" if chute_zero else f"variation+zscore (z={z_jour:.1f})"
                statut = "❌ ANOMALIE"
                alertes.append({
                    "kpi"      : col,
                    "date"     : date_str,
                    "valeur"   : float(valeur),
                    "xa"       : float(xa),
                    "variation": f"{var:+.1f}%",
                    "kpi_type" : kpi_types[col],
                    "z_score"  : round(z_jour, 2),
                    "raison"   : raison,
                    "msg"      : f"{col} : {var:+.1f}% le {date_str} ({raison})",
                })
            elif signal_faible:
                statut = "⚠️ WARNING"
                warnings.append({
                    "kpi"      : col,
                    "date"     : date_str,
                    "valeur"   : float(valeur),
                    "xa"       : float(xa),
                    "variation": f"{var:+.1f}%",
                    "kpi_type" : kpi_types[col],
                    "z_score"  : round(z_jour, 2),
                    "raison"   : "variation sans confirmation z-score",
                    "msg"      : f"{col} : {var:+.1f}% le {date_str} (warning)",
                })
            else:
                statut = "✅ OK"
 
            resultats.append({
                "date_key" : date_str,
                "kpi"      : col,
                "kpi_type" : kpi_types[col],
                "valeur"   : float(valeur),
                "xa"       : float(xa),
                "variation": f"{var:+.2f}%",
                "z_score"  : round(z_jour, 2),
                "statut"   : statut,
            })
 
    if not resultats:
        return pd.DataFrame(columns=["date_key","kpi","kpi_type","valeur","xa","variation","z_score","statut"]), alertes, warnings, xa_par_date, kpi_types
    return pd.DataFrame(resultats), alertes, warnings, xa_par_date, kpi_types
 
 
def check_trend_moyen(df, num_cols, window_court=7, window_long=30):
    """
    Détecte les anomalies de tendance par double confirmation MM7 + MM30 :
 
    ANOMALIE si écart MM7 > 30% ET écart MM30 > 20%
      → les deux confirment = vraie rupture brutale
 
    WARNING si écart MM7 > 30% mais MM30 OK (< 20%)
      → rupture court terme seulement = croissance/baisse progressive normale
 
    KPIs type 'skip' ignorés (moyenne quasi-nulle).
    """
    df       = df.sort_values("date_key").copy()
    alertes  = []
    warnings = []
    resultats= []
 
    # Réutiliser le classificateur pour ignorer les KPIs non significatifs
    kpi_types = {col: classifier_kpi(df[col]) for col in num_cols}
 
    THR_COURT = 0.30   # seuil MM7  : 30%
    THR_LONG  = 0.20   # seuil MM30 : 20%
    THR_WARN  = 0.18   # seuil warning MM7 : 18%
 
    for col in num_cols:
        if kpi_types.get(col) == "skip":
            continue
 
        serie      = df[col].astype(float)
 
        # MM7 — tendance court terme (shift(1) = on exclut le jour J lui-même)
        mm7        = serie.rolling(window=window_court, min_periods=2).mean().shift(1)
        valid7     = mm7.notna() & (mm7.abs() > 0)
        ecart7     = ((serie - mm7) / mm7.abs()).where(valid7)
 
        # MM30 — tendance long terme
        mm30       = serie.rolling(window=window_long, min_periods=7).mean().shift(1)
        valid30    = mm30.notna() & (mm30.abs() > 0)
        ecart30    = ((serie - mm30) / mm30.abs()).where(valid30)
 
        for idx, row in df.iterrows():
            date_str  = str(row["date_key"])[:10]
            e7  = ecart7[idx]  if idx in ecart7.index  and not pd.isna(ecart7[idx])  else None
            e30 = ecart30[idx] if idx in ecart30.index and not pd.isna(ecart30[idx]) else None
 
            abs7  = abs(e7)  if e7  is not None else 0
            abs30 = abs(e30) if e30 is not None else 0
 
            # Double confirmation : MM7 ET MM30 dépassent leurs seuils
            double_confirm = (abs7 > THR_COURT) and (abs30 > THR_LONG)
            # Signal faible : MM7 seul dépasse (tendance progressive)
            signal_faible  = (abs7 > THR_WARN) and not double_confirm
 
            if double_confirm:
                statut     = "❌ ANOMALIE"
                ecart_str  = f"MM7:{e7*100:+.1f}% MM30:{e30*100:+.1f}%"
                type_mvt   = "LOW" if e7 < 0 else "HIGH"
                alertes.append({
                    "kpi"  : col,
                    "date" : date_str,
                    "type" : type_mvt,
                    "ecart": ecart_str,
                    "ecart_mm7" : f"{e7*100:+.1f}%",
                    "ecart_mm30": f"{e30*100:+.1f}%" if e30 is not None else None,
                })
            elif signal_faible:
                statut    = "⚠️ WARNING"
                ecart_str = f"MM7:{e7*100:+.1f}%" if e7 is not None else None
                warnings.append({"kpi": col, "date": date_str})
            elif e7 is None:
                statut    = "—"
                ecart_str = None
            else:
                statut    = "✅ OK"
                ecart_str = f"MM7:{e7*100:+.1f}%" if e7 is not None else None
 
            resultats.append({
                "date_key"  : date_str,
                "kpi"       : col,
                "valeur"    : float(row[col]) if pd.notna(row[col]) else None,
                "ecart_mm7" : f"{e7*100:+.1f}%"  if e7  is not None else None,
                "ecart_mm30": f"{e30*100:+.1f}%" if e30 is not None else None,
                "statut"    : statut,
            })
 
    df_result = pd.DataFrame(resultats) if resultats else pd.DataFrame(
        columns=["date_key","kpi","valeur","ecart_mm7","ecart_mm30","statut"])
    return df_result, alertes, warnings
 
 
# ── Snapshot du jour (checks sur la dernière date uniquement) ─
 
def check_snapshot_jour(df, df_vol, df_trend, lows, highs, lows_confirmes, highs_confirmes, details):
    """
    Évalue l'état de chaque check UNIQUEMENT sur la dernière date disponible.
    Retourne une liste de 7 checks avec leur statut individuel pour le jour J.
    """
    if df is None or df.empty:
        return []
 
    df = df.copy()
    df["date_key"] = pd.to_datetime(df["date_key"])
    derniere_date  = df["date_key"].max()
    date_str       = str(derniere_date.date())
    num_cols       = get_num_cols(df)
 
    checks = []
 
    # 1. Complétude — sur la dernière ligne uniquement
    df_jour = df[df["date_key"] == derniere_date]
    if not df_jour.empty:
        nb_nulls = sum(df_jour[c].isna().sum() for c in num_cols)
        pct_nulls = (nb_nulls / (len(num_cols) * len(df_jour)) * 100) if num_cols else 0
        if pct_nulls >= 5:
            statut_compl = "critique"
        elif pct_nulls > 0:
            statut_compl = "warning"
        else:
            statut_compl = "ok"
        checks.append({
            "check"  : "Complétude",
            "statut" : statut_compl,
            "detail" : f"{nb_nulls} valeur(s) nulle(s) sur {date_str}" if nb_nulls > 0 else f"Aucune valeur nulle le {date_str}",
        })
 
    # 2. Doublons — y a-t-il un doublon sur la dernière date ?
    doublons_jour = df[df["date_key"] == derniere_date]
    a_doublon = len(doublons_jour) > 1
    checks.append({
        "check"  : "Doublons",
        "statut" : "critique" if a_doublon else "ok",
        "detail" : f"Doublon détecté le {date_str}" if a_doublon else f"Aucun doublon le {date_str}",
    })
 
    # 3. Jours manquants — la dernière date est-elle la veille d'aujourd'hui ?
    aujourd_hui  = pd.Timestamp.today().normalize()
    retard_jours = (aujourd_hui - derniere_date).days
    # On considère que si retard <= 1, pas de jour manquant "récent"
    # Sinon, des jours sont manquants depuis derniere_date
    if retard_jours > 1:
        checks.append({
            "check"  : "Jours manquants",
            "statut" : "critique",
            "detail" : f"{retard_jours - 1} jour(s) manquant(s) depuis {date_str}",
        })
    else:
        checks.append({
            "check"  : "Jours manquants",
            "statut" : "ok",
            "detail" : f"Série continue jusqu'au {date_str}",
        })
 
    # 4. Freshness — retard depuis aujourd'hui
    if retard_jours <= 1:
        checks.append({"check": "Freshness", "statut": "ok",      "detail": f"À jour — {date_str}"})
    elif retard_jours <= 3:
        checks.append({"check": "Freshness", "statut": "warning",  "detail": f"{retard_jours}j de retard"})
    else:
        checks.append({"check": "Freshness", "statut": "critique", "detail": f"❌ {retard_jours}j sans mise à jour"})
 
    # 5. Volumétrie — la dernière date a-t-elle une anomalie de volumétrie ?
    statut_vol = "ok"
    detail_vol = f"Volume normal le {date_str}"
    if df_vol is not None and not df_vol.empty:
        vol_jour = df_vol[df_vol["date_key"] == date_str]
        if not vol_jour.empty:
            nb_ko   = vol_jour[vol_jour["statut"].str.contains("ANOMALIE", na=False)].shape[0]
            nb_warn = vol_jour[vol_jour["statut"].str.contains("WARNING",  na=False)].shape[0]
            if nb_ko > 0:
                statut_vol = "critique"
                detail_vol = f"{nb_ko} KPI(s) avec variation anormale le {date_str}"
            elif nb_warn > 0:
                statut_vol = "warning"
                detail_vol = f"{nb_warn} KPI(s) avec variation suspecte le {date_str}"
            else:
                detail_vol = f"Volume dans les seuils le {date_str}"
    checks.append({"check": "Volumétrie", "statut": statut_vol, "detail": detail_vol})
 
    # 6. Outliers Z-score — la dernière date est-elle un outlier confirmé ?
    lows_dates_jour  = set()
    highs_dates_jour = set()
    if lows is not None and not lows.empty:
        lows_dates_jour = set(lows[lows["date_key"].astype(str).str[:10] == date_str]["date_key"].astype(str).str[:10].tolist())
    if highs is not None and not highs.empty:
        highs_dates_jour = set(highs[highs["date_key"].astype(str).str[:10] == date_str]["date_key"].astype(str).str[:10].tolist())
 
    confirme_jour = (date_str in lows_confirmes) or (date_str in highs_confirmes)
    detecte_jour  = bool(lows_dates_jour) or bool(highs_dates_jour)
 
    if confirme_jour:
        checks.append({"check": "Outliers Z-score", "statut": "critique", "detail": f"Valeur aberrante confirmée le {date_str}"})
    elif detecte_jour:
        checks.append({"check": "Outliers Z-score", "statut": "warning",  "detail": f"Valeur suspecte détectée le {date_str}"})
    else:
        checks.append({"check": "Outliers Z-score", "statut": "ok",       "detail": f"Aucune valeur aberrante le {date_str}"})
 
    # 7. Trend MM7 — la dernière date a-t-elle une anomalie de tendance ?
    statut_trend = "ok"
    detail_trend = f"Tendance normale le {date_str}"
    if df_trend is not None and not df_trend.empty:
        trend_jour = df_trend[df_trend["date_key"] == date_str]
        if not trend_jour.empty:
            nb_ko_t   = trend_jour[trend_jour["statut"].str.contains("ANOMALIE", na=False)].shape[0]
            nb_warn_t = trend_jour[trend_jour["statut"].str.contains("WARNING",  na=False)].shape[0]
            if nb_ko_t > 0:
                statut_trend = "critique"
                detail_trend = f"{nb_ko_t} KPI(s) hors tendance le {date_str}"
            elif nb_warn_t > 0:
                statut_trend = "warning"
                detail_trend = f"{nb_warn_t} KPI(s) en vigilance tendance le {date_str}"
 
    checks.append({"check": "Trend MM7", "statut": statut_trend, "detail": detail_trend})
 
    return checks
 
 
# ── Résumé factuel (remplace le score) ──────────────────────
 
def calcul_resume(details):
    """
    Retourne le nombre de checks critiques, en warning et OK.
    """
    critiques = []
    warnings  = []
    ok        = []
 
    # Complétude
    compl = details.get("Complétude", "0 critique(s), 0 warning(s)")
    try:
        nb_crit_compl = int(str(compl).split()[0])
        nb_warn_compl = int(str(compl).split("critique(s), ")[1].split()[0]) if "critique(s)" in str(compl) else 0
    except:
        nb_crit_compl = 0
        nb_warn_compl = 0
 
    if nb_crit_compl > 0:
        critiques.append(f"Complétude ({nb_crit_compl} colonne(s) critique(s))")
    elif nb_warn_compl > 0:
        warnings.append(f"Complétude ({nb_warn_compl} colonne(s) en warning)")
    else:
        ok.append("Complétude")
 
    # Doublons
    if int(details.get("Doublons", 0)) > 0:
        critiques.append(f"Doublons ({details['Doublons']})")
    else:
        ok.append("Doublons")
 
    # Jours manquants
    if int(details.get("Jours manquants", 0)) > 0:
        critiques.append(f"Jours manquants ({details['Jours manquants']})")
    else:
        ok.append("Jours manquants")
 
    # Freshness
    fresh = details.get("Freshness", "")
    if "Critique" in str(fresh):
        critiques.append("Freshness")
    elif "Warning" in str(fresh):
        warnings.append("Freshness")
    else:
        ok.append("Freshness")
 
    # Volumétrie
    if int(details.get("Volumétrie KO", 0)) > 0:
        critiques.append(f"Volumétrie KO ({details['Volumétrie KO']})")
    elif int(details.get("Volumétrie WARN", 0)) > 0:
        warnings.append(f"Volumétrie ({details['Volumétrie WARN']} warnings)")
    else:
        ok.append("Volumétrie")
 
    # Outliers
    if int(details.get("LOWS", 0)) > 0 or int(details.get("HIGHS", 0)) > 0:
        critiques.append(f"Outliers (LOWS:{details.get('LOWS',0)} HIGHS:{details.get('HIGHS',0)})")
    else:
        ok.append("Outliers")
 
    # Trend
    if int(details.get("Trend anomalies", 0)) > 0:
        critiques.append(f"Trend anomalies ({details['Trend anomalies']})")
    elif int(details.get("Trend warnings", 0)) > 0:
        warnings.append(f"Trend ({details['Trend warnings']} warnings)")
    else:
        ok.append("Trend")
 
    return {
        "critiques": critiques,
        "warnings" : warnings,
        "ok"       : ok,
        "nb_crit"  : len(critiques),
        "nb_warn"  : len(warnings),
        "nb_ok"    : len(ok),
    }
 
 
# ── Orchestration principale ─────────────────────────────────
 
def run_datamart(sql, datamart, nb_jours=None):
    jours = nb_jours if nb_jours is not None else NB_JOURS
    df = get_kpi_trend(sql, datamart, nb_jours=jours)
    if df is None:
        return "⚠️ WARNING", {}, None, None, None, None, None, []
 
    num_cols                                           = get_num_cols(df)
    critique, warning, detail_compl                  = check_completude(df, num_cols)
    doublons                                         = check_doublons(df)
    manquants                                        = check_jours_manquants(df)
    lows, highs                                      = check_outliers(df, num_cols)
    fresh_statut, fresh_msg                                        = check_freshness(df)
    df_vol, vol_alertes, vol_warnings, xa_par_date, kpi_types     = check_volumetrie(df, num_cols)
    df_trend, trend_alertes, trend_warnings                        = check_trend_moyen(df, num_cols)
    df_4sem                                          = get_comparaison_4semaines(df)
 
    # LOWs/HIGHs confirmés = détectés par z-score ET trend moyen
    lows_dates      = set(lows["date_key"].astype(str).tolist())  if not lows.empty  else set()
    highs_dates     = set(highs["date_key"].astype(str).tolist()) if not highs.empty else set()
    trend_dates     = set(a["date"] for a in trend_alertes)
    lows_confirmes  = lows_dates  & trend_dates
    highs_confirmes = highs_dates & trend_dates
 
    statut = "✅ OK"
    # Statut basé sur Freshness + Complétude sur les 7 derniers jours
    fresh_ko   = "Critique" in fresh_statut
    fresh_warn = "Warning"  in fresh_statut

    # Complétude sur les 7 derniers jours uniquement
    df_last7 = df.sort_values("date_key").tail(7)
    num_cols_last7 = [c for c in df.columns if c not in {"date_key", "datamart"} and pd.api.types.is_numeric_dtype(df[c])]
    compl_ko_7, compl_warn_7, _ = check_completude(df_last7, num_cols_last7)

    if fresh_ko or compl_ko_7 > 0:
        statut = "❌ ANOMALIE"
    elif fresh_warn or compl_warn_7 > 0:
        statut = "⚠️ WARNING"
 
    details = {
        "Complétude"       : f"{critique} critique(s), {warning} warning(s)",
        "Complétude détail": detail_compl,
        "Doublons"         : str(len(doublons)),
        "Dates doublons"   : sorted(list(set([str(d)[:10] for d in doublons["date_key"].tolist()]))) if not doublons.empty else [],
        "Jours manquants"  : str(len(manquants)),
        "Dates manquantes" : [str(d.date()) for d in manquants],
        "LOWS"             : str(len(lows)),
        "HIGHS"            : str(len(highs)),
        "Freshness"        : fresh_msg,
        "Volumétrie KO"    : str(len(vol_alertes)),
        "Volumétrie WARN"  : str(len(vol_warnings)),
        "Vol alertes detail": vol_alertes,   # liste de dicts {kpi, date, valeur, xa, variation, kpi_type}
        "Vol warnings detail": vol_warnings,
        "Trend anomalies"  : str(len(trend_alertes)),
        "Trend warnings"   : str(len(trend_warnings)),
        "Nb jours"         : str(len(df)),
        "Dernière date"    : str(pd.to_datetime(df["date_key"]).max().date()),
        "KPI types"        : kpi_types,      # { kpi: 'volume'|'ratio'|'volatile' }
    }
 
    # Snapshot du jour — 7 checks sur la dernière date uniquement
    snapshot_jour = check_snapshot_jour(
        df, df_vol, df_trend,
        lows, highs,
        lows_confirmes, highs_confirmes,
        details,
    )
 
    sauvegarder_historique(datamart, len(df), manquants, doublons, lows, highs, warning, statut)
 
    return statut, details, df, df_vol, df_trend, df_4sem, xa_par_date, snapshot_jour
 
 
# ── Historique ───────────────────────────────────────────────
 
def sauvegarder_historique(datamart, nb_lignes, manquants, doublons, lows, highs, warnings, statut):
    existe = os.path.exists(HISTORIQUE_FILE)
    with open(HISTORIQUE_FILE, "a", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=[
            "date_run", "datamart", "statut", "nb_lignes",
            "jours_manquants", "doublons", "lows", "highs", "warnings"
        ])
        if not existe:
            writer.writeheader()
        writer.writerow({
            "date_run"       : datetime.now().strftime("%Y-%m-%d %H:%M"),
            "datamart"       : datamart,
            "statut"         : statut,
            "nb_lignes"      : nb_lignes,
            "jours_manquants": len(manquants),
            "doublons"       : len(doublons),
            "lows"           : len(lows),
            "highs"          : len(highs),
            "warnings"       : warnings,
        })