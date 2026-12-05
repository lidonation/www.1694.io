export type MessageChallenge = {
  message: string;
  expiresAt: string;
};

export type SignedMessageState =
  | 'loading'
  | 'review'
  | 'waiting'
  | 'saving'
  | 'linked'
  | 'cancelled'
  | 'wrongAddress'
  | 'expired'
  | 'offline'
  | 'unavailable'
  | 'unconfirmed';
