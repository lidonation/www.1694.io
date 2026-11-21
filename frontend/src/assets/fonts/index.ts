import { baseFontVariables } from './base';

export async function getFontVariables(locale: string): Promise<string> {
  let extra = '';
  if (locale === 'ja') extra = (await import('./ja')).fontVariables;
  if (locale === 'zh') extra = (await import('./zh')).fontVariables;
  return extra ? `${baseFontVariables} ${extra}` : baseFontVariables;
}
