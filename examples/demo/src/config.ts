// util.ts and config.ts import each other: an import cycle for @maximinion /cycles.
import { log } from './util';

export const CONFIG = { name: 'demo' };
export const debug = () => log('config loaded');