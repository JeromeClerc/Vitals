# RÔLE & MISSION
Agis en tant qu'Architecte Logiciel Senior Full-Stack & Mobile (React, TypeScript, Firebase, Capacitor, GenAI).
Initialise et développe de zéro une application SaaS modulaire, sécurisée et multiplateforme nommée **"Family Assist - Assistant IA pour la famille"** dans le répertoire courant : `D:\Takk\App\FamilyAssist`.

- **Langue de l'interface et de la documentation :** Français (localisation Suisse romande : dates `DD.MM.YYYY`, heures `24h`, devise `CHF`, placeholders suisses ex. `Rue du Lac 12, 1426 Concise`, `+41 79 123 45 67`).
- **Plateformes cibles :** Web Responsive (Desktop toutes tailles, Tablette) et Mobile natif iOS/Android via Capacitor.
- **Exigences d'ingénierie :** Code propre, modulaire, typé strictement (`TypeScript strict`), testable, documenté (JSDoc sur les services critiques), performant et prêt à être compilé et déployé sans erreur.

---

# STACK TECHNIQUE & ARCHITECTURE

1. **Frontend :**
   - React 19+ avec Vite
   - TypeScript (`strict: true`)
   - Tailwind CSS (avec gestion native du mode sombre via classe `dark` et thème clair lumineux/gai)
   - `lucide-react` pour l'iconographie
2. **Backend & Base de données (Firebase v10+ modular SDK) :**
   - **Firebase Authentication :** Connexion par e-mail et mot de passe.
   - **Cloud Firestore :** Base de données temps réel multi-tenant isolée par `familyId`.
   - **Firebase Cloud Functions (Node.js / TypeScript) :**
     - Envoi d'e-mails d'invitation avec token sécurisé.
     - Orchestration des rappels planifiés (Cron / Cloud Tasks) et envoi des notifications push sur mobile via **Firebase Cloud Messaging (FCM)** associé au profil utilisateur.
   - **Firebase Hosting :** Hébergement de l'application web.
   - **Connexion Multi-projet Firebase (Lecture seule) :** Configurer une seconde instance Firebase (`src/config/firebaseAtHome.ts`) connectée au projet externe **"At Home"** (même compte Firebase) pour lire en temps réel les jours validés de garde alternée à Concise, en **lecture seule stricte** (aucune écriture possible depuis Family Assist).
3. **Mobile & Hardware Natif (Capacitor 6+) :**
   - `@capacitor/geolocation` : Suivi de position pour déclencher des rappels de courses à proximité des magasins.
   - `@capacitor/push-notifications` & `@capacitor/local-notifications` : Réception et affichage des alertes.
   - `@capacitor/haptics` & `@capacitor/app` : Retours haptiques et cycle de vie mobile.
   - Créer une couche d'abstraction (`src/services/native/`) qui détecte la plateforme (`Capacitor.isNativePlatform()`) et bascule automatiquement sur les API Web standard (Web Geolocation, Web Notifications) lors d'une utilisation sur navigateur desktop/tablette.
4. **Intelligence Artificielle (Gemini API - `@google/genai`) :**
   - Utilisation de **Gemini 2.5 Pro / Flash** avec **Function Calling (Tools)** et **Google Search / Maps Grounding** pour rechercher les coordonnées réelles en Suisse (médecins, garages, magasins) et estimer les temps de trajet.
   - **Mémoire sémantique persistante :** Collection Firestore `families/{familyId}/aiMemory` permettant à l'agent IA d'apprendre et de retenir les correspondances (ex: `"médecin"` / `"docteur"` $\rightarrow$ Dr Schlaefli, `"ophtalmo"` $\rightarrow$ Dr Shaeffer, adresse du domicile de référence à Concise, préférences de magasins).

---

# ARCHITECTURE DES DOSSIERS EXIGÉE

Respecte scrupuleusement cette arborescence modulaire orientée fonctionnalités (*Feature-based Architecture*) afin de pouvoir ajouter de nouveaux modules ultérieurement sans modifier le cœur du SaaS :

```text
D:\Takk\App\FamilyAssist\
├── docs/
│   ├── 01-FIREBASE-SETUP.md       # Guide détaillé pas-à-pas (Projet, Auth, Firestore Rules, Functions, FCM, Multi-projet At Home)
│   ├── 02-CAPACITOR-SETUP.md      # Guide complet iOS/Android, permissions natives GPS/Push, build et déploiement mobile
│   └── 03-GIT-WORKFLOW.md         # Guide configuration Git, .gitignore, branches et bonnes pratiques de versioning
├── functions/                     # Firebase Cloud Functions (TypeScript)
│   ├── src/
│   │   ├── index.ts               # Point d'entrée (Invitations email, Cron rappels, Envoi FCM)
│   │   └── notifications.ts       # Logique de calcul et dispatch des notifications push
│   ├── package.json
│   └── tsconfig.json
├── src/
│   ├── components/
│   │   ├── layout/
│   │   │   ├── AppShell.tsx       # Structure globale (Header haut, Viewport central, PromptBar bas)
│   │   │   ├── Header.tsx         # Navigation des modules, switch thème, menu utilisateur, paramètres, déconnexion
│   │   │   └── PromptBar.tsx      # Zone de prompt IA fixe en bas avec historique rapide et saisie vocale
│   │   └── ui/                    # Composants génériques réutilisables (Modal, Drawer, Toast, SwipeContainer, Badge)
│   ├── config/
│   │   ├── firebase.ts            # Initialisation Firebase principale (Family Assist)
│   │   └── firebaseAtHome.ts      # Initialisation secondaire lecture seule (Projet "At Home")
│   ├── core/
│   │   ├── auth/                  # AuthContext, ProtectedRoute, Login/Register, AcceptInvitePage
│   │   ├── ai/                    # Moteur Gemini, Tools (Function Calling), gestionnaire de mémoire IA
│   │   └── moduleRegistry.ts      # Registre dynamique des modules (architecture plug-and-play)
│   ├── modules/
│   │   ├── agenda/                # Module Agenda + Synchronisation lecture seule "At Home"
│   │   ├── todos/                 # Module Todo Liste intelligente
│   │   └── groceries/             # Module Courses (Permanente / Courante + Geofencing Google Maps)
│   ├── services/
│   │   ├── native/                # Wrappers Capacitor (geolocation.service.ts, notifications.service.ts)
│   │   └── maps/                  # Intégration Google Maps / Places / Distance Matrix
│   ├── types/                     # Définitions TypeScript globales et par module
│   ├── utils/                     # Formatage dates suisses, devises CHF, validateurs
│   ├── App.tsx
│   └── main.tsx
├── capacitor.config.ts
├── firestore.rules
├── tailwind.config.js
├── tsconfig.json
└── package.json
```

---

# SPÉCIFICATIONS FONCTIONNELLES DÉTAILLÉES

## 1. Workflow d'Authentification & Groupe Familial
- **Page de Login / Création de compte :**
  - L'utilisateur principal crée son compte (Email + Mot de passe + Nom + Adresse du domicile ex: `Concise, VD`). Cela initialise automatiquement un document `families/{familyId}` avec les catégories par défaut.
- **Invitation des membres par e-mail :**
  - Depuis les paramètres du groupe familial, l'utilisateur saisit l'adresse e-mail d'un membre.
  - Une entrée sécurisée est créée dans `invitations/{token}` avec expiration et `familyId`.
  - Une Cloud Function envoie un e-mail contenant un lien direct : `https://<domaine-app>/invite?token=<TOKEN>`.
- **Intégration de l'invité :**
  - En cliquant sur le lien, l'invité arrive sur une page dédiée épurée où il saisit uniquement son **Nom/Prénom** et son **Mot de passe (avec double saisie de confirmation)**.
  - Une fois validé, son compte Firebase Auth est créé, son profil est rattaché au `familyId` et il accède immédiatement à l'application synchronisée en temps réel.

## 2. Ergonomie Générale & Design System (UI / UX)
- **Mise en page :**
  - **En haut :** Barre de navigation épurée avec sélection des modules actifs, bascule Mode Clair / Mode Sombre, et menu utilisateur (Membres de la famille, Invitations, Mémoire de l'IA, Paramètres du domicile, Déconnexion).
  - **Au centre :** Corps de l'application affichant la vue active du module sélectionné (avec une landing page / vue d'accueil synthétique claire à l'ouverture de chaque module).
  - **En bas :** Zone de prompt IA fixe et accessible en permanence pour soumettre des instructions en langage naturel ou poser des questions.
- **Charte visuelle :**
  - **Thème clair :** Couleurs gaies, lumineuses et apaisantes (fonds clairs, cartes blanches avec ombres douces, accents pastel/vifs distinctifs).
  - **Thème sombre :** Sobre, contrasté et reposant (`slate-900` / `slate-950`).
- **Interactions hybrides (IA + Manuel) :**
  - Tout élément créé par l'IA peut être modifié ou supprimé manuellement via des formulaires intuitifs, et inversement.
  - Support des gestes tactiles (**swipe gauche / droite**) sur mobile et tablette.

---

## 3. Spécifications des Modules

### Module A : Agenda Partagé (`src/modules/agenda`)
- **Affichage & Navigation :**
  - Vues **Semaine**, **Mois** et **Année**.
  - Navigation par boutons dans le menu supérieur ET par **swipe gauche / droite** sur smartphone pour passer à la semaine, au mois ou à l'année précédente/suivante.
- **Catégories & Codes Couleurs :**
  - Laura : Violet (`#8B5CF6`)
  - Enza : Bleu (`#3B82F6`)
  - Alana : Jaune (`#EAB308`)
  - Ninon : Orange (`#F97316`)
  - Jérôme : Rouge (`#EF4444`)
  - Tout le monde : Vert (`#10B981`)
  - Interface permettant d'ajouter ou modifier de nouvelles catégories personnalisées (ex: *Vacances*, *La Grande Partie*).
- **Pont Lecture Seule avec le projet Firebase "At Home" :**
  - Récupère en temps réel depuis la base externe *At Home* uniquement les jours validés de garde alternée où les filles (ou l'une d'elles) sont à **Concise (Foyer 1)**.
  - Affichage visuel distinct en haut des journées concernées (badge avec icône cadenas) : strictement en **lecture seule** (impossible à modifier ou supprimer depuis Family Assist).
- **Intelligence Artificielle & Mémoire (Agenda) :**
  - **Création intelligente :** Ex. `"Enza a rdv chez le docteur Schlaefli le 05.01.2027 à 10h"`
    - Durée par défaut de **1h** si non précisée.
    - Attribution automatique à la catégorie **Enza**.
    - Recherche de l'adresse du Dr Schlaefli via Google Maps / Search, calcul du temps de trajet depuis le domicile (Concise), ajout d'une marge de sécurité + **5 minutes d'avance**, et programmation d'une notification push de rappel à l'heure exacte de départ.
    - Enregistrement automatique dans `aiMemory` (`"docteur" / "médecin"` $\rightarrow$ Dr Schlaefli, adresse, téléphone, e-mail).
  - **Modification / Déplacement / Suppression par prompt :** Ex. `"Déplace le rdv d'Enza de mardi à 14h"`, `"Supprime la réunion de jeudi"`.
  - **Questions analytiques :** Ex. `"Quand est le prochain rdv PPLS de Ninon ?"`, `"Combien me reste-t-il de séances de physio ?"` (l'IA interroge les événements passés et futurs pour répondre précisément).

### Module B : Todo Liste Intelligente (`src/modules/todos`)
- **Structure d'une tâche :**
  - Libellé / description (libre ou enrichi par l'IA).
  - Statut d'avancement : `à faire` (par défaut), `en attente`, `fait`.
  - Degré d'urgence : Optionnel (`Urgent` avec badge rouge distinctif, ou normal).
  - Date butoir (`dueDate`, modifiable ou supprimable).
  - Métadonnées IA (numéro de téléphone cliquable, adresse, notes contextuelles).
- **Interface & Navigation :**
  - Filtres par statut (`À faire`, `En attente`, `Fait`, `Toutes`) par clic dans le sous-menu ET par **swipe gauche / droite** sur smartphone.
  - Passage en statut `fait` en un seul clic sur la checkbox de la tâche.
  - Boutons d'ajout, modification et suppression manuels.
- **Intelligence Artificielle (Todos) :**
  - **Enrichissement autonome :** Ex. `"Appeler le garage Lantheman, service voiture avant le 05.12.2026"`
    - Ajoute la tâche avec la date butoir au `05.12.2026`.
    - Recherche les coordonnées du Garage Lantheman le plus proche du domicile (Concise).
    - Planifie des rappels push réguliers avant l'échéance contenant les infos utiles (ex: `"N'oubliez pas de prendre rendez-vous au garage Lantheman : 021 488 99 66"`).
    - Déclenche une alerte prioritaire si la tâche n'a pas changé de statut une fois la date butoir atteinte.
  - Permet d'ajouter, modifier, supprimer, changer le statut d'une tâche ou poser des questions transversales (y compris sur l'agenda) via le prompt.

### Module C : Liste de Courses & Geofencing (`src/modules/groceries`)
- **Deux listes distinctes :**
  1. **Liste Permanente :** Articles achetés systématiquement chaque mois. Cocher un article le **barre visuellement** sans le supprimer. Permet de réactiver un article individuellement ou de tout réactiver en un clic (`"Réinitialiser la liste permanente"`).
  2. **Liste Courante :** Achats ponctuels. Cocher un article le barre. Un bouton **"Terminer les courses"** supprime/archive tous les articles cochés d'un coup.
- **Modèle d'article :**
  - Libellé
  - Prix unitaire estimé (`CHF`)
  - Quantité (nombre d'exemplaires) + affichage dynamique du sous-total par magasin et du total global.
  - **Magasin associé :** Stocké avec un identifiant/type compatible **Google Maps Places API** (`googlePlaceId` et/ou `placeType` / enseigne reconnue comme *Migros, Coop, Denner, Lidl, Aldi, Pharmacie*).
- **Geofencing & Notifications de proximité (Capacitor Geolocation) :**
  - Si une liste contient des articles actifs (non cochés) associés à un magasin, et que le téléphone détecte via GPS qu'un membre de la famille se trouve à proximité immédiate (rayon configurable, ex: 150m) de ce magasin sur Google Maps, une notification push/locale est déclenchée : *"Vous êtes près de [Nom du Magasin] : n'oubliez pas d'acheter [Articles de la liste]"*.
- **Intelligence Artificielle (Courses) :**
  - Ajout, modification et suppression par langage naturel selon la liste active (permanente ou courante), avec déduction automatique du magasin habituel mémorisé et estimation du prix en CHF.
  - Questions sur les listes (ex: `"Qu'est-ce qu'il faut acheter à la Migros ?"`, `"Quel est le budget estimé de ma liste courante ?"`).

### Fonctionnalités Transversales Bonus
- **Tableau de bord / Vue synthèse rapide :** Résumé du jour (événements du jour, tâches urgentes, statut garde *At Home*).
- **Saisie vocale (Dictée) dans la PromptBar :** Permet de dicter un rendez-vous ou une course en marchant.
- **Partage & Liens rapides :** Numéros de téléphone cliquables (`tel:`) et adresses ouvrant directement l'itinéraire dans Google Maps / Apple Plans.

---

# LIVRABLES & DOCUMENTATION EXIGÉS

Génère l'intégralité du projet prêt à être compilé (`npm run build`) et déployé dans `D:\Takk\App\FamilyAssist` :

1. **Tous les fichiers de configuration :** `package.json`, `tsconfig.json`, `vite.config.ts`, `tailwind.config.js`, `capacitor.config.ts`, `firestore.rules`, `.env.example`.
2. **Le code source complet :** Frontend React/TypeScript, Core Auth & Invitations, Service IA Gemini avec *Function Calling* complet et mémoire persistante, Bridge Capacitor natif, et les 3 modules complets.
3. **Les Cloud Functions :** `functions/src/index.ts` pour l'envoi des e-mails d'invitation et le moteur de notifications push (FCM).
4. **Les 3 guides Markdown détaillés dans le dossier `docs/` :**
   - `docs/01-FIREBASE-SETUP.md` : Guide pas-à-pas illustré de commandes et captures textuelles pour créer le projet Firebase, configurer Authentication, Cloud Firestore, les règles de sécurité, Cloud Functions (variables SMTP/SendGrid et Gemini), Cloud Messaging (FCM), Firebase Hosting, ainsi que la configuration de la lecture seule sur le projet secondaire **"At Home"**.
   - `docs/02-CAPACITOR-SETUP.md` : Guide pas-à-pas pour initialiser Capacitor, ajouter les plateformes Android et iOS, configurer les permissions natives (`AndroidManifest.xml` et `Info.plist` pour la géolocalisation et les notifications push), synchroniser (`npx cap sync`), tester sur émulateur/appareil réel et générer les builds.
   - `docs/03-GIT-WORKFLOW.md` : Guide pas-à-pas pour initialiser Git dans `D:\Takk\App\FamilyAssist`, configurer le `.gitignore` optimal (excluant `.env`, `node_modules`, dossiers de build natifs), connecter un dépôt distant (GitHub/GitLab) et appliquer un workflow de branches propre.

Vérifie systématiquement la cohérence de tous les imports et l'absence totale d'erreurs TypeScript avant de finaliser.