import { Module } from '@nestjs/common';
import { PlatformDatabaseModule } from '../../common/database/platform-database.module.js';
import { SecurityModule } from '../../common/security/security.module.js';
import { TenancyModule } from '../../common/tenancy/tenancy.module.js';
import { ENV } from '../../config/env.module.js';
import { AccountNotifications } from './account-notifications.js';
import { AccountOutbox } from './account-outbox.js';
import { EmailSender, emailSenderFor } from './email-sender.js';
import { InstallationPractice } from './installation-practice.js';
import { PracticeNotifications } from './practice-notifications.js';
import { PracticeOutbox } from './practice-outbox.js';

/**
 * Account and security e-mails (A02), and the practices' own e-mails through their outbox: the
 * invitation to the team (E09) now, the appointment e-mails with N01.
 */
@Module({
  // Tenancy: the practice's own settings and outbox, and its e-mails' runs (A04, M03 part 2).
  imports: [PlatformDatabaseModule, SecurityModule, TenancyModule],
  providers: [
    AccountNotifications,
    AccountOutbox,
    InstallationPractice,
    PracticeNotifications,
    PracticeOutbox,
    { provide: EmailSender, inject: [ENV], useFactory: emailSenderFor },
  ],
  exports: [AccountNotifications, InstallationPractice, PracticeNotifications, PracticeOutbox],
})
export class NotificationsModule {}
