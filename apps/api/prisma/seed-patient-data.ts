/**
 * The 20 patients of each demo practice (the user's wish of 2027-01-01). Every person is made up,
 * the insurers do not exist, and the addresses end in `.test`, where no e-mail can go. Most have an
 * account and book online; the others are patients the team keeps (W7). Fixed ids, so that a practice
 * never gets them twice.
 */
import { rowId } from './seed-practices.js';

export interface SeedInsurance {
  readonly type: 'PUBLIC' | 'PRIVATE';
  readonly provider: string;
  readonly number: string;
}

export interface SeedPatient {
  /** `patients.id` in the practice, fixed. */
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly dateOfBirth: string;
  readonly phone: string;
  /** Null pays for themselves. */
  readonly insurance: SeedInsurance | null;
  /** What they sign in with; null for a patient the team keeps. */
  readonly account: { readonly id: string; readonly email: string } | null;
  /** Has just joined: an account with nothing in it yet. */
  readonly isNew: boolean;
}

/** What people wrote and why the practice cancelled, in the language of the practice. */
export interface SeedVisitTexts {
  readonly notes: readonly string[];
  readonly cancelReasons: readonly string[];
  readonly limitOverrideReason: string;
}

export interface SeedPatients {
  /** The practice's number in the fixed ids. */
  readonly practice: number;
  readonly patients: readonly SeedPatient[];
  readonly texts: SeedVisitTexts;
}

const PATIENT = 10;
/** After the accounts of the team (seed-accounts.ts). */
const FIRST_ACCOUNT = 101;

interface Insurers {
  readonly public: string;
  readonly private: string;
  /** Before the number: what the market's format asks for. */
  readonly publicPrefix: string;
}

type InsuranceKind = 'PUBLIC' | 'PRIVATE' | 'SELF_PAY';

/** First name, last name, date of birth, insurance, and the address's name or null without an account. */
type Person = readonly [
  firstName: string,
  lastName: string,
  dateOfBirth: string,
  insurance: InsuranceKind,
  mailbox: string | null,
];

interface PeopleOf {
  readonly practice: number;
  readonly domain: string;
  /**
   * Before the last two digits, which count. A landline that goes on with 0, like the practice's own
   * number, and never a mobile range: whoever tries one is not to reach a real person.
   */
  readonly phone: string;
  readonly insurers: Insurers;
  readonly people: readonly Person[];
  /** The address's name of the one who has just joined. */
  readonly newcomer: string;
}

function patientsOf({
  practice,
  domain,
  phone,
  insurers,
  people,
  newcomer,
}: PeopleOf): readonly SeedPatient[] {
  return people.map(([firstName, lastName, dateOfBirth, kind, mailbox], index) => {
    const count = String(index + 1).padStart(2, '0');
    return {
      id: rowId(practice, PATIENT, index + 1),
      firstName,
      lastName,
      dateOfBirth,
      phone: `${phone}${count}`,
      insurance:
        kind === 'SELF_PAY'
          ? null
          : {
              type: kind,
              provider: kind === 'PUBLIC' ? insurers.public : insurers.private,
              number: `${kind === 'PUBLIC' ? insurers.publicPrefix : 'P0'}0000001${count}`,
            },
      account:
        mailbox === null
          ? null
          : {
              id: `00000000-0000-4000-8a0${String(practice)}-${String(FIRST_ACCOUNT + index).padStart(12, '0')}`,
              email: `${mailbox}@${domain}`,
            },
      isNew: mailbox === newcomer,
    };
  });
}

/** The patients of each seed practice, by its slug. */
export const SEED_PATIENTS: Readonly<Record<string, SeedPatients>> = {
  'al-noor': {
    practice: 1,
    patients: patientsOf({
      practice: 1,
      domain: 'al-noor.example.test',
      phone: '+966 11 000 01',
      insurers: {
        public: 'التأمين الصحي التجريبي',
        private: 'شركة المثال للتأمين',
        publicPrefix: 'A',
      },
      newcomer: 'james',
      people: [
        ['نورة', 'العتيبي', '1988-04-12', 'PUBLIC', 'noura'],
        ['خالد', 'المطيري', '1975-09-03', 'PUBLIC', 'khalid'],
        ['ريم', 'الشهري', '1994-01-27', 'PRIVATE', 'reem'],
        ['فيصل', 'القحطاني', '1962-11-15', 'PUBLIC', 'faisal'],
        ['جواهر', 'الحربي', '1949-01-18', 'PUBLIC', null],
        ['هند', 'الدوسري', '1990-06-08', 'PRIVATE', 'hind'],
        ['عبدالله', 'الغامدي', '1981-02-19', 'PUBLIC', 'abdullah'],
        ['سلطان', 'الجهني', '1953-04-04', 'SELF_PAY', null],
        ['منى', 'الزهراني', '1957-07-30', 'PUBLIC', 'mona'],
        ['يوسف', 'الشمري', '1999-12-05', 'SELF_PAY', 'yousef'],
        ['لمى', 'العنزي', '2001-03-22', 'PUBLIC', 'lama'],
        ['وفاء', 'الخالدي', '1972-12-21', 'PRIVATE', null],
        ['سعد', 'البقمي', '1969-08-11', 'PUBLIC', 'saad'],
        // Latin names in an Arabic list.
        ['James', 'Miller', '1983-03-14', 'PRIVATE', 'james'],
        ['أمل', 'الرشيد', '1985-10-02', 'PUBLIC', 'amal'],
        ['بدر', 'المالكي', '1966-02-14', 'PUBLIC', null],
        ['Maria', 'Santos', '1991-09-09', 'PRIVATE', 'maria'],
        ['تركي', 'العسيري', '2005-06-30', 'PUBLIC', 'turki'],
        ['عائشة', 'باوزير', '1944-08-08', 'PUBLIC', null],
        ['ماجد', 'السبيعي', '1978-05-25', 'SELF_PAY', null],
      ],
    }),
    texts: {
      notes: [
        'سأحضر معي نتائج التحاليل الأخيرة.',
        'هل أحتاج إلى الصيام قبل الموعد؟',
        'أفضّل التحدث بالعربية، من فضلكم.',
        'سيأتي معي أحد أفراد العائلة.',
      ],
      cancelReasons: ['الطبيب في تدريب هذا اليوم.', 'طلب المريض الإلغاء بالهاتف.'],
      limitOverrideReason: 'متابعة بطلب من الطبيبة.',
    },
  },
  lindenhof: {
    practice: 2,
    patients: patientsOf({
      practice: 2,
      domain: 'lindenhof.example.test',
      phone: '+49 30 00001',
      insurers: { public: 'Musterkasse', private: 'Beispiel Versicherung', publicPrefix: 'A' },
      newcomer: 'lukas',
      people: [
        ['Lea', 'Hoffmann', '1990-05-14', 'PUBLIC', 'lea'],
        ['Paul', 'Richter', '1978-11-02', 'PUBLIC', 'paul'],
        ['Mia', 'Schulz', '1996-02-23', 'PUBLIC', 'mia'],
        ['Karl-Heinz', 'Braun', '1951-07-09', 'PUBLIC', null],
        ['Emre', 'Yılmaz', '1985-03-30', 'PUBLIC', 'emre'],
        ['Sophie', 'Krüger', '1988-12-12', 'PRIVATE', 'sophie'],
        ['Ahmad', 'Haddad', '1993-08-17', 'PUBLIC', 'ahmad'],
        ['Ingrid', 'Lehmann', '1946-01-05', 'PUBLIC', null],
        ['Felix', 'Wagner', '2000-10-10', 'PUBLIC', 'felix'],
        ['Nina', 'Köhler', '1983-06-21', 'PRIVATE', 'nina'],
        ['Tomasz', 'Nowak', '1979-04-28', 'PUBLIC', 'tomasz'],
        ['Petra', 'Franke', '1961-03-03', 'PUBLIC', null],
        ['Julia', 'Becker', '1992-09-15', 'PUBLIC', 'julia'],
        ['Lukas', 'Hartmann', '2004-08-19', 'PUBLIC', 'lukas'],
        ['Layla', 'Nasser', '1987-07-07', 'SELF_PAY', 'layla'],
        ['Greta', 'Vogel', '1949-09-27', 'PUBLIC', null],
        ['Oskar', 'Zimmermann', '1965-02-02', 'PRIVATE', 'oskar'],
        ['David', 'Schäfer', '1974-12-30', 'PUBLIC', 'david'],
        ['Helene', 'Neumann', '1958-05-06', 'PUBLIC', null],
        ['Werner', 'Seidel', '1943-10-24', 'PRIVATE', null],
      ],
    }),
    texts: {
      notes: [
        'Ich bringe meine letzten Laborwerte mit.',
        'Muss ich vor dem Termin nüchtern sein?',
        'Ich komme mit dem Rollstuhl.',
        'Eine Begleitperson kommt mit.',
      ],
      cancelReasons: ['Die Ärztin ist an dem Tag auf einer Fortbildung.', 'Telefonisch abgesagt.'],
      limitOverrideReason: 'Kontrolle auf Wunsch der Ärztin.',
    },
  },
};

/** How the menu lists the accounts of a practice's patients. */
export function patientLabel({ isNew }: SeedPatient): string {
  return isNew ? 'neu, noch ohne Termin' : 'mit Terminen';
}
