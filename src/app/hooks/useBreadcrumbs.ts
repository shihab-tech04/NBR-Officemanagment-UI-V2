import { useTranslation } from "react-i18next";
import { useLocation } from "react-router";
import { NAVIGATION } from "../data/navigation";
import { getAuditCandidates } from "../pages/audit/auditCandidateStore";
import { maskOverviewTin } from "../pages/payments/officePaymentReferenceModel";
import { useTaxpayerBreadcrumbName } from "../pages/payments/taxpayerBreadcrumbStore";
import { useRouteNav } from "./useRouteNav";

export interface BreadcrumbItem {
  label: string;
  to?: string;
  returnToPriorEntry?: boolean;
}

export function useBreadcrumbs() {
  const { activeMain, activeSub, activeThird } = useRouteNav();
  const location = useLocation();
  const { t: translateNav } = useTranslation("navigation");
  const { t: translateBreadcrumb } = useTranslation("breadcrumbs");

  const activeMainItem = NAVIGATION.find((n) => n.id === activeMain) ?? NAVIGATION[0];
  const decodedThird = (() => {
    if (!activeThird) return "";
    try {
      return decodeURIComponent(activeThird);
    } catch {
      return activeThird;
    }
  })();
  const isTaxpayer360Detail = activeMainItem.id === "payments" && activeSub === "taxpayer-360" && Boolean(decodedThird);
  const taxpayerName = useTaxpayerBreadcrumbName(isTaxpayer360Detail ? decodedThird : "");

  function getNavLabel(mainId: string, subId?: string, thirdId?: string, fallback?: string, explicitKey?: string): string {
    const mainKey = mainId.replace(/-./g, (m) => m[1].toUpperCase());
    if (explicitKey) {
      const key = explicitKey.replace(/^navigation\./, "");
      const label = translateNav(key);
      return label === key ? (fallback || subId || mainId) : label;
    }
    if (thirdId) {
      const thirdKey = thirdId.replace(/-./g, (m) => m[1].toUpperCase());
      return translateNav(`${mainKey}.${thirdKey}`, fallback || thirdId);
    }
    if (subId) {
      const subKey = subId.replace(/-./g, (m) => m[1].toUpperCase());
      return translateNav(`${mainKey}.${subKey}`, fallback || subId);
    }
    return translateNav(`${mainKey}.main`, fallback || mainId);
  }

  const isDoubleEntryRoute =
    activeMainItem.id === "dashboard" && activeSub === "combined-dashboard";

  const breadcrumbs: BreadcrumbItem[] = [
    {
      label: translateBreadcrumb("home"),
      to: isDoubleEntryRoute ? "/dashboard/dashboard-main" : undefined,
    },
    {
      label: getNavLabel(activeMainItem.id, undefined, undefined, activeMainItem.label, activeMainItem.labelKey),
      to: isDoubleEntryRoute ? "/dashboard/dashboard-main" : undefined,
    },
  ];

  if (activeSub) {
    const subItem = activeMainItem.children.find((c) => c.id === activeSub);
    if (subItem) {
      const isDoubleEntry = activeMainItem.id === "dashboard" && subItem.id === "combined-dashboard";
      const isAuditCandidates = activeMainItem.id === "audit" && subItem.id === "audit-candidates";
      const params = new URLSearchParams(location.search);
      const zone = isDoubleEntry ? params.get("zone") || "" : "";
      const circle = isDoubleEntry ? params.get("circle") || "" : "";
      const batchId = isAuditCandidates ? params.get("batch") || "" : "";
      const candidateId = isAuditCandidates ? params.get("candidate") || "" : "";

      breadcrumbs.push({
        label: getNavLabel(activeMainItem.id, subItem.id, undefined, subItem.label, subItem.labelKey),
        to:
          isDoubleEntry && (zone || circle)
            ? "/dashboard/combined-dashboard"
            : isAuditCandidates && (batchId || candidateId)
              ? "/audit/audit-candidates"
              : isTaxpayer360Detail
                ? "/payments/taxpayer-360"
                : undefined,
        returnToPriorEntry: isTaxpayer360Detail && location.state?.fromTaxpayerDirectory === true,
      });

      if (isTaxpayer360Detail) {
        breadcrumbs.push({
          label: taxpayerName || maskOverviewTin(decodedThird) || decodedThird,
        });
      }

      if (isAuditCandidates && batchId && !candidateId) {
        breadcrumbs.push({
          label: batchId,
        });
      }

      if (isAuditCandidates && candidateId) {
        const candidate = getAuditCandidates().find(
          (item) => item.candidate_id === candidateId,
        );
        breadcrumbs.push({
          label: candidate?.taxpayer_name || candidateId,
        });
      }

      if (isDoubleEntry && zone) {
        breadcrumbs.push({
          label: zone,
          to: circle
            ? `/dashboard/combined-dashboard?zone=${encodeURIComponent(zone)}`
            : undefined,
        });
      }

      if (isDoubleEntry && circle) {
        breadcrumbs.push({ label: circle });
      }
    }

    if (activeThird && subItem?.children) {
      const thirdItem = subItem.children.find((c) => c.id === activeThird);
      if (thirdItem) {
        breadcrumbs.push({
          label: getNavLabel(activeMainItem.id, subItem.id, thirdItem.id, thirdItem.label, thirdItem.labelKey),
        });
      }
    }
  }

  return { breadcrumbs, activeMainItem, getNavLabel };
}
