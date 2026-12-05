import { X } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { FilterDef } from "../../pages/modulePageUtils";

interface AppliedFilterChipsProps {
  values: Record<string, string>;
  onClear: () => void;
  inCard?: boolean;
  filters?: FilterDef[];
  cardView?: boolean;
  clearLabel?: string;
}

export function AppliedFilterChips({ values, onClear, filters, inCard, cardView, clearLabel }: AppliedFilterChipsProps) {
  const { t: translateFilters } = useTranslation("filters");
  const active = Object.entries(values).filter(([, v]) => v && !v.startsWith("All"));
  if (!active.length) return null;

  const content = (
    <div className={`applied-chips${inCard ? " applied-chips--in-card" : ""}${cardView ? " applied-chips--card-content" : ""}`}>
      <span className="applied-chips__label">{translateFilters("filteredBy")}</span>
      {active.map(([k, v]) => (
        <span key={k} className="applied-chips__tag">{filters?.find(f=>f.key===k)?.optionLabels?.[v] ?? (filters?.find(f=>f.key===k)?.optionKeys?.[v] ? translateFilters(filters!.find(f=>f.key===k)!.optionKeys![v]) : v)}</span>
      ))}
      <button
        type="button"
        onClick={onClear}
        className="applied-chips__clear"
        aria-label={clearLabel ?? translateFilters("buttons.reset")}
      >
        <X size={12} aria-hidden="true" />
        {clearLabel ?? translateFilters("buttons.reset")}
      </button>
    </div>
  );

  if (cardView) {
    return <div className="card applied-filter-card">{content}</div>;
  }

  return content;
}