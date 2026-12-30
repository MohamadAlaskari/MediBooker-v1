-- M01 part 3 (W15, W19, W20, W23, BR-22 to BR-24, ADR 0018): pictures of the practice, its logo and
-- photos of the doctors. The files stand in the object storage; a row is the only list of them, so it
-- stays until they are deleted. New types, a new table and a new nullable column only: an API of
-- before this version never reads them, and it writes no consent to a photo.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '60s';

CREATE TYPE "picture_kind" AS ENUM ('GALLERY', 'DOCTOR_PHOTO', 'LOGO');

CREATE TABLE "pictures" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "kind" "picture_kind" NOT NULL,
    "staff_member_id" UUID,
    "alt" JSONB NOT NULL DEFAULT '{}',
    "sort_order" SMALLINT NOT NULL DEFAULT 0,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "widths" INTEGER[],
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "stored_at" TIMESTAMPTZ(3),
    "removed_at" TIMESTAMPTZ(3),

    CONSTRAINT "pictures_pkey" PRIMARY KEY ("id"),
    -- A photo belongs to a doctor, and nothing else does.
    CONSTRAINT "pictures_doctor_check"
        CHECK (("kind" = 'DOCTOR_PHOTO'::"picture_kind") = ("staff_member_id" IS NOT NULL)),
    -- Only a picture of the page is described, and a removed one keeps no word.
    CONSTRAINT "pictures_alt_check" CHECK (
        jsonb_typeof("alt") = 'object'
        AND ("alt" = '{}' OR ("kind" = 'GALLERY'::"picture_kind" AND "removed_at" IS NULL))
    ),
    CONSTRAINT "pictures_size_check"
        CHECK ("width" BETWEEN 1 AND 4096 AND "height" BETWEEN 1 AND 4096),
    -- The widths are the names of the files: at least one, no null, and the largest is the picture's.
    CONSTRAINT "pictures_widths_check" CHECK (
        "widths" IS NOT NULL
        AND cardinality("widths") BETWEEN 1 AND 4
        AND array_position("widths", NULL) IS NULL
        AND "width" = ANY ("widths")
        AND "width" >= ALL ("widths")
    )
);

-- One logo, and one photo per doctor; one that is still being stored, or removed, is none.
CREATE UNIQUE INDEX "pictures_logo_key" ON "pictures"("kind")
    WHERE "kind" = 'LOGO'::"picture_kind" AND "stored_at" IS NOT NULL AND "removed_at" IS NULL;

CREATE UNIQUE INDEX "pictures_doctor_photo_key" ON "pictures"("staff_member_id")
    WHERE "kind" = 'DOCTOR_PHOTO'::"picture_kind" AND "stored_at" IS NOT NULL AND "removed_at" IS NULL;

ALTER TABLE "pictures" ADD CONSTRAINT "pictures_staff_member_id_fkey"
    FOREIGN KEY ("staff_member_id") REFERENCES "staff_members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Which photo the person agreed to (BR-24): the proof stays when the picture is gone, so it is no
-- foreign key. No consent of this type was ever written before.
ALTER TABLE "staff_consents" ADD COLUMN "picture_id" UUID;
ALTER TABLE "staff_consents" ADD CONSTRAINT "staff_consents_picture_check"
    CHECK (("type" = 'PHOTO'::"staff_consent_type") = ("picture_id" IS NOT NULL));

COMMIT;
