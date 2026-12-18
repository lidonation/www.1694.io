# Payment for votes signed offline

Scope: the existing offline voting ballot, including Cardano Signer DReps. A
CIP-30 wallet can fund the transaction without the DRep key or CIP-95 access.
Alternatively, use one funded key-controlled payment address without a browser
wallet. The app fetches confirmed ADA-only UTxOs for that address and returns
change there. Offline-address funding is self-pay only, with no donation.

The kept Conway body is unchanged while signatures are collected. Cardano
Signer signs its hash in raw mode, once with the voting key and once with the
payment key. The server verifies each proof against the corresponding expected
key and the kept hash. Only the existing explicit batch send can broadcast.
The browser-wallet and sponsored paths still work. No keys go to 1694.io.

Acceptance: a wallet without CIP-95 can fund an offline vote; no-wallet copy
explains the alternative; a funded public address builds the vote and receives
change; wrong keys, wrong hashes, and expired drafts cannot sign; neither
signature alone is enough for broadcast.
