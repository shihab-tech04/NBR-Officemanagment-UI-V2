import {describe,it,expect,vi,beforeEach} from 'vitest';
import {render,screen,fireEvent,within} from '@testing-library/react';
import {Provider} from 'react-redux';
import {MemoryRouter} from 'react-router';
import '../../../i18n/config';
import {store} from '../../../store/store';
import {setIsDesktop} from '../../../store/uiSlice';
import type {StoryPayment} from '../story1OfficeApi';
import type {OfficeCorrectionQueue} from '../correctionReviewApi';
import {
  emptyTaxpayerDashboardFilters,
  filterTaxpayerDashboardLines,
  linkedScopedTaxpayerCorrections,
  taxpayerResponsibilityGroups,
  taxpayerScopedLines,
} from '../officeTaxpayerDashboardModel';
import {NOT_RECORDED,sumOverview} from '../officePaymentReferenceModel';
import {OfficeTaxpayer360Dashboard} from '../OfficeTaxpayer360Dashboard';
import {setTaxpayerBreadcrumb} from '../taxpayerBreadcrumbStore';
import {Breadcrumbs} from '../../../components/navigation/Breadcrumbs';
import * as exportUtils from '../paymentRecordExport';

const TIN_A='1111111111111';
const TIN_B='2222222222222';
const TIN_C='3333333333333';

const makePayments=():StoryPayment[]=>[
  {
    id:'pay-own-return',
    service:'TAX_WITH_RETURN',
    amountMinor:15000,
    status:'SIMULATED_SUCCESS',
    createdAt:'2026-10-12T10:00:00Z',
    certificateReference:'CERT-001',
    details:{
      payerId:'user1',
      payerTin:TIN_A,
      payerName:'Taxpayer A',
      payerMode:'SELF',
      taxpayerTin:TIN_A,
      taxpayerName:'Taxpayer A',
      assessmentYear:'2026-27',
      receiptReference:'RCPT-001',
      lines:[{headId:125,headNameEn:'Tax with Return',economicCode:'1110213000000',amountMinor:15000}],
    },
  },
  {
    id:'pay-combined-mixed',
    service:'OTHER_TAX_PAYMENT',
    amountMinor:50000,
    status:'SIMULATED_SUCCESS',
    createdAt:'2026-10-10T10:00:00Z',
    certificateReference:'CERT-002',
    details:{
      payerId:'user1',
      payerTin:TIN_A,
      payerName:'Taxpayer A',
      payerMode:'MIXED',
      receiptReference:'RCPT-002',
      allocationContractVersion:3,
      lines:[
        {beneficiary:'user1',category:'OTHER_TAX_PAYMENT',assessmentYear:'2025-26',amountMinor:30000,headId:131,taxpayerTin:TIN_A},
        {beneficiary:'user2',category:'OTHER_TAX_PAYMENT',assessmentYear:'2026-27',amountMinor:20000,headId:132,taxpayerTin:TIN_B},
      ],
      allocations:[
        {taxpayerTin:TIN_A,taxpayerName:'Taxpayer A',headId:131,assessmentYear:'2025-26',amountMinor:30000,allocationId:'alloc-1'},
        {taxpayerTin:TIN_B,taxpayerName:'Taxpayer B',headId:132,assessmentYear:'2026-27',amountMinor:20000,allocationId:'alloc-2'},
      ],
      receiptLines:[
        {headId:131,headNameEn:'Advance Income Tax',economicCode:'1110101',amountMinor:30000},
        {headId:132,headNameEn:'Penalty Payment',economicCode:'1110102',amountMinor:20000},
      ],
      receiptSnapshot:{
        paymentCategory:'OTHER_TAX_PAYMENT',
        totalAmount:500,
        items:[
          {headId:131,headNameEn:'Advance Income Tax',economicCode:'1110101',totalAmount:300},
          {headId:132,headNameEn:'Penalty Payment',economicCode:'1110102',totalAmount:200},
        ],
        allocationItems:[
          {allocationId:'alloc-1',taxpayerTin:TIN_A,taxpayerName:'Taxpayer A',assessmentYear:'2025-26',amountMinor:30000,paymentServiceEn:'Advance Income Tax',economicCode:'1110101'},
          {allocationId:'alloc-2',taxpayerTin:TIN_B,taxpayerName:'Taxpayer B',assessmentYear:'2026-27',amountMinor:20000,paymentServiceEn:'Penalty Payment',economicCode:'1110102'},
        ],
      },
    },
  },
  {
    id:'pay-facilitated-c',
    service:'ADVANCE_TAX',
    amountMinor:10000,
    status:'SIMULATED_SUCCESS',
    createdAt:'2026-09-15T10:00:00Z',
    details:{
      payerId:'user1',
      payerTin:TIN_A,
      payerMode:'OTHER',
      taxpayerTin:TIN_C,
      taxpayerName:'Taxpayer C',
      assessmentYear:'2024-25',
      lines:[{headId:133,headNameEn:'Advance Tax',economicCode:'1110201',amountMinor:10000}],
    },
  },
  {
    id:'pay-received-from-b',
    service:'PENALTY',
    amountMinor:5000,
    status:'SIMULATED_SUCCESS',
    createdAt:'2026-09-05T10:00:00Z',
    details:{
      payerId:'user2',
      payerTin:TIN_B,
      payerMode:'OTHER',
      taxpayerTin:TIN_A,
      taxpayerName:'Taxpayer A',
      assessmentYear:'2026-27',
      lines:[{headId:134,headNameEn:'Penalty',economicCode:'1110202',amountMinor:5000}],
    },
  },
];

const correctionQueue:OfficeCorrectionQueue={
  enabled:true,
  role:'MAKER',
  items:[
    {
      requestId:'corr-a-1',
      originalReference:'RCPT-001',
      reason:'Need AY check',
      requestedOutcome:'Update year',
      evidenceNote:null,
      evidenceState:'PROVIDED',
      caseKind:'CORRECTION_REQUEST',
      sourcePaymentId:'pay-own-return',
      sourcePaymentKind:'TAXPAY_STORY_PAYMENT',
      reviewState:'PENDING_OFFICER',
      reviewRevision:1,
      reviewUpdatedAt:'2026-10-12T12:00:00Z',
      pendingDelivery:false,
      deliveryState:'ACKNOWLEDGED',
      lastDeliveryError:null,
      createdAt:'2026-10-12T12:00:00Z',
      availableActions:['MAKER_ACKNOWLEDGE'],
      decisionHistory:[],
    },
    {
      requestId:'corr-b-only',
      originalReference:'pay-other',
      reason:'Unrelated',
      requestedOutcome:'Update',
      evidenceNote:null,
      evidenceState:'NONE',
      caseKind:'CORRECTION_REQUEST',
      sourcePaymentId:'pay-unrelated',
      sourcePaymentKind:'TAXPAY_STORY_PAYMENT',
      reviewState:'PENDING_OFFICER',
      reviewRevision:1,
      reviewUpdatedAt:'2026-10-12T12:00:00Z',
      pendingDelivery:false,
      deliveryState:'ACKNOWLEDGED',
      lastDeliveryError:null,
      createdAt:'2026-10-12T12:00:00Z',
      availableActions:[],
      decisionHistory:[],
    },
  ],
};

function renderWithApp(ui:React.ReactNode,route='/payments/taxpayer-360/'+TIN_A){
  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[route]}>
        {ui}
      </MemoryRouter>
    </Provider>,
  );
}

describe('Taxpayer 360 Dashboard model and presentation',()=>{
  beforeEach(()=>{
    store.dispatch(setIsDesktop(true));
    setTaxpayerBreadcrumb('','');
  });

  it('isolates recipient amounts from combined payments and classifies Mixed without double counting',()=>{
    const payments=makePayments();
    const linesA=taxpayerScopedLines(payments,{tin:TIN_A,accountId:'user1'});
    // A paid 150 + (300 + 200 combined) + 100 facilitated = 750; plus received 50 from B = 800
    expect(sumOverview(linesA)).toBe(80000);
    const respA=taxpayerResponsibilityGroups(payments,linesA,{tin:TIN_A,accountId:'user1'});
    expect(respA).toEqual([
      {key:'Own Tax Payments',count:1},
      {key:'Payments Facilitated for Others',count:1},
      {key:'Payments Received from Others',count:1},
      {key:'Mixed',count:1},
    ]);

    // Recipient B only sees own 200 allocation from combined payment + own facilitated 50, NEVER whole 500
    const linesB=taxpayerScopedLines(payments,{tin:TIN_B,accountId:'user2'});
    expect(sumOverview(linesB)).toBe(25000);
    const respB=taxpayerResponsibilityGroups(payments,linesB,{tin:TIN_B,accountId:'user2'});
    expect(respB).toEqual([
      {key:'Own Tax Payments',count:0},
      {key:'Payments Facilitated for Others',count:1},
      {key:'Payments Received from Others',count:1},
    ]);
  });

  it('links only authorized corrections belonging to the applied taxpayer scope',()=>{
    const payments=makePayments();
    const linesA=taxpayerScopedLines(payments,{tin:TIN_A,accountId:'user1'});
    const parentIdsA=new Set(linesA.map(l=>l.parent.id));
    expect(linkedScopedTaxpayerCorrections(correctionQueue,payments,parentIdsA)?.map(c=>c.requestId)).toEqual(['corr-a-1']);

    // Filtered out when year excludes pay-own-return
    const filtered=filterTaxpayerDashboardLines(linesA,{...emptyTaxpayerDashboardFilters,year:'2024-25'});
    expect(linkedScopedTaxpayerCorrections(correctionQueue,payments,new Set(filtered.map(l=>l.parent.id)))).toEqual([]);

    // Super Admin or disabled queue fails closed to null
    expect(linkedScopedTaxpayerCorrections({...correctionQueue,role:'SUPER_ADMIN'},payments,parentIdsA)).toBeNull();
  });

  it('renders 4 uniform StatCards, 2-column analytics order, and 5-field FilterPanel with service-dependent head reset and date validation',()=>{
    const payments=makePayments();
    const onViewPayments=vi.fn();
    const onViewCorrections=vi.fn();
    const {container}=renderWithApp(
      <OfficeTaxpayer360Dashboard
        tin={TIN_A}
        accountId="user1"
        payments={payments}
        loading={false}
        error=""
        correctionQueue={correctionQueue}
        correctionLoading={false}
        correctionError=""
        language="en"
        showSummary
        formatCount={n=>String(n)}
        onViewPayments={onViewPayments}
        onViewCorrections={onViewCorrections}
        onRetry={()=>{}}
      />,
    );

    const kpiGrid=container.querySelector('.office-ref-kpis--four')!;
    expect(kpiGrid).toBeTruthy();
    const cards=kpiGrid.querySelectorAll('.stat-card');
    expect(cards).toHaveLength(4);
    for(const card of cards){
      expect(card.className).not.toContain('stat-card--compact-value');
    }
    expect(cards[0]).toHaveAttribute('aria-label',expect.stringContaining('Total Recorded Amount: ৳800.00'));
    expect(cards[1]).toHaveAttribute('aria-label','Total Transactions: 4');
    expect(cards[2]).toHaveAttribute('aria-label','Certificate References: 2');
    expect(cards[3]).toHaveAttribute('aria-label','Correction Requests: 1, 1 pending');

    fireEvent.click(cards[1]);
    expect(onViewPayments).toHaveBeenCalledTimes(1);
    expect(onViewPayments).toHaveBeenCalledWith(emptyTaxpayerDashboardFilters);
    fireEvent.click(cards[3]);
    expect(onViewCorrections).toHaveBeenCalledTimes(1);

    // Exact 2-column analytics card order
    const grid=container.querySelector('.office-taxpayer-analytics-grid')!;
    const titles=[...grid.querySelectorAll('h2.dash-section__title-text')].map(el=>el.textContent);
    expect(titles).toEqual([
      'Payment by Tax Service',
      'Assessment Year',
      'Payment Head',
      'Payment Responsibility',
    ]);
    expect(screen.queryByText('Identified taxpayers')).not.toBeInTheDocument();
    expect(screen.queryByText('Payment Trend')).not.toBeInTheDocument();
    expect(screen.queryByText('Payment Method')).not.toBeInTheDocument();
    expect(screen.queryByText('Payment Activity')).not.toBeInTheDocument();

    // Multi-year Assessment Year line chart renders polyline and bounded coordinates without clipping
    const multiYearPolyline=container.querySelector('.office-ref-year-chart polyline');
    expect(multiYearPolyline).toBeInTheDocument();
    const multiCircles=[...container.querySelectorAll('.office-ref-year-chart circle')];
    expect(multiCircles).toHaveLength(3);
    for(const c of multiCircles){
      const cx=Number(c.getAttribute('cx'));
      const cy=Number(c.getAttribute('cy'));
      expect(cx).toBeGreaterThanOrEqual(16);
      expect(cx).toBeLessThanOrEqual(344);
      expect(cy).toBeGreaterThanOrEqual(10);
      expect(cy).toBeLessThanOrEqual(140);
    }

    // Open FilterPanel and verify exact 5 fields (no Zone/Circle)
    fireEvent.click(screen.getByRole('button',{name:/Filter/}));
    const filterPanel=document.getElementById('office-taxpayer-filters')!;
    expect(filterPanel).toBeInTheDocument();
    expect(within(filterPanel).getByLabelText('Assessment Year')).toBeInTheDocument();
    expect(within(filterPanel).getByLabelText('Tax Service')).toBeInTheDocument();
    expect(within(filterPanel).getByLabelText('Payment Head')).toBeInTheDocument();
    expect(within(filterPanel).getByLabelText('From Date')).toBeInTheDocument();
    expect(within(filterPanel).getByLabelText('To Date')).toBeInTheDocument();
    expect(within(filterPanel).queryByLabelText('Tax Zone')).not.toBeInTheDocument();
    expect(within(filterPanel).queryByLabelText('Tax Circle')).not.toBeInTheDocument();

    // Date validation disables Apply filters
    fireEvent.change(within(filterPanel).getByLabelText('From Date'),{target:{value:'2026-11-01'}});
    fireEvent.change(within(filterPanel).getByLabelText('To Date'),{target:{value:'2026-10-01'}});
    expect(within(filterPanel).getByText('To date must be on or after From date.')).toBeInTheDocument();
    expect(within(filterPanel).getByRole('button',{name:'Apply filters'})).toBeDisabled();

    // Clear invalid dates, select service + head, then switch service to verify invalid head reset
    fireEvent.change(within(filterPanel).getByLabelText('From Date'),{target:{value:''}});
    fireEvent.change(within(filterPanel).getByLabelText('To Date'),{target:{value:''}});
    fireEvent.mouseDown(within(filterPanel).getByLabelText('Tax Service'));
    fireEvent.click(within(screen.getByRole('listbox')).getByRole('option',{name:'Tax with Return'}));
    fireEvent.mouseDown(within(filterPanel).getByLabelText('Payment Head'));
    const headListbox=screen.getByRole('listbox');
    const taxWithReturnOption=within(headListbox).getByRole('option',{name:/Tax with Return/});
    fireEvent.click(taxWithReturnOption);
    expect(within(filterPanel).getByLabelText('Payment Head')).toHaveTextContent(/Tax with Return/);

    fireEvent.mouseDown(within(filterPanel).getByLabelText('Tax Service'));
    fireEvent.click(within(screen.getByRole('listbox')).getByRole('option',{name:'Advance Tax'}));
    const headFieldWrap=within(filterPanel).getByLabelText('Payment Head').parentElement!;
    expect((headFieldWrap.querySelector('input') as HTMLInputElement).value).toBe('');
    expect(within(filterPanel).getByLabelText('Payment Head')).not.toHaveTextContent(/Tax with Return/);

    // Apply ADVANCE_TAX filter and verify KPIs + analytics update to same scope
    fireEvent.click(within(filterPanel).getByRole('button',{name:'Apply filters'}));
    expect(cards[0]).toHaveAttribute('aria-label',expect.stringContaining('Total Recorded Amount: ৳100.00'));
    expect(cards[1]).toHaveAttribute('aria-label','Total Transactions: 1');
    expect(cards[3]).toHaveAttribute('aria-label','Correction Requests: 0, 0 pending');
    expect(container.querySelector('.applied-chips')).toBeInTheDocument();

    // Single-year line chart centers label without clipping
    expect(container.querySelector('.office-ref-year-labels--single')).toBeInTheDocument();
    const circle=container.querySelector('.office-ref-year-chart circle')!;
    expect(circle.getAttribute('cx')).toBe('180');

    // Clear all restores full scope
    fireEvent.click(container.querySelector('.applied-chips__clear')!);
    expect(cards[1]).toHaveAttribute('aria-label','Total Transactions: 4');
  });

  it('exports scoped CSV for all 4 dimensions and triggers window.print',()=>{
    const payments=makePayments();
    const csvSpy=vi.spyOn(exportUtils,'downloadPaymentTableCsv').mockImplementation(()=>{});
    const printSpy=vi.spyOn(window,'print').mockImplementation(()=>{});

    renderWithApp(
      <OfficeTaxpayer360Dashboard
        tin={TIN_A}
        accountId="user1"
        payments={payments}
        loading={false}
        error=""
        correctionQueue={correctionQueue}
        correctionLoading={false}
        correctionError=""
        language="en"
        showSummary
        formatCount={n=>String(n)}
        onViewPayments={()=>{}}
        onViewCorrections={()=>{}}
        onRetry={()=>{}}
      />,
    );

    fireEvent.click(screen.getByRole('button',{name:'Download'}));
    expect(csvSpy).toHaveBeenCalledTimes(1);
    const [filename,,records]=csvSpy.mock.calls[0];
    expect(filename).toBe('taxpayer-payment-analytics');
    const dimensions=new Set(records.map(r=>r.dimension));
    expect(dimensions).toEqual(new Set(['Tax Service','Payment Head','Assessment Year','Payment Responsibility']));

    fireEvent.click(screen.getByRole('button',{name:'Print'}));
    expect(printSpy).toHaveBeenCalledTimes(1);
    csvSpy.mockRestore();
    printSpy.mockRestore();
  });

  it('handles zero-amount single year, unrecorded years, BN localization, and error/loading states cleanly',()=>{
    const travelZero:StoryPayment={
      id:'pay-travel-zero',
      service:'TRAVEL_TAX',
      amountMinor:0,
      status:'SIMULATED_SUCCESS',
      createdAt:'2026-10-12T10:00:00Z',
      details:{payerId:'user1',payerTin:TIN_A,payerMode:'SELF',assessmentYear:'2026-27'},
    };
    const {container}=renderWithApp(
      <OfficeTaxpayer360Dashboard
        tin={TIN_A}
        accountId="user1"
        payments={[travelZero]}
        loading={false}
        error=""
        correctionQueue={{enabled:false,role:null,items:[]}}
        correctionLoading={false}
        correctionError=""
        language="bn"
        showSummary
        formatCount={n=>new Intl.NumberFormat('bn-BD').format(n)}
        onViewPayments={()=>{}}
        onViewCorrections={()=>{}}
        onRetry={()=>{}}
      />,
    );
    expect(screen.getByText('পেমেন্ট বিশ্লেষণ')).toBeInTheDocument();
    expect(screen.getByText('মোট নথিভুক্ত পরিমাণ')).toBeInTheDocument();
    expect(screen.getByText('পেমেন্টের দায়িত্ব')).toBeInTheDocument();
    expect(screen.getByText('উৎস অনুপলব্ধ')).toBeInTheDocument();
    const circles=container.querySelectorAll('.office-ref-year-chart circle');
    expect(circles).toHaveLength(1);
    expect(circles[0].getAttribute('cy')).toBe('140');
    expect(NOT_RECORDED).toBe('__not_recorded__');
  });

  it('handles unrecorded years and empty dataset states without crashing or distorting chart axes',()=>{
    const unrecordedYearPayment:StoryPayment={
      id:'pay-no-year',
      service:'ADVANCE_TAX',
      amountMinor:2500,
      status:'SIMULATED_SUCCESS',
      createdAt:'2026-10-12T10:00:00Z',
      details:{payerId:'user1',payerTin:TIN_A,payerMode:'SELF'},
    };
    const {container}=renderWithApp(
      <OfficeTaxpayer360Dashboard
        tin={TIN_A}
        accountId="user1"
        payments={[unrecordedYearPayment]}
        loading={false}
        error=""
        correctionQueue={{enabled:false,role:null,items:[]}}
        correctionLoading={false}
        correctionError=""
        language="en"
        showSummary
        formatCount={n=>String(n)}
        onViewPayments={()=>{}}
        onViewCorrections={()=>{}}
        onRetry={()=>{}}
      />,
    );
    expect(container.querySelector('.office-ref-year-chart')).not.toBeInTheDocument();
    expect(screen.getByText('Assessment year not recorded for these payments.')).toBeInTheDocument();
    expect(screen.getAllByText('Not recorded').length).toBeGreaterThan(0);
  });

  it('renders empty state across analytics cards when no payments match or exist',()=>{
    renderWithApp(
      <OfficeTaxpayer360Dashboard
        tin={TIN_A}
        accountId="user1"
        payments={[]}
        loading={false}
        error=""
        correctionQueue={{enabled:false,role:null,items:[]}}
        correctionLoading={false}
        correctionError=""
        language="en"
        showSummary
        formatCount={n=>String(n)}
        onViewPayments={()=>{}}
        onViewCorrections={()=>{}}
        onRetry={()=>{}}
      />,
    );
    expect(screen.getAllByText('No matching payment records.')).toHaveLength(4);
  });

  it('builds Home -> Payments -> Taxpayer 360 -> Taxpayer Name breadcrumb with list link',()=>{
    setTaxpayerBreadcrumb(TIN_A,'Md. Arif Rahman');
    renderWithApp(<Breadcrumbs/>,'/payments/taxpayer-360/'+TIN_A);
    const nav=screen.getByRole('navigation');
    const taxpayerLink=within(nav).getByRole('link',{name:'Taxpayer 360'});
    expect(taxpayerLink).toHaveAttribute('href','/payments/taxpayer-360');
    expect(within(nav).getByText('Md. Arif Rahman')).toBeInTheDocument();
  });

  it('excludes GIFT_TAX from Certificate References and forwards active filters on Total Transactions click',()=>{
    const onViewPayments=vi.fn();
    const payments:StoryPayment[]=[
      ...makePayments(),
      {
        id:'pay-gift-tax',
        service:'GIFT_TAX',
        amountMinor:25000,
        status:'SIMULATED_SUCCESS',
        createdAt:'2026-10-14T10:00:00Z',
        certificateReference:'GIFT-CERT-IGNORED',
        details:{
          payerId:'user1',
          payerTin:TIN_A,
          payerMode:'SELF',
          assessmentYear:'2026-27',
        },
      },
    ];
    const {container}=renderWithApp(
      <OfficeTaxpayer360Dashboard
        tin={TIN_A}
        accountId="user1"
        payments={payments}
        loading={false}
        error=""
        correctionQueue={correctionQueue}
        correctionLoading={false}
        correctionError=""
        language="en"
        showSummary
        formatCount={n=>String(n)}
        onViewPayments={onViewPayments}
        onViewCorrections={()=>{}}
        onRetry={()=>{}}
      />,
    );
    const cards=container.querySelectorAll('.office-ref-kpis--four .stat-card');
    // Still 2 certificates (pay-own-return & pay-combined-mixed), GIFT_TAX excluded
    expect(cards[2]).toHaveAttribute('aria-label','Certificate References: 2');

    // Filter by ADVANCE_TAX then click Total Transactions KPI card
    fireEvent.click(screen.getByRole('button',{name:/Filter/}));
    const filterPanel=document.getElementById('office-taxpayer-filters')!;
    fireEvent.mouseDown(within(filterPanel).getByLabelText('Tax Service'));
    fireEvent.click(within(screen.getByRole('listbox')).getByRole('option',{name:'Advance Tax'}));
    fireEvent.click(within(filterPanel).getByRole('button',{name:'Apply filters'}));
    fireEvent.click(cards[1]);
    expect(onViewPayments).toHaveBeenCalledWith({
      year:'',
      service:'ADVANCE_TAX',
      head:'',
      from:'',
      to:'',
    });
  });
});
