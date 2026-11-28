import appCss from "../styles.css?url";

export function renderErrorPage(): string {
  return `<!doctype html>
<html lang="en" class="dark">
  <head>
    <meta charset="utf-8" />
    <title>Something went wrong — Redmont Market Access</title>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <link rel="stylesheet" href="${appCss}" />
    <script>(function(){try{var s=localStorage.getItem('robinhood-theme');var c=document.documentElement.classList;if(s==='light')c.remove('dark');else c.add('dark')}catch(e){document.documentElement.classList.add('dark')}})();</script>
  </head>
  <body>
    <div class="terminal-shell terminal-entrance relative min-h-dvh overflow-x-hidden">
      <div class="terminal-entrance-backdrop pointer-events-none absolute inset-0" aria-hidden="true">
        <div class="terminal-entrance-ambient absolute inset-0"></div>
        <div class="terminal-entrance-grid absolute inset-0"></div>
        <svg class="terminal-entrance-graph absolute inset-x-0 bottom-0 h-[48%] w-[118%] max-w-none -translate-x-[6%] sm:h-[52%] sm:w-[112%] sm:-translate-x-[4%] lg:h-[56%]" viewBox="0 0 1480 420" preserveAspectRatio="none" fill="none" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id="terminal-entrance-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="var(--terminal-green)" stop-opacity="0.28"/><stop offset="45%" stop-color="var(--terminal-green)" stop-opacity="0.1"/><stop offset="100%" stop-color="var(--terminal-bg)" stop-opacity="0"/></linearGradient>
            <linearGradient id="terminal-entrance-stroke" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="var(--terminal-green)" stop-opacity="0.15"/><stop offset="10%" stop-color="var(--terminal-green)" stop-opacity="0.75"/><stop offset="90%" stop-color="var(--terminal-green)" stop-opacity="0.85"/><stop offset="100%" stop-color="var(--terminal-green)" stop-opacity="0.2"/></linearGradient>
          </defs>
          <path d="M-40 268 C 80 252, 140 220, 220 228 C 310 238, 360 168, 450 176 C 540 184, 600 128, 700 138 C 820 150, 900 96, 1020 108 C 1120 118, 1200 72, 1320 84 C 1400 92, 1480 58, 1560 70 L1560 420 L-40 420 Z" fill="url(#terminal-entrance-fill)"/>
          <path d="M-40 268 C 80 252, 140 220, 220 228 C 310 238, 360 168, 450 176 C 540 184, 600 128, 700 138 C 820 150, 900 96, 1020 108 C 1120 118, 1200 72, 1320 84 C 1400 92, 1480 58, 1560 70" stroke="url(#terminal-entrance-stroke)" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
        </svg>
        <div class="terminal-entrance-graph-fade absolute inset-x-0 bottom-0 h-[55%]"></div>
      </div>

      <div class="terminal-entrance-frame relative z-10 flex min-h-dvh flex-col">
        <header class="flex h-14 w-full items-center justify-between gap-3 sm:h-16">
          <div class="flex items-center gap-3">
            <svg viewBox="0 0 512 512" fill="none" xmlns="http://www.w3.org/2000/svg" class="brand-mark-icon block size-9 shrink-0 sm:size-10" aria-hidden="true"><path transform="translate(13 0) rotate(90 243 256)" d="M375.84 389.422C375.84 403.572 375.84 410.647 371.212 414.154C366.585 417.662 359.773 415.75 346.15 411.927L127.22 350.493C119.012 348.19 114.907 347.038 112.534 343.907C110.161 340.776 110.161 336.513 110.161 327.988V184.012C110.161 175.487 110.161 171.224 112.534 168.093C114.907 164.962 119.012 163.81 127.22 161.507L346.15 100.072C359.773 96.2495 366.585 94.338 371.212 97.8455C375.84 101.353 375.84 108.428 375.84 122.578V389.422ZM164.761 330.463L346.035 381.337V279.595L164.761 330.463ZM139.963 306.862L321.201 256L139.963 205.138V306.862ZM164.759 181.537L346.035 232.406V130.663L164.759 181.537Z" fill="currentColor"/></svg>
            <span class="text-[16px] font-semibold tracking-tight text-[var(--terminal-text)] sm:text-[18px]">Redmont Market Access</span>
          </div>
          <button id="theme-toggle" type="button" class="inline-flex size-8 shrink-0 items-center justify-center rounded-xl border border-[var(--terminal-border)] bg-[var(--terminal-surface)] text-[var(--terminal-muted)] transition-colors hover:text-[var(--terminal-text)]" aria-label="Switch theme">
            <svg id="theme-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class="size-4" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/></svg>
          </button>
        </header>

        <main class="flex flex-1 flex-col justify-center py-6 sm:py-10 lg:py-14">
          <div class="terminal-entrance-hero">
            <p class="font-mono text-[10px] uppercase tracking-[0.22em] text-[var(--terminal-muted)]">SOMETHING WENT WRONG</p>
            <h1 class="mt-3 text-[2.125rem] font-medium leading-[1.08] tracking-tight text-[var(--terminal-text)] sm:text-[2.75rem] lg:text-[3.25rem]">We hit a snag.</h1>
            <p class="mt-4 max-w-md text-[15px] leading-relaxed text-[var(--terminal-muted)] sm:text-[16px]">This page couldn’t load as expected. Please try again.</p>
            <button type="button" onclick="window.location.reload()" class="terminal-entrance-cta mt-8 inline-flex min-h-11 w-full max-w-sm items-center justify-center rounded-md bg-[var(--terminal-green-fill)] px-5 py-2.5 text-[14px] font-medium text-[var(--terminal-green-foreground)] transition-opacity hover:opacity-95">Try again</button>
          </div>
        </main>
      </div>
    </div>
    <script>
      (function(){var button=document.getElementById('theme-toggle');var icon=document.getElementById('theme-icon');if(!button||!icon)return;button.addEventListener('click',function(){var c=document.documentElement.classList;var light=c.contains('dark');if(light){c.remove('dark');try{localStorage.setItem('robinhood-theme','light')}catch(e){};icon.innerHTML='<path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.462.402.807a6.5 6.5 0 0 0 8.268 8.268c.344-.215.829-.003.803.397Z"/>'}else{c.add('dark');try{localStorage.setItem('robinhood-theme','dark')}catch(e){};icon.innerHTML='<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/>'}})})();
    </script>
  </body>
</html>`;
}
