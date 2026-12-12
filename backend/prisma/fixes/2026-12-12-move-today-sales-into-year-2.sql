-- Move sales/expenses that were entered after Year 2 began but stamped at
-- 05:45 that morning (the date picker's day was stored as midnight UTC), so
-- they show in the current year. 12 Dec 2026; the code fix is lib/dates.ts.
--
-- Moves only records whose stored day equals the day they were entered and
-- whose entry time is after the year started. Backdated records and records
-- entered before the year closed are untouched. Safe to rerun (a second run
-- moves nothing). Returns the rows it moved.

WITH y AS (
  SELECT ((value::jsonb -> -1 ->> 'startsAt')::timestamptz AT TIME ZONE 'UTC') AS start
  FROM "Setting" WHERE key = 'seasons'
)
UPDATE "Sale" s SET date = s."createdAt"
FROM y
WHERE s."deletedAt" IS NULL
  AND s.date < y.start
  AND s."createdAt" >= y.start
  AND (s.date + interval '5 hours 45 minutes')::date = (s."createdAt" + interval '5 hours 45 minutes')::date
RETURNING 'sale' AS what, s.customer AS who, s.amount, s.date AS new_date;

WITH y AS (
  SELECT ((value::jsonb -> -1 ->> 'startsAt')::timestamptz AT TIME ZONE 'UTC') AS start
  FROM "Setting" WHERE key = 'seasons'
)
UPDATE "Expense" e SET date = e."createdAt"
FROM y
WHERE e."deletedAt" IS NULL
  AND e.date < y.start
  AND e."createdAt" >= y.start
  AND (e.date + interval '5 hours 45 minutes')::date = (e."createdAt" + interval '5 hours 45 minutes')::date
RETURNING 'expense' AS what, e.title AS who, e.amount, e.date AS new_date;
