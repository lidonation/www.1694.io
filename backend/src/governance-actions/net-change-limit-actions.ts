import { MAINNET_NET_CHANGE_LIMIT } from 'src/analytics/net-change-limit';

// Verified Mainnet Info Actions that propose setting or extending an NCL.
// Info Actions have no typed NCL payload; arbitrary anchor titles are not evidence.
const MAINNET_NCL_ACTIONS = new Set([
  MAINNET_NET_CHANGE_LIMIT.infoAction,
  'e37104e95d58b59fe229fbfb14316d15f4a1784b4d96f89fddeb911f81eab119#0',
  '73a4eb2148781c37ef37c90a33a1d3d00511a8eefe9cdfaa1ea593b090f23f96#0',
  'dc4c679c8cf1cec49817d4d2c1c96cd802ec8a047a11dc0b0bb125b5af0a76cd#0',
  'd16dffbae9d86a73cb343506e6712d79c278096dc25e8ba6900eb24522726bba#0',
  '637e3c256da9c1350847ca3211e8c44e3660a4471e8b6f68a8c537746b4aeb73#0',
  '7d9fc9fe4cee64fb34e57783378ac869a85c78d6fbcd4078ed131ab6fa3c7db6#0',
  '9b62b3c632f329016a968ac25211825bb4f84b12461121c7da3aa11df92370f9#0',
  '7f320409d9998712ff3a3cdf0c9439e1543f236a3d746766f78f1fdbe1e06bf8#0',
]);

export const isMainnetNetChangeLimitAction = (ref: string) =>
  MAINNET_NCL_ACTIONS.has(ref);
