import { useTranslation } from "react-i18next";
import type { FilterDef } from "../../pages/modulePageUtils";
import { AppTextField } from "../forms/AppTextField";
import { AppSelectField } from "../forms/AppSelectField";
import { TaxZoneSelectField } from "../forms/TaxZoneSelectField";
import { AppDateField } from "../forms/AppDateField";
import { PrimaryButton } from "../buttons/PrimaryButton";
import { SecondaryButton } from "../buttons/SecondaryButton";
import { ResponsiveOverlay } from "../shared/ResponsiveOverlay";

interface MobileFilterOverlayProps {
  isOpen: boolean;
  filters: FilterDef[];
  values: Record<string, string>;
  onChange: (k: string, v: string) => void;
  onApply: () => void;
  onReset: () => void;
  showReset?: boolean;
  onClose: () => void;
  resetLabel?: string;
  applyLabel?: string;
  sortSelectOptions?: boolean;
  searchableSelectsAfter?: number;
  applyDisabled?: boolean;
}

export function MobileFilterOverlay({
  isOpen,
  filters,
  values,
  onChange,
  onApply,
  onReset,
  showReset = true,
  onClose,
  resetLabel,
  applyLabel,
  sortSelectOptions = false,
  searchableSelectsAfter,
  applyDisabled = false,
}: MobileFilterOverlayProps) {
  const { t: translate } = useTranslation("filters");

  const activeCount = Object.values(values).filter(v => v && v !== "").length;
  const title = activeCount > 0
    ? `${translate("title")} · ${activeCount} ${translate("activeFilters")}`
    : translate("title");

  const footer = (
    <div className="mobile-filter-overlay__footer">
      <PrimaryButton size="lg" fullWidth onClick={onApply} disabled={applyDisabled}>
        {applyLabel || translate("buttons.applyFilters")}
      </PrimaryButton>
      {showReset && (activeCount > 0 || resetLabel) && (
        <SecondaryButton size="lg" fullWidth onClick={onReset}>
          {resetLabel || translate("buttons.reset")}
        </SecondaryButton>
      )}
    </div>
  );

  return (
    <ResponsiveOverlay
      open={isOpen}
      onClose={onClose}
      title={title}
      footer={footer}
      closeLabel={translate("buttons.close")}
      className="mobile-filter-overlay"
    >
      <div className="mobile-filter-overlay__fields">
        {filters.map(f => {
          const label = f.labelKey ? translate(f.labelKey) || f.label : f.label;
          const id = `mobile-filter-${f.key}`;

          if (f.type === "select") {
            const opts = (f.options ?? []).map(o => ({
              value: o,
              label: f.optionLabels?.[o] ?? (f.optionKeys?.[o] ? translate(f.optionKeys[o]) || o : o),
            }));

            if (f.key === "zone" && !f.useProvidedOptions) {
              const allOption = (f.options ?? []).find(o => o.startsWith("All"));
              const allLabel = allOption
                ? (f.optionKeys?.[allOption] ? translate(f.optionKeys[allOption]) || allOption : allOption)
                : undefined;

              return (
                <div key={f.key} className="mobile-filter-overlay__field-group">
                  <TaxZoneSelectField
                    id={id}
                    label={label}
                    value={values[f.key] ?? ""}
                    onChange={v => onChange(f.key, v)}
                    allOptionValue={allOption}
                    allOptionLabel={allLabel}
                    sortOptions={sortSelectOptions}
                    searchableAfter={searchableSelectsAfter}
                  />
                </div>
              );
            }

            return (
              <div key={f.key} className="mobile-filter-overlay__field-group">
                <AppSelectField
                  id={id}
                  label={label}
                  value={values[f.key] ?? ""}
                  onChange={v => onChange(f.key, v)}
                  options={opts}
                  sortOptions={sortSelectOptions}
                  searchableAfter={searchableSelectsAfter}
                />
              </div>
            );
          }

          if (f.type === "date") {
            return (
              <div key={f.key} className="mobile-filter-overlay__field-group">
                <AppDateField id={id} label={label} value={values[f.key] ?? ""} onChange={v => onChange(f.key, v)} error={f.error}/>
              </div>
            );
          }

          return (
            <div key={f.key} className="mobile-filter-overlay__field-group">
              <AppTextField id={id} label={label} value={values[f.key] ?? ""} onChange={v => onChange(f.key, v)} />
            </div>
          );
        })}
      </div>
    </ResponsiveOverlay>
  );
}