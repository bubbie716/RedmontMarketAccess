export function internalDocumentTitleSuffix(site?: string | null): string {
  void site;
  return "Redmont Market Access Operations";
}

export function internalDocumentTitle(pageTitle: string, site?: string | null): string {
  const page = pageTitle.trim();
  return `${page} — ${internalDocumentTitleSuffix(site)}`;
}
