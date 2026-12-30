import type { IncomingMessage } from 'node:http';
import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import type { Actor } from '../../common/security/actor.js';
import { RunningLimit } from '../../common/tenancy/running-limit.js';
import { MAX_UPLOAD_BYTES, type PictureKind } from './domain/picture.rules.js';
import { type EncodedPicture, PictureEncoder } from './picture-encoder.js';
import { PictureStore } from './picture-store.js';
import { readUpload } from './upload-body.js';

/** Each holds its file in memory until it is encoded: at most 40 MB in this process. */
const UPLOADS_AT_A_TIME = 4;
/** Two windows. The web sends one file after the other; nobody holds every place with slow ones. */
const UPLOADS_AT_A_TIME_PER_ACCOUNT = 2;

/**
 * What every upload passes before anything is stored: a storage that can take it, a place among the
 * few under way, a body within the limit, and the encoder, which refuses what is no picture.
 */
@Injectable()
export class PictureIntake {
  private readonly underWay = new RunningLimit();
  private readonly perAccount = new RunningLimit();

  constructor(
    private readonly store: PictureStore,
    private readonly encoder: PictureEncoder,
  ) {}

  async take<T>(
    kind: PictureKind,
    { userId }: Pick<Actor, 'userId'>,
    request: IncomingMessage,
    keep: (picture: EncodedPicture) => Promise<T>,
  ): Promise<T> {
    if (!this.store.ready) throw new ServiceUnavailableException();
    return this.perAccount.run(userId, UPLOADS_AT_A_TIME_PER_ACCOUNT, () =>
      this.underWay.run('uploads', UPLOADS_AT_A_TIME, async () => {
        const upload = await readUpload(request, MAX_UPLOAD_BYTES);
        return keep(await this.encoder.encode(kind, upload));
      }),
    );
  }
}
