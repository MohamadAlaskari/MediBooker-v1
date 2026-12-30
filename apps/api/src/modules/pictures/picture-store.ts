import { InjectTransactionHost } from '@nestjs-cls/transactional';
import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { DomainException } from '../../common/errors/domain.exception.js';
import type { PracticeTransactionHost } from '../../common/tenancy/practice-transactional.adapter.js';
import { Clock } from '../../common/time/clock.js';
import { dbInstantOf } from '../../common/time/convert.js';
import { ObjectKey } from '../storage/object-key.js';
import { ObjectStorage, ObjectStorageError, type StoredObject } from '../storage/object-storage.js';
import { filePathOf, type PictureKind, STORED_TYPE } from './domain/picture.rules.js';
import type { EncodedPicture } from './picture-encoder.js';

/** A picture's files, as much of it as deleting them needs. */
export interface PictureFiles {
  readonly id: string;
  readonly widths: readonly number[];
}

/** What a new picture is, before it is one. */
export interface NewPicture {
  readonly kind: PictureKind;
  /** Exactly with a photo of a doctor. */
  readonly staffMemberId?: string;
}

function logFieldsOf(error: unknown, practiceId: string) {
  return error instanceof ObjectStorageError
    ? { practiceId, reasonCode: error.failure }
    : { practiceId, err: error };
}

function keyOf(practiceId: string, pictureId: string, width: number): ObjectKey {
  return ObjectKey.of(practiceId, filePathOf(pictureId, width));
}

/**
 * Where pictures are kept (ADR 0018): a row in the practice's database and files in the object
 * storage, which takes part in no transaction and cannot list what it holds. So the row comes first,
 * and is no picture until its files are stored; and the row of a removed one stays until its files
 * are gone. What an error or a stop of the process leaves in between, the hourly sweep finds.
 */
@Injectable()
export class PictureStore {
  constructor(
    @InjectTransactionHost('practice') private readonly txHost: PracticeTransactionHost,
    private readonly storage: ObjectStorage,
    private readonly clock: Clock,
    private readonly logger: PinoLogger,
  ) {
    logger.setContext(PictureStore.name);
  }

  /** Whether this installation can keep files at all. */
  get ready(): boolean {
    return this.storage.configured;
  }

  /**
   * Stores the files of a new picture and then asks `accept`, whose transaction makes it one with
   * `finish` and may still refuse it. Whatever fails, nothing of the picture is left.
   */
  async add<T>(
    practiceId: string,
    { kind, staffMemberId }: NewPicture,
    { width, height, files }: EncodedPicture,
    accept: (pictureId: string) => Promise<T>,
  ): Promise<T> {
    const widths = files.map((file) => file.width);
    const { id } = await this.txHost.tx.picture.create({
      data: {
        kind,
        staffMemberId: staffMemberId ?? null,
        width,
        height,
        widths,
        createdAt: dbInstantOf(this.clock.now()),
      },
      select: { id: true },
    });
    try {
      const puts = files.map((file) =>
        this.storage.put(keyOf(practiceId, id, file.width), file.bytes, STORED_TYPE),
      );
      // All of them end before anything is deleted again: none arrives after its picture is gone.
      await Promise.allSettled(puts);
      await Promise.all(puts);
      return await accept(id);
    } catch (error) {
      await this.takeBack(practiceId, { id, widths });
      if (error instanceof ObjectStorageError) throw this.unavailable(error, practiceId);
      throw error;
    }
  }

  /**
   * In the transaction that accepts it: from its commit on it is a picture. Not one the sweep took
   * back meanwhile, whose files are gone.
   */
  async finish(pictureId: string, place: { readonly sortOrder?: number } = {}): Promise<void> {
    await this.txHost.tx.picture.update({
      where: { id: pictureId, removedAt: null },
      data: { storedAt: dbInstantOf(this.clock.now()), ...place },
      select: { id: true },
    });
  }

  /**
   * After the commit that removed them: deletes the files, then the rows. Never rejects, because the
   * pictures are off every page already; what stays, the sweep deletes.
   */
  async clear(practiceId: string, pictures: readonly PictureFiles[]): Promise<void> {
    for (const { id, widths } of pictures) {
      try {
        await Promise.all(widths.map((width) => this.storage.delete(keyOf(practiceId, id, width))));
        await this.txHost.tx.picture.deleteMany({ where: { id, removedAt: { not: null } } });
      } catch (error) {
        this.logger.warn(logFieldsOf(error, practiceId), 'files of a picture not deleted yet');
      }
    }
  }

  /** One file to send. 404 when it is not there: a restored database can name a deleted one. */
  async open(practiceId: string, pictureId: string, width: number): Promise<StoredObject> {
    let file: StoredObject | undefined;
    try {
      file = await this.storage.get(keyOf(practiceId, pictureId, width));
    } catch (error) {
      if (error instanceof ObjectStorageError) throw this.unavailable(error, practiceId);
      throw error;
    }
    if (file === undefined) throw new DomainException('NOT_FOUND');
    return file;
  }

  private async takeBack(practiceId: string, picture: PictureFiles): Promise<void> {
    try {
      await this.txHost.tx.picture.updateMany({
        where: { id: picture.id, removedAt: null },
        data: { removedAt: dbInstantOf(this.clock.now()), alt: {} },
      });
    } catch (error) {
      this.logger.warn(logFieldsOf(error, practiceId), 'refused picture not marked as removed');
      return;
    }
    await this.clear(practiceId, [picture]);
  }

  /** 503 for a storage that fails or is away: which one it is and why, only the log says. */
  private unavailable(error: ObjectStorageError, practiceId: string): ServiceUnavailableException {
    this.logger.warn(logFieldsOf(error, practiceId), 'file storage failed');
    return new ServiceUnavailableException();
  }
}
