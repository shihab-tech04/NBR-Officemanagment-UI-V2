import type { OfficeCorrectionDecisionEvent, CorrectionReviewAction } from "./correctionReviewApi";
import type { LinkedTaxpayerCorrection } from "./officeTaxpayerCorrections";
import type { TaxpayerRegistrationProfile } from "./officeTaxpayerRegistrationProfiles";

export type OfficeJourneyEvidenceEvent = {
  id: string;
  occurredAt: string;
  titleEn: string;
  titleBn: string;
  detailEn: string;
  detailBn: string;
  provenanceEn: string;
  provenanceBn: string;
};

/** Date-only registration fields and offset-aware SQL timestamps only.
 * Date.parse alone silently normalizes impossible dates (e.g. February 30)
 * and accepts ambiguous numeric strings, which must never become Admin events.
 */
const eventTime = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  // The canonical reviewed e-TIN source also stores dates as "19 Jan 2026".
  // Normalize ONLY this known exact display format; never use Date.parse
  // heuristics for arbitrary labels such as "1" or "tomorrow".
  const certificateDate = /^(\d{1,2}) (Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?) (\d{4})$/i.exec(value);
  const monthNames = ["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"];
  const monthIndex = certificateDate ? monthNames.indexOf(certificateDate[2].slice(0, 3).toLowerCase()) : -1;
  const normalized = certificateDate && monthIndex >= 0
    ? certificateDate[3] + "-" + String(monthIndex + 1).padStart(2, "0") + "-" +
      certificateDate[1].padStart(2, "0")
    : value;
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,6})?(Z|[+-]\d{2}:\d{2}))?$/.exec(normalized);
  if (!match) return null;
  const [, year, month, day, hour, minute, second, zone] = match;
  const y = Number(year), m = Number(month), d = Number(day);
  if (y < 100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 ||
      date.getUTCDate() !== d) return null;
  if (hour !== undefined && (
    Number(hour) > 23 || Number(minute) > 59 || Number(second) > 59 ||
    (zone !== "Z" && (
      Number(zone.slice(1, 3)) > 14 || Number(zone.slice(4, 6)) > 59 ||
      (Number(zone.slice(1, 3)) === 14 && Number(zone.slice(4, 6)) !== 0)
    ))
  )) return null;
  const time = Date.parse(normalized);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
};

/** Only canonical, non-synthetic Taxpayer SQL dates enter the Office timeline. */
export function registrationHistoryEvents(
  profile: TaxpayerRegistrationProfile | null | undefined,
): OfficeJourneyEvidenceEvent[] {
  if (!profile || !["NBR_TIN", "REVIEWED_CERTIFICATE"].includes(profile.profile.source)) return [];
  const source = profile.profile.source;
  const provenanceEn = "Original Taxpayer SQL profile · source " + source +
    " · revision " + profile.revision + " · TIN " + profile.tin;
  const provenanceBn = "মূল করদাতা SQL প্রোফাইল · উৎস " + source +
    " · সংস্করণ " + profile.revision + " · TIN " + profile.tin;
  const candidates = [
    {
      key: "registration",
      value: profile.profile.registeredOn,
      titleEn: "TIN registration date recorded",
      titleBn: "টিআইএন নিবন্ধনের তারিখ নথিভুক্ত",
      detailEn: "Date held by the verified taxpayer registration profile.",
      detailBn: "যাচাইকৃত করদাতা নিবন্ধন প্রোফাইলে থাকা তারিখ।",
    },
    {
      key: "certificate-issue",
      value: profile.profile.certificateIssuedOn,
      titleEn: "TIN certificate issue date recorded",
      titleBn: "টিআইএন সনদ ইস্যুর তারিখ নথিভুক্ত",
      detailEn: "Issue date held by the verified taxpayer registration profile.",
      detailBn: "যাচাইকৃত করদাতা নিবন্ধন প্রোফাইলে থাকা ইস্যুর তারিখ।",
    },
  ];
  return candidates.flatMap((candidate) => {
    const occurredAt = eventTime(candidate.value);
    return occurredAt ? [{
      id: "profile:" + profile.tin + ":" + profile.revision + ":" + candidate.key,
      occurredAt,
      titleEn: candidate.titleEn,
      titleBn: candidate.titleBn,
      detailEn: candidate.detailEn,
      detailBn: candidate.detailBn,
      provenanceEn,
      provenanceBn,
    }] : [];
  });
}

const actionLabels: Record<CorrectionReviewAction, readonly [string, string]> = {
  APPROVE: ["Correction approved", "সংশোধন অনুমোদিত"],
  MAKER_ACKNOWLEDGE: ["Maker acknowledged", "মেকার স্বীকৃতি দিয়েছেন"],
  REVIEWER_VERIFY: ["Reviewer verified", "রিভিউয়ার যাচাই করেছেন"],
  APPROVER_CLOSE: ["Approver closed", "অনুমোদনকারী বন্ধ করেছেন"],
  REJECT: ["Correction rejected", "সংশোধন আবেদন প্রত্যাখ্যাত"],
};
const roleLabels: Record<OfficeCorrectionDecisionEvent["role"], readonly [string, string]> = {
  SUPER_ADMIN: ["Super Admin", "সুপার অ্যাডমিন"],
  MAKER: ["Maker", "মেকার"],
  REVIEWER: ["Reviewer", "রিভিউয়ার"],
  APPROVER: ["Approver", "অনুমোদনকারী"],
};

/** Cases are already matched to exact immutable payment parents and allocated TIN/AY. */
export function correctionHistoryEvents(
  corrections: readonly LinkedTaxpayerCorrection[],
): OfficeJourneyEvidenceEvent[] {
  const events: OfficeJourneyEvidenceEvent[] = [];
  const seen = new Set<string>();
  for (const linked of corrections) {
    const inquiry = linked.inquiry;
    const requestId = inquiry.requestId;
    const parentId = linked.payment.id;
    if (!requestId || !parentId) continue;
    const caseSourceEn = "Taxpayer SQL source event " + inquiry.sourceEventId +
      " (" + inquiry.sourceEventType + ") · Office SQL correction case " + requestId +
      " · immutable Taxpayer SQL payment parent " + parentId;
    const caseSourceBn = "করদাতা SQL উৎস ঘটনা " + inquiry.sourceEventId +
      " (" + inquiry.sourceEventType + ") · অফিস SQL সংশোধন কেস " + requestId +
      " · অপরিবর্তনীয় করদাতা SQL পেমেন্ট প্যারেন্ট " + parentId;
    const requestedChange = inquiry.changeKind
      ? " · submitted request values (not verified as a completed change): " + inquiry.changeKind +
        " · old " + (inquiry.oldValue ?? "—") + " → new " + (inquiry.newValue ?? "—")
      : "";
    const requestedChangeBn = inquiry.changeKind
      ? " · জমা দেওয়া অনুরোধের মান (সম্পন্ন পরিবর্তন হিসেবে যাচাইকৃত নয়): " + inquiry.changeKind +
        " · পুরোনো " + (inquiry.oldValue ?? "—") + " → নতুন " + (inquiry.newValue ?? "—")
      : "";
    const createdAt = eventTime(inquiry.createdAt);
    const requestEventId = "correction-request:" + requestId;
    if (createdAt && !seen.has(requestEventId)) {
      seen.add(requestEventId);
      events.push({
        id: requestEventId,
        occurredAt: createdAt,
        titleEn: "Correction request recorded",
        titleBn: "সংশোধনের আবেদন নথিভুক্ত",
        detailEn: "Original payment remains unchanged; case " + requestId + "." + requestedChange,
        detailBn: "মূল পেমেন্ট অপরিবর্তিত; কেস " + requestId + "।" + requestedChangeBn,
        provenanceEn: caseSourceEn,
        provenanceBn: caseSourceBn,
      });
    }
    for (const decision of inquiry.decisionHistory ?? []) {
      if (decision.deliveryState !== "ACKNOWLEDGED") continue;
      const occurredAt = eventTime(decision.occurredAt);
      const eventId = "correction-decision:" + decision.messageId;
      if (!occurredAt || seen.has(eventId)) continue;
      const action = actionLabels[decision.action] ?? ["Decision recorded", "সিদ্ধান্ত নথিভুক্ত"];
      const role = roleLabels[decision.role] ?? ["Not recorded", "নথিভুক্ত নয়"];
      // Decisions are already ACKNOWLEDGED by the Office-to-Taxpayer
      // command bridge. Attribute only stored officer evidence; a legacy
      // row without actor/reason must never invent one.
      const officerEn = decision.officerUid ? " · officer " + decision.officerUid : "";
      const officerBn = decision.officerUid ? " · কর্মকর্তা " + decision.officerUid : "";
      const reasonEn = decision.reason ? " · recorded reason: " + decision.reason : "";
      const reasonBn = decision.reason ? " · নথিভুক্ত কারণ: " + decision.reason : "";
      seen.add(eventId);
      events.push({
        id: eventId,
        occurredAt,
        titleEn: "Office correction decision acknowledged",
        titleBn: "অফিস সংশোধন সিদ্ধান্ত স্বীকৃত",
        detailEn: action[0] + " · role " + role[0] + officerEn + reasonEn +
          " · case " + requestId + (decision.action === "APPROVE" ? " · original payment reference retained" : " · no change to the original payment"),
        detailBn: action[1] + " · ভূমিকা " + role[1] + officerBn + reasonBn +
          " · কেস " + requestId + (decision.action === "APPROVE" ? " · মূল পেমেন্ট রেফারেন্স সংরক্ষিত" : " · মূল পেমেন্ট অপরিবর্তিত"),
        provenanceEn: "Taxpayer SQL source event " + inquiry.sourceEventId +
          " (" + inquiry.sourceEventType + ") · Office SQL correction case " + requestId +
          " · Office SQL acknowledged outbox message " + decision.messageId +
          " · immutable Taxpayer SQL payment parent " + parentId,
        provenanceBn: "করদাতা SQL উৎস ঘটনা " + inquiry.sourceEventId +
          " (" + inquiry.sourceEventType + ") · অফিস SQL সংশোধন কেস " + requestId +
          " · অফিস SQL স্বীকৃত outbox বার্তা " + decision.messageId +
          " · অপরিবর্তনীয় করদাতা SQL পেমেন্ট প্যারেন্ট " + parentId,
      });
    }
  }
  return events.sort((a, b) =>
    Date.parse(b.occurredAt) - Date.parse(a.occurredAt) || a.id.localeCompare(b.id));
}
