import { describe, expect, it } from 'vitest';
import { ipfsGatewayRoot } from './ipfs-gateway';

describe('ipfsGatewayRoot', () => {
  it.each([
    ['https://ipfs.2lovelaces.com', 'https://ipfs.2lovelaces.com/ipfs'],
    ['https://ipfs.2lovelaces.com/', 'https://ipfs.2lovelaces.com/ipfs'],
    ['https://gateway.example/ipfs', 'https://gateway.example/ipfs'],
    ['https://gateway.example/ipfs/', 'https://gateway.example/ipfs'],
    ['https://ipfs.2lovelaces.com/cid', 'https://ipfs.2lovelaces.com/cid'],
  ])('reads %s as %s', (gateway, root) => {
    expect(ipfsGatewayRoot(new URL(gateway))).toBe(root);
  });
});
