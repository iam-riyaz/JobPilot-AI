import { useQuery } from "@tanstack/react-query";
import { ready } from "@jobpilot/contracts";
import { Button, Skeleton } from "@jobpilot/ui";
export default function Status() {
  const check = useQuery({
    queryKey: ["health", "ready"],
    retry: false,
    queryFn: async ({ signal }) => {
      const response = await fetch("/api/v1/health/ready", {
        signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]),
      });
      if (!response.ok) throw Error("Unavailable");
      return ready.parse(await response.json());
    },
  });
  return (
    <section className="narrow panel stack">
      <h1>Service status</h1>
      {check.isFetching ? (
        <Skeleton />
      ) : (
        <p role="status">
          {check.isError
            ? "Service unavailable. Try again shortly."
            : "Service is ready."}
        </p>
      )}
      <Button onClick={() => void check.refetch()} disabled={check.isFetching}>
        Check again
      </Button>
    </section>
  );
}
