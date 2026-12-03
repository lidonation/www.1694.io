import {
  LoadingPlaceholder,
  Skeleton,
} from '@/components/ui/LoadingPlaceholder';

export function ActionListLoading({ label }: { label: string }) {
  return (
    <LoadingPlaceholder label={label}>
      {Array.from({ length: 5 }, (_, index) => (
        <Skeleton key={index} className="h-24 w-full" />
      ))}
    </LoadingPlaceholder>
  );
}
