/** SHA-256 hex digest. Mock-only credential hashing; real auth is the backend's job (bcrypt + JWT). */
export async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export const credentialHash = (email: string, password: string): Promise<string> =>
  sha256Hex(`${email.trim().toLowerCase()}:${password}`);
