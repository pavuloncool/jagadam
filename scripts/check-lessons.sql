-- Kontrola spójności salda lekcji (Etap 7, test A.4). Wynik pusty = wszystko się zgadza.
-- 1) suma (qty - expired) w lesson_grants = lesson_balance.lessons_total
-- 2) suma historii (lesson_ledger) = saldo
-- 3) umówione/czekające nie przekraczają tego, co zostało w saldzie
-- Użycie: npx wrangler d1 execute jagadam-db --local --file scripts/check-lessons.sql
SELECT 'grants' AS check_name, b.user_id, b.lessons_total AS balance,
       COALESCE((SELECT SUM(qty - expired) FROM lesson_grants g WHERE g.user_id = b.user_id), 0) AS other
FROM lesson_balance b
WHERE b.lessons_total != COALESCE((SELECT SUM(qty - expired) FROM lesson_grants g WHERE g.user_id = b.user_id), 0)
UNION ALL
SELECT 'ledger', b.user_id, b.lessons_total,
       COALESCE((SELECT SUM(delta_total) FROM lesson_ledger l WHERE l.user_id = b.user_id), 0)
FROM lesson_balance b
WHERE b.lessons_total != COALESCE((SELECT SUM(delta_total) FROM lesson_ledger l WHERE l.user_id = b.user_id), 0)
UNION ALL
SELECT 'open', b.user_id, b.lessons_total - b.lessons_used,
       (SELECT COUNT(*) FROM lesson_requests r WHERE r.user_id = b.user_id AND r.status IN ('new', 'scheduled'))
FROM lesson_balance b
WHERE b.lessons_total - b.lessons_used
      < (SELECT COUNT(*) FROM lesson_requests r WHERE r.user_id = b.user_id AND r.status IN ('new', 'scheduled'));
