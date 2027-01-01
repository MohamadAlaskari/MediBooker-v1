/**
 * Pictures as the API keeps and serves them (M01 part 3), in memory: the files behind every page,
 * and what practice management does with the pictures of the page and the logo, per signed-in
 * account, so that tests in parallel do not meet. A file comes back as it was sent, whatever width
 * is asked for: that it is encoded anew, and who may see which one, `pictures.int-spec.ts` proves on
 * real databases.
 */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type {
  PictureDescriptionDto,
  PictureDto,
  PictureOrderDto,
  PracticePictureDto,
  PublicPictureDto,
} from '@medibooker/api-client';
import { bodyOf, done, problem, respond, type Refusal } from './answers.ts';
import { can, type DeskAccess } from './desk-stub.ts';
import { EXAMPLES, exampleFile, LOGO_PICTURE, PAGE_PICTURE } from './pictures.ts';
import { textsOf } from './setup-stub.ts';

const SETTINGS = /^\/api\/v1\/practices\/[^/]+\/settings\/(pictures|logo)(?:\/([^/]+))?$/;
const TEAM_FILE = /^\/api\/v1\/practices\/[^/]+\/pictures\/([^/]+)\/\d+$/;
const PUBLIC_FILE =
  /^\/api\/v1\/public\/(?:practices\/[^/]+\/pictures|installation\/logo)\/([^/]+)\/\d+$/;
const LOCALES = ['ar', 'en'];
const DEFAULT_LOCALE = 'ar';
const MOST_PICTURES = 12;
const MOST_PIXELS = 50_000_000;

type Member = Exclude<DeskAccess, { readonly refusal: unknown }>;

interface Kept {
  pictures: PracticePictureDto[];
  /** Undefined while nobody touched it: the frame shows the practice's own. */
  logo: PictureDto | null | undefined;
}

const files = new Map(EXAMPLES.map(([id, name]) => [id, readFileSync(exampleFile(name))]));
const kept = new Map<string, Kept>();
/** The accounts whose installation has nowhere to keep a file (ADR 0015): `/__storage`. */
const withoutStorage = new Set<string>();

function keptOf(email: string): Kept {
  const known = kept.get(email);
  if (known !== undefined) return known;
  const start: Kept = { pictures: [], logo: undefined };
  kept.set(email, start);
  return start;
}

export function hasStorage(email: string): boolean {
  return !withoutStorage.has(email);
}

/** The logo as this person left it, or undefined. */
export function logoOf(email: string): PictureDto | null | undefined {
  return kept.get(email)?.logo;
}

/** What a visitor sees of the pictures this person added: only the described ones (BR-22). */
export function describedPicturesOf(email: string, language: string): PublicPictureDto[] {
  return keptOf(email).pictures.flatMap(({ alt, ...picture }) => {
    const words = alt[language] ?? alt[DEFAULT_LOCALE];
    return alt[DEFAULT_LOCALE] === undefined || words === undefined
      ? []
      : [{ ...picture, alt: words }];
  });
}

/** What the API says about the bytes, whatever the file is called; undefined for a picture. */
function refusalOf(bytes: Buffer): Refusal | undefined {
  const isPng = bytes.toString('latin1', 1, 4) === 'PNG';
  const isJpeg = bytes.toString('hex', 0, 3) === 'ffd8ff';
  const isWebp = bytes.toString('latin1', 8, 12) === 'WEBP';
  if (!isPng && !isJpeg && !isWebp) return { code: 'PICTURE_NOT_SUPPORTED' };
  // A PNG names its size right at its start.
  const isTooLarge = isPng && bytes.readUInt32BE(16) * bytes.readUInt32BE(20) > MOST_PIXELS;
  return isTooLarge ? { code: 'PICTURE_TOO_LARGE', params: { reason: 'PIXELS' } } : undefined;
}

/** Keeps the picture a request brings, or answers why not. */
export async function takePicture(
  request: IncomingMessage,
  response: ServerResponse,
  shape: Omit<PictureDto, 'id'>,
): Promise<PictureDto | undefined> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  const bytes = Buffer.concat(chunks);
  const refusal = refusalOf(bytes);
  if (refusal !== undefined) {
    problem(response, refusal.code, refusal);
    return undefined;
  }
  const id = randomUUID();
  files.set(id, bytes);
  return { id, ...shape };
}

/** The files go with the picture, as in the API. */
export function dropPicture(picture: PictureDto | null | undefined): void {
  if (picture !== null && picture !== undefined) files.delete(picture.id);
}

async function changePictures(
  mine: Kept,
  part: string | undefined,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  if (part === undefined) {
    if (mine.pictures.length >= MOST_PICTURES) {
      problem(response, 'PICTURE_LIMIT_REACHED');
      return;
    }
    const picture = await takePicture(request, response, PAGE_PICTURE);
    if (picture === undefined) return;
    const added = { ...picture, alt: {} };
    mine.pictures = [...mine.pictures, added];
    respond(response, 201, added);
    return;
  }
  if (part === 'order') {
    const { pictureIds } = await bodyOf<PictureOrderDto>(request);
    const inOrder = pictureIds.flatMap((id) => mine.pictures.filter((each) => each.id === id));
    if (inOrder.length !== mine.pictures.length) {
      problem(response, 'CONFLICT');
      return;
    }
    mine.pictures = inOrder;
    respond(response, 200, listOf(mine, true));
    return;
  }
  const picture = mine.pictures.find(({ id }) => id === part);
  if (picture === undefined) {
    problem(response, 'NOT_FOUND');
    return;
  }
  if (request.method === 'DELETE') {
    mine.pictures = mine.pictures.filter(({ id }) => id !== part);
    dropPicture(picture);
    done(response);
    return;
  }
  const alt = textsOf((await bodyOf<PictureDescriptionDto>(request)).alt);
  if (alt[DEFAULT_LOCALE] === undefined) {
    problem(response, 'VALIDATION_FAILED', {
      errors: [{ field: `alt.${DEFAULT_LOCALE}`, code: 'REQUIRED' }],
    });
    return;
  }
  const described = { ...picture, alt };
  mine.pictures = mine.pictures.map((each) => (each.id === part ? described : each));
  respond(response, 200, described);
}

function listOf({ pictures }: Kept, uploads: boolean) {
  return {
    pictures,
    max: MOST_PICTURES,
    uploads,
    locales: LOCALES,
    defaultLocale: DEFAULT_LOCALE,
  };
}

async function changeLogo(
  who: Member,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  const mine = keptOf(who.email);
  const before = mine.logo;
  if (request.method === 'DELETE') mine.logo = null;
  else {
    const logo = await takePicture(request, response, LOGO_PICTURE);
    if (logo === undefined) return;
    mine.logo = logo;
  }
  dropPicture(before);
  respond(response, 200, { picture: mine.logo, uploads: hasStorage(who.email) });
}

function answerFile(id: string | undefined, response: ServerResponse): void {
  const file = files.get(id ?? '');
  if (file === undefined) {
    problem(response, 'NOT_FOUND');
    return;
  }
  response.writeHead(200, { 'Content-Type': 'image/webp', 'Cache-Control': 'private, no-cache' });
  response.end(file);
}

/** Takes the requests about pictures, and answers whether it did. */
export function handlePictures(
  pathname: string,
  searchParams: URLSearchParams,
  request: IncomingMessage,
  response: ServerResponse,
  access: () => DeskAccess,
): boolean {
  if (pathname === '/__storage') {
    const email = searchParams.get('email') ?? '';
    if (searchParams.get('configured') === 'true') withoutStorage.delete(email);
    else withoutStorage.add(email);
    done(response);
    return true;
  }
  const publicFile = PUBLIC_FILE.exec(pathname);
  if (publicFile !== null) {
    answerFile(publicFile[1], response);
    return true;
  }
  const teamFile = TEAM_FILE.exec(pathname);
  const settings = SETTINGS.exec(pathname);
  if (teamFile === null && settings === null) return false;
  const who = access();
  if ('refusal' in who) problem(response, who.refusal);
  else if (teamFile !== null) answerFile(teamFile[1], response);
  else if (!can(who, 'SETTINGS')) problem(response, 'FORBIDDEN');
  else if (settings?.[1] === 'logo') {
    if (request.method === 'GET') {
      const picture = logoOf(who.email) ?? null;
      respond(response, 200, { picture, uploads: hasStorage(who.email) });
    } else void changeLogo(who, request, response);
  } else if (request.method === 'GET') {
    respond(response, 200, listOf(keptOf(who.email), hasStorage(who.email)));
  } else void changePictures(keptOf(who.email), settings?.[2], request, response);
  return true;
}
