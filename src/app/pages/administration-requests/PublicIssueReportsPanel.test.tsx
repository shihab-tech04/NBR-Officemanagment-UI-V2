import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PublicIssueReportsPanel } from './PublicIssueReportsPanel';
import { callOfficeCmsBridge } from '../../services/officeCmsBridge';

const language=vi.hoisted(()=>({value:'en'}));
vi.mock('react-i18next',()=>({useTranslation:()=>({i18n:{language:language.value}})}));
afterEach(()=>{language.value='en';});
vi.mock('../../services/officeCmsBridge',()=>({callOfficeCmsBridge:vi.fn()}));
const row = {
  id:'12345678-1234-4234-8234-123456789abc',
  category:'payment', details:'Unable to locate my receipt reference',
  status:'received', review_note:null,
  submitted_at:'2026-11-02T00:00:00.000Z',
  updated_at:'2026-11-02T00:00:00.000Z',
};
function mockBridge(fail=false){
  const mock=vi.mocked(callOfficeCmsBridge);
  mock.mockReset();
  mock.mockImplementation(async action=>{
    if(action==='list-public-reports')return {reports:[row]} as never;
    if(action==='review-public-report'){
      if(fail)throw new Error('Stale update');
      return {report:{...row,status:'in_review',review_note:'Checking the case',
        updated_at:'2026-11-02T01:00:00.000Z'}} as never;
    }
    throw new Error('Unexpected action');
  });
  return mock;
}
describe('verified Office bridge public report review',()=>{
  it('loads through the authorized bridge, searches and saves an optimistic review',async()=>{
    const mock=mockBridge();
    const user=userEvent.setup();
    render(<PublicIssueReportsPanel/>);
    expect(await screen.findByRole('button',{name:'KRB-123456781234'})).toBeInTheDocument();
    expect(mock).toHaveBeenCalledWith('list-public-reports');
    await user.type(screen.getByRole('searchbox',{name:'Search reports'}),'12345678');
    await user.click(screen.getByRole('button',{name:'KRB-123456781234'}));
    await user.selectOptions(screen.getByRole('combobox',{name:'Review status'}),'in_review');
    await user.type(screen.getByRole('textbox',{name:'Internal review note'}),'Checking the case');
    await user.click(screen.getByRole('button',{name:'Save review'}));
    await waitFor(()=>expect(mock).toHaveBeenCalledWith('review-public-report',{
      reportId:row.id,expectedUpdatedAt:row.updated_at,status:'in_review',note:'Checking the case',
    }));
    expect(await screen.findByText('Status saved to TaxPay SQL.')).toBeInTheDocument();
  });
  it('reports a conflict without claiming a save',async()=>{
    mockBridge(true);
    const user=userEvent.setup();
    render(<PublicIssueReportsPanel/>);
    await user.click(await screen.findByRole('button',{name:'KRB-123456781234'}));
    await user.click(screen.getByRole('button',{name:'Save review'}));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save the review');
    expect(screen.queryByText('Status saved to TaxPay SQL.')).not.toBeInTheDocument();
  });
  it('does not rebase an unsaved review on refresh; requires explicit reselection',async()=>{
    const mock=mockBridge();
    const user=userEvent.setup();
    render(<PublicIssueReportsPanel/>);
    await user.click(await screen.findByRole('button',{name:'KRB-123456781234'}));
    await user.type(screen.getByRole('textbox',{name:'Internal review note'}),'My unsaved review');
    const newer={...row,status:'resolved',review_note:'Newer review',updated_at:'2026-11-02T02:00:00.000Z'};
    mock.mockImplementation(async action=>{
      if(action==='list-public-reports')return {reports:[newer]} as never;
      if(action==='review-public-report')return {report:{...newer,status:'closed',review_note:'Newer review',updated_at:'2026-11-02T03:00:00.000Z'}} as never;
      throw new Error('Unexpected action');
    });
    await user.click(screen.getByRole('button',{name:'Refresh'}));
    expect(await screen.findByRole('alert')).toHaveTextContent('This report changed in another session');
    expect(screen.getByRole('textbox',{name:'Internal review note'})).toHaveValue('My unsaved review');
    expect(screen.getByRole('button',{name:'Save review'})).toBeDisabled();
    expect(mock.mock.calls.filter(([action])=>action==='review-public-report')).toHaveLength(0);
    await user.click(screen.getByRole('button',{name:'KRB-123456781234'}));
    expect(screen.getByRole('textbox',{name:'Internal review note'})).toHaveValue('Newer review');
    expect(screen.getByRole('combobox',{name:'Review status'})).toHaveValue('resolved');
    await user.selectOptions(screen.getByRole('combobox',{name:'Review status'}),'closed');
    await user.click(screen.getByRole('button',{name:'Save review'}));
    await waitFor(()=>expect(mock).toHaveBeenCalledWith('review-public-report',{
      reportId:row.id,expectedUpdatedAt:newer.updated_at,status:'closed',note:'Newer review',
    }));
    expect(await screen.findByText('Status saved to TaxPay SQL.')).toBeInTheDocument();
  });
  it('removes a previously loaded queue and review when a refresh is denied',async()=>{
    const mock=mockBridge();
    const user=userEvent.setup();
    render(<PublicIssueReportsPanel/>);
    await user.click(await screen.findByRole('button',{name:'KRB-123456781234'}));
    mock.mockRejectedValue(new Error('Forbidden'));
    await user.click(screen.getByRole('button',{name:'Refresh'}));
    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load reports');
    expect(screen.queryByText(row.details)).not.toBeInTheDocument();
    expect(screen.queryByRole('button',{name:'KRB-123456781234'})).not.toBeInTheDocument();
    expect(screen.queryByRole('button',{name:'Save review'})).not.toBeInTheDocument();
  });
  it('switches the existing review into Bengali without changing the draft or reference',async()=>{
    const mock=mockBridge();
    const user=userEvent.setup();
    const {rerender}=render(<PublicIssueReportsPanel/>);
    await user.click(await screen.findByRole('button',{name:'KRB-123456781234'}));
    await user.type(screen.getByRole('textbox',{name:'Internal review note'}),'Checking the case');
    language.value='bn';rerender(<PublicIssueReportsPanel/>);
    expect(screen.getByRole('heading',{name:'পর্যালোচনা KRB-123456781234'})).toBeInTheDocument();
    expect(screen.getByRole('textbox',{name:'অভ্যন্তরীণ পর্যালোচনা নোট'})).toHaveValue('Checking the case');
    await user.type(screen.getByRole('searchbox',{name:'রিপোর্ট খুঁজুন'}),'পেমেন্টের সমস্যা');
    expect(screen.getByRole('button',{name:'KRB-123456781234'})).toBeInTheDocument();
    await user.selectOptions(screen.getByRole('combobox',{name:'পর্যালোচনার অবস্থা'}),'in_review');
    await user.click(screen.getByRole('button',{name:'পর্যালোচনা সংরক্ষণ করুন'}));
    await waitFor(()=>expect(mock).toHaveBeenCalledWith('review-public-report',{
      reportId:row.id,expectedUpdatedAt:row.updated_at,status:'in_review',note:'Checking the case',
    }));
    expect(await screen.findByText('অবস্থা TaxPay SQL-এ সংরক্ষিত হয়েছে।')).toBeInTheDocument();
  });
  it('fails closed when the verified bridge denies access',async()=>{
    vi.mocked(callOfficeCmsBridge).mockReset().mockRejectedValue(new Error('Forbidden'));
    render(<PublicIssueReportsPanel/>);
    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load reports');
    expect(screen.queryByRole('button',{name:'Save review'})).not.toBeInTheDocument();
  });
});
