# ============================================================
# UI — Interface Tkinter de la plateforme DataQuality
# ============================================================
import tkinter as tk
from tkinter import ttk, messagebox
import threading
import pandas as pd
import os
import sys
from datetime import datetime
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
# ── Imports modules internes ─────────────────────────────────
from config     import Z_THR, NB_JOURS, HISTORIQUE_FILE, KPI_PRINCIPAUX
from checks     import run_datamart, get_datamarts, calcul_resume
from rapport    import generer_excel
from output     import generer_json
# ── Connexion avec pool partagé ──────────────────────────────
from connexion import sql as _sql
from sqlalchemy import create_engine
from sqlalchemy.pool import QueuePool
from connexion import CONNECTION_URL
def get_pooled_engine():
   return create_engine(
       CONNECTION_URL,
       connect_args={"requests_kwargs": {"verify": False}},
       poolclass=QueuePool,
       pool_size=10,
       max_overflow=5,
   )
_engine = get_pooled_engine()
def sql(query):
   return _sql(query, _engine)
# Injecter sql dans les modules qui en ont besoin
import checks as _checks_module
_checks_module_sql = sql

# ============================================================
# APPLICATION PRINCIPALE
# ============================================================
class App(tk.Tk):
   def __init__(self):
       super().__init__()
       self.title("DataQuality Platform")
       self.geometry("1100x680")
       self.configure(bg="#f1f5f9")
       self.resizable(True, True)
       self.df_results  = {}   # DataFrames par datamart
       self.all_details = {}   # (statut, details) par datamart
       self.df_trend    = {}   # trends par datamart
       self.df_4sem     = {}   # comparaison 4 semaines par datamart
       self._build_ui()
   # ── Construction de l'interface ──────────────────────────
   def _build_ui(self):
       # Header
       header = tk.Frame(self, bg="#0f172a", pady=14)
       header.pack(fill="x")
       tk.Label(header, text="📊  DataQuality Platform",
                font=("Segoe UI", 15, "bold"),
                bg="#0f172a", fg="white").pack(side="left", padx=20)
       self.lbl_date = tk.Label(header, text="",
                                 font=("Segoe UI", 10),
                                 bg="#0f172a", fg="#94a3b8")
       self.lbl_date.pack(side="right", padx=20)
       # Barre d'outils
       toolbar = tk.Frame(self, bg="#e2e8f0", pady=8)
       toolbar.pack(fill="x")
       self.btn_run = tk.Button(
           toolbar, text="🚀  Lancer le checking",
           font=("Segoe UI", 10, "bold"), bg="#3b82f6", fg="white",
           activebackground="#2563eb", relief="flat",
           padx=16, pady=6, cursor="hand2",
           command=self._lancer_checking)
       self.btn_run.pack(side="left", padx=10)
       self.btn_excel = tk.Button(
           toolbar, text="📥  Exporter Excel",
           font=("Segoe UI", 10, "bold"), bg="#10b981", fg="white",
           activebackground="#059669", relief="flat",
           padx=16, pady=6, cursor="hand2",
           state="disabled", command=self._exporter_excel)
       self.btn_excel.pack(side="left", padx=5)
       self.lbl_statut = tk.Label(toolbar, text="Prêt",
                                   font=("Segoe UI", 10),
                                   bg="#e2e8f0", fg="#64748b")
       self.lbl_statut.pack(side="left", padx=15)
       # Onglets
       self.notebook = ttk.Notebook(self)
       self.notebook.pack(fill="both", expand=True, padx=10, pady=10)
       self.tab_global    = tk.Frame(self.notebook, bg="#f8fafc")
       self.tab_kpis      = tk.Frame(self.notebook, bg="#f8fafc")
       self.tab_dashboard = tk.Frame(self.notebook, bg="#f1f5f9")
       self.notebook.add(self.tab_global,    text="  Vue globale  ")
       self.notebook.add(self.tab_kpis,      text="  KPIs par jour  ")
       self.notebook.add(self.tab_dashboard, text="  📊 Dashboard  ")
       self._build_tab_global()
       self._build_tab_kpis()
       self._build_tab_dashboard()
       # Barre de progression
       self.progress = ttk.Progressbar(self, mode="indeterminate")
   def _build_tab_global(self):
       cols   = ("Datamart", "Statut", "Nb jours", "Dernière date",
                 "Freshness", "Jours manquants", "LOWS", "HIGHS",
                 "Doublons", "Vol. Anomalies", "Vol. Warnings")
       widths = [200, 120, 90, 120, 200, 130, 70, 70, 80, 110, 110]
       style = ttk.Style()
       style.theme_use("clam")
       style.configure("Treeview",
                        font=("Segoe UI", 10), rowheight=30,
                        background="#ffffff", fieldbackground="#ffffff")
       style.configure("Treeview.Heading",
                        font=("Segoe UI", 10, "bold"),
                        background="#1e293b", foreground="white", relief="flat")
       style.map("Treeview", background=[("selected", "#bfdbfe")])
       frame = tk.Frame(self.tab_global, bg="#f8fafc")
       frame.pack(fill="both", expand=True, padx=10, pady=10)
       self.tree_global = ttk.Treeview(frame, columns=cols, show="headings", height=18)
       for col, w in zip(cols, widths):
           self.tree_global.heading(col, text=col)
           self.tree_global.column(col, width=w, anchor="center")
       self.tree_global.tag_configure("ok",       background="#d1fae5", foreground="#065f46")
       self.tree_global.tag_configure("warning",  background="#fef3c7", foreground="#92400e")
       self.tree_global.tag_configure("anomalie", background="#fee2e2", foreground="#991b1b")
       self.tree_global.tag_configure("running",  background="#dbeafe", foreground="#1e40af")
       sb_y = ttk.Scrollbar(frame, orient="vertical",   command=self.tree_global.yview)
       sb_x = ttk.Scrollbar(frame, orient="horizontal", command=self.tree_global.xview)
       self.tree_global.configure(yscrollcommand=sb_y.set, xscrollcommand=sb_x.set)
       self.tree_global.grid(row=0, column=0, sticky="nsew")
       sb_y.grid(row=0, column=1, sticky="ns")
       sb_x.grid(row=1, column=0, sticky="ew")
       frame.grid_rowconfigure(0, weight=1)
       frame.grid_columnconfigure(0, weight=1)
       self.tree_global.bind("<<TreeviewSelect>>", self._on_select_datamart)
   def _build_tab_kpis(self):
       top = tk.Frame(self.tab_kpis, bg="#f8fafc")
       top.pack(fill="x", padx=10, pady=8)
       tk.Label(top, text="Datamart sélectionné :",
                font=("Segoe UI", 10), bg="#f8fafc", fg="#64748b").pack(side="left")
       self.lbl_selected = tk.Label(top,
                                     text="— cliquez sur un datamart dans Vue globale —",
                                     font=("Segoe UI", 10, "bold"),
                                     bg="#f8fafc", fg="#1e293b")
       self.lbl_selected.pack(side="left", padx=8)
       frame = tk.Frame(self.tab_kpis, bg="#f8fafc")
       frame.pack(fill="both", expand=True, padx=10, pady=(0, 10))
       kpi_cols = ["date_key"] + KPI_PRINCIPAUX
       self.tree_kpis = ttk.Treeview(frame, columns=kpi_cols, show="headings", height=18)
       for col, w in zip(kpi_cols, [110, 130, 130, 140, 150, 130]):
           self.tree_kpis.heading(col, text=col)
           self.tree_kpis.column(col, width=w, anchor="center")
       sb_y = ttk.Scrollbar(frame, orient="vertical",   command=self.tree_kpis.yview)
       sb_x = ttk.Scrollbar(frame, orient="horizontal", command=self.tree_kpis.xview)
       self.tree_kpis.configure(yscrollcommand=sb_y.set, xscrollcommand=sb_x.set)
       self.tree_kpis.grid(row=0, column=0, sticky="nsew")
       sb_y.grid(row=0, column=1, sticky="ns")
       sb_x.grid(row=1, column=0, sticky="ew")
       frame.grid_rowconfigure(0, weight=1)
       frame.grid_columnconfigure(0, weight=1)
   def _build_tab_dashboard(self):
       BG        = "#f1f5f9"
       container = tk.Frame(self.tab_dashboard, bg=BG)
       container.pack(fill="both", expand=True)
       self.dash_canvas = tk.Canvas(container, bg=BG, highlightthickness=0)
       scrollbar = ttk.Scrollbar(container, orient="vertical",
                                  command=self.dash_canvas.yview)
       self.dash_canvas.configure(yscrollcommand=scrollbar.set)
       scrollbar.pack(side="right", fill="y")
       self.dash_canvas.pack(side="left", fill="both", expand=True)
       self.dash_frame  = tk.Frame(self.dash_canvas, bg=BG)
       self.dash_window = self.dash_canvas.create_window(
           (0, 0), window=self.dash_frame, anchor="nw")
       self.dash_frame.bind("<Configure>",
           lambda e: self.dash_canvas.configure(
               scrollregion=self.dash_canvas.bbox("all")))
       self.dash_canvas.bind("<Configure>",
           lambda e: self.dash_canvas.itemconfig(self.dash_window, width=e.width))
       self.dash_canvas.bind_all("<MouseWheel>",
           lambda e: self.dash_canvas.yview_scroll(int(-1*(e.delta/120)), "units"))
       tk.Label(self.dash_frame,
                text="Lancez le checking pour afficher le dashboard",
                font=("Segoe UI", 12), bg=BG, fg="#94a3b8").pack(expand=True, pady=60)
   # ── Lancement du checking ────────────────────────────────
   def _lancer_checking(self):
       self.btn_run.config(state="disabled", text="⏳ En cours...")
       self.btn_excel.config(state="disabled")
       self.lbl_statut.config(text="Connexion et lecture des datamarts...")
       self.lbl_date.config(text=datetime.now().strftime("%Y-%m-%d %H:%M"))
       self.progress.pack(fill="x", padx=10, pady=2)
       self.progress.start(10)
       self.df_results = {}
       for item in self.tree_global.get_children():
           self.tree_global.delete(item)
       thread = threading.Thread(target=self._run_checks)
       thread.daemon = True
       thread.start()
   def _run_checks(self):
       from concurrent.futures import ThreadPoolExecutor, as_completed
       MAX_WORKERS = 5
       try:
           df_def    = get_datamarts(sql)
           total     = len(df_def)
           datamarts = df_def["datamart"].tolist()
           item_ids = {}
           for datamart in datamarts:
               item_id = self.tree_global.insert("", "end",
                   values=(datamart, "⏳ EN COURS...", "-", "-", "-", "-", "-", "-", "-", "-", "-"),
                   tags=("running",))
               item_ids[datamart] = item_id
           self.update_idletasks()
           compteur = [0]
           def check_et_mettre_a_jour(datamart):
               statut, details, df, df_vol, df_trend, df_4sem = run_datamart(sql, datamart)
               return datamart, statut, details, df, df_trend, df_4sem
           with ThreadPoolExecutor(max_workers=MAX_WORKERS) as executor:
               futures = {executor.submit(check_et_mettre_a_jour, dm): dm for dm in datamarts}
               for future in as_completed(futures):
                   datamart, statut, details, df, df_trend, df_4sem = future.result()
                   if df is not None:
                       self.df_results[datamart]  = df
                       self.df_trend[datamart]    = df_trend
                       self.df_4sem[datamart]     = df_4sem
                       self.all_details[datamart] = (statut, details)
                   tag = ("ok"      if "OK"      in statut and "WARNING" not in statut
                          else "warning"  if "WARNING"  in statut
                          else "anomalie")
                   self.tree_global.item(item_ids[datamart], values=(
                       datamart, statut,
                       details.get("Nb jours",        "-"),
                       details.get("Dernière date",   "-"),
                       details.get("Freshness",       "-"),
                       details.get("Jours manquants", "-"),
                       details.get("LOWS",            "-"),
                       details.get("HIGHS",           "-"),
                       details.get("Doublons",        "-"),
                       details.get("Volumétrie KO",   "-"),
                       details.get("Volumétrie WARN", "-"),
                   ), tags=(tag,))
                   compteur[0] += 1
                   self.lbl_statut.config(text=f"{compteur[0]}/{total} datamart(s) traité(s)")
                   self.update_idletasks()
           self.lbl_statut.config(text=f"✅ Terminé — {total} datamart(s) checkés")
           self.btn_excel.config(state="normal")
           self._refresh_dashboard()
           self._generer_json()
       except Exception as e:
           self.lbl_statut.config(text=f"❌ Erreur : {e}")
           messagebox.showerror("Erreur", str(e))
       finally:
           self.progress.stop()
           self.progress.pack_forget()
           self.btn_run.config(state="normal", text="🚀  Lancer le checking")
   # ── Sélection datamart → KPIs par jour ───────────────────
   def _on_select_datamart(self, event):
       selected = self.tree_global.selection()
       if not selected:
           return
       datamart = self.tree_global.item(selected[0])["values"][0]
       self.lbl_selected.config(text=datamart)
       for item in self.tree_kpis.get_children():
           self.tree_kpis.delete(item)
       if datamart not in self.df_results:
           return
       df         = self.df_results[datamart]
       kpis_dispo = [k for k in KPI_PRINCIPAUX if k in df.columns]
       cols       = ["date_key"] + kpis_dispo
       self.tree_kpis["columns"] = cols
       for col in cols:
           self.tree_kpis.heading(col, text=col)
           self.tree_kpis.column(col, width=140, anchor="center")
       means = {k: df[k].mean() for k in kpis_dispo}
       stds  = {k: df[k].std()  for k in kpis_dispo}
       for _, row in df.iterrows():
           vals     = [str(row["date_key"])]
           anomalie = False
           for k in kpis_dispo:
               val = row.get(k, None)
               if pd.notna(val):
                   vals.append(f"{val:,.2f}")
                   if stds[k] > 0 and abs(val - means[k]) > Z_THR * stds[k]:
                       anomalie = True
               else:
                   vals.append("-")
           self.tree_kpis.insert("", "end", values=vals,
                                  tags=("anomalie" if anomalie else "",))
       self.tree_kpis.tag_configure("anomalie", background="#fee2e2", foreground="#991b1b")
       self.notebook.select(self.tab_kpis)
   # ── Dashboard ────────────────────────────────────────────
   def _refresh_dashboard(self):
       for w in self.dash_frame.winfo_children():
           w.destroy()
       if not self.all_details:
           return
       total   = len(self.all_details)
       nb_ok   = sum(1 for s, _ in self.all_details.values() if "OK" in s and "WARNING" not in s)
       nb_warn = sum(1 for s, _ in self.all_details.values() if "WARNING"  in s)
       nb_fail = sum(1 for s, _ in self.all_details.values() if "ANOMALIE" in s)
       # Résumé global : total critiques et warnings sur tous les datamarts
       total_crit = sum(calcul_resume(d)["nb_crit"] for _, d in self.all_details.values())
       total_warn = sum(calcul_resume(d)["nb_warn"] for _, d in self.all_details.values())
       total_ok   = sum(calcul_resume(d)["nb_ok"]   for _, d in self.all_details.values())
       BG      = "#f1f5f9"
       CARD_BG = "#ffffff"
       OK_BG   = "#d1fae5"; OK_FG   = "#065f46"
       WARN_BG = "#fef3c7"; WARN_FG = "#92400e"
       FAIL_BG = "#fee2e2"; FAIL_FG = "#991b1b"
       # ── Section 1 : KPI Cards ─────────────────────────────
       cards_frame = tk.Frame(self.dash_frame, bg=BG, pady=12)
       cards_frame.pack(fill="x", padx=20)
       def make_card(parent, title, value, subtitle, bg, fg):
           card = tk.Frame(parent, bg=CARD_BG, bd=0,
                           highlightbackground="#e2e8f0", highlightthickness=1)
           card.pack(side="left", padx=8, pady=4, ipadx=20, ipady=12, fill="y")
           tk.Label(card, text=title,    font=("Segoe UI", 9),        bg=CARD_BG, fg="#64748b").pack(anchor="w", padx=10)
           tk.Label(card, text=value,    font=("Segoe UI", 26, "bold"), bg=bg, fg=fg).pack(fill="x", padx=10, pady=4)
           tk.Label(card, text=subtitle, font=("Segoe UI", 9),        bg=CARD_BG, fg="#94a3b8").pack(anchor="w", padx=10)
       make_card(cards_frame, "CHECKS FAILED",      str(nb_fail),      f"sur {total} datamart(s)", FAIL_BG, FAIL_FG)
       make_card(cards_frame, "CHECKS WARNED",      str(nb_warn),      f"sur {total} datamart(s)", WARN_BG, WARN_FG)
       make_card(cards_frame, "CHECKS PASSED",      str(nb_ok),        f"sur {total} datamart(s)", OK_BG,   OK_FG)
       make_card(cards_frame, "❌ PROBLÈMES CRIT.", str(total_crit),   "checks critiques détectés", FAIL_BG, FAIL_FG)
       make_card(cards_frame, "⚠️ AVERTISSEMENTS", str(total_warn),   "checks en warning",         WARN_BG, WARN_FG)
       # ── Section 2 : Barres par datamart ──────────────────
       try:
           section2 = tk.Frame(self.dash_frame, bg=BG)
           section2.pack(fill="x", padx=20, pady=(0, 8))
           tk.Label(section2, text="All Checks", font=("Segoe UI", 11, "bold"),
                    bg=BG, fg="#1e293b").pack(anchor="w")
           canvas_h = 160
           canvas   = tk.Canvas(section2, bg=CARD_BG, height=canvas_h,
                                highlightbackground="#e2e8f0", highlightthickness=1)
           canvas.pack(fill="x", pady=4)
           dms   = list(self.all_details.keys())
           n     = len(dms)
           pad_l, pad_r, pad_t, pad_b = 10, 10, 20, 30
           def draw_bars(event=None):
               canvas.delete("all")
               w          = canvas.winfo_width()
               h          = canvas_h
               bar_area_w = w - pad_l - pad_r
               bar_w      = max(8, bar_area_w // max(n, 1) - 4)
               for i, dm in enumerate(dms):
                   statut, det = self.all_details[dm]
                   r           = calcul_resume(det)
                   # Hauteur = proportion de checks OK
                   total_checks = r["nb_crit"] + r["nb_warn"] + r["nb_ok"]
                   pct_ok       = r["nb_ok"] / total_checks if total_checks > 0 else 0
                   total_h      = h - pad_t - pad_b
                   bar_h        = max(4, int(total_h * pct_ok))
                   x1 = pad_l + i * (bar_w + 4)
                   x2 = x1 + bar_w
                   y2 = h - pad_b
                   y1 = y2 - bar_h
                   color = ("#ef4444" if "ANOMALIE" in statut
                            else "#f59e0b" if "WARNING" in statut
                            else "#10b981")
                   canvas.create_rectangle(x1, y1, x2, y2, fill=color, outline="", width=0)
                   if bar_w >= 20:
                       canvas.create_text(x1 + bar_w//2, h - pad_b + 12,
                                          text=dm[:8], font=("Segoe UI", 7), fill="#64748b")
               canvas.create_line(pad_l, h - pad_b, w - pad_r, h - pad_b,
                                  fill="#e2e8f0", width=1)
               for ci, (label, color) in enumerate([("PASS","#10b981"),
                                                     ("WARN","#f59e0b"),
                                                     ("FAIL","#ef4444")]):
                   lx = w - 160 + ci * 52
                   canvas.create_rectangle(lx, 6, lx+12, 18, fill=color, outline="")
                   canvas.create_text(lx + 16, 12, text=label,
                                      font=("Segoe UI", 8), anchor="w", fill="#475569")
           canvas.bind("<Configure>", draw_bars)
           canvas.after(100, draw_bars)
       except Exception:
           pass
       # ── Section 3 : Calendrier des incidents ─────────────
       import csv as csv_mod
       from datetime import timedelta
       section3 = tk.Frame(self.dash_frame, bg=BG)
       section3.pack(fill="x", padx=20, pady=(0, 8))
       tk.Label(section3, text="Calendrier des incidents",
                font=("Segoe UI", 11, "bold"), bg=BG, fg="#1e293b").pack(anchor="w")
       cal_outer = tk.Frame(section3, bg=CARD_BG,
                            highlightbackground="#e2e8f0", highlightthickness=1)
       cal_outer.pack(fill="x", pady=4, ipadx=10, ipady=8)
       incidents = {}
       if os.path.exists(HISTORIQUE_FILE):
           with open(HISTORIQUE_FILE, newline="", encoding="utf-8") as f:
               reader = csv_mod.DictReader(f)
               for row in reader:
                   date_str = row.get("date_run", "")[:10]
                   statut_h = row.get("statut", "")
                   existing = incidents.get(date_str, "✅ OK")
                   if "ANOMALIE" in statut_h:
                       incidents[date_str] = "❌ ANOMALIE"
                   elif "WARNING" in statut_h and "ANOMALIE" not in existing:
                       incidents[date_str] = "⚠️ WARNING"
                   else:
                       incidents[date_str] = existing
       today        = datetime.today().date()
       days         = [(today - timedelta(days=i)) for i in range(34, -1, -1)]
       days_by_week = [days[i:i+7] for i in range(0, 35, 7)]
       for di, dn in enumerate(["L", "M", "M", "J", "V", "S", "D"]):
           tk.Label(cal_outer, text=dn, font=("Segoe UI", 8, "bold"),
                    bg=CARD_BG, fg="#94a3b8", width=3).grid(
               row=0, column=di+1, padx=2, pady=(4, 2))
       for wi, week in enumerate(days_by_week):
           tk.Label(cal_outer, text=week[0].strftime("%d/%m"),
                    font=("Segoe UI", 7), bg=CARD_BG, fg="#94a3b8", width=5
                    ).grid(row=wi+1, column=0, padx=(8, 4), pady=2)
           for di, day in enumerate(week):
               ds   = str(day)
               st   = incidents.get(ds, None)
               bg_c = ("#ef4444" if st and "ANOMALIE" in st
                       else "#f59e0b" if st and "WARNING" in st
                       else "#10b981" if st
                       else "#e2e8f0")
               cell = tk.Label(cal_outer, text="", bg=bg_c, width=3, height=1,
                               relief="flat", cursor="hand2")
               cell.grid(row=wi+1, column=di+1, padx=2, pady=2, ipadx=4, ipady=4)
               cell.bind("<Enter>", lambda e: e.widget.config(relief="solid"))
               cell.bind("<Leave>", lambda e: e.widget.config(relief="flat"))
       leg_frame = tk.Frame(cal_outer, bg=CARD_BG)
       leg_frame.grid(row=6, column=0, columnspan=8, pady=(6, 4), padx=8, sticky="w")
       for label, color in [("OK","#10b981"), ("WARN","#f59e0b"),
                             ("FAIL","#ef4444"), ("Aucune donnée","#e2e8f0")]:
           tk.Frame(leg_frame, bg=color, width=12, height=12).pack(side="left", padx=(0, 3))
           tk.Label(leg_frame, text=label, font=("Segoe UI", 8),
                    bg=CARD_BG, fg="#64748b").pack(side="left", padx=(0, 10))
       # ── Section 4 : Datamarts à surveiller ───────────────
       section4 = tk.Frame(self.dash_frame, bg=BG)
       section4.pack(fill="x", padx=20, pady=(0, 12))
       tk.Label(section4, text="Datamarts à surveiller",
                font=("Segoe UI", 11, "bold"), bg=BG, fg="#1e293b").pack(anchor="w")
       list_frame = tk.Frame(section4, bg=CARD_BG,
                             highlightbackground="#e2e8f0", highlightthickness=1)
       list_frame.pack(fill="x", pady=4)
       for ci, (col, w) in enumerate([("Datamart", 30), ("Statut", 15),
                                       ("❌ Crit.", 10), ("⚠️ Warn.", 10),
                                       ("✅ OK", 8), ("Freshness", 35)]):
           tk.Label(list_frame, text=col, font=("Segoe UI", 9, "bold"),
                    bg="#1e293b", fg="white", width=w, anchor="w",
                    padx=8, pady=6).grid(row=0, column=ci, sticky="ew", padx=1)
       # Trier par nb critiques décroissant (pires en premier)
       sorted_dms = sorted(self.all_details.items(),
                           key=lambda x: calcul_resume(x[1][1])["nb_crit"], reverse=True)
       for ri, (dm, (st, det)) in enumerate(sorted_dms, start=1):
           r      = calcul_resume(det)
           row_bg = ("#fff1f2" if "ANOMALIE" in st
                     else "#fffbeb" if "WARNING" in st
                     else "#f0fdf4")
           tk.Label(list_frame, text=dm, font=("Segoe UI", 9, "bold"),
                    bg=row_bg, fg="#1e293b", anchor="w", padx=8, pady=5,
                    width=30).grid(row=ri, column=0, sticky="ew", padx=1, pady=1)
           tk.Label(list_frame, text=st, font=("Segoe UI", 9),
                    bg=row_bg, fg="#1e293b", anchor="w", padx=8,
                    width=15).grid(row=ri, column=1, sticky="ew", padx=1)
           tk.Label(list_frame, text=str(r["nb_crit"]), font=("Segoe UI", 9, "bold"),
                    bg="#fee2e2" if r["nb_crit"] > 0 else row_bg,
                    fg="#991b1b" if r["nb_crit"] > 0 else "#1e293b",
                    anchor="center", padx=8, width=10
                    ).grid(row=ri, column=2, sticky="ew", padx=1)
           tk.Label(list_frame, text=str(r["nb_warn"]), font=("Segoe UI", 9, "bold"),
                    bg="#fef3c7" if r["nb_warn"] > 0 else row_bg,
                    fg="#92400e" if r["nb_warn"] > 0 else "#1e293b",
                    anchor="center", padx=8, width=10
                    ).grid(row=ri, column=3, sticky="ew", padx=1)
           tk.Label(list_frame, text=str(r["nb_ok"]), font=("Segoe UI", 9),
                    bg=row_bg, fg="#065f46", anchor="center", padx=8,
                    width=8).grid(row=ri, column=4, sticky="ew", padx=1)
           tk.Label(list_frame, text=det.get("Freshness", "-"), font=("Segoe UI", 9),
                    bg=row_bg, fg="#475569", anchor="w", padx=8,
                    width=35).grid(row=ri, column=5, sticky="ew", padx=1)
   # ── Génération JSON ──────────────────────────────────────
   def _generer_json(self):
       try:
           all_results = {
               dm: (st, det, self.df_results.get(dm), None, self.df_trend.get(dm), self.df_4sem.get(dm))
               for dm, (st, det) in self.all_details.items()
           }
           filename = generer_json(all_results, output_dir=".")
           print(f"✅ JSON généré : {filename}")
       except Exception as e:
           print(f"❌ Erreur génération JSON : {e}")
   # ── Export Excel ─────────────────────────────────────────
   def _exporter_excel(self):
       selected = self.tree_global.selection()
       if not selected:
           messagebox.showwarning("Attention", "Sélectionnez un datamart dans le tableau.")
           return
       datamart = self.tree_global.item(selected[0])["values"][0]
       if datamart not in self.df_results:
           messagebox.showwarning("Attention", "Aucune donnée disponible pour ce datamart.")
           return
       df     = self.df_results[datamart]
       statut = self.tree_global.item(selected[0])["values"][1]
       stored = self.all_details.get(datamart, (statut, {}))
       details = stored[1]
       df_4s   = self.df_4sem.get(datamart, None)
       try:
           filename = generer_excel(datamart, df, details, statut, df_4sem=df_4s)
           messagebox.showinfo("✅ Export réussi", f"Rapport généré :\n{filename}")
       except Exception as e:
           messagebox.showerror("Erreur", str(e))

# ============================================================
if __name__ == "__main__":
   app = App()
   app.mainloop()