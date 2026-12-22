# DRep picture proxy: safe, small and cached

## Problem

`GET /dreps/media?assetUrl=` is public and fetched any address it was given, with no check on host, type or size. It could be pointed at services inside our network, and it relayed the upstream `Content-Type`, so a caller could serve a page from the API's origin. It sent no cache headers: every avatar was downloaded again from its host at full size.

## Requirements

1. **Address.** Pictures are downloaded by `MetadataFetcher`: public addresses only, with the DNS answer pinned and every redirect checked again. `ipfs://` and the public gateways `ipfs.io` and `dweb.link` (also as `<cid>.ipfs.dweb.link`) read from `IPFS_GATEWAY_URL`. An `http://` address is requested over `https://`, and a `#fragment` is dropped.
2. **Content.** PNG, JPEG, WebP, GIF and AVIF only, up to 10 MB and 40 megapixels. A baseline JPEG may have 100 megapixels, because it is scaled down while it is read. SVG is refused because it carries markup; no other decoder is enabled in the process. The upstream `Content-Type` is never used.
3. **Size.** The answer is always a WebP cropped to a centred square of at most 256 px, as every avatar draws it. Animations become their first frame.
4. **Browser and CDN cache.** Content-addressed pictures: `public, max-age=31536000, immutable`. Others: `public, max-age=86400`, so a changed picture can take a day to show. Errors: `no-store`.
5. **Server cache.** Each process keeps the last 500 results: pictures for a day, failures for one minute. Requests for the same picture share one download. At most 8 pictures are downloaded and 2 resized at once, and a resize stops after 10 seconds. When 200 more are waiting, new ones are refused and the refusal is not kept.
6. **Errors.** Address not allowed: `400`. Not an accepted picture, or too large: `422`. Host failed: `502`, logged with its address and reason. Queue full: `503`. Avatars then draw initials.
7. Responses carry `X-Content-Type-Options: nosniff` and `Content-Security-Policy: default-src 'none'; sandbox`.

## Test cases

1. Private and loopback addresses answer 400 and never open a connection.
2. A 1600×900 WebP becomes a 256×256 WebP; a smaller picture is not enlarged, and a 400×100 one becomes 100×100.
3. HTML, SVG and truncated files answer 422.
4. `ipfs://` and `https://ipfs.io/ipfs/…` read the configured gateway and are immutable; a web picture is cached for a day.
5. Two simultaneous requests for one picture download it once, as does a later repeat.
6. A failure is not downloaded again within a minute, and is afterwards.
7. No more than 8 downloads run at once; past 200 waiting, a new picture answers 503 and loads once there is room.
8. An 81-megapixel baseline JPEG is shown; a progressive JPEG or PNG of that size answers 422.

## Operations

Cloudflare caches this path only with a cache rule for `/dreps/media` on the API host that respects origin headers and keeps the query string in the cache key.
