import { expect, test } from 'vitest';
import { actionAnchorLink } from '@/lib/governanceActionAnchor';
const cid = 'bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi';
const resource = `${cid}/proposal.json?download=1#body`;
test.each([
  `ipfs://${resource}`,
  `ipfs://ipfs/${resource}`,
  `https://ipfs.io/ipfs/${resource}`,
  `http://gateway.example/ipfs/${resource}`,
  `https://${cid}.ipfs.dweb.link/proposal.json?download=1#body`,
  `https://ipfs.2lovelaces.com/cid/${resource}`,
])('IPFS anchor %s uses our public CID gateway', (url) => {
  expect(actionAnchorLink(url)).toEqual({
    href: `https://ipfs.2lovelaces.com/cid/${resource}`,
    ipfs: true,
  });
});
test('ordinary HTTPS documents keep their source and non-IPFS label', () => {
  expect(actionAnchorLink('https://publisher.example/proposal.json')).toEqual({
    href: 'https://publisher.example/proposal.json',
    ipfs: false,
  });
});
test.each([
  null,
  '',
  'javascript:alert(1)',
  'data:text/html,test',
  '//evil.example',
  'https://user:password@ipfs.io/ipfs/cid',
  'ipfs://',
  'ipfs://../evil',
  'ipfs://cid/../../escape',
  'ipfs://cid/%2e%2e/escape',
])('unsafe or incomplete anchor %s is not linked', (url) => {
  expect(actionAnchorLink(url)).toBeNull();
});
