-- M03 part 3b (ADR 0005 §1.1, §9.4): the index row of a support access ends with it, so nobody has to
-- clear it. The practice database decides, as before; a row that ran out only leads nowhere sooner.
-- A new nullable column: an API of before this version never reads it.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '60s';

ALTER TABLE "practice_access" ADD COLUMN "expires_at" TIMESTAMPTZ(3);

COMMIT;
