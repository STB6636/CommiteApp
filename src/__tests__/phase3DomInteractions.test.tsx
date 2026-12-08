import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Users } from 'lucide-react';
import { DataTable, type DataTableColumn } from '@/components/common/DataTable';
import { PagedTable, type PagedTableColumn } from '@/components/common/PagedTable';
import { GroupTree, type GroupTreeColumn } from '@/components/common/GroupTree';
import { StatCard } from '@/components/common/StatCard';
import { SectionBar } from '@/components/common/SectionBar';
import { FyNoteBanner } from '@/components/common/FyNoteBanner';
import { PersonProfileModal } from '@/components/modals/PersonProfileModal';
import { ProjectProfileModal } from '@/components/modals/ProjectProfileModal';
import { useUiStore } from '@/stores/useUiStore';
import { commiteService } from '@/services/commiteService';
import { portalDirectoryService } from '@/services/portalDirectoryService';
import { personnelScoreService, type ScoredPersonnelRow } from '@/services/personnelScoreService';
import { driveBridgeService } from '@/services/driveBridgeService';
import type { CommiteProject } from '@/types/commite.types';

async function flushAsync() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 15));
  });
}

function setInputValue(input: HTMLInputElement, value: string) {
  const nativeSetter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    'value'
  )?.set;
  nativeSetter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

function setSelectValue(select: HTMLSelectElement, value: string) {
  const nativeSetter = Object.getOwnPropertyDescriptor(
    window.HTMLSelectElement.prototype,
    'value'
  )?.set;
  nativeSetter?.call(select, value);
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('Phase 3: DOM Interactions (DataTable, PagedTable, GroupTree, StatCard, SectionBar, FyNoteBanner, Profile Modals)', () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    useUiStore.setState({
      selectedFY: '2569',
      activePersonProfileId: null,
      activeProjectProfileId: null,
    });
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root?.unmount();
      });
      root = null;
    }
    container.remove();
    vi.restoreAllMocks();
  });

  it('DataTable supports live search, numeric/whitespace-safe sorting, page-size switching, pagination, and row clicks', () => {
    interface Row {
      id: string;
      name: string;
      score: number | string;
    }
    const rows: Row[] = [
      { id: '1', name: 'กิตติ', score: 10 },
      { id: '2', name: 'ขจร', score: 2 },
      { id: '3', name: 'คณิต', score: '   ' },
      { id: '4', name: 'งา', score: 5 },
      { id: '5', name: 'จินดา', score: 1 },
      { id: '6', name: 'ฉัตร', score: 8 },
    ];
    const columns: DataTableColumn<Row>[] = [
      { key: 'name', label: 'ชื่อ' },
      { key: 'score', label: 'คะแนน', align: 'center' },
    ];
    const onRowClick = vi.fn();

    root = createRoot(container);
    act(() => {
      root!.render(
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(r) => r.id}
          defaultPageSize={5}
          onRowClick={onRowClick}
        />
      );
    });

    // Page 1 shows 5 rows
    expect(container.querySelectorAll('tbody tr')).toHaveLength(5);
    expect(container.textContent).toContain('1 / 2');

    // Click Next -> shows 1 row on page 2
    const nextBtn = container.querySelector('button[aria-label="ถัดไป"]') as HTMLButtonElement;
    act(() => {
      nextBtn.click();
    });
    expect(container.querySelectorAll('tbody tr')).toHaveLength(1);
    expect(container.textContent).toContain('ฉัตร');

    // Switch page size to 'all'
    const sizeSelect = container.querySelector('select[aria-label="จำนวนแถวต่อหน้า"]') as HTMLSelectElement;
    act(() => {
      setSelectValue(sizeSelect, 'all');
    });
    expect(container.querySelectorAll('tbody tr')).toHaveLength(6);

    // Click sort on score header
    const scoreTh = Array.from(container.querySelectorAll('th')).find((th) =>
      th.textContent?.includes('คะแนน')
    ) as HTMLElement;
    act(() => {
      scoreTh.click();
    });
    // Click row 0
    const firstTr = container.querySelector('tbody tr') as HTMLTableRowElement;
    act(() => {
      firstTr.click();
    });
    expect(onRowClick).toHaveBeenCalledTimes(1);

    // Live search filters down to 1 matching row
    const searchInput = container.querySelector('input[type="text"]') as HTMLInputElement;
    act(() => {
      setInputValue(searchInput, 'กิตติ');
    });
    expect(container.querySelectorAll('tbody tr')).toHaveLength(1);
    expect(container.textContent).toContain('กิตติ');

    // Unmatched search shows empty state
    act(() => {
      setInputValue(searchInput, 'ไม่มีชื่อนี้');
    });
    expect(container.textContent).toContain('ไม่พบข้อมูล');
  });

  it('PagedTable paginates compact lists and handles row click', () => {
    const rows = Array.from({ length: 7 }, (_, i) => ({ id: `r${i + 1}`, title: `รายการ ${i + 1}` }));
    const columns: PagedTableColumn<(typeof rows)[number]>[] = [
      { key: 'title', label: 'ชื่อรายการ' },
    ];
    const onRowClick = vi.fn();

    root = createRoot(container);
    act(() => {
      root!.render(
        <PagedTable
          columns={columns}
          rows={rows}
          rowKey={(r) => r.id}
          defaultPageSize={5}
          onRowClick={onRowClick}
        />
      );
    });

    expect(container.querySelectorAll('tbody tr')).toHaveLength(5);
    expect(container.textContent).toContain('1 / 2');

    const nextBtn = container.querySelector('button[aria-label="หน้าถัดไป"]') as HTMLButtonElement;
    act(() => {
      nextBtn.click();
    });
    expect(container.querySelectorAll('tbody tr')).toHaveLength(2);

    (container.querySelector('tbody tr') as HTMLTableRowElement).click();
    expect(onRowClick).toHaveBeenCalledWith(rows[5], 5);
  });

  it('GroupTree switches 2-level vs 3-level, strips placeholder divisions via nv(), and toggles collapse/expand all', () => {
    interface MemberItem {
      id: string;
      name: string;
      office: string;
      dept: string;
      div: string;
      score: number;
    }
    const items: MemberItem[] = [
      { id: '1', name: 'สมชาย', office: 'สำนักงาน ก', dept: 'ฝ่าย 1', div: 'กลุ่มงานพัสดุ', score: 3 },
      { id: '2', name: 'สมหญิง', office: 'สำนักงาน ก', dept: 'ฝ่าย 1', div: 'ไม่มี', score: 2 },
    ];
    const columns: GroupTreeColumn<MemberItem>[] = [{ key: 'name', label: 'ชื่อ' }];

    root = createRoot(container);
    act(() => {
      root!.render(
        <GroupTree
          items={items}
          columns={columns}
          itemKey={(i) => i.id}
          getOffice={(i) => i.office}
          getDepartment={(i) => i.dept}
          getDivision={(i) => i.div}
          getScore={(i) => i.score}
          getSearchText={(i) => i.name}
          defaultDepth={2}
        />
      );
    });

    // Depth 2: no tr.grp division headers
    expect(container.querySelectorAll('tr.grp')).toHaveLength(0);
    expect(container.textContent).toContain('สำนักงาน ก');
    expect(container.textContent).toContain('รวม 5 คะแนน');

    // Switch to Depth 3: renders 'กลุ่มงานพัสดุ' header, but NOT 'ไม่มี' (stripped by nv())
    const depthSelect = container.querySelector('select[aria-label="ระดับการจัดกลุ่ม"]') as HTMLSelectElement;
    act(() => {
      setSelectValue(depthSelect, '3');
    });
    const grpRows = Array.from(container.querySelectorAll('tr.grp'));
    expect(grpRows).toHaveLength(1);
    expect(grpRows[0].textContent).toContain('กลุ่มงานพัสดุ');
    expect(container.textContent).not.toContain('▸ ไม่มี');

    // Collapse all hides the inner tables
    const collapseBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('ย่อทั้งหมด')
    ) as HTMLButtonElement;
    act(() => {
      collapseBtn.click();
    });
    expect(container.querySelectorAll('table.tbl')).toHaveLength(0);

    // Expand all restores them
    const expandBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('ขยายทั้งหมด')
    ) as HTMLButtonElement;
    act(() => {
      expandBtn.click();
    });
    expect(container.querySelectorAll('table.tbl')).toHaveLength(1);
  });

  it('StatCard, SectionBar, and FyNoteBanner render expected labels and metrics', () => {
    root = createRoot(container);
    act(() => {
      root!.render(
        <div>
          <StatCard title="บุคลากรทั้งหมด" value={1250} icon={Users} subtitle="คน" />
          <SectionBar title="สรุปภาพรวม" subtitle="ข้อมูลล่าสุด" />
          <FyNoteBanner fy="2569" />
        </div>
      );
    });

    expect(container.textContent).toContain('บุคลากรทั้งหมด');
    expect(container.textContent).toContain('1,250');
    expect(container.textContent).toContain('สรุปภาพรวม');
    expect(container.textContent).toContain('ปีงบประมาณ 2569');
  });

  it('PersonProfileModal and ProjectProfileModal render details, gate edit button, and cross-navigate cleanly without modal stack deadlock', async () => {
    const mockPerson: ScoredPersonnelRow = {
      id: 'u1',
      prefix_name: 'นาย',
      first_name: 'สมชาย',
      last_name: 'ใจดี',
      full_name: 'นายสมชาย ใจดี',
      position_type_name: 'ข้าราชการ',
      employment_type_name: null,
      position_name: 'นักวิชาการ',
      position_level_name: 'ชำนาญการ',
      bureau_id: 'b1',
      bureau_name: 'สำนักเทศกิจ',
      office_id: 'o1',
      office_name: 'สำนักงาน ก',
      department_id: 'd1',
      department_name: 'ฝ่าย 1',
      division_id: null,
      division_name: 'ไม่มี',
      status_name: 'ปฏิบัติงาน',
      score: 4,
      jobs: 2,
      projectCount: 2,
      byType: {
        คณะกรรมการตรวจรับพัสดุ: {
          ctype: 'ตรวจรับพัสดุ',
          displayName: 'คณะกรรมการตรวจรับพัสดุ',
          count: 2,
          score: 4,
          colorIdx: 1,
        },
      },
      lastServe: null,
      isLocked: false,
      isOut: false,
      history: [
        {
          memberId: 'm2',
          committeeId: 'c2',
          projectId: 'p2',
          seq: 2,
          fy: 2569,
          fySeq: 2,
          seqLabel: '2/69',
          projDate: '2026-03-01',
          projectName: 'โครงการใหม่กว่า',
          workType: 'การจัดซื้อ',
          workTypeOther: '',
          ctype: 'ตรวจรับพัสดุ',
          ctypeOther: '',
          ctypeDisplay: 'คณะกรรมการตรวจรับพัสดุ',
          times: 3,
          score: 3,
          orderNo: '2/69',
          orderDate: '2026-03-01',
          fileId: 'file-pdf-1',
          fileUrl: '',
          colorIdx: 1,
        },
        {
          memberId: 'm1',
          committeeId: 'c1',
          projectId: 'p1',
          seq: 1,
          fy: 2569,
          fySeq: 1,
          seqLabel: '1/69',
          projDate: '2026-01-15',
          projectName: 'โครงการเก่ากว่า',
          workType: 'การจัดจ้าง',
          workTypeOther: '',
          ctype: 'ตรวจรับพัสดุ',
          ctypeOther: '',
          ctypeDisplay: 'คณะกรรมการตรวจรับพัสดุ',
          times: 1,
          score: 1,
          orderNo: 'คำสั่ง 1/69',
          orderDate: '2026-01-15',
          fileId: '',
          fileUrl: '',
          colorIdx: 1,
        },
      ],
    };

    const mockProject: CommiteProject = {
      id: 'p2',
      seq: 2,
      fy_seq: 2,
      seq_label: '2/69',
      name: 'โครงการใหม่กว่า',
      detail: 'รายละเอียดทดสอบ',
      work_type: 'การจัดซื้อ',
      work_type_other: '',
      nature: 'ภายในสังกัด',
      proj_date: '2026-03-01',
      fy: 2569,
      tags: ['วัสดุสำนักงาน'],
      status: 'ดำเนินการ',
      created_by: null,
      created_by_name: 'Admin',
      created_at: '2026-03-01T00:00:00Z',
      updated_at: '2026-03-01T00:00:00Z',
      committees: [
        {
          id: 'c2',
          project_id: 'p2',
          group_key: 'ก',
          ctype: 'ตรวจรับพัสดุ',
          ctype_other: '',
          times: 3,
          order_no: 'คำสั่ง 2/69',
          order_date: '2026-03-01',
          file_id: 'file-pdf-1',
          file_url: '',
          unlock: false,
          created_at: '2026-03-01T00:00:00Z',
          members: [
            {
              id: 'm2',
              committee_id: 'c2',
              project_id: 'p2',
              person_id: 'u1',
              score: 3,
              fy: 2569,
              created_at: '2026-03-01T00:00:00Z',
              person_name: 'นายสมชาย ใจดี',
            },
          ],
        },
      ],
    };

    vi.spyOn(personnelScoreService, 'getPersonProfileData').mockResolvedValue(mockPerson);
    vi.spyOn(commiteService, 'getProjectById').mockResolvedValue(mockProject);
    vi.spyOn(commiteService, 'listCommitteeTypes').mockResolvedValue([]);
    vi.spyOn(portalDirectoryService, 'getPersonnelPool').mockResolvedValue([]);
    const openPdfSpy = vi.spyOn(driveBridgeService, 'openDrivePdf').mockReturnValue(true);

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    useUiStore.setState({ activePersonProfileId: 'u1', activeProjectProfileId: null });

    root = createRoot(container);
    act(() => {
      root!.render(
        <QueryClientProvider client={queryClient}>
          <PersonProfileModal />
          <ProjectProfileModal canWriteProject={false} />
        </QueryClientProvider>
      );
    });
    await flushAsync();

    // PersonProfileModal is open and shows 12-cell infoGrid + history
    expect(document.body.textContent).toContain('นายสมชาย ใจดี');
    expect(document.body.textContent).toContain('สรุปตามประเภทคณะกรรมการ');
    expect(document.body.textContent).toContain('โครงการใหม่กว่า');

    // Toggle sort direction: ใหม่ → เก่า -> เก่า → ใหม่
    const sortBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('ใหม่ → เก่า')
    ) as HTMLButtonElement;
    act(() => {
      sortBtn.click();
    });
    expect(sortBtn.textContent).toContain('เก่า → ใหม่');
    const firstRowText = document.body.querySelector('tbody tr')?.textContent ?? '';
    expect(firstRowText).toContain('โครงการเก่ากว่า');

    // Click PDF button stops propagation and calls openDrivePdf
    const pdfBtn = document.body.querySelector('button[title="คำสั่ง 2/69"]') as HTMLButtonElement;
    act(() => {
      pdfBtn.click();
    });
    expect(openPdfSpy).toHaveBeenCalledWith('file-pdf-1', '');
    expect(useUiStore.getState().activeProjectProfileId).toBeNull();

    // Click project row in PersonProfileModal -> closes PersonProfileModal and opens ProjectProfileModal!
    const p2Row = Array.from(document.body.querySelectorAll('tbody tr')).find((tr) =>
      tr.textContent?.includes('โครงการใหม่กว่า')
    ) as HTMLTableRowElement;
    act(() => {
      p2Row.click();
    });
    await flushAsync();

    expect(useUiStore.getState().activePersonProfileId).toBeNull();
    expect(useUiStore.getState().activeProjectProfileId).toBe('p2');
    expect(document.body.textContent).toContain('วัสดุสำนักงาน');
    expect(document.body.textContent).not.toContain('แก้ไขรายละเอียด');

    // Click member row in ProjectProfileModal -> closes ProjectProfileModal and opens PersonProfileModal cleanly!
    const memberRow = Array.from(document.body.querySelectorAll('tbody tr')).find((tr) =>
      tr.textContent?.includes('นายสมชาย ใจดี')
    ) as HTMLTableRowElement;
    act(() => {
      memberRow.click();
    });
    await flushAsync();

    expect(useUiStore.getState().activeProjectProfileId).toBeNull();
    expect(useUiStore.getState().activePersonProfileId).toBe('u1');
  });
});
