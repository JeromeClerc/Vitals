<?php
declare(strict_types=1);

function formatUserResponse(array $row): array
{
    return [
        'uid' => $row['id'],
        'email' => $row['email'],
        'displayName' => $row['display_name'] ?: null,
        'accountType' => $row['account_type'],
        'organizationId' => $row['organization_id'] ?: null,
        'organizationName' => $row['organization_name'] ?? null,
        'orgRole' => $row['org_role'] ?: null,
        'isLocalMode' => false,
    ];
}

function handleAuthRoutes(PDO $pdo, array $config, string $method, array $segments): bool
{
    if (($segments[0] ?? '') !== 'auth') {
        return false;
    }

    $action = $segments[1] ?? '';

    if ($method === 'POST' && $action === 'register') {
        $body = Http::body();
        $email = strtolower(trim((string) ($body['email'] ?? '')));
        $password = (string) ($body['password'] ?? '');
        $displayName = trim((string) ($body['displayName'] ?? ''));
        $accountType = (string) ($body['accountType'] ?? 'private');
        $organizationName = trim((string) ($body['organizationName'] ?? ''));
        $inviteToken = trim((string) ($body['inviteToken'] ?? ''));

        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            Http::error("Le format de l'adresse e-mail est invalide.", 422);
        }
        if (strlen($password) < 6) {
            Http::error('Le mot de passe doit contenir au moins 6 caractères.', 422);
        }
        if (!in_array($accountType, ['organization', 'independent', 'private'], true)) {
            Http::error('Type de compte invalide.', 422);
        }

        $existsStmt = $pdo->prepare('SELECT id FROM users WHERE email = ? LIMIT 1');
        $existsStmt->execute([$email]);
        if ($existsStmt->fetch()) {
            Http::error('Cette adresse e-mail est déjà associée à un compte existant.', 409);
        }

        $userId = Database::uuid('usr');
        $passwordHash = password_hash($password, PASSWORD_BCRYPT);
        $orgId = null;
        $orgNameResolved = null;
        $orgRole = null;

        $pdo->beginTransaction();
        try {
            if ($inviteToken !== '') {
                $invStmt = $pdo->prepare(
                    "SELECT i.*, o.name AS org_name
                     FROM organization_invitations i
                     JOIN organizations o ON o.id = i.organization_id
                     WHERE i.token = ? AND i.status = 'pending' AND i.expires_at > NOW()
                     LIMIT 1"
                );
                $invStmt->execute([$inviteToken]);
                $inv = $invStmt->fetch();
                if (!$inv) {
                    $pdo->rollBack();
                    Http::error("Lien d'invitation invalide ou expiré.", 400);
                }
                if (strtolower($inv['email']) !== $email) {
                    $pdo->rollBack();
                    Http::error("Cette invitation correspond à l'adresse " . $inv['email'] . '.', 400);
                }

                $accountType = 'organization';
                $orgId = $inv['organization_id'];
                $orgNameResolved = $inv['org_name'];
                $orgRole = $inv['role'];

                $pdo->prepare("UPDATE organization_invitations SET status = 'accepted' WHERE id = ?")
                    ->execute([$inv['id']]);
            } elseif ($accountType === 'organization') {
                if ($organizationName === '') {
                    $pdo->rollBack();
                    Http::error("Veuillez renseigner le nom de l'entreprise ou du cabinet.", 422);
                }
                $orgId = Database::uuid('org');
                $orgNameResolved = $organizationName;
                $orgRole = 'admin';
                $pdo->prepare('INSERT INTO organizations (id, name) VALUES (?, ?)')
                    ->execute([$orgId, $orgNameResolved]);
            }

            $pdo->prepare(
                'INSERT INTO users (id, email, password_hash, display_name, account_type, organization_id, org_role)
                 VALUES (?, ?, ?, ?, ?, ?, ?)'
            )->execute([$userId, $email, $passwordHash, $displayName, $accountType, $orgId, $orgRole]);

            $pdo->commit();
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            Http::error('Erreur lors de la création du compte : ' . $e->getMessage(), 500);
        }

        $token = Jwt::encode(['sub' => $userId], $config['jwt']['secret'], (int) $config['jwt']['ttl_seconds']);
        Http::json([
            'token' => $token,
            'user' => [
                'uid' => $userId,
                'email' => $email,
                'displayName' => $displayName ?: null,
                'accountType' => $accountType,
                'organizationId' => $orgId,
                'organizationName' => $orgNameResolved,
                'orgRole' => $orgRole,
                'isLocalMode' => false,
            ],
        ], 201);
    }

    if ($method === 'POST' && $action === 'login') {
        $body = Http::body();
        $email = strtolower(trim((string) ($body['email'] ?? '')));
        $password = (string) ($body['password'] ?? '');

        $stmt = $pdo->prepare(
            'SELECT u.*, o.name AS organization_name
             FROM users u
             LEFT JOIN organizations o ON o.id = u.organization_id
             WHERE u.email = ? LIMIT 1'
        );
        $stmt->execute([$email]);
        $user = $stmt->fetch();

        if (!$user || !password_verify($password, $user['password_hash'])) {
            Http::error('Identifiants incorrects. Vérifiez votre adresse e-mail et votre mot de passe.', 401);
        }

        $token = Jwt::encode(['sub' => $user['id']], $config['jwt']['secret'], (int) $config['jwt']['ttl_seconds']);
        Http::json([
            'token' => $token,
            'user' => formatUserResponse($user),
        ]);
    }

    if ($method === 'GET' && $action === 'me') {
        $user = Http::requireAuth($pdo, $config);
        Http::json(['user' => formatUserResponse($user)]);
    }

    if ($method === 'POST' && $action === 'logout') {
        Http::json(['ok' => true]);
    }

    if ($method === 'POST' && $action === 'reset-password') {
        $body = Http::body();
        $email = strtolower(trim((string) ($body['email'] ?? '')));
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            Http::error('Veuillez indiquer une adresse e-mail valide.', 422);
        }
        // Réponse neutre pour ne pas divulguer l'existence d'un compte
        Http::json([
            'ok' => true,
            'message' => 'Si un compte correspond à cette adresse, un e-mail de réinitialisation a été envoyé.',
        ]);
    }

    return false;
}
