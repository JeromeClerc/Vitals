# Déploiement Vitals SQL sur hébergement mutualisé Infomaniak (Suisse)

Cette architecture héberge **100 % des données en Suisse** (serveurs Infomaniak, MariaDB + PHP 8.1+ sans dépendance Composer).

---

## 1. Base de données MariaDB
1. Dans votre Manager Infomaniak → **Hébergement Web → Bases de données**, créez une nouvelle base MariaDB (ex. `vitals_db`) et un utilisateur dédié.
2. Ouvrez **phpMyAdmin** pour cette base, cliquez sur **Importer** et importez le fichier `database/schema.sql`.

---

## 2. Configuration de l'API REST PHP (`api/`)
1. Copiez les dossiers `api/` et `cron/` sur votre hébergement (ex. dans `/sites/vitals.mondomaine.ch/api` et `/sites/vitals.mondomaine.ch/cron`).
2. Dupliquez `api/config.example.php` en **`api/config.php`** et renseignez :
   - Les identifiants MariaDB (`host`, `name`, `user`, `pass`).
   - Une clé secrète JWT aléatoire d'au moins 64 caractères (`jwt.secret`).
   - Votre domaine dans `cors.allowed_origins` et `app_url`.
   - Vos identifiants SMTP Infomaniak (`mail.infomaniak.com`, port `465`).
3. Vérifiez que l'API répond sur `https://vitals.mondomaine.ch/api/health` → `{"status":"ok","service":"Vitals SQL API","version":"2.3.3"}`.

---

## 3. Build & Déploiement du Front-end React
1. Dans `.env` à la racine du projet :
   ```env
   VITE_API_BASE_URL=https://vitals.mondomaine.ch/api
   VITE_GEMINI_API_KEY=votre_cle_gemini_optionnelle
   VITE_GEMINI_MODEL=gemini-2.5-flash
   ```
2. Compilez le projet :
   ```bash
   npm install
   npm run build
   ```
3. Déployez le contenu du dossier `dist/` à la racine web de votre site Infomaniak (à côté du dossier `api/`).
4. Ajoutez un fichier `.htaccess` à la racine web (pour le routage SPA sans toucher `/api`) :
   ```apache
   RewriteEngine On
   RewriteCond %{REQUEST_URI} ^/api/ [NC]
   RewriteRule ^ - [L]
   RewriteCond %{REQUEST_FILENAME} !-f
   RewriteCond %{REQUEST_FILENAME} !-d
   RewriteRule ^ index.html [L]
   ```

---

## 4. Tâche planifiée CRON (Rappels de stock par e-mail)
Dans le Manager Infomaniak → **Hébergement Web → Tâches planifiées (Cron)** :
- **Fréquence** : Tous les jours à `08:00`
- **Commande** :
  ```bash
  /usr/bin/php /home/clients/VOTRE_COMPTE/sites/vitals.mondomaine.ch/cron/check_stock_alerts.php
  ```
- Vous pouvez tester le script manuellement en SSH pour vérifier la connexion MariaDB et l'envoi SMTP.
