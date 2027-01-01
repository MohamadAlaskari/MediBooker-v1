/**
 * Stands in for the API in the end-to-end tests: `node e2e/support/api-stub.ts`. It answers like the
 * contract: a practice as JSON, anything else as problem+json with a request id. It also tells the
 * tests which visitor addresses reached it. Each installation asks on a port of its own, because an
 * installation serves one practice (ADR 0016).
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { problem, respond } from './answers.ts';
import { handleAuditLog } from './audit-stub.ts';
import { deskAccessOf, handleAccounts, ownerOf } from './auth-stub.ts';
import { handleBooking, publicPracticeFor } from './booking-stub.ts';
import { handleDeskBooking } from './desk-booking-stub.ts';
import { handleDeskLists } from './desk-lists-stub.ts';
import { handleDesk } from './desk-stub.ts';
import { handleInvitations } from './invitation-stub.ts';
import { handlePictures } from './picture-stub.ts';
import { API_STUB_PORT, GERMAN_API_STUB_PORT } from './ports.ts';
import { doctorIn, PRACTICES } from './practices.ts';
import { handleProfiles } from './profile-stub.ts';
import { handleSchedule } from './schedule-stub.ts';
import { handleSettings, installationFor } from './settings-stub.ts';
import { handleSetup } from './setup-stub.ts';
import { handleSupportAccess } from './support-access-stub.ts';
import { handleTeam } from './team-stub.ts';

const INSTALLATION_PATH = '/api/v1/public/installation';
/** A practice, and behind it one of its doctors. */
const PATH = /^\/api\/v1\/public\/practices\/([^/]+)(?:\/team\/([^/]+))?$/;
// A Map and a type check: the slug comes from the URL, and `__proto__` is no practice.
const PRACTICE_BY_SLUG = new Map(Object.entries(PRACTICES));
const forwardedFor = new Set<string>();

const PRACTICE_RETRY_AFTER_SECONDS = '30';

interface Installation {
  readonly slug: string;
  /** Whether its practice page is public (M01); `/__publication?published=false` takes it offline. */
  published: boolean;
  /** What its frame gets instead of the practice: `/__installation?refusal=SERVICE_UNAVAILABLE`. */
  refusal: 'NOT_FOUND' | 'SERVICE_UNAVAILABLE' | undefined;
}

/** Everything public only reads: the practice an installation serves, and any by its slug. */
function answerPublic(
  installation: Installation,
  pathname: string,
  request: IncomingMessage,
  response: ServerResponse,
): void {
  const owner = ownerOf(request);
  const language = request.headers['accept-language'];
  if (request.method !== 'GET') {
    problem(response, 'NOT_FOUND');
    return;
  }
  if (pathname === INSTALLATION_PATH) {
    if (installation.refusal !== undefined) problem(response, installation.refusal);
    else respond(response, 200, installationFor(installation, owner, language));
    return;
  }
  const [, slug = '', doctorId] = PATH.exec(pathname) ?? [];
  if (slug === 'broken') {
    problem(response, 'SERVICE_UNAVAILABLE', {}, { 'Retry-After': PRACTICE_RETRY_AFTER_SECONDS });
    return;
  }
  const answer = PRACTICE_BY_SLUG.get(slug);
  const isOffline = slug === installation.slug && !installation.published;
  if (typeof answer !== 'function' || isOffline) {
    problem(response, 'NOT_FOUND');
    return;
  }
  const practice = publicPracticeFor(owner, answer(language ?? 'ar'));
  if (doctorId === undefined) respond(response, 200, practice);
  else {
    // Only who is listed and agreed to a page has one (BR-24).
    const member = practice.team.find(({ id, hasPage }) => id === doctorId && hasPage);
    if (member === undefined) problem(response, 'NOT_FOUND');
    else respond(response, 200, { ...doctorIn(language ?? 'ar'), photo: member.photo });
  }
}

function serve(slug: string, port: number): void {
  const installation: Installation = { slug, published: true, refusal: undefined };
  createServer((request, response) => {
    const url = request.url ?? '';
    if (url === '/health') {
      response.end('ok');
      return;
    }
    if (url === '/__forwarded-for') {
      response.end(JSON.stringify([...forwardedFor]));
      return;
    }
    const visitor = request.headers['x-forwarded-for'];
    if (typeof visitor === 'string') forwardedFor.add(visitor);
    const { pathname, searchParams } = new URL(url, 'http://stub');
    if (pathname === '/__publication') {
      installation.published = searchParams.get('published') === 'true';
      response.end();
      return;
    }
    if (pathname === '/__installation') {
      const refusal = searchParams.get('refusal');
      installation.refusal =
        refusal === 'NOT_FOUND' || refusal === 'SERVICE_UNAVAILABLE' ? refusal : undefined;
      response.end();
      return;
    }
    const access = () => deskAccessOf(request);
    if (handleBooking(ownerOf(request), pathname, searchParams, request, response)) return;
    if (handleDeskBooking(pathname, searchParams, request, response, access)) return;
    if (handleDeskLists(pathname, request, response, access)) return;
    if (handleDesk(pathname, searchParams, request, response, access)) return;
    if (handleSetup(pathname, request, response, access)) return;
    if (handleSettings(pathname, request, response, access)) return;
    if (handlePictures(pathname, searchParams, request, response, access)) return;
    if (handleSchedule(pathname, request, response, access)) return;
    if (handleProfiles(pathname, request, response, access)) return;
    if (handleTeam(pathname, request, response, access)) return;
    if (handleInvitations(pathname, request, response, access)) return;
    if (handleSupportAccess(pathname, searchParams, request, response, access)) return;
    if (handleAuditLog(pathname, request, response, access)) return;
    if (handleAccounts(pathname, searchParams, request, response)) return;
    answerPublic(installation, pathname, request, response);
  }).listen(port, '127.0.0.1');
}

serve('al-noor', API_STUB_PORT);
serve('an-der-weser', GERMAN_API_STUB_PORT);
