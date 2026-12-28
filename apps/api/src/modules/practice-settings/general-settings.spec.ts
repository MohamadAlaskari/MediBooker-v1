import { describe, expect, it } from 'vitest';
import {
  ACTOR,
  cls,
  settingsWorld,
  SETTINGS_ROW,
  writtenBy,
} from '../../../test/support/practice-settings-world.js';
import { GeneralSettings } from './general-settings.js';

function setUp(options: Parameters<typeof settingsWorld>[0] = {}) {
  const world = settingsWorld(options);
  const settings = new GeneralSettings(world.txHost, cls, world.asListing, world.asAudit);
  const change = (input: Parameters<GeneralSettings['change']>[1]) =>
    world.inPractice(() => settings.change(ACTOR, input, '192.0.2.1'));
  return { ...world, settings, change };
}

describe('GeneralSettings.read (W17)', () => {
  it('answers the name of the registry with the settings, the languages in the order of the product', async () => {
    const { settings, inPractice } = setUp();
    const { id, ...row } = SETTINGS_ROW;
    expect(id).toBe(1);
    expect(await inPractice(() => settings.read())).toEqual({
      ...row,
      name: { ar: 'عيادة النور', en: 'Al Noor' },
      supportedLocales: ['ar', 'en'],
    });
  });
});

describe('GeneralSettings.change', () => {
  it('writes only what is given, under the lock of the row, with one audit row', async () => {
    const { change, db, audit, listing, order } = setUp();
    await change({ phone: null, weekendDays: [6, 5, 6], minLeadTimeMinutes: 60 });
    expect(order).toEqual(['begin', 'lock practice_settings', 'audit', 'commit']);
    expect(writtenBy(db.practiceSettings.update)).toEqual({
      phone: null,
      weekendDays: [5, 6],
      minLeadTimeMinutes: 60,
      supportedLocales: ['ar', 'en'],
      defaultLocale: 'ar',
    });
    expect(audit.record.mock.calls).toEqual([
      [
        {
          userId: ACTOR.userId,
          action: 'settings.update',
          subjectId: 'practice-a',
          ipHash: 'ip-hash',
        },
      ],
    ]);
    expect(listing.rename).not.toHaveBeenCalled();
  });

  it('writes every field it knows', async () => {
    const { change, db } = setUp();
    await change({
      address: { ar: ' شارع العليا ', en: '' },
      email: 'praxis@al-noor.example',
      supportedLocales: ['en'],
      defaultLocale: 'en',
      weekStart: 1,
      hourCycle: 'h12',
      numberingSystem: 'arab',
      maxHorizonDays: 30,
      cancellationDeadlineHours: 48,
      maxFutureAppointmentsPerPatient: 4,
    });
    expect(writtenBy(db.practiceSettings.update)).toEqual({
      address: { ar: 'شارع العليا' },
      email: 'praxis@al-noor.example',
      supportedLocales: ['en'],
      defaultLocale: 'en',
      weekStart: 1,
      hourCycle: 'h12',
      numberingSystem: 'arab',
      maxHorizonDays: 30,
      cancellationDeadlineHours: 48,
      maxFutureAppointmentsPerPatient: 4,
    });
  });

  it('renames the practice in the registry as its last statement, and keeps the names of other languages', async () => {
    const { change, listing, order } = setUp();
    await change({ name: { ar: 'مركز النور', en: 'Noor Centre', de: 'Praxis Noor' } });
    expect(order).toEqual(['begin', 'lock practice_settings', 'audit', 'rename', 'commit']);
    expect(listing.rename).toHaveBeenCalledWith(ACTOR.userId, 'practice-a', {
      ar: 'مركز النور',
      en: 'Noor Centre',
      de: 'Praxis Noor',
    });
  });

  it('takes its own change back when the registry does not take the name', async () => {
    const { change, listing, order } = setUp();
    listing.rename.mockRejectedValueOnce(new Error('the registry is away'));
    await expect(change({ name: { ar: 'النور', en: 'Noor' } })).rejects.toThrow('is away');
    expect(order).not.toContain('commit');
  });

  it('reads the names only under the lock: a change before it may have written another', async () => {
    const { change, listing, order } = setUp();
    listing.read.mockImplementationOnce(() => {
      order.push('names');
      return Promise.resolve({ name: { ar: 'النور', en: 'Noor', de: 'Noor' }, published: false });
    });
    await change({ supportedLocales: ['ar', 'en', 'de'] });
    expect(order.slice(0, 3)).toEqual(['begin', 'lock practice_settings', 'names']);
  });

  it('needs a name in every language it offers after the change', async () => {
    const { change, db, listing } = setUp();
    const missing = {
      code: 'VALIDATION_FAILED',
      fieldErrors: [{ field: 'name.de', code: 'REQUIRED' }],
    };
    // The new language without a name, and the same with a name for the others only.
    await expect(change({ supportedLocales: ['ar', 'en', 'de'] })).rejects.toMatchObject(missing);
    await expect(
      change({ supportedLocales: ['ar', 'en', 'de'], name: { ar: 'النور', en: 'Al Noor' } }),
    ).rejects.toMatchObject(missing);
    expect(db.practiceSettings.update).not.toHaveBeenCalled();
    expect(listing.rename).not.toHaveBeenCalled();
    // A change of something else never asks for a name nobody touched.
    listing.read.mockResolvedValue({ name: {}, published: false });
    await expect(change({ weekStart: 1 })).resolves.toBeDefined();
  });

  it('names every field that fails, at once', async () => {
    const { change } = setUp();
    await expect(
      change({
        name: { ar: 'A', en: '' },
        address: { ar: 'سطر\nآخر' },
        supportedLocales: ['ar', 'en'],
        defaultLocale: 'de',
      }),
    ).rejects.toMatchObject({
      fieldErrors: [
        { field: 'name.ar', code: 'INVALID_FORMAT' },
        { field: 'name.en', code: 'REQUIRED' },
        { field: 'address.ar', code: 'INVALID_FORMAT' },
        { field: 'defaultLocale', code: 'INVALID_VALUE' },
      ],
    });
  });
});
