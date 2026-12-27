export type ExternalModelCode = 'bad_request' | 'not_found' | 'gateway_unavailable' | 'external_db_unavailable' | 'external_db_denied' | 'not_configured';

export class ExternalModelError extends Error {
  constructor(readonly code: ExternalModelCode, readonly status: number, message: string) {
    super(message);
  }
}
