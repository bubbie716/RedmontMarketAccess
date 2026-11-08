import {
  AbsoluteFill,
  Easing,
  interpolate,
  useCurrentFrame,
} from "remotion";
import {
  BrandMark,
  Eyebrow,
  GlassPanel,
  InGamePill,
  LineChart,
  PALETTE,
  SceneFrame,
  Tag,
  reveal,
} from "./scenes/shared";

const CLAMP = { extrapolateLeft: "clamp" as const, extrapolateRight: "clamp" as const };
const INTRO_DURATION = 90;
const MARKETS_DURATION = 120;
const PORTFOLIO_DURATION = 120;
const TRADE_DURATION = 120;
const END_DURATION = 90;

function BrandLockup({ compact = false }: { compact?: boolean }) {
  const size = compact ? 46 : 62;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: compact ? 14 : 18 }}>
      <BrandMark size={size} />
      <div>
        <div
          style={{
            color: PALETTE.text,
            fontSize: compact ? 17 : 20,
            fontWeight: 650,
            letterSpacing: "-0.035em",
          }}
        >
          Redmont Market Access
        </div>
        {!compact ? (
          <div
            style={{
              marginTop: 5,
              color: PALETTE.muted,
              fontSize: 11,
              fontWeight: 600,
              letterSpacing: "0.18em",
              textTransform: "uppercase",
            }}
          >
            A market for the Redmont economy
          </div>
        ) : null}
      </div>
    </div>
  );
}

function SceneTopline({ number, label }: { number: string; label: string }) {
  return (
    <div
      style={{
        position: "absolute",
        top: 74,
        left: 118,
        right: 118,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
      }}
    >
      <BrandLockup compact />
      <div
        style={{
          color: "#AAB5AD",
          fontSize: 12,
          fontWeight: 650,
          letterSpacing: "0.17em",
          textTransform: "uppercase",
        }}
      >
        <span style={{ color: PALETTE.greenBright }}>{number}</span>
        <span style={{ margin: "0 13px", color: "#536057" }}>/</span>
        {label}
      </div>
    </div>
  );
}

export function OpeningScene() {
  const frame = useCurrentFrame();
  const rise = interpolate(frame, [4, 32], [36, 0], { ...CLAMP, easing: Easing.bezier(0.16, 1, 0.3, 1) });
  const opacity = interpolate(frame, [4, 24], [0, 1], { ...CLAMP });
  const lineOpacity = interpolate(frame, [4, 68], [0.12, 0.5], { ...CLAMP });
  const markScale = interpolate(frame, [10, 34], [0.82, 1], { ...CLAMP, easing: Easing.bezier(0.16, 1, 0.3, 1) });

  return (
    <SceneFrame frame={frame} duration={INTRO_DURATION}>
      <SceneTopline number="RMA" label="RESEARCH · ACCESS · TRADE" />
      <div
        style={{
          position: "absolute",
          left: 118,
          top: 307,
          width: 890,
          opacity,
          translate: `0px ${rise}px`,
        }}
      >
        <InGamePill />
        <h1
          style={{
            margin: "35px 0 0",
            color: PALETTE.text,
            fontSize: 104,
            lineHeight: 0.98,
            fontWeight: 560,
            letterSpacing: "-0.07em",
          }}
        >
          Markets, made
          <br />
          <span style={{ color: PALETTE.greenBright }}>for Redmont.</span>
        </h1>
        <p
          style={{
            margin: "28px 0 0",
            color: "#AAB5AD",
            fontSize: 25,
            lineHeight: 1.5,
            letterSpacing: "-0.02em",
          }}
        >
          Stocks, bonds, and portfolios in one in-game market.
        </p>
      </div>
      <div
        style={{
          position: "absolute",
          right: 126,
          top: 298,
          width: 540,
          height: 420,
          opacity: lineOpacity,
          scale: markScale,
          rotate: "-7deg",
        }}
      >
        <LineChart frame={frame} width={750} height={420} />
      </div>
      <div
        style={{
          position: "absolute",
          right: 190,
          top: 270,
          opacity: interpolate(frame, [24, 45], [0, 1], { ...CLAMP }),
          scale: markScale,
        }}
      >
        <BrandMark size={132} />
      </div>
      <div
        style={{
          position: "absolute",
          left: 118,
          bottom: 74,
          width: 1684,
          height: 1,
          background: "linear-gradient(90deg, rgba(133, 212, 157, 0.45), rgba(133, 212, 157, 0.04) 64%, transparent)",
          opacity: interpolate(frame, [24, 60], [0, 1], { ...CLAMP }),
        }}
      />
    </SceneFrame>
  );
}

const MARKET_ROWS = [
  { symbol: "BARC", name: "Barclays Series-B", price: "$26.75", day: "+2.4%" },
  { symbol: "BARCC", name: "Barclays Series-C", price: "$80.29", day: "+1.1%" },
  { symbol: "ECO", name: "Energy Corp.", price: "$1.99", day: "−0.6%" },
  { symbol: "RDMH", name: "Redmont Holdings", price: "$42.50", day: "+3.2%" },
];

export function MarketsScene() {
  const frame = useCurrentFrame();
  const cardEnter = interpolate(frame, [3, 28], [56, 0], { ...CLAMP, easing: Easing.bezier(0.16, 1, 0.3, 1) });
  const cardOpacity = interpolate(frame, [3, 22], [0, 1], { ...CLAMP });

  return (
    <SceneFrame frame={frame} duration={MARKETS_DURATION}>
      <SceneTopline number="01" label="EXPLORE THE MARKET" />
      <div style={{ position: "absolute", left: 125, top: 318, width: 560, ...reveal(frame, 4, 20, 30) }}>
        <Eyebrow>Explore</Eyebrow>
        <h2
          style={{
            margin: "24px 0 0",
            color: PALETTE.text,
            fontSize: 72,
            lineHeight: 1.03,
            fontWeight: 550,
            letterSpacing: "-0.065em",
          }}
        >
          Stocks and bonds.
          <br />
          <span style={{ color: PALETTE.greenBright }}>All in one view.</span>
        </h2>
        <p style={{ margin: "26px 0 0", color: "#AAB5AD", fontSize: 21, lineHeight: 1.55, maxWidth: 520 }}>
          Browse the Redmont market and follow what’s moving.
        </p>
        <div style={{ marginTop: 28, display: "flex", gap: 10 }}>
          <Tag>Stocks</Tag>
          <Tag>Bonds</Tag>
        </div>
      </div>

      <div
        style={{
          position: "absolute",
          left: 755,
          top: 198,
          width: 1040,
          opacity: cardOpacity,
          translate: `${cardEnter}px 0px`,
          scale: interpolate(frame, [0, 30], [0.97, 1], { ...CLAMP }),
        }}
      >
        <MarketPanel frame={frame} />
      </div>
    </SceneFrame>
  );
}

function MarketPanel({ frame }: { frame: number }) {
  return (
    <GlassPanel style={{ overflow: "hidden", padding: 28, height: 690 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: `1px solid ${PALETTE.border}`, paddingBottom: 22 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <BrandMark size={40} />
          <div>
            <div style={{ fontSize: 17, fontWeight: 650, letterSpacing: "-0.02em" }}>Markets</div>
            <div style={{ marginTop: 4, color: PALETTE.muted, fontSize: 12 }}>Redmont Market Access</div>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Tag>Example view</Tag>
          <span style={{ width: 10, height: 10, marginLeft: 10, borderRadius: 10, background: PALETTE.green }} />
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 22, padding: "22px 4px 20px" }}>
        <div style={{ display: "flex", padding: 4, gap: 5, borderRadius: 999, background: "rgba(226, 240, 229, 0.045)" }}>
          <div style={{ borderRadius: 999, padding: "10px 18px", background: "rgba(133, 212, 157, 0.15)", color: PALETTE.greenBright, fontSize: 13, fontWeight: 600 }}>Stocks</div>
          <div style={{ borderRadius: 999, padding: "10px 18px", color: PALETTE.muted, fontSize: 13 }}>Bonds</div>
        </div>
        <div style={{ height: 42, width: 350, padding: "0 16px", display: "flex", alignItems: "center", border: `1px solid ${PALETTE.border}`, borderRadius: 10, color: "#78847C", fontSize: 13 }}>
          Search symbol or company
        </div>
        <div style={{ marginLeft: "auto", color: PALETTE.muted, fontSize: 12, letterSpacing: "0.08em", textTransform: "uppercase" }}>
          Market preview
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "130px 1fr 160px 150px", alignItems: "center", padding: "12px 16px", color: "#78847C", fontSize: 11, fontWeight: 650, letterSpacing: "0.12em", textTransform: "uppercase", borderBottom: `1px solid ${PALETTE.border}` }}>
        <span>Symbol</span><span>Company</span><span style={{ textAlign: "right" }}>Price</span><span style={{ textAlign: "right" }}>Day</span>
      </div>
      {MARKET_ROWS.map((row, index) => {
        const rowOpacity = interpolate(frame, [10 + index * 5, 25 + index * 5], [0, 1], { ...CLAMP });
        const rowY = interpolate(frame, [10 + index * 5, 27 + index * 5], [14, 0], { ...CLAMP });
        return (
          <div
            key={row.symbol}
            style={{
              display: "grid",
              gridTemplateColumns: "130px 1fr 160px 150px",
              alignItems: "center",
              minHeight: 86,
              padding: "0 16px",
              borderBottom: `1px solid ${PALETTE.border}`,
              opacity: rowOpacity,
              translate: `0px ${rowY}px`,
            }}
          >
            <div style={{ fontSize: 16, fontWeight: 650, letterSpacing: "-0.02em" }}>{row.symbol}</div>
            <div style={{ color: PALETTE.muted, fontSize: 14 }}>{row.name}</div>
            <div style={{ textAlign: "right", fontSize: 15, fontVariantNumeric: "tabular-nums" }}>{row.price}</div>
            <div style={{ textAlign: "right", color: row.day.startsWith("+") ? PALETTE.greenBright : "#D28C7E", fontSize: 14, fontVariantNumeric: "tabular-nums" }}>{row.day}</div>
          </div>
        );
      })}
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "18px 16px", color: PALETTE.muted, fontSize: 12 }}>
        <span style={{ width: 6, height: 6, borderRadius: 99, background: PALETTE.greenBright }} />
        Built around the Redmont in-game market
      </div>
    </GlassPanel>
  );
}

export function PortfolioScene() {
  const frame = useCurrentFrame();
  const cardEnter = interpolate(frame, [4, 28], [-56, 0], { ...CLAMP, easing: Easing.bezier(0.16, 1, 0.3, 1) });
  const cardOpacity = interpolate(frame, [4, 22], [0, 1], { ...CLAMP });

  return (
    <SceneFrame frame={frame} duration={PORTFOLIO_DURATION}>
      <SceneTopline number="02" label="YOUR PORTFOLIO" />
      <div
        style={{
          position: "absolute",
          left: 125,
          top: 202,
          width: 1000,
          opacity: cardOpacity,
          translate: `${cardEnter}px 0px`,
          scale: interpolate(frame, [0, 30], [0.97, 1], { ...CLAMP }),
        }}
      >
        <PortfolioPanel frame={frame} />
      </div>

      <div style={{ position: "absolute", left: 1212, top: 330, width: 570, ...reveal(frame, 6, 22, 30) }}>
        <Eyebrow>Keep perspective</Eyebrow>
        <h2 style={{ margin: "24px 0 0", fontSize: 66, lineHeight: 1.04, fontWeight: 550, letterSpacing: "-0.065em" }}>
          Your portfolio,
          <br />
          <span style={{ color: PALETTE.greenBright }}>in focus.</span>
        </h2>
        <p style={{ margin: "26px 0 0", color: "#AAB5AD", fontSize: 20, lineHeight: 1.55, maxWidth: 470 }}>
          Keep holdings, cash, and activity together in one clear view.
        </p>
        <div style={{ display: "flex", gap: 10, marginTop: 28 }}>
          <Tag>Holdings</Tag><Tag>Activity</Tag>
        </div>
      </div>
    </SceneFrame>
  );
}

function PortfolioPanel({ frame }: { frame: number }) {
  const statOpacity = (index: number) => interpolate(frame, [20 + index * 6, 35 + index * 6], [0, 1], { ...CLAMP });
  return (
    <GlassPanel style={{ padding: 30, height: 670, overflow: "hidden" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
        <div>
          <div style={{ color: PALETTE.muted, fontSize: 11, fontWeight: 650, letterSpacing: "0.14em", textTransform: "uppercase" }}>Example portfolio</div>
          <div style={{ marginTop: 14, fontSize: 17, fontWeight: 600 }}>Long-term view</div>
        </div>
        <Tag>In-game</Tag>
      </div>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 16, marginTop: 28 }}>
        <div style={{ fontSize: 55, lineHeight: 1, fontWeight: 570, letterSpacing: "-0.06em", fontVariantNumeric: "tabular-nums" }}>$4,820.00</div>
        <div style={{ paddingBottom: 6, color: PALETTE.greenBright, fontSize: 14, fontWeight: 600 }}>+$86.42 today</div>
      </div>
      <div style={{ marginTop: 24, height: 256, overflow: "hidden", borderRadius: 8 }}>
        <LineChart frame={frame} width={920} height={256} />
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 18 }}>
        {(["1D", "1W", "1M", "3M", "1Y", "ALL"] as const).map((range, index) => (
          <div key={range} style={{ borderRadius: 999, padding: "9px 15px", color: index === 0 ? PALETTE.greenBright : PALETTE.muted, background: index === 0 ? "rgba(133, 212, 157, 0.12)" : "transparent", fontSize: 12, fontWeight: 600 }}>{range}</div>
        ))}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12, marginTop: 24 }}>
        {[
          ["EQUITY", "$3,640"],
          ["CASH", "$1,180"],
          ["BUYING POWER", "$1,180"],
          ["DAY CHANGE", "+$86"],
        ].map(([label, value], index) => (
          <div key={label} style={{ border: `1px solid ${PALETTE.border}`, borderRadius: 12, padding: "15px 16px", opacity: statOpacity(index), background: "rgba(7, 11, 9, 0.26)" }}>
            <div style={{ color: PALETTE.muted, fontSize: 10, fontWeight: 650, letterSpacing: "0.1em" }}>{label}</div>
            <div style={{ marginTop: 10, fontSize: 17, fontWeight: 600, fontVariantNumeric: "tabular-nums", color: index === 3 ? PALETTE.greenBright : PALETTE.text }}>{value}</div>
          </div>
        ))}
      </div>
    </GlassPanel>
  );
}

export function TradeScene() {
  const frame = useCurrentFrame();
  const cardEnter = interpolate(frame, [4, 30], [54, 0], { ...CLAMP, easing: Easing.bezier(0.16, 1, 0.3, 1) });

  return (
    <SceneFrame frame={frame} duration={TRADE_DURATION}>
      <SceneTopline number="03" label="REVIEW BEFORE YOU TRADE" />
      <div style={{ position: "absolute", left: 130, top: 325, width: 630, ...reveal(frame, 6, 22, 32) }}>
        <Eyebrow>Make your move</Eyebrow>
        <h2 style={{ margin: "24px 0 0", fontSize: 72, lineHeight: 1.02, fontWeight: 550, letterSpacing: "-0.065em" }}>
          Clear tools.
          <br />
          <span style={{ color: PALETTE.greenBright }}>Thoughtful trades.</span>
        </h2>
        <p style={{ margin: "26px 0 0", color: "#AAB5AD", fontSize: 20, lineHeight: 1.55, maxWidth: 540 }}>
          Review the details, then decide when you’re ready.
        </p>
      </div>

      <div style={{ position: "absolute", right: 140, top: 188, width: 650, opacity: interpolate(frame, [4, 22], [0, 1], { ...CLAMP }), translate: `${cardEnter}px 0px` }}>
        <TradeTicket frame={frame} />
      </div>
    </SceneFrame>
  );
}

function TradeTicket({ frame }: { frame: number }) {
  const detailOpacity = interpolate(frame, [16, 36], [0, 1], { ...CLAMP });
  const reviewScale = interpolate(frame, [70, 82, 92], [1, 1.035, 1], { ...CLAMP, easing: Easing.bezier(0.25, 0.1, 0.25, 1) });
  return (
    <GlassPanel style={{ padding: 28, minHeight: 690, borderRadius: 24 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ fontSize: 20, fontWeight: 650, letterSpacing: "-0.03em" }}>Order preview</div>
        <Tag>Example</Tag>
      </div>
      <div style={{ marginTop: 24, padding: 5, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5, borderRadius: 999, background: "rgba(226, 240, 229, 0.05)" }}>
        <div style={{ borderRadius: 999, background: PALETTE.green, color: "#061109", textAlign: "center", padding: "14px 0", fontSize: 14, fontWeight: 700 }}>Buy</div>
        <div style={{ borderRadius: 999, color: PALETTE.muted, textAlign: "center", padding: "14px 0", fontSize: 14, fontWeight: 600 }}>Sell</div>
      </div>
      <div style={{ marginTop: 18, padding: 5, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5, borderRadius: 999, background: "rgba(226, 240, 229, 0.05)" }}>
        <div style={{ borderRadius: 999, background: "rgba(7, 11, 9, 0.7)", textAlign: "center", padding: "13px 0", fontSize: 13 }}>Market</div>
        <div style={{ borderRadius: 999, color: PALETTE.muted, textAlign: "center", padding: "13px 0", fontSize: 13 }}>Limit</div>
      </div>
      <div style={{ marginTop: 24, color: PALETTE.muted, fontSize: 13 }}>Security</div>
      <div style={{ marginTop: 9, display: "flex", alignItems: "center", gap: 14, border: `1px solid ${PALETTE.border}`, borderRadius: 12, padding: "16px 17px", background: "rgba(7, 11, 9, 0.38)" }}>
        <div style={{ display: "grid", placeItems: "center", width: 42, height: 42, borderRadius: 12, background: "rgba(133, 212, 157, 0.12)", color: PALETTE.greenBright, fontSize: 13, fontWeight: 700 }}>RM</div>
        <div>
          <div style={{ fontSize: 15, fontWeight: 650 }}>RDMH</div>
          <div style={{ marginTop: 4, color: PALETTE.muted, fontSize: 12 }}>Redmont Holdings</div>
        </div>
        <div style={{ marginLeft: "auto", color: PALETTE.text, fontSize: 15, fontVariantNumeric: "tabular-nums" }}>$42.50</div>
      </div>
      <div style={{ marginTop: 21, color: PALETTE.muted, fontSize: 13 }}>Shares</div>
      <div style={{ marginTop: 9, border: `1px solid ${PALETTE.border}`, borderRadius: 12, padding: "15px 17px", background: "rgba(7, 11, 9, 0.38)", fontSize: 19, fontWeight: 550, fontVariantNumeric: "tabular-nums" }}>12</div>
      <div style={{ display: "grid", gap: 14, marginTop: 24, opacity: detailOpacity }}>
        <TradeDetail label="Est. price / share" value="$42.50" />
        <TradeDetail label="Est. value" value="$510.00" />
      </div>
      <div style={{ marginTop: 24, borderRadius: 999, background: PALETTE.green, padding: "17px 20px", textAlign: "center", color: "#061109", fontSize: 15, fontWeight: 700, scale: reviewScale, transformOrigin: "50% 50%" }}>
        Review buy
      </div>
      <div style={{ marginTop: 12, textAlign: "center", color: "#77847B", fontSize: 11 }}>Example screen · in-game market</div>
    </GlassPanel>
  );
}

function TradeDetail({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", color: PALETTE.muted, fontSize: 13 }}>
      <span>{label}</span><span style={{ color: PALETTE.text, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{value}</span>
    </div>
  );
}

export function EndCardScene() {
  const frame = useCurrentFrame();
  const markOpacity = interpolate(frame, [5, 30], [0, 1], { ...CLAMP });
  const markScale = interpolate(frame, [5, 34], [0.8, 1], { ...CLAMP, easing: Easing.bezier(0.16, 1, 0.3, 1) });
  const textStyle = reveal(frame, 20, 22, 24);

  return (
    <SceneFrame frame={frame} duration={END_DURATION}>
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", opacity: markOpacity, scale: markScale }}>
          <BrandMark size={124} />
          <div style={{ ...textStyle, marginTop: 33, fontSize: 54, lineHeight: 1.05, fontWeight: 600, letterSpacing: "-0.055em" }}>
            Redmont Market Access
          </div>
          <div style={{ ...textStyle, marginTop: 18, color: PALETTE.muted, fontSize: 19, letterSpacing: "0.02em" }}>
            The in-game market experience built for Redmont.
          </div>
          <div style={{ ...textStyle, marginTop: 32, display: "flex", gap: 10 }}>
            <Tag>Stocks</Tag><Tag>Bonds</Tag><Tag>Portfolios</Tag>
          </div>
        </div>
      </AbsoluteFill>
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 106, display: "flex", justifyContent: "center", opacity: interpolate(frame, [28, 50], [0, 0.8], { ...CLAMP }), color: "#7D8981", fontSize: 11, fontWeight: 650, letterSpacing: "0.22em", textTransform: "uppercase" }}>
        Explore the Redmont economy
      </div>
    </SceneFrame>
  );
}

export const TEASER_DURATION = INTRO_DURATION + MARKETS_DURATION + PORTFOLIO_DURATION + TRADE_DURATION + END_DURATION;
