-- M01 part 2 (W13, W20, BR-22): the public page introduces the practice. A sentence below its name,
-- what it stands for, what to know before a visit, and an icon for each service. A doctor can have a
-- page of their own: a text, focus areas and a career, public only while the person agreed to the
-- revision it has now (BR-24). New columns with a constant default only, so no table is rewritten and
-- the version before this one keeps working.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '60s';

ALTER TABLE "practice_pages"
  ADD COLUMN "tagline" JSONB NOT NULL DEFAULT '{}',
  ADD COLUMN "highlights" JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN "visit_notes" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "services" ADD COLUMN "icon" TEXT NOT NULL DEFAULT 'stethoscope';
ALTER TABLE "staff_members"
  ADD COLUMN "about" JSONB NOT NULL DEFAULT '{}',
  ADD COLUMN "focus_areas" JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN "career" JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN "page_revision" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "page_agreed_revision" INTEGER;

-- Hand-written: the page draws a list of at most this many; CASE, because the length of anything
-- else than an array is an error and not false.
ALTER TABLE "practice_pages"
  ADD CONSTRAINT "practice_pages_tagline_check" CHECK (jsonb_typeof("tagline") = 'object'),
  ADD CONSTRAINT "practice_pages_highlights_check" CHECK (
    CASE WHEN jsonb_typeof("highlights") = 'array' THEN jsonb_array_length("highlights") <= 4 ELSE false END
  ),
  ADD CONSTRAINT "practice_pages_visit_notes_check" CHECK (
    CASE WHEN jsonb_typeof("visit_notes") = 'array' THEN jsonb_array_length("visit_notes") <= 6 ELSE false END
  );
-- Hand-written: the form of an icon's name; which ones there are, the API says (page-icons.ts).
ALTER TABLE "services" ADD CONSTRAINT "services_icon_check" CHECK ("icon" ~ '^[a-z][a-z0-9-]{0,39}$');
-- Hand-written: the lists as above; nobody agrees to a revision that was never written, nor to a page
-- without a word, so that the two revisions alone say whether there is a page to show.
ALTER TABLE "staff_members"
  ADD CONSTRAINT "staff_members_about_check" CHECK (jsonb_typeof("about") = 'object'),
  ADD CONSTRAINT "staff_members_focus_areas_check" CHECK (
    CASE WHEN jsonb_typeof("focus_areas") = 'array' THEN jsonb_array_length("focus_areas") <= 8 ELSE false END
  ),
  ADD CONSTRAINT "staff_members_career_check" CHECK (
    CASE WHEN jsonb_typeof("career") = 'array' THEN jsonb_array_length("career") <= 10 ELSE false END
  ),
  ADD CONSTRAINT "staff_members_page_revision_check" CHECK ("page_revision" >= 0),
  ADD CONSTRAINT "staff_members_page_agreed_revision_check" CHECK (
    "page_agreed_revision" BETWEEN 1 AND "page_revision"
  ),
  ADD CONSTRAINT "staff_members_page_agreed_words_check" CHECK (
    "page_agreed_revision" IS NULL OR "about" <> '{}' OR "focus_areas" <> '[]' OR "career" <> '[]'
  );

COMMIT;
