import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckSquare,
  Database,
  RefreshCw,
  Save,
  Square,
  Users,
} from 'lucide-react';
import { BmaFlipLoader } from '@/components/common/BmaFlipLoader';
import { SectionBar } from '@/components/common/SectionBar';
import { QUERY_KEYS } from '@/lib/queryClient';
import { commiteService } from '@/services/commiteService';
import {
  portalDirectoryService,
  parseEnabledEmploymentTypes,
  UNSPECIFIED_EMPLOYMENT_TYPE,
} from '@/services/portalDirectoryService';
import { toast } from '@/stores/useToastStore';
import type { CommitePersonnelPoolRow } from '@/types/commite.types';

const EMPTY_PERSONNEL: CommitePersonnelPoolRow[] = [];
const EMPTY_SETTINGS: Record<string, string> = {};

interface EmploymentTypeGroup {
  name: string;
  count: number;
}

export function PersonnelApiSettingsPage() {
  const queryClient = useQueryClient();

  const {
    data: personnelPool = EMPTY_PERSONNEL,
    isLoading: loadingPool,
    isFetching: fetchingPool,
    refetch: refetchPool,
  } = useQuery({
    queryKey: [...QUERY_KEYS.portalPersonnel, 'pool', 'all'],
    queryFn: () => portalDirectoryService.getPersonnelPool({ includeAll: true }),
  });

  const {
    data: settings = EMPTY_SETTINGS,
    isLoading: loadingSettings,
    isFetching: fetchingSettings,
    refetch: refetchSettings,
  } = useQuery({
    queryKey: QUERY_KEYS.settings,
    queryFn: () => commiteService.listSettings(),
  });

  const groups = useMemo<EmploymentTypeGroup[]>(() => {
    const counts = new Map<string, number>();
    for (const row of personnelPool) {
      const typeName = row.employment_type_name?.trim() || UNSPECIFIED_EMPLOYMENT_TYPE;
      counts.set(typeName, (counts.get(typeName) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'th'));
  }, [personnelPool]);

  const [selectedTypes, setSelectedTypes] = useState<Set<string>>(() => new Set());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const saved = parseEnabledEmploymentTypes(settings.enabledEmploymentTypes);
    if (saved.length > 0) {
      setSelectedTypes(new Set(saved));
    } else {
      setSelectedTypes(new Set(groups.map((g) => g.name)));
    }
  }, [settings.enabledEmploymentTypes, groups]);

  const totalPeopleCount = personnelPool.length;
  const enabledPeopleCount = useMemo(
    () => groups.reduce((sum, g) => (selectedTypes.has(g.name) ? sum + g.count : sum), 0),
    [groups, selectedTypes]
  );
  const enabledTypeCount = useMemo(
    () => groups.filter((g) => selectedTypes.has(g.name)).length,
    [groups, selectedTypes]
  );

  const toggleType = (typeName: string) => {
    setSelectedTypes((prev) => {
      const next = new Set(prev);
      if (next.has(typeName)) next.delete(typeName);
      else next.add(typeName);
      return next;
    });
  };

  const handleSelectAll = () => {
    setSelectedTypes(new Set(groups.map((g) => g.name)));
  };

  const handleClearAll = () => {
    setSelectedTypes(new Set());
  };

  const handleRefresh = async () => {
    await Promise.all([refetchPool(), refetchSettings()]);
    toast.info('รีเฟรชข้อมูลบุคลากรจาก Portal SSO เรียบร้อยแล้ว');
  };

  const handleSave = async () => {
    const orderedEnabled = groups
      .filter((g) => selectedTypes.has(g.name))
      .map((g) => g.name);

    if (orderedEnabled.length === 0) {
      toast.warning('กรุณาเลือกประเภทบุคลากรอย่างน้อย 1 ประเภท');
      return;
    }

    const payload =
      orderedEnabled.length === groups.length ? '[]' : JSON.stringify(orderedEnabled);

    setSaving(true);
    try {
      await commiteService.saveSettings({
        enabledEmploymentTypes: payload,
      });

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.settings }),
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.portalPersonnel }),
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.committeeScores }),
        queryClient.invalidateQueries({ queryKey: ['commite-personnel-pool'] }),
      ]);

      toast.success('บันทึกการตั้งค่าข้อมูลบุคลากร (API) เรียบร้อยแล้ว');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'ไม่สามารถบันทึกการตั้งค่าได้');
    } finally {
      setSaving(false);
    }
  };

  const isLoading = loadingPool || loadingSettings;
  const isRefreshing = fetchingPool || fetchingSettings;

  if (isLoading) {
    return <BmaFlipLoader mode="page" message="กำลังโหลดข้อมูลบุคลากรจาก Portal SSO..." />;
  }

  return (
    <div className="space-y-5">
      <SectionBar
        icon={Database}
        title="ข้อมูลบุคลากร (API)"
        subtitle="กำหนดประเภทบุคลากรจาก Portal SSO ที่ต้องการนำมาใช้งานในระบบคณะกรรมการ"
        right={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleRefresh()}
              disabled={isRefreshing || saving}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#D8DEC9] dark:border-[#343E2B] bg-white dark:bg-[#262D20] hover:bg-[#F6F6EC] dark:hover:bg-[#2B3522] text-xs font-bold text-slate-700 dark:text-[#F2F4EC] transition disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>รีเฟรชข้อมูลจาก Portal SSO</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#637545] to-[#455230] hover:from-[#637545] hover:to-[#455230] text-white text-xs font-bold shadow-sm transition disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'กำลังบันทึก...' : 'บันทึกการตั้งค่า'}</span>
            </button>
          </div>
        }
      />

      {/* Summary Strip */}
      <div className="rounded-2xl border border-[#D8DEC9] dark:border-[#343E2B] bg-white dark:bg-[#1D2218] p-4 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#EBEBD8] dark:bg-[#2B3522] text-[#455230] dark:text-[#9BA685] flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500 dark:text-[#A4B094]">
              บุคลากรที่เปิดใช้งานในระบบ
            </p>
            <p className="text-lg font-extrabold text-slate-800 dark:text-[#F2F4EC]">
              <span data-testid="enabled-personnel-summary">
                {enabledPeopleCount.toLocaleString('th-TH')} / {totalPeopleCount.toLocaleString('th-TH')} คน
              </span>
              <span
                data-testid="enabled-types-summary"
                className="ml-2 text-xs font-semibold text-slate-500 dark:text-[#A4B094]"
              >
                ({enabledTypeCount} / {groups.length} ประเภท)
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSelectAll}
            disabled={groups.length === 0 || saving}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 hover:bg-emerald-100 dark:hover:bg-emerald-950/50 text-xs font-bold text-emerald-700 dark:text-emerald-300 transition disabled:opacity-50"
          >
            <CheckSquare className="w-3.5 h-3.5" />
            <span>เลือกทั้งหมด</span>
          </button>
          <button
            type="button"
            onClick={handleClearAll}
            disabled={groups.length === 0 || saving}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-[#343E2B] bg-slate-50 dark:bg-[#262D20] hover:bg-slate-100 dark:hover:bg-[#2B3522] text-xs font-bold text-slate-600 dark:text-[#F2F4EC]/80 transition disabled:opacity-50"
          >
            <Square className="w-3.5 h-3.5" />
            <span>ยกเลิกทั้งหมด</span>
          </button>
        </div>
      </div>

      {enabledTypeCount === 0 && groups.length > 0 && (
        <div
          role="alert"
          className="rounded-xl border border-amber-300 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 flex items-center gap-2.5 text-xs font-semibold text-amber-800 dark:text-amber-200"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>กรุณาเลือกประเภทบุคลากรอย่างน้อย 1 ประเภทก่อนบันทึกการตั้งค่า</span>
        </div>
      )}

      {/* Employment Type Toggle List */}
      <div className="rounded-2xl border border-[#D8DEC9] dark:border-[#343E2B] bg-white dark:bg-[#1D2218] overflow-hidden shadow-xs">
        {groups.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-[#A4B094]">
            ไม่พบข้อมูลบุคลากรจาก Portal SSO
          </div>
        ) : (
          <ul className="divide-y divide-[#D8DEC9] dark:divide-[#343E2B]">
            {groups.map((group) => {
              const isEnabled = selectedTypes.has(group.name);
              return (
                <li
                  key={group.name}
                  className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-[#F5F6EE] dark:hover:bg-[#21281B] transition"
                >
                  <div className="min-w-0 flex items-center gap-3">
                    <span className="font-bold text-sm text-slate-800 dark:text-[#F2F4EC] truncate">
                      {group.name}
                    </span>
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#EBEBD8] dark:bg-[#2B3522] text-[#455230] dark:text-[#9BA685] shrink-0">
                      {group.count.toLocaleString('th-TH')} คน
                    </span>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={isEnabled}
                    aria-label={group.name}
                    onClick={() => toggleType(group.name)}
                    disabled={saving}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-[#637545] focus:ring-offset-2 dark:focus:ring-offset-[#1D2218] disabled:opacity-50 ${
                      isEnabled ? 'bg-[#637545]' : 'bg-slate-300 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ${
                        isEnabled ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
