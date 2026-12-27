<?php
declare(strict_types=1);

final class Http
{
    public static function applyCors(array $corsConfig): void
    {
        $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
        $allowed = $corsConfig['allowed_origins'] ?? ['*'];

        if (in_array('*', $allowed, true)) {
            header('Access-Control-Allow-Origin: *');
        } elseif ($origin !== '' && in_array($origin, $allowed, true)) {
            header('Access-Control-Allow-Origin: ' . $origin);
            header('Vary: Origin');
        }

        header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');
        header('Access-Control-Allow-Headers: Content-Type, Authorization');
        header('Content-Type: application/json; charset=utf-8');

        if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
            http_response_code(204);
            exit;
        }
    }

    public static function json(mixed $data, int $status = 200): never
    {
        http_response_code($status);
        echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        exit;
    }

    public static function error(string $message, int $status = 400): never
    {
        self::json(['error' => $message], $status);
    }

    public static function body(): array
    {
        $raw = file_get_contents('php://input');
        if ($raw === false || trim($raw) === '') {
            return [];
        }
        $decoded = json_decode($raw, true);
        return is_array($decoded) ? $decoded : [];
    }

    public static function getBearerToken(): ?string
    {
        $header = $_SERVER['HTTP_AUTHORIZATION']
            ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION']
            ?? '';

        if ($header === '' && function_exists('apache_request_headers')) {
            $headers = apache_request_headers();
            $header = $headers['Authorization'] ?? $headers['authorization'] ?? '';
        }

        if (preg_match('/Bearer\s+(\S+)/i', $header, $matches)) {
            return $matches[1];
        }
        return null;
    }

    public static function requireAuth(PDO $pdo, array $config): array
    {
        $token = self::getBearerToken();
        if (!$token) {
            self::error('Authentification requise.', 401);
        }

        $claims = Jwt::decode($token, $config['jwt']['secret']);
        if (!$claims || empty($claims['sub'])) {
            self::error('Session expirée ou jeton invalide.', 401);
        }

        $stmt = $pdo->prepare(
            'SELECT u.id, u.email, u.display_name, u.account_type, u.organization_id, u.org_role,
                    o.name AS organization_name
             FROM users u
             LEFT JOIN organizations o ON o.id = u.organization_id
             WHERE u.id = ? LIMIT 1'
        );
        $stmt->execute([$claims['sub']]);
        $user = $stmt->fetch();

        if (!$user) {
            self::error('Compte utilisateur introuvable.', 401);
        }

        return $user;
    }

    /**
     * Vérifie que l'utilisateur a le droit de consulter/saisir les données d'un patient donné.
     */
    public static function assertPatientAccess(PDO $pdo, array $user, string $patientId): array
    {
        $stmt = $pdo->prepare('SELECT * FROM patients WHERE id = ? LIMIT 1');
        $stmt->execute([$patientId]);
        $patient = $stmt->fetch();

        if (!$patient) {
            self::error('Patient introuvable.', 404);
        }

        if ($user['account_type'] === 'organization') {
            if ($patient['organization_id'] !== $user['organization_id']) {
                self::error('Accès refusé à ce dossier patient.', 403);
            }
            return $patient;
        }

        if ($patient['owner_user_id'] !== $user['id']) {
            self::error('Accès refusé à ce dossier patient.', 403);
        }

        return $patient;
    }

    public static function canManagePatients(array $user): bool
    {
        if ($user['account_type'] !== 'organization') {
            return true;
        }
        return in_array($user['org_role'], ['admin', 'manager'], true);
    }
}
