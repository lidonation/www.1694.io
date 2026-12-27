# Run the 1694 Signal number

Signal notices ([#772](https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/work_items/772),
[spec](../specs/adder-notification-poc.md#signal-delivery-772)) are sent from one dedicated
Signal number per network by a signal-cli JSON-RPC daemon, the `www-1694-signal-cli`
StatefulSet. The number's account keys live on that pod's volume. Whoever holds them can
send as 1694 and read the link codes people send, so treat the volume, its backups and the
backup Secret like a private key.

Signal is off for a network until all of these hold:

- `backend.adderNotificationsEnabled` is on for the network (Adder notifications are live).
- The per-network Secret `www-1694-notifications-<network>` has `NOTIFICATION_SIGNAL_NUMBER`,
  the number in E.164 form (`+15550001694`).
- The CI/CD variable `PREVIEW_SIGNAL_ENABLED` or `MAINNET_SIGNAL_ENABLED` is `true`, which sets
  `signalCli.enabled` on the next deploy of that environment. The backend and
  the queue pods then get `NOTIFICATION_SIGNAL_RPC_URL` and `NOTIFICATION_SIGNAL_NUMBER`;
  without both the backend shows Signal as unavailable and queues nothing.

Preview runs in the `voltaire-preview` namespace and Mainnet in `voltaire`; set
`NS=voltaire-preview` or `NS=voltaire` before the commands below. Both networks share one
number: Mainnet holds the primary device and Preview a linked device. Signal delivers every
message to both, and each network links only the codes it issued. Never copy one network's
data to the other: two copies of the same device take each other's messages.

Signal allows one primary device per number. Never run a second signal-cli, phone app or
desktop app as the primary for the same number: the other one stops receiving and sending.

## Register a number

Use a number that can receive one SMS or voice call and that nobody uses with Signal yet.
Register on an operator machine, not in the cluster, then hand the data over as a backup.

1. Get a captcha token: open <https://signalcaptchas.org/registration/generate.html>, solve it,
   and copy the `signalcaptcha://…` link from **Open Signal**.
2. Register and verify into an empty local directory, with the same image the chart uses
   (`signalCli.image` in `chart/values.yaml`). That image has no CA certificates, so take them
   from `signalCli.initImage`:

   ```sh
   mkdir -m 700 signal-data
   docker run --rm docker.io/library/alpine:3.23.2 cat /etc/ssl/certs/ca-certificates.crt > ca-certificates.crt
   alias signal='docker run --rm -it --user 1000:1000 -v "$PWD/signal-data:/var/lib/signal-cli" -v "$PWD/ca-certificates.crt:/etc/ssl/certs/ca-certificates.crt:ro" ghcr.io/asamk/signal-cli:0.14.11-native'
   signal --account=+15550001694 register --captcha 'signalcaptcha://…'   # add --voice if SMS cannot reach it
   signal --account=+15550001694 verify 123-456
   ```

3. Set the profile people see and a registration lock PIN, so nobody can take the number over
   by re-registering it. Keep the PIN in the team password manager, never in the cluster:

   ```sh
   signal --account=+15550001694 updateProfile --given-name 1694 --about 'Notices from 1694.io' \
     --avatar /var/lib/signal-cli/1694.png   # copy frontend/public/icons/1694-512.png into signal-data first
   signal --account=+15550001694 setPin '<PIN>'
   ```

4. Pack the data and store it as the network's backup Secret. The chart unpacks it onto the
   empty volume the first time the pod starts. A Secret holds at most 1 MiB; a fresh account
   is far smaller.

   ```sh
   tar -czf signal-cli-data.tar.gz -C signal-data .
   kubectl -n voltaire-preview create secret generic www-1694-signal-backup-preview \
     --from-file=signal-cli-data.tar.gz
   kubectl -n voltaire-preview patch secret www-1694-notifications-preview --type merge \
     -p '{"stringData":{"NOTIFICATION_SIGNAL_NUMBER":"+15550001694"}}'
   ```

5. Put a copy of `signal-cli-data.tar.gz` in the encrypted team vault, then delete
   `signal-data` and the archive from the operator machine (`rm -rf signal-data signal-cli-data.tar.gz`).
6. Set `PREVIEW_SIGNAL_ENABLED=true` (or `MAINNET_SIGNAL_ENABLED=true`) and run the network's
   deploy job.

## Link the Preview device

Register the number for Mainnet (steps above, backup Secret in `voltaire`), then give Preview
its own linked device and pack that for `www-1694-signal-backup-preview` in `voltaire-preview`.
Run this in the same directory, which holds `ca-certificates.crt`:

```sh
mkdir -m 700 signal-data-preview
docker run --rm --user 1000:1000 -v "$PWD/signal-data-preview:/var/lib/signal-cli" \
  -v "$PWD/ca-certificates.crt:/etc/ssl/certs/ca-certificates.crt:ro" \
  ghcr.io/asamk/signal-cli:0.14.11-native link --name '1694 preview'   # prints an sgnl:// URI and waits
signal --account=+15550001694 addDevice --uri 'sgnl://…'               # in a second shell, on the primary data
tar -czf signal-cli-data-preview.tar.gz -C signal-data-preview .
```

Signal unlinks a device that stays offline for about 30 days, so keep Preview's daemon
running or relink it.

## Smoke check

1. `kubectl -n "$NS" rollout status sts/www-1694-signal-cli` succeeds and the pod is Ready
   (its probe is the daemon's `/api/v1/check`).
2. The daemon answers only for the backend and queue pods:
   `kubectl -n "$NS" exec deploy/www-1694-backend -c app -- node -e 'fetch("http://www-1694-signal-cli:8080/api/v1/check").then(r=>console.log(r.status))'`
   prints `200`.
3. On the network's site, open notification settings with a test wallet, choose
   **Connect Signal**, send the code to the 1694 number, and watch the setup move on by
   itself. **Send a test message** must arrive. Unlink afterwards.

## When Signal stops working

The probe and `/api/v1/check` only show that the daemon runs, not that it can reach Signal.
While it cannot, the **Signal replies** queue fails every run with "the daemon could not be
reached", which raises `Www1694QueueJobsFailed`.

1. Look for `Connection closed unexpectedly` that never stops, and for a `panicked` line before it:
   `kubectl -n "$NS" logs www-1694-signal-cli-0 -c signal-cli | grep -m3 -A1 -E 'panicked|closed unexpectedly'`.
2. After a panic the daemon does not recover by itself. Restart it; Signal keeps the messages
   that arrive meanwhile: `kubectl -n "$NS" rollout restart sts/www-1694-signal-cli`.
3. `No CA certificates were loaded from the system` means that the pod has no certificates at
   `/etc/ssl/certs`. The `ca-certificates` init container puts them there, because the
   signal-cli image has none.

## Back up the keys

The volume is the only live copy of the account. Back it up after registering, after any
re-registration and whenever the Longhorn recurring backup for the volume is changed.

- Keep the Longhorn recurring backup enabled on the `state-www-1694-signal-cli-0` volume.
- For a portable copy, stop the daemon so the files are consistent, copy them out with a
  throwaway pod, and start it again. Signal queues messages for the number while it is down.

  ```sh
  kubectl -n "$NS" scale sts/www-1694-signal-cli --replicas=0
  kubectl -n "$NS" run signal-backup --rm -i --restart=Never \
    --image=docker.io/library/busybox:1.36.1 \
    --overrides='{"spec":{"securityContext":{"runAsUser":1000,"runAsGroup":1000},"volumes":[{"name":"state","persistentVolumeClaim":{"claimName":"state-www-1694-signal-cli-0"}}],"containers":[{"name":"signal-backup","image":"docker.io/library/busybox:1.36.1","command":["tar","-czf","-","-C","/state","."],"volumeMounts":[{"name":"state","mountPath":"/state"}]}]}}' \
    > signal-cli-data.tar.gz
  kubectl -n "$NS" scale sts/www-1694-signal-cli --replicas=1
  ```

  Replace the backup Secret with it (`kubectl -n "$NS" create secret generic
  www-1694-signal-backup-<network> --from-file=signal-cli-data.tar.gz --dry-run=client -o yaml |
  kubectl apply -f -`), store a copy in the vault, and delete the local file.

## Restore onto a new volume

The backup Secret is unpacked only when the volume is empty, so a running account is never
overwritten. After losing the volume, delete the StatefulSet's PVC and pod; the new pod
unpacks `www-1694-signal-backup-<network>`. Confirm with the smoke check. Links people made
stay valid: they point at their own Signal accounts, not at the 1694 keys.

## Re-register after losing the keys

If neither the volume nor a backup survives, register the same number again (steps 1–4 of
[Register a number](#register-a-number)); signal-cli asks for the registration lock PIN.
Then:

- Existing links keep working, because they store each person's Signal account ID. People
  see a "safety number changed" notice in their chat with 1694; that is expected.
- Messages queued for the number while it was unregistered are lost, including link codes
  sent in that time. Anyone mid-link creates a new code.
- Unsent jobs that parked while the daemon was down can be retried by their owners from
  notification settings.

## When Signal rate-limits

The queue pods send the messages and read the replies. On the
[queue dashboard](../queue-dashboard.md), **Signal messages** and **Signal replies** show each
run, and a run fails when the daemon cannot be reached.

Signal publishes no limits. The queue sends at most four messages a second and pauses the
channel in every pod for the delay Signal names when it rate-limits (logged as
`Signal rate limited; pausing …ms`).
If deliveries keep failing and the daemon reports a proof-required challenge, solve a captcha
at <https://signalcaptchas.org/challenge/generate.html> and submit it with the challenge
token from the failure:

```sh
kubectl -n "$NS" exec deploy/www-1694-backend -c app -- node -e '
fetch("http://www-1694-signal-cli:8080/api/v1/rpc",{method:"POST",headers:{"Content-Type":"application/json"},
body:JSON.stringify({jsonrpc:"2.0",id:1,method:"submitRateLimitChallenge",params:{challenge:"<TOKEN>",captcha:"signalcaptcha://…"}})})
.then(r=>r.json()).then(b=>console.log(b.error?.message??"ok"))'
```

Then retry parked deliveries from the affected owners' settings, or wait for their next notices.

## Turn Signal off

Set `PREVIEW_SIGNAL_ENABLED` or `MAINNET_SIGNAL_ENABLED` back to `false` and redeploy. The
backend stops queueing, the Channels card shows Signal as unavailable and existing links are
kept for when it returns. The volume and backup Secret stay; delete them only when the number
is retired, after unregistering it (`signal --account=<number> unregister`).
