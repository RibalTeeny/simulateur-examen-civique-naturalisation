# -*- coding: utf-8 -*-
"""Petit serveur local pour réviser l'examen civique (CSP).

Sert le contenu du dossier `docs/` (le même qui peut être publié tel quel
sur GitHub Pages). Cela évite les problèmes de fetch en file:// et garantit
que la version locale et la version en ligne sont strictement identiques.

Lancement :
    .venv\\Scripts\\python.exe app.py
puis ouvrir http://127.0.0.1:5000
"""
import os

from flask import Flask, send_from_directory

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
SITE_DIR = os.path.join(BASE_DIR, "docs")

app = Flask(__name__, static_folder=SITE_DIR, static_url_path="")


@app.route("/")
def index():
    return send_from_directory(SITE_DIR, "index.html")


if __name__ == "__main__":
    app.run(debug=True, host="127.0.0.1", port=5000)
