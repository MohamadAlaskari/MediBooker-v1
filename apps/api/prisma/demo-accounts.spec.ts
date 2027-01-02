import { describe, expect, it } from 'vitest';
import { demoPracticesFor, type Installation, linesOf } from './demo-accounts.js';

const WEB = 'http://localhost:3000';

/** A password per account that says whose it is. */
function passwordsOf(
  practices: ReturnType<typeof demoPracticesFor>,
  isThere: (email: string) => boolean = () => true,
): ReadonlyMap<string, string> {
  return new Map(
    practices
      .flatMap(({ team, patients }) => [...team, ...patients])
      .filter(({ email }) => isThere(email))
      .map(({ id, email }) => [id, `password-of-${email}`]),
  );
}

function listFor(installation: Installation, isThere?: (email: string) => boolean): string {
  const practices = demoPracticesFor(installation.slug);
  const passwords = passwordsOf(practices, isThere);
  return practices.flatMap((practice) => linesOf(practice, installation, passwords)).join('\n');
}

describe('the list of the demo accounts', () => {
  it('has everyone who can sign in, each with the address and the password', () => {
    const list = listFor({ slug: 'al-noor', webUrl: WEB });
    const accounts = [...list.matchAll(/^ {4}\S.*? (\S+@\S+\.example\.test) +password-of-(\S+)/gm)];
    // Seven of the two teams, and 14 patients in each practice.
    expect(accounts).toHaveLength(7 + 2 * 14);
    expect(accounts.filter(([, email, owner]) => email !== owner)).toEqual([]);
    expect(list.match(/Dazu 6 ohne Konto/g)).toHaveLength(2);
  });

  it('says where each of them signs in', () => {
    const list = listFor({ slug: 'al-noor', webUrl: 'http://localhost:8080' });
    expect(list.match(/Praxisteam: http:\/\/localhost:8080\/dashboard /g)).toHaveLength(2);
    expect(list.match(/Patienten: http:\/\/localhost:8080\/sign-in /g)).toHaveLength(2);
  });

  it.each([
    ['al-noor', 'lindenhof'],
    ['lindenhof', 'al-noor'],
  ])('ends with %s where the installation shows it, and says how to see %s', (shown, other) => {
    const list = listFor({ slug: shown, webUrl: WEB });
    expect(list.indexOf(`(${other})`)).toBeLessThan(list.indexOf(`(${shown})`));
    expect(list).toContain(`(${shown})\n  Diese Praxis zeigt die Installation gerade.`);
    expect(list).toContain(`PRACTICE_SLUG=${other} in .env`);
    expect(list).not.toContain(`PRACTICE_SLUG=${shown} `);
  });

  it('shows neither practice as the present one where the installation has its own', () => {
    const list = listFor({ slug: 'praxis-mueller', webUrl: WEB });
    expect(list).not.toContain('zeigt die Installation gerade.');
    expect(list.match(/Gerade nicht zu sehen/g)).toHaveLength(2);
  });

  it('names only accounts there are: a practice filled before it had patients', () => {
    const team = /^(?:admin|sara|omar|lina)@al-noor\./;
    const list = listFor({ slug: 'al-noor', webUrl: WEB }, (email) => team.test(email));
    expect(list.match(/password-of-/g)).toHaveLength(4);
    expect(list).not.toContain('Patienten:');
    expect(list).not.toContain('(lindenhof)');
  });
});
