<?php
declare(strict_types=1);

function handleMedicationsRoutes(PDO $pdo, array $config, string $method, array $segments): bool
{
    if (($segments[0] ?? '') !== 'patients' || empty($segments[1])) {
        return false;
    }

    $resource = $segments[2] ?? '';
    if (!in_array($resource, ['medications-bundle', 'prescriptions', 'intakes', 'stock-notifications'], true)) {
        return false;
    }

    $user = Http::requireAuth($pdo, $config);
    $patientId = $segments[1];
    Http::assertPatientAccess($pdo, $user, $patientId);
    $itemId = $segments[3] ?? null;

    // GET /patients/:id/medications-bundle
    if ($method === 'GET' && $resource === 'medications-bundle') {
        $pStmt = $pdo->prepare('SELECT * FROM prescriptions WHERE patient_id = ? ORDER BY date_emission DESC');
        $pStmt->execute([$patientId]);
        $prescriptions = array_map(static fn (array $r): array => [
            'id' => $r['id'],
            'medecin' => $r['medecin'],
            'date_emission' => $r['date_emission'],
            'portee' => $r['portee'],
            'status' => $r['status'],
            'sourceFileName' => $r['source_file_name'] ?: null,
            'medicaments' => json_decode((string) $r['medicaments_json'], true) ?: [],
            'createdAt' => $r['created_at_iso'],
            'updatedAt' => $r['updated_at_iso'],
            'archivedAt' => $r['archived_at_iso'] ?: null,
        ], $pStmt->fetchAll());

        $iStmt = $pdo->prepare('SELECT * FROM medication_intakes WHERE patient_id = ? ORDER BY taken_at_iso DESC');
        $iStmt->execute([$patientId]);
        $intakeLogs = array_map(static fn (array $r): array => [
            'id' => $r['id'],
            'prescriptionId' => $r['prescription_id'],
            'medicationId' => $r['medication_id'],
            'medicationName' => $r['medication_name'],
            'dosage' => $r['dosage'],
            'date' => $r['intake_date'],
            'moment' => $r['moment'],
            'quantite' => (float) $r['quantite'],
            'en_reserve' => (bool) $r['en_reserve'],
            'takenAt' => $r['taken_at_iso'],
            'note' => $r['note'] ?: null,
        ], $iStmt->fetchAll());

        $nStmt = $pdo->prepare('SELECT * FROM stock_notification_settings WHERE patient_id = ? LIMIT 1');
        $nStmt->execute([$patientId]);
        $nRow = $nStmt->fetch();
        $notificationSettings = $nRow ? [
            'enabled' => (bool) $nRow['enabled'],
            'email' => $nRow['email'],
            'alertDaysBeforeRunout' => (int) $nRow['alert_days_before_runout'],
            'reserveLowThreshold' => (int) $nRow['reserve_low_threshold'],
            'updatedAt' => $nRow['updated_at_iso'] ?: null,
        ] : [
            'enabled' => true,
            'email' => '',
            'alertDaysBeforeRunout' => 6,
            'reserveLowThreshold' => 4,
        ];

        Http::json([
            'prescriptions' => $prescriptions,
            'intakeLogs' => $intakeLogs,
            'notificationSettings' => $notificationSettings,
        ]);
    }

    // POST /patients/:id/prescriptions (upsert batch: 1 ou plusieurs ordonnances si résolution de doublons)
    if ($resource === 'prescriptions' && ($method === 'POST' || $method === 'PUT')) {
        $body = Http::body();
        $list = isset($body['prescriptions']) && is_array($body['prescriptions'])
            ? $body['prescriptions']
            : [$body['prescription'] ?? $body];

        $pdo->beginTransaction();
        try {
            $stmt = $pdo->prepare(
                'REPLACE INTO prescriptions
                 (id, patient_id, medecin, date_emission, portee, status, source_file_name, medicaments_json, created_at_iso, updated_at_iso, archived_at_iso)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            );
            foreach ($list as $presc) {
                $stmt->execute([
                    (string) $presc['id'],
                    $patientId,
                    (string) ($presc['medecin'] ?? ''),
                    (string) ($presc['date_emission'] ?? gmdate('Y-m-d')),
                    (string) ($presc['portee'] ?? '1 traitement'),
                    (string) ($presc['status'] ?? 'active'),
                    $presc['sourceFileName'] ?? null,
                    json_encode($presc['medicaments'] ?? [], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                    (string) ($presc['createdAt'] ?? gmdate('c')),
                    (string) ($presc['updatedAt'] ?? gmdate('c')),
                    $presc['archivedAt'] ?? null,
                ]);
            }
            $pdo->commit();
            Http::json(['ok' => true]);
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            Http::error('Erreur enregistrement ordonnance : ' . $e->getMessage(), 500);
        }
    }

    if ($resource === 'prescriptions' && $method === 'DELETE' && $itemId) {
        $pdo->prepare('DELETE FROM prescriptions WHERE patient_id = ? AND id = ?')->execute([$patientId, $itemId]);
        Http::json(['ok' => true]);
    }

    // POST /patients/:id/intakes/toggle (atomique: met à jour l'ordonnance + insère/supprime la prise)
    if ($resource === 'intakes' && $method === 'POST' && $itemId === 'toggle') {
        $body = Http::body();
        $presc = $body['prescription'] ?? null;
        $action = (string) ($body['action'] ?? 'check');
        $log = $body['log'] ?? null;
        $deleteLogId = $body['deleteLogId'] ?? null;

        if (!is_array($presc)) {
            Http::error('Ordonnance manquante.', 422);
        }

        $pdo->beginTransaction();
        try {
            $pdo->prepare(
                'UPDATE prescriptions
                 SET medicaments_json = ?, status = ?, updated_at_iso = ?, archived_at_iso = ?
                 WHERE id = ? AND patient_id = ?'
            )->execute([
                json_encode($presc['medicaments'] ?? [], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                (string) ($presc['status'] ?? 'active'),
                (string) ($presc['updatedAt'] ?? gmdate('c')),
                $presc['archivedAt'] ?? null,
                (string) $presc['id'],
                $patientId,
            ]);

            if ($action === 'uncheck' && $deleteLogId) {
                $pdo->prepare('DELETE FROM medication_intakes WHERE id = ? AND patient_id = ?')
                    ->execute([$deleteLogId, $patientId]);
            } elseif (is_array($log)) {
                $pdo->prepare(
                    'REPLACE INTO medication_intakes
                     (id, patient_id, prescription_id, medication_id, medication_name, dosage, intake_date, moment, quantite, en_reserve, taken_at_iso, note)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
                )->execute([
                    (string) $log['id'],
                    $patientId,
                    (string) $log['prescriptionId'],
                    (string) $log['medicationId'],
                    (string) $log['medicationName'],
                    (string) ($log['dosage'] ?? ''),
                    (string) $log['date'],
                    (string) $log['moment'],
                    (float) ($log['quantite'] ?? 1),
                    !empty($log['en_reserve']) ? 1 : 0,
                    (string) $log['takenAt'],
                    $log['note'] ?? null,
                ]);
            }

            $pdo->commit();
            Http::json(['ok' => true]);
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            Http::error('Erreur mise à jour prise : ' . $e->getMessage(), 500);
        }
    }

    // PUT /patients/:id/stock-notifications
    if ($resource === 'stock-notifications' && ($method === 'PUT' || $method === 'POST')) {
        $body = Http::body();
        $pdo->prepare(
            'INSERT INTO stock_notification_settings (patient_id, enabled, email, alert_days_before_runout, reserve_low_threshold, updated_at_iso)
             VALUES (?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
               enabled = VALUES(enabled),
               email = VALUES(email),
               alert_days_before_runout = VALUES(alert_days_before_runout),
               reserve_low_threshold = VALUES(reserve_low_threshold),
               updated_at_iso = VALUES(updated_at_iso)'
        )->execute([
            $patientId,
            !empty($body['enabled']) ? 1 : 0,
            trim((string) ($body['email'] ?? '')),
            max(1, min(30, (int) ($body['alertDaysBeforeRunout'] ?? 6))),
            max(1, min(50, (int) ($body['reserveLowThreshold'] ?? 4))),
            gmdate('c'),
        ]);
        Http::json(['ok' => true]);
    }

    return false;
}
