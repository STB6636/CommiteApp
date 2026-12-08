import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { QUERY_KEYS } from '@/lib/queryClient';
import { portalDirectoryService } from '@/services/portalDirectoryService';

export function PersonnelDirectoryPage() {
  const [search, setSearch] = useState('');
  const [selectedOfficeId, setSelectedOfficeId] = useState('');

  const {
    data: orgUnits = [],
    isLoading: orgLoading,
  } = useQuery({
    queryKey: QUERY_KEYS.portalOrgUnits,
    queryFn: () => portalDirectoryService.listOrgUnits(),
  });

  const {
    data: personnel = [],
    isLoading: personnelLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: QUERY_KEYS.portalPersonnel,
    queryFn: () => portalDirectoryService.listPersonnel(),
  });

  const offices = useMemo(
    () =>
      orgUnits
        .filter((u) => u.level_no === 2 && u.is_active !== false)
        .sort((a, b) => (a.sort_order ?? 999) - (b.sort_order ?? 999)),
    [orgUnits]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return personnel.filter((p) => {
      if (selectedOfficeId && p.office_id !== selectedOfficeId) return false;
      if (!q) return true;
      const hay = [
        p.full_name,
        p.position_display,
        p.position_name,
        p.office_name,
        p.department_name,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [personnel, search, selectedOfficeId]);

  const isLoading = orgLoading || personnelLoading;

  return (
    <div className="space-y-4">
      <div className="bma-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-slate-800 dark:text-white">
              รายชื่อบุคลากรจาก Portal SSO-VR
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              แสดงข้อมูลแบบ Read-Only จาก <code>public.v_personnel_directory</code> และ <code>public.org_units</code> สำหรับใช้เลือกคณะกรรมการ
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="px-3 py-1 rounded-full bg-teal-500/10 border border-teal-500/25 text-xs font-bold text-[#0F766E] dark:text-teal-300">
              ทั้งหมด {filtered.length.toLocaleString()} คน
            </span>
            <button
              type="button"
              onClick={() => void refetch()}
              className="bma-btn-outline text-xs"
            >
              <i className="fa-solid fa-rotate" />
              <span>รีเฟรช</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="md:col-span-2">
            <label className="bma-label" htmlFor="personnel-search">
              ค้นหาชื่อ-สกุล / ตำแหน่ง / สังกัด
            </label>
            <input
              id="personnel-search"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="พิมพ์คำค้นหา..."
              className="bma-input"
            />
          </div>
          <div>
            <label className="bma-label" htmlFor="office-filter">
              กรองตามสำนักงาน/กอง (Lv2)
            </label>
            <select
              id="office-filter"
              value={selectedOfficeId}
              onChange={(e) => setSelectedOfficeId(e.target.value)}
              className="bma-input"
            >
              <option value="">ทุกสำนักงาน/กอง ({offices.length})</option>
              {offices.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name_th}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {isError && (
        <div className="bma-card p-5 border-rose-300 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 text-sm text-rose-700 dark:text-rose-300">
          <i className="fa-solid fa-triangle-exclamation mr-2" />
          ไม่สามารถดึงข้อมูลบุคลากรจาก Portal SSO ได้:{' '}
          {error instanceof Error ? error.message : 'Unknown error'}
        </div>
      )}

      <div className="bma-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="bg-[var(--bma-thead-bg)] text-[var(--bma-thead-text)] border-b border-[var(--bma-thead-border)]">
                <th className="px-4 py-3 font-extrabold w-14 text-center">#</th>
                <th className="px-4 py-3 font-extrabold">ชื่อ - นามสกุล</th>
                <th className="px-4 py-3 font-extrabold">ตำแหน่ง</th>
                <th className="px-4 py-3 font-extrabold">สำนักงาน / กอง</th>
                <th className="px-4 py-3 font-extrabold">ส่วน / ฝ่าย</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D2EBE2]/60 dark:divide-[#234D44]">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                    <i className="fa-solid fa-spinner fa-spin mr-2" />
                    กำลังโหลดข้อมูลบุคลากรจาก Portal SSO-VR...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                    ไม่พบรายชื่อบุคลากรที่ตรงกับเงื่อนไขการค้นหา
                  </td>
                </tr>
              ) : (
                filtered.slice(0, 100).map((person, idx) => (
                  <tr
                    key={person.id}
                    className="hover:bg-teal-50/60 dark:hover:bg-[#16332D]/70 transition"
                  >
                    <td className="px-4 py-2.5 text-center text-slate-400 font-mono">{idx + 1}</td>
                    <td className="px-4 py-2.5 font-bold text-slate-800 dark:text-white">
                      {person.full_name}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                      {person.position_display || person.position_name || '-'}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                      {person.office_name || '-'}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                      {person.department_name || '-'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {filtered.length > 100 && (
          <div className="px-4 py-2.5 text-xs text-slate-500 dark:text-slate-400 border-t border-[#D2EBE2] dark:border-[#234D44] bg-[#F7FCFA] dark:bg-[#16332D]/50">
            แสดง 100 รายการแรกจากทั้งหมด {filtered.length.toLocaleString()} รายการ กรุณาใช้ช่องค้นหาเพื่อกรองเพิ่มเติม
          </div>
        )}
      </div>
    </div>
  );
}
