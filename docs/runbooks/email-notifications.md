# Run notification email

Notification email ([spec](../specs/768-email-notifications.md)) is off for a network until these steps are done. Preview runs in `voltaire-preview` and Mainnet in `voltaire`; set `NS` and `NETWORK` (`preview` or `mainnet`) first.

## Switch it on

1. Check that Adder notifications and [claim mail SMTP](../claim-mail.md) are configured for the network.
2. In Mailtrap, create a webhook for **Email Live Sending**, transactional stream, JSON format, with the events **Bounce**, **Spam complaint** and **Unsubscribe**. Its URL is `https://api.1694.io/notification-email/events` (`https://preview-api.1694.io/...` on Preview). Copy its signing secret. The sandbox sends no such events, so on Preview any random value of 32 characters or more will do.
3. Add both keys to the network's Secret, then restart the backend and the queue pods:

   ```sh
   kubectl -n "$NS" patch secret "www-1694-notifications-$NETWORK" --type merge -p \
     "{\"stringData\":{\"NOTIFICATION_EMAIL_SECRET\":\"$(openssl rand -hex 32)\",\"NOTIFICATION_EMAIL_WEBHOOK_SECRET\":\"<signing secret>\"}}"
   ```

4. Keep Mailtrap's open and click tracking off: it rewrites the links in the messages. Leave its own unsubscribe link off too, because the messages have ours.

## Smoke check

1. Connect an address you control in notification settings, confirm it from the mail, and send a test.
2. On Mainnet, check in the received message that SPF, DKIM and DMARC pass for the sender's domain, and that the DKIM signature covers `List-Unsubscribe` and `List-Unsubscribe-Post` (the `h=` list). Without that, mailbox providers show no unsubscribe button.
3. Press the provider's own unsubscribe button. The card must say **Not connected**.

Send a signed report to check bounces, on Preview only:

```sh
body='{"events":[{"event":"bounce","email":"you@example.com"}]}'
curl -sS https://preview-api.1694.io/notification-email/events -H 'Content-Type: application/json' \
  -H "Mailtrap-Signature: $(printf %s "$body" | openssl dgst -sha256 -hmac "$WEBHOOK_SECRET" -r | cut -d' ' -f1)" -d "$body"
```

## Let a blocked address connect again

First remove it from Mailtrap's suppression list, or its mail is still dropped. Then delete its row, which holds only a keyed hash of the address in lower case:

```sh
hash=$(printf 'address:%s' 'person@example.com' | openssl dgst -sha256 -hmac "$NOTIFICATION_EMAIL_SECRET" -r | cut -d' ' -f1)
psql -c "DELETE FROM notification_email_block WHERE address_hash = '$hash'"
```

The person then connects it again from their settings.

## Switch it off

Remove `NOTIFICATION_EMAIL_WEBHOOK_SECRET` and restart the backend to stop new connections. Remove `NOTIFICATION_EMAIL_SECRET` and restart both to stop sending too. Unsubscribe links in mail already sent then stop working, so prefer the first.
