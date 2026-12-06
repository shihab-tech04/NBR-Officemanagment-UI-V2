import { useEffect, useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import { StatusBadge } from "../../components/badges/StatusBadge";
import { AppModal } from "../../components/modals/AppModal";
import type { TableRow } from "../modulePageUtils";
import type { OfficeJourneyEvidenceEvent } from "./officeTaxJourneyEvidence";

export type OfficeJourneyEntry = { record: TableRow; occurredAt: string };
type TimelineItem =
  | { kind: "payment"; id: string; occurredAt: string; record: TableRow }
  | { kind: "evidence"; id: string; occurredAt: string; evidence: OfficeJourneyEvidenceEvent };

function firstLine(value: unknown): string {
  const raw = String(value ?? "").trim();
  if (!raw || raw === "—") return "";
  return raw.split("\n")[0]?.trim() ?? "";
}

function flattenMultiline(value: unknown): string {
  const raw = String(value ?? "").trim();
  if (!raw || raw === "—") return "";
  return raw
    .split("\n")
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" · ");
}

function evidenceCategory(evidence: OfficeJourneyEvidenceEvent, bn: boolean): {
  kind: "registration" | "correction";
  label: string;
} {
  if (evidence.id.startsWith("profile:")) {
    return {
      kind: "registration",
      label: bn ? "নিবন্ধন" : "Registration",
    };
  }
  return {
    kind: "correction",
    label: bn ? "সংশোধন" : "Correction",
  };
}

function evidenceReference(evidence: OfficeJourneyEvidenceEvent): string {
  if (evidence.id.startsWith("correction-request:")) {
    return evidence.id.slice("correction-request:".length);
  }
  if (evidence.id.startsWith("correction-decision:")) {
    return evidence.id.slice("correction-decision:".length);
  }
  return "";
}

export function OfficeTaxJourney({
  taxpayerKey,
  entries,
  evidenceEvents = [],
  language,
  onOpen,
  paymentsLoading = false,
  paymentsError = "",
  profileLoading = false,
  profileError = "",
  correctionsLoading = false,
  correctionsError = "",
  correctionsAvailable,
}: {
  taxpayerKey?: string;
  entries: readonly OfficeJourneyEntry[];
  evidenceEvents?: readonly OfficeJourneyEvidenceEvent[];
  language: "en" | "bn";
  onOpen: (row: TableRow) => void;
  paymentsLoading?: boolean;
  paymentsError?: string;
  profileLoading?: boolean;
  profileError?: string;
  correctionsLoading?: boolean;
  correctionsError?: string;
  correctionsAvailable?: boolean;
}) {
  const bn = language === "bn";
  const tr = (en: string, bengali: string) => (bn ? bengali : en);
  const [selectedEvidence, setSelectedEvidence] = useState<OfficeJourneyEvidenceEvent | null>(null);

  useEffect(() => {
    setSelectedEvidence(null);
  }, [taxpayerKey]);

  useEffect(() => {
    if (!selectedEvidence) return;
    const stillPresent = evidenceEvents.some(
      (ev) =>
        ev.id === selectedEvidence.id &&
        ev.occurredAt === selectedEvidence.occurredAt &&
        ev.detailEn === selectedEvidence.detailEn,
    );
    if (!stillPresent) setSelectedEvidence(null);
  }, [evidenceEvents, selectedEvidence]);

  const grouped = useMemo(() => {
    const rows: TimelineItem[] = [
      ...entries.map((entry, idx) => ({
        kind: "payment" as const,
        id: "payment:" + String(entry.record.payment_ref ?? entry.record.key ?? idx),
        occurredAt: entry.occurredAt,
        record: entry.record,
      })),
      ...evidenceEvents.map((evidence) => ({
        kind: "evidence" as const,
        id: evidence.id,
        occurredAt: evidence.occurredAt,
        evidence,
      })),
    ];
    rows.sort((a, b) => {
      const left = Date.parse(a.occurredAt);
      const right = Date.parse(b.occurredAt);
      return (
        (Number.isFinite(right) ? right : -Infinity) -
          (Number.isFinite(left) ? left : -Infinity) ||
        a.id.localeCompare(b.id)
      );
    });
    const groups = new Map<string, TimelineItem[]>();
    for (const item of rows) {
      const time = Date.parse(item.occurredAt);
      // Match the tax journey's rendered Dhaka-local date, not an unrelated UTC year.
      const year = Number.isFinite(time)
        ? new Intl.DateTimeFormat("en", { year: "numeric", timeZone: "Asia/Dhaka" }).format(time)
        : tr("Date unavailable", "তারিখ পাওয়া যায়নি");
      groups.set(year, [...(groups.get(year) ?? []), item]);
    }
    return [...groups.entries()];
  }, [entries, evidenceEvents, bn]);

  const formatDate = (value: string) => {
    const date = new Date(value);
    return Number.isFinite(date.getTime())
      ? new Intl.DateTimeFormat(bn ? "bn-BD" : "en-GB", {
          day: "numeric",
          month: "short",
          year: "numeric",
          timeZone: "Asia/Dhaka",
        }).format(date)
      : tr("Date unavailable", "তারিখ পাওয়া যায়নি");
  };

  const formatDateTime = (value: string) => {
    const date = new Date(value);
    return Number.isFinite(date.getTime())
      ? new Intl.DateTimeFormat(bn ? "bn-BD" : "en-GB", {
          day: "numeric",
          month: "short",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
          hour12: true,
          timeZone: "Asia/Dhaka",
        }).format(date)
      : tr("Date unavailable", "তারিখ পাওয়া যায়নি");
  };

  const sourceReadsComplete =
    !paymentsLoading &&
    !paymentsError &&
    !profileLoading &&
    !profileError &&
    !correctionsLoading &&
    !correctionsError &&
    correctionsAvailable !== false;

  return (
    <section className="card payment-module__card office-journey" data-testid="office-tax-journey">
      <header className="office-journey__header">
        <div>
          <h2 className="office-journey__title">{tr("Tax journey", "কর যাত্রা")}</h2>
          <p className="table-page__desc">
            {tr(
              "Recorded payments, verified registration milestones, and acknowledged correction events ordered newest first by Dhaka date. Select any event to view full details and provenance.",
              "ঢাকা সময় অনুযায়ী সর্বশেষ থেকে পুরোনো ক্রমে নথিভুক্ত পেমেন্ট, যাচাইকৃত নিবন্ধন তারিখ এবং স্বীকৃত সংশোধনের ঘটনা। বিস্তারিত ও উৎস দেখতে যেকোনো ঘটনায় ক্লিক করুন।",
            )}
          </p>
        </div>
        <p className="office-journey__honesty-note" role="note">
          {tr(
            "Financial settlement and tax credits are not verified by payment records alone.",
            "শুধু পেমেন্ট রেকর্ড দিয়ে আর্থিক নিষ্পত্তি বা কর ক্রেডিট যাচাই করা যায় না।",
          )}
        </p>
      </header>

      {paymentsLoading && (
        <p role="status" className="table-page__desc">
          {tr("Loading payment history…", "পেমেন্ট ইতিহাস লোড হচ্ছে…")}
        </p>
      )}
      {paymentsError && (
        <p role="alert" className="table-page__desc">
          {paymentsError}
        </p>
      )}
      {profileLoading && (
        <p role="status" className="table-page__desc">
          {tr("Loading registration milestones…", "নিবন্ধন তথ্য লোড হচ্ছে…")}
        </p>
      )}
      {profileError && (
        <p role="alert" className="table-page__desc">
          {profileError}
        </p>
      )}
      {correctionsLoading && (
        <p role="status" className="table-page__desc">
          {tr("Loading correction history…", "সংশোধন ইতিহাস লোড হচ্ছে…")}
        </p>
      )}
      {correctionsError && (
        <p role="alert" className="table-page__desc">
          {correctionsError}
        </p>
      )}
      {!correctionsLoading && !correctionsError && correctionsAvailable === false && (
        <p role="status" className="table-page__desc">
          {tr(
            "Correction history is unavailable in this Office session.",
            "এই অফিস সেশনে সংশোধন ইতিহাস পাওয়া যাচ্ছে না।",
          )}
        </p>
      )}

      {sourceReadsComplete && entries.length === 0 && evidenceEvents.length === 0 ? (
        <p role="status" className="table-page__desc office-journey__empty">
          {tr(
            "No payment records for this taxpayer; no verified registration or correction events are available.",
            "এই করদাতার কোনো পেমেন্ট রেকর্ড নেই; যাচাইকৃত নিবন্ধন বা সংশোধনের ঘটনাও নেই।",
          )}
        </p>
      ) : (
        <div className="office-journey__years">
          {grouped.map(([year, items]) => (
            <section key={year} aria-label={year} className="office-journey__year-group">
              <div className="office-journey__year-header">
                <h3 className="office-journey__year-heading">{year}</h3>
                <span className="office-journey__year-count">
                  {items.length} {items.length === 1 ? tr("event", "ঘটনা") : tr("events", "ঘটনা")}
                </span>
              </div>
              <ol className="office-journey__list" aria-label={tr("Tax history events", "কর ইতিহাসের ঘটনা")}>
                {items.map((item) => {
                  const evCat = item.kind === "evidence" ? evidenceCategory(item.evidence, bn) : null;
                  const markerTone =
                    item.kind === "payment"
                      ? "office-journey__marker--payment"
                      : evCat?.kind === "registration"
                        ? "office-journey__marker--registration"
                        : "office-journey__marker--correction";

                  return (
                    <li
                      key={item.id}
                      className="office-journey__item"
                      data-event-kind={item.kind}
                      data-evidence-category={evCat?.kind}
                    >
                      <time dateTime={item.occurredAt} className="office-journey__date">
                        {formatDate(item.occurredAt)}
                      </time>
                      <div className="office-journey__track">
                        <span aria-hidden="true" className={`office-journey__marker ${markerTone}`} />
                        {item.kind === "payment" ? (
                          (() => {
                            const record = item.record;
                            const parentId = String(record.payment_ref ?? record.key ?? "—");
                            const receiptRef = firstLine(record.acs_reference);
                            const displayRef = receiptRef || parentId;
                            const headTitle = firstLine(record.payment_head);
                            const taxCategory = firstLine(record.payment_type);
                            const eventTitle = headTitle || taxCategory || tr("Payment", "পেমেন্ট");
                            const amount = String(record.amount ?? "—");
                            const ay = firstLine(record.assessment_year) || "—";
                            const statusText = String(
                              record.status ?? record.financial_receipt_status ?? "—",
                            );
                            const facilitatedBy = flattenMultiline(record.facilitated_by);
                            const facilitatedFor = flattenMultiline(record.facilitated_for);
                            const payerFallback = firstLine(record.payer_name);
                            const taxpayerFallback = firstLine(record.taxpayer_name);

                            return (
                              <button
                                type="button"
                                className="office-journey__card"
                                data-payment-ref={parentId}
                                onClick={() => onOpen(record)}
                                aria-label={tr("View payment details ", "পেমেন্টের বিস্তারিত দেখুন ") + displayRef}
                              >
                                <div className="office-journey__card-top">
                                  <div className="office-journey__card-heading">
                                    <span className="office-journey__event-title">{eventTitle}</span>
                                    <div className="office-journey__badges">
                                      <StatusBadge value={statusText} />
                                      {taxCategory && taxCategory !== eventTitle && (
                                        <span className="office-journey__category-chip">{taxCategory}</span>
                                      )}
                                      {ay !== "—" && (
                                        <span className="office-journey__meta-chip">
                                          {tr("AY ", "করবর্ষ ")}
                                          {ay}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                  <div className="office-journey__card-right">
                                    <span className="office-journey__amount">{amount}</span>
                                    <ChevronRight size={15} className="office-journey__chevron" aria-hidden="true" />
                                  </div>
                                </div>

                                {(facilitatedBy || facilitatedFor || payerFallback || taxpayerFallback) && (
                                  <p className="office-journey__parties">
                                    {facilitatedBy || facilitatedFor ? (
                                      <>
                                        {facilitatedBy && (
                                          <span>
                                            {tr("Facilitated by: ", "প্রদানকারী: ")}
                                            {facilitatedBy}
                                          </span>
                                        )}
                                        {facilitatedBy && facilitatedFor && " · "}
                                        {facilitatedFor && (
                                          <span>
                                            {tr("For: ", "যার জন্য: ")}
                                            {facilitatedFor}
                                          </span>
                                        )}
                                      </>
                                    ) : (
                                      <>
                                        {tr("Recorded payer: ", "নথিভুক্ত পরিশোধকারী: ")}
                                        {payerFallback || "—"} · {tr("paid for ", "যার জন্য পরিশোধ: ")}
                                        {taxpayerFallback || "—"}
                                      </>
                                    )}
                                  </p>
                                )}

                                <div className="office-journey__card-footer">
                                  <span className="office-journey__ref">
                                    {tr("Ref: ", "রেফ: ")}
                                    {displayRef}
                                  </span>
                                  <span className="office-journey__credit-note">
                                    {tr("Tax credit not verified", "কর ক্রেডিট যাচাই হয়নি")}
                                  </span>
                                </div>
                              </button>
                            );
                          })()
                        ) : (
                          (() => {
                            const ev = item.evidence;
                            const ref = evidenceReference(ev);
                            return (
                              <button
                                type="button"
                                className="office-journey__card office-journey__card--evidence"
                                onClick={() => setSelectedEvidence(ev)}
                                aria-label={
                                  tr("View event details: ", "ঘটনার বিস্তারিত দেখুন: ") +
                                  (bn ? ev.titleBn : ev.titleEn)
                                }
                              >
                                <div className="office-journey__card-top">
                                  <div className="office-journey__card-heading">
                                    <span className="office-journey__event-title">
                                      {bn ? ev.titleBn : ev.titleEn}
                                    </span>
                                    <div className="office-journey__badges">
                                      {evCat && (
                                        <span className="office-journey__category-chip">
                                          {evCat.label}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                  <div className="office-journey__card-right">
                                    <span className="office-journey__details-cue">
                                      {tr("Details", "বিস্তারিত")}
                                    </span>
                                    <ChevronRight size={15} className="office-journey__chevron" aria-hidden="true" />
                                  </div>
                                </div>
                                <p className="office-journey__detail">
                                  {bn ? ev.detailBn : ev.detailEn}
                                </p>
                                {ref && (
                                  <div className="office-journey__card-footer">
                                    <span className="office-journey__ref">
                                      {tr("Event ref: ", "ঘটনা রেফ: ")}
                                      {ref}
                                    </span>
                                  </div>
                                )}
                              </button>
                            );
                          })()
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </div>
      )}

      <AppModal
        open={selectedEvidence !== null}
        onClose={() => setSelectedEvidence(null)}
        title={
          selectedEvidence
            ? bn
              ? selectedEvidence.titleBn
              : selectedEvidence.titleEn
            : tr("Event details", "ঘটনার বিস্তারিত")
        }
        size="md"
      >
        {selectedEvidence && (
          <dl className="office-journey__modal-dl" data-testid="office-journey-evidence-modal">
            <div className="office-journey__modal-row">
              <dt>{tr("Category", "ধরন")}</dt>
              <dd>{evidenceCategory(selectedEvidence, bn).label}</dd>
            </div>
            <div className="office-journey__modal-row">
              <dt>{tr("Event date (Asia/Dhaka)", "ঘটনার তারিখ (ঢাকা)")}</dt>
              <dd>{formatDateTime(selectedEvidence.occurredAt)}</dd>
            </div>
            <div className="office-journey__modal-row">
              <dt>{tr("Event details", "ঘটনার বিবরণ")}</dt>
              <dd>{bn ? selectedEvidence.detailBn : selectedEvidence.detailEn}</dd>
            </div>
            <div className="office-journey__modal-row">
              <dt>{tr("Source & provenance", "উৎস ও প্রমাণ")}</dt>
              <dd>{bn ? selectedEvidence.provenanceBn : selectedEvidence.provenanceEn}</dd>
            </div>
            <div className="office-journey__modal-row">
              <dt>{tr("Event identifier", "ঘটনার পরিচিতি")}</dt>
              <dd>{selectedEvidence.id}</dd>
            </div>
          </dl>
        )}
      </AppModal>
    </section>
  );
}
