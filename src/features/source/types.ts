import type { SourceResponse } from '../graph/index.js';

/** Why a symbol's source could not be returned. */
export type SourceErrorReason = 'not-found' | 'forbidden' | 'unreadable';

export type SourceReadResult =
  | { ok: true; response: SourceResponse }
  | { ok: false; reason: SourceErrorReason };

export interface SourceReader {
  /** Reads the source of the symbol with this id. Never throws. */
  read(id: string): Promise<SourceReadResult>;
}
