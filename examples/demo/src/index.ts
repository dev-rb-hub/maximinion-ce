import { startSession } from './auth/session';
import { log } from './util';

export function main(): void {
  log('starting');
  startSession('demo-user');
}