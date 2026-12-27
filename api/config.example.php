<?php
declare(strict_types=1);

/**
 * Copiez ce fichier vers `api/config.php` sur votre hébergement Infomaniak
 * et renseignez vos identifiants réels (NE JAMAIS commiter `api/config.php`).
 */
return [
    'db' => [
        'host' => 'xxxx.myd.infomaniak.com',
        'port' => 3306,
        'name' => 'vitals_db',
        'user' => 'vitals_user',
        'pass' => 'CHANGEZ_MOI_MOT_DE_PASSE_DB',
        'charset' => 'utf8mb4',
    ],
    'jwt' => [
        // Générez une clé aléatoire longue (>= 64 caractères)
        'secret' => 'CHANGEZ_MOI_CLE_SECRETE_ALEATOIRE_64_CARACTERES_MINIMUM',
        'ttl_seconds' => 60 * 60 * 24 * 14, // 14 jours
    ],
    'cors' => [
        // Liste des origines autorisées (ou ['*'] en développement)
        'allowed_origins' => [
            'https://vitals.mondomaine.ch',
            'http://localhost:5173',
        ],
    ],
    'app_url' => 'https://vitals.mondomaine.ch',
    'smtp' => [
        'host' => 'mail.infomaniak.com',
        'port' => 465,
        'user' => 'alertes@mondomaine.ch',
        'pass' => 'CHANGEZ_MOI_MOT_DE_PASSE_SMTP',
        'from_email' => 'alertes@mondomaine.ch',
        'from_name' => 'Vitals Alertes',
    ],
];
