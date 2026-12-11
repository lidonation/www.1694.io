export type CaptureEntry = { key: string; text: string; locale: string };
export type Screenshot = {
  name: string;
  file: string;
  width: 375 | 1280;
  keys: string[];
};
export type CaptureManifest = { version: 1; screenshots: Screenshot[] };
