/**
 * What each connection of the API starts with. The Prisma adapter writes a moment without its offset
 * and drops the offset of one it reads, so both are right only in a session on UTC. The images we
 * run are on UTC anyway; a server of somebody else may have another default.
 */
export const UTC_SESSION = '-c TimeZone=UTC';
