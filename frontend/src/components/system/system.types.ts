export type RouteErrorProps = {
  error: Error & { digest?: string };
  reset: () => void;
};
