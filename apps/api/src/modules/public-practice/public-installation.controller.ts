import type { ServerResponse } from 'node:http';
import { Controller, Get, Headers, Res } from '@nestjs/common';
import { ApiHeader, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../../common/security/public.decorator.js';
import { PracticeScoped } from '../../common/tenancy/practice-scoped.decorator.js';
import { PublicInstallationDto } from './public-practice.dto.js';
import { PublicPracticeService } from './public-practice.service.js';

/**
 * Per address and minute: every page of an installation asks for its frame once, and a practice's
 * team, or the visitors behind one carrier, share an address. A page asks for little here.
 */
export const INSTALLATION_REQUESTS_PER_MINUTE = 300;

/**
 * The practice this installation serves (ADR 0016), for the frame of its pages: also before its
 * page is public, because its team signs in and sets it up there (M01). Nothing else about it.
 */
@ApiTags('public-practice')
@Controller('public/installation')
export class PublicInstallationController {
  constructor(private readonly practices: PublicPracticeService) {}

  @Public() // M01: the name, colours and languages on the sign-in page, for whoever opens it
  @PracticeScoped('installation')
  @Throttle({ default: { ttl: 60_000, limit: INSTALLATION_REQUESTS_PER_MINUTE } })
  @ApiOperation({ summary: 'The name, colours and languages of the practice served here' })
  @ApiHeader({
    name: 'Accept-Language',
    required: false,
    description: "Chooses among the practice's locales; default: its default locale",
  })
  @ApiOkResponse({ type: PublicInstallationDto })
  @Get()
  async getInstallation(
    @Headers('accept-language') acceptLanguage: string | undefined,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<PublicInstallationDto> {
    const installation = await this.practices.installation(acceptLanguage);
    response.setHeader('Content-Language', installation.locale);
    return installation;
  }
}
