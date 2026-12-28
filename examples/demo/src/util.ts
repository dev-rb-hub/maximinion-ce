import { CONFIG } from './config';

export function log(message: string): void {
  console.log(`[${CONFIG.name}] ${message}`);
}