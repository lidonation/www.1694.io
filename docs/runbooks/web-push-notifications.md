# Web push notifications

Browser notifications need one secret per network and no third-party account. What they do is in
the [spec](../specs/769-web-push-notifications.md).

## Switch the channel on

1. Create a key for the network. Preview and Mainnet must not share one.

   ```sh
   node -p "require('crypto').generateKeyPairSync('ec',{namedCurve:'P-256'}).privateKey.export({format:'jwk'}).d"
   ```

2. Add it to the network's notification Secret as `NOTIFICATION_VAPID_PRIVATE_KEY`, beside the
   Telegram and Discord keys: `www-1694-notifications-preview` or `www-1694-notifications-mainnet`.
   Keep a copy in the team password manager.
3. Restart the backend and the queue so that both read it. They must hold the same key.
4. Open notification settings, connect a browser and send a test.

The channel needs `ADDER_NOTIFICATIONS_ENABLED`, like the others. Without a valid key the card says
that browser notifications are unavailable, and nothing is queued.

## Replace the key

Replacing the key disconnects every browser, because it signs messages and encrypts what is stored.
Old connections are removed at their next message, and people connect again. Replace it only if it leaked.

## When the queue job fails

- `could not reach the provider`: a push service or the network is down. Messages are tried again by
  themselves. The pods need outbound HTTPS to `fcm.googleapis.com`,
  `*.push.services.mozilla.com`, `*.notify.windows.com` and `*.push.apple.com`.
- `used the last attempt`: a push service refused a message eight times. If every browser is refused,
  the site address is probably wrong.
- Browsers disappear at their first notice: the backend and the queue hold different keys. Give both
  the same one and restart them; people then connect again.

An expired or revoked browser is not a failure. It is removed, and its owner connects again.
