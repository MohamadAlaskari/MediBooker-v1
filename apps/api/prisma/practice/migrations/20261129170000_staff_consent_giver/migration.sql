-- M03 part 2b (BR-24, the security review): who gave a consent, as proof that the person did
-- (GDPR Art. 7(1)): the membership whose account was the doctor at that moment. Null for consents of
-- before this version (the synthetic seed). A new nullable column only: an API of before this version
-- never reads it.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '60s';

ALTER TABLE "staff_consents" ADD COLUMN "given_by_membership_id" UUID;

ALTER TABLE "staff_consents" ADD CONSTRAINT "staff_consents_given_by_membership_id_fkey" FOREIGN KEY ("given_by_membership_id") REFERENCES "memberships"("id") ON DELETE SET NULL ON UPDATE CASCADE;

COMMIT;
