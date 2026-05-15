# ============================================================
# SCHEDULER — Run automatique à 08h et 14h
# Lancer avec : py scheduler.py
# ============================================================
import requests
import logging
from datetime import datetime, timedelta
try:
   from apscheduler.schedulers.blocking import BlockingScheduler
   from apscheduler.triggers.cron       import CronTrigger
except ImportError:
   print("APScheduler non installé. Lance : py -m pip install apscheduler")
   exit(1)
logging.basicConfig(
   level    = logging.INFO,
   format   = "%(asctime)s [%(levelname)s] %(message)s",
   handlers = [
       logging.FileHandler("scheduler.log", encoding="utf-8"),
       logging.StreamHandler()
   ]
)
BACKEND_URL = "http://localhost:8000"
NB_JOURS    = 30  # Période par défaut
def lancer_checking():
   now       = datetime.now()
   date_fin  = now.strftime("%Y-%m-%d")
   date_debut = (now - timedelta(days=NB_JOURS)).strftime("%Y-%m-%d")
   logging.info(f"Lancement automatique — période : {date_debut} → {date_fin}")
   try:
       res = requests.post(
           f"{BACKEND_URL}/api/checking/lancer",
           params={"date_debut": date_debut, "date_fin": date_fin},
           timeout=10
       )
       if res.status_code == 200:
           logging.info(f"Checking lancé : {res.json().get('message')}")
       else:
           logging.error(f"Erreur {res.status_code} : {res.text}")
   except Exception as e:
       logging.error(f"Impossible de contacter le backend : {e}")
scheduler = BlockingScheduler(timezone="Africa/Porto-Novo")
scheduler.add_job(lancer_checking, CronTrigger(hour=8,  minute=0), id="checking_08h")
scheduler.add_job(lancer_checking, CronTrigger(hour=14, minute=0), id="checking_14h")
if __name__ == "__main__":
   logging.info("=" * 50)
   logging.info("Scheduler DQ Platform démarré")
   logging.info("Runs prévus : 08h00 et 14h00 (Africa/Porto-Novo)")
   logging.info("Appuyez sur Ctrl+C pour arrêter.")
   logging.info("=" * 50)
   try:
       scheduler.start()
   except KeyboardInterrupt:
       logging.info("Scheduler arrêté proprement.")