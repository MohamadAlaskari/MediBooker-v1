/** The version of the privacy notice a person agrees to at sign-up; a new text gets a new one. */
export const PRIVACY_NOTICE_VERSION = '2026-11';

/**
 * The version of the text a team member agrees to before the practice's page lists their profile
 * (BR-24, `dashboard.publicProfile.consent*`); a new text gets a new one, and the API takes only
 * the current one.
 */
export const PUBLIC_PROFILE_CONSENT_VERSION = '2026-12-30';

/**
 * The version of the text a doctor agrees to before the practice's page shows a photo of them
 * (BR-24, `dashboard.myPhoto.consent*`): a consent of its own, given to exactly one photo.
 */
export const DOCTOR_PHOTO_CONSENT_VERSION = '2026-12';
