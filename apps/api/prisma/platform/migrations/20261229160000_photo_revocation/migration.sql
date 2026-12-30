-- M01 part 3 (BR-24, ADR 0005 §8): a doctor took back the consent to a photo, or the photo was
-- replaced or removed. A kind of its own: CONSENT_WITHDRAWN closes the doctor's consent to the
-- profile when it is replayed, and a photo is a separate consent.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '60s';

ALTER TYPE "revocation_kind" ADD VALUE IF NOT EXISTS 'PHOTO_WITHDRAWN';

COMMIT;
