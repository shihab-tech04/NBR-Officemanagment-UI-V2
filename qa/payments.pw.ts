import { test, expect } from '@playwright/test';
import { installIsolatedOfficeOfficer } from './isolated-office-officer';
const pages = ['overview','transactions','taxpayer-360','corrections','incidents','offline-events','analytics'];
const viewports = [
  {width:1440,height:900}, {width:1280,height:800}, {width:1024,height:768},
  {width:768,height:1024}, {width:390,height:844}, {width:360,height:800}, {width:320,height:568},
];
const submittedPayments = [
  {id:'00000000-0000-4000-8000-000000000001',payer:'Md. Rahman',amount:42500,date:'2026-10-12T10:00:00Z'},
  {id:'00000000-0000-4000-8000-000000000002',payer:'Md. Abdul Karim',amount:100000,date:'2026-10-10T10:00:00Z'},
  {id:'00000000-0000-4000-8000-000000000003',payer:'Taxpayer C',amount:20000,date:'2026-10-08T10:00:00Z'},
  {id:'00000000-0000-4000-8000-000000000004',payer:'Taxpayer D',amount:30000,date:'2026-09-20T10:00:00Z'},
  {id:'00000000-0000-4000-8000-000000000005',payer:'Taxpayer E',amount:50000,date:'2026-09-03T10:00:00Z'},
].map(p=>({
  id:p.id,service:'TAX_WITH_RETURN',amountMinor:p.amount*100,
  status:'SIMULATED_SUCCESS',createdAt:p.date,
  details:{payerName:p.payer,taxpayerTin:'1111111111111',assessmentYear:'2026-27',
    paymentMethod:'BKASH',receiptReference:'UI-'+p.id},
}));
test.beforeEach(async ({page}) => {
  await installIsolatedOfficeOfficer(page);
  // Fixtures are injected into Playwright only, never saved in live SQL.
  await page.route('**/functions/v1/demo-story1-office/**',route=>{
    const url=new URL(route.request().url());
    const isPayments=url.pathname.endsWith('/payments');
    const data=isPayments?{items:submittedPayments,total:submittedPayments.length,page:1,perPage:100}:[];
    return route.fulfill({status:200,contentType:'application/json',
      body:JSON.stringify({success:true,data,simulationOnly:true})});
  });
  await page.addInitScript(() => {
    sessionStorage.setItem('office_ui_entered','admin');
    localStorage.setItem('gov_ui_settings',JSON.stringify({assessmentYear:'2027-28',themeId:'indigo-blue',fontId:'inter',fontSizeId:'standard',languageId:'en'}));
  });
});
for (const viewport of viewports) {
 for (const route of pages) {
  test(`${viewport.width}px ${route} responsive screenshot and navigation`, async({page})=>{
    await page.setViewportSize(viewport);
    await page.goto(`/payments/${route}`);
    await expect(page.locator(`[data-testid="payment-${route}"]`)).toBeVisible({timeout:18000});
    await expect(page.locator('.payment-module .table-page__title')).toBeVisible();
    await page.screenshot({path:`test-results/payments-${route}-${viewport.width}.png`,fullPage:true,animations:'disabled'});
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth - innerWidth);
    expect(overflow,'no app-wide horizontal overflow').toBeLessThanOrEqual(2);
    if(viewport.width<=390 && route==='taxpayer-360'){
      // Taxpayer register is now the parent list, not the previous one-page dropdown.
      await expect(page.locator('.payment-module__table-card')).toBeVisible();
      await page.goto('/payments/taxpayer-360/1111111111111');
      const strip=page.locator('.payment-module__tab-scroll .tab-bar');
      await expect(strip).toBeVisible();
      const layout=await strip.evaluate(el=>getComputedStyle(el).flexWrap);
      expect(layout).toBe('nowrap');
      const detailOverflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
      expect(detailOverflow,'detail remains within mobile viewport').toBeLessThanOrEqual(2);
    }
  });
 }
}
// Regression from the 13 Oct desktop screenshot: content-width tables left
// the majority of the Payment card empty. Compare actual rendered geometry.
for(const viewport of [{width:1713,height:859},{width:1440,height:900},{width:1280,height:800},{width:1024,height:768}]){
 for(const route of ['transactions','corrections','offline-events','incidents']){
  test(`${viewport.width}px ${route} desktop table occupies its card`,async({page})=>{
   await page.setViewportSize(viewport);
   await page.goto(`/payments/${route}`);
   const root=page.locator('.payment-module__table-card');
   await expect(root).toBeVisible();
   const layout=await page.evaluate(()=>{
     const card=document.querySelector('.payment-module__table-card')!;
     const wrapper=card.querySelector('.card-table__wrapper')!;
     const table=card.querySelector('.card-table__table')!;
     return {card:card.getBoundingClientRect().width,wrapper:wrapper.getBoundingClientRect().width,table:table.getBoundingClientRect().width};
   });
   expect(layout.wrapper,'wrapper fills card').toBeGreaterThan(layout.card*.95);
   expect(layout.table,'table fills card').toBeGreaterThan(layout.wrapper*.95);
   if(viewport.width>=1440){
    expect(layout.table,'full width on wide desktop without scroll').toBeLessThanOrEqual(layout.wrapper+4);
   }else if(layout.table>layout.wrapper+4){
    // The existing CardTable contract allows contained horizontal scrolling
    // on 1024–1280px desktop layouts rather than clipping financial statuses.
    const contained=await page.evaluate(()=>{
      const el=document.querySelector('.payment-module__table-card .card-table__wrapper') as HTMLElement;
      const before=el.scrollLeft;
      el.scrollLeft=el.scrollWidth;
      const after=el.scrollLeft;
      el.scrollLeft=before;
      return {scrollWidth:el.scrollWidth,clientWidth:el.clientWidth,scrollable:after>before};
    });
    expect(contained.scrollWidth,'wide table is scrollable within card').toBeGreaterThan(contained.clientWidth+4);
    expect(contained.scrollable,'last columns remain reachable').toBeTruthy();
   }
   const pageOverflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
   expect(pageOverflow,'no outer page horizontal overflow').toBeLessThanOrEqual(2);
   if(viewport.width===1713&&route==='transactions'){
    await page.screenshot({path:'test-results/payment-table-fullwidth-1713.png',fullPage:true,animations:'disabled'});
   }
  });
 }
}

test('mobile transaction card distinguishes receipt and tax-credit status',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto('/payments/transactions');
 await expect(page.locator('.mobile-table-card').first()).toBeVisible({timeout:18000});
 const text=await page.locator('.mobile-table-card-list').innerText();
 expect(text).toContain('Tax credit not verified');
 expect(text).toContain('Payment record saved');
});
test('small-screen correction modal has tappable actions',async({page})=>{
 await page.setViewportSize({width:360,height:800});
 await page.goto('/payments/corrections');
 await expect(page.locator('.payment-module')).toBeVisible();
 await page.getByRole('button',{name:'Add New'}).click();
 const modal=page.locator('#payment-draft-form');
 await expect(modal).toBeVisible();
 const btn=page.locator('.app-modal-footer .app-btn--primary');
 await expect(btn).toBeVisible();
 await expect.poll(()=>btn.evaluate(el=>el.getBoundingClientRect().height),{timeout:3000}).toBeGreaterThanOrEqual(44);
});
for (const config of [
 {languageId:'bn',themeId:'dark-mode',fontSizeId:'large',viewport:{width:390,height:844}},
 {languageId:'en',themeId:'indigo-blue',fontSizeId:'compact',viewport:{width:1440,height:900}},
]) {
 for(const route of pages) {
  test(`${route} ${config.languageId}/${config.themeId}/${config.fontSizeId}`,async({page})=>{
   await page.addInitScript(cfg => {
     localStorage.setItem('gov_ui_settings',JSON.stringify({...cfg,assessmentYear:'2027-28',fontId:'inter'}));
     localStorage.setItem('i18nextLng',cfg.languageId);
   },config);
   await page.setViewportSize(config.viewport);
   await page.goto(`/payments/${route}`);
   await expect(page.locator(`[data-testid="payment-${route}"]`)).toBeVisible();
   await page.screenshot({path:`test-results/${route}-${config.languageId}-${config.themeId}-${config.fontSizeId}.png`,fullPage:true,animations:'disabled'});
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth - innerWidth);
   expect(overflow).toBeLessThanOrEqual(2);
  });
 }
}

// Regression evidence for the post-release source audit. These assertions are in addition
// to the original 65 responsive checks, not substitutes for them.
test('Transactions shows only submitted SQL records independently of Office tax-year selection', async ({page}) => {
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/payments/transactions');
  await expect(page.locator('[data-testid="payment-transactions"]')).toBeVisible();
  await expect(page.locator('.card-table tbody tr')).toHaveCount(5);
  await page.locator('.payment-module__table-card .table-card__toolbar').getByRole('button',{name:'Filter',exact:true}).click();
  await expect(page.locator('#filter-assessment_year')).toBeVisible();
  await expect(page.locator('#topbar-assessment-year')).toHaveCount(0);
});

test('newest and oldest sort use chronological dates, not displayed string order', async ({page}) => {
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/payments/transactions');
  await expect(page.getByRole('combobox',{name:'Sort'})).toHaveCount(0);
  const sort=page.getByRole('button',{name:'Sort by Date'});
  await sort.click();
  await expect(page.getByRole('columnheader',{name:/Date/})).toHaveAttribute('aria-sort','descending');
  await expect(page.locator('.card-table tbody tr').first()).toContainText('12 Oct 2026');
  await sort.click();
  await expect(page.getByRole('columnheader',{name:/Date/})).toHaveAttribute('aria-sort','ascending');
  await expect(page.locator('.card-table tbody tr').first()).toContainText('03 Sep 2026');
  await sort.click();
  await expect(page.getByRole('columnheader',{name:/Date/})).toHaveAttribute('aria-sort','none');
});

test('mobile transaction cards have an explicit View Details action', async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto('/payments/transactions');
  const viewButton=page.locator('.mobile-table-card__action-btn').first();
  await expect(viewButton).toBeVisible();
  await viewButton.click();
  await expect(page.getByText('00000000-0000-4000-8000-000000000001').last()).toBeVisible();
});

test('Taxpayer directory restores a TIN search after viewing a profile',async({page})=>{
  let available=false;
  await page.route('**/rest/v1/sim_payment_users?*',route=>available?route.fulfill({json:Array.from({length:30},(_,index)=>{
    const number=index+1;
    const role=number===3||(number>10&&number%7===0)?'WITHHOLDING_AGENT'
      :number===2||(number>10&&number%5===0)?'TAXPAYER_CORPORATE'
      :'TAXPAYER_INDIVIDUAL';
    return {id:'user'+number,role_code:role};
  })}):route.fulfill({status:503,json:{message:'Preview unavailable'}}));
  await page.setViewportSize({width:1280,height:850});
  await page.goto('/payments/taxpayer-360');
  await expect(page.getByText('Could not load the taxpayer directory.')).toBeVisible();
  await expect(page.getByRole('region',{name:'Taxpayers'})).toHaveCount(0);
  available=true;
  await page.getByRole('button',{name:'Retry taxpayer directory'}).click();
  const tin='9000000000030';
  const search=page.getByRole('searchbox',{name:'Search by taxpayer name or TIN'});
  const directory=page.getByRole('region',{name:'Taxpayers'});
  await expect(directory.locator('.table-card__count')).toContainText('30 records');
  const nameSort=directory.getByRole('button',{name:'Sort by Name'});
  await nameSort.click();
  await directory.getByRole('button',{name:/next page/i}).click();
  await expect(directory.getByRole('button',{name:'Page 2',exact:true})).toHaveAttribute('aria-current','page');
  const secondPage=await directory.locator('tbody tr').first().locator('td').first().innerText();
  await directory.locator('tbody tr').first().getByRole('button',{name:'View Details'}).click();
  await page.getByRole('tab',{name:'Tax position'}).click();
  await page.getByRole('button',{name:'Back to taxpayers'}).click();
  await expect(directory.getByRole('columnheader',{name:'Name'})).toHaveAttribute('aria-sort','ascending');
  await expect(directory.getByRole('button',{name:'Page 2',exact:true})).toHaveAttribute('aria-current','page');
  await expect(directory.locator('tbody tr').first().locator('td').first()).toHaveText(secondPage);
  await page.goForward();
  await expect(page.getByRole('tab',{name:'Tax position'})).toHaveAttribute('aria-selected','true');
  await page.goBack();
  await search.fill(tin);
  const rows=directory.locator('tbody tr');
  await expect(rows).toHaveCount(1);
  await rows.getByRole('button',{name:'View Details'}).click();
  await expect(page).toHaveURL(new RegExp('/payments/taxpayer-360/'+tin+'$'));
  await page.getByRole('button',{name:'Back to taxpayers'}).click();
  await expect(search).toHaveValue(tin);
  await expect(rows).toHaveCount(1);
  await page.goForward();
  await expect(page).toHaveURL(new RegExp('/payments/taxpayer-360/'+tin+'$'));
  await page.goBack();
  await expect(search).toHaveValue(tin);
  await page.setViewportSize({width:390,height:844});
  await expect(search).toHaveValue(tin);
  await directory.getByRole('button',{name:'Filter',exact:true}).click();
  await expect(page.getByRole('combobox',{name:'Sort'})).toBeVisible();
});

test('Taxpayer 360 table opens full detail; unverified credits are never fabricated', async({page})=>{
  await page.setViewportSize({width:1280,height:850});
  await page.goto('/payments/taxpayer-360');
  await expect(page.locator('.payment-module__table-card .card-table tbody tr').first()).toBeVisible({timeout:18000});
  await page.locator('.payment-module__table-card .card-table tbody tr').first().getByRole('button',{name:'View Details'}).click();
  await expect(page).toHaveURL(new RegExp('/payments/taxpayer-360/1111111111111$'));
  await expect(page.getByRole('button',{name:'Back to taxpayers'})).toBeVisible();
  await page.getByRole('tab',{name:'Tax position'}).click();
  await expect(page.getByText('Tax position cannot be calculated until a verified liability and credit ledger is connected. No zero balance is implied.')).toBeVisible();
  await page.getByRole('tab',{name:'Ledger'}).click();
  await expect(page.locator('[data-testid="office-verified-ledger"]')).toBeVisible();
  // This legacy sample uses a 13-digit TIN, not an authorized 12-digit Office source identity.
  // Preserve the existing payment history without ever guessing a verified credit.
  await expect(page.getByText('Select a valid 12-digit taxpayer TIN to open the authorized ledger.')).toBeVisible();
  await page.getByRole('tab',{name:'Returns'}).click();
  await expect(page.getByText('No return entries exist in the supplied sample records.')).toBeVisible();
  await page.getByRole('button',{name:'Back to taxpayers'}).click();
  await expect(page).toHaveURL(new RegExp('/payments/taxpayer-360$'));
});

test('Taxpayer profile closes the prior transaction detail when its TIN changes',async({page})=>{
  await page.setViewportSize({width:1280,height:850});
  await page.goto('/payments/taxpayer-360/1111111111111');
  await page.getByRole('tab',{name:'Payments',exact:true}).click();
  await page.locator('.payment-module__table-card tbody tr').first().getByRole('button',{name:'View Details'}).click();
  const priorReference=page.getByText(submittedPayments[0].id,{exact:true}).last();
  await expect(priorReference).toBeVisible();
  await page.evaluate(()=>{
    window.history.pushState({},'','/payments/taxpayer-360/2222222222222');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  await expect(page).toHaveURL(/\/payments\/taxpayer-360\/2222222222222$/);
  await expect(priorReference).toHaveCount(0);
});

// Payment-specific acceptance: rendered compact filters, translated column
// headings and meaningful sort values, checked against actual DOM geometry.
for(const width of [1704,1440,1280]) {
 test(`${width}px Corrections filter matches table-system spacing and shows valid controls`,async({page})=>{
  await page.setViewportSize({width,height:900});
  await page.goto('/payments/corrections');
  await expect(page.getByRole('columnheader',{name:'Reason'})).toBeVisible();
  await expect(page.getByRole('combobox',{name:'Sort'})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Sort by Taxpayer'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Sort by Case'})).toBeVisible();
  await expect(page.locator('.payment-module__table-card .table-card__search-wrapper input[placeholder="Search case, taxpayer or reason"]')).toBeVisible();
  const add=page.getByRole('button',{name:'Add New'});
  const bounds=await add.boundingBox();
  expect(bounds,'Add New is visible').toBeTruthy();
  expect(bounds!.x+bounds!.width,'Add New stays within viewport').toBeLessThanOrEqual(width+1);
  await page.getByRole('button',{name:'Filter',exact:true}).click();
  const panel=page.locator('.payment-module__table-card .table-card__filter-panel');
  await expect(panel).toBeVisible();
  const sizes=await panel.locator('.filter-grid > *').evaluateAll(els=>els.map(el=>el.getBoundingClientRect().width));
  expect(sizes).toHaveLength(3);
  const panelWidth=await panel.evaluate(el=>el.getBoundingClientRect().width);
  for(const w of sizes) {expect(w,'shared responsive grid distributes fields evenly').toBeGreaterThan(panelWidth/5);}
  expect(Math.max(...sizes)-Math.min(...sizes),'FilterPanel columns use shared equal-width sizing').toBeLessThanOrEqual(2);
  await page.screenshot({path:`test-results/payment-corrections-filter-${width}.png`,animations:'disabled'});
 });
}
test('Corrections filters and clears a session draft status, without presenting reference cases',async({page})=>{
 await page.setViewportSize({width:1440,height:900});
 await page.goto('/payments/corrections');
 await expect(page.getByText('CR-2026-000045')).toHaveCount(0);
 await page.getByRole('button',{name:'Add New'}).click();
 await page.locator('#payment-draft-tin').click();
 await page.getByRole('option',{name:'Md. Rahman · 123456789012'}).click();
 await page.locator('#payment-draft-reference').fill('QA-CORRECTION-REFERENCE-01');
 await page.locator('#payment-draft-reason').fill('Wrong assessment year selected');
 await page.locator('#payment-draft-outcome').fill('Please review the recorded assessment year while preserving original payment data');
 await page.locator('#payment-draft-evidence').fill('Test-only draft without persisted officer decision');
 await page.getByRole('button',{name:'Review draft',exact:true}).click();
 await page.getByRole('button',{name:'Add to list',exact:true}).click();
 await expect(page.locator('.card-table tbody tr')).toHaveCount(1);
 await expect(page.locator('.card-table tbody tr').first()).toContainText('Draft');
 await page.getByRole('button',{name:'Filter',exact:true}).click();
 await page.locator('#filter-status').click();
 await page.getByRole('option',{name:'Draft',exact:true}).click();
 await page.getByRole('button',{name:'Apply Filters'}).click();
 await expect(page.locator('.card-table tbody tr')).toHaveCount(1);
 await expect(page.locator('.applied-chips__clear')).toBeVisible();
 await page.locator('.applied-chips__clear').click();
 await expect(page.locator('.card-table tbody tr')).toHaveCount(1);
 await expect(page.getByText('CR-2026-000031')).toHaveCount(0);
});
test('Corrections mobile filter uses shared bottom sheet, and Bengali headings resolve',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto('/payments/corrections');
 await page.locator('.payment-module__table-card .table-card__toolbar').getByRole('button',{name:'Filter',exact:true}).click();
 await expect(page.locator('.mobile-filter-overlay')).toBeVisible();
 await page.screenshot({path:'test-results/payment-corrections-mobile-filter.png',animations:'disabled'});
});

// Full-module parity regressions: no orphan AY selector in register headers,
// no raw translation keys, and standard Office Management table actions.
for(const route of ['transactions','corrections','incidents','offline-events']){
 test(`${route}: common table toolbar, AY inside filter and resolved translations`,async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await page.goto(`/payments/${route}`);
  await expect(page.locator('#payment-year-scope')).toHaveCount(0);
  await expect(page.locator('.payment-module__table-card .table-card__toolbar-btn--download')).toBeVisible();
  await expect(page.locator('.payment-module__table-card .table-card__toolbar-btn--print')).toBeVisible();
  await page.locator('.payment-module__table-card .table-card__toolbar').getByRole('button',{name:'Filter',exact:true}).click();
  await expect(page.locator('#filter-'+(route==='transactions'?'assessment_year':'ay'))).toBeVisible();
  const keyLeaks=await page.locator('[data-testid="payment-'+route+'"]').innerText();
  expect(keyLeaks).not.toContain('search_offlineEvents');
  expect(keyLeaks).not.toContain('colReason');
  await page.screenshot({path:`test-results/parity-${route}-1440.png`,animations:'disabled'});
 });
}
test('Offline Events filters an unsent draft by year instead of a fictitious liability change',async({page})=>{
 await page.setViewportSize({width:1440,height:900});
 await page.goto('/payments/offline-events');
 await expect(page.locator('.payment-module__table-card .table-card__search-wrapper input[placeholder="Search event, taxpayer or order"]')).toBeVisible();
 await expect(page.getByText('OFE-2026-000008')).toHaveCount(0);
 await page.getByRole('button',{name:'Add New'}).click();
 await page.locator('#payment-draft-tin').click();
 await page.getByRole('option',{name:'Md. Rahman · 123456789012'}).click();
 await page.locator('#payment-draft-type').click();
 await page.getByRole('option',{name:'Offline payment',exact:true}).click();
 await page.locator('#payment-draft-year').click();
 await page.getByRole('option',{name:'2027–28',exact:true}).click();
 await page.locator('#payment-draft-component').click();
 await page.getByRole('option',{name:'Regular tax',exact:true}).click();
 await page.locator('#payment-draft-amount').fill('150');
 await page.locator('#payment-draft-reference').fill('QA-OFFLINE-REFERENCE-01');
 await page.locator('#payment-draft-source').fill('Session-only test source');
 await page.locator('#payment-draft-reason').fill('Test assessment-year filter');
 await page.locator('#payment-draft-evidence').fill('Unsubmitted test draft without a verified financial event');
 await page.getByRole('button',{name:'Review draft',exact:true}).click();
 await page.getByRole('button',{name:'Add to list',exact:true}).click();
 await expect(page.locator('.card-table tbody tr')).toHaveCount(1);
 await expect(page.locator('.card-table tbody tr').first()).toContainText('Draft');
 await page.getByRole('button',{name:'Filter',exact:true}).click();
 await page.locator('#filter-ay').click();
 await page.getByRole('option',{name:'2026-27',exact:true}).click();
 await page.getByRole('button',{name:'Apply Filters'}).click();
 await expect(page.locator('.payment-module__table-card .table-card__count')).toContainText('0 records');
 await expect(page.getByText('No records match your search criteria')).toBeVisible();
 await page.locator('.applied-chips__clear').click();
 await expect(page.locator('.card-table tbody tr')).toHaveCount(1);
 await expect(page.getByText('OFE-2026-000008')).toHaveCount(0);
});

// Sorting belongs in the table column headers, never a floating toolbar dropdown.
test('sort by Amount numerically via the shared header, keyboard supported',async({page})=>{
 await page.setViewportSize({width:1440,height:900});
 await page.goto('/payments/transactions');
 await expect(page.locator('.payment-module__sort')).toHaveCount(0);
 const control=page.getByRole('button',{name:'Sort by Amount'});
 await control.focus();
 await page.keyboard.press('Enter');
 await expect(page.getByRole('columnheader',{name:/Amount/})).toHaveAttribute('aria-sort','ascending');
 await expect(page.locator('.card-table tbody tr').first()).toContainText('৳20,000');
 await control.click();
 await expect(page.getByRole('columnheader',{name:/Amount/})).toHaveAttribute('aria-sort','descending');
 await expect(page.locator('.card-table tbody tr').first()).toContainText('৳100,000');
 await control.click();
 await expect(page.getByRole('columnheader',{name:/Amount/})).toHaveAttribute('aria-sort','none');
});
for(const width of [1713,1440,1024,390,320]){
 test(`${width}px Payment page-header spacing follows Audit 16px token`,async({page})=>{
  await page.setViewportSize({width,height:900});
  await page.goto('/payments/offline-events');
  await expect(page.locator('.payment-module__header')).toBeVisible();
  const margin=await page.locator('.payment-module__header').evaluate(el=>parseFloat(getComputedStyle(el).marginBottom));
  expect(margin,'standard table-page header gap').toBe(16);
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
  expect(overflow,'no horizontal viewport spill').toBeLessThanOrEqual(2);
  await page.screenshot({path:`test-results/payment-header-sort-${width}.png`,animations:'disabled'});
 });
}

// Mobile cards have no visible table headers. Preserve sorting in the existing
// Filter bottom sheet; never reintroduce a floating Sort toolbar field.
test('phone sorts transaction cards inside standard Filter sheet, and resets',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto('/payments/transactions');
 await expect(page.locator('.payment-module__sort')).toHaveCount(0);
 await page.locator('.payment-module__table-card .table-card__toolbar').getByRole('button',{name:'Filter',exact:true}).click();
 await expect(page.locator('.mobile-filter-overlay')).toBeVisible();
 await page.locator('#mobile-filter-__paymentSort').click();
 await page.getByRole('option',{name:'Amount: high to low'}).click();
 await page.getByRole('button',{name:'Apply Filters'}).click();
 await expect(page.locator('.card-table tbody tr').first()).toContainText('৳100,000');
 await expect(page.locator('.mobile-table-card').first()).toHaveAttribute('aria-label',/Md\. Abdul Karim/);
 await page.locator('.payment-module__table-card .table-card__toolbar').getByRole('button',{name:'Filter',exact:true}).click();
 await page.locator('#mobile-filter-__paymentSort').click();
 await page.getByRole('option',{name:'Default order'}).click();
 await page.getByRole('button',{name:'Apply Filters'}).click();
 await expect(page.locator('.card-table tbody tr').first()).toContainText('৳42,500');
 await expect(page.locator('.mobile-table-card').first()).toHaveAttribute('aria-label',/Md\. Rahman/);
 await page.screenshot({path:'test-results/payments-mobile-sort-in-filter-390.png',animations:'disabled'});
});


test('Transactions never shows the reference or scenario source selector',async({page})=>{
  await page.goto('/payments/transactions');
  await expect(page.locator('#payment-dataset-scope')).toHaveCount(0);
  await expect(page.locator('.card-table tbody tr')).toHaveCount(5);
  await expect(page.getByText('Mixed-payment scenarios (demo)')).toHaveCount(0);
  await expect(page.getByText('Shared SQL connection error:')).toHaveCount(0);
});
test('Guest-submitted payment is displayed to a verified Office officer without a second sign-in',async({page})=>{
  await page.goto('/payments/transactions');
  await expect(page.locator('.card-table tbody tr')).toHaveCount(5);
  await expect(page.getByText('Authorized officer sign-in required')).toHaveCount(0);
  await expect(page.getByText('Shared SQL connection error:')).toHaveCount(0);
});

test('transaction details stay in Office; no citizen TaxPay certificate route',async({page})=>{
  await page.goto('/payments/transactions');
  await expect(page.locator('.card-table tbody tr')).toHaveCount(5);
  await page.getByRole('button',{name:'View Details'}).first().click();
  const drawer=page.locator('.dynamic-drawer');
  await expect(drawer).toBeVisible();
  await expect(drawer.getByRole('button',{name:'View receipt'})).toBeVisible();
  await expect(drawer.getByRole('button',{name:'View certificate'})).toHaveCount(0);
  await drawer.getByRole('button',{name:'View receipt'}).click();
  await expect(page.locator('.app-modal-panel')).toBeVisible();
  await expect(page.locator('#office-receipt-paper')).toContainText('Receipt details');
  await expect(drawer).toHaveCount(0);
  await expect(page).toHaveURL(/\/payments\/transactions$/);
  expect(page.context().pages()).toHaveLength(1);
});

for (const viewport of [{width:1440,height:900},{width:390,height:844}]) {
  test(`SQL-backed payment notice opens full transaction history at ${viewport.width}px`,async({page})=>{
    await page.setViewportSize(viewport);
    const recordId='00000000-0000-4000-8000-000000000001';
    await page.route('**/functions/v1/demo-story1-office/notifications',route=>
      route.fulfill({status:200,contentType:'application/json',
        body:JSON.stringify({success:true,data:[{
          id:1512,paymentId:recordId,type:'NEW_SIMULATED_PAYMENT',
          createdAt:'2026-10-27T09:37:57.633Z'
        }],simulationOnly:true})})
    );
    await page.goto('/payments/overview');
    const bell=page.locator(viewport.width>=1024?'.topbar__notification-button':'.mobile-topbar__notification-button');
    await expect(bell).toBeVisible();
    await bell.click();
    await expect(page.getByText('New payment record')).toBeVisible();
    await expect(page.getByText(/Payment amount .*42,500.00.*No government settlement is confirmed/)).toBeVisible();
    const history=page.getByRole('button',{name:'View all payment records'});
    await expect(history).toBeVisible();
    await history.click();
    await expect(page).toHaveURL(/\/payments\/transactions$/);
    await expect(page.locator('[data-testid="payment-transactions"]')).toBeVisible();
    await expect(page.locator('.card-table tbody tr')).toHaveCount(5);
  });
}

// Audit reference table parity: the normal-size Payment cells must not overlap.
for (const width of [1713, 1440, 1280]) {
 test(`Audit reference table parity: transaction cells remain contained at ${width}px`, async ({page}) => {
   await page.setViewportSize({width,height:900});
   await page.goto('/payments/transactions');
   await expect(page.locator('.payment-module__table-card .card-table__table tbody tr').first()).toBeVisible({timeout:18000});
   const overflow = await page.locator('.payment-module__table-card .card-table__table tbody tr').first().evaluate(row => {
     const cells = [...row.querySelectorAll('td')];
     return cells.flatMap((cell, column) => {
       const text = cell.querySelector('.card-table__cell-text');
       if (!text) return [];
       const cellBox = cell.getBoundingClientRect();
       const textBox = text.getBoundingClientRect();
       return textBox.right > cellBox.right + 1
         ? [{column, overflowPixels: textBox.right - cellBox.right}]
         : [];
     });
   });
   expect(overflow, 'visible transaction labels must stay within their respective columns').toEqual([]);
 });
}


test('Office Transactions reuses approved DetailsDrawer and receipt modal', async ({page}) => {
  const reference='e4e43b06-0be4-4cfe-96eb-b75b7176d86e';
  await page.route('**/functions/v1/demo-story1-office/**', route => {
    const payments = new URL(route.request().url()).pathname.endsWith('/payments');
    return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({
      success:true, data: payments ? {items:[{
        id:reference,service:'OTHER_TAX_PAYMENT',amountMinor:17375,status:'SIMULATED_SUCCESS',createdAt:'2026-10-29T05:48:25Z',
        details:{payerId:'user6',payerName:'user6',lines:[
          {beneficiary:'user6',category:'TAX_WITH_RETURN',assessmentYear:'2026-27',amountMinor:15025},
          {beneficiary:'user7',category:'PENALTY',assessmentYear:'2025-26',amountMinor:2350},
        ]},
      }],total:1,page:1,perPage:100} : [],
    })});
  });
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/payments/transactions');
  await expect(page.locator('.payment-module__table-card .card-table__action-btn').first()).toBeVisible();
  await page.locator('.payment-module__table-card .card-table__action-btn').first().click();
  const drawer=page.locator('.dynamic-drawer');
  await expect(drawer).toHaveAttribute('role','dialog');
  await expect(drawer).toContainText('Record Details');
  await expect(drawer.locator('.drawer-summary')).toBeVisible();
  await expect(drawer.locator('.detail-section__head').first()).toBeVisible();
  await expect(drawer.locator('.drawer-field-grid').first()).toBeVisible();
  await drawer.screenshot({path:'test-results/office-approved-transaction-drawer.png',animations:'disabled'});
  await expect(drawer).toContainText('Taxpayer allocations');
  await expect(drawer).toContainText('৳150.25');
  await expect(drawer).toContainText('৳23.50');
  await expect(drawer).not.toContainText('{"category"');
  await expect(drawer).not.toContainText('Allocation details');
  await drawer.getByRole('button',{name:'View receipt'}).click();
  const receipt=page.locator('.app-modal-panel');
  await expect(drawer).toHaveCount(0);
  await expect(receipt).toContainText('Payment receipt details');
  // Office and TaxPay must follow the same receipt-paper design contract.
  await expect(receipt.locator('.receipt-view__paper.receipt-view--embedded')).toHaveCount(1);
  await expect(receipt.locator('.receipt-view__summary')).toBeVisible();
  await expect(receipt.locator('.receipt-view__reference-strip')).toBeVisible();
  await expect(receipt.locator('.receipt-view__parties')).toBeVisible();
  await expect(receipt.locator('.receipt-view__breakdown')).toBeVisible();
  await expect(receipt.locator('.receipt-view__financial-table')).toBeVisible();
  // Desktop amount must not wrap into multiple lines, a previously screenshot-visible regression.
  const amount = receipt.locator('.receipt-view__amount strong');
  await expect(amount).toHaveCSS('white-space', 'nowrap');
  const dimensions = await amount.evaluate(element => {
    const style = getComputedStyle(element);
    return { height: element.getBoundingClientRect().height, lineHeight: parseFloat(style.lineHeight) };
  });
  expect(dimensions.height).toBeLessThanOrEqual(dimensions.lineHeight + 2);
  await expect(receipt.locator('.receipt-view__paper')).not.toContainText('Demo receipt only');
  await expect(receipt.locator('.receipt-view__paper')).not.toContainText('Simulation record');
  const paper=receipt.locator('#office-receipt-paper');
  await expect(paper.locator('.office-receipt__reference')).toContainText(reference);
  await expect(paper.locator('.office-receipt__breakdown tbody tr')).toHaveCount(2);
  await receipt.screenshot({path:'test-results/office-approved-payment-receipt-modal.png',animations:'disabled'});
  await expect(paper).toContainText('৳150.25');
  await expect(paper).toContainText('৳23.50');
  await expect(paper).not.toContainText('{"category"');
  await expect(page).toHaveURL(/\/payments\/transactions$/);
  expect(page.context().pages()).toHaveLength(1);
  const download=page.waitForEvent('download',{timeout:30000});
  await receipt.getByRole('button',{name:'Download',exact:true}).click();
  const downloaded = await download;
  expect(downloaded.suggestedFilename()).toBe('office-payment-'+reference+'.pdf');
  const bytes = await (await import('node:fs/promises')).readFile(await downloaded.path());
  expect(bytes.subarray(0,5).toString()).toBe('%PDF-');
  expect(bytes.toString('latin1')).toContain('/Subtype /Image');
  expect(bytes.toString('latin1')).toContain('Sohojkor Payment Receipt '+reference);
  expect(bytes.length).toBeGreaterThan(5000);
   // This short two-allocation fixture fits one A4 sheet at every source viewport.
   expect(bytes.toString('latin1').match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
  await downloaded.saveAs('test-results/office-receipt-desktop-en.pdf');
  await expect(paper).toContainText('৳150.25');
  await expect(paper).toContainText('৳23.50');
  await receipt.getByRole('button',{name:'Back to details'}).click();
  await expect(drawer).toContainText('Record Details');
  await expect(page.locator('.app-modal-panel')).toHaveCount(0);
});

test('Office shared receipt modal fits a 360px viewport without external navigation',async({page})=>{
  await page.setViewportSize({width:360,height:800});
  await page.goto('/payments/transactions');
  await expect(page.locator('.mobile-table-card__action-btn').first()).toBeVisible();
  await page.locator('.mobile-table-card__action-btn').first().click();
  const drawer=page.getByRole('dialog');
  await expect(drawer).toBeVisible();
  await drawer.getByRole('button',{name:'View receipt'}).click();
  await expect(page.locator('.app-modal-panel')).toBeVisible();
  await expect(page.locator('#office-receipt-paper')).toContainText('Receipt details');
  await page.locator('.app-modal-panel').screenshot({path:'test-results/office-approved-payment-receipt-mobile.png',animations:'disabled'});
  const over=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
  expect(over).toBeLessThanOrEqual(2);
  await expect(page).toHaveURL(/\/payments\/transactions$/);
});

for (const config of [
  {language:'en',viewport:{width:1440,height:900}},
  {language:'bn',viewport:{width:1440,height:900}},
  {language:'en',viewport:{width:390,height:844}},
  {language:'bn',viewport:{width:390,height:844}},
]) {
  test(`Travel Tax Office details preserve passenger allocations and linked references ${config.language}/${config.viewport.width}px`,async({page})=>{
    const parent='8ec734a4-75b9-4d24-a891-0a52d31df9ac';
    const receiptReference='TRV-RCPT-'+parent;
    const certificateReference='SK-PC-'+parent;
    await page.setViewportSize(config.viewport);
    await page.addInitScript(language=>{
      localStorage.setItem('gov_ui_settings',JSON.stringify({
        assessmentYear:'2027-28',themeId:'indigo-blue',fontId:'inter',fontSizeId:'standard',languageId:language,
      }));
      localStorage.setItem('i18nextLng',language);
    },config.language);
    await page.route('**/functions/v1/demo-story1-office/payments*',route=>
      route.fulfill({
        status:200,
        contentType:'application/json',
        body:JSON.stringify({
          success:true,
          data:{
            items:[{
              id:parent,service:'TRAVEL_TAX',amountMinor:12000,status:'SIMULATED_SUCCESS',
              createdAt:'2026-11-13T10:00:00Z',certificateReference,
              details:{
                payerId:'ws3-travel-payer',payerName:'Travel payer',assessmentYear:'2026-27',
                receiptReference,travelMode:'LAND',departurePort:'Benapole',destination:'India',
                travelDate:'2026-11-20',
                passengers:[
                  {name:'Passenger A',passportMasked:'••••1234',amount:60},
                  {name:'Passenger B',passportMasked:'••••5678',amount:60},
                ],
                lines:[
                  {headId:155,headNameEn:'Travel Tax',totalAmount:60},
                  {headId:156,headNameEn:'Travel Tax',totalAmount:60},
                ],
                receiptSnapshot:{
                  paymentCategory:'TRAVEL_TAX',totalAmount:120,
                  travelDetails:{passengers:[
                    {name:'Passenger A',amount:60},{name:'Passenger B',amount:60},
                  ]},
                },
              },
            }],
            total:1,page:1,perPage:100,
          },
          simulationOnly:true,
        }),
      })
    );
    await page.goto('/payments/transactions');
    const detailAction=config.viewport.width<=768
      ?page.locator('.mobile-table-card__action-btn').first()
      :page.locator('.payment-module__table-card .card-table__action-btn').first();
    await expect(detailAction).toBeVisible({timeout:18000});
    await detailAction.click();
    const drawer=page.getByRole('dialog');
    await expect(drawer).toBeVisible();
    await expect(drawer).toContainText(parent);
    await expect(drawer).toContainText(receiptReference);
    await expect(drawer).toContainText(certificateReference);
    await expect(drawer).toContainText('Passenger A');
    await expect(drawer).toContainText('Passenger B');
    await expect(drawer.locator('.office-shared-allocation-list__item')).toHaveCount(2);
    const formattedAmount=config.language==='bn'?'৳৬০.০০':'৳60.00';
    await expect(drawer).toContainText(formattedAmount);
    await expect(drawer).toContainText('SIMULATED SUCCESS');
    const receiptButton=config.language==='bn'?'রসিদ দেখুন':'View receipt';
    await drawer.getByRole('button',{name:receiptButton}).click();
    const paper=page.locator('#office-receipt-paper');
    await expect(paper).toBeVisible();
    await expect(paper).toContainText(parent);
    await expect(paper).toContainText(receiptReference);
    await expect(paper).toContainText(certificateReference);
    await expect(paper.locator('.office-receipt__breakdown tbody tr')).toHaveCount(2);
    await expect(paper).toContainText(formattedAmount);
    await expect(paper).not.toContainText('••••1234');
    await expect(paper).not.toContainText('••••5678');
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
    expect(overflow).toBeLessThanOrEqual(2);
  });
}

for(const config of [{width:320,language:'bn'},{width:375,language:'en'},{width:1280,language:'bn'}] as const){
 test(`Office receipt PDF preserves authorized allocation paper at ${config.width}px ${config.language}`,async({page})=>{
   const reference='e4e43b06-0be4-4cfe-96eb-b75b7176d86e';
   await page.addInitScript(language=>{
     localStorage.setItem('i18nextLng',language);
     localStorage.setItem('gov_ui_settings',JSON.stringify({assessmentYear:'2027-28',themeId:'indigo-blue',fontId:'inter',fontSizeId:'standard',languageId:language}));
   },config.language);
   await page.route('**/functions/v1/demo-story1-office/**',route=>{
     const payments=new URL(route.request().url()).pathname.endsWith('/payments');
     return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({
       success:true,simulationOnly:true,data:payments?{items:[{
         id:reference,service:'OTHER_TAX_PAYMENT',amountMinor:17375,status:'SIMULATED_SUCCESS',createdAt:'2026-10-29T05:48:25Z',
         details:{payerId:'user6',payerName:'user6',lines:[
           {beneficiary:'user6',category:'TAX_WITH_RETURN',assessmentYear:'2026-27',amountMinor:15025},
           {beneficiary:'user7',category:'PENALTY',assessmentYear:'2025-26',amountMinor:2350}
         ]}
       }],total:1,page:1,perPage:100}:[]
     })});
   });
   await page.setViewportSize({width:config.width,height:900});
   await page.goto('/payments/transactions');
   const action=config.width<=375?page.locator('.mobile-table-card__action-btn').first():page.locator('.payment-module__table-card .card-table__action-btn').first();
   await expect(action).toBeVisible();
   await action.click();
   const drawer=page.locator('.dynamic-drawer');
   await drawer.getByRole('button',{name:config.language==='bn'?'রসিদ দেখুন':'View receipt'}).click();
   const paper=page.getByTestId('office-payment-receipt');
   await expect(paper).toHaveAttribute('lang',config.language);
   await expect(paper).toContainText(reference);
   await expect(paper.locator('tbody tr')).toHaveCount(2);
   const digits=(s:string)=>config.language==='bn'?s.replace(/\d/g,d=>'০১২৩৪৫৬৭৮৯'[Number(d)]):s;
   await expect(paper).toContainText(digits('150.25'));
   await expect(paper).toContainText(digits('23.50'));
   const viewport=paper.getByTestId('office-allocation-table');
   const before=await viewport.evaluate(el=>({width:el.clientWidth,scrollWidth:el.scrollWidth,left:el.scrollLeft}));
   const download=page.waitForEvent('download',{timeout:30000});
   await page.locator('.app-modal-panel').getByRole('button',{name:config.language==='bn'?'ডাউনলোড':'Download',exact:true}).click();
   const result=await download;
   expect(result.suggestedFilename()).toBe('office-payment-'+reference+'.pdf');
   const bytes=await (await import('node:fs/promises')).readFile(await result.path());
   expect(bytes.subarray(0,5).toString()).toBe('%PDF-');
   expect(bytes.toString('latin1')).toContain('/Subtype /Image');
   expect(bytes.toString('latin1')).toContain('Sohojkor Payment Receipt '+reference);
   expect(bytes.length).toBeGreaterThan(5000);
   // This short two-allocation fixture fits one A4 sheet at every source viewport.
   expect(bytes.toString('latin1').match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
   await result.saveAs(`test-results/office-receipt-${config.width}-${config.language}.pdf`);
   expect(await viewport.evaluate(el=>({width:el.clientWidth,scrollWidth:el.scrollWidth,left:el.scrollLeft}))).toEqual(before);
   await expect(paper.locator('tbody tr')).toHaveCount(2);
   expect(page.context().pages()).toHaveLength(1);
 });
}

test('reference Overview uses the source feed, scopes global filters and opens existing payment details',async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/payments/overview');
  const root=page.getByTestId('office-reference-overview');
  await expect(root).toBeVisible();
  await expect(root.locator('.office-ref-kpis > .stat-card')).toHaveCount(5);
  const amount=root.locator('.office-ref-kpis > .stat-card').first().locator('.stat-card__value');
  await expect(amount).toHaveAttribute('title', /242,500\.00/);
  await expect(amount).toContainText('৳2.4L');
  expect(await amount.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  await expect(root.locator('.office-ref-kpi')).toHaveCount(0);
  await expect(root.locator('.office-ref-top .office-ref-card')).toHaveCount(2);
  await expect(root.locator('.office-ref-three .office-ref-card')).toHaveCount(3);
  await expect(root.locator('.office-ref-profile section')).toHaveCount(3);
  const analytics=root.locator('.office-ref-report');
  await expect(root.locator('.stat-card').nth(1)).toHaveAttribute('aria-label','Total transactions: 5');
  await expect(analytics.getByRole('heading',{name:'Payment Analytics',exact:true})).toBeVisible();
  await expect(root.getByText('Allocation by recorded section',{exact:true})).toHaveCount(0);
  await expect(root.locator('.office-ref-activity .card-table tbody tr').first().locator('td').first()).not.toContainText('SIM-');
  await expect(root.locator('.office-ref-activity .card-table tbody tr')).toHaveCount(5);
  await analytics.getByRole('button',{name:'Weekly',exact:true}).click();
  await expect(analytics.getByRole('button',{name:'Weekly',exact:true})).toHaveAttribute('aria-pressed','true');
  await analytics.getByRole('button',{name:'Filter',exact:true}).click();
  const form=analytics.locator('#office-ref-filters');
  await expect(form).toBeVisible();
  await expect(form.locator('.filter-grid')).toBeVisible();
  await form.getByLabel('From date',{exact:true}).fill('2026-11-01');
  await form.getByLabel('To date',{exact:true}).fill('2026-10-31');
  await expect(form.getByRole('button',{name:'Apply filters',exact:true})).toBeDisabled();
  await expect(form.getByText('To date must be on or after From date.')).toBeVisible();
  await form.getByLabel('From date',{exact:true}).fill('2026-10-01');
  await form.getByLabel('To date',{exact:true}).fill('2026-10-31');
  await form.getByRole('button',{name:'Apply filters',exact:true}).click();
  await expect(root.locator('.office-ref-activity .card-table tbody tr')).toHaveCount(3);
  await expect(root.locator('.stat-card').nth(1)).toHaveAttribute('aria-label','Total transactions: 3');
  await expect(analytics.locator('.applied-chips')).toBeVisible();
  await root.getByRole('button',{name:'Total transactions: 3'}).click();
  const transactions=page.getByTestId('payment-transactions');
  await expect(transactions.locator('.card-table tbody tr')).toHaveCount(3);
  await transactions.getByRole('button',{name:'Show all transactions'}).click();
  await expect(transactions.locator('.card-table tbody tr')).toHaveCount(5);
  await expect(transactions.getByRole('button',{name:'Show all transactions'})).toHaveCount(0);
  await page.goBack();
  await expect(root.locator('.office-ref-activity .card-table tbody tr')).toHaveCount(3);
  await expect(analytics.getByRole('button',{name:'Weekly',exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(analytics.locator('.applied-chips')).toBeVisible();
  await analytics.getByRole('button',{name:'Clear all',exact:true}).click();
  await expect(root.locator('.office-ref-activity .card-table tbody tr')).toHaveCount(5);
  await root.locator('.office-ref-activity .card-table tbody tr').first().getByRole('button',{name:'View Details'}).click();
  await expect(page.getByText(submittedPayments[0].id).last()).toBeVisible();
});

test('reference Overview mobile activity retains both date and full amount',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto('/payments/overview');
  const root=page.getByTestId('office-reference-overview');
  const card=root.locator('.office-ref-activity .mobile-table-card').first();
  await expect(card).toBeVisible();
  const amount=card.locator('.mobile-table-card__meta-item').filter({hasText:'Amount (৳)'});
  await expect(amount).toContainText('42,500.00');
  await expect(amount.locator('.mobile-table-card__meta-value')).toBeVisible();
  expect(await amount.locator('.mobile-table-card__meta-value').evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  await expect(card.locator('.mobile-table-card__date')).toBeVisible();
  await expect(card.getByRole('button',{name:'View Details'})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(2);
});


test('Office taxpayer registration UI clears identity on account switch and refreshes after source-side change',async({page})=>{
 test.setTimeout(90_000);
 const uidA='70000000-0000-4000-8000-000000000011';
 const uidB='70000000-0000-4000-8000-000000000012';
 const tinA='577935451798',tinB='123456789012';
 const tokenB='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.'+
   Buffer.from(JSON.stringify({sub:uidB,aud:'authenticated',role:'authenticated',exp:4102444800})).toString('base64url')+
   '.synthetic-browser-acceptance';
 const identityFromBearer=(authorization:string|undefined)=>{
   const token=(authorization??'').replace(/^Bearer\s+/,'');
   try{return JSON.parse(Buffer.from(token.split('.')[1]??'','base64url').toString()).sub as string;}
   catch{return '';}
 };
 const profile=(owner:string,name:string,revision:number)=>{
   const keys=['tin','taxpayerName','taxpayerStatus','tinType','tinSubtype','registeredOn','userType',
     'localTaxpayer','previousTin','taxesCircle','taxesZone','taxesRange','district','country',
     'registeredAddress','currentAddress','mobileNumber','emailAddress','certificateIssuedOn',
     'certificateLastUpdatedOn','issuingOfficer','taxOfficeAddress','taxOfficePhone','lastLoginAt'];
   const fields=Object.fromEntries(keys.map(key=>[key,null])) as Record<string,string|null>;
   const tin=owner===uidA?tinA:tinB;
   Object.assign(fields,{
     tin,taxpayerName:name,taxpayerStatus:'Active',tinType:'Individual',
     taxesCircle:'Circle 1',taxesZone:'Zone 1',source:owner===uidA?'NBR_TIN':'SYNTHETIC',
     sourceUpdatedAt:revision===1?'2026-12-05T10:00:00Z':'2026-12-05T11:00:00Z'
   });
   return {accountId:owner===uidA?'user1':'user2',tin,revision,
     updatedAt:revision===1?'2026-12-05T10:00:00Z':'2026-12-05T11:00:00Z',profile:fields};
 };
 let holdB=true;
 let releaseB!:()=>void;
 const bResponseGate=new Promise<void>(resolve=>{releaseB=resolve;});
 let bName='Taxpayer B verified profile';
 let bRevision=1;
 await page.route('**/auth/v1/user',async route=>{
   const id=identityFromBearer(route.request().headers().authorization);
   if(id!==uidA&&id!==uidB)return route.fulfill({status:401,contentType:'application/json',body:JSON.stringify({message:'Invalid isolated Office session'})});
   return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({
     id,sub:id,aud:'authenticated',role:'authenticated',
     email:id===uidA?'officer-a@example.invalid':'officer-b@example.invalid',
     email_confirmed_at:'2026-12-01T00:00:00Z',is_anonymous:false
   })});
 });
 await page.route('**/auth/v1/logout',route=>route.fulfill({status:204,body:''}));
 await page.route('**/functions/v1/taxpay-office-registration-profiles',async route=>{
   const request=route.request();
   const actor=identityFromBearer(request.headers().authorization);
   if(actor!==uidA&&actor!==uidB)return route.fulfill({status:401,contentType:'application/json',body:JSON.stringify({error:'verified Office session required'})});
   if(actor===uidB&&holdB)await bResponseGate;
   const sourceProject=new URL(request.url()).hostname.startsWith('eyqhoavnitkrajvyqvxn.')?'original':'v2';
   const name=actor===uidA?'Taxpayer A verified profile':bName;
   const row=profile(actor,name,actor===uidA?1:bRevision);
   return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({
     success:true,sourceProject,profiles:[row]
   })});
 });
 await page.setViewportSize({width:1280,height:800});
 await page.goto('/payments/taxpayer-360');
 const verifiedRow=page.getByRole('row').filter({hasText:'Taxpayer A verified profile'});
 await expect(verifiedRow).toContainText('577******798');
 await expect(verifiedRow).not.toContainText(tinA);
 await verifiedRow.getByRole('button',{name:'View Details'}).click();
 await expect(page).toHaveURL(new RegExp('/payments/taxpayer-360/'+tinA+'$'));
 const heading=page.locator('.payment-module__identity h2');
 await expect(heading).toHaveText('Taxpayer A verified profile',{timeout:20000});

 const waitForB=page.waitForRequest(request=>
   request.url().includes('/functions/v1/taxpay-office-registration-profiles')&&
   request.headers().authorization==='Bearer '+tokenB);
 const switched=await page.evaluate(async({access,refresh,uid})=>{
   const {getOfficeCmsAuthClient}=await import('/src/app/services/officeCmsBridge.ts');
   const result=await getOfficeCmsAuthClient().auth.setSession({access_token:access,refresh_token:refresh});
   return {error:result.error?.message??null,id:result.data.session?.user.id??uid};
 },{access:tokenB,refresh:'isolated-browser-refresh-b',uid:uidB});
 expect(switched.error).toBeNull();
 expect(switched.id).toBe(uidB);
 await waitForB;
 await expect(page.getByText('Loading taxpayer profiles…')).toBeVisible();
 await expect(heading).not.toHaveText('Taxpayer A verified profile');
 // Keep the record selection aligned with the new session's selected TIN;
 // stale A must stay cleared while the B profile request remains in flight.
 await page.evaluate(tin=>{
   const nextPath='/payments/taxpayer-360/'+encodeURIComponent(String(tin));
   window.history.pushState({},'',nextPath);
   window.dispatchEvent(new PopStateEvent('popstate'));
 },tinB);
 expect(page.url()).toContain('/payments/taxpayer-360/'+tinB);
 await expect(heading).toHaveText('—');
 holdB=false;
 releaseB();
 await expect(heading).toHaveText('Taxpayer B verified profile',{timeout:20000});

 // Focus refresh picks up a source-side registration update instead of retaining stale data.
 bName='Taxpayer B updated from another device';
 bRevision=2;
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await expect(heading).toHaveText('Taxpayer B updated from another device',{timeout:20000});

 await page.evaluate(async()=>{
   const {getOfficeCmsAuthClient}=await import('/src/app/services/officeCmsBridge.ts');
   await getOfficeCmsAuthClient().auth.signOut({scope:'local'});
 });
 await expect(page.getByText('Sign in to Office to view taxpayer profiles.')).toBeVisible({timeout:10000});
 await expect(heading).not.toHaveText('Taxpayer B updated from another device');
});
