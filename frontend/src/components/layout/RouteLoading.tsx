export function RouteLoading() {
  return (
    <div className="flex h-screen w-full items-center justify-center">
      <h1 className="sr-only">Loading</h1>
      <div className="loader" aria-hidden="true" />
    </div>
  );
}
