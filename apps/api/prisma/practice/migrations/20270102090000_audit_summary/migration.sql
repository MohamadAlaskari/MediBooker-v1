-- M03 part 3c (W18): the audit log opens without what lists showed, and its summary never counts it.
-- A row for every name in every list is about 95 % of the log, so everything else gets an index of
-- its own: a year of a busy practice is then read in a fraction of a second. Only a new index.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '60s';

CREATE INDEX "audit_events_without_lists_idx" ON "audit_events"("at" DESC, "id" DESC)
    WHERE (action <> ALL (ARRAY['appointment.list'::text, 'patient.list'::text]));

COMMIT;
