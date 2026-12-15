import { RadioGroup, type RadioGroupProps } from '@/components/ui/RadioGroup';

export function SingleChoiceQuestion({
  label,
  name,
  value,
  options,
  error,
  onValueChange,
}: Pick<
  RadioGroupProps,
  'label' | 'name' | 'value' | 'options' | 'error' | 'onValueChange'
>) {
  return (
    <RadioGroup
      label={label}
      name={name}
      value={value}
      options={options}
      error={error}
      onValueChange={onValueChange}
    />
  );
}
