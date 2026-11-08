import { createFileRoute, Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { BrandMark } from "@/components/branding/brand-mark";

const AGREEMENT_TEXT = String.raw`This agreement explains how Redmont Market Access LLC (RMA) provides customer-directed access to eligible listed investments. It covers orders, pooled holdings, fees, withdrawals, risks and privacy. Read it before accepting.

1. The service
RMA lets you submit market and limit orders for investments that RMA makes available. RMA follows your order instruction; it does not promise that an order will be accepted, filled or completed at a particular time.

RMA currently supports stocks and bonds only. All other products are excluded.

RMA does not give you personal investment advice or choose investments for you. You decide whether to buy, hold or sell and must do your own research. This includes checking TSE’s official Discord channels at https://discord.gg/9DqZDPejMk and relevant issuer channels for investment prospectuses and financial or operational updates, and checking TSE corporate updates and notices TSE sends its customers that may affect the service or investments. RMA does not monitor those channels for you or send investment alerts. Posts may be delayed, changed or missed, so verify important information at its source. The 2.5% service fee is the price for using RMA’s order service.

2. RMA and TSE
Redmont Market Access LLC holds an active Class C Investment Firm license under Redmont law. RMA’s current license number is [COMPLETE: insert the current Class C license number]. RMA will operate within the license terms and conditions. RMA is not a bank or deposit taker, and is not affiliated with TSE.

TSE’s Terms of Service and Privacy Policy remain TSE’s documents. The version dated February 11, 2026, is available in TSE’s official Discord at https://discord.gg/9DqZDPejMk. It is incorporated only for TSE platform rules that apply to eligible products, orders, market data, account security and prohibited conduct. TSE’s privacy policy covers TSE’s own data handling; section 9 explains RMA’s. TSE’s terms do not make you a direct TSE account holder or make TSE a party to this agreement.

RMA will show market information only when the applicable TSE terms or another permission allow it. Prices and notices may be delayed or incomplete. RMA does not claim rights to TSE software, marks or data beyond the permission TSE gives.

3. Your account and instructions
RMA identifies your account using your Minecraft username and UUID and your linked Discord identifier. Follow the order and support instructions posted in the official RMA channels. Do not send an order, password or account code to an unverified direct message.

You are responsible for protecting your Minecraft and Discord accounts. RMA will not ask you for a platform password or one-time security code. If you suspect someone used your account, open a private support ticket promptly.

To use the service, you must have at least six hours of total DemocracyCraft playtime and hold a valid Redmont passport.

4. Pooled holdings and your RMA record
TSE holds the portfolio in one pooled account controlled by RMA. Under this agreement, you have an indirect beneficial interest in the cash or investments RMA allocates to you in its customer ledger. That ledger is RMA’s record, not a separate TSE account or a TSE register in your name. TSE may recognize only the holder shown in its own records.

The pooled account can be delayed, restricted or affected by a provider failure, record mismatch or shortfall. This can delay access to your allocation and may affect recovery. RMA will review a reported mismatch and correct its records when the supporting information shows an error.

RMA will use customer value only for your directed trades, settlement, disclosed service charges and withdrawals, and will maintain the customer records and fund safeguards required by law. RMA will not use customer value for its own expenses, debts or personal use. These terms do not waive any customer-property or client-fund right provided by law.

Funding instructions are available only through verified RMA channels. Value is pending until RMA confirms it is received and available in your account. A transfer can be delayed, reversed or unavailable before confirmation.

5. Orders and execution
A market order asks to buy or sell at the best price available when the order reaches the market. The final price can differ from the displayed price. A limit order sets the worst price you will accept; it may not fill at all.

An order may be partially filled, delayed, rejected, halted or cancelled by TSE or another provider. A cancellation request may arrive after some or all of the order has executed. You pay the RMA fee only on the amount that actually executes.

RMA will process authenticated orders under its service procedures, subject to this agreement, TSE rules and mandatory law. Section 13 explains the limits on RMA’s liability.

6. Fees
For stock and bond trades, RMA charges 2.5% of the trade’s gross value on both buys and sells, rounded to the nearest cent. For example, a DC$8,296.09 trade produces a raw fee of DC$207.40225, so the fee is DC$207.40. RMA charges no other fees under these Terms.

For a partially filled order, RMA calculates the fee on the cumulative filled value, rounds that fee to the nearest cent, and charges only the difference from fees already recorded for that order. This avoids rounding each partial fill separately. RMA will give advance notice of any material fee change and obtain renewed acceptance where required by law.

7. Funding and withdrawals
Use only current funding instructions shown on the RMA website or in the official Discord server. Do not rely on an old post or a link sent by an unverified account. RMA will tell you when a payment is credited and available for trading.

You may request a withdrawal of settled cash that is available and not committed to an order, fee or lawful hold. Submit the request through the withdrawal modal at the top of https://www.redmontmarketaccess.com/terminal. RMA may verify the request, your account and the destination before processing it. A securities transfer is available only if the service and TSE support it.

RMA processes each withdrawal request individually after verification; withdrawals are not automatic. RMA usually processes requests within 24 hours and targets completion within 48 hours. This is a target, not a guarantee. Processing may take longer if TSE processing is delayed or DemocracyCraft is unavailable and RMA cannot complete the in-game payment. RMA will provide a status update when a material delay occurs and process the request when the relevant service is available. This paragraph does not remove any withdrawal right or deadline imposed by law.

8. Investment and service risks
Investments can lose some or all of their value. Issuers can fail to pay, change a security, stop trading or be delisted. Market orders may fill at a worse price than expected. Limit orders may never fill.

TSE, Discord, Minecraft, a data provider or another service may be unavailable, may change its rules, or may delay or reject an instruction. Customer value may be inaccessible while a transfer or account issue is investigated. RMA does not promise that an RMA balance or your indirect interest is covered by a government deposit guarantee or other protected-account scheme. Whether any statutory protection applies depends on the actual account and law.

RMA does not promise to reimburse investment losses or losses caused solely by a third party. This does not excuse RMA from returning customer value when required, following client-fund safeguards, correcting its own errors, or paying for its own breach or misconduct where law requires.

9. Your information and privacy
This Privacy Notice is the part of the agreement that tells you what information RMA collects and how RMA uses it. RMA collects your Minecraft username and UUID, linked Discord identifier, order instructions, account allocations, balances, transaction and transfer references, withdrawal requests, support messages and security events. RMA uses them to run your account, route and record orders, reconcile allocations, process withdrawals, prevent misuse, answer support requests and meet legal duties.

RMA stores account, order and allocation records in access-restricted company records. Discord stores support-ticket messages under Discord’s own rules. RMA shares only what is needed with TSE and Discord to run the service, and with public authorities when law requires or permits it. RMA currently uses no additional data providers. RMA retains account, order, allocation, transfer, withdrawal, support and security records indefinitely by default. You may request deletion of information no longer needed for its stated purpose; the Privacy Act and legal retention or preservation duties may limit deletion. RMA may preserve records for compliance, accounting, security, disputes or investigations.

You may ask RMA to provide or correct your information, complain about its handling, or request deletion as described above. If RMA relies on your consent for a particular use, you may withdraw it, subject to legal or contractual limits. RMA will not require real-life personal information to use this service.

10. Support and service updates
For account support, privacy requests and complaints, join the official RMA Discord server at https://discord.gg/8pbcwDqbt4 and open a private ticket in #support. Do not post balances, order details or personal identifiers in a public channel.

RMA makes the current Terms of Service, including the Privacy Notice in section 9, available at https://www.redmontmarketaccess.com/terms. RMA posts service announcements and update notices in the official Discord server.

RMA may update these Terms, including the Privacy Notice. RMA will post the full updated document, a short summary and its effective date on the RMA website, and announce the update in the official Discord server at least 7 calendar days before it takes effect. Unless law requires a fresh click, if you continue using RMA after the effective date, that use means you accept the updated version. If you do not agree, stop using the service by that date and submit a withdrawal request through the RMA website or an account-closure request through a private support ticket. This does not cancel fees or duties already incurred, or change the rules for completed transactions. RMA will obtain separate consent before starting a new use of personal information when the Privacy Act requires it.

11. Account holds and ending the service
RMA may freeze, suspend or restrict your account, orders, withdrawals, website access or any part of the service at any time, for any reason or no stated reason, with or without advance notice, to the extent the law permits. RMA may keep a restriction in place until it decides to lift it. RMA may explain the reason and review the restriction if and when it considers appropriate. This discretion remains subject to duties that cannot be waived by contract.

You may close your account through a private RMA support ticket. RMA may end or pause the service after a material breach or legal restriction. RMA will give notice where practical and will provide a way to request any available balance or supported transfer, subject to orders, settlement, TSE limits and law.

An event outside a party’s reasonable control may temporarily prevent performance. The affected party must notify the other and take reasonable steps to reduce the delay. This does not excuse bankruptcy, negligence, avoidable risk or mismanagement, and does not cancel any customer-fund duty.

12. RMA materials and fair use
RMA keeps its rights in its own name, logo, software and original written materials. Your account gives you permission to use the service while your account is active; it does not transfer RMA’s intellectual property to you. Do not copy, sell, scrape, reverse engineer or bypass security for RMA materials or systems, except where applicable law gives you a right that cannot be limited. This section does not claim ownership of TSE materials or your own content.

13. Liability and customer responsibility
To the fullest extent Redmont law permits, RMA excludes all liability for any loss or damage arising from or connected with the service, whether direct, indirect, special, incidental or consequential. This includes investment or market losses, lost profits or opportunities, service interruptions, inaccurate or delayed data, orders that are delayed, rejected or not filled, third-party acts, and account restrictions or freezes imposed under section 11.

This is the broadest exclusion RMA can claim under the law. It does not waive a customer-property right, client-fund safeguard, privacy right, or any liability or remedy that Redmont law does not allow RMA to exclude. It does not stop a customer from bringing a good-faith complaint or court claim.

You must cover RMA’s reasonable costs from a third-party claim only to the extent the claim was caused by your fraud, intentional unlawful conduct or deliberate misuse of the service. You do not cover a claim caused by RMA’s breach, negligence or misconduct.

14. Disputes and governing law
You and RMA may first try to resolve a complaint through the official support ticket system. This is optional and does not delay a court claim beyond any time allowed by law. This agreement does not require binding arbitration or give up access to a Redmont court.

The laws of the Commonwealth of Redmont govern this agreement. Redmont courts may hear disputes, subject to mandatory jurisdiction rules.

Good faith and severability. RMA and the customer must act in good faith. If a court finds one term invalid or unenforceable, that term is severed and the remaining terms continue to apply to the extent the law allows.

15. Accepting at signup
At signup, RMA shows this document for acceptance. Clicking “Accept” agrees to the displayed version and fees. RMA records the version, your Minecraft username and UUID, linked Discord ID, and acceptance time. Continued use after a properly announced section 10 update takes effect means acceptance unless law requires a new click.`;

const agreementBlocks = AGREEMENT_TEXT.trim().split(/\n(?=\d{1,2}\. [^\n]+\n)/);
const introduction = agreementBlocks[0] ?? "";
const agreementSections = agreementBlocks.slice(1).map((block, index) => {
  const newlineIndex = block.indexOf("\n");
  const heading = block.slice(0, newlineIndex).trim();
  const paragraphs = block
    .slice(newlineIndex + 1)
    .trim()
    .split(/\n\s*\n/);

  return { id: `section-${index + 1}`, heading, paragraphs };
});

function renderLinkedText(text: string): ReactNode[] {
  const matches = [...text.matchAll(/https:\/\/[^\s]+/g)];
  if (matches.length === 0) return [text];

  const parts: ReactNode[] = [];
  let cursor = 0;

  for (const [index, match] of matches.entries()) {
    const matchText = match[0];
    const start = match.index ?? cursor;
    let url = matchText;
    let trailingPunctuation = "";
    while (/[.,;:!?)]/.test(url.slice(-1))) {
      const lastCharacter = url.slice(-1);
      trailingPunctuation = lastCharacter + trailingPunctuation;
      url = url.slice(0, -1);
    }

    parts.push(text.slice(cursor, start));
    parts.push(
      <a
        key={`agreement-link-${index}`}
        href={url}
        target="_blank"
        rel="noreferrer"
        className="text-[var(--terminal-green)] underline decoration-current/50 underline-offset-4 transition-opacity hover:opacity-75"
      >
        {url}
      </a>,
    );
    if (trailingPunctuation) parts.push(trailingPunctuation);
    cursor = start + matchText.length;
  }

  parts.push(text.slice(cursor));
  return parts;
}

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: "Terms of Service and Privacy Notice — Redmont Market Access" },
      {
        name: "description",
        content: "Redmont Market Access LLC Terms of Service and Privacy Notice.",
      },
    ],
  }),
  component: TermsPage,
});

function TermsPage() {
  return (
    <div className="terminal-shell min-h-dvh">
      <div className="mx-auto flex min-h-dvh w-full max-w-[1400px] flex-col px-5 sm:px-8">
        <header className="flex h-16 shrink-0 items-center">
          <Link
            to="/"
            className="inline-flex items-center gap-3 rounded-md text-[16px] font-semibold tracking-tight text-[var(--terminal-text)] sm:text-[18px]"
            aria-label="Redmont Market Access home"
          >
            <BrandMark size="large" className="size-9 sm:size-10" />
            <span>Redmont Market Access</span>
          </Link>
        </header>

        <main className="mx-auto w-full max-w-[960px] flex-1 pb-16 pt-10 sm:pt-14">
          <header className="border-b border-[var(--terminal-border)] pb-7 sm:pb-9">
            <p className="text-[11px] uppercase tracking-[0.18em] text-[var(--terminal-muted)]">
              Redmont Market Access
            </p>
            <h1 className="mt-3 text-[30px] font-medium leading-tight tracking-tight text-[var(--terminal-text)] sm:text-[42px]">
              Redmont Market Access LLC Terms of Service and Privacy Notice
            </h1>
            <div className="mt-5 space-y-1 text-[13px] leading-6 text-[var(--terminal-muted)]">
              <p>Effective Date: November 7th, 2026</p>
              <p>If this agreement conflicts with mandatory Redmont law, the law controls.</p>
            </div>
          </header>

          <article className="pt-7 text-[15px] leading-7 text-[var(--terminal-text)] sm:pt-9">
            <p className="mb-8 text-[16px] leading-7 text-[var(--terminal-muted)]">
              {renderLinkedText(introduction)}
            </p>

            {agreementSections.map((section) => (
              <section
                key={section.id}
                id={section.id}
                className="border-b border-[var(--terminal-border)] py-7 last:border-b-0 sm:py-8"
              >
                <h2 className="mb-4 text-[20px] font-medium leading-snug tracking-tight text-[var(--terminal-text)] sm:text-[22px]">
                  {section.heading}
                </h2>
                <div className="space-y-4 text-[15px] leading-7 text-[var(--terminal-muted)]">
                  {section.paragraphs.map((paragraph, paragraphIndex) => (
                    <p key={`${section.id}-paragraph-${paragraphIndex}`}>
                      {renderLinkedText(paragraph)}
                    </p>
                  ))}
                </div>
              </section>
            ))}
          </article>
        </main>
      </div>
    </div>
  );
}
