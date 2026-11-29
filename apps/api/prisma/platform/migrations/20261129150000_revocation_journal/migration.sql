BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '60s';

-- M03 part 2b (ADR 0005 §1.1, §8): what a practice took back, ids only, so that a restore of the
-- practice's database from before can take it back again. The relay writes each entry from the
-- practice's integration outbox, at least once (the key is the outbox event), and nothing changes
-- or removes one: only the practice's purge does, through the cascade. New table only.

-- CreateEnum
CREATE TYPE "revocation_kind" AS ENUM ('MEMBERSHIP_REMOVED', 'CONSENT_WITHDRAWN', 'PROFILE_HIDDEN');

-- CreateTable
CREATE TABLE "revocation_journal" (
    "practice_id" UUID NOT NULL,
    "source_version" BIGINT NOT NULL,
    "kind" "revocation_kind" NOT NULL,
    "subject_id" UUID NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,
    "recorded_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "revocation_journal_pkey" PRIMARY KEY ("practice_id","source_version"),
    CONSTRAINT "revocation_journal_source_version_check" CHECK ("source_version" > 0)
);

-- CreateIndex
CREATE INDEX "revocation_journal_practice_id_occurred_at_idx" ON "revocation_journal"("practice_id", "occurred_at");

-- AddForeignKey
ALTER TABLE "revocation_journal" ADD CONSTRAINT "revocation_journal_practice_id_fkey" FOREIGN KEY ("practice_id") REFERENCES "practices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Append-only for the app: the default privileges of the first migration gave it every right.
REVOKE UPDATE, DELETE ON "revocation_journal" FROM platform_app;

COMMIT;
