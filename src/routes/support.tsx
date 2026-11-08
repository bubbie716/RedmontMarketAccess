import { createFileRoute } from "@tanstack/react-router";
import { ComingSoonPage } from "@/components/site/coming-soon-page";

export const Route = createFileRoute("/support")({
  head: () => ({
    meta: [
      { title: "Support — Redmont Market Access" },
      { name: "description", content: "Redmont Market Access support. Coming soon." },
    ],
  }),
  component: () => <ComingSoonPage title="Support" />,
});
