// Recommended lengths for different ID types
export const ID_LENGTHS = {
  BALLOT: 8,     // b-12345678
  // A voter ID is a secret that lets its holder vote, so it is long enough that guessing
  // one is hopeless: 24^16 is about 10^22 possibilities. IDs made before this was raised
  // from 8 stay valid; nothing checks an ID's length.
  VOTER: 16,     // v-1234567812345678
  CANDIDATE: 3,  // c-123
  RACE: 3,       // r-123
  ELECTION: 6,   // e-123456
  FOLLOW_UP: 12, // f-123456781234
  QUOTE: 12,     // q-123456781234
  // Whoever holds a Follow-up's token can edit its answers, and it never expires.
  FOLLOW_UP_TOKEN: 32,
} as const;

// Prefix for different ID types
export const ID_PREFIXES = {
  BALLOT: 'b',
  CANDIDATE: 'c',
  CANDIDATE_WRITE_IN: 'cwi',
  FOLLOW_UP: 'f',
  QUOTE: 'q',
  RACE: 'r',
  VOTER: 'v',
  VOTER_DISCORD: 'vd',
  VOTER_SLACK: 'vs',
} as const;

// nota = none of the above, this won't collide with the standard pattern because it has vowels, and the id length is different
export const NOTA_ID = 'c-nota';

export function makeWriteInCandidateId(name: string): string {
  return `${ID_PREFIXES.CANDIDATE_WRITE_IN}-${name}`;
}

export function isWriteInCandidate(candidateId: string): boolean {
  return candidateId.startsWith(ID_PREFIXES.CANDIDATE_WRITE_IN);
}

// Inverse of makeWriteInCandidateId: recovers the name encoded in a write-in candidate id
export function writeInCandidateName(candidateId: string): string {
  return candidateId.slice(ID_PREFIXES.CANDIDATE_WRITE_IN.length + 1);
}

// Removing vowels to avoid spelling real words in IDS (especially don't want curse words)
// also removing o/0 and 1/l to avoid confusion if someone was manually copying the 
// https://stackoverflow.com/questions/956556/is-it-irrational-to-sanitize-random-character-strings-for-curse-words
//
// Some of these IDs are secrets: a voter ID is all it takes to cast that voter's ballot.
// So the characters come from the platform's cryptographic random source (Web Crypto,
// present in browsers and in Node), never Math.random(), whose output can be predicted
// from earlier output.
const ID_ALPHABET = 'bcdfghjkmpqrtvwxy2346789';
// A random byte is one of 256 values and the alphabet has 24 characters, so `byte % 24`
// alone would pick the first 16 characters slightly more often. Bytes at or above the
// largest multiple of 24 that fits in a byte (240) are thrown away instead.
const ID_BYTE_LIMIT = 256 - (256 % ID_ALPHABET.length);

// This package compiles without the DOM or Node type libraries, so the one function
// used from Web Crypto is described here.
const webCrypto = (globalThis as unknown as {
  crypto: { getRandomValues(array: Uint8Array): Uint8Array }
}).crypto;

function generateRandomPart(length: number): string {
  let out = '';
  while (out.length < length) {
    const bytes = webCrypto.getRandomValues(new Uint8Array(length - out.length));
    for (const byte of bytes) {
      if (byte < ID_BYTE_LIMIT) out += ID_ALPHABET.charAt(byte % ID_ALPHABET.length);
    }
  }
  return out;
}

// Synchronous version for simple ID generation
export function makeID(prefix: string = '', length: number): string {
  const randomPart = generateRandomPart(length);
  return prefix ? `${prefix}-${randomPart}` : randomPart;
}

// Common constants
const MAX_ITERATIONS = 10;

// Async version for when collision checking is needed
export async function makeUniqueID(
  prefix: string | null = null, 
  length: number,
  hasCollision: (id: string) => Promise<boolean>
): Promise<string> {
  let i = 0;
  let currentId = makeID(prefix || '', length);
  
  while(i < MAX_ITERATIONS && await hasCollision(currentId)) {
    currentId = makeID(prefix || '', length);
    i++;
  }
  
  if(i === MAX_ITERATIONS) throw new Error("Failed to generate unique ID");
  return currentId;
}

// Dev election constants and helpers
export const DEV_ELECTION_PREFIX = 'devtest';

export function devElectionId(name: string): string {
    return `${DEV_ELECTION_PREFIX}${name}`;
}

export function devBallotId(electionId: string, index: number): string {
    return `${ID_PREFIXES.BALLOT}-${electionId}-ballot${index}`;
}

export function devBallotIdPrefix(electionId: string): string {
    return `${ID_PREFIXES.BALLOT}-${electionId}-ballot`;
}

export function validateDevElectionId(electionId: string): void {
    if (!electionId.startsWith(DEV_ELECTION_PREFIX)) {
        throw new Error(`Election ID "${electionId}" must start with "${DEV_ELECTION_PREFIX}"`);
    }
}

export function validateDevBallotId(ballotId: string, electionId: string): void {
    const expectedPrefix = devBallotIdPrefix(electionId);
    if (!ballotId.startsWith(expectedPrefix)) {
        throw new Error(`Ballot ID "${ballotId}" must start with "${expectedPrefix}" — use devBallotId() to generate ballot IDs`);
    }
}

// Synchronous version for when collision checking is needed but async isn't required
export function makeUniqueIDSync(
  prefix: string | null = null, 
  length: number,
  hasCollision: (id: string) => boolean
): string {
  let i = 0;
  let currentId = makeID(prefix || '', length);
  
  while(i < MAX_ITERATIONS && hasCollision(currentId)) {
    currentId = makeID(prefix || '', length);
    i++;
  }
  
  if(i === MAX_ITERATIONS) throw new Error("Failed to generate unique ID");
  return currentId;
}
