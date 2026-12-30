import { Module } from '@nestjs/common';
import { Clock } from '../../common/time/clock.js';
import { ENV } from '../../config/env.module.js';
import { objectStorageFor } from './object-storage.factory.js';
import { ObjectStorage } from './object-storage.js';

/** File storage (F09, ADR 0015): the pictures of a practice (ADR 0018), and later its files (R02). */
@Module({
  providers: [{ provide: ObjectStorage, inject: [ENV, Clock], useFactory: objectStorageFor }],
  exports: [ObjectStorage],
})
export class ObjectStorageModule {}
