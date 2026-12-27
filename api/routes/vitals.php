<?php
declare(strict_types=1);

function handleVitalsRoutes(PDO $pdo, array $config, string $method, array $segments): bool
{
    // Routes: /patients/:patientId/vitals-bundle | blood-pressure | vitals | heart-rates
    if (($segments[0] ?? '') !== 'patients' || empty($segments[1])) {
        return false;
    }

    $resource = $segments[2] ?? '';
    if (!in_array($resource, ['vitals-bundle', 'blood-pressure', 'vitals', 'heart-rates'], true)) {
        return false;
    }

    $user = Http::requireAuth($pdo, $config);
    $patientId = $segments[1];
    Http::assertPatientAccess($pdo, $user, $patientId);
    $entryId = $segments[3] ?? null;

    // GET /patients/:id/vitals-bundle -> charge toutes les séries en 1 appel
    if ($method === 'GET' && $resource === 'vitals-bundle') {
        $bpStmt = $pdo->prepare('SELECT * FROM blood_pressure_entries WHERE patient_id = ? ORDER BY measured_at DESC');
        $bpStmt->execute([$patientId]);
        $bpEntries = array_map(static fn (array $r): array => [
            'id' => $r['id'],
            'measuredAt' => $r['measured_at_iso'],
            'systolic' => (int) $r['systolic'],
            'diastolic' => (int) $r['diastolic'],
            'heartRate' => $r['heart_rate'] !== null ? (int) $r['heart_rate'] : null,
            'context' => $r['context'] ?: null,
            'symptoms' => json_decode((string) $r['symptoms_json'], true) ?: [],
            'note' => $r['note'] ?: null,
            'fieldStatuses' => json_decode((string) $r['field_statuses_json'], true) ?: [],
            'globalStatus' => $r['global_status'],
            'aiAnalysis' => $r['ai_analysis_json'] ? json_decode((string) $r['ai_analysis_json'], true) : null,
        ], $bpStmt->fetchAll());

        $vStmt = $pdo->prepare('SELECT * FROM vital_entries WHERE patient_id = ? ORDER BY measured_at DESC');
        $vStmt->execute([$patientId]);
        $vitalEntries = array_map(static fn (array $r): array => [
            'id' => $r['id'],
            'type' => $r['type'],
            'measuredAt' => $r['measured_at_iso'],
            'value' => (float) $r['value'],
            'unit' => $r['unit'],
            'context' => $r['context'] ?: null,
            'symptoms' => json_decode((string) $r['symptoms_json'], true) ?: [],
            'note' => $r['note'] ?: null,
            'status' => $r['status'],
            'aiNote' => $r['ai_note'] ?: null,
        ], $vStmt->fetchAll());

        $hrStmt = $pdo->prepare('SELECT * FROM heart_rate_entries WHERE patient_id = ? ORDER BY measured_at DESC');
        $hrStmt->execute([$patientId]);
        $heartRates = array_map(static fn (array $r): array => [
            'id' => $r['id'],
            'measuredAt' => $r['measured_at_iso'],
            'value' => (int) $r['value'],
            'source' => $r['source'],
            'linkedRecordId' => $r['linked_record_id'] ?: null,
            'context' => $r['context'] ?: null,
            'symptoms' => json_decode((string) $r['symptoms_json'], true) ?: [],
            'note' => $r['note'] ?: null,
            'status' => $r['status'],
        ], $hrStmt->fetchAll());

        Http::json([
            'bpEntries' => $bpEntries,
            'vitalEntries' => $vitalEntries,
            'heartRates' => $heartRates,
        ]);
    }

    // POST/PUT /patients/:id/blood-pressure (atomique avec heart_rate lié optionnel)
    if ($resource === 'blood-pressure' && ($method === 'POST' || $method === 'PUT')) {
        $body = Http::body();
        $entry = $body['entry'] ?? $body;
        $linkedHr = $body['heartRateEntry'] ?? null;
        $id = $entryId ?: ($entry['id'] ?? Database::uuid('bp'));

        $pdo->beginTransaction();
        try {
            $pdo->prepare(
                'REPLACE INTO blood_pressure_entries
                 (id, patient_id, measured_at, measured_at_iso, systolic, diastolic, heart_rate, context, symptoms_json, note, field_statuses_json, global_status, ai_analysis_json, created_by_user_id)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            )->execute([
                $id,
                $patientId,
                Database::isoToMysqlDateTime((string) $entry['measuredAt']),
                (string) $entry['measuredAt'],
                (int) $entry['systolic'],
                (int) $entry['diastolic'],
                isset($entry['heartRate']) && $entry['heartRate'] !== null ? (int) $entry['heartRate'] : null,
                $entry['context'] ?? null,
                json_encode($entry['symptoms'] ?? []),
                $entry['note'] ?? null,
                json_encode($entry['fieldStatuses'] ?? []),
                (string) ($entry['globalStatus'] ?? 'green'),
                isset($entry['aiAnalysis']) ? json_encode($entry['aiAnalysis'], JSON_UNESCAPED_UNICODE) : null,
                $user['id'],
            ]);

            if ($method === 'PUT') {
                $pdo->prepare('DELETE FROM heart_rate_entries WHERE patient_id = ? AND linked_record_id = ?')
                    ->execute([$patientId, $id]);
            }

            if (is_array($linkedHr) && isset($linkedHr['value'])) {
                $hrId = $linkedHr['id'] ?? Database::uuid('hr');
                $pdo->prepare(
                    'REPLACE INTO heart_rate_entries
                     (id, patient_id, measured_at, measured_at_iso, value, source, linked_record_id, context, symptoms_json, note, status, created_by_user_id)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
                )->execute([
                    $hrId,
                    $patientId,
                    Database::isoToMysqlDateTime((string) $linkedHr['measuredAt']),
                    (string) $linkedHr['measuredAt'],
                    (int) $linkedHr['value'],
                    (string) ($linkedHr['source'] ?? 'blood_pressure'),
                    $id,
                    $linkedHr['context'] ?? null,
                    json_encode($linkedHr['symptoms'] ?? []),
                    $linkedHr['note'] ?? null,
                    (string) ($linkedHr['status'] ?? 'green'),
                    $user['id'],
                ]);
            }

            $pdo->commit();
            Http::json(['ok' => true, 'id' => $id]);
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            Http::error('Erreur enregistrement tension : ' . $e->getMessage(), 500);
        }
    }

    if ($resource === 'blood-pressure' && $method === 'DELETE' && $entryId) {
        $pdo->beginTransaction();
        $pdo->prepare('DELETE FROM heart_rate_entries WHERE patient_id = ? AND linked_record_id = ?')->execute([$patientId, $entryId]);
        $pdo->prepare('DELETE FROM blood_pressure_entries WHERE patient_id = ? AND id = ?')->execute([$patientId, $entryId]);
        $pdo->commit();
        Http::json(['ok' => true]);
    }

    // POST/PUT /patients/:id/vitals (atomique avec heart_rate lié optionnel pour SpO2)
    if ($resource === 'vitals' && ($method === 'POST' || $method === 'PUT')) {
        $body = Http::body();
        $entry = $body['entry'] ?? $body;
        $linkedHr = $body['heartRateEntry'] ?? null;
        $id = $entryId ?: ($entry['id'] ?? Database::uuid('vit'));

        $pdo->beginTransaction();
        try {
            $pdo->prepare(
                'REPLACE INTO vital_entries
                 (id, patient_id, type, measured_at, measured_at_iso, value, unit, context, symptoms_json, note, status, ai_note, created_by_user_id)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            )->execute([
                $id,
                $patientId,
                (string) $entry['type'],
                Database::isoToMysqlDateTime((string) $entry['measuredAt']),
                (string) $entry['measuredAt'],
                (float) $entry['value'],
                (string) $entry['unit'],
                $entry['context'] ?? null,
                json_encode($entry['symptoms'] ?? []),
                $entry['note'] ?? null,
                (string) ($entry['status'] ?? 'green'),
                $entry['aiNote'] ?? null,
                $user['id'],
            ]);

            if ($method === 'PUT') {
                $pdo->prepare('DELETE FROM heart_rate_entries WHERE patient_id = ? AND linked_record_id = ?')
                    ->execute([$patientId, $id]);
            }

            if (is_array($linkedHr) && isset($linkedHr['value'])) {
                $hrId = $linkedHr['id'] ?? Database::uuid('hr');
                $pdo->prepare(
                    'REPLACE INTO heart_rate_entries
                     (id, patient_id, measured_at, measured_at_iso, value, source, linked_record_id, context, symptoms_json, note, status, created_by_user_id)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
                )->execute([
                    $hrId,
                    $patientId,
                    Database::isoToMysqlDateTime((string) $linkedHr['measuredAt']),
                    (string) $linkedHr['measuredAt'],
                    (int) $linkedHr['value'],
                    (string) ($linkedHr['source'] ?? 'spo2'),
                    $id,
                    $linkedHr['context'] ?? null,
                    json_encode($linkedHr['symptoms'] ?? []),
                    $linkedHr['note'] ?? null,
                    (string) ($linkedHr['status'] ?? 'green'),
                    $user['id'],
                ]);
            }

            $pdo->commit();
            Http::json(['ok' => true, 'id' => $id]);
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            Http::error('Erreur enregistrement constante : ' . $e->getMessage(), 500);
        }
    }

    if ($resource === 'vitals' && $method === 'DELETE' && $entryId) {
        $pdo->beginTransaction();
        $pdo->prepare('DELETE FROM heart_rate_entries WHERE patient_id = ? AND linked_record_id = ?')->execute([$patientId, $entryId]);
        $pdo->prepare('DELETE FROM vital_entries WHERE patient_id = ? AND id = ?')->execute([$patientId, $entryId]);
        $pdo->commit();
        Http::json(['ok' => true]);
    }

    return false;
}
