# Numéros de versions

## Modification du footer à faire une seule fois
Dans le footer de l'application, il y a une mention "Vitals SaaS". Remplace "SaaS" par le numéro de version que tu récupères depuis package.json.

## Mise à jour du numéro de version
Garde ces instructions dans ta mémoire de travail. Tu vas les appliquer à chaque fois que nous ferons des modifications dans ce projet.

### A chaque modifications
- Incrémente le numéron de version dans package.json
- Règles d'incrémentation (n.x.y) :
  - y + 0.0.1 si :
    - Corrections de bugs
    - Modifications mineures
    - Changements de couleurs
    - Modification de mise en page
  - x + 0.1.0 si :
    - Modifications importantes
    - Ajout de fonctionnalités
  - n + 1.0.0 si :
    - Modifications profondes de l'UI/UX
    - Modifications profondes de logiques métier
    - Modifications prodondes des paradigmes de programmations
    - Modifications prodondes de l'architecture logiciel ou structure des données
    - Toujours me demander confirmation avant d'appliquer cette incrémentation
  - Aucune limite pour x ou y (n.3628.74830 tout à fait possible)
  - Si x est incrémenté, y n'est pas remis à 0
  - Si n est incrémenté, x et Y ne sont pas remis à 0
  - En cas de doute sur quelle valeur incrémenter. Demande moi.
