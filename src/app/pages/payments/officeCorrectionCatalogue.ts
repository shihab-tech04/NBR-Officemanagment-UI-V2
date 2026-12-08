import { OVERVIEW_SOURCE_HEADS, type OverviewSourceHead } from './officeOverviewSourceHeads';

/**
 * Canonical assessment year options matching Taxpayer V1 CorrectionRequests.tsx
 * (2025-2026 through 2021-2022, intentionally omitting 2026-2027).
 * Do not add Office-only assessment years without shared contract approval.
 */
export const CORRECTION_ASSESSMENT_YEARS = [
  '2025-2026',
  '2024-2025',
  '2023-2024',
  '2022-2023',
  '2021-2022',
] as const;

export type CorrectionAssessmentYear = (typeof CORRECTION_ASSESSMENT_YEARS)[number];

/** Maximum characters for Proposed circle (matches existing connected SQL limit). */
export const CORRECTION_CIRCLE_MAX_LENGTH = 120;

/** Trimmed character bounds for Reason for correction (matches shared SQL validation). */
export const CORRECTION_REASON_MIN_LENGTH = 10;
export const CORRECTION_REASON_MAX_LENGTH = 1000;

/**
 * Explicit BLOCKED head codes excluded from proposed payment head dropdown.
 * Note: This workspace baseline contains OVERVIEW_SOURCE_HEADS (v11SourceHeads.ts, 170 entries)
 * and does not include PR #309's 135-entry previewCorrections.ts subset. Blocked codes
 * from the shared catalogue are kept in this explicit set so #309 reconciliation is lossless.
 * Never claim legal validation of this simulation catalogue.
 */
export const BLOCKED_CORRECTION_HEAD_CODES: ReadonlySet<string> = new Set<string>([]);

export type CorrectionPaymentHeadOption = Readonly<{
  id: number;
  code: string;
  nameEn: string;
  nameBn: string | null;
  blocked: boolean;
}>;

/**
 * Read-only payment head catalogue derived strictly from the verified in-workspace
 * Taxpayer V1 source head list, preserving source ordering and code/EN-BN labels.
 */
export const CORRECTION_PAYMENT_HEAD_CATALOGUE: readonly CorrectionPaymentHeadOption[] =
  OVERVIEW_SOURCE_HEADS.map((head: OverviewSourceHead) => ({
    id: head.id,
    code: head.codeEn,
    nameEn: head.en,
    nameBn: head.bn,
    blocked: BLOCKED_CORRECTION_HEAD_CODES.has(head.codeEn),
  }));

export const SELECTABLE_CORRECTION_PAYMENT_HEADS: readonly CorrectionPaymentHeadOption[] =
  CORRECTION_PAYMENT_HEAD_CATALOGUE.filter(entry => !entry.blocked);

const headByCode = new Map<string, CorrectionPaymentHeadOption>(
  CORRECTION_PAYMENT_HEAD_CATALOGUE.map(entry => [entry.code.toLowerCase(), entry]),
);

const headById = new Map<number, CorrectionPaymentHeadOption>(
  CORRECTION_PAYMENT_HEAD_CATALOGUE.map(entry => [entry.id, entry]),
);

export function findCorrectionPaymentHead(params: {
  code?: string | null;
  headId?: number | null;
}): CorrectionPaymentHeadOption | null {
  const cleanCode = typeof params.code === 'string' ? params.code.trim() : '';
  if (cleanCode) {
    const byCode = headByCode.get(cleanCode.toLowerCase());
    if (byCode) return byCode;
  }
  if (typeof params.headId === 'number' && Number.isSafeInteger(params.headId) && params.headId > 0) {
    const byId = headById.get(params.headId);
    if (byId && (!cleanCode || byId.code.toLowerCase() === cleanCode.toLowerCase())) {
      return byId;
    }
  }
  return null;
}

export function formatCorrectionPaymentHeadOption(
  option: CorrectionPaymentHeadOption,
  language: 'en' | 'bn',
): string {
  const name = language === 'bn' ? (option.nameBn || option.nameEn) : option.nameEn;
  return `${option.code} · ${name}`;
}

/**
 * Display label for read-only Current payment head.
 * Shows source code with verified catalogue name where available, while preserving
 * actual legacy codes and recorded names verbatim when not in the catalogue.
 */
export function formatCurrentPaymentHeadDisplay(params: {
  code?: string | null;
  name?: string | null;
  headId?: number | null;
  language: 'en' | 'bn';
}): string | null {
  const cleanCode = typeof params.code === 'string' ? params.code.trim() : '';
  const cleanName = typeof params.name === 'string' ? params.name.trim() : '';
  const matched = findCorrectionPaymentHead({ code: cleanCode, headId: params.headId });
  if (matched) {
    // Preserve actual legacy code casing if provided, paired with verified catalogue name.
    const displayCode = cleanCode || matched.code;
    const displayName = params.language === 'bn' ? (matched.nameBn || matched.nameEn) : matched.nameEn;
    return `${displayCode} · ${displayName}`;
  }
  if (cleanCode && cleanName && cleanCode !== cleanName) {
    return `${cleanCode} · ${cleanName}`;
  }
  if (cleanCode) return cleanCode;
  if (cleanName) return cleanName;
  return null;
}

/**
 * Normalize assessment year strictly for equality/no-op comparison.
 * NEVER use this output to overwrite immutable source values in display or storage.
 * Examples:
 * - "2025-26", "2025–26", "2025-2026", "2025–2026" -> "2025-2026"
 */
export function normalizeAssessmentYearForComparison(value: string | null | undefined): string {
  if (typeof value !== 'string') return '';
  const cleaned = value.trim().replace(/[–—]/g, '-').replace(/\s+/g, '');
  if (!cleaned) return '';
  const fullMatch = /^(\d{4})-(\d{4})$/.exec(cleaned);
  if (fullMatch) return `${fullMatch[1]}-${fullMatch[2]}`;
  const shortMatch = /^(\d{2})(\d{2})-(\d{2})$/.exec(cleaned);
  if (shortMatch) {
    const startYear = Number(`${shortMatch[1]}${shortMatch[2]}`);
    const endTwo = Number(shortMatch[3]);
    const century = Number(shortMatch[1]) * 100;
    const endYear = endTwo < Number(shortMatch[2]) ? century + 100 + endTwo : century + endTwo;
    return `${startYear}-${endYear}`;
  }
  return cleaned;
}

export function normalizeTextForComparison(value: string | null | undefined): string {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}
