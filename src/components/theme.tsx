import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

type Theme = "light" | "dark";
const ThemeCtx = createContext<{ theme: Theme; toggle: () => void; set: (t: Theme) => void }>({
  theme: "dark",
  toggle: () => {},
  set: () => {},
});

export const THEME_INIT_SCRIPT = `
(function(){try{
  var s=localStorage.getItem('robinhood-theme');
  var t=s==='light'?'light':'dark';
  var c=document.documentElement.classList;
  if(t==='dark')c.add('dark');else c.remove('dark');
}catch(e){document.documentElement.classList.add('dark');}})();
`;

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>("dark");

  useEffect(() => {
    const has = document.documentElement.classList.contains("dark");
    const currentTheme = has ? "dark" : "light";
    setTheme(currentTheme);
  }, []);

  const set = (t: Theme) => {
    setTheme(t);
    const c = document.documentElement.classList;
    if (t === "dark") c.add("dark");
    else c.remove("dark");
    try {
      localStorage.setItem("robinhood-theme", t);
    } catch {
      /* localStorage unavailable (SSR / private mode) */
    }
  };

  return (
    <ThemeCtx.Provider value={{ theme, toggle: () => set(theme === "dark" ? "light" : "dark"), set }}>
      {children}
    </ThemeCtx.Provider>
  );
}

export const useTheme = () => useContext(ThemeCtx);
