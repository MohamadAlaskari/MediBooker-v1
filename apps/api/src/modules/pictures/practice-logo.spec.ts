import { ForbiddenException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { cls, picturesWorld, uploadOf } from '../../../test/support/pictures-world.js';
import { ACTOR } from '../../../test/support/practice-settings-world.js';
import { LOGO_AUDIT, PracticeLogo } from './practice-logo.js';

function setUp() {
  const world = picturesWorld();
  const logo = new PracticeLogo(
    world.txHost,
    cls,
    world.intake,
    world.store,
    world.asAudit,
    world.clock,
  );
  return { world, logo };
}

describe('PracticeLogo (W19, BR-23)', () => {
  it('says that there is none', async () => {
    const { world, logo } = setUp();
    await expect(world.inPractice(() => logo.read())).resolves.toEqual({
      picture: null,
      uploads: true,
    });
  });

  it('takes the place of the one before in one transaction, and deletes its files after it', async () => {
    const { world, logo } = setUp();
    const before = await world.existing({ kind: 'LOGO' });
    const answer = await world.inPractice(() => logo.replace(ACTOR, uploadOf(), undefined));
    const [now] = world.live('LOGO');
    expect(answer.picture).toEqual({ id: now?.id, width: 512, height: 256, widths: [96, 512] });
    expect(world.pictures).toHaveLength(1);
    expect(now?.id).not.toBe(before.id);
    await expect(world.filesOf(before)).resolves.toEqual([]);
    expect(world.actions()).toEqual([LOGO_AUDIT.update]);
    expect(world.order).toEqual(['begin', 'lock memberships', 'lock practice_themes', 'commit']);
  });

  it('keeps the one before when the new one is refused', async () => {
    const { world, logo } = setUp();
    const before = await world.existing({ kind: 'LOGO' });
    world.members.managing = false;
    await expect(
      world.inPractice(() => logo.replace(ACTOR, uploadOf(), undefined)),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(world.pictures.map(({ id }) => id)).toEqual([before.id]);
    await expect(world.filesOf(before)).resolves.toEqual([96, 512]);
  });

  it('is removed with its files, and nothing happens without one', async () => {
    const { world, logo } = setUp();
    const before = await world.existing({ kind: 'LOGO' });
    const gone = { picture: null, uploads: true };
    await expect(world.inPractice(() => logo.remove(ACTOR, undefined))).resolves.toEqual(gone);
    await expect(world.filesOf(before)).resolves.toEqual([]);
    await expect(world.inPractice(() => logo.remove(ACTOR, undefined))).resolves.toEqual(gone);
    expect(world.actions()).toEqual([LOGO_AUDIT.remove]);
  });
});
