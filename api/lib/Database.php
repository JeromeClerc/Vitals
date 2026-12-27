<?php
declare(strict_types=1);

final class Database
{
    private static ?PDO $pdo = null;

    public static function connect(array $dbConfig): PDO
    {
        if (self::$pdo instanceof PDO) {
            return self::$pdo;
        }

        $dsn = sprintf(
            'mysql:host=%s;port=%d;dbname=%s;charset=%s',
            $dbConfig['host'],
            (int) ($dbConfig['port'] ?? 3306),
            $dbConfig['name'],
            $dbConfig['charset'] ?? 'utf8mb4'
        );

        self::$pdo = new PDO($dsn, $dbConfig['user'], $dbConfig['pass'], [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);

        return self::$pdo;
    }

    public static function uuid(string $prefix = 'id'): string
    {
        return $prefix . '_' . bin2hex(random_bytes(10));
    }

    public static function isoToMysqlDateTime(string $iso): string
    {
        try {
            $dt = new DateTimeImmutable($iso);
            return $dt->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
        } catch (Throwable) {
            return gmdate('Y-m-d H:i:s');
        }
    }
}
