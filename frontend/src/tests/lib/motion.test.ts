import { expect, test } from 'vitest';
import { growTiming } from '@/lib/motion';

const timing = (duration: string) => {
  const el = document.createElement('div');
  el.style.setProperty('--motion-grow-duration', duration);
  return growTiming(el.style).duration;
};

test('reads the duration as written and as the production build shortens it', () => {
  expect(timing('520ms')).toBe(520);
  expect(timing('.52s')).toBe(520);
});

test('falls back to the site timing without the tokens', () => {
  expect(growTiming(document.createElement('div').style)).toEqual({
    duration: 520,
    easing: 'ease-out',
  });
});
