# Module ordonnance
Nous allons développer de nouveaux modules qui permettront d'ajouter et de gérer les ordonnances médicales. Chaque ordonnance permet de générer/compléter un semainier pour le suivi de la prise des médicaments.

## Objectif
Ces nouveaux modules doivent permettrent 
- D'ajouter et gérer les ordonnances médicales.
- Etablir un semainier et de suivre la prise du traitement.
- De suivre le stock de médicaments
- De fournir des rapport sur la prise du traitement. Régularité, conformité, etc...

### Module - Ordonnance

*Ajouter une ordonnance*

- Prendre en photo l'ordonnance avec le téléphone directement
- Uploader un/des fichiers PDF ou image (JPG, PNG)

*Traitement de l'ordonnance une fois ajoutée*

- Récupération des médicaments et posologies.
- Récupération du médecin qui a prescrit l'ordonnance.
- Récupération de la date d'émission de l'ordonnance.
- Récupération de la portée de l'ordonnance (1 traitement, renouvelable N fois, etc).
- Si la portée de l'ordonnance est manquante, appliquer "1 traitement" par défaut.
- Afficher la liste des médicaments, les posologies, médecin, date et portée pour relecture. RIEN n'est fait de plus tant que l'utilisateur n'a pas validé l'ordonnance.

*Une fois l'ordonnance validée*

- Générer un semainier.

*Gestion des ordonnances*

- Lorsqu'une ordonnance pour 1 traitement a été prise entièrement, elle passe en mode archive et n'est plus active. Juste consultable.
- Une ordonnance en cours de traitement ou renouvelable est active tant que le traitement n'est pas terminé ou qu'on est pas arrivé au terme de la période de renouvellement.
- Une ordonnance active peut être éditable :
  - Modifier une posologie
  - Supprimer un médicament
- Pour chaque médicament, on affiche une icône code barre qui permet de prendre en photo le code barre sur la boîte du médicament pour récupérer les informations comme le nombre de comprimées. Ces informations seront utilisée pour envoyer des notifications par e-mail lorsque la/les boîtes arrivent vides, afin de ne jamais se retrouver à court.

*Lorsqu'on ajoute une ordonnance*

- Si les médicaments sur la nouvelle ordonnance sont déjà présent sur une précédente, il s'agit sûrement d'une modification du traîtement. 
  - Afficher un modale de comparaison afin que l'utilisateur valide la bonne posologie.
- Si les médicaments sont nouveaux, on les intègrent dans le semainier.

### Module - Semainier

*Semainier*

- Par défaut, on affiche le jour courant avec les médicaments à prendre aux plages [matin | midi | soir | coucher]
- Pour chaque plage, afficher la liste des médicaments à prendre. Ajouter une petite icône (i) info pour chaque médicament sur lequelle cliquer (mobile) ou survol (desktop) pour afficher une infobulle avec des détails de la prise du médicament. Par ex: Avant le repas. Au milieu du repas, etc..
- Pour chaque médicament, ajoute une cas à cocher pour indiquer qu'il a été pris. Enregistre un horodatage (date + heure) pour contrôler la régularité de la prise du traitement par un tiers.
- Par défaut, le semainier s'affiche au jour courant avec une navigation de jour en jour en avant et en arrière
- On doit pouvoir afficher le semainier pour une semaine ou un mois entier. Toujours avec une navigation semaine avant/suivant et idem pour l'affiche en mois.

### Module - Rapport de traitement
Le rapport de traitement se compose de deux vues.
- Vue synthétique
  - Cette vue donne une indication sur le sérieux de la prise de traitement. Récupère les posologies, les indications de la prise du médicament, si oui ou non, l'horodatage de la prise en regard de ce qui est prévu par l'ordonnance, etc... Toutes ses données doivent être analysée par un agent IA qui va définir si le traitement est bien pris, pris avec quelques écarts, pris avec beaucoup d'écarts, mal ou pas pris du tout.
  - Cette vue est destinée au patient et aux proches non professionnel de santé pour s'assurer que dans l'ensemble le traitement est bien suivi.
- Vue détaillé
  - Cette vue donne une vue brute des données collectées. Une liste par jour, la liste des médicaments triés par matin, midi, soir et couché. Si pris ou non, l'heure de prise, etc...
  - Cette vue est plutôt destinée au personnel médicale.

## Architecture
- L'accès au module de gestion des ordonnances ce fait depuis le menu utilisateur, juste après "Profil & Réglages patiente".
- L'accès au module de rapport de traitement ce fait depuis le menu utilisateur, juste après "Mes ordonnances".
- On a déjà introduit une page pour le semainier. On va l'utiliser et y implémenter le module.
- En mode mobile (smartphone), on garde l'UI/UX telle qu'elle.
- En mode desktop :
  - Sépare en deux dans le sens de la hauteur à 50/50.
  - Semainier en haut.
  - Etat général du jour et Statistiques en bas.
