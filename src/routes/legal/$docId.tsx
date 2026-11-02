import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/legal/$docId")({
  beforeLoad: () => {
    throw redirect({ to: "/" });
  },
  component: () => null,
});
