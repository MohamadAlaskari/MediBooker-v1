import type { ServerResponse } from 'node:http';
import { Body, Controller, Get, Headers, Ip, Patch, Put, Res } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCookieAuth,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Actor } from '../../common/security/actor.js';
import { CurrentUser } from '../../common/security/current-user.decorator.js';
import { PracticeScoped } from '../../common/tenancy/practice-scoped.decorator.js';
import { PublicPracticeDto } from '../public-practice/public-practice.dto.js';
import { GeneralSettings } from './general-settings.js';
import { PageSettings } from './page-settings.js';
import {
  PracticePagePatchDto,
  PracticePageSettingsDto,
  PracticeSettingsDto,
  PracticeSettingsPatchDto,
  PracticeThemeDto,
  PracticeThemePatchDto,
  PublicationDto,
} from './practice-settings.dto.js';
import { ThemeSettings } from './theme-settings.js';

/** Per route, address and minute: what management changes by hand, as for the services (M02). */
const SETTINGS_CHANGE_LIMIT = { default: { limit: 30, ttl: 60_000 } };

/**
 * The settings of the practice (M01): who it is and how patients book (W17), its public page (W20)
 * and its colours (W19). The team reads them, only practice management changes them (D17), and support
 * it let into the settings (ADR 0005 §9.4); every change is audited. Publishing is for management alone.
 */
@ApiTags('practice-settings')
@ApiBearerAuth()
@ApiCookieAuth('mb_access')
@ApiParam({ name: 'practiceId', type: String, format: 'uuid' })
@Controller('practices/:practiceId/settings')
export class PracticeSettingsController {
  constructor(
    private readonly general: GeneralSettings,
    private readonly page: PageSettings,
    private readonly theme: ThemeSettings,
  ) {}

  @PracticeScoped('id', { staff: 'member' })
  @ApiOperation({ summary: 'The name, contact, languages, formats and booking rules' })
  @ApiOkResponse({ type: PracticeSettingsDto })
  @Get()
  async getPracticeSettings(): Promise<PracticeSettingsDto> {
    return this.general.read();
  }

  @Throttle(SETTINGS_CHANGE_LIMIT)
  @PracticeScoped('id', { staff: 'settings' })
  @ApiOperation({
    summary:
      'Change them; the name is needed in every language offered; practice management, or support it let into the settings',
  })
  @ApiOkResponse({ type: PracticeSettingsDto })
  @Patch()
  async changePracticeSettings(
    @CurrentUser() actor: Actor,
    @Body() input: PracticeSettingsPatchDto,
    @Ip() ip: string,
  ): Promise<PracticeSettingsDto> {
    return this.general.change(actor, input, ip);
  }

  @PracticeScoped('id', { staff: 'member' })
  @ApiOperation({ summary: 'The texts, sections and legal pages of the public page' })
  @ApiOkResponse({ type: PracticePageSettingsDto })
  @Get('practice-page')
  async getPracticePageSettings(): Promise<PracticePageSettingsDto> {
    return this.page.read();
  }

  @PracticeScoped('id', { staff: 'member' })
  @ApiOperation({
    summary:
      'The public page as visitors will see it, from what is saved, also before it is public',
  })
  @ApiHeader({
    name: 'Accept-Language',
    required: false,
    description: "Chooses among the practice's locales; default: its default locale",
  })
  @ApiOkResponse({ type: PublicPracticeDto })
  @Get('practice-page/preview')
  async previewPracticePage(
    @Headers('accept-language') acceptLanguage: string | undefined,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<PublicPracticeDto> {
    const practice = await this.page.preview(acceptLanguage);
    response.setHeader('Content-Language', practice.locale);
    return practice;
  }

  @Throttle(SETTINGS_CHANGE_LIMIT)
  @PracticeScoped('id', { staff: 'settings' })
  @ApiOperation({
    summary:
      'Change the public page; it keeps the legal pages it needs; practice management, or support it let into the settings',
  })
  @ApiOkResponse({ type: PracticePageSettingsDto })
  @Patch('practice-page')
  async changePracticePageSettings(
    @CurrentUser() actor: Actor,
    @Body() input: PracticePagePatchDto,
    @Ip() ip: string,
  ): Promise<PracticePageSettingsDto> {
    return this.page.change(actor, input, ip);
  }

  @Throttle(SETTINGS_CHANGE_LIMIT)
  @PracticeScoped('id', { staff: 'management' })
  @ApiOperation({
    summary:
      'Publish the page or take it offline; PRACTICE_PAGE_INCOMPLETE names the legal pages it misses',
  })
  @ApiOkResponse({ type: PracticePageSettingsDto })
  @Put('publication')
  async setPracticePublication(
    @CurrentUser() actor: Actor,
    @Body() input: PublicationDto,
    @Ip() ip: string,
  ): Promise<PracticePageSettingsDto> {
    return this.page.setPublished(actor, input.published, ip);
  }

  @PracticeScoped('id', { staff: 'member' })
  @ApiOperation({ summary: 'The colours and the letters beside the name' })
  @ApiOkResponse({ type: PracticeThemeDto })
  @Get('theme')
  async getPracticeTheme(): Promise<PracticeThemeDto> {
    return this.theme.read();
  }

  @Throttle(SETTINGS_CHANGE_LIMIT)
  @PracticeScoped('id', { staff: 'settings' })
  @ApiOperation({
    summary: 'Choose a preset or an own colour, whose steps the server makes readable (BR-23)',
  })
  @ApiOkResponse({ type: PracticeThemeDto })
  @Patch('theme')
  async changePracticeTheme(
    @CurrentUser() actor: Actor,
    @Body() input: PracticeThemePatchDto,
    @Ip() ip: string,
  ): Promise<PracticeThemeDto> {
    return this.theme.change(actor, input, ip);
  }
}
