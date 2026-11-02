import { createFileRoute, redirect } from "@tanstack/react-router";

/** The web operator console has been withdrawn; its functionality is moving to the Discord bot. */
export const Route = createFileRoute("/internal")({
  beforeLoad: () => {
    throw redirect({ to: "/terminal", replace: true });
  },
});
