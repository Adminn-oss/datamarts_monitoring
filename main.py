# ============================================================
# BACKEND — FastAPI DataQuality Platform
# ============================================================
 
import json
import os
import threading
from datetime import datetime
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional
 
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
 
from config  import HISTORIQUE_FILE
from checks  import run_datamart, get_datamarts
from output  import generer_json
from rapport import generer_excel as _generer_excel
 
from connexion import sql as _sql
from sqlalchemy import create_engine
from sqlalchemy.pool import QueuePool
from connexion import CONNECTION_URL
 
def get_engine():
    return create_engine(
        CONNECTION_URL,
        connect_args={"requests_kwargs": {"verify": False}},
        poolclass=QueuePool,
        pool_size=10,
        max_overflow=5,
    )
 
_engine = get_engine()
 
def sql(query):
    return _sql(query, _engine)
 
app = FastAPI(title="DataQuality Platform API")
 
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)
 
BASE_DIR     = os.path.dirname(os.path.abspath(__file__))
SUMMARY_FILE = os.path.join(BASE_DIR, "dataquality_latest.json")
DM_DIR       = os.path.join(BASE_DIR, "datamarts")
 
checking_state = {
    "status":   "idle",
    "progress": 0,
    "total":    0,
    "current":  "",
    "started":  None,
    "finished": None,
    "error":    None,
    "nb_jours": 30,
}
 
 
# ── Modèles Pydantic Admin ───────────────────────────────────
 
class DatamartCreate(BaseModel):
    datamart          : str
    schema_           : str
    owner             : str          = "IT"
    refresh           : str          = "06"
    projet            : str
    severity          : str          = "2"
    weight            : int
    dailytrend        : int
    nombreoccuenremin : Optional[str] = "1H"
 
class DatamartUpdate(BaseModel):
    schema_           : Optional[str] = None
    owner             : Optional[str] = None
    refresh           : Optional[str] = None
    projet            : Optional[str] = None
    severity          : Optional[str] = None
    weight            : Optional[int] = None
    dailytrend        : Optional[int] = None
    nombreoccuenremin : Optional[str] = None
 
 
# ── Endpoints existants ──────────────────────────────────────
 
@app.get("/api/summary")
def get_summary():
    if not os.path.exists(SUMMARY_FILE):
        raise HTTPException(status_code=404, detail="Aucun résultat disponible. Lancez le checking.")
    with open(SUMMARY_FILE, encoding="utf-8") as f:
        return json.load(f)
 
 
@app.get("/api/datamart/{nom}")
def get_datamart(nom: str):
    path = os.path.join(DM_DIR, f"{nom}_latest.json")
    if not os.path.exists(path):
        raise HTTPException(status_code=404, detail=f"Datamart {nom} introuvable.")
    with open(path, encoding="utf-8") as f:
        return json.load(f)
 
 
@app.get("/api/timeline")
def get_timeline():
    try:
        df = sql("""
            SELECT datamart, categorie, owner, statut, step, sys_date, date_key
            FROM dataquality.task_log_check
            ORDER BY sys_date DESC
            LIMIT 1000
        """)
        if df is None or df.empty:
            return []
 
        runs = {}
        for _, row in df.iterrows():
            date_key = str(row["date_key"])[:10]
            dm       = str(row["datamart"]).upper()
            step     = str(row["step"]).upper()
            sys_date = str(row["sys_date"])
            statut   = str(row["statut"])
 
            if date_key not in runs:
                runs[date_key] = {"date_key": date_key, "datamarts": {}}
 
            if dm not in runs[date_key]["datamarts"]:
                runs[date_key]["datamarts"][dm] = {
                    "nom"      : dm,
                    "categorie": str(row.get("categorie", "-")),
                    "owner"    : str(row.get("owner", "-")),
                    "start"    : None,
                    "end"      : None,
                    "statut"   : statut,
                    "duree"    : None,
                }
 
            if step == "START":
                runs[date_key]["datamarts"][dm]["start"] = sys_date
            elif step == "END":
                runs[date_key]["datamarts"][dm]["end"]    = sys_date
                runs[date_key]["datamarts"][dm]["statut"] = statut
 
        result = []
        for date_key, run in sorted(runs.items(), reverse=True):
            dms = []
            for dm_data in run["datamarts"].values():
                if dm_data["start"] and dm_data["end"]:
                    try:
                        from datetime import datetime as _dt
                        t1   = _dt.fromisoformat(dm_data["start"][:19])
                        t2   = _dt.fromisoformat(dm_data["end"][:19])
                        secs = int((t2 - t1).total_seconds())
                        dm_data["duree"] = f"{secs//60}m{secs%60:02d}s" if secs >= 60 else f"{secs}s"
                    except:
                        pass
                dms.append(dm_data)
 
            result.append({
                "date_key"    : date_key,
                "nb_datamarts": len(dms),
                "nb_success"  : sum(1 for d in dms if "SUCCESS" in d["statut"].upper()),
                "nb_error"    : sum(1 for d in dms if "ERROR"   in d["statut"].upper() or "FAIL" in d["statut"].upper()),
                "datamarts"   : dms,
            })
        return result
 
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
 
 
@app.get("/api/history")
def get_history():
    historique = []
    for fname in sorted(os.listdir(BASE_DIR)):
        if not fname.startswith("dataquality_") or fname == "dataquality_latest.json":
            continue
        fpath = os.path.join(BASE_DIR, fname)
        try:
            with open(fpath, encoding="utf-8") as f:
                data = json.load(f)
            historique.append({
                "date"        : data.get("run_date", "")[:10],
                "run_date"    : data.get("run_date", ""),
                "nb_datamarts": data.get("nb_datamarts", 0),
                "nb_ok"       : data["global"].get("nb_ok",   0),
                "nb_warn"     : data["global"].get("nb_warn", 0),
                "nb_fail"     : data["global"].get("nb_fail", 0),
            })
        except Exception:
            continue
    seen = {}
    for entry in historique:
        seen[entry["date"]] = entry
    return sorted(seen.values(), key=lambda x: x["date"])
 
 
@app.get("/api/checking/status")
def get_checking_status():
    return checking_state
 
 
@app.post("/api/checking/lancer")
def lancer_checking(date_debut: str = None, date_fin: str = None):
    if checking_state["status"] == "running":
        return {"message": "Checking déjà en cours."}
 
    if date_debut and date_fin:
        from datetime import date as _date
        d1       = _date.fromisoformat(date_debut)
        d2       = _date.fromisoformat(date_fin)
        nb_jours = (d2 - d1).days
    else:
        nb_jours = 30
 
    thread        = threading.Thread(target=_run_checking_thread, args=(nb_jours,))
    thread.daemon = True
    thread.start()
 
    return {"message": f"Checking lancé du {date_debut} au {date_fin} ({nb_jours} jours)."}
 
 
@app.post("/api/retraiter-trend/{nom}")
def retraiter_trend(nom: str):
    path = os.path.join(DM_DIR, f"{nom}_latest.json")
    if not os.path.exists(path):
        raise HTTPException(status_code=404, detail=f"Datamart {nom} introuvable.")
    try:
        from checks import get_kpi_trend, get_num_cols, check_trend_moyen
        from output import build_detail
        import json as _json
 
        df = get_kpi_trend(sql, nom)
        if df is None:
            raise HTTPException(status_code=404, detail=f"Aucune donnée pour {nom}.")
 
        num_cols                        = get_num_cols(df)
        df_trend, trend_alertes, trend_warnings = check_trend_moyen(df, num_cols)
 
        with open(path, encoding="utf-8") as f:
            detail = _json.load(f)
 
        import pandas as pd
        trend_data = []
        if not df_trend.empty:
            df_trend   = df_trend.where(pd.notna(df_trend), None)
            trend_data = _json.loads(df_trend.to_json(orient="records", date_format="iso", default_handler=str))
 
        detail["trend_detail"]                = trend_data
        detail["details"]["trend_anomalies"]  = len(trend_alertes)
        detail["details"]["trend_warnings"]   = len(trend_warnings)
        detail["retraitement_trend"]          = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
 
        with open(path, "w", encoding="utf-8") as f:
            _json.dump(detail, f, ensure_ascii=False, indent=2)
 
        return {
            "message"        : f"Trend retraité pour {nom}",
            "trend_anomalies": len(trend_alertes),
            "trend_warnings" : len(trend_warnings),
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
 
 
@app.post("/api/excel/{nom}")
def exporter_excel(nom: str):
    path = os.path.join(DM_DIR, f"{nom}_latest.json")
    if not os.path.exists(path):
        raise HTTPException(status_code=404, detail=f"Datamart {nom} introuvable.")
    with open(path, encoding="utf-8") as f:
        detail = json.load(f)
 
    import pandas as pd
    df      = pd.DataFrame(detail.get("kpi_data", []))
    details = detail.get("details", {})
    statut  = detail.get("statut", "")
    df_4sem = pd.DataFrame(detail.get("comparaison_4sem", []))
 
    filename = _generer_excel(nom, df, details, statut, df_4sem=df_4sem if not df_4sem.empty else None)
    return {"filename": filename}
 
 
# ── Endpoints Admin ──────────────────────────────────────────
 
@app.get("/api/admin/datamarts")
def admin_get_datamarts():
    """Retourne tous les datamarts de prod_datamart_definition."""
    try:
        df = sql("SELECT * FROM dataquality.prod_datamart_definition ORDER BY datamart")
        if df is None or df.empty:
            return []
        return df.to_dict(orient="records")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
 
 
@app.post("/api/admin/datamart")
def admin_add_datamart(dm: DatamartCreate):
    """Ajoute un nouveau datamart dans prod_datamart_definition."""
    try:
        check = sql(f"""
            SELECT COUNT(*) as cnt
            FROM dataquality.prod_datamart_definition
            WHERE datamart = '{dm.datamart}'
        """)
        if check is not None and int(check.iloc[0]["cnt"]) > 0:
            raise HTTPException(status_code=400, detail=f"Le datamart '{dm.datamart}' existe déjà.")
 
        sql(f"""
            INSERT INTO dataquality.prod_datamart_definition
              (schema, owner, refresh, projet, severity, weight, dailytrend, nombreoccuenremin, datamart)
            VALUES
              ('{dm.schema_}', '{dm.owner}', '{dm.refresh}', '{dm.projet}',
               '{dm.severity}', '{dm.weight}', '{dm.dailytrend}',
               '{dm.nombreoccuenremin}', '{dm.datamart}')
        """)
        return {"message": f"Datamart '{dm.datamart}' ajouté avec succès."}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
 
 
@app.put("/api/admin/datamart/{nom}")
def admin_update_datamart(nom: str, dm: DatamartUpdate):
    """Modifie un datamart existant dans prod_datamart_definition."""
    try:
        check = sql(f"""
            SELECT COUNT(*) as cnt
            FROM dataquality.prod_datamart_definition
            WHERE datamart = '{nom}'
        """)
        if check is None or int(check.iloc[0]["cnt"]) == 0:
            raise HTTPException(status_code=404, detail=f"Datamart '{nom}' introuvable.")
 
        updates = []
        if dm.schema_           is not None: updates.append(f"schema = '{dm.schema_}'")
        if dm.owner             is not None: updates.append(f"owner = '{dm.owner}'")
        if dm.refresh           is not None: updates.append(f"refresh = '{dm.refresh}'")
        if dm.projet            is not None: updates.append(f"projet = '{dm.projet}'")
        if dm.severity          is not None: updates.append(f"severity = '{dm.severity}'")
        if dm.weight            is not None: updates.append(f"weight = '{dm.weight}'")
        if dm.dailytrend        is not None: updates.append(f"dailytrend = '{dm.dailytrend}'")
        if dm.nombreoccuenremin is not None: updates.append(f"nombreoccuenremin = '{dm.nombreoccuenremin}'")
 
        if not updates:
            return {"message": "Aucune modification à effectuer."}
 
        sql(f"""
            UPDATE dataquality.prod_datamart_definition
            SET {', '.join(updates)}
            WHERE datamart = '{nom}'
        """)
        return {"message": f"Datamart '{nom}' mis à jour avec succès."}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
 
 
@app.delete("/api/admin/datamart/{nom}")
def admin_delete_datamart(nom: str):
    """Supprime un datamart de prod_datamart_definition."""
    try:
        check = sql(f"""
            SELECT COUNT(*) as cnt
            FROM dataquality.prod_datamart_definition
            WHERE datamart = '{nom}'
        """)
        if check is None or int(check.iloc[0]["cnt"]) == 0:
            raise HTTPException(status_code=404, detail=f"Datamart '{nom}' introuvable.")
 
        sql(f"""
            DELETE FROM dataquality.prod_datamart_definition
            WHERE datamart = '{nom}'
        """)
        return {"message": f"Datamart '{nom}' supprimé avec succès."}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
 
 
# ── Thread checking ──────────────────────────────────────────
 
def _run_checking_thread(nb_jours=30):
    from concurrent.futures import ThreadPoolExecutor, as_completed
 
    checking_state["status"]   = "running"
    checking_state["progress"] = 0
    checking_state["error"]    = None
    checking_state["nb_jours"] = nb_jours
    checking_state["started"]  = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
 
    try:
        df_def    = get_datamarts(sql)
        datamarts = df_def["datamart"].tolist()
 
        dm_meta = {}
        for _, row in df_def.iterrows():
            dm_meta[row["datamart"]] = {
                "projet"     : row.get("projet", "-"),
                "schema"     : row.get("schema", "-"),
                "description": row.get("description", ""),
            }
        total                   = len(datamarts)
        checking_state["total"] = total
 
        dm_meta = {}
        for _, row in df_def.iterrows():
            dm_meta[row["datamart"]] = {
                "projet"     : row.get("projet", "-") or "-",
                "description": row.get("description", "") or "",
            }
 
        all_results = {}
 
        def check_one(datamart):
            checking_state["current"] = datamart
            statut, details, df, df_vol, df_trend, df_4sem, xa_par_date, snapshot_jour = run_datamart(sql, datamart, nb_jours=nb_jours)
            return datamart, statut, details, df, df_vol, df_trend, df_4sem, xa_par_date, snapshot_jour
 
        with ThreadPoolExecutor(max_workers=5) as executor:
            futures = {executor.submit(check_one, dm): dm for dm in datamarts}
            for future in as_completed(futures):
                dm, statut, details, df, df_vol, df_trend, df_4sem, xa_par_date, snapshot_jour = future.result()
                all_results[dm] = (statut, details, df, df_vol, df_trend, df_4sem, xa_par_date, snapshot_jour)
                checking_state["progress"] += 1
 
        df_def_full = sql("SELECT datamart, projet, schema FROM dataquality.prod_datamart_definition")
        dm_meta     = {
            row["datamart"]: {
                "projet": row.get("projet", "-"),
                "schema": row.get("schema", "-"),
            }
            for _, row in df_def_full.iterrows()
        }
 
        generer_json(all_results, output_dir=BASE_DIR, dm_meta=dm_meta)
 
        checking_state["status"]   = "done"
        checking_state["finished"] = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
 
    except Exception as e:
        checking_state["status"] = "error"
        checking_state["error"]  = str(e)