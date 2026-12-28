import { Module } from '@nestjs/common';
import { TenancyModule } from '../../common/tenancy/tenancy.module.js';
import { PublicInstallationController } from './public-installation.controller.js';
import { PublicPracticeController } from './public-practice.controller.js';
import { PublicPracticeService } from './public-practice.service.js';

/**
 * The public practice page's data (P02) and the frame of an installation (M01). Practice resolution
 * comes from the tenancy layer.
 */
@Module({
  imports: [TenancyModule],
  controllers: [PublicPracticeController, PublicInstallationController],
  providers: [PublicPracticeService],
})
export class PublicPracticeModule {}
