import {
  Slider,
  SliderControl,
  SliderTrack,
  SliderIndicator,
  SliderThumb,
} from '@ui-sdk/react/slider';
import { exactInteger } from './surveyAnswerDraft';

const MAX_TICKS = BigInt(10000);

// Track index for a typed value, clamped so an out-of-range entry sits at the
// nearest end instead of jumping back to the start.
function trackPosition(
  value: string | undefined,
  min: bigint,
  max: bigint,
  step: bigint,
  ticks: bigint,
) {
  const parsed = exactInteger(value);
  if (parsed === null || parsed <= min) return 0;
  if (parsed >= max) return Number(ticks);
  return Number((parsed - min) / step);
}

export function SurveySlider({
  min = BigInt(0),
  max,
  step = BigInt(1),
  value,
  label,
  onChange,
}: {
  min?: bigint;
  max: bigint;
  step?: bigint;
  value?: string;
  label: string;
  onChange: (value: string) => void;
}) {
  const ticks = (max - min) / step;
  // Only convert the track position, never a potentially 64-bit survey value.
  if (ticks < BigInt(1) || ticks > MAX_TICKS) return null;
  const position = trackPosition(value, min, max, step, ticks);
  return (
    <Slider
      className="px-space-3 w-full"
      min={0}
      max={Number(ticks)}
      value={position}
      onValueChange={(next) => onChange(String(min + BigInt(next) * step))}
    >
      <SliderControl className="flex h-11 touch-none items-center">
        <SliderTrack className="bg-border-subtle rounded-pill relative h-2 w-full">
          <SliderIndicator className="bg-action-primary rounded-pill absolute h-full" />
          <SliderThumb
            aria-label={label}
            aria-valuetext={String(min + BigInt(position) * step)}
            className="bg-action-primary border-surface-raised rounded-pill absolute top-1/2 size-5 border-2 shadow has-focus-visible:outline-2"
          />
        </SliderTrack>
      </SliderControl>
    </Slider>
  );
}
