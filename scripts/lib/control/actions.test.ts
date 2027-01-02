import { describe, expect, it } from 'vitest';
import {
  actionsOf,
  composeArguments,
  dockerEnvironment,
  type Action,
  type Step,
} from './actions.ts';
import { STACKS, type Mode } from './stacks.ts';

function action(mode: Mode, id: string): Action {
  const found = actionsOf(STACKS[mode]).find((candidate) => candidate.id === id);
  if (found === undefined) throw new Error(`No action ${id} in ${mode}`);
  return found;
}

function composeCommands(mode: Mode, id: string): readonly string[] {
  return action(mode, id)
    .steps.filter((step): step is Extract<Step, { kind: 'compose' }> => step.kind === 'compose')
    .map((step) => composeArguments(STACKS[mode], step).join(' '));
}

describe('the menus', () => {
  it.each(['dev', 'prod'] as const)('%s has unique ids and every promised entry', (mode) => {
    const ids = actionsOf(STACKS[mode]).map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(
      expect.arrayContaining([
        'build',
        'up',
        'stop',
        'restart',
        'links',
        'status',
        'health',
        'logs',
        'shell',
        'migrate',
        'seed',
        'psql',
        'reset-db',
        'smoke',
        'down',
        'purge',
        'clean-caches',
        'clean-docker-cache',
        'clean-node-modules',
      ]),
    );
  });

  it('offers live reload and the test containers only in development', () => {
    const dev = actionsOf(STACKS.dev).map(({ id }) => id);
    const prod = actionsOf(STACKS.prod).map(({ id }) => id);
    expect(dev).toEqual(expect.arrayContaining(['start', 'check', 'integration', 'e2e']));
    for (const id of ['start', 'check', 'integration', 'e2e']) expect(prod).not.toContain(id);
    expect(prod.join(' ')).not.toContain('watch');
  });

  it.each(['dev', 'prod'] as const)('%s asks before everything that deletes data', (mode) => {
    const confirmed = actionsOf(STACKS[mode])
      .filter(({ confirm }) => confirm !== undefined)
      .map(({ id }) => id);
    expect(confirmed).toEqual(['reset-db', 'purge', 'clean-docker-cache', 'clean-node-modules']);
  });

  it('never deletes a volume without asking', () => {
    const unconfirmed = (['dev', 'prod'] as const).flatMap((mode) =>
      actionsOf(STACKS[mode])
        .filter(({ confirm, steps }) => {
          const deletes = steps.some((step) => step.kind === 'compose' && step.args.includes('-v'));
          return deletes && confirm === undefined;
        })
        .map(({ id }) => id),
    );
    expect(unconfirmed).toEqual([]);
  });
});

describe('the commands', () => {
  it('start development: one build, then the containers with its profile', () => {
    expect(composeCommands('dev', 'up')).toEqual([
      'compose --env-file .env -f compose.dev.yaml --profile app build api',
      'compose --env-file .env -f compose.dev.yaml --profile app up -d --wait --wait-timeout 300 --no-build',
    ]);
  });

  it('start production: what was built, in its own project and environment file', () => {
    expect(composeCommands('prod', 'up')).toEqual([
      'compose --env-file .env.prod -f compose.prod.yaml up -d --wait --wait-timeout 300',
    ]);
  });

  it('show the links and the health after a start', () => {
    for (const mode of ['dev', 'prod'] as const) {
      const kinds = action(mode, 'up').steps.map(({ kind }) => kind);
      expect(kinds.slice(-2)).toEqual(['links', 'health']);
    }
  });

  it('start with live reload ends in the watcher', () => {
    const { steps } = action('dev', 'start');
    expect(steps.at(-1)).toMatchObject({ kind: 'compose', args: ['watch', '--no-up'] });
  });

  it('build the test image first: the containers hold a copy of the sources', () => {
    expect(composeCommands('dev', 'check')).toEqual([
      'compose --env-file .env -f compose.dev.yaml --profile tools build tools',
      'compose --env-file .env -f compose.dev.yaml --profile tools run --rm --no-deps tools',
    ]);
  });

  it('seed production through its own profile, and start what does not run yet', () => {
    const [up] = composeCommands('prod', 'up');
    expect(composeCommands('prod', 'seed')).toEqual([
      'compose --env-file .env.prod -f compose.prod.yaml --profile demo build seed',
      'compose --env-file .env.prod -f compose.prod.yaml --profile demo run --rm seed',
      up,
      'compose --env-file .env.prod -f compose.prod.yaml --profile demo exec api node dist/cli/generate-slots.js',
      ...composeCommands('prod', 'demo-accounts'),
    ]);
  });

  it('seed development only on request: an installation starts empty (2026-12-01)', () => {
    const [, up] = composeCommands('dev', 'up');
    // Built first: the demo data are those of the sources as they are, not of the last build.
    expect(composeCommands('dev', 'seed')).toEqual([
      'compose --env-file .env -f compose.dev.yaml --profile app --profile demo build seed',
      'compose --env-file .env -f compose.dev.yaml --profile app --profile demo run --rm seed',
      up,
      'compose --env-file .env -f compose.dev.yaml --profile app --profile demo exec api node dist/cli/generate-slots.js',
      ...composeCommands('dev', 'demo-accounts'),
    ]);
    expect(action('dev', 'seed').steps.at(-2)).toEqual({ kind: 'links' });
    // Neither "Starten" nor "Neu starten" names the profile of the seed.
    for (const id of ['up', 'restart']) {
      expect(composeCommands('dev', id).join(' ')).not.toContain('demo');
    }
  });

  it('show who can sign in after the seed, and again in the entry right behind it', () => {
    expect(composeCommands('dev', 'demo-accounts')).toEqual([
      'compose --env-file .env -f compose.dev.yaml --profile app --profile demo run --rm --no-deps seed pnpm --filter @medibooker/api db:demo-accounts',
    ]);
    expect(composeCommands('prod', 'demo-accounts')).toEqual([
      'compose --env-file .env.prod -f compose.prod.yaml --profile demo run --rm --no-deps seed pnpm --filter @medibooker/api db:demo-accounts',
    ]);
    for (const mode of ['dev', 'prod'] as const) {
      const ids = actionsOf(STACKS[mode]).map(({ id }) => id);
      expect(ids.indexOf('demo-accounts')).toBe(ids.indexOf('seed') + 1);
      // The one step that prints passwords says so: a pipeline leaves it out (medibooker.test.ts).
      const printing = actionsOf(STACKS[mode]).flatMap(({ id, steps }) =>
        steps.flatMap((step) => (step.kind === 'compose' && step.showsPasswords ? [id] : [])),
      );
      expect(printing).toEqual(['seed', 'demo-accounts']);
    }
  });

  it('remove every profile with all of its images when asked to purge', () => {
    expect(composeCommands('prod', 'purge')).toEqual([
      'compose --env-file .env.prod -f compose.prod.yaml --profile * down -v --rmi all --remove-orphans',
    ]);
  });

  it('send a test e-mail through the running API, on both stacks', () => {
    expect(composeCommands('dev', 'mail-test')).toEqual([
      'compose --env-file .env -f compose.dev.yaml --profile app exec api node dist/cli/send-test-mail.js',
    ]);
    expect(composeCommands('prod', 'mail-test')).toEqual([
      'compose --env-file .env.prod -f compose.prod.yaml exec api node dist/cli/send-test-mail.js',
    ]);
  });

  it('make an account the admin through the running API, on both stacks', () => {
    expect(composeCommands('dev', 'staff-admin')).toEqual([
      'compose --env-file .env -f compose.dev.yaml --profile app exec api node dist/cli/staff-role.js',
    ]);
    expect(composeCommands('prod', 'staff-admin')).toEqual([
      'compose --env-file .env.prod -f compose.prod.yaml exec api node dist/cli/staff-role.js',
    ]);
  });

  it('create a practice with medibooker-db, as the provisioner, as the last entries', () => {
    expect(composeCommands('dev', 'practice-create')).toEqual([
      'compose --env-file .env -f compose.dev.yaml --profile app run --rm migrate node src/cli.ts practice create',
    ]);
    expect(composeCommands('prod', 'practice-create')).toEqual([
      'compose --env-file .env.prod -f compose.prod.yaml --profile operator run --rm practice practice create',
    ]);
    for (const mode of ['dev', 'prod'] as const) {
      expect(
        actionsOf(STACKS[mode])
          .slice(-2)
          .map(({ id }) => id),
      ).toEqual(['staff-admin', 'practice-create']);
    }
  });

  it('appends further arguments as single words, spaces included', () => {
    const step = { kind: 'compose', args: ['run', '--rm', 'practice'] } as const;
    expect(
      composeArguments(STACKS.prod, step, undefined, ['--name-en', 'Al Shifa Clinic']),
    ).toEqual([
      'compose',
      '--env-file',
      '.env.prod',
      '-f',
      'compose.prod.yaml',
      'run',
      '--rm',
      'practice',
      '--name-en',
      'Al Shifa Clinic',
    ]);
  });

  it.each(['mail-setup', 'mail-off'])(
    '%s writes first and then creates the API anew, which a restart would not',
    (id) => {
      for (const mode of ['dev', 'prod'] as const) {
        const { steps } = action(mode, id);
        expect(steps[0]?.kind).toBe(id);
        expect(composeCommands(mode, id).at(-1)).toContain(' up -d --wait');
        expect(composeCommands(mode, id).join(' ')).not.toContain(' restart');
      }
    },
  );

  it('restart only the services that keep running', () => {
    expect(composeCommands('dev', 'restart')[0]).toMatch(/restart api web mailpit azurite$/);
    expect(composeCommands('prod', 'restart')[0]).toMatch(/restart api web proxy mailpit$/);
  });

  it('check the file storage through the running API, on both stacks', () => {
    expect(composeCommands('dev', 'storage-test')).toEqual([
      'compose --env-file .env -f compose.dev.yaml --profile app exec api node dist/cli/check-storage.js',
    ]);
    expect(composeCommands('prod', 'storage-test')).toEqual([
      'compose --env-file .env.prod -f compose.prod.yaml exec api node dist/cli/check-storage.js',
    ]);
  });

  it('enter an account only where no emulator holds the files', () => {
    const dev = actionsOf(STACKS.dev).map(({ id }) => id);
    expect(dev).not.toContain('storage-setup');
    expect(dev).not.toContain('storage-off');
    for (const id of ['storage-setup', 'storage-off']) {
      const { steps } = action('prod', id);
      expect(steps[0]?.kind).toBe(id);
      expect(composeCommands('prod', id).at(-1)).toContain(' up -d --wait');
      expect(composeCommands('prod', id).join(' ')).not.toContain(' restart');
    }
  });

  it('say that resetting development also deletes the files in Azurite', () => {
    expect(action('dev', 'reset-db').confirm).toContain('Azurite');
    expect(action('prod', 'reset-db').confirm).not.toContain('Azurite');
  });
});

describe('composeArguments', () => {
  const stack = STACKS.dev;

  it('appends a chosen service', () => {
    const step: Step = { kind: 'compose', args: ['logs', '-f'], service: 'optional' };
    expect(composeArguments(stack, step, 'api').slice(-3)).toEqual(['logs', '-f', 'api']);
    expect(composeArguments(stack, step).slice(-2)).toEqual(['logs', '-f']);
  });

  it('opens a shell in the chosen service', () => {
    const step: Step = { kind: 'compose', args: ['exec'], service: 'required' };
    expect(composeArguments(stack, step, 'web').slice(-3)).toEqual(['exec', 'web', 'sh']);
  });
});

describe('dockerEnvironment', () => {
  it('keeps the environment and switches the plugin hooks off, also over a user setting', () => {
    expect(dockerEnvironment({ PATH: '/bin', DOCKER_CLI_HOOKS: 'true' })).toEqual({
      PATH: '/bin',
      DOCKER_CLI_HOOKS: 'false',
    });
  });
});
