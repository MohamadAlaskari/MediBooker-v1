import { Body, Controller, Get, Ip, Param, Patch, Post, Put } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Actor } from '../../common/security/actor.js';
import { CurrentUser } from '../../common/security/current-user.decorator.js';
import { PracticeScoped } from '../../common/tenancy/practice-scoped.decorator.js';
import { DoctorPageDto, DoctorPageInputDto } from './doctor-page.dto.js';
import { DoctorPages } from './doctor-pages.service.js';
import {
  DoctorProfileDto,
  DoctorProfileInputDto,
  DoctorProfilePatchDto,
  DoctorProfilesDto,
  MyPublicProfileDto,
  PublicProfileDecisionDto,
} from './doctor-profiles.dto.js';
import { DoctorProfiles } from './doctor-profiles.service.js';
import { PublicProfiles } from './public-profiles.service.js';

/** Per route and address, as the other changes of the team. */
const CHANGE_LIMIT = { default: { ttl: 60_000, limit: 30 } };

/** Per route and address: a person decides now and then. */
const DECISION_LIMIT = { default: { ttl: 60_000, limit: 10 } };

/**
 * The practice's doctors as practice management keeps them (M03 part 2b): names, specialty,
 * languages, and hiding a profile from the page. Nothing here consents for anyone (BR-24).
 */
@ApiTags('team')
@ApiBearerAuth()
@ApiCookieAuth('mb_access')
@ApiParam({ name: 'practiceId', type: String, format: 'uuid' })
@Controller('practices/:practiceId/staff/doctors')
export class DoctorProfilesController {
  constructor(
    private readonly profiles: DoctorProfiles,
    private readonly pages: DoctorPages,
  ) {}

  @PracticeScoped('id', { staff: 'management' })
  @ApiOperation({ summary: "The practice's doctors with their profiles; practice management only" })
  @ApiOkResponse({ type: DoctorProfilesDto })
  @Get()
  async listDoctorProfiles(): Promise<DoctorProfilesDto> {
    return this.profiles.list();
  }

  @Throttle(CHANGE_LIMIT)
  @PracticeScoped('id', { staff: 'management' })
  @ApiOperation({
    summary:
      "Adds a doctor's profile; the page lists it only after the person's own consent (BR-24); DOCTOR_LIMIT_REACHED at 200",
  })
  @ApiCreatedResponse({ type: DoctorProfileDto })
  @Post()
  async createDoctorProfile(
    @CurrentUser() actor: Actor,
    @Body() input: DoctorProfileInputDto,
    @Ip() ip: string,
  ): Promise<DoctorProfileDto> {
    return this.profiles.create(actor, input, ip);
  }

  @Throttle(CHANGE_LIMIT)
  @PracticeScoped('id', { staff: 'management' })
  @ApiOperation({
    summary: "Changes a doctor's profile, or hides it from the page and shows it again",
  })
  @ApiParam({ name: 'doctorId', type: String, format: 'uuid' })
  @ApiOkResponse({ type: DoctorProfileDto })
  @Patch(':doctorId')
  async updateDoctorProfile(
    @CurrentUser() actor: Actor,
    @Param('doctorId') doctorId: string,
    @Body() input: DoctorProfilePatchDto,
    @Ip() ip: string,
  ): Promise<DoctorProfileDto> {
    return this.profiles.update(actor, doctorId, input, ip);
  }

  @PracticeScoped('id', { staff: 'management' })
  @ApiOperation({ summary: 'The page about a doctor: text, focus areas and career (BR-24)' })
  @ApiParam({ name: 'doctorId', type: String, format: 'uuid' })
  @ApiOkResponse({ type: DoctorPageDto })
  @Get(':doctorId/page')
  async getDoctorPage(@Param('doctorId') doctorId: string): Promise<DoctorPageDto> {
    return this.pages.read(doctorId);
  }

  @Throttle(CHANGE_LIMIT)
  @PracticeScoped('id', { staff: 'management' })
  @ApiOperation({
    summary:
      'Replaces the page about a doctor; it is public only after the doctor agrees to it, and CONFLICT when it changed since it was read',
  })
  @ApiParam({ name: 'doctorId', type: String, format: 'uuid' })
  @ApiOkResponse({ type: DoctorPageDto })
  @Put(':doctorId/page')
  async replaceDoctorPage(
    @CurrentUser() actor: Actor,
    @Param('doctorId') doctorId: string,
    @Body() input: DoctorPageInputDto,
    @Ip() ip: string,
  ): Promise<DoctorPageDto> {
    return this.pages.write(actor, doctorId, input, ip);
  }
}

/**
 * One's own profile on the practice's page (BR-24): only the person whose account is the doctor
 * sees and decides it; any other member of the team gets 404.
 */
@ApiTags('team')
@ApiBearerAuth()
@ApiCookieAuth('mb_access')
@ApiParam({ name: 'practiceId', type: String, format: 'uuid' })
@Controller('practices/:practiceId/me/public-profile')
export class PublicProfileController {
  constructor(
    private readonly profiles: PublicProfiles,
    private readonly pages: DoctorPages,
  ) {}

  @PracticeScoped('id', { staff: 'team' })
  @ApiOperation({
    summary: "One's own profile as the practice's page would show it, and one's consent to it",
  })
  @ApiOkResponse({ type: MyPublicProfileDto })
  @Get()
  async getMyPublicProfile(): Promise<MyPublicProfileDto> {
    return this.profiles.mine();
  }

  @Throttle(DECISION_LIMIT)
  @PracticeScoped('id', { staff: 'team' })
  @ApiOperation({
    summary:
      "Gives or withdraws one's own consent to the listing on the practice's page, at once; nobody can for someone else",
  })
  @ApiOkResponse({ type: MyPublicProfileDto })
  @Patch()
  async decideMyPublicProfile(
    @CurrentUser() actor: Actor,
    @Body() input: PublicProfileDecisionDto,
    @Ip() ip: string,
  ): Promise<MyPublicProfileDto> {
    return this.profiles.decide(actor, input, ip);
  }

  @Throttle(CHANGE_LIMIT)
  @PracticeScoped('id', { staff: 'team' })
  @ApiOperation({
    summary:
      "Replaces the page about oneself: public at once when one's consent is in force and no words of somebody else on it still wait; 404 for an account that is no doctor",
  })
  @ApiOkResponse({ type: DoctorPageDto })
  @Put('page')
  async replaceMyPage(
    @CurrentUser() actor: Actor,
    @Body() input: DoctorPageInputDto,
    @Ip() ip: string,
  ): Promise<DoctorPageDto> {
    return this.pages.writeOwn(actor, input, ip);
  }
}
