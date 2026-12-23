# Configuration Firebase — Application SaaS « Vitals »

Ce guide décrit pas à pas la configuration complète de **Firebase Authentication**, **Cloud Firestore** (avec hébergement des données en **Suisse — `europe-west6` Zurich** pour la conformité LPD), des **règles de sécurité** et de **Firebase Hosting**.

---

## 1. Prérequis

- Node.js `>= 20.x` et `npm` installés
- Un compte Google pour accéder à la [Console Firebase](https://console.firebase.google.com/)
- Installation globale (ou via `npx`) de la CLI Firebase :

```bash
npm install -g firebase-tools
firebase login
```

---

## 2. Création du projet Firebase

1. Rendez-vous sur [https://console.firebase.google.com/](https://console.firebase.google.com/).
2. Cliquez sur **Ajouter un projet** et nommez-le par exemple `vitals-suivi-vaud`.
3. Vous pouvez désactiver Google Analytics pour limiter la collecte de métadonnées sur une application de suivi de santé familial.
4. Une fois le projet créé, cliquez sur l'icône **Web (`</>`)** pour enregistrer une application Web nommée `Vitals Web`.
5. Conservez les paramètres `firebaseConfig` affichés à l'écran (ils iront dans le fichier `.env`).

---

## 3. Activer Firebase Authentication (E-mail + Mot de passe)

1. Dans le menu latéral de la console Firebase, ouvrez **Création > Authentication**.
2. Cliquez sur **Commencer**.
3. Dans l'onglet **Sign-in method** (Méthode de connexion), sélectionnez **Adresse e-mail/Mot de passe**.
4. Activez l'option **Adresse e-mail/Mot de passe** (laissez le lien magique sans mot de passe désactivé) puis cliquez sur **Enregistrer**.
5. *(Recommandé)* Dans **Authentication > Settings > Authorized domains**, assurez-vous que seuls `localhost` et votre domaine Firebase Hosting (`*.web.app`, `*.firebaseapp.com` ou votre domaine `.ch` personnalisé) sont autorisés.

---

## 4. Créer la base Cloud Firestore (Région Suisse — Zurich)

1. Ouvrez **Création > Firestore Database** puis cliquez sur **Créer une base de données**.
2. Choisissez l'emplacement **`europe-west6` (Zurich, Suisse)** afin que les données de santé restent hébergées sur le territoire suisse.
3. Sélectionnez **Démarrer en mode production**, puis validez.

### Structure des collections utilisées par Vitals

Toutes les données sont strictement cloisonnées sous l'identifiant `uid` de l'utilisateur authentifié :

```text
users/{uid}/
├── settings/
│   └── patientProfile           # Document unique : profil patiente & seuils personnalisés
├── bloodPressureEntries/
│   └── {entryId}                # Mesures de Pression artérielle (& BPM legacy optionnel)
├── vitalEntries/
│   └── {entryId}                # Mesures de Glycémie, SpO2, Température et Poids
└── heart_rate/
    └── {entryId}                # Série temporelle unifiée des BPM (Tensiomètre, Oxymètre, Manuel)
```

---

## 5. Configurer les variables d'environnement (`.env`)

À la racine du dossier `D:\Takk\App\Vitals`, copiez le fichier `.env.example` vers `.env` :

```powershell
Copy-Item .env.example .env
```

Remplissez ensuite vos clés dans `.env` (ne commitez **jamais** `.env` dans Git) :

```env
VITE_FIREBASE_API_KEY=AIzaSy...
VITE_FIREBASE_AUTH_DOMAIN=vitals-suivi-vaud.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=vitals-suivi-vaud
VITE_FIREBASE_STORAGE_BUCKET=vitals-suivi-vaud.firebasestorage.app
VITE_FIREBASE_MESSAGING_SENDER_ID=123456789012
VITE_FIREBASE_APP_ID=1:123456789012:web:abcdef123456

# Optionnel : Clé API Google Gemini pour enrichir les explications cliniques
# Si vide, Vitals fonctionne intégralement grâce à son moteur déterministe embarqué.
VITE_GEMINI_API_KEY=AIzaSy...
VITE_GEMINI_MODEL=gemini-2.5-flash
```

> **Note :** Si `.env` n'est pas encore renseigné, Vitals démarre automatiquement en **Mode local (`localStorage`)** avec un bouton d'ouverture du dossier de démonstration pour vous permettre de tester l'interface hors-ligne sans erreur.

---

## 6. Lier le projet local et déployer les règles Firestore

Associez le répertoire `D:\Takk\App\Vitals` à votre projet Firebase :

```bash
firebase use --add
```

Sélectionnez votre projet (`vitals-suivi-vaud`) et donnez-lui l'alias `default`.

Déployez les règles de sécurité strictes définies dans `firestore.rules` :

```bash
firebase deploy --only firestore:rules
```

Ces règles garantissent que :
- Seul l'utilisateur authentifié propriétaire (`request.auth.uid == userId`) peut lire ou écrire ses documents.
- Les plages numériques et types (`systolic`, `diastolic`, `heartRate`, `glucoseUnit`, `status`) sont validés côté serveur.

---

## 7. Build de production & Déploiement Firebase Hosting

1. Compilez l'application en mode production :

```bash
npm run build
```

2. Prévisualisez localement si souhaité :

```bash
firebase emulators:start --only hosting
# ou
npm run preview
```

3. Déployez sur Firebase Hosting :

```bash
firebase deploy --only hosting
```

L'URL sécurisée HTTPS (`https://vitals-suivi-vaud.web.app`) est immédiatement prête à être ouverte sur smartphone, tablette et ordinateur.

---

## 8. Empaquetage Mobile Natif avec Capacitor (Optionnel)

Le projet est préconfiguré avec `@capacitor/core` et `@capacitor/cli` (`capacitor.config.ts`, `appId: ch.vitals.app`) :

```bash
npm run build
npx cap add android
npx cap add ios
npx cap sync
```
