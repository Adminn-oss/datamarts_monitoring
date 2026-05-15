"""
Fichier de configuration de la connexion Presto/Hive.
Modifier uniquement ce fichier en cas de changement de connexion.
"""
import urllib3
from sqlalchemy import create_engine
import pandas as pd
urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)
# ── Paramètres de connexion ──────────────────────────────────
HOST     = "lnx-eva-master01.mtn.bj"
PORT     = 8443
USER     = "itbireport_svc"
CATALOG  = "hive"
SCHEMA   = "feeds"
PROTOCOL = "https"
CONNECTION_URL = (
    f"presto://{USER}@{HOST}:{PORT}/{CATALOG}/{SCHEMA}?protocol={PROTOCOL}"
)
# ── Création du moteur SQLAlchemy ────────────────────────────
def get_engine():
    """Retourne un engine SQLAlchemy connecté à Presto."""
    return create_engine(
        CONNECTION_URL,
        connect_args={"requests_kwargs": {"verify": False}}
    )

def sql(query, engine=None):
    """Exécute une requête SQL et retourne un DataFrame pandas."""
    if engine is None:
        engine = get_engine()
    return pd.read_sql(query, engine)

# ── Test de connexion ────────────────────────────────────────
if __name__ == "__main__":
    print("Test de connexion...")
    try:
        engine = get_engine()
        df = sql("SELECT 1 AS test", engine)
        print("✅ Connexion réussie !")
    except Exception as e:
        print(f"❌ Erreur de connexion : {e}")