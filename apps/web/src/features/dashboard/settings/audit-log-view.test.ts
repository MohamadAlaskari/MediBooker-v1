import type { AuditExportRowDto } from '@medibooker/api-client';
import { describe, expect, it } from 'vitest';
import {
  ANY_SUPPORT,
  auditFileOf,
  daysOf,
  eventKeyOf,
  filterToSend,
  isAnswered,
  lastDays,
  NO_FILTERS,
  whoOf,
  type FileWords,
} from './audit-log-view';

const TODAY = '2026-12-02';

describe('the days of the audit log', () => {
  it('counts today as one of the last days', () => {
    expect(lastDays(TODAY, 7)).toEqual({ from: '2026-11-26', to: TODAY });
    expect(lastDays('2026-03-01', 2)).toEqual({ from: '2026-02-28', to: '2026-03-01' });
  });

  it('asks the API only for days it answers for', () => {
    expect(isAnswered({ from: TODAY, to: TODAY })).toBe(true);
    expect(isAnswered(lastDays(TODAY, 366))).toBe(true);
    expect(isAnswered(lastDays(TODAY, 367))).toBe(false);
    expect(isAnswered({ from: TODAY, to: '2026-12-01' })).toBe(false);
    // While a year is typed, and when a field is emptied.
    expect(isAnswered({ from: '0202-12-02', to: TODAY })).toBe(false);
    expect(isAnswered({ from: '', to: TODAY })).toBe(false);
  });
});

describe('daysOf', () => {
  it('names the days of the filters once the day of the practice is known', () => {
    expect(daysOf({ period: 'DAYS_7', range: undefined }, undefined)).toBeUndefined();
    expect(daysOf({ period: 'DAYS_7', range: undefined }, TODAY)).toEqual(lastDays(TODAY, 7));
    expect(daysOf({ period: 'DAYS_90', range: undefined }, TODAY)).toEqual(lastDays(TODAY, 90));
  });

  it('takes days of one’s own, which begin with the last seven', () => {
    const range = { from: '2026-01-01', to: '2026-01-31' };
    expect(daysOf({ period: 'CUSTOM', range }, undefined)).toEqual(range);
    expect(daysOf({ period: 'CUSTOM', range: undefined }, TODAY)).toEqual(lastDays(TODAY, 7));
  });
});

describe('filterToSend', () => {
  it('leaves the last seven days to the API, which knows the day of the practice', () => {
    expect(filterToSend(NO_FILTERS, TODAY)).toEqual({});
    expect(filterToSend(NO_FILTERS, undefined)).toEqual({});
  });

  it('counts the other ranges from the day of the practice', () => {
    expect(filterToSend({ ...NO_FILTERS, period: 'DAYS_30' }, TODAY)).toEqual({
      from: '2026-11-03',
      to: TODAY,
    });
    const year = filterToSend({ ...NO_FILTERS, period: 'MONTHS_12' }, TODAY);
    expect(year).toEqual({ from: '2025-12-02', to: TODAY });
    expect(isAnswered({ from: year.from ?? '', to: year.to ?? '' })).toBe(true);
    const range = { from: '2026-01-01', to: '2026-01-31' };
    expect(filterToSend({ ...NO_FILTERS, period: 'CUSTOM', range }, TODAY)).toEqual(range);
    // Chosen before the first answer: still the default of the API.
    expect(filterToSend({ ...NO_FILTERS, period: 'CUSTOM' }, TODAY)).toEqual({});
  });

  it('narrows to a person, to support, to a patient and to a group', () => {
    expect(
      filterToSend(
        { ...NO_FILTERS, person: 'membership', patientId: 'patient', group: 'TEAM' },
        TODAY,
      ),
    ).toEqual({ personId: 'membership', patientId: 'patient', category: 'TEAM' });
    expect(filterToSend({ ...NO_FILTERS, person: ANY_SUPPORT }, TODAY)).toEqual({ support: true });
  });
});

describe('who did it', () => {
  it('names a member by the place on the team, and practice management before it', () => {
    expect(whoOf({ kind: 'MEMBER', role: 'DOCTOR', managesPractice: false })).toBe('DOCTOR');
    expect(whoOf({ kind: 'MEMBER', role: 'DOCTOR', managesPractice: true })).toBe('MANAGEMENT');
    expect(whoOf({ kind: 'MEMBER', role: null, managesPractice: false })).toBe('UNKNOWN');
  });

  it('names anybody else by what they are', () => {
    expect(whoOf({ kind: 'SUPPORT', role: 'STAFF', managesPractice: false })).toBe('SUPPORT');
    expect(whoOf({ kind: 'OPERATOR', role: null, managesPractice: false })).toBe('OPERATOR');
  });

  it('makes one key of an action', () => {
    expect(eventKeyOf('staff.second-factor.reset')).toBe('staff_second_factor_reset');
  });
});

describe('auditFileOf', () => {
  const words: FileWords = {
    headers: [
      'Time (Asia/Riyadh)',
      'Person',
      'Kind',
      'Membership',
      'Support',
      'Group',
      'Event',
      'Code',
      'Kind of record',
      'Record',
      'Patient',
      'Entry',
    ],
    personKind: (kind) => `who ${kind}`,
    group: (group) => `group ${String(group)}`,
    event: (action) => `event ${action}`,
    recordKind: (kind) => `record ${kind}`,
    yesOrNo: (value) => (value ? 'yes' : 'no'),
  };
  const row: AuditExportRowDto = {
    id: 'entry-1',
    at: '2026-12-02T06:41:05.123Z',
    action: 'patient.read',
    category: 'PATIENT',
    support: false,
    actorKind: 'MEMBER',
    actorMembershipId: 'membership-1',
    actorName: 'Nour Khalil',
    subjectKind: 'PATIENT',
    subjectId: 'patient-1',
    patientId: 'patient-1',
  };
  const linesOf = (rows: readonly AuditExportRowDto[], locale = 'en'): string[] =>
    auditFileOf(rows, 'Asia/Riyadh', words, locale).split('\r\n');

  it('writes the time of the practice, the words and the ids, one row per entry', () => {
    const text = auditFileOf([row], 'Asia/Riyadh', words, 'en');
    // Without the mark Excel reads Arabic and umlauts as something else.
    expect(text.codePointAt(0)).toBe(0xfeff);
    const [head, first, end] = text.slice(1).split('\r\n');
    expect(head).toBe(words.headers.join(','));
    expect(first).toBe(
      '2026-12-02 09:41:05,Nour Khalil,who MEMBER,membership-1,no,group PATIENT,event patient.read,patient.read,record PATIENT,patient-1,patient-1,entry-1',
    );
    expect(end).toBe('');
  });

  it('separates with a semicolon where a decimal has a comma', () => {
    expect(linesOf([row], 'de')[1]).toContain('2026-12-02 09:41:05;Nour Khalil;');
    expect(linesOf([row], 'ar')[1]).toContain(';Nour Khalil;');
  });

  it('leaves no cell to be calculated, and quotes what would break a row', () => {
    const named = (actorName: string): string | undefined => linesOf([{ ...row, actorName }])[1];
    expect(named('=HYPERLINK("https://example.test")')).toContain(
      `"'=HYPERLINK(""https://example.test"")"`,
    );
    for (const start of ['+', '-', '@', '\t', ' =', '＝']) {
      expect(named(`${start}1`)).toContain(`,'${start}1,`);
    }
    expect(named('Khalil, Nour')).toContain(',"Khalil, Nour",');
    expect(named('Khalil-Nour')).toContain(',Khalil-Nour,');
  });

  it('leaves nothing to be calculated either where the file is split at another separator', () => {
    const cellsOf = (actorName: string, locale: string, separator: string): string[] =>
      (linesOf([{ ...row, actorName }], locale)[1] ?? '').split(separator);
    for (const [locale, other] of [
      ['en', ';'],
      ['de', ','],
      ['en', '\t'],
    ] as const) {
      for (const name of [`a${other}=1+1`, `a, b; c${other} @1`, `"a"${other}${other}-1`]) {
        const cells = cellsOf(name, locale, other);
        expect(cells.length).toBeGreaterThan(1);
        expect(cells.filter((cell) => /^\s*[=+\-@]/.test(cell))).toEqual([]);
      }
    }
  });

  it('leaves empty what the log does not know', () => {
    const unknown = linesOf([
      {
        ...row,
        support: true,
        category: null,
        actorKind: 'OPERATOR',
        actorMembershipId: null,
        actorName: null,
        subjectKind: 'PRACTICE',
        subjectId: null,
        patientId: null,
      },
    ])[1];
    expect(unknown).toBe(
      '2026-12-02 09:41:05,,who OPERATOR,,yes,group null,event patient.read,patient.read,record PRACTICE,,,entry-1',
    );
  });
});
