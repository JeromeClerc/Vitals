<?php
declare(strict_types=1);

require_once __DIR__ . '/lib/Database.php';
require_once __DIR__ . '/lib/Jwt.php';
require_once __DIR__ . '/lib/Http.php';
require_once __DIR__ . '/lib/Mailer.php';
require_once __DIR__ . '/routes/auth.php';
require_once __DIR__ . '/routes/organization.php';
require_once __DIR__ . '/routes/patients.php';
require_once __DIR__ . '/routes/vitals.php';
require_once __DIR__ . '/routes/medications.php';

$configFile = __DIR__ . '/config.php';
if (!file_exists($configFile)) {
    Http::error('Configuration manquante : copiez api/config.example.php vers api/config.php.', 500);
}

$config = require $configFile;
Http::applyCors($config['cors'] ?? []);

try {
    $pdo = Database::connect($config['db']);
} catch (Throwable $e) {
    error_log('[Vitals API] Connexion MariaDB échouée : ' . $e->getMessage());
    Http::error('Impossible de se connecter à la base de données MariaDB.', 500);
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$requestUri = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$scriptDir = rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '')), '/');

if ($scriptDir !== '' && str_starts_with($requestUri, $scriptDir)) {
    $path = substr($requestUri, strlen($scriptDir));
} else {
    $path = $requestUri;
}

$segments = array_values(array_filter(explode('/', trim($path, '/')), static fn (string $s): bool => $s !== ''));

if (count($segments) === 0 || $segments[0] === 'health') {
    Http::json(['status' => 'ok', 'service' => 'Vitals SQL API', 'version' => '2.3.3']);
}

if (handleAuthRoutes($pdo, $config, $method, $segments)) {
    exit;
}
if (handleOrganizationRoutes($pdo, $config, $method, $segments)) {
    exit;
}
if (handleVitalsRoutes($pdo, $config, $method, $segments)) {
    exit;
}
if (handleMedicationsRoutes($pdo, $config, $method, $segments)) {
    exit;
}
if (handlePatientsRoutes($pdo, $config, $method, $segments)) {
    exit;
}

Http::error('Route API introuvable.', 404);
