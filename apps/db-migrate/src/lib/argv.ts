import { parseArgs } from 'node:util';
import { isClusterId } from './cluster.ts';
import { isPracticeId } from './names.ts';

/** A parsed command line of medibooker-db (02 §6). */
export type Command =
  | {
      readonly kind: 'migrate';
      readonly target: 'platform' | 'practices' | 'all';
      readonly practiceId: string | undefined;
    }
  | {
      readonly kind: 'provision';
      readonly practiceId: string;
      readonly market: string;
      readonly clusterId: string | undefined;
      readonly timeZone: string | undefined;
      readonly defaultLocale: string | undefined;
    }
  | {
      readonly kind: 'practice-create';
      readonly slug: string;
      /** The practice's name in each language it offers. */
      readonly names: Readonly<Record<string, string>>;
      /** The languages it offers, the default first unless --default-locale names another. */
      readonly locales: readonly string[];
      readonly market: string;
      readonly clusterId: string | undefined;
      readonly timeZone: string | undefined;
      readonly defaultLocale: string;
    }
  | { readonly kind: 'verify'; readonly practiceId: string | undefined }
  | { readonly kind: 'roles-reconcile'; readonly practiceId: string | undefined }
  | { readonly kind: 'reset-local' };

export const USAGE = [
  'medibooker-db migrate platform|all',
  'medibooker-db migrate practices [--practice <id>]',
  'medibooker-db provision <practiceId> --market <CC> [--cluster <id>] [--time-zone <IANA>] [--default-locale <locale>]',
  'medibooker-db practice create --slug <slug> --name <locale>=<name> [--name <locale>=<name> …] [--locales <locale,…>] --market <CC> [--cluster <id>] [--time-zone <IANA>] [--default-locale <locale>] (--name-ar <name> and --name-en <name> stand for --name ar=… and --name en=…)',
  'medibooker-db verify [--practice <id>]',
  'medibooker-db roles reconcile [--practice <id>]',
  'medibooker-db reset-local',
].join('; ');

const MARKET = /^[A-Z]{2}$/;
const LOCALE = /^[a-z]{2}$/;

const OPTIONS = {
  practice: { type: 'string' },
  market: { type: 'string' },
  cluster: { type: 'string' },
  'time-zone': { type: 'string' },
  'default-locale': { type: 'string' },
  slug: { type: 'string' },
  'name-ar': { type: 'string' },
  'name-en': { type: 'string' },
  name: { type: 'string', multiple: true },
  locales: { type: 'string' },
} as const;

type OptionName = keyof typeof OPTIONS;

/** The name a command has in the output, for example `migrate practices`. */
export function commandName(command: Command): string {
  switch (command.kind) {
    case 'migrate':
      return `migrate ${command.target}`;
    case 'roles-reconcile':
      return 'roles reconcile';
    case 'practice-create':
      return 'practice create';
    case 'provision':
    case 'verify':
    case 'reset-local':
      return command.kind;
  }
}

/**
 * Whether the runtime knows this IANA time zone. It knows offsets such as +03:00 too, which
 * PostgreSQL reads the other way round: there, +03:00 lies west of Greenwich.
 */
function isTimeZone(value: string): boolean {
  if (/^[+-]/.test(value)) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

function practiceOption(value: string | undefined): string | undefined | null {
  if (value === undefined) return undefined;
  return isPracticeId(value) ? value.toLowerCase() : null;
}

function interpret(
  positionals: readonly string[],
  values: Partial<Record<Exclude<OptionName, 'name'>, string>> & {
    readonly name?: readonly string[] | undefined;
  },
): Command | undefined {
  const given = new Set(Object.keys(values));
  const allows = (...names: OptionName[]): boolean =>
    [...given].every((name) => (names as string[]).includes(name));
  const practiceId = practiceOption(values.practice);
  if (practiceId === null) return undefined;
  const [verb, argument, ...rest] = positionals;

  if (verb === 'migrate' && rest.length === 0) {
    if (argument === 'practices' && allows('practice')) {
      return { kind: 'migrate', target: 'practices', practiceId };
    }
    if ((argument === 'platform' || argument === 'all') && allows()) {
      return { kind: 'migrate', target: argument, practiceId: undefined };
    }
    return undefined;
  }
  if (
    verb === 'provision' &&
    rest.length === 0 &&
    allows('market', 'cluster', 'time-zone', 'default-locale')
  ) {
    const { market, cluster, 'time-zone': timeZone, 'default-locale': defaultLocale } = values;
    if (argument === undefined || !isPracticeId(argument)) return undefined;
    if (market === undefined || !MARKET.test(market)) return undefined;
    if (cluster !== undefined && !isClusterId(cluster)) return undefined;
    if (timeZone !== undefined && !isTimeZone(timeZone)) return undefined;
    if (defaultLocale !== undefined && !LOCALE.test(defaultLocale)) return undefined;
    return {
      kind: 'provision',
      practiceId: argument.toLowerCase(),
      market,
      clusterId: cluster,
      timeZone,
      defaultLocale,
    };
  }
  if (
    verb === 'practice' &&
    argument === 'create' &&
    rest.length === 0 &&
    allows(
      'slug',
      'name',
      'name-ar',
      'name-en',
      'locales',
      'market',
      'cluster',
      'time-zone',
      'default-locale',
    )
  ) {
    const { slug, market, cluster, 'time-zone': timeZone } = values;
    // The slug and the names are judged by the command, which answers why (SLUG_NOT_ALLOWED).
    if (slug === undefined) return undefined;
    if (market === undefined || !MARKET.test(market)) return undefined;
    if (cluster !== undefined && !isClusterId(cluster)) return undefined;
    if (timeZone !== undefined && !isTimeZone(timeZone)) return undefined;
    const languages = practiceLanguagesOf(values);
    if (languages === undefined) return undefined;
    return {
      kind: 'practice-create',
      slug,
      ...languages,
      market,
      clusterId: cluster,
      timeZone,
    };
  }
  if (verb === 'verify' && argument === undefined && allows('practice')) {
    return { kind: 'verify', practiceId };
  }
  if (verb === 'roles' && argument === 'reconcile' && rest.length === 0 && allows('practice')) {
    return { kind: 'roles-reconcile', practiceId };
  }
  if (verb === 'reset-local' && argument === undefined && allows()) {
    return { kind: 'reset-local' };
  }
  return undefined;
}

/**
 * The languages of a new practice and its name in each: `--name <locale>=<name>` once per language
 * (`--name-ar`, `--name-en` as before), the languages from `--locales` or else in the order of the
 * names, the default from `--default-locale` or else the first language. Every language needs a
 * name, and no name is for a language the practice does not offer.
 */
function practiceLanguagesOf(values: {
  readonly name?: readonly string[] | undefined;
  readonly 'name-ar'?: string | undefined;
  readonly 'name-en'?: string | undefined;
  readonly locales?: string | undefined;
  readonly 'default-locale'?: string | undefined;
}):
  | {
      readonly names: Readonly<Record<string, string>>;
      readonly locales: readonly string[];
      readonly defaultLocale: string;
    }
  | undefined {
  const names = new Map<string, string>();
  const pairs: [string, string | undefined][] = [
    ...(values.name ?? []).map((pair): [string, string | undefined] => {
      const at = pair.indexOf('=');
      return at <= 0 ? ['', undefined] : [pair.slice(0, at), pair.slice(at + 1)];
    }),
    ...(values['name-ar'] === undefined ? [] : [['ar', values['name-ar']] as [string, string]]),
    ...(values['name-en'] === undefined ? [] : [['en', values['name-en']] as [string, string]]),
  ];
  for (const [locale, name] of pairs) {
    if (name === undefined || !LOCALE.test(locale) || names.has(locale)) return undefined;
    names.set(locale, name);
  }
  const locales =
    values.locales === undefined
      ? [...names.keys()]
      : values.locales.split(',').map((locale) => locale.trim());
  if (locales.length === 0 || new Set(locales).size !== locales.length) return undefined;
  if (locales.some((locale) => !LOCALE.test(locale) || !names.has(locale))) return undefined;
  if (names.size !== locales.length) return undefined;
  const defaultLocale = values['default-locale'] ?? locales[0];
  if (defaultLocale === undefined || !locales.includes(defaultLocale)) return undefined;
  return { names: Object.fromEntries(names), locales, defaultLocale };
}

/**
 * Parses the arguments after `medibooker-db`; undefined for anything that is not exactly one of
 * the commands of USAGE (exit code 2). Only `--name value` and `--name=value` options.
 */
export function parseCommandLine(args: readonly string[]): Command | undefined {
  try {
    const { positionals, values } = parseArgs({
      args: [...args],
      options: OPTIONS,
      allowPositionals: true,
      strict: true,
    });
    return interpret(positionals, values);
  } catch {
    return undefined;
  }
}
