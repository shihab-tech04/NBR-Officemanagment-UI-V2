import { expect, test } from '@playwright/test';
import { installIsolatedOfficeOfficer, isolatedOfficePreviewRows } from './isolated-office-officer';
import { OFFICE_CMS_PUBLISHER_EMAIL, OFFICE_CMS_PUBLISHER_UID } from '../src/app/services/officeCmsBridge';

const payment = {
  id: '00000000-0000-4000-8000-000000000091', service: 'OTHER_TAX_PAYMENT', amountMinor: 5000,
  status: 'SIMULATED_SUCCESS', createdAt: '2026-10-28T12:00:00Z',
  details: { payerId: 'user1', lines: [
    { beneficiary: 'user2', category: 'TAX_WITH_RETURN', assessmentYear: '2026-27', amountMinor: 3500, authorizationId: 'consent-2' },
    { beneficiary: 'user1', category: 'ADVANCE_TAX', assessmentYear: '2025-26', amountMinor: 1500 },
  ] },
};

for (const width of [320, 1280]) for (const language of ['en', 'bn'] as const) {
  test(`${width}px ${language} Taxpayer 360 shows only that taxpayer's allocation`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await installIsolatedOfficeOfficer(page);
    await page.route('**/functions/v1/demo-story1-office/**', route => {
      const isPayments = new URL(route.request().url()).pathname.endsWith('/payments');
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        success: true, simulationOnly: true, data: isPayments ? { items: [payment], total: 1, page: 1, perPage: 100 } : [],
      }) });
    });
    await page.addInitScript(languageId => {
      sessionStorage.setItem('office_ui_entered', 'admin');
      localStorage.setItem('gov_ui_settings', JSON.stringify({ assessmentYear: '2027-28', themeId: 'indigo-blue', fontId: 'inter', fontSizeId: 'standard', languageId }));
      localStorage.setItem('i18nextLng', languageId);
    }, language);

    for (const [tin, ownAmount, otherAmount, ownYear, otherYear] of [
      ['2222222222222', '35', '15', '2026-27', '2025-26'],
      ['1111111111111', '15', '35', '2025-26', '2026-27'],
    ]) {
      await page.goto(`/payments/taxpayer-360/${tin}`);
      await page.getByRole('tab', { name: language === 'bn' ? 'পরিশোধ' : 'Payments', exact: true }).click();
      const table = page.locator('.payment-module__table-card');
      const digits = (value: string) => language === 'bn' ? value.replace(/\d/g, digit => '০১২৩৪৫৬৭৮৯'[Number(digit)]) : value;
      await expect(table).toContainText(new RegExp(`৳\\s*${digits(ownAmount)}`));
      await expect(table).not.toContainText(new RegExp(`৳\\s*${digits(otherAmount)}`));
      await expect(table).not.toContainText(new RegExp(`৳\\s*${digits('50')}`));
      await expect(table).toContainText(ownYear);
      await expect(table).not.toContainText(otherYear);
      await expect(table).toContainText(language === 'bn' ? 'পেমেন্ট রেকর্ড সংরক্ষিত' : 'Payment record saved');
      await expect(table).toContainText(language === 'bn' ? 'কর ক্রেডিট যাচাই হয়নি' : 'Tax credit not verified');
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(2);
    }
  });
}

test('Taxpayer 360 register retains exactly 30 selectable accounts despite unrelated payment TINs', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await installIsolatedOfficeOfficer(page);
  await page.route('**/rest/v1/sim_payment_users?*', route => route.fulfill({ json: isolatedOfficePreviewRows }));
  const allocated = { ...payment, details: { taxpayerTin: '123456789012', assessmentYear: '2026-27',
    lines: [{ headId: 122, headNameEn: 'Advance tax', economicCode: '68A' }],
    allocations: [
      { taxpayerTin: '123456789012', headId: 122, assessmentYear: '2026-27', amountMinor: 1500 },
      { taxpayerTin: '234567890123', headId: 122, assessmentYear: '2025-26', amountMinor: 3500 },
    ] } };
  await page.route('**/functions/v1/demo-story1-office/**', route => {
    const isPayments = new URL(route.request().url()).pathname.endsWith('/payments');
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      success: true, simulationOnly: true, data: isPayments ? { items: [allocated], total: 1, page: 1, perPage: 100 } : [],
    }) });
  });
  await page.addInitScript(() => {
    sessionStorage.setItem('office_ui_entered', 'admin');
    localStorage.setItem('i18nextLng', 'en');
  });
  await page.goto('/payments/taxpayer-360');
  const table = page.locator('.payment-module__table-card');
  await expect(table).toContainText('30 records');
  await expect(table).toContainText('Md. Arif Rahman');
  await expect(table).not.toContainText('123456789012');
  await expect(table).not.toContainText('234567890123');
  // The original explicitly attributed allocations are still available
  // by direct TIN lookup; they must not silently become new login users.
  await page.goto('/payments/taxpayer-360/123456789012');
  await page.getByRole('tab',{name:'Payments',exact:true}).click();
  await expect(page.locator('.payment-module__table-card')).toContainText('৳15');
});

for (const [width, language] of [[1280, 'en'], [390, 'bn']] as const) {
  test(`${width}px ${language} taxpayer report opens its scoped payment and returns to the case`, async ({ page }) => {
    const bn = language === 'bn';
    const ownerTin = '2222222222222';
    const otherTin = '1111111111111';
    const reportReason = 'Check the recipient allocation';
    const allocated = { ...payment, details: { payerName: 'Recorded payer', lines: [{ headId: 122, headNameEn: 'Advance tax' }],
      allocations: [
        { allocationId: 'recipient-a', taxpayerTin: ownerTin, taxpayerName: 'Recipient A', headId: 122, assessmentYear: '2026-27', amountMinor: 3500 },
        { allocationId: 'recipient-b', taxpayerTin: otherTin, taxpayerName: 'Recipient B', headId: 122, assessmentYear: '2025-26', amountMinor: 1500 },
      ] } };
    await page.setViewportSize({ width, height: 900 });
    await installIsolatedOfficeOfficer(page,{id:OFFICE_CMS_PUBLISHER_UID,email:OFFICE_CMS_PUBLISHER_EMAIL});
    await page.route('**/rest/v1/rpc/payment_v1_*', route => {
      const name = new URL(route.request().url()).pathname.split('/').at(-1);
      const isQueue = name?.endsWith('_queue_page');
      const items = name === 'payment_v1_original_report_queue_page' ? [{
        requestId: '70000000-0000-4000-8000-000000000091', sourceEventId: '70000000-0000-4000-8000-000000000092',
        sourceEventType: 'CORRECTION_SUBMITTED', sourcePaymentId: allocated.id, sourcePaymentKind: 'TAXPAY_STORY_PAYMENT',
        targetAllocationId: 'recipient-a', originalReference: allocated.id, caseKind: 'UNSOLICITED_PAYMENT_REPORT',
        reason: reportReason, requestedOutcome: 'Review', evidenceState: 'PENDING_EVIDENCE',
        createdAt: allocated.createdAt, reviewState: 'PENDING', reviewRevision: 1, reviewUpdatedAt: allocated.createdAt,
        pendingDelivery: false, decisionHistory: [], availableActions: [],
      }] : [];
      return route.fulfill({ json: isQueue ? { role: 'SUPER_ADMIN', items, nextCursor: null } : [] });
    });
    await page.route('**/functions/v1/demo-story1-office/**', route => route.fulfill({ json: {
      success: true, simulationOnly: true,
      data: new URL(route.request().url()).pathname.endsWith('/payments')
        ? { items: [allocated], total: 1, page: 1, perPage: 100 } : [],
    } }));
    await page.addInitScript(languageId => {
      sessionStorage.setItem('office_ui_entered', 'admin');
      localStorage.setItem('i18nextLng', languageId);
    }, language);
    const notices = page.getByRole('tab', { name: bn ? 'নোটিশ / মামলা' : 'Notices / Cases', exact: true });
    await page.goto(`/payments/taxpayer-360/${ownerTin}`);
    const payments = page.getByRole('tab', { name: bn ? 'পরিশোধ' : 'Payments', exact: true });
    await payments.click();
    await page.locator('.payment-module__table-card').getByRole('button', { name: bn ? /^বিস্তারিত দেখুন/ : /^View Details/ }).click();
    await page.getByRole('button', { name: bn ? 'সংশোধন শুরু করুন' : 'Start correction', exact: true }).click();
    const correctionForm=page.locator('#payment-draft-form');
    await expect(correctionForm.locator('#payment-draft-reference')).toHaveValue(allocated.id);
    await expect(correctionForm.locator('#payment-draft-reference')).toHaveAttribute('readonly','');
    await expect(correctionForm.locator('#payment-draft-tin')).toBeDisabled();
    await expect(correctionForm).toContainText('recipient-a');
    await expect(correctionForm).not.toContainText('recipient-b');
    await page.keyboard.press('Escape');
    await expect(correctionForm).toHaveCount(0);
    await expect(page.getByRole('dialog')).toContainText('Recipient A');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await notices.click();
    await expect(notices).toHaveAttribute('aria-selected', 'true');
    await page.getByTestId('office-taxpayer-notices-tab')
      .getByRole('button', { name: bn ? /^বিস্তারিত দেখুন/ : /^View Details/ }).click();
    await expect(page.getByRole('dialog')).toContainText(reportReason);
    await page.getByRole('button', { name: bn ? 'সংশ্লিষ্ট পেমেন্ট দেখুন' : 'View related payment' }).click();
    await expect(page.getByRole('dialog')).toContainText('Recipient A');
    await expect(page.getByRole('dialog')).not.toContainText('Recipient B');
    await page.getByRole('button', { name: bn ? 'আবেদনে ফিরে যান' : 'Back to case' }).click();
    await expect(page.getByRole('dialog')).toContainText(reportReason);
    await expect(notices).toHaveAttribute('aria-selected', 'true');
    await page.goto(`/payments/taxpayer-360/${otherTin}`);
    await notices.click();
    await expect(page.getByText(bn ? 'এই করদাতার জন্য সংযুক্ত নোটিশ বা মামলা পাওয়া যায়নি।' : 'No linked notices or cases for this taxpayer.', { exact: true }).filter({ visible: true })).toBeVisible();
    await expect(page.getByText(reportReason)).toHaveCount(0);
  });
}
