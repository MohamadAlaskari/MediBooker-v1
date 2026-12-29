import { Module } from '@nestjs/common';
import { PlatformDatabaseModule } from '../../common/database/platform-database.module.js';
import { SecurityModule } from '../../common/security/security.module.js';
import { TenancyModule } from '../../common/tenancy/tenancy.module.js';
import { PublicPracticeModule } from '../public-practice/public-practice.module.js';
import { GeneralSettings } from './general-settings.js';
import { PageSettings } from './page-settings.js';
import { PracticeListingSettings } from './practice-listing.js';
import { PracticeSettingsController } from './practice-settings.controller.js';
import { ThemeSettings } from './theme-settings.js';

/** The practice's settings: general, public page and colours, as its management sets them (M01). */
@Module({
  imports: [TenancyModule, PlatformDatabaseModule, SecurityModule, PublicPracticeModule],
  controllers: [PracticeSettingsController],
  providers: [PracticeListingSettings, GeneralSettings, PageSettings, ThemeSettings],
})
export class PracticeSettingsModule {}
