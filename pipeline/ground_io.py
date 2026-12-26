"""Ecriture atomique : une page qui charge pendant la generation lit l'ancien fichier ou le nouveau, jamais un fichier tronque."""
import os
def atomic(path, write):
    """write(tmp) produit le fichier temporaire (meme extension, meme dossier), renomme ensuite d'un coup"""
    d, n = os.path.split(path); t = os.path.join(d, f'.tmp{os.getpid()}_{n}')
    try: write(t); os.replace(t, path)
    finally:
        if os.path.exists(t): os.remove(t)
def put(path, data):
    def w(t):
        with open(t, 'wb') as f: f.write(data)
    atomic(path, w)
