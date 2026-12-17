# Configuration Git & Workflow — Projet « Vitals »

Ce guide explique comment initialiser proprement le dépôt Git dans `D:\Takk\App\Vitals`, protéger les clés sensibles et structurer le workflow de développement et de déploiement.

---

## 1. Initialisation du dépôt Git

Ouvrez un terminal PowerShell dans `D:\Takk\App\Vitals` :

```powershell
cd D:\Takk\App\Vitals
git init -b main
```

Vérifiez votre identité Git locale si nécessaire :

```powershell
git config user.name "Votre Nom"
git config user.email "votre.email@exemple.ch"
```

---

## 2. Vérification de la sécurité (`.gitignore`)

Avant le premier commit, assurez-vous qu'aucun fichier contenant des secrets n'est suivi par Git :

```powershell
git status
```

Le fichier `.gitignore` à la racine exclut déjà automatiquement :
- `.env` et toutes ses variantes (`.env.local`, `.env.production.local`, etc.)
- `node_modules/` et `dist/`
- `.firebase/` et les journaux de débogage
- `android/` et `ios/` (générés à la demande par Capacitor)

> **Règle d'or :** Seul `.env.example` (sans valeurs secrètes) doit être versionné dans Git.

---

## 3. Premier commit propre

```powershell
git add .
git commit -m "feat: initialisation complète de l'application SaaS Vitals"
```

---

## 4. Connexion à un dépôt distant (GitHub / GitLab)

1. Créez un dépôt **privé** nommé `vitals` sur GitHub ou GitLab (sans cocher l'ajout automatique de `README` ou `.gitignore`).
2. Liez le dépôt distant et poussez la branche `main` :

```powershell
git remote add origin https://github.com/<votre-organisation>/vitals.git
git push -u origin main
```

---

## 5. Workflow de développement recommandé

### Branches
- `main` : branche stable correspondant à la version déployée sur Firebase Hosting.
- `feat/<nom-fonctionnalite>` : ajout d'une nouvelle fonctionnalité (ex. `feat/rappel-prise-matin`).
- `fix/<nom-correctif>` : correction d'un bug ou ajustement d'affichage (ex. `fix/marge-pdf-safari`).

### Cycle de travail type

```powershell
# 1. Créer une branche dédiée
git checkout -b feat/nouvelle-amelioration

# 2. Vérifier les tests unitaires et la compilation TypeScript stricte avant tout commit
npm test
npm run build

# 3. Commiter avec un message clair (Conventional Commits)
git add .
git commit -m "feat(stats): ajout d'un repère visuel sur la courbe de poids"

# 4. Pousser la branche et fusionner vers main après revue
git push -u origin feat/nouvelle-amelioration
```

### Conventions de messages de commit
- `feat:` nouvelle fonctionnalité
- `fix:` correction d'anomalie
- `docs:` mise à jour de la documentation (`docs/`)
- `refactor:` amélioration interne du code sans changement fonctionnel
- `test:` ajout ou mise à jour des tests unitaires Vitest
- `chore:` maintenance des dépendances ou outils de build

---

## 6. Vérification automatique avant déploiement

Avant chaque `firebase deploy`, exécutez systématiquement :

```powershell
npm test
npm run build
firebase deploy
```
