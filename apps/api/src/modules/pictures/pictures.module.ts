import { Module } from '@nestjs/common';
import { TenancyModule } from '../../common/tenancy/tenancy.module.js';
import { ObjectStorageModule } from '../storage/object-storage.module.js';
import { DoctorPhotos } from './doctor-photos.js';
import { PictureEncoder } from './picture-encoder.js';
import { PictureIntake } from './picture-intake.js';
import { PictureReading } from './picture-reading.js';
import { PictureStore } from './picture-store.js';
import { PictureSweepJob } from './picture-sweep.job.js';
import {
  DoctorPhotosController,
  MyPhotoController,
  PracticePictureFilesController,
  PracticePicturesController,
} from './pictures.controller.js';
import { PracticeLogo } from './practice-logo.js';
import { PracticePictures } from './practice-pictures.js';
import { PublicPicturesController } from './public-pictures.controller.js';

/**
 * The pictures of a practice (M01 part 3, ADR 0018): those of its public page, its logo, and the
 * photos of its doctors, each shown only with the doctor's own consent to it (BR-24).
 */
@Module({
  imports: [TenancyModule, ObjectStorageModule],
  controllers: [
    PracticePicturesController,
    DoctorPhotosController,
    MyPhotoController,
    PracticePictureFilesController,
    PublicPicturesController,
  ],
  providers: [
    PictureEncoder,
    PictureIntake,
    PictureReading,
    PictureStore,
    PictureSweepJob,
    PracticePictures,
    PracticeLogo,
    DoctorPhotos,
  ],
})
export class PicturesModule {}
