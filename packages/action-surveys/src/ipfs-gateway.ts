/**
 * Where a gateway serves CIDs. A bare host (`https://ipfs.2lovelaces.com`, the
 * deployed `IPFS_GATEWAY_URL`) serves them under `/ipfs`, as `IpfsService`, the
 * queue and the frontend read it; a gateway given with a path (`/ipfs`, `/cid`)
 * is used as it is.
 */
export function ipfsGatewayRoot(gateway: URL): string {
  const path = gateway.pathname.replace(/\/+$/, '');
  return `${gateway.origin}${path || '/ipfs'}`;
}
