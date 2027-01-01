import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

export const CHILD_PICTURE_IDS = ["tree", "car", "house", "cat", "flower", "star", "fish", "guitar", "sun"] as const;
export type ChildPictureId = (typeof CHILD_PICTURE_IDS)[number];
export const MIN_CHILD_PICTURE_SEQUENCE_LENGTH = 6;
export const MAX_CHILD_PICTURE_SEQUENCE_LENGTH = CHILD_PICTURE_IDS.length;

const scryptAsync = promisify(scrypt);

export function parseChildPictureSequence(value: unknown): ChildPictureId[] | null {
  if (!Array.isArray(value)) return null;
  if (value.length < MIN_CHILD_PICTURE_SEQUENCE_LENGTH || value.length > MAX_CHILD_PICTURE_SEQUENCE_LENGTH) return null;
  if (new Set(value).size !== value.length) return null;
  if (!value.every((item): item is ChildPictureId => typeof item === "string" && (CHILD_PICTURE_IDS as readonly string[]).includes(item))) return null;
  return value;
}

async function deriveHash(sequence: ChildPictureId[], salt: string): Promise<Buffer> {
  return await scryptAsync(sequence.join(","), salt, 64) as Buffer;
}

export async function hashChildPictureSequence(sequence: ChildPictureId[]): Promise<{ salt: string; passwordHash: string }> {
  const salt = randomBytes(16).toString("hex");
  const passwordHash = await deriveHash(sequence, salt);
  return { salt, passwordHash: passwordHash.toString("hex") };
}

export async function verifyChildPictureSequence(sequence: ChildPictureId[], salt: string, passwordHash: string): Promise<boolean> {
  const expected = Buffer.from(passwordHash, "hex");
  if (expected.length !== 64) return false;
  const actual = await deriveHash(sequence, salt);
  return timingSafeEqual(actual, expected);
}
