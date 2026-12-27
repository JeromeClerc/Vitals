<?php
declare(strict_types=1);

function handleOrganizationRoutes(PDO $pdo, array $config, string $method, array $segments): bool
{
    if (($segments[0] ?? '') !== 'organization') {
        return false;
    }

    $user = Http::requireAuth($pdo, $config);
    if ($user['account_type'] !== 'organization' || empty($user['organization_id'])) {
        Http::error('Fonctionnalité réservée aux comptes Entreprise / Organisation.', 403);
    }

    $orgId = (string) $user['organization_id'];
    $sub = $segments[1] ?? '';

    // GET /organization/members -> liste des soignants + invitations en attente
    if ($method === 'GET' && $sub === 'members') {
        $membersStmt = $pdo->prepare(
            'SELECT id, email, display_name, org_role, created_at
             FROM users
             WHERE organization_id = ?
             ORDER BY display_name ASC, email ASC'
        );
        $membersStmt->execute([$orgId]);
        $members = array_map(static fn (array $r): array => [
            'id' => $r['id'],
            'email' => $r['email'],
            'displayName' => $r['display_name'] ?: $r['email'],
            'role' => $r['org_role'] ?: 'caregiver',
            'createdAt' => $r['created_at'],
        ], $membersStmt->fetchAll());

        $invStmt = $pdo->prepare(
            "SELECT id, email, role, token, status, expires_at, created_at
             FROM organization_invitations
             WHERE organization_id = ? AND status = 'pending'
             ORDER BY created_at DESC"
        );
        $invStmt->execute([$orgId]);
        $invitations = array_map(static fn (array $r): array => [
            'id' => $r['id'],
            'email' => $r['email'],
            'role' => $r['role'],
            'token' => $r['token'],
            'status' => $r['status'],
            'expiresAt' => $r['expires_at'],
            'createdAt' => $r['created_at'],
        ], $invStmt->fetchAll());

        Http::json([
            'organization' => [
                'id' => $orgId,
                'name' => $user['organization_name'] ?? '',
            ],
            'members' => $members,
            'invitations' => $invitations,
        ]);
    }

    // POST /organization/invitations -> inviter un soignant par e-mail
    if ($method === 'POST' && $sub === 'invitations') {
        if (!Http::canManagePatients($user)) {
            Http::error('Seuls les administrateurs ou responsables peuvent inviter des soignants.', 403);
        }

        $body = Http::body();
        $email = strtolower(trim((string) ($body['email'] ?? '')));
        $role = (string) ($body['role'] ?? 'caregiver');

        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            Http::error("Adresse e-mail d'invitation invalide.", 422);
        }
        if (!in_array($role, ['admin', 'manager', 'caregiver'], true)) {
            Http::error('Rôle invalide.', 422);
        }
        if ($role === 'admin' && $user['org_role'] !== 'admin') {
            Http::error('Seul un administrateur peut attribuer le rôle Administrateur.', 403);
        }

        $invId = Database::uuid('inv');
        $token = bin2hex(random_bytes(24));
        $expiresAt = gmdate('Y-m-d H:i:s', time() + 60 * 60 * 24 * 7);

        $pdo->prepare(
            'INSERT INTO organization_invitations (id, organization_id, email, role, token, status, invited_by_user_id, expires_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        )->execute([$invId, $orgId, $email, $role, $token, 'pending', $user['id'], $expiresAt]);

        $appUrl = rtrim((string) ($config['app_url'] ?? ''), '/');
        $inviteUrl = $appUrl . '/?invite=' . urlencode($token);
        $orgName = (string) ($user['organization_name'] ?? 'Vitals');

        $mailBody = "Bonjour,\n\n"
            . "Vous avez été invité(e) à rejoindre l'espace Vitals de « {$orgName} ».\n\n"
            . "Pour créer votre compte soignant, ouvrez le lien suivant (valable 7 jours) :\n"
            . "{$inviteUrl}\n\n"
            . "Ou saisissez le code d'invitation lors de l'inscription : {$token}\n\n"
            . "— Vitals (Suivi clinique en Suisse)";

        Mailer::send(
            $config['smtp'] ?? [],
            $email,
            "[Vitals] Invitation à rejoindre {$orgName}",
            $mailBody
        );

        Http::json([
            'invitation' => [
                'id' => $invId,
                'email' => $email,
                'role' => $role,
                'token' => $token,
                'status' => 'pending',
                'expiresAt' => $expiresAt,
                'inviteUrl' => $inviteUrl,
            ],
        ], 201);
    }

    // PATCH /organization/members/:id/role -> modifier le rôle d'un soignant
    if ($method === 'PATCH' && $sub === 'members' && isset($segments[2]) && ($segments[3] ?? '') === 'role') {
        if ($user['org_role'] !== 'admin') {
            Http::error('Seul un administrateur peut modifier les rôles.', 403);
        }
        $targetId = $segments[2];
        $body = Http::body();
        $role = (string) ($body['role'] ?? '');
        if (!in_array($role, ['admin', 'manager', 'caregiver'], true)) {
            Http::error('Rôle invalide.', 422);
        }

        $stmt = $pdo->prepare('UPDATE users SET org_role = ? WHERE id = ? AND organization_id = ?');
        $stmt->execute([$role, $targetId, $orgId]);
        Http::json(['ok' => true]);
    }

    // DELETE /organization/members/:id -> retirer un soignant
    if ($method === 'DELETE' && $sub === 'members' && isset($segments[2])) {
        if ($user['org_role'] !== 'admin') {
            Http::error('Seul un administrateur peut retirer un soignant.', 403);
        }
        $targetId = $segments[2];
        if ($targetId === $user['id']) {
            Http::error('Vous ne pouvez pas retirer votre propre compte administrateur.', 400);
        }

        $pdo->prepare('UPDATE patients SET assigned_user_id = ? WHERE organization_id = ? AND assigned_user_id = ?')
            ->execute([$user['id'], $orgId, $targetId]);
        $pdo->prepare('DELETE FROM users WHERE id = ? AND organization_id = ?')
            ->execute([$targetId, $orgId]);
        Http::json(['ok' => true]);
    }

    // DELETE /organization/invitations/:id -> révoquer une invitation
    if ($method === 'DELETE' && $sub === 'invitations' && isset($segments[2])) {
        if (!Http::canManagePatients($user)) {
            Http::error('Accès refusé.', 403);
        }
        $pdo->prepare("UPDATE organization_invitations SET status = 'revoked' WHERE id = ? AND organization_id = ?")
            ->execute([$segments[2], $orgId]);
        Http::json(['ok' => true]);
    }

    return false;
}
