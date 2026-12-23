# Spécifications techniques & fonctionnelles : Modules Ordonnance, Semainier, Stocks & Rapport

## Rôle et Contexte
Agis comme un architecte logiciel senior et développeur full-stack. Nous allons développer et intégrer un ensemble de nouveaux modules dans l'application permettant d'ajouter et gérer des ordonnances médicales, de générer un semainier de suivi des prises, de suivre les stocks de médicaments (avec alertes e-mail de réapprovisionnement) et de produire des rapports d'observance.

**Objectifs principaux :**
1. Ajouter, analyser par IA et gérer les ordonnances médicales.
2. Établir un semainier interactif pour le suivi horodaté des prises.
3. Suivre avec précision le stock de médicaments (référentiel Swissmedic + scan code-barres GTIN/DataMatrix + saisie manuelle) et déclencher des rappels par e-mail avant rupture.
4. Fournir des rapports d'observance (vue synthétique analysée par IA + vue détaillée brute pour le personnel médical).

---

## 1. Module - Ordonnance

### 1.1 Ajout d'une ordonnance
- Prise de photo directe de l'ordonnance via la caméra du smartphone.
- Upload d'un ou plusieurs fichiers PDF ou images (`JPG`, `PNG`).

### 1.2 Pipeline de traitement IA & Validation (en 3 étapes obligatoires)
**Règle critique de sécurité :** L'agent IA ne doit **jamais** deviner la taille d'une boîte si elle n'est pas écrite sur l'ordonnance, et **aucune donnée** ne doit être activée dans le semainier sans validation humaine explicite.

#### Étape A : Extraction structurée (JSON) depuis le PDF / photo
Soumettre le fichier à l'agent IA afin qu'il extraie **uniquement** ce qui est lisible sur l'ordonnance au format JSON strict :
```json
{
  "medecin": "Dr. ...",
  "date_emission": "YYYY-MM-DD",
  "portee": "1 traitement",
  "medicaments": [
    {
      "nom": "Co-Dafalgan",
      "dosage": "500mg/30mg",
      "forme": "comprimé effervescent",
      "quantite_boite_prescrite": null,
      "prises_par_jour": [
        { "moment": "matin", "quantite": 1 },
        { "moment": "soir", "quantite": 1 }
      ],
      "instructions_prise": "Au milieu du repas",
      "frequence": "quotidien",
      "en_reserve": false,
      "duree_jours": null
    }
  ]
}
```
- **Règle sur la portée :** Si la portée de l'ordonnance est absente (ni durée, ni « renouvelable N fois »), appliquer `"1 traitement"` par défaut.
- Extraire également la **date d'émission** et le **nom du médecin prescripteur**.
- Extraire les consignes de prise (ex. : *Avant le repas*, *Au milieu du repas*, *À jeun*) pour alimenter les infobulles du semainier.

#### Étape B : Résolution des conditionnements (Base locale Swissmedic)
- Créer un mécanisme/script d'import et de mise à jour périodique des listes officielles open data de **Swissmedic** (Excel/CSV des médicaments et emballages autorisés en Suisse) dans la base de données locale de l'application (champs clés : `nom`, `dosage`, `forme`, `gtin`, `taille_emballage`).
- Après l'extraction IA, effectuer une recherche souple (*fuzzy / full-text*) sur `nom` + `dosage` + `forme` dans cette base locale.
- Si plusieurs conditionnements existent (ex. : boîtes de 16 ou 32 comprimés), retourner toutes les options disponibles pour sélection.
- Si `quantite_boite_prescrite` est déjà présent sur l'ordonnance (ex. `16 cpr`, `1 OP`), pré-sélectionner l'option correspondante.

#### Étape C : Écran de relecture & validation humaine
- Afficher l'ensemble des informations extraites (médecin, date d'émission, portée, liste des médicaments, posologies, instructions de prise).
- Pour chaque médicament, permettre à l'utilisateur de :
  - Sélectionner/ajuster la **taille exacte de la boîte** délivrée en pharmacie.
  - Indiquer le **nombre d'unités déjà entamées** (stock initial réel) si la boîte est déjà commencée.
  - Marquer ou confirmer le mode **« en réserve / si besoin »**.
- **Verrouillage :** **RIEN** n'est généré ni ajouté au semainier tant que l'utilisateur n'a pas cliqué sur **Valider l'ordonnance**.

### 1.3 Détection de doublons / Modifications de traitement
Lorsqu'une nouvelle ordonnance est ajoutée et validée :
- Comparer les médicaments extraits avec ceux des ordonnances déjà actives.
- **Si un ou plusieurs médicaments sont déjà présents** sur une ordonnance active : il s'agit probablement d'une modification de traitement. Afficher une **modale de comparaison** côte à côte (Ancienne posologie vs Nouvelle posologie) afin que l'utilisateur valide explicitement la posologie à conserver.
- **Si les médicaments sont nouveaux** : les intégrer directement dans le semainier actif.

### 1.4 Gestion du cycle de vie des ordonnances
- **Ordonnance « 1 traitement » terminée** : une fois l'ensemble du traitement pris, elle passe automatiquement en mode **Archive** (non active, lecture seule / consultable uniquement).
- **Ordonnance en cours ou renouvelable** : reste **Active** tant que le traitement n'est pas terminé ou que la période de renouvellement n'est pas échue.
- **Édition d'une ordonnance active** :
  - Modifier une posologie ou les instructions de prise.
  - Supprimer un médicament.
  - Ajuster le stock actuel d'un médicament.

---

## 2. Module - Scan Code-Barres (GTIN / DataMatrix) & Alertes Stock

### 2.1 Scan de la boîte
- Pour chaque médicament (dans la gestion des ordonnances et lors de la validation), afficher une **icône code-barres**.
- Au clic, ouvrir la caméra du téléphone pour scanner le **code-barres (EAN/GTIN) ou DataMatrix** présent sur la boîte du médicament.
- Interroger la base locale Swissmedic via le code GTIN lu pour récupérer sans ambiguïté :
  - Le dosage exact.
  - La forme galénique.
  - Le **nombre exact d'unités** contenues dans la boîte.
- Mettre à jour automatiquement le `stock_actuel` du médicament (ex. ajout d'une nouvelle boîte = `+N` unités, ou initialisation).

### 2.2 Algorithme de calcul de rupture & Rappels par e-mail
Définir un paramètre utilisateur pour l'**adresse e-mail de notification** (proche, aidant ou patient) et le délai d'alerte (par défaut **J-5 à J-7** avant rupture).

- **Cas 1 : Traitement régulier (`en_reserve = false`)**
  - Si la prise est quotidienne :
    $$\text{Jours restants} = \left\lfloor \frac{\text{stock\_actuel}}{\text{consommation quotidienne moyenne}} \right\rfloor$$
  - Si la prise est non quotidienne (ex. : 1 comprimé tous les 2 jours, ou uniquement du lundi au vendredi) : **simuler le calendrier des jours à venir** en décrémentant le stock à chaque prise prévue pour obtenir la date exacte de rupture.
  - Déclencher un e-mail de rappel **J-5 à J-7** avant cette date (configurable) afin de laisser le temps de passer à la pharmacie (gestion des week-ends et délais de réapprovisionnement).

- **Cas 2 : Traitement « en réserve / si besoin » (`en_reserve = true`)**
  - Ne **pas** baser l'alerte sur une date fixe prévisionnelle.
  - Décrémenter `stock_actuel` uniquement lorsque l'utilisateur coche une prise dans le semainier.
  - Envoyer l'e-mail de rappel dès que `stock_actuel` passe sous un **seuil fixe paramétrable** (ex. `< 4` unités).

---

## 3. Module - Semainier

- **Vue par défaut** : affiche le **jour courant** avec les médicaments regroupés par plages horaires : `[Matin | Midi | Soir | Coucher]`.
- **Détails de prise** : pour chaque médicament, afficher une icône info `(i)`. Au clic (mobile) ou au survol (desktop), afficher une infobulle avec les instructions de prise (ex. : *Avant le repas*, *Au milieu du repas*, *Avec un grand verre d'eau*, ou mention *En réserve / si besoin*).
- **Validation & Horodatage** :
  - Chaque médicament dispose d'une case à cocher pour indiquer qu'il a été pris.
  - Cocher la case enregistre un **horodatage exact (date + heure)** en base pour le contrôle de régularité par un tiers.
  - Cocher la case décrémente automatiquement le `stock_actuel` de la quantité prise (et décoche = réincrémente).
- **Navigation temporelle** :
  - Vue **Jour** : boutons précédent / suivant (jour par jour).
  - Vue **Semaine** : affichage complet de la semaine avec navigation semaine précédente / suivante.
  - Vue **Mois** : affichage complet du mois avec navigation mois précédent / suivant.

---

## 4. Module - Rapport de traitement

Le rapport est composé de **deux vues** distinctes :

### 4.1 Vue synthétique (destinée au patient et aux proches non professionnels de santé)
- Rassembler l'historique des posologies prévues, les instructions de prise, les prises effectuées/manquées et les horodatages réels en regard des plages prévues.
- Soumettre ces données à un agent IA pour générer une analyse claire et bienveillante qualifiant l'observance globale selon les niveaux suivants :
  - *Traitement bien pris*
  - *Pris avec quelques écarts*
  - *Pris avec beaucoup d'écarts*
  - *Mal pris ou pas pris du tout*
- Afficher un résumé lisible des points d'attention (ex. : oublis fréquents le soir, décalages d'horaires réguliers).

### 4.2 Vue détaillée (destinée au personnel médical)
- Afficher les données brutes collectées, organisées par **jour** (ordre chronologique ou antéchronologique).
- Pour chaque jour, lister les médicaments triés par plage : `Matin`, `Midi`, `Soir`, `Coucher`.
- Colonnes / informations à afficher : Médicament & dosage, Statut (`Pris` / `Non pris` / `En réserve`), Heure réelle de prise (horodatage), Écart éventuel.
- Prévoir une présentation propre, facile à consulter en rendez-vous médical (et imprimable / exportable si pertinent).

---

## 5. Architecture & Ergonomie (UI / UX)

### 5.1 Navigation (Menu utilisateur)
- Ajouter l'accès au module de gestion des ordonnances (**« Mes ordonnances »**) dans le menu utilisateur, juste après **« Profil & Réglages patiente »**.
- Ajouter l'accès au module de rapport (**« Rapport de traitement »**) dans le menu utilisateur, juste après **« Mes ordonnances »**.

### 5.2 Intégration du Semainier
- Utiliser la **page déjà existante** pour le semainier afin d'y implémenter le module.
- **Mode Mobile (smartphone)** : conserver l'UI / UX actuelle telle quelle.
- **Mode Desktop** : diviser l'écran verticalement (dans le sens de la hauteur) en **50 / 50** :
  - **Haut (50 %)** : Module Semainier.
  - **Bas (50 %)** : État général du jour et Statistiques.

---

## 6. Livrables attendus
1. Schéma de base de données (ordonnances, médicaments, référentiel Swissmedic, prises horodatées, paramètres de notification).
2. Script / service d'import et de recherche floue sur la liste Swissmedic (avec résolution par code GTIN).
3. Prompt système & endpoint de l'agent IA pour l'extraction JSON stricte des ordonnances et pour l'analyse de la vue synthétique du rapport.
4. Implémentation des interfaces UI (upload/photo, écran de validation, modale de comparaison, scan code-barres, semainier desktop 50/50 & mobile, rapport double vue).
5. Tâche planifiée (cron / worker) pour le calcul des stocks et l'envoi des alertes e-mail avant rupture.