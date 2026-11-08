import type { CSSProperties, ReactNode } from "react";
import { AbsoluteFill, Img, interpolate, staticFile } from "remotion";

export const PALETTE = {
  background: "#080B09",
  surface: "#111613",
  surfaceRaised: "#151C18",
  border: "rgba(223, 239, 229, 0.12)",
  muted: "#929D96",
  text: "#F2F5F2",
  green: "#66B47E",
  greenBright: "#85D49D",
  greenDark: "#347A4E",
};

export const FONT_STACK = 'Inter, "SF Pro Display", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

const CLAMP = { extrapolateLeft: "clamp" as const, extrapolateRight: "clamp" as const };

export function reveal(frame: number, start = 0, duration = 22, lift = 28) {
  const progress = interpolate(frame, [start, start + duration], [0, 1], {
    ...CLAMP,
  });
  return {
    opacity: progress,
    translate: `0px ${interpolate(progress, [0, 1], [lift, 0])}px`,
  };
}

export function SceneFrame({
  frame,
  duration,
  children,
}: {
  frame: number;
  duration: number;
  children: ReactNode;
}) {
  const opacity = interpolate(frame, [0, 14, duration - 14, duration], [0, 1, 1, 0], {
    ...CLAMP,
  });

  return (
    <AbsoluteFill
      style={{
        opacity,
        overflow: "hidden",
        backgroundColor: PALETTE.background,
        color: PALETTE.text,
        fontFamily: FONT_STACK,
      }}
    >
      <GridBackdrop frame={frame} />
      {children}
    </AbsoluteFill>
  );
}

export function GridBackdrop({ frame }: { frame: number }) {
  const drift = interpolate(frame, [0, 120], [0, 110], { ...CLAMP });
  const glowY = interpolate(frame, [0, 120], [0, 42], { ...CLAMP });

  return (
    <AbsoluteFill style={{ pointerEvents: "none", overflow: "hidden" }}>
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "radial-gradient(ellipse 58% 74% at 77% 43%, rgba(48, 108, 69, 0.21), transparent 72%), linear-gradient(128deg, #0A0E0C 2%, #080B09 58%, #0A100C 100%)",
        }}
      />
      <div
        style={{
          position: "absolute",
          inset: -120,
          backgroundImage:
            "linear-gradient(rgba(213, 235, 220, 0.035) 1px, transparent 1px), linear-gradient(90deg, rgba(213, 235, 220, 0.035) 1px, transparent 1px)",
          backgroundSize: "84px 84px",
          backgroundPosition: `${drift}px ${glowY}px`,
          maskImage: "linear-gradient(to bottom, transparent, black 18%, black 82%, transparent)",
        }}
      />
      <div
        style={{
          position: "absolute",
          width: 900,
          height: 900,
          left: 820 + drift,
          top: -260 + glowY,
          borderRadius: "50%",
          background: "radial-gradient(circle, rgba(77, 173, 105, 0.11), transparent 68%)",
          filter: "blur(16px)",
        }}
      />
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: "linear-gradient(90deg, rgba(5, 8, 6, 0.34), transparent 36%, transparent 72%, rgba(5, 8, 6, 0.28))",
        }}
      />
    </AbsoluteFill>
  );
}

export function BrandMark({ size = 64 }: { size?: number }) {
  return (
    <Img
      src={staticFile("rma-mark.svg")}
      style={{
        width: size,
        height: size,
        objectFit: "cover",
        borderRadius: Math.round(size * 0.22),
        boxShadow: "0 16px 48px rgba(52, 122, 78, 0.26)",
      }}
    />
  );
}

export function Eyebrow({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        color: PALETTE.greenBright,
        fontSize: 16,
        fontWeight: 650,
        letterSpacing: "0.17em",
        textTransform: "uppercase",
        ...style,
      }}
    >
      <span style={{ width: 24, height: 2, borderRadius: 2, backgroundColor: PALETTE.green }} />
      {children}
    </div>
  );
}

export function InGamePill({ children = "IN-GAME MARKET" }: { children?: ReactNode }) {
  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 9,
        padding: "10px 15px",
        border: `1px solid ${PALETTE.border}`,
        borderRadius: 999,
        background: "rgba(17, 22, 19, 0.82)",
        color: "#CED8D1",
        fontSize: 12,
        fontWeight: 650,
        letterSpacing: "0.14em",
        textTransform: "uppercase",
      }}
    >
      <span
        style={{
          width: 7,
          height: 7,
          borderRadius: 999,
          background: PALETTE.greenBright,
          boxShadow: "0 0 14px rgba(133, 212, 157, 0.78)",
        }}
      />
      {children}
    </div>
  );
}

export function LineChart({
  frame,
  width = 760,
  height = 238,
  variant = "green",
}: {
  frame: number;
  width?: number;
  height?: number;
  variant?: "green" | "muted";
}) {
  const lineColor = variant === "green" ? PALETTE.greenBright : "#BDCEC1";
  const dash = interpolate(frame, [6, 74], [1100, 0], { ...CLAMP });
  const fillOpacity = interpolate(frame, [28, 84], [0, 0.2], { ...CLAMP });

  return (
    <svg width={width} height={height} viewBox="0 0 760 238" preserveAspectRatio="none" aria-hidden>
      {[40, 96, 152, 208].map((y) => (
        <line key={y} x1="0" y1={y} x2="760" y2={y} stroke="rgba(226, 240, 229, 0.085)" strokeWidth="1" />
      ))}
      <path
        d="M0 190 C70 181 88 154 146 163 S228 197 298 151 S381 113 438 126 S534 167 594 104 S683 76 760 37 L760 238 L0 238 Z"
        fill="url(#chartFill)"
        opacity={fillOpacity}
      />
      <path
        d="M0 190 C70 181 88 154 146 163 S228 197 298 151 S381 113 438 126 S534 167 594 104 S683 76 760 37"
        fill="none"
        stroke={lineColor}
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray="1100"
        strokeDashoffset={dash}
      />
      <circle cx="760" cy="37" r="6" fill={lineColor} opacity={interpolate(frame, [50, 78], [0, 1], { ...CLAMP })} />
      <defs>
        <linearGradient id="chartFill" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={lineColor} stopOpacity="0.38" />
          <stop offset="100%" stopColor={lineColor} stopOpacity="0" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export function GlassPanel({
  children,
  style,
}: {
  children: ReactNode;
  style?: CSSProperties;
}) {
  return (
    <div
      style={{
        border: `1px solid ${PALETTE.border}`,
        borderRadius: 24,
        background: "linear-gradient(145deg, rgba(21, 28, 24, 0.97), rgba(13, 17, 15, 0.97))",
        boxShadow: "0 34px 90px rgba(0, 0, 0, 0.42), 0 1px 0 rgba(255, 255, 255, 0.035) inset",
        ...style,
      }}
    >
      {children}
    </div>
  );
}

export function Tag({ children }: { children: ReactNode }) {
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        minHeight: 30,
        padding: "0 11px",
        border: `1px solid ${PALETTE.border}`,
        borderRadius: 99,
        color: "#AEBBB2",
        backgroundColor: "rgba(235, 245, 237, 0.035)",
        fontSize: 11,
        fontWeight: 600,
        letterSpacing: "0.1em",
        textTransform: "uppercase",
      }}
    >
      {children}
    </span>
  );
}
