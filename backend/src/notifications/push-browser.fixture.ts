import {
  createDecipheriv,
  createECDH,
  hkdfSync,
  randomBytes,
  randomUUID,
} from 'node:crypto';

/** A browser's side of web push: what it sends the server, and how it reads a message. */
export function pushBrowser(
  endpoint = `https://fcm.googleapis.com/fcm/send/${randomUUID()}`,
) {
  const ecdh = createECDH('prime256v1');
  const p256dh = ecdh.generateKeys().toString('base64url');
  const auth = randomBytes(16).toString('base64url');
  return { ecdh, subscription: { endpoint, keys: { p256dh, auth } } };
}

/** Decrypts one `aes128gcm` record (RFC 8188 and RFC 8291). */
export function decryptPush(
  { ecdh, subscription }: ReturnType<typeof pushBrowser>,
  body: Buffer,
) {
  const salt = body.subarray(0, 16);
  const sender = body.subarray(21, 21 + body[20]);
  const record = body.subarray(21 + body[20]);
  const derive = (key: Buffer, salt: Buffer, info: Buffer, size: number) =>
    Buffer.from(hkdfSync('sha256', key, salt, info, size));
  const secret = derive(
    ecdh.computeSecret(sender),
    Buffer.from(subscription.keys.auth, 'base64url'),
    Buffer.concat([
      Buffer.from('WebPush: info\0'),
      Buffer.from(subscription.keys.p256dh, 'base64url'),
      sender,
    ]),
    32,
  );
  const key = derive(
    secret,
    salt,
    Buffer.from('Content-Encoding: aes128gcm\0'),
    16,
  );
  const nonce = derive(
    secret,
    salt,
    Buffer.from('Content-Encoding: nonce\0'),
    12,
  );
  const decipher = createDecipheriv('aes-128-gcm', key, nonce);
  decipher.setAuthTag(record.subarray(-16));
  const text = Buffer.concat([
    decipher.update(record.subarray(0, -16)),
    decipher.final(),
  ]);
  // The last record ends with a 0x02 delimiter and optional zero padding.
  return text.subarray(0, text.lastIndexOf(2)).toString();
}
