export type TerminalPortfolioCapabilities = {
  canView: boolean;
  canTrade: boolean;
  canRename: boolean;
  canArchive: boolean;
};

export function personalPortfolioCapabilities(): TerminalPortfolioCapabilities {
  return { canView: true, canTrade: true, canRename: true, canArchive: true };
}
