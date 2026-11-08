import { createServerFn } from "@tanstack/react-start";

export const acceptTermsAndPrivacyNoticeFn = createServerFn({ method: "POST" }).handler(async () => {
  const { acceptCurrentTermsAndPrivacyNotice } = await import("@/server/terms-acceptance.service");
  return acceptCurrentTermsAndPrivacyNotice();
});
