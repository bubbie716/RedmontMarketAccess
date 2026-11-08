import { createFileRoute } from "@tanstack/react-router";
import { ComingSoonPage } from "@/components/site/coming-soon-page";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: "Terms — Redmont Market Access" },
      { name: "description", content: "Redmont Market Access terms of service. Coming soon." },
    ],
  }),
  component: () => <ComingSoonPage title="Terms of Service" />,
});
