# RÔLE
En tant que prompt engineer, aide moi à rédiger un prompt destiné à Google Antigravity IDE pour créer une application web et mobile, de type Saas, de zéro. Comportant une interface web pour les smartphones et les tablettes et écran desktop de toutes tailles.

- Crée cette application dans le dossier courant : D:\Takk\App\Vitals 
- Le nom de cette application est : Vitals
- L'application doit être créée en français
- L'application doit être responsive
- Utilise les technologies suivantes :
    - Framework: React.js (Ract Native si besoin)
    - Language: TypeScript
    - Styling: Tailwind CSS
    - Database: Firebase
    
- Soit organisé, met les fichiers dans les dossiers appropriés
- Sois modulaire, crée des composants réutilisables
- Sois propre, utilise les meilleures pratiques de développement
- Sois moderne, utilise les dernières fonctionnalités de React.js et TypeScript
- Sois sécurisé, utilise les meilleures pratiques de sécurité
- Sois performant, optimise le code pour qu'il soit rapide
- Sois maintenable, crée un code facile à maintenir
- Sois testable, crée un code facile à tester
- Sois documenté, documente le code pour qu'il soit facile à comprendre

# Stack technique

## Firebase
Firebase accueillera les fonctionnalités suivantes :
- Login utilisateur par e-mail + mot de passe.
- Base de données temps réel pour stocker les données.
- L'hébergement de l'application.

# Objectif et fonctionnalités

## Objectif

Créer une application web/mobile, qui permette de saisir des valeurs de constantes vitales et de générer des statistiques et des exports Excel pour fournir au personnel médical :
- Saisir le poids : valeur numérique en kg.
- La saturation en oxygène du sang : valeur numérique.
- Pression artérielle : valeur numérique de pression systolique, valeur numérique de pression diastolique et valeur numérique des bâtements du coeur en BPM.
- La température corporelle : valeur numérique en degrés Celsius.

## UI / UX

*UI*

- Le design doit être moderne, épuré et facile à utiliser.
- Le design doit être responsive et s'adapter à tous les écrans (desktop, tablette, smartphone).
- Le design doit être sobre et fonctionnel, prévoi un mode sombre.
- Localiser les placeholder en Suisse (adresse, numéro de téléphone, etc...)

*UX*

- Smartphone :
  - En haut de l'écran un petit header avec le nom de l'app à gauche et une icône "Utilisateur" à droite, clicable, qui ouvre un petit menu avec mode sombre, exports et déconnexion pour le moment.
  - En bas de l'écran et toujours fixe, 5 boutons pour naviguer entre les différents onglets.
    - Saisie de la pression artérielle
    - Saisie de la saturation en oxygène du sang
    - Saisie de la température corporelle
    - Saisie du poids
    - Statistiques
  - Pas de footer.
- Tablette & desktop :
  - En haut de l'écran un petit header avec le nom de l'app à gauche et une icône "Utilisateur" à droite, clicable, qui ouvre un petit menu avec mode sombre, exports et déconnexion pour le moment.
  - Corps de l'app :
    - Body divisé en deux (50/50)
    - Gauche
      - 4 onglets pour naviguer entre les valeurs à saisir :
        - Saisie de la pression artérielle
        - Saisie de la saturation en oxygène du sang
        - Saisie de la température corporelle
        - Saisie du poids 
    - Droite
      - Statistiques en temps réels.
  - En bas de l'écran un petit footer.

### Modules

- Chaque modules de saisie est composés d'une ligne de champ de saisie avec un bouton + à la fin.
- Les champs de saisie sont :
  - Date (jj.mm.aaaa) | par défaut la date du jour | au clic : datepicker
  - Heure (hh:mm) | par défaut l'heure courante au moment de la saisie | au clic : modification de l'heure pour une saisie plus tardive
  - La/les valeur(s) spécifique(s) à saisir pour chaque onglet.
  - Un bouton "+" pour enregistrer la saisie.
- La liste de toutes les saisies précédentes de la plus récente en haut à la plus ancienne en bas.
- Les lignes des listes des toutes les saisies précédentes doivent être colorisée en teintes pastelles pour indiquer si la valeur saisie est bonne (vert), un peu trop élevé ou un peu trop basse (orange) ou trop élevée ou trop basse (rouge).
- La personne de référence est une dame, née de 24.02.1953, très sédentaire, qui a toujours eu une tension un peu au-dessus de la norme, qui a beaucoup fumé toute sa vie, fume un peu moins de quelques jours, qui souffre d'une petite insuffisance cardiaque et d'une insuffisance rénale dont on ignore encore la gravité, mais doit se situer entre petite et modérée.
- Si nécessaire, implémente un agent IA Gemini pour traiter le plus précisément possible les valeurs saisie en fonction de la personne de référence.

*Saisie de la pression artérielle*

Les valeurs spécifiques à saisir sont :
  - la pression systolique
  - la pression diastolique
  - les batements par minutes du coeur (BPM)

*Saisie de la saturation en oxygène du sang*

La valeur spécifique à saisir est :
  - le taux dóxygènation du sang en %

*Saisie de la température corporelle*

La valeur spécifique à saisir est :
  - le température corporelle mesurée sur le front en degrés Celsius

*Saisie du poids*

La valeur spécifique à saisir est :
  - le poids mesuré en kg

*Statistiques*

Ce module doit permettre d'afficher des courbes d'évolution de tous les paramètres vitaux relevés au court du temps. De montrer leur évolution un à un ou de manière groupée. Sur l'ensemble de la durée des relevés et saisies ou sur une plage de temps données (année, mois, semaine, jour, date du - au).
Ajoute toute fonctionnalités que tu juges pertinentes à ajouter et qui pourrait être utils au corps médical.

*Module Paramétrage — Profil de la patiente & Seuils de référence*

Accèssible depuis le menu "Utilisateur".
Implémente un écran « **Profil & Réglages patiente** » permettant de saisir et mettre à jour l'ensemble des informations de base, antécédents, contacts médicaux et seuils personnalisés. **Ces données servent de référence unique** à la fois pour :
1. Le calcul déterministe des couleurs (`Vert` / `Orange` / `Rouge`) sur chaque ligne de saisie.
2. Le contexte injecté dans l'agent IA (analyse des tendances et vue quotidienne « État général du jour »).
3. L'en-tête et le pied de page de l'export PDF médical A4 (1 page).

## Structure de l'interface (formulaire structuré en 5 sections repliables / onglets)

### 1. Identité & Données biométriques de base
- **Champs :** Prénom, Nom, Date de naissance (ex. `24.02.1953`, avec calcul automatique de l'âge affiché), Sexe, Taille en `cm` (ex. `149`), Poids de référence habituel en `kg` (ex. `51`).
- **Groupe sanguin** (sélecteur optionnel : `Inconnu`, `A+`, `A-`, `B+`, `B-`, `AB+`, `AB-`, `O+`, `O-`).
- **Allergies / Intolérances connues** (champ texte ou tags, ex. médicaments, aliments).

### 2. Contacts d'urgence & Équipe médicale
- **Proches / Contacts d'urgence** (liste dynamique : ajouter/supprimer un contact) : Nom, Lien de parenté, Téléphone (avec bouton « Contact principal » utilisé dans le pied de page du PDF).
- **Équipe de soins** (liste dynamique optionnelle) :
  - Rôle (`Médecin traitant`, `Cardiologue`, `Néphrologue`, `Infirmière CMS`, `Pharmacie`, `Autre`).
  - Nom, Cabinet / Centre, Téléphone, Adresse / Email.

### 3. Antécédents, Mode de vie & Points de vigilance clinique
- **Mode de vie :**
  - Tabagisme : sélecteur (`Non-fumeuse`, `Ancienne fumeuse`, `Fumeuse active`) + champ note libre (ex. « longtemps Marlboro rouges »).
  - Activité physique : sélecteur (`Très sédentaire / < 1000 pas/j`, `Faible`, `Modérée`, `Active`) + note libre.
- **Conditions / Antécédents suivis** (tags cochables ou ajoutables librement avec niveau de sévérité optionnel) :
  - ex. `Léger diabète`, `Petite insuffisance cardiaque`, `Insuffisance rénale (légère à modérée)`, etc.
- **Points de vigilance particuliers (cruciaux pour l'IA)** : champ structuré / notes clés mises en évidence dans le prompt IA et le PDF, ex. :
  - *« Tension habituelle légèrement élevée ; mauvaise tolérance (sensation vaseuse) quand la tension baisse trop. »*
  - *« Mauvaise tolérance à l'hypoglycémie (gère mieux un léger excès de sucre qu'un taux bas). »*
- **Liste des symptômes rapides à surveiller** : personnalisable pour alimenter les chips cliquables de l'écran de saisie (`RAS`, `Vaseuse / vertige`, `Fatiguée`, `Essoufflée`, `Douleur`, etc.).

### 4. Seuils personnalisés de surveillance (Valeurs de référence)
Pour chaque constante (`Systolique`, `Diastolique`, `Pouls`, `Glycémie`, `SpO2`, `Température`), afficher un éditeur visuel clair à **5 zones** (`Rouge bas` | `Orange bas` | `Vert = zone de confort` | `Orange haut` | `Rouge haut`) avec validation automatique de la cohérence (`orangeLowMin < greenMin < greenMax < orangeHighMax`) :
- Afficher une **barre de prévisualisation colorée** en direct sous chaque constante pour vérifier visuellement les plages.
- Ajouter un champ optionnel **« Date de dernière validation médicale »** et **« Validé par »** (ex. Dr Dupont) pour tracer quand les seuils ont été revus.
- Pour le **Poids**, ajouter deux seuils dédiés à la rétention d'eau :
  - Variation de référence acceptable autour du poids de base (ex. `± 1 kg`).
  - Seuil d'alerte de prise rapide (ex. `+1.5 kg` sur `3 jours` → déclenche `Orange` / `Vigilance`).
- Bouton **« Réinitialiser aux valeurs de départ suggérées »** (avec modal de confirmation).

### 5. Règles UX & Traçabilité
- Indiquer clairement par un bandeau discret en haut de l'écran : *« Ces paramètres servent à la surveillance et au calcul d'évolution — ils ne remplacent pas un diagnostic ni un avis médical. »*
- Sauvegarde explicite avec état « Modifications non enregistrées » si l'utilisateur quitte l'écran sans sauvegarder.
- Conserver un petit historique ou horodatage de la dernière mise à jour des seuils (utile si un médecin modifie un traitement : on sait à partir de quelle date la nouvelle cible s'applique).

*Module Export PDF — Fiche médicale synthétique (A4, 1 page)*

Accèssible depuis le menu "Utilisateur".
Implémente une fonctionnalité d'export PDF générant un **document A4 strictement limité à 1 page** (prêt à imprimer ou à afficher sur tablette/téléphone), conçu pour être parcouru en moins de 30 secondes par une infirmière du CMS, un médecin traitant, un cardiologue ou un médecin des urgences (Suisse / Canton de Vaud).

## Contraintes techniques & visuelles
- **Format :** A4 portrait (`210 × 297 mm`), marges compactes (`10–12 mm`), **1 seule page stricte** (pas de débordement sur une page 2).
- **Style :** fond blanc épuré, typographie sans-serif très lisible (min. `8.5–9 pt` pour le corps, gras pour les chiffres clés), contraste élevé compatible avec une impression noir et blanc.
- **Couleurs sémantiques discrètes :** utiliser le vert, l'orange et le rouge uniquement en petites pastilles ou bordures légères pour repérer les alertes d'un coup d'œil.

## Structure exacte (de haut en bas)

### 1. En-tête compact (bandeau patiente)
- **Titre :** `Synthèse de suivi à domicile — [Prénom Nom]` | Période : `Du [JJ.MM.AAAA] au [JJ.MM.AAAA]` | Généré le `[JJ.MM.AAAA à HH:MM]`.
- **Colonne gauche (Identité) :** Née le `24.02.1953` • Taille `< 150 cm` • Poids de référence `~51 kg`.
- **Colonne droite (Antécédents & points de vigilance) :**
  - Tabagisme chronique • Très sédentaire (< 1000 pas/j) • Léger diabète • Petite insuffisance cardiaque • Insuffisance rénale (légère à modérée).
  - **Vigilance clinique :** *Tension habituelle légèrement élevée ; mauvaise tolérance aux baisses de tension (sensation vaseuse). Mauvaise tolérance à l'hypoglycémie.*

### 2. Bloc « Indicateurs clés sur la période » (4 à 5 mini-cartes sur une ligne)
Pour chaque constante mesurée sur la période sélectionnée, afficher : **Moyenne**, **Min – Max** et le **nombre d'alertes** (`Orange` / `Rouge`) :
1. **Tension** (`SYS / DIA` mmHg) — inclure la zone verte personnalisée en sous-titre (ex. `Cible : 120–145 / 70–89`).
2. **Pouls** (`bpm`).
3. **Poids** (`kg`) — afficher le delta entre début et fin de période + badge si hausse rapide (`+1 à 2 kg` en 2–3 jours).
4. **Glycémie** (`mmol/L` ou `g/L`) — mettre en évidence le nombre d'épisodes bas.
5. **SpO2 & Température** (moyenne et valeur extrême : SpO2 min / Temp max).

### 3. Graphiques synthétiques (grille compacte)
Générer des graphiques vectoriels nets (SVG / Canvas haute résolution) avec légendes courtes et zones de confort teintées très légèrement :
- **Graphique 1 (largeur 100%, hauteur ~45 mm) :** Évolution **Tension (systolique / diastolique) + Pouls** avec bande verte de confort personnalisée en arrière-plan et points orange/rouge visibles.
- **Graphique 2 (largeur 50%, hauteur ~35 mm) :** Évolution du **Poids** avec repère visuel automatique en cas de prise rapide (`+1 à 2 kg` sur 2–3 jours).
- **Graphique 3 (largeur 50%, hauteur ~35 mm) :** Évolution de la **Glycémie** (distinguer visuellement *à jeun* / *après repas* si renseigné) avec mise en évidence de la zone basse.

### 4. Tableau des épisodes notables & symptômes (bas de page)
- Lister en ordre **chronologique inversé** les **5 à 8 événements les plus significatifs** de la période (toutes les mesures avec statut `Rouge`, celles avec `Orange` associées à un symptôme, ou tout symptôme noté comme `Vaseuse / vertige`, `Essoufflement`, `Douleur`).
- **Colonnes :** `Date / Heure` | `Constante(s)` | `Statut` | `Symptômes / Note` | `Contexte court`.
- Si aucun événement notable n'a été enregistré sur la période, afficher une ligne sobre : *« Aucun symptôme ou alerte majeure signalé sur la période sélectionnée. »*
- Si plus de 8 événements existent, afficher les 8 plus critiques et ajouter une mention : *« + X autres événements enregistrés (voir export CSV/Excel pour l'historique complet). »*

### 5. Pied de page (discret, 1 ligne)
- `Document généré automatiquement à partir du journal de suivi familial — Ne constitue pas un diagnostic médical. Seuils personnalisés à ajuster avec le médecin traitant.` | `Contact proche : [Nom / Téléphone configurable]`.


















### Mise en page générale
- Je veux un design sobre, extrèmement simple d'utilisation et qui permette de travailler de manière intuitive et fluide sur un ordinateur ou un téléphone. 
- Des couleurs gaie et lumineuse pour le thème claire, tout du moins.
- Une zone de prompt en bas
- La sélection des modules plus un menu utilisateur, paramètre, déconnexion en haut
- Le corps de l'application au centre

## Workflow de création d'un groupe familiale
- Une page de login/création de compte
- Une fois que le compte est créé, l'utilisateur invite les autres membres de la famille par un e-mail.
- Les autres membres recoive le mail d'invitation avec une URL qui mène à une page où il suffit de saisir un nom et un mot de passe (double saisie) et se retrouve dans l'application connecté et faisant parti du groupe famililale auquel il a été invité. Pouvant créer des listes de courses, ajouter des rendez-vous et consulter l'agenda, consulter et ajouter des tâches, etc...

## Données
- Les données doivent être stockées dans Firebase.
- Les données doivent être synchronisées en temps réel.
- L'application est hébergée sur Firebase.

## Livraison
- Le projet complet, prêt à être build et deploy.
- Des markdown qui explique pas à pas et de manière détaillées comment configurer Firebase.
- Des markdown qui explique pas à pas et de manière détaillées comment intégrer et/ou configurer Capacitor.
- Des markdown qui explique pas à pas et de manière détaillées comment configurer Git.