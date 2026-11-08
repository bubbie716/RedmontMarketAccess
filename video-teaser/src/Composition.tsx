import { AbsoluteFill, Composition, Folder, Series, useVideoConfig } from "remotion";
import {
  EndCardScene,
  MarketsScene,
  OpeningScene,
  PortfolioScene,
  TEASER_DURATION,
  TradeScene,
} from "./Scenes";
import { PALETTE } from "./scenes/shared";

const FPS = 30;
const INTRO_DURATION = 90;
const MARKETS_DURATION = 120;
const PORTFOLIO_DURATION = 120;
const TRADE_DURATION = 120;
const END_DURATION = 90;
const WIDTH = 1920;
const HEIGHT = 1080;

export function TeaserVideo() {
  const { fps } = useVideoConfig();
  return (
    <AbsoluteFill style={{ backgroundColor: PALETTE.background }}>
      <Series>
        <Series.Sequence name="Opening" durationInFrames={INTRO_DURATION} premountFor={fps}>
          <OpeningScene />
        </Series.Sequence>
        <Series.Sequence name="Explore the market" durationInFrames={MARKETS_DURATION} premountFor={fps}>
          <MarketsScene />
        </Series.Sequence>
        <Series.Sequence name="Your portfolio" durationInFrames={PORTFOLIO_DURATION} premountFor={fps}>
          <PortfolioScene />
        </Series.Sequence>
        <Series.Sequence name="Review a trade" durationInFrames={TRADE_DURATION} premountFor={fps}>
          <TradeScene />
        </Series.Sequence>
        <Series.Sequence name="End card" durationInFrames={END_DURATION} premountFor={fps}>
          <EndCardScene />
        </Series.Sequence>
      </Series>
    </AbsoluteFill>
  );
}

export function TeaserCompositions() {
  return (
    <>
      <Composition
        id="RmaTeaser"
        component={TeaserVideo}
        width={WIDTH}
        height={HEIGHT}
        fps={FPS}
        durationInFrames={TEASER_DURATION}
      />
      <Folder name="Scenes">
        <Composition
          id="Opening"
          component={OpeningScene}
          width={WIDTH}
          height={HEIGHT}
          fps={FPS}
          durationInFrames={INTRO_DURATION}
        />
        <Composition
          id="ExploreMarket"
          component={MarketsScene}
          width={WIDTH}
          height={HEIGHT}
          fps={FPS}
          durationInFrames={MARKETS_DURATION}
        />
        <Composition
          id="Portfolio"
          component={PortfolioScene}
          width={WIDTH}
          height={HEIGHT}
          fps={FPS}
          durationInFrames={PORTFOLIO_DURATION}
        />
        <Composition
          id="Trade"
          component={TradeScene}
          width={WIDTH}
          height={HEIGHT}
          fps={FPS}
          durationInFrames={TRADE_DURATION}
        />
        <Composition
          id="EndCard"
          component={EndCardScene}
          width={WIDTH}
          height={HEIGHT}
          fps={FPS}
          durationInFrames={END_DURATION}
        />
      </Folder>
    </>
  );
}
