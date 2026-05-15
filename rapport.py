# ============================================================
# RAPPORT — Génération du rapport Excel avec graphiques
# ============================================================

import pandas as pd
from datetime import datetime

from config import KPI_PRINCIPAUX, Z_THR
from checks import calcul_resume


def generer_excel(datamart, df, details, statut, df_4sem=None, all_results=None):
    """
    Génère le rapport Excel complet :
    Feuille 1 → Résumé exécutif
    Feuille 2 → Vue globale (tous les datamarts si all_results fourni)
    Feuille 3 → État de santé (graphiques KPI)
    Feuille 4 → Anomalies détectées
    Feuille 5 → Recommandations
    """
    date_run   = datetime.now().strftime("%Y-%m-%d_%H-%M")
    filename   = f"rapport_{datamart}_{date_run}.xlsx"
    kpis_dispo = [k for k in KPI_PRINCIPAUX if k in df.columns]
    resume     = calcul_resume(details)

    with pd.ExcelWriter(filename, engine="xlsxwriter") as writer:
        wb = writer.book

        # ── Formats ──────────────────────────────────────────
        fmt_title   = wb.add_format({"bold": True, "font_size": 13, "bg_color": "#0f172a",
                                      "font_color": "white", "align": "center",
                                      "valign": "vcenter", "border": 1})
        fmt_section = wb.add_format({"bold": True, "font_size": 11, "bg_color": "#1e40af",
                                      "font_color": "white", "align": "left",
                                      "valign": "vcenter", "border": 1, "left": 4})
        fmt_header  = wb.add_format({"bold": True, "bg_color": "#1e293b", "font_color": "white",
                                      "align": "center", "valign": "vcenter", "border": 1})
        fmt_ok      = wb.add_format({"bg_color": "#d1fae5", "font_color": "#065f46",
                                      "bold": True, "border": 1, "align": "center"})
        fmt_warn    = wb.add_format({"bg_color": "#fef3c7", "font_color": "#92400e",
                                      "bold": True, "border": 1, "align": "center"})
        fmt_crit    = wb.add_format({"bg_color": "#fee2e2", "font_color": "#991b1b",
                                      "bold": True, "border": 1, "align": "center"})
        fmt_normal  = wb.add_format({"border": 1, "align": "center", "valign": "vcenter"})
        fmt_label   = wb.add_format({"border": 1, "align": "left", "valign": "vcenter",
                                      "bold": True, "bg_color": "#f8fafc"})
        fmt_number  = wb.add_format({"border": 1, "align": "center", "num_format": "#,##0.00"})
        fmt_date    = wb.add_format({"border": 1, "align": "center"})

        def fmt_statut(val):
            if "OK" in str(val):     return fmt_ok
            if "WARNING" in str(val) or "Warning" in str(val): return fmt_warn
            return fmt_crit

        def fmt_resume(nb_crit, nb_warn, nb_ok):
            if nb_crit > 0: return fmt_crit
            if nb_warn > 0: return fmt_warn
            return fmt_ok

        # ════════════════════════════════════════════════════════
        # FEUILLE 1 — RÉSUMÉ EXÉCUTIF
        # ════════════════════════════════════════════════════════
        ws1 = wb.add_worksheet("1. Résumé exécutif")
        ws1.set_column("A:A", 28)
        ws1.set_column("B:B", 30)
        ws1.set_column("C:C", 5)
        ws1.set_column("D:D", 20)
        ws1.set_column("E:E", 20)

        ws1.merge_range("A1:E1", "RAPPORT DATAQUALITY — RÉSUMÉ EXÉCUTIF", fmt_title)
        ws1.set_row(0, 32)

        # Infos générales
        ws1.merge_range("A3:B3", "INFORMATIONS GÉNÉRALES", fmt_section)
        ws1.set_row(2, 22)
        infos = [
            ("Datamart",         datamart),
            ("Date du run",      datetime.now().strftime("%Y-%m-%d %H:%M")),
            ("Période analysée", f"{df['date_key'].min()} → {df['date_key'].max()}"),
            ("Nb jours",         details.get("Nb jours", "-")),
            ("Dernière date",    details.get("Dernière date", "-")),
            ("Freshness",        details.get("Freshness", "-")),
        ]
        for i, (label, val) in enumerate(infos, start=3):
            ws1.write(i, 0, label, fmt_label)
            ws1.write(i, 1, str(val), fmt_normal)

        # Résumé factuel (remplace le score)
        ws1.merge_range("D3:E3", "RÉSUMÉ QUALITÉ", fmt_section)
        ws1.set_row(3, 22)
        f_res = fmt_resume(resume["nb_crit"], resume["nb_warn"], resume["nb_ok"])
        ws1.merge_range("D4:E4", f"❌ {resume['nb_crit']} problème(s) critique(s)", fmt_crit)
        ws1.merge_range("D5:E5", f"⚠️ {resume['nb_warn']} avertissement(s)", fmt_warn)
        ws1.merge_range("D6:E6", f"✅ {resume['nb_ok']} check(s) OK", fmt_ok)
        ws1.set_row(4, 22)
        ws1.set_row(5, 22)
        ws1.set_row(6, 22)

        # Résultats des checks
        ws1.merge_range("A10:B10", "RÉSULTATS DES CHECKS", fmt_section)
        ws1.set_row(9, 22)
        checks = [
            ("Statut global",    statut),
            ("Complétude",       details.get("Complétude", "-")),
            ("Doublons",         details.get("Doublons", "-")),
            ("Jours manquants",  details.get("Jours manquants", "-")),
            ("LOWS (outliers)",  details.get("LOWS", "-")),
            ("HIGHS (outliers)", details.get("HIGHS", "-")),
            ("Volumétrie KO",    details.get("Volumétrie KO", "-")),
            ("Volumétrie WARN",  details.get("Volumétrie WARN", "-")),
        ]
        for i, (label, val) in enumerate(checks, start=10):
            ws1.write(i, 0, label, fmt_label)
            f = fmt_statut(val) if label == "Statut global" else fmt_normal
            ws1.write(i, 1, str(val), f)

        # ════════════════════════════════════════════════════════
        # FEUILLE 2 — VUE GLOBALE
        # ════════════════════════════════════════════════════════
        ws2 = wb.add_worksheet("2. Vue globale")
        ws2.merge_range("A1:J1", "VUE GLOBALE — TOUS LES DATAMARTS", fmt_title)
        ws2.set_row(0, 32)

        cols_global = ["Datamart", "Statut", "❌ Critiques", "⚠️ Warnings", "✅ OK",
                       "Freshness", "Jours manquants", "Doublons", "LOWS", "HIGHS"]
        widths_g    = [25, 15, 14, 14, 10, 35, 15, 10, 8, 8]
        for ci, (col, w) in enumerate(zip(cols_global, widths_g)):
            ws2.write(1, ci, col, fmt_header)
            ws2.set_column(ci, ci, w)

        def write_row_global(ws, ri, dm, st, det):
            r = calcul_resume(det)
            row_vals = [
                dm, st, r["nb_crit"], r["nb_warn"], r["nb_ok"],
                det.get("Freshness", "-"),
                det.get("Jours manquants", "-"),
                det.get("Doublons", "-"),
                det.get("LOWS", "-"),
                det.get("HIGHS", "-"),
            ]
            for ci, v in enumerate(row_vals):
                if ci == 1:   f = fmt_statut(v)
                elif ci == 2: f = fmt_crit if v > 0 else fmt_normal
                elif ci == 3: f = fmt_warn if v > 0 else fmt_normal
                elif ci == 4: f = fmt_ok   if v > 0 else fmt_normal
                else:         f = fmt_normal
                ws.write(ri, ci, str(v), f)

        if all_results:
            for ri, (dm, (st, det, _df, _vol)) in enumerate(all_results.items(), start=2):
                write_row_global(ws2, ri, dm, st, det)
        else:
            write_row_global(ws2, 2, datamart, statut, details)

        # ════════════════════════════════════════════════════════
        # FEUILLE 3 — ÉTAT DE SANTÉ
        # ════════════════════════════════════════════════════════
        ws3 = wb.add_worksheet("3. Etat de sante")
        ws3.merge_range("A1:P1", f"ÉTAT DE SANTÉ — {datamart}", fmt_title)
        ws3.set_row(0, 28)

        df_sorted  = df.sort_values("date_key").reset_index(drop=True)
        nb_dates   = len(df_sorted)
        sn         = "3. Etat de sante"
        CHART_W    = 700
        CHART_H    = 280
        GAP        = 40
        COL_DATA   = 0
        COL_CHART  = 9
        y_pos      = 0
        data_row   = 2

        def place_chart(chart, h=CHART_H):
            nonlocal y_pos
            ws3.insert_chart(0, COL_CHART, chart, {"x_offset": 0, "y_offset": y_pos})
            y_pos += h + GAP

        # Résumé qualité (remplace graphique score)
        ws3.write(data_row,     COL_DATA,     "Check",    fmt_header)
        ws3.write(data_row,     COL_DATA + 1, "Résultat", fmt_header)
        resume_rows = (
            [("❌ " + c, "CRITIQUE") for c in resume["critiques"]] +
            [("⚠️ " + w, "WARNING")  for w in resume["warnings"]]  +
            [("✅ " + o, "OK")       for o in resume["ok"]]
        )
        for i, (label, etat) in enumerate(resume_rows):
            f = fmt_crit if etat == "CRITIQUE" else (fmt_warn if etat == "WARNING" else fmt_ok)
            ws3.write(data_row + 1 + i, COL_DATA,     label, f)
            ws3.write(data_row + 1 + i, COL_DATA + 1, etat,  f)
        data_row += len(resume_rows) + 2

        # Complétude (seulement si nulls > 0)
        compl_detail = details.get("Complétude détail", {})
        has_nulls = any(v.get("nulls", 0) > 0 for v in compl_detail.values()) if compl_detail else False
        if has_nulls:
            ws3.write(data_row, COL_DATA,     "Colonne", fmt_header)
            ws3.write(data_row, COL_DATA + 1, "% Nulls", fmt_header)
            for i, (col_name, info) in enumerate(compl_detail.items()):
                ws3.write(data_row+1+i, COL_DATA,   col_name,           fmt_label)
                ws3.write(data_row+1+i, COL_DATA+1, info.get("pct", 0), fmt_number)
            nb_compl = len(compl_detail)
            c_compl  = wb.add_chart({"type": "bar"})
            c_compl.add_series({
                "name"      : "% Nulls",
                "categories": [sn, data_row+1, COL_DATA, data_row+nb_compl, COL_DATA],
                "values"    : [sn, data_row+1, COL_DATA+1, data_row+nb_compl, COL_DATA+1],
                "fill"      : {"color": "#ef4444"},
                "gap"       : 60,
            })
            c_compl.set_title({"name": "Complétude — % de valeurs nulles par colonne"})
            c_compl.set_x_axis({"name": "% Nulls", "min": 0})
            c_compl.set_legend({"none": True})
            c_compl.set_size({"width": CHART_W, "height": CHART_H})
            place_chart(c_compl)
            data_row += nb_compl + 2

        # Jours manquants (seulement si > 0)
        nb_manquants = int(details.get("Jours manquants", 0))
        if nb_manquants > 0:
            all_dates       = pd.date_range(
                pd.to_datetime(df_sorted["date_key"]).min(),
                pd.to_datetime(df_sorted["date_key"]).max(), freq="D")
            dates_presentes = set(pd.to_datetime(df_sorted["date_key"]).dt.date)
            ws3.write(data_row, COL_DATA,     "Date",    fmt_header)
            ws3.write(data_row, COL_DATA + 1, "Présent", fmt_header)
            for i, d in enumerate(all_dates):
                present = 1 if d.date() in dates_presentes else 0
                ws3.write(data_row+1+i, COL_DATA,   str(d.date()), fmt_date)
                ws3.write(data_row+1+i, COL_DATA+1, present,       fmt_number)
            c_miss = wb.add_chart({"type": "column"})
            c_miss.add_series({
                "name"      : "Présence",
                "categories": [sn, data_row+1, COL_DATA, data_row+len(all_dates), COL_DATA],
                "values"    : [sn, data_row+1, COL_DATA+1, data_row+len(all_dates), COL_DATA+1],
                "fill"      : {"color": "#10b981"},
            })
            c_miss.set_title({"name": f"Jours manquants — {nb_manquants} jour(s) absent(s)  (0 = manquant)"})
            c_miss.set_x_axis({"name": "Date"})
            c_miss.set_y_axis({"min": 0, "max": 1})
            c_miss.set_legend({"none": True})
            c_miss.set_size({"width": CHART_W, "height": CHART_H})
            place_chart(c_miss)
            data_row += len(all_dates) + 2

        # Graphiques KPI style SODA
        for kpi in kpis_dispo:
            if kpi not in df_sorted.columns:
                continue
            col_vals  = df_sorted[kpi].astype(float)
            mean_val  = col_vals.mean()
            std_val   = col_vals.std(ddof=0)
            upper     = mean_val + std_val * 2
            lower     = max(0.0, mean_val - std_val * 2)
            trend_s   = col_vals.rolling(window=7, min_periods=2).mean().shift(1)
            zsc       = (col_vals - mean_val) / std_val if std_val > 0 else pd.Series([0.0]*nb_dates)
            lows_idx  = [i for i, z in enumerate(zsc) if z <= -Z_THR]
            highs_idx = [i for i, z in enumerate(zsc) if z >=  Z_THR]

            ws3.write(data_row, COL_DATA,   "Date",  fmt_header)
            ws3.write(data_row, COL_DATA+1, kpi,     fmt_header)
            ws3.write(data_row, COL_DATA+2, "Upper", fmt_header)
            ws3.write(data_row, COL_DATA+3, "Lower", fmt_header)
            ws3.write(data_row, COL_DATA+4, "Trend", fmt_header)
            ws3.write(data_row, COL_DATA+5, "LOW",   fmt_header)
            ws3.write(data_row, COL_DATA+6, "HIGH",  fmt_header)

            for i, row in df_sorted.iterrows():
                val   = float(row[kpi]) if pd.notna(row[kpi]) else 0
                trend = float(trend_s.iloc[i]) if not pd.isna(trend_s.iloc[i]) else None
                ws3.write(data_row+1+i, COL_DATA,   str(row["date_key"]), fmt_date)
                ws3.write(data_row+1+i, COL_DATA+1, val,   fmt_number)
                ws3.write(data_row+1+i, COL_DATA+2, upper, fmt_number)
                ws3.write(data_row+1+i, COL_DATA+3, lower, fmt_number)
                if trend is not None:
                    ws3.write(data_row+1+i, COL_DATA+4, trend, fmt_number)
                if i in lows_idx:
                    ws3.write(data_row+1+i, COL_DATA+5, val, fmt_number)
                if i in highs_idx:
                    ws3.write(data_row+1+i, COL_DATA+6, val, fmt_number)

            nb_anom = len(lows_idx) + len(highs_idx)
            titre   = f"{kpi}  —  {nb_anom} anomalie(s)" if nb_anom > 0 else f"{kpi}  —  Normal"
            c_kpi   = wb.add_chart({"type": "line"})

            c_kpi.add_series({
                "name": "Plage normale haute",
                "categories": [sn, data_row+1, COL_DATA, data_row+nb_dates, COL_DATA],
                "values"    : [sn, data_row+1, COL_DATA+2, data_row+nb_dates, COL_DATA+2],
                "line"      : {"color": "#cbd5e1", "width": 1, "dash_type": "dash"},
                "marker"    : {"type": "none"},
            })
            c_kpi.add_series({
                "name": "Plage normale basse",
                "categories": [sn, data_row+1, COL_DATA, data_row+nb_dates, COL_DATA],
                "values"    : [sn, data_row+1, COL_DATA+3, data_row+nb_dates, COL_DATA+3],
                "line"      : {"color": "#cbd5e1", "width": 1, "dash_type": "dash"},
                "marker"    : {"type": "none"},
            })
            c_kpi.add_series({
                "name": "Trend moyen 7j",
                "categories": [sn, data_row+1, COL_DATA, data_row+nb_dates, COL_DATA],
                "values"    : [sn, data_row+1, COL_DATA+4, data_row+nb_dates, COL_DATA+4],
                "line"      : {"color": "#3b82f6", "width": 1, "dash_type": "dash"},
                "marker"    : {"type": "none"},
            })
            c_kpi.add_series({
                "name": kpi,
                "categories": [sn, data_row+1, COL_DATA, data_row+nb_dates, COL_DATA],
                "values"    : [sn, data_row+1, COL_DATA+1, data_row+nb_dates, COL_DATA+1],
                "line"      : {"color": "#1e293b", "width": 1},
                "marker"    : {"type": "none"},
            })
            if lows_idx:
                c_kpi.add_series({
                    "name": "LOW",
                    "categories": [sn, data_row+1, COL_DATA, data_row+nb_dates, COL_DATA],
                    "values"    : [sn, data_row+1, COL_DATA+5, data_row+nb_dates, COL_DATA+5],
                    "line"      : {"none": True},
                    "marker"    : {"type": "circle", "size": 10,
                                   "fill": {"color": "#ef4444"}, "border": {"color": "#991b1b"}},
                })
            if highs_idx:
                c_kpi.add_series({
                    "name": "HIGH",
                    "categories": [sn, data_row+1, COL_DATA, data_row+nb_dates, COL_DATA],
                    "values"    : [sn, data_row+1, COL_DATA+6, data_row+nb_dates, COL_DATA+6],
                    "line"      : {"none": True},
                    "marker"    : {"type": "triangle", "size": 10,
                                   "fill": {"color": "#f97316"}, "border": {"color": "#c2410c"}},
                })
            c_kpi.set_title({"name": titre})
            c_kpi.set_x_axis({"name": "Date"})
            c_kpi.set_y_axis({"name": kpi, "num_format": "#,##0"})
            c_kpi.set_size({"width": CHART_W, "height": CHART_H})
            c_kpi.set_style(10)
            place_chart(c_kpi)
            data_row += nb_dates + 2

        # Comparaison 4 semaines
        df_4s = df_4sem if df_4sem is not None and not df_4sem.empty else None
        if df_4s is not None and kpis_dispo:
            kpi_4s = kpis_dispo[0]
            if kpi_4s in df_4s.columns:
                ws3.write(data_row, COL_DATA,   "Date",  fmt_header)
                ws3.write(data_row, COL_DATA+1, kpi_4s,  fmt_header)
                for i, row in df_4s.reset_index(drop=True).iterrows():
                    ws3.write(data_row+1+i, COL_DATA,   str(row["date_key"])[:10], fmt_date)
                    ws3.write(data_row+1+i, COL_DATA+1, float(row[kpi_4s]),        fmt_number)
                c_4s = wb.add_chart({"type": "column"})
                c_4s.add_series({
                    "name"      : kpi_4s,
                    "categories": [sn, data_row+1, COL_DATA, data_row+4, COL_DATA],
                    "values"    : [sn, data_row+1, COL_DATA+1, data_row+4, COL_DATA+1],
                    "fill"      : {"color": "#6366f1"},
                    "gap"       : 80,
                })
                c_4s.set_title({"name": f"Comparaison 4 semaines — {kpi_4s} (même jour semaine)"})
                c_4s.set_x_axis({"name": "Date"})
                c_4s.set_y_axis({"name": kpi_4s, "num_format": "#,##0"})
                c_4s.set_legend({"none": True})
                c_4s.set_size({"width": CHART_W, "height": CHART_H})
                place_chart(c_4s)

        # ════════════════════════════════════════════════════════
        # FEUILLE 4 — ANOMALIES DÉTECTÉES
        # ════════════════════════════════════════════════════════
        ws4 = wb.add_worksheet("4. Anomalies")
        ws4.merge_range("A1:E1", f"ANOMALIES DÉTECTÉES — {datamart}", fmt_title)
        ws4.set_row(0, 28)
        for ci, (col, w) in enumerate(zip(["Type", "Colonne / KPI", "Date", "Valeur", "Détail"],
                                           [20, 25, 15, 20, 40])):
            ws4.write(1, ci, col, fmt_header)
            ws4.set_column(ci, ci, w)

        anomalies = []
        if int(details.get("Jours manquants", 0)) > 0:
            anomalies.append(("Jour manquant", "date_key", "-", "-",
                              f"{details['Jours manquants']} jour(s) manquant(s)"))
        if int(details.get("Doublons", 0)) > 0:
            anomalies.append(("Doublon", "date_key", "-", "-",
                              f"{details['Doublons']} doublon(s) détecté(s)"))
        if int(details.get("Volumétrie KO", 0)) > 0:
            anomalies.append(("Volumétrie", "KPIs", "-", "-",
                              f"{details['Volumétrie KO']} variation(s) > 50%"))
        if int(details.get("Volumétrie WARN", 0)) > 0:
            anomalies.append(("Volumétrie Warning", "KPIs", "-", "-",
                              f"{details['Volumétrie WARN']} variation(s) > 20%"))

        if not anomalies:
            ws4.merge_range("A3:E3", "✅ Aucune anomalie détectée", fmt_ok)
        else:
            for ri, anom in enumerate(anomalies, start=2):
                f = fmt_crit if "Warning" not in anom[0] else fmt_warn
                for ci, v in enumerate(anom):
                    ws4.write(ri, ci, str(v), f)

        # ════════════════════════════════════════════════════════
        # FEUILLE 5 — RECOMMANDATIONS
        # ════════════════════════════════════════════════════════
        ws5 = wb.add_worksheet("5. Recommandations")
        ws5.merge_range("A1:D1", f"RECOMMANDATIONS — {datamart}", fmt_title)
        ws5.set_row(0, 28)
        ws5.set_column("A:A", 15)
        ws5.set_column("B:B", 35)
        ws5.set_column("C:C", 45)
        ws5.set_column("D:D", 20)
        for ci, col in enumerate(["Priorité", "Problème", "Action recommandée", "Responsable"]):
            ws5.write(1, ci, col, fmt_header)

        recommandations = []
        if int(details.get("Doublons", 0)) > 0:
            recommandations.append(("🔴 URGENT", "Doublons détectés",
                                    "Vérifier le pipeline de chargement et dédupliquer", "Equipe Data"))
        if int(details.get("Jours manquants", 0)) > 0:
            recommandations.append(("🔴 URGENT", "Jours manquants",
                                    "Vérifier le job de chargement pour les dates manquantes", "Equipe Data"))
        if int(details.get("Volumétrie KO", 0)) > 0:
            recommandations.append(("🟠 MOYEN", "Variation volumétrie > 50%",
                                    "Analyser la cause de la variation anormale des KPIs", "Analyste Data"))
        if int(details.get("LOWS", 0)) > 0 or int(details.get("HIGHS", 0)) > 0:
            recommandations.append(("🟠 MOYEN", "Outliers détectés (LOWS/HIGHS)",
                                    "Vérifier les valeurs aberrantes détectées", "Analyste Data"))
        if int(details.get("Volumétrie WARN", 0)) > 0:
            recommandations.append(("🟡 À SUIVRE", "Variation volumétrie > 20%",
                                    "Surveiller l évolution dans les prochains jours", "Analyste Data"))
        if "Critique" in details.get("Freshness", "") or "Warning" in details.get("Freshness", ""):
            recommandations.append(("🟡 À SUIVRE", "Freshness dégradée",
                                    "Contacter l équipe responsable du datamart", "Owner datamart"))

        if not recommandations:
            ws5.merge_range("A3:D3", "✅ Aucune action requise — datamart en bonne santé", fmt_ok)
        else:
            for ri, rec in enumerate(recommandations, start=2):
                f = fmt_crit if "URGENT" in rec[0] else (fmt_warn if "MOYEN" in rec[0] else fmt_normal)
                for ci, v in enumerate(rec):
                    ws5.write(ri, ci, str(v), f)

    return filename
