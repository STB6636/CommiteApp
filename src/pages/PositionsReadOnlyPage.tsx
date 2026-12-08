import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Briefcase,
  ExternalLink,
  IdCard,
  Info,
  Layers,
  RefreshCw,
  Tag,
  Type,
  Users,
} from 'lucide-react';
import { BmaFlipLoader } from '@/components/common/BmaFlipLoader';
import { DataTable, type DataTableColumn } from '@/components/common/DataTable';
import { SectionBar } from '@/components/common/SectionBar';
import { StatCard } from '@/components/common/StatCard';
import { useOptionalTheme } from '@/contexts/ThemeContext';
import { PORTAL_HOME_URL } from '@/lib/portalClient';
import { QUERY_KEYS } from '@/lib/queryClient';
import { portalDirectoryService } from '@/services/portalDirectoryService';
import { toast } from '@/stores/useToastStore';
import { nv } from '@/utils/formatters';

interface PositionSummaryRow {
  name: string;
  positionTypes: string[];
  levels: string[];
  personnelCount: number;
}

export function PositionsReadOnlyPage() {
  const theme = useOptionalTheme();
  const isDark = Boolean(theme?.isDark);

  const {
    data: positionNames = [],
    isLoading: loadingPos,
    isFetching: fetchingPos,
    refetch: refetchPos,
  } = useQuery({
    queryKey: QUERY_KEYS.portalPositions,
    queryFn: () => portalDirectoryService.listPositionNames(),
  });

  const {
    data: personnel = [],
    isLoading: loadingPool,
    isFetching: fetchingPool,
    refetch: refetchPool,
  } = useQuery({
    queryKey: QUERY_KEYS.portalPersonnel,
    queryFn: () => portalDirectoryService.getPersonnelPool(),
  });

  const { rows, prefixes, posTypes, levels } = useMemo(() => {
    const posMap = new Map<
      string,
      { types: Set<string>; levels: Set<string>; count: number }
    >();

    for (const rawName of positionNames) {
      const clean = nv(rawName);
      if (clean && !posMap.has(clean)) {
        posMap.set(clean, { types: new Set(), levels: new Set(), count: 0 });
      }
    }

    const prefixSet = new Set<string>();
    const typeSet = new Set<string>();
    const levelSet = new Set<string>();

    for (const p of personnel) {
      const prefix = nv(p.prefix_name);
      if (prefix) prefixSet.add(prefix);

      const pType = nv(p.position_type_name);
      if (pType) typeSet.add(pType);

      const pLevel = nv(p.position_level_name);
      if (pLevel) levelSet.add(pLevel);

      const pName = nv(p.position_name);
      if (pName) {
        let entry = posMap.get(pName);
        if (!entry) {
          entry = { types: new Set(), levels: new Set(), count: 0 };
          posMap.set(pName, entry);
        }
        entry.count += 1;
        if (pType) entry.types.add(pType);
        if (pLevel) entry.levels.add(pLevel);
      }
    }

    const builtRows: PositionSummaryRow[] = Array.from(posMap.entries())
      .map(([name, info]) => ({
        name,
        positionTypes: Array.from(info.types).sort((a, b) => a.localeCompare(b, 'th')),
        levels: Array.from(info.levels).sort((a, b) => a.localeCompare(b, 'th')),
        personnelCount: info.count,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'th'));

    return {
      rows: builtRows,
      prefixes: Array.from(prefixSet).sort((a, b) => a.localeCompare(b, 'th')),
      posTypes: Array.from(typeSet).sort((a, b) => a.localeCompare(b, 'th')),
      levels: Array.from(levelSet).sort((a, b) => a.localeCompare(b, 'th')),
    };
  }, [positionNames, personnel]);

  const handleRefresh = () => {
    void refetchPos();
    void refetchPool();
  };

  const openPortalMasterData = () => {
    if (!PORTAL_HOME_URL) {
      toast.info('ยังไม่ได้ตั้งค่าลิงก์ Portal SSO (VITE_PORTAL_SSO_URL)');
      return;
    }
    const base = PORTAL_HOME_URL.replace(/\/+$/, '');
    window.open(`${base}/#/settings/system?tab=positions`, '_blank', 'noopener,noreferrer');
  };

  const columns = useMemo<DataTableColumn<PositionSummaryRow>[]>(
    () => [
      {
        key: '_no',
        label: 'ที่',
        tw: 'no',
        align: 'center',
        sortable: false,
        render: (_row, idx) => <span className="text-xs text-[var(--muted)]">{idx + 1}</span>,
      },
      {
        key: 'name',
        label: 'ชื่อตำแหน่ง',
        tw: 'name',
        render: (row) => (
          <div className="flex items-center gap-2 font-semibold text-[var(--text)]">
            <Briefcase className="w-3.5 h-3.5 text-[var(--brand-1)] shrink-0" />
            <span className="break-words">{row.name}</span>
          </div>
        ),
      },
      {
        key: 'positionTypes',
        label: 'ประเภทบุคลากร',
        tw: 'posType',
        searchValue: (r) => r.positionTypes.join(' '),
        sortValue: (r) => r.positionTypes[0] ?? '',
        render: (row) =>
          row.positionTypes.length > 0 ? (
            <div className="flex flex-wrap gap-1">
              {row.positionTypes.map((t) => (
                <span
                  key={t}
                  className="px-2 py-0.5 rounded-full text-[11px] font-bold"
                  style={{ backgroundColor: 'var(--chip)', color: 'var(--chip-tx)' }}
                >
                  {t}
                </span>
              ))}
            </div>
          ) : (
            <span className="text-xs text-[var(--muted)]">-</span>
          ),
      },
      {
        key: 'levels',
        label: 'ระดับตำแหน่งที่พบ',
        tw: 'unit',
        searchValue: (r) => r.levels.join(' '),
        sortValue: (r) => r.levels.length,
        render: (row) =>
          row.levels.length > 0 ? (
            <div className="flex flex-wrap gap-1">
              {row.levels.map((lv) => (
                <span
                  key={lv}
                  className="px-2 py-0.5 rounded-lg text-[11px] font-semibold"
                  style={{
                    backgroundColor: isDark ? 'rgba(59, 130, 246, 0.2)' : '#EFF6FF',
                    color: isDark ? '#93C5FD' : '#1D4ED8',
                  }}
                >
                  {lv}
                </span>
              ))}
            </div>
          ) : (
            <span className="text-xs text-[var(--muted)]">-</span>
          ),
      },
      {
        key: 'personnelCount',
        label: 'จำนวนบุคลากร',
        tw: 'jobs',
        align: 'center',
        render: (row) => (
          <span
            className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold"
            style={{ backgroundColor: 'var(--surface2)', border: '1px solid var(--border)' }}
          >
            {row.personnelCount.toLocaleString('th-TH')} คน
          </span>
        ),
      },
    ],
    [isDark]
  );

  if (loadingPos || loadingPool) {
    return <BmaFlipLoader mode="page" message="กำลังโหลดข้อมูลตำแหน่งและบุคลากรจาก Portal SSO..." />;
  }

  return (
    <div className="space-y-4">
      <SectionBar
        title="ข้อมูลตำแหน่งและบุคลากร (อ่านอย่างเดียว)"
        subtitle="คำนำหน้าชื่อ / ประเภทบุคลากร / ตำแหน่ง / ระดับ จาก Portal SSO Master Data"
        icon={IdCard}
        right={
          <>
            <button
              type="button"
              onClick={handleRefresh}
              disabled={fetchingPos || fetchingPool}
              className="bma-btn-outline !py-2 !text-xs"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${fetchingPos || fetchingPool ? 'animate-spin' : ''}`} />
              รีเฟรช
            </button>
            <button
              type="button"
              onClick={openPortalMasterData}
              className="bma-btn-primary !py-2 !text-xs"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              จัดการตำแหน่งที่ Portal SSO
            </button>
          </>
        }
      />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
        <StatCard title="ตำแหน่งทั้งหมด" value={rows.length} icon={Briefcase} gradientIndex={0} subtitle="ตำแหน่ง" />
        <StatCard title="ประเภทบุคลากร" value={posTypes.length} icon={Tag} gradientIndex={1} subtitle="ประเภท" />
        <StatCard title="ระดับตำแหน่ง" value={levels.length} icon={Layers} gradientIndex={4} subtitle="ระดับ" />
        <StatCard title="บุคลากรในระบบ" value={personnel.length} icon={Users} gradientIndex={3} subtitle="คน" />
      </div>

      <div
        className="bma-card p-3.5 flex flex-wrap items-start gap-2.5 text-xs text-[var(--muted)] leading-relaxed"
        style={{ borderLeft: '4px solid var(--brand-2)' }}
      >
        <Info className="w-4 h-4 shrink-0 mt-0.5 text-[var(--brand-1)]" />
        <div className="flex-1 min-w-0">
          <strong className="text-[var(--brand-1)]">แหล่งข้อมูลกลาง (Portal SSO Master Data) :</strong>{' '}
          รายการตำแหน่ง ประเภทบุคลากร ระดับ และคำนำหน้าชื่อ ถูกจัดการที่ระบบ Portal SSO-VR เพื่อใช้ร่วมกันทุกแอปพลิเคชัน
        </div>
      </div>

      {/* Reference pills for prefixes & position types */}
      {(prefixes.length > 0 || posTypes.length > 0) && (
        <div className="grid md:grid-cols-2 gap-4">
          <div className="bma-card p-4">
            <div className="flex items-center gap-2 mb-2.5">
              <Type className="w-4 h-4 text-[var(--brand-1)]" />
              <h3 className="text-xs font-bold text-[var(--text)]">
                คำนำหน้าชื่อที่พบในทะเบียน ({prefixes.length})
              </h3>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {prefixes.map((pf) => (
                <span
                  key={pf}
                  className="px-2.5 py-1 rounded-lg text-xs font-semibold"
                  style={{ backgroundColor: 'var(--surface2)', border: '1px solid var(--border)' }}
                >
                  {pf}
                </span>
              ))}
            </div>
          </div>

          <div className="bma-card p-4">
            <div className="flex items-center gap-2 mb-2.5">
              <Tag className="w-4 h-4 text-[var(--brand-1)]" />
              <h3 className="text-xs font-bold text-[var(--text)]">
                ประเภทบุคลากร ({posTypes.length})
              </h3>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {posTypes.map((pt) => (
                <span
                  key={pt}
                  className="px-2.5 py-1 rounded-full text-xs font-bold"
                  style={{ backgroundColor: 'var(--chip)', color: 'var(--chip-tx)' }}
                >
                  {pt}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(row) => row.name}
        defaultPageSize={15}
        searchPlaceholder="ค้นหา ชื่อตำแหน่ง / ประเภทบุคลากร / ระดับ..."
        emptyMessage="ไม่พบข้อมูลตำแหน่งใน Portal SSO"
        minWidth="680px"
      />
    </div>
  );
}

export default PositionsReadOnlyPage;
