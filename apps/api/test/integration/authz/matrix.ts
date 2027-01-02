/**
 * The registry of every API operation (02 §11, 06): a new operation is a reviewed change to this
 * file, checked against the OpenAPI document by `src/openapi/document.spec.ts`. P02's
 * `CROSS_PRACTICE` follows with the first practice-scoped operation.
 */

/**
 * The operationIds that need a sign-in, with the answers each caller gets; every one answers an
 * anonymous caller 401 (`test/e2e/authz-matrix.e2e-spec.ts`). Roles join when memberships do (B01
 * for patients, A04 for staff: `test/integration/staff-mfa.int-spec.ts` holds the staff answers).
 */
export const AUTHZ_MATRIX: Readonly<Record<string, { readonly account: number }>> = {
  getMe: { account: 200 },
  updateMe: { account: 200 },
  deleteUnconfirmedAccount: { account: 204 },
  // The own sign-ins (A04): an unknown one is NOT_FOUND, and ending the others always works.
  getSessions: { account: 200 },
  endSession: { account: 404 },
  endOtherSessions: { account: 204 },
  // Only the team sets up the app for now: an account without a STAFF index row.
  startTotp: { account: 403 },
  // Without a start there is no secret to confirm: MFA_CODE_INVALID.
  confirmTotp: { account: 400 },
  // A sign-in with the password only: MFA_REQUIRED before anything else.
  getMyMembership: { account: 403 },
  // The team page (M03, D17): practice management only, MFA_REQUIRED before anything else too.
  listTeam: { account: 403 },
  changeTeamRole: { account: 403 },
  deactivateTeamMember: { account: 403 },
  reactivateTeamMember: { account: 403 },
  resetTeamSecondFactor: { account: 403 },
  // Invitations (M03 part 2): practice management, MFA_REQUIRED before anything else; accepting
  // needs a sign-in only, and an unknown practice or token is the same 404 as every other failure.
  listStaffInvitations: { account: 403 },
  createStaffInvitation: { account: 403 },
  resendStaffInvitation: { account: 403 },
  revokeStaffInvitation: { account: 403 },
  acceptStaffInvitation: { account: 404 },
  // Temporary access for support (M03 part 3b, ADR 0005 §9.4): practice management only.
  listSupportAccess: { account: 403 },
  grantSupportAccess: { account: 403 },
  resendSupportAccess: { account: 403 },
  endSupportAccess: { account: 403 },
  // The doctors' profiles and one's own consent (M03 part 2b): MFA_REQUIRED before anything else.
  listDoctorProfiles: { account: 403 },
  createDoctorProfile: { account: 403 },
  updateDoctorProfile: { account: 403 },
  getMyPublicProfile: { account: 403 },
  decideMyPublicProfile: { account: 403 },
  // The page about a doctor (M01 part 2, BR-24), and one's own.
  getDoctorPage: { account: 403 },
  replaceDoctorPage: { account: 403 },
  replaceMyPage: { account: 403 },
  // The audit log (M03 part 3, W18, D18): practice management, MFA_REQUIRED before anything else.
  searchAuditEvents: { account: 403 },
  summarizeAuditEvents: { account: 403 },
  exportAuditEvents: { account: 403 },
  getProfile: { account: 200 },
  updateProfile: { account: 200 },
  listMyPractices: { account: 200 },
  joinPractice: { account: 404 },
  listMyPatients: { account: 404 },
  getMyPatient: { account: 404 },
  updateMyPatient: { account: 404 },
  bookAppointment: { account: 404 },
  getMyAppointment: { account: 404 },
  cancelAppointment: { account: 404 },
  rescheduleAppointment: { account: 404 },
  listMyAppointmentsInPractice: { account: 404 },
  listMyAppointments: { account: 200 },
  // The free times (B07): any confirmed account, of a published practice; this one is unknown.
  getAvailability: { account: 404 },
  getFreeTimes: { account: 404 },
  // The practice's desk (M05): a sign-in with the password only is MFA_REQUIRED before anything else.
  getDeskDay: { account: 403 },
  getDeskAppointment: { account: 403 },
  checkInAppointment: { account: 403 },
  completeAppointment: { account: 403 },
  markAppointmentNoShow: { account: 403 },
  cancelAppointmentAsPractice: { account: 403 },
  getDeskCatalog: { account: 403 },
  searchDeskAppointments: { account: 403 },
  searchDeskPatients: { account: 403 },
  getDeskAvailability: { account: 403 },
  getDeskFreeTimes: { account: 403 },
  bookDeskAppointment: { account: 403 },
  addDeskPatient: { account: 403 },
  getDeskWeek: { account: 403 },
  getDeskPatient: { account: 403 },
  changeDeskPatient: { account: 403 },
  exportDeskPatient: { account: 403 },
  // What the team sets up (M02): MFA_REQUIRED before anything else too.
  listServices: { account: 403 },
  createService: { account: 403 },
  updateService: { account: 403 },
  getOpeningHours: { account: 403 },
  replaceOpeningHours: { account: 403 },
  listSpecialDays: { account: 403 },
  createSpecialDay: { account: 403 },
  deleteSpecialDay: { account: 403 },
  // The doctors' schedules (M04): MFA_REQUIRED before anything else too.
  getWorkingHours: { account: 403 },
  replaceWorkingHours: { account: 403 },
  listAbsences: { account: 403 },
  createAbsence: { account: 403 },
  deleteAbsence: { account: 403 },
  generateSlots: { account: 403 },
  updateSlot: { account: 403 },
  setServiceProviders: { account: 403 },
  // The practice's settings (M01): MFA_REQUIRED before anything else too.
  getPracticeSettings: { account: 403 },
  changePracticeSettings: { account: 403 },
  getPracticePageSettings: { account: 403 },
  previewPracticePage: { account: 403 },
  changePracticePageSettings: { account: 403 },
  setPracticePublication: { account: 403 },
  getPracticeTheme: { account: 403 },
  changePracticeTheme: { account: 403 },
  // The pictures of the page, the logo and the doctors' photos (M01 part 3): the same.
  listPracticePictures: { account: 403 },
  addPracticePicture: { account: 403 },
  orderPracticePictures: { account: 403 },
  describePracticePicture: { account: 403 },
  removePracticePicture: { account: 403 },
  getPracticeLogo: { account: 403 },
  replacePracticeLogo: { account: 403 },
  removePracticeLogo: { account: 403 },
  replaceDoctorPhoto: { account: 403 },
  removeDoctorPhoto: { account: 403 },
  replaceMyPhoto: { account: 403 },
  agreeToMyPhoto: { account: 403 },
  removeMyPhoto: { account: 403 },
  getPracticePictureFile: { account: 403 },
};

/** The operationIds that answer without sign-in. */
export const PUBLIC_OPERATIONS: readonly string[] = [
  'register',
  'verifyEmail',
  'resendVerification',
  'login',
  'refresh',
  'logout',
  'forgotPassword',
  'resetPassword',
  // The token of a security e-mail is the proof (E10, A04).
  'secureAccount',
  // The name, colours and languages of the installation's practice, for the frame of its pages (M01).
  'getInstallation',
  'listPublicPractices',
  'getPublicPractice',
  'getPublicDoctor',
  // The files behind the pictures of the page, and behind the logo in the frame (M01 part 3).
  'getPublicPictureFile',
  'getInstallationLogoFile',
];
