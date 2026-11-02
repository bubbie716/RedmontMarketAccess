import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

/**
 * Layout for /internal/terminal/*; the landing page is the Terminal System view.
 */
export const Route = createFileRoute("/internal/terminal")({
  beforeLoad: ({ location }) => {
    const path = location.pathname.replace(/\/$/, "") || "/";
    if (path === "/internal/terminal") {
      throw redirect({ to: "/internal/terminal/system", replace: true });
    }
  },
  component: () => <Outlet />,
});
