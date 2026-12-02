import { definePrimitive } from '@ui-sdk/core';
import { createParts } from '@ui-sdk/react/primitive';

type ReadingOptions = {
  count: number;
  index: number;
  onIndexChange: (index: number) => void;
};
const reading = definePrimitive({
  name: 'chart-reading',
  options: { count: 'number', index: 'number', onIndexChange: 'callback' },
  state: (_options: ReadingOptions) => ({}),
  api: (context) => ({
    select(index: number) {
      const options = context.options();
      options.onIndexChange(Math.max(-1, Math.min(options.count - 1, index)));
    },
    navigate(event: KeyboardEvent) {
      const { count, index, onIndexChange } = context.options();
      const actions: Record<string, number> = {
        ArrowLeft: Math.max(0, index - 1),
        ArrowRight: index + 1,
        Home: 0,
        End: count - 1,
        Escape: -1,
      };
      if (!(event.key in actions)) return;
      event.preventDefault();
      onIndexChange(Math.max(-1, Math.min(count - 1, actions[event.key])));
    },
  }),
  slots: (slot) => ({
    root: slot({
      role: 'group',
      attrs: () => ({ tabIndex: '0' }),
      on: { keydown: (event, { api }) => api.navigate(event) },
    }),
  }),
  agent: { actions: ['select'] },
});
export const { Root: ChartReading } = createParts(reading, { root: 'div' });
