/** bcrypt ignore tout ce qui dépasse 72 octets : on refuse ces mots de passe. */
export const BCRYPT_MAX_BYTES = 72;

export function fitsBcryptLimit(password: string): boolean {
  return Buffer.byteLength(password, "utf8") <= BCRYPT_MAX_BYTES;
}
