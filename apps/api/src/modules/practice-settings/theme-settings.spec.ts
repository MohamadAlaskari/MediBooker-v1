import { describe, expect, it } from 'vitest';
import {
  ACTOR,
  cls,
  settingsWorld,
  THEME_ROW,
  writtenBy,
} from '../../../test/support/practice-settings-world.js';
import { ThemeSettings } from './theme-settings.js';

function setUp() {
  const world = settingsWorld();
  const settings = new ThemeSettings(world.txHost, cls, world.asAudit);
  const change = (input: Parameters<ThemeSettings['change']>[1]) =>
    world.inPractice(() => settings.change(ACTOR, input, undefined));
  return { ...world, settings, change };
}

describe('ThemeSettings (W19, BR-23)', () => {
  it('answers the colours and the own letters', async () => {
    expect(await setUp().settings.read()).toEqual(THEME_ROW);
  });

  it('stores an own colour with the steps the server made, under the lock of the row', async () => {
    const { change, db, audit, order } = setUp();
    await change({ preset: 'CUSTOM', customColor: '#FFCC00', initials: ' AN ' });
    expect(order).toEqual(['begin', 'lock practice_themes', 'audit', 'commit']);
    const written = writtenBy(db.practiceTheme.update);
    expect(written).toMatchObject({
      preset: 'CUSTOM',
      customColor: '#ffcc00',
      adjusted: true,
      initials: 'AN',
    });
    expect(written.scale).toHaveLength(11);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'theme.update', subjectId: 'practice-a' }),
    );
  });

  it('keeps the letters a change leaves out, and takes them away with null', async () => {
    const kept = setUp();
    await kept.change({ preset: 'OCEAN' });
    expect(writtenBy(kept.db.practiceTheme.update)).toEqual({
      preset: 'OCEAN',
      customColor: null,
      scale: [],
      adjusted: false,
    });
    const cleared = setUp();
    await cleared.change({ initials: null });
    expect(writtenBy(cleared.db.practiceTheme.update)).toMatchObject({ initials: null });
  });

  it('names every field that fails, and writes nothing', async () => {
    const { change, db } = setUp();
    await expect(change({ preset: 'CUSTOM', initials: 'ANC' })).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
      fieldErrors: [
        { field: 'customColor', code: 'REQUIRED' },
        { field: 'initials', code: 'INVALID_FORMAT' },
      ],
    });
    expect(db.practiceTheme.update).not.toHaveBeenCalled();
  });
});
