import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { PublicIssueReportsPanel } from './PublicIssueReportsPanel';
import { callOfficeCmsBridge } from '../../services/officeCmsBridge';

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
  it('fails closed when the verified bridge denies access',async()=>{
    vi.mocked(callOfficeCmsBridge).mockReset().mockRejectedValue(new Error('Forbidden'));
    render(<PublicIssueReportsPanel/>);
    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load reports');
    expect(screen.queryByRole('button',{name:'Save review'})).not.toBeInTheDocument();
  });
});
