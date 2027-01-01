import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { LOCALES, messages } from '@medibooker/i18n';
import { describe, expect, it } from 'vitest';
import { categoryOf } from './domain/audit-log.rules.js';

const SOURCES = path.resolve(import.meta.dirname, '../..');
/** A constant such as `staff.second-factor.reset`. */
const ACTION = /'([a-z_]+(?:\.[a-z_-]+)+)'/g;

/** Every action the API writes to a practice's log, read from its code: no list of them exists. */
function writtenActions(): string[] {
  const actions = new Set<string>();
  for (const file of readdirSync(SOURCES, { recursive: true, encoding: 'utf8' })) {
    if (!file.endsWith('.ts') || file.endsWith('.spec.ts') || file.startsWith('generated'))
      continue;
    const source = readFileSync(path.join(SOURCES, file), 'utf8');
    for (const [, action] of source.matchAll(ACTION)) {
      if (action !== undefined && categoryOf(action) !== null) actions.add(action);
    }
  }
  return [...actions].sort();
}

describe('the texts of the audit log (M03 part 3b, W18)', () => {
  const actions = writtenActions();

  it('finds what the code writes', () => {
    expect(actions).toEqual(expect.arrayContaining(['patient.read', 'staff.support.grant']));
  });

  it.each(LOCALES)('has a text for every action that is written, in %s', (locale) => {
    const texts: Readonly<Record<string, string>> = messages[locale].dashboard.auditEvents;
    expect(actions.filter((action) => !(action.replaceAll(/[.-]/g, '_') in texts))).toEqual([]);
  });
});
