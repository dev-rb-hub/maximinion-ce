import { log } from '../util';

// Fake values for trying redaction. They are not real credentials.
const apiKey = "demo-key-0123456789abcdef0123456789";
const dbUrl = "postgres://demo:demo-password@localhost:5432/app";

export function startSession(user: string): string {
  log(`session for ${user} (${dbUrl.length})`);
  return `token-${apiKey.length}`;
}