# Vitals SQL
Pour que Vitals puisse être proposé à des professionnels de la santé en Suisse. Je dois adapter le fonctionnement de l'application pour que les données soient sauvées sur un serveur en Suisse. L'idée est d'héberger sur un serveur mutualisé Infomaniak pour garantir la géolocalisation des serveurs.
Nous allons supprimer tout ce qui est lié à Firebase pour s'orienter vers une base de données MarinaDB pour stocker les données et les comptes utilisateurs et patients. Une API Rest PHP pour faire le lien entre ReactJS et la base de données. Des CRON job pour les contrôles de stocks et ce qu'il faut pour envoyer automatiquement des e-mails de notifications (Exemple : commande de matériel manquant).

## Objectif
A conserver strictement en l'état
- le socle architectural ReactJS
- le design
- l'UI en place
- l'UX en place
- Toutes les fonctionnalités en place.

A convertir
- Toutes interractions avec Firebase vers une base MarinaDB à travers une API Rest PHP.
- Toutes interractions avec Firebase pour la gestion des connexions des utilisateurs.

## Nouvelle architecture utilisateurs
Nous allons en profiter pour modifier la façon dont les comptes utilisateurs et patients sont gérés.
Nous allons mettre en place trois types de comptes principaux :
- Entreprises / organisations
- Professionnel indépendant
- Proche aidant / privé

*Entreprises / organisations* : Une société ou groupement de professionnels peuvent créer un compte entreprise, qui gère des comptes indépendants, qui dispose d'une liste de patients. Par exemple :
- Cabinet d'infirmières
  - Infirmière 1
  - Infirmière 2
  - Infirmière 3
  - ...

Dans cette configuration, les patients sont visibles par tout le monde. Ils sont attribués à un professionnel qui en a la charge, mais qui peut tout à fait l'attribuer à un collègue au besoin.

Une fois que le compte entreprise est créé, on invite les professionnels par leur e-mail.

Un système de rôles permet de gérer la liste des patients. Ajouter, supprimer, modifier, etc... Sans les bons rôles, on ne peut que consulter les profils patients et saisir les données de santé.

*Professionnel indépendant* : Une infirmière libérale qui dispose d'une liste de patients dont elle s'occupe.

*Proche aidant / privé* : un parent (enfants, neveu, femme, etc) qui s'occupe d'un parent ou de ses parents. Il dispose donc de 2 patients.

## Pages modifiées

### Login / Création de comptes
- Création de compte (e-mail / mot de passe)
- Sélection du type de compte (Entreprise/Indépendant/Particulier)

## Pages nouvelles

### Type de comptes Entreprises

*Page de gestion des soignants*

- Invitation des soignants via leur e-mails
- Attribution des rôles

*Page de gestion des patients*

- Gestion des patients (ajouter, modifier, supprimer)
- Visualisation des patients
  - Une page avec le patients no 1 par ordre alphabétique du nom de famille.
    - Visualisation de l'état général.
    - Visualisation des statistiques.
    - Visualisation des semainiers.
  - Un champ de recherche sur le nom ou prénom pour retrouver un patient.
  - Scroll horizontale (swipe) pour naviguer entre les patients, triés par ordre alphabétique.

### Type de comptes Indépendants

*Page de gestion des patients*

- Gestion des patients (ajouter, modifier, supprimer)
- Visualisation des patients
  - Une page avec le patients no 1 par ordre alphabétique du nom de famille.
    - Visualisation de l'état général.
    - Visualisation des statistiques.
    - Visualisation des semainiers.
  - Un champ de recherche sur le nom ou prénom pour retrouver un patient.
  - Scroll horizontale (swipe) pour naviguer entre les patients, triés par ordre alphabétique.
- Sélection des paramètres vitaux à suivre. (case à cocher pour activer pression, glycémie, etc...)
- Saisie des paramètres vitaux sélectionnées.