#!/usr/bin/env php
<?php
declare(strict_types=1);

/**
 * Tâche CRON quotidienne (Infomaniak) — Contrôle des stocks de médicaments & envoi d'e-mails.
 * Commande CRON recommandée (tous les jours à 08:00 Europe/Zurich) :
 *   0 8 * * * /usr/bin/php /home/clients/VOTRE_COMPTE/sites/vitals/cron/check_stock_alerts.php
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit('Accès interdit hors CLI.');
}

date_default_timezone_set('Europe/Zurich');

require_once __DIR__ . '/../api/lib/Database.php';
require_once __DIR__ . '/../api/lib/Mailer.php';

$configFile = __DIR__ . '/../api/config.php';
if (!file_exists($configFile)) {
    fwrite(STDERR, "[Vitals CRON] Fichier api/config.php introuvable.\n");
    exit(1);
}

$config = require $configFile;
$pdo = Database::connect($config['db']);

$today = new DateTimeImmutable('today', new DateTimeZone('Europe/Zurich'));
$todayIso = $today->format('Y-m-d');

function isScheduledOnDate(array $med, DateTimeImmutable $target, string $startDateStr): bool
{
    if (empty($med['active']) || !empty($med['en_reserve']) || ($med['frequence'] ?? '') === 'si_besoin') {
        return false;
    }

    if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $startDateStr)) {
        $start = new DateTimeImmutable($startDateStr, new DateTimeZone('Europe/Zurich'));
        $diffDays = (int) $start->diff($target)->format('%r%a');
        if ($diffDays < 0) {
            return false;
        }
        $duree = (int) ($med['duree_jours'] ?? 0);
        if ($duree > 0 && $diffDays >= $duree) {
            return false;
        }
        if (($med['frequence'] ?? '') === 'tous_les_2_jours') {
            return ($diffDays % 2) === 0;
        }
    }

    if (in_array($med['frequence'] ?? '', ['jours_specifiques', 'hebdomadaire'], true)) {
        $allowed = !empty($med['jours_semaine']) && is_array($med['jours_semaine'])
            ? array_map('intval', $med['jours_semaine'])
            : [1];
        return in_array((int) $target->format('N'), $allowed, true);
    }

    return true;
}

function evaluateAlert(array $presc, array $med, int $alertDays, int $defaultReserveThreshold, DateTimeImmutable $today): ?array
{
    if (empty($med['active'])) {
        return null;
    }

    $stock = (float) ($med['stock_actuel'] ?? 0);

    // Cas 2 : En réserve / si besoin -> seuil fixe
    if (!empty($med['en_reserve']) || ($med['frequence'] ?? '') === 'si_besoin') {
        $threshold = (int) ($med['seuil_alerte_reserve'] ?? $defaultReserveThreshold);
        if ($stock < $threshold) {
            return [
                'nom' => $med['nom'] ?? 'Médicament',
                'dosage' => $med['dosage'] ?? '',
                'stock' => $stock,
                'reason' => "Traitement en réserve sous le seuil d'alerte ({$stock} < {$threshold} unités)",
            ];
        }
        return null;
    }

    $dailyDose = 0.0;
    foreach (($med['prises_par_jour'] ?? []) as $slot) {
        $dailyDose += (float) ($slot['quantite'] ?? 0);
    }
    if ($dailyDose <= 0) {
        return null;
    }

    // Cas 1a : Quotidien
    if (($med['frequence'] ?? 'quotidien') === 'quotidien') {
        $daysRemaining = (int) floor($stock / $dailyDose);
        if ($daysRemaining <= $alertDays) {
            $runout = $today->modify("+{$daysRemaining} days")->format('d.m.Y');
            return [
                'nom' => $med['nom'] ?? 'Médicament',
                'dosage' => $med['dosage'] ?? '',
                'stock' => $stock,
                'reason' => "Rupture estimée dans {$daysRemaining} jour(s) (vers le {$runout})",
            ];
        }
        return null;
    }

    // Cas 1b : Non quotidien -> simulation calendaire
    $remaining = $stock;
    for ($offset = 0; $offset <= 365; $offset++) {
        $simDate = $today->modify("+{$offset} days");
        if (isScheduledOnDate($med, $simDate, (string) ($presc['date_emission'] ?? ''))) {
            $remaining -= $dailyDose;
            if ($remaining <= 0) {
                if ($offset <= $alertDays) {
                    $runout = $simDate->format('d.m.Y');
                    return [
                        'nom' => $med['nom'] ?? 'Médicament',
                        'dosage' => $med['dosage'] ?? '',
                        'stock' => $stock,
                        'reason' => "Rupture estimée dans {$offset} jour(s) (le {$runout})",
                    ];
                }
                return null;
            }
        }
    }

    return null;
}

$stmt = $pdo->query(
    "SELECT s.*, p.first_name, p.last_name
     FROM stock_notification_settings s
     JOIN patients p ON p.id = s.patient_id
     WHERE s.enabled = 1 AND s.email <> ''"
);
$targets = $stmt->fetchAll();

fwrite(STDOUT, "[Vitals CRON] Vérification quotidienne pour " . count($targets) . " dossier(s) patient.\n");

foreach ($targets as $target) {
    if (($target['last_alert_sent_date'] ?? null) === $todayIso) {
        continue;
    }

    $pStmt = $pdo->prepare("SELECT * FROM prescriptions WHERE patient_id = ? AND status = 'active'");
    $pStmt->execute([$target['patient_id']]);
    $prescriptions = $pStmt->fetchAll();

    $alerts = [];
    foreach ($prescriptions as $presc) {
        $meds = json_decode((string) $presc['medicaments_json'], true) ?: [];
        foreach ($meds as $med) {
            $alert = evaluateAlert(
                $presc,
                $med,
                (int) ($target['alert_days_before_runout'] ?? 6),
                (int) ($target['reserve_low_threshold'] ?? 4),
                $today
            );
            if ($alert !== null) {
                $alerts[] = $alert;
            }
        }
    }

    if (count($alerts) === 0) {
        continue;
    }

    $patientName = trim($target['first_name'] . ' ' . $target['last_name']);
    $lines = array_map(
        static fn (array $a): string => "- {$a['nom']} {$a['dosage']} (stock restant : {$a['stock']} u.) : {$a['reason']}",
        $alerts
    );

    $body = "Bonjour,\n\n"
        . "Vitals a détecté " . count($alerts) . " médicament(s) nécessitant un réapprovisionnement prochain pour {$patientName} :\n\n"
        . implode("\n", $lines) . "\n\n"
        . "Pensez à anticiper les week-ends et délais de commande en pharmacie.\n\n"
        . "---\n"
        . "Avertissement : Ce message est un rappel automatique de suivi de stock uniquement. Vitals ne pose aucun diagnostic et ne modifie aucun traitement.";

    $sent = Mailer::send(
        $config['smtp'] ?? [],
        $target['email'],
        "[Vitals] Rappel réapprovisionnement — {$patientName} (" . count($alerts) . ")",
        $body
    );

    if ($sent) {
        $pdo->prepare('UPDATE stock_notification_settings SET last_alert_sent_date = ? WHERE patient_id = ?')
            ->execute([$todayIso, $target['patient_id']]);
        fwrite(STDOUT, "[Vitals CRON] Alerte envoyée à {$target['email']} ({$patientName}).\n");
    } else {
        fwrite(STDERR, "[Vitals CRON] Échec d'envoi SMTP vers {$target['email']} ({$patientName}).\n");
    }
}
