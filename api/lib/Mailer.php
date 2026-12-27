<?php
declare(strict_types=1);

/**
 * Client SMTP léger natif PHP (SSL 465 / STARTTLS 587) sans dépendance Composer,
 * compatible avec les hébergements mutualisés Infomaniak.
 */
final class Mailer
{
    public static function send(array $smtpConfig, string $to, string $subject, string $body): bool
    {
        $host = trim((string) ($smtpConfig['host'] ?? ''));
        $port = (int) ($smtpConfig['port'] ?? 465);
        $user = trim((string) ($smtpConfig['user'] ?? ''));
        $pass = (string) ($smtpConfig['pass'] ?? '');
        $fromEmail = trim((string) ($smtpConfig['from_email'] ?? $user));
        $fromName = trim((string) ($smtpConfig['from_name'] ?? 'Vitals'));

        if ($host === '' || $user === '' || $pass === '') {
            // Repli sur mail() natif Infomaniak si SMTP non configuré
            $headers = [
                'MIME-Version: 1.0',
                'Content-Type: text/plain; charset=UTF-8',
                sprintf('From: %s <%s>', $fromName, $fromEmail ?: 'no-reply@vitals.local'),
            ];
            return @mail($to, '=?UTF-8?B?' . base64_encode($subject) . '?=', $body, implode("\r\n", $headers));
        }

        $transport = $port === 465 ? 'ssl://' . $host : $host;
        $socket = @fsockopen($transport, $port, $errno, $errstr, 15);
        if (!$socket) {
            error_log("[Vitals Mailer] Connexion SMTP échouée ({$errno}): {$errstr}");
            return false;
        }

        stream_set_timeout($socket, 15);

        $read = static function () use ($socket): string {
            $resp = '';
            while (($line = fgets($socket, 515)) !== false) {
                $resp .= $line;
                if (isset($line[3]) && $line[3] === ' ') {
                    break;
                }
            }
            return $resp;
        };

        $cmd = static function (string $command, int $expectedCode) use ($socket, $read): bool {
            fwrite($socket, $command . "\r\n");
            $resp = $read();
            return str_starts_with($resp, (string) $expectedCode);
        };

        $greeting = $read();
        if (!str_starts_with($greeting, '220')) {
            fclose($socket);
            return false;
        }

        $heloHost = gethostname() ?: 'localhost';
        if (!$cmd('EHLO ' . $heloHost, 250)) {
            fclose($socket);
            return false;
        }

        if ($port === 587) {
            if (!$cmd('STARTTLS', 220)) {
                fclose($socket);
                return false;
            }
            if (!stream_socket_enable_crypto($socket, true, STREAM_CRYPTO_METHOD_TLS_CLIENT)) {
                fclose($socket);
                return false;
            }
            if (!$cmd('EHLO ' . $heloHost, 250)) {
                fclose($socket);
                return false;
            }
        }

        if (
            !$cmd('AUTH LOGIN', 334) ||
            !$cmd(base64_encode($user), 334) ||
            !$cmd(base64_encode($pass), 235)
        ) {
            fclose($socket);
            return false;
        }

        if (!$cmd("MAIL FROM:<{$fromEmail}>", 250) || !$cmd("RCPT TO:<{$to}>", 250)) {
            fclose($socket);
            return false;
        }

        if (!$cmd('DATA', 354)) {
            fclose($socket);
            return false;
        }

        $encodedSubject = '=?UTF-8?B?' . base64_encode($subject) . '?=';
        $encodedFrom = sprintf('=?UTF-8?B?%s?= <%s>', base64_encode($fromName), $fromEmail);
        $message = implode("\r\n", [
            'Date: ' . date('r'),
            'From: ' . $encodedFrom,
            'To: <' . $to . '>',
            'Subject: ' . $encodedSubject,
            'MIME-Version: 1.0',
            'Content-Type: text/plain; charset=UTF-8',
            'Content-Transfer-Encoding: 8bit',
            '',
            str_replace("\n.", "\n..", str_replace("\r\n", "\n", $body)),
            '.',
        ]);

        fwrite($socket, $message . "\r\n");
        $dataResp = $read();
        $cmd('QUIT', 221);
        fclose($socket);

        return str_starts_with($dataResp, '250');
    }
}
