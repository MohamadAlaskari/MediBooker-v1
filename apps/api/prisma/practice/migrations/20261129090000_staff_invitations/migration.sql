-- M03 part 2 (E09, D17): practice management invites a person to the team by e-mail, and the
-- practice's notification outbox (ADR 0005 §1.2) sends the invitation; N01 adds the appointment
-- e-mails to it. The link's token is derived when the e-mail is sent and stored nowhere: the row holds
-- its hash, so a copy of the database opens no invitation. Only new types and tables: an API of before
-- this version never reads them.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '60s';

CREATE TYPE "notification_template" AS ENUM ('STAFF_INVITATION');

CREATE TYPE "notification_status" AS ENUM ('PENDING', 'SENT', 'FAILED');

CREATE TABLE "staff_invitations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "email" TEXT NOT NULL,
    "role" "staff_role" NOT NULL,
    "manages_practice" BOOLEAN NOT NULL DEFAULT false,
    "staff_member_id" UUID,
    "locale" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "token_version" INTEGER NOT NULL DEFAULT 1,
    "send_count" SMALLINT NOT NULL DEFAULT 1,
    "invited_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "accepted_at" TIMESTAMPTZ(3),
    "accepted_by_id" UUID,
    "membership_id" UUID,
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "staff_invitations_pkey" PRIMARY KEY ("id"),
    -- The address as the API compares it: trimmed, in lower case, at most the 254 of RFC 5321.
    CONSTRAINT "staff_invitations_email_check"
        CHECK ("email" = lower(btrim("email")) AND length("email") BETWEEN 3 AND 254),
    -- Only a doctor's invitation names the doctor the account will be (M04).
    CONSTRAINT "staff_invitations_doctor_check"
        CHECK ("staff_member_id" IS NULL OR "role" = 'DOCTOR'::"staff_role"),
    -- An invitation ends accepted or withdrawn, never both, and an accepted one names its account.
    CONSTRAINT "staff_invitations_outcome_check"
        CHECK ("accepted_at" IS NULL OR "revoked_at" IS NULL),
    CONSTRAINT "staff_invitations_accepted_check"
        CHECK (("accepted_at" IS NULL) = ("accepted_by_id" IS NULL)),
    CONSTRAINT "staff_invitations_send_count_check" CHECK ("send_count" BETWEEN 1 AND 100),
    CONSTRAINT "staff_invitations_token_version_check" CHECK ("token_version" >= 1),
    CONSTRAINT "staff_invitations_expiry_check" CHECK ("expires_at" > "created_at")
);

CREATE UNIQUE INDEX "staff_invitations_token_hash_key" ON "staff_invitations"("token_hash");

-- One open invitation per address: a second one is a resend of the first.
CREATE UNIQUE INDEX "staff_invitations_open_email_key" ON "staff_invitations"("email")
    WHERE "accepted_at" IS NULL AND "revoked_at" IS NULL;

CREATE INDEX "staff_invitations_staff_member_id_idx" ON "staff_invitations"("staff_member_id");

CREATE INDEX "staff_invitations_membership_id_idx" ON "staff_invitations"("membership_id");

ALTER TABLE "staff_invitations" ADD CONSTRAINT "staff_invitations_staff_member_id_fkey"
    FOREIGN KEY ("staff_member_id") REFERENCES "staff_members"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "staff_invitations" ADD CONSTRAINT "staff_invitations_membership_id_fkey"
    FOREIGN KEY ("membership_id") REFERENCES "memberships"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "notification_outbox" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "template" "notification_template" NOT NULL,
    "staff_invitation_id" UUID,
    "token_version" INTEGER,
    "dedupe_key" TEXT NOT NULL,
    "status" "notification_status" NOT NULL DEFAULT 'PENDING',
    "attempts" SMALLINT NOT NULL DEFAULT 0,
    "next_attempt_at" TIMESTAMPTZ(3) NOT NULL,
    "sent_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_outbox_pkey" PRIMARY KEY ("id"),
    -- E09 names the invitation and the version of the token its link carries.
    CONSTRAINT "notification_outbox_invitation_check" CHECK (
        "template" <> 'STAFF_INVITATION'::"notification_template"
        OR ("staff_invitation_id" IS NOT NULL AND "token_version" IS NOT NULL)
    ),
    CONSTRAINT "notification_outbox_sent_check"
        CHECK (("status" = 'SENT'::"notification_status") = ("sent_at" IS NOT NULL))
);

CREATE UNIQUE INDEX "notification_outbox_dedupe_key_key" ON "notification_outbox"("dedupe_key");

CREATE INDEX "notification_outbox_staff_invitation_id_idx" ON "notification_outbox"("staff_invitation_id");

CREATE INDEX "notification_outbox_due_idx" ON "notification_outbox"("next_attempt_at")
    WHERE "status" = 'PENDING'::"notification_status";

ALTER TABLE "notification_outbox" ADD CONSTRAINT "notification_outbox_staff_invitation_id_fkey"
    FOREIGN KEY ("staff_invitation_id") REFERENCES "staff_invitations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
