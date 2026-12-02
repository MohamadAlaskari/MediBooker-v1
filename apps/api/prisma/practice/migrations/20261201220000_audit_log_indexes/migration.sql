-- M03 part 3 (W18, D18): practice management reads the audit log newest first, narrowed by time
-- and by person. New indexes only; the log is still small in every practice.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '60s';

CREATE INDEX "audit_events_at_id_idx" ON "audit_events"("at" DESC, "id" DESC);
CREATE INDEX "audit_events_actor_at_idx" ON "audit_events"("actor", "at" DESC);

COMMIT;
