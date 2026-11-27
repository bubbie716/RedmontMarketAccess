CREATE SEQUENCE "TerminalPortfolio_portfolioNumber_seq"
    AS BIGINT
    INCREMENT BY 1
    MINVALUE 100000000
    MAXVALUE 999999999
    START WITH 100000000
    CACHE 1;

ALTER TABLE "TerminalPortfolio"
ADD COLUMN "portfolioNumber" VARCHAR(9) NOT NULL DEFAULT lpad(
    nextval('"TerminalPortfolio_portfolioNumber_seq"'::regclass)::text,
    9,
    '0'
);

ALTER SEQUENCE "TerminalPortfolio_portfolioNumber_seq"
OWNED BY "TerminalPortfolio"."portfolioNumber";

CREATE UNIQUE INDEX "TerminalPortfolio_portfolioNumber_key"
ON "TerminalPortfolio"("portfolioNumber");
