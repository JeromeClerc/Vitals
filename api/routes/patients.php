<?php
declare(strict_types=1);

function mapPatientRow(array $row): array
{
    $profile = json_decode((string) $row['profile_json'], true) ?: [];
    $tracked = json_decode((string) $row['tracked_vitals_json'], true);
    if (!is_array($tracked) || count($tracked) === 0) {
        $tracked = ['bp', 'glucose', 'spo2', 'temperature', 'weight'];
    }

    return [
        'id' => $row['id'],
        'ownerUserId' => $row['owner_user_id'],
        'organizationId' => $row['organization_id'] ?: null,
        'assignedUserId' => $row['assigned_user_id'] ?: null,
        'assignedUserName' => $row['assigned_user_name'] ?? null,
        'trackedVitals' => $tracked,
        'profile' => array_merge($profile, [
            'id' => $row['id'],
            'firstName' => $row['first_name'],
            'lastName' => $row['last_name'],
            'birthDate' => $row['birth_date'] ?: ($profile['birthDate'] ?? ''),
        ]),
        'createdAt' => $row['created_at'],
        'updatedAt' => $row['updated_at'],
    ];
}

function handlePatientsRoutes(PDO $pdo, array $config, string $method, array $segments): bool
{
    if (($segments[0] ?? '') !== 'patients') {
        return false;
    }

    $user = Http::requireAuth($pdo, $config);
    $patientId = $segments[1] ?? null;
    $subAction = $segments[2] ?? null;

    // GET /patients -> triés par ordre alphabétique du nom de famille
    if ($method === 'GET' && $patientId === null) {
        if ($user['account_type'] === 'organization') {
            $stmt = $pdo->prepare(
                'SELECT p.*, COALESCE(NULLIF(u.display_name, ""), u.email) AS assigned_user_name
                 FROM patients p
                 LEFT JOIN users u ON u.id = p.assigned_user_id
                 WHERE p.organization_id = ?
                 ORDER BY p.last_name ASC, p.first_name ASC'
            );
            $stmt->execute([$user['organization_id']]);
        } else {
            $stmt = $pdo->prepare(
                'SELECT p.*, COALESCE(NULLIF(u.display_name, ""), u.email) AS assigned_user_name
                 FROM patients p
                 LEFT JOIN users u ON u.id = p.assigned_user_id
                 WHERE p.owner_user_id = ?
                 ORDER BY p.last_name ASC, p.first_name ASC'
            );
            $stmt->execute([$user['id']]);
        }

        $patients = array_map('mapPatientRow', $stmt->fetchAll());
        Http::json(['patients' => $patients]);
    }

    // POST /patients -> créer un patient
    if ($method === 'POST' && $patientId === null) {
        if (!Http::canManagePatients($user)) {
            Http::error("Votre rôle ne permet pas d'ajouter un patient.", 403);
        }

        if ($user['account_type'] === 'private') {
            $cntStmt = $pdo->prepare('SELECT COUNT(*) FROM patients WHERE owner_user_id = ?');
            $cntStmt->execute([$user['id']]);
            if ((int) $cntStmt->fetchColumn() >= 2) {
                Http::error('Un compte Proche aidant / Privé est limité à 2 patients maximum.', 403);
            }
        }

        $body = Http::body();
        $profile = is_array($body['profile'] ?? null) ? $body['profile'] : [];
        $firstName = trim((string) ($profile['firstName'] ?? $body['firstName'] ?? ''));
        $lastName = trim((string) ($profile['lastName'] ?? $body['lastName'] ?? ''));
        $birthDate = trim((string) ($profile['birthDate'] ?? $body['birthDate'] ?? '')) ?: null;

        if ($firstName === '' || $lastName === '') {
            Http::error('Le prénom et le nom de famille du patient sont obligatoires.', 422);
        }

        $tracked = is_array($body['trackedVitals'] ?? null) && count($body['trackedVitals']) > 0
            ? array_values($body['trackedVitals'])
            : ['bp', 'glucose', 'spo2', 'temperature', 'weight'];

        $id = Database::uuid('pat');
        $profile['id'] = $id;
        $profile['firstName'] = $firstName;
        $profile['lastName'] = $lastName;
        $profile['birthDate'] = $birthDate ?? '';
        $profile['updatedAt'] = gmdate('c');

        $assignedUserId = !empty($body['assignedUserId']) ? (string) $body['assignedUserId'] : $user['id'];
        $orgId = $user['account_type'] === 'organization' ? $user['organization_id'] : null;

        $pdo->prepare(
            'INSERT INTO patients (id, owner_user_id, organization_id, assigned_user_id, first_name, last_name, birth_date, profile_json, tracked_vitals_json)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )->execute([
            $id,
            $user['id'],
            $orgId,
            $assignedUserId,
            $firstName,
            $lastName,
            $birthDate,
            json_encode($profile, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            json_encode($tracked),
        ]);

        $stmt = $pdo->prepare(
            'SELECT p.*, COALESCE(NULLIF(u.display_name, ""), u.email) AS assigned_user_name
             FROM patients p
             LEFT JOIN users u ON u.id = p.assigned_user_id
             WHERE p.id = ? LIMIT 1'
        );
        $stmt->execute([$id]);
        Http::json(['patient' => mapPatientRow($stmt->fetch())], 201);
    }

    if ($patientId === null) {
        return false;
    }

    // Vérification d'accès au patient
    $existing = Http::assertPatientAccess($pdo, $user, $patientId);

    // PUT /patients/:id -> mise à jour complète du profil patient
    if ($method === 'PUT' && $subAction === null) {
        if (!Http::canManagePatients($user)) {
            Http::error('Votre rôle ne permet pas de modifier le profil patient.', 403);
        }

        $body = Http::body();
        $profile = is_array($body['profile'] ?? null) ? $body['profile'] : $body;
        $firstName = trim((string) ($profile['firstName'] ?? $existing['first_name']));
        $lastName = trim((string) ($profile['lastName'] ?? $existing['last_name']));
        $birthDate = trim((string) ($profile['birthDate'] ?? $existing['birth_date'] ?? '')) ?: null;

        $profile['id'] = $patientId;
        $profile['firstName'] = $firstName;
        $profile['lastName'] = $lastName;
        $profile['birthDate'] = $birthDate ?? '';
        $profile['updatedAt'] = gmdate('c');

        $trackedJson = isset($body['trackedVitals']) && is_array($body['trackedVitals'])
            ? json_encode(array_values($body['trackedVitals']))
            : $existing['tracked_vitals_json'];

        $pdo->prepare(
            'UPDATE patients
             SET first_name = ?, last_name = ?, birth_date = ?, profile_json = ?, tracked_vitals_json = ?
             WHERE id = ?'
        )->execute([
            $firstName,
            $lastName,
            $birthDate,
            json_encode($profile, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            $trackedJson,
            $patientId,
        ]);

        Http::json(['ok' => true]);
    }

    // PATCH /patients/:id/assign -> attribuer / réattribuer à un collègue (autorisé pour tout membre de l'entreprise)
    if ($method === 'PATCH' && $subAction === 'assign') {
        $body = Http::body();
        $assignedUserId = (string) ($body['assignedUserId'] ?? '');
        if ($user['account_type'] === 'organization' && $assignedUserId !== '') {
            $check = $pdo->prepare('SELECT id FROM users WHERE id = ? AND organization_id = ? LIMIT 1');
            $check->execute([$assignedUserId, $user['organization_id']]);
            if (!$check->fetch()) {
                Http::error("Ce soignant n'appartient pas à votre organisation.", 400);
            }
        }
        $pdo->prepare('UPDATE patients SET assigned_user_id = ? WHERE id = ?')
            ->execute([$assignedUserId ?: null, $patientId]);
        Http::json(['ok' => true]);
    }

    // PATCH /patients/:id/tracked-vitals -> activer/désactiver les constantes suivies
    if ($method === 'PATCH' && $subAction === 'tracked-vitals') {
        $body = Http::body();
        $tracked = is_array($body['trackedVitals'] ?? null) ? array_values($body['trackedVitals']) : [];
        $allowed = ['bp', 'glucose', 'spo2', 'temperature', 'weight'];
        $clean = array_values(array_intersect($tracked, $allowed));
        if (count($clean) === 0) {
            Http::error('Sélectionnez au moins un paramètre vital à suivre.', 422);
        }
        $pdo->prepare('UPDATE patients SET tracked_vitals_json = ? WHERE id = ?')
            ->execute([json_encode($clean), $patientId]);
        Http::json(['trackedVitals' => $clean]);
    }

    // DELETE /patients/:id -> supprimer un patient (cascade SQL)
    if ($method === 'DELETE' && $subAction === null) {
        if (!Http::canManagePatients($user)) {
            Http::error('Votre rôle ne permet pas de supprimer un patient.', 403);
        }
        $pdo->prepare('DELETE FROM patients WHERE id = ?')->execute([$patientId]);
        Http::json(['ok' => true]);
    }

    return false;
}
