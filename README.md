# 🎙️ Voix Narrative — PWA Text-to-Speech gratuite (edge-tts)

Application web installable (PWA) optimisée iPhone : tu colles un texte, tu choisis une voix
(français / anglais, multilingues), tu règles vitesse et tonalité, tu obtiens un MP3 que tu peux
écouter, partager ou enregistrer dans Fichiers. Aucune clé API, aucun compte.

## Arborescence

```
main.py            # backend FastAPI (/, /manifest.json, /sw.js, /tts, icônes, /healthz)
static/index.html  # interface mobile-first
static/sw.js       # Service Worker
requirements.txt
render.yaml
README.md
```

## Tester en local (optionnel)

```bash
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload
# ouvrir http://127.0.0.1:8000
```

## 1) Mettre le dépôt sur GitHub (sans ligne de commande)

1. Crée un compte sur https://github.com puis **New repository** (ex. `tts-narratif`, public ou privé).
2. Clique **uploading an existing file**, puis glisse **le contenu du zip décompressé** :
   `main.py`, `requirements.txt`, `render.yaml`, `README.md`, `.gitignore` **et le dossier `static/`**.
   ⚠️ Ces fichiers doivent être **à la racine** du dépôt (pas dans un sous-dossier).
3. **Commit changes**.

Avec Git en ligne de commande :

```bash
git init && git add . && git commit -m "TTS PWA"
git branch -M main
git remote add origin https://github.com/TON-PSEUDO/tts-narratif.git
git push -u origin main
```

## 2) Déployer gratuitement sur Render (sans carte bancaire)

1. Va sur https://render.com → **Get Started** → connecte-toi avec GitHub.
2. **New +** → **Blueprint** → choisis ton dépôt : Render lit `render.yaml` et crée le service gratuit.
   (Alternative : **New + → Web Service**, runtime Python, plan **Free**,
   Build `pip install -r requirements.txt`, Start `uvicorn main:app --host 0.0.0.0 --port $PORT`.)
3. Attends la fin du déploiement (2–4 min). Ton URL ressemble à `https://tts-narratif.onrender.com`.

Bon à savoir : sur le plan gratuit, le service s'endort après ~15 min d'inactivité ; le premier
chargement suivant peut prendre 30–60 s.

## 3) Installer sur l'écran d'accueil de l'iPhone

1. Ouvre l'URL Render dans **Safari** (obligatoire pour installer une PWA sur iOS).
2. Touche **Partager** (carré avec flèche) → **Sur l'écran d'accueil** → **Ajouter**.
3. Lance l'app depuis l'icône : elle s'ouvre en plein écran (mode standalone).

Enregistrer un MP3 : après génération, touche **Partager / Enregistrer le MP3** → **Enregistrer dans Fichiers**
(ou envoie-le via Messages, WhatsApp, AirDrop…).

## Dépannage

- **« Échec de la synthèse vocale » / erreur 403** : `edge-tts` utilise le service vocal de Microsoft Edge de façon non officielle.
  Il peut parfois bloquer certaines IP de serveurs ou changer son protocole. Réessaie, puis redéploie
  avec la dernière version (**Manual Deploy → Clear build cache & deploy**) pour récupérer un `edge-tts` à jour.
- **Pas de lecture automatique** : iOS l'interdit parfois ; appuie sur ▶ dans le lecteur.
- **Texte long** : limite de 30 000 caractères par génération (modifiable via `MAX_CHARS` dans `main.py` et `maxlength` dans `static/index.html`).
- **Mise à jour de la PWA** : incrémente `CACHE` dans `static/sw.js` (ex. `v2`) après une modification de l'interface.
