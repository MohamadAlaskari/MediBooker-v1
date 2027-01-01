-- M03 part 3b (ADR 0005 §9.4, W15, W18): practice management lets someone from support in for a time.
-- A grant is an invitation of the kind SUPPORT, which makes a membership of that kind: with a reason,
-- an end at most 72 hours ahead and what it opens, and never practice management or a doctor. What is
-- done under it is marked in the audit log. Only new types, columns with a default and an index.
--
-- An API of before this version reads a support membership as one of the practice team, without an
-- end. None exists while SUPPORT_ACCESS_ENABLED was never on. After that, close them all before going
-- back to such a version, as docs/architecture/07-docker-ci-cd.md (rollback) says: here with
-- UPDATE memberships SET status = 'DISABLED' WHERE kind = 'SUPPORT';
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '60s';

CREATE TYPE "membership_kind" AS ENUM ('MEMBER', 'SUPPORT');

CREATE TYPE "support_area" AS ENUM ('SETTINGS', 'DESK');

ALTER TABLE "memberships"
    ADD COLUMN "kind" "membership_kind" NOT NULL DEFAULT 'MEMBER',
    ADD COLUMN "expires_at" TIMESTAMPTZ(3),
    ADD COLUMN "support_areas" "support_area"[] DEFAULT ARRAY[]::"support_area"[];

-- Support has an end and at least one area, and is neither a manager nor a doctor; a member of the
-- team has neither.
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_support_check" CHECK (
    "support_areas" IS NOT NULL
    AND array_position("support_areas", NULL) IS NULL
    AND CASE "kind"
        WHEN 'SUPPORT'::"membership_kind" THEN
            "expires_at" IS NOT NULL
            AND cardinality("support_areas") BETWEEN 1 AND 2
            AND "role" = 'STAFF'::"staff_role"
            AND NOT "manages_practice"
            AND "staff_member_id" IS NULL
        ELSE "expires_at" IS NULL AND cardinality("support_areas") = 0
    END
);

ALTER TABLE "staff_invitations"
    ADD COLUMN "kind" "membership_kind" NOT NULL DEFAULT 'MEMBER',
    ADD COLUMN "reason_encrypted" TEXT,
    ADD COLUMN "support_areas" "support_area"[] DEFAULT ARRAY[]::"support_area"[],
    ADD COLUMN "ended_at" TIMESTAMPTZ(3),
    ADD COLUMN "ended_by_id" UUID;

-- The end of a support access is that of its invitation: at most 72 hours after the grant, whatever
-- the API is configured to. An ordinary invitation has nothing of all this.
ALTER TABLE "staff_invitations" ADD CONSTRAINT "staff_invitations_support_check" CHECK (
    "support_areas" IS NOT NULL
    AND array_position("support_areas", NULL) IS NULL
    AND CASE "kind"
        WHEN 'SUPPORT'::"membership_kind" THEN
            "reason_encrypted" IS NOT NULL
            AND cardinality("support_areas") BETWEEN 1 AND 2
            AND "role" = 'STAFF'::"staff_role"
            AND NOT "manages_practice"
            AND "staff_member_id" IS NULL
            AND "expires_at" - "created_at" <= INTERVAL '72 hours'
        ELSE
            "reason_encrypted" IS NULL
            AND cardinality("support_areas") = 0
            AND "ended_at" IS NULL
            AND "ended_by_id" IS NULL
    END
);

-- Only an accepted access is ended, an open one is withdrawn; whoever did either is named.
ALTER TABLE "staff_invitations" ADD CONSTRAINT "staff_invitations_ended_check" CHECK (
    ("ended_at" IS NULL OR "accepted_at" IS NOT NULL)
    AND ("ended_by_id" IS NULL OR "ended_at" IS NOT NULL OR "revoked_at" IS NOT NULL)
);

-- What was done under a support access, and its grant, its acceptance and its end.
ALTER TABLE "audit_events" ADD COLUMN "support" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX "audit_events_support_idx" ON "audit_events"("at" DESC, "id" DESC) WHERE "support";

COMMIT;
