/**
 * Single UI Lab Redmont Market Access portfolio identity catalog shared by customer and internal views.
 */
import { UI_LAB_MOCK_USER } from "@/lib/auth/ui-lab";
import { mockPortfolioIds } from "@/lib/terminal/ui-lab/ui-lab-terminal-market-fixtures";

const ids = mockPortfolioIds(UI_LAB_MOCK_USER.id);

export const UI_LAB_TERMINAL_PORTFOLIO_IDS = {
  personalCore: ids.personalCore,
  personalGrowth: ids.personalGrowth,
  personalIncome: ids.personalIncome,
  personalActive: ids.personalActive,
  personalEmpty: `tp_${UI_LAB_MOCK_USER.id}_empty`,
  archived: `tp_${UI_LAB_MOCK_USER.id}_archived`,
} as const;
