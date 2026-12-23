# Vitals — Suivi Intelligent des Constantes Vitales à Domicile

Application SaaS web et mobile responsive (**React + TypeScript + Tailwind CSS + Firebase + Capacitor**) conçue pour le suivi quotidien à domicile en **Suisse (Canton de Vaud)** : dates `JJ.MM.AAAA`, heures `HH:mm`, téléphones `+41 ...` et unités locales (`mmol/L` ou `g/L`).

> **Avertissement médical obligatoire :** L'application Vitals et son agent IA servent uniquement à la surveillance et au suivi d'évolution. Ils ne posent aucun diagnostic et ne modifient aucun traitement.

## Fonctionnalités clés

- **5 modules de saisie & historique** : Pression artérielle & Pouls, Glycémie (*à jeun* / *après repas*), SpO2, Température corporelle et Poids.
- **Évaluation hybride sans hallucination** :
  - Moteur 100 % déterministe selon les seuils personnalisés à 5 zones (`evaluationEngine.ts`), coloration pastel des lignes et mise en évidence individuelle des seuls chiffres hors zone verte.
  - Détection automatique de chute rapide de la systolique (`> 20 mmHg`), de prise de poids rapide (`+1 à +2 kg` sur 2–3 jours) et des symptômes critiques (`Vaseuse / vertige`, `Essoufflée`, `Douleur`).
  - Enrichissement contextuel optionnel par **Google Gemini** en JSON strict avec repli automatique transparent.
- **Vue quotidienne « État général du jour »** : timeline décroissante à 4 niveaux (*Stable*, *À surveiller*, *Vigilance*, *Avis médical*) avec détail dépliable.
- **Statistiques interactives (`Recharts`)** : filtres `7j`, `30j`, `3 mois`, `1 an`, `Tout` et plage personnalisée.
- **Exports médicaux destinés au CMS / Médecin traitant / Cardiologue** :
  - **Fiche médicale PDF A4 (1 page stricte)** avec graphiques vectoriels nets, 5 mini-cartes KPI et tableau des épisodes notables.
  - **Export Excel (`.xlsx`) et CSV (`.csv`)** horodaté.
- **Interface adaptative** :
  - Smartphone (`< 768px`) : barre de navigation fixe en bas (Tension, SpO2, Glycémie, Température, Poids) et bouton surélevé « Accueil » ouvrant le Dashboard (Semainier, État général, Statistiques) navigable par swipe, sans footer.
  - Tablette & Desktop (`>= 768px`) : écran divisé `50% / 50%` (Saisie à gauche, Synthèse & Statistiques en temps réel à droite) + footer discret.
  - Thème Clair lumineux et Mode Sombre persisté dans `localStorage`.

## Démarrage rapide

```bash
npm install
npm run dev
```

## Tests & Build de production

```bash
npm test
npm run build
```

Consultez :
- [`docs/FIREBASE_SETUP.md`](./docs/FIREBASE_SETUP.md) pour la configuration Firebase Auth, Firestore (`europe-west6` Zurich), Rules et Hosting.
- [`docs/GIT_SETUP.md`](./docs/GIT_SETUP.md) pour l'initialisation Git et les bonnes pratiques de versionnement.
