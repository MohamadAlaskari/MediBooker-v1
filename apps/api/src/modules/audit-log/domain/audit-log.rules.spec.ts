import { describe, expect, it } from 'vitest';
import { DESK_AUDIT } from '../../appointments/desk-rows.js';
import { HOURS_AUDIT } from '../../practice-setup/practice-hours.js';
import {
  AUDIT_CATEGORIES,
  AUDIT_LOG_AUDIT,
  categoryOf,
  EXPORT_ACTIONS,
  HOURS_CHANGED_ACTIONS,
  isBySupport,
  isPatientSelfAction,
  LIST_ACTIONS,
  parsePosition,
  positionOf,
  prefixesOf,
  RECORDS_OPENED_ACTIONS,
  subjectKindOf,
  writerOf,
} from './audit-log.rules.js';

const ID = '0f1e2d3c-4b5a-4987-8a6b-5c4d3e2f1a0b';

describe('the groups of the audit log (W18)', () => {
  it.each([
    ['patient.read', 'PATIENT'],
    ['appointment.cancel_by_practice', 'APPOINTMENT'],
    ['staff.invitation.create', 'TEAM'],
    ['staff.support.grant', 'TEAM'],
    ['opening_hours.replace', 'SCHEDULE'],
    ['special_day.delete', 'SCHEDULE'],
    ['working_hours.replace', 'SCHEDULE'],
    ['absence.create', 'SCHEDULE'],
    ['slots.generate', 'SCHEDULE'],
    ['slot.block', 'SCHEDULE'],
    ['service.providers', 'SERVICE'],
    ['settings.update', 'SETTINGS'],
    ['practice_page.unpublish', 'SETTINGS'],
    ['practice_page.picture.add', 'SETTINGS'],
    ['theme.update', 'SETTINGS'],
    ['theme.logo.update', 'SETTINGS'],
    ['audit.export', 'AUDIT'],
  ] as const)('puts %s into %s', (action, category) => {
    expect(categoryOf(action)).toBe(category);
    expect(prefixesOf(category).some((prefix) => action.startsWith(prefix))).toBe(true);
  });

  it('names no group for an action it does not know, which the log still shows', () => {
    expect(categoryOf('something.new')).toBeNull();
  });

  it('gives every group a prefix', () => {
    for (const category of AUDIT_CATEGORIES) expect(prefixesOf(category).length).toBeGreaterThan(0);
  });
});

describe('what a row happened to', () => {
  it.each([
    ['staff.provider.link', 'DOCTOR'],
    ['working_hours.replace', 'DOCTOR'],
    ['staff.profile.hide', 'DOCTOR'],
    ['staff.consent.withdraw', 'DOCTOR'],
    ['staff.page.update', 'DOCTOR'],
    ['staff.page.agree', 'DOCTOR'],
    ['staff.photo.upload', 'DOCTOR'],
    ['staff.photo.end.link', 'DOCTOR'],
    ['opening_hours.replace', 'PRACTICE'],
    ['slots.generate', 'PRACTICE'],
    ['settings.update', 'PRACTICE'],
    ['practice_page.publish', 'PRACTICE'],
    ['practice_page.picture.remove', 'PRACTICE'],
    ['theme.update', 'PRACTICE'],
    ['theme.logo.remove', 'PRACTICE'],
    ['patient.export', 'PATIENT'],
    ['audit.read', 'PATIENT'],
    ['audit.export', 'PATIENT'],
    ['audit.read_member', 'MEMBERSHIP'],
    ['audit.export_member', 'MEMBERSHIP'],
    ['appointment.list', 'APPOINTMENT'],
    ['staff.invitation.accept', 'INVITATION'],
    ['staff.support.accept', 'INVITATION'],
    ['staff.deactivate', 'MEMBERSHIP'],
    ['staff.join', 'MEMBERSHIP'],
    ['service.update', 'SERVICE'],
    ['special_day.create', 'OTHER'],
    ['slot.unblock', 'OTHER'],
  ] as const)('%s happened to a %s', (action, kind) => {
    expect(subjectKindOf(action)).toBe(kind);
  });
});

describe('what the summary counts (M03 part 3c)', () => {
  it('leaves out what a list showed of a patient or an appointment', () => {
    expect(LIST_ACTIONS.map(categoryOf)).toEqual(['APPOINTMENT', 'PATIENT']);
  });

  it('counts a file once: not the rows about the appointments in it or the member named', () => {
    expect(EXPORT_ACTIONS).toEqual(['patient.export', 'audit.export']);
    expect(EXPORT_ACTIONS).not.toContain(AUDIT_LOG_AUDIT.exportMember);
  });

  it('counts an appointment opened by the team too: it shows the service and the note', () => {
    expect(RECORDS_OPENED_ACTIONS).toEqual(['patient.read', DESK_AUDIT.read]);
  });

  it('knows every way to change when the practice is open', () => {
    expect([...HOURS_CHANGED_ACTIONS].sort()).toEqual(Object.values(HOURS_AUDIT).sort());
  });
});

describe('a patient acting for themselves', () => {
  it('is the patient for the actions of the portal, the team member for the others', () => {
    expect(isPatientSelfAction('appointment.book')).toBe(true);
    expect(isPatientSelfAction('appointment.book_by_practice')).toBe(false);
  });
});

describe('what support did (ADR 0005 §9.4)', () => {
  it.each([
    ['patient.read', true],
    ['staff.support.accept', true],
    ['staff.support.grant', false],
    ['staff.support.resend', false],
    ['staff.support.withdraw', false],
    ['staff.support.end', false],
  ])('%s, marked: %s', (action, expected) => {
    expect(isBySupport({ action, support: true })).toBe(expected);
    expect(isBySupport({ action, support: false })).toBe(false);
  });
});

describe('the writer of a row', () => {
  it('is an account for user:<id>, in lower case', () => {
    expect(writerOf(`user:${ID.toUpperCase()}`)).toEqual({ kind: 'ACCOUNT', userId: ID });
  });

  it('is an operator for operator:<name>, whose name it does not pass on', () => {
    expect(writerOf('operator:local:somebody')).toEqual({ kind: 'OPERATOR' });
  });

  it.each(['user:not-an-id', 'anonymous', ''])('is unknown for %j', (actor) => {
    expect(writerOf(actor)).toEqual({ kind: 'UNKNOWN' });
  });
});

describe('where a page stops', () => {
  it('reads back the position it wrote', () => {
    const at = new Date('2026-12-01T21:15:30.123Z');
    expect(parsePosition(positionOf({ at, id: ID }))).toEqual({ at, id: ID });
  });

  it.each([
    'not a position',
    `2026-12-01T21:15:30.123Z|${ID}|more`,
    `2026-12-01T21:15:30.123Z|${ID.toUpperCase()}`,
    `2026-13-45T25:61:61.000Z|${ID}`,
  ])('answers no position for %j', (text) => {
    expect(parsePosition(text)).toBeUndefined();
  });
});
