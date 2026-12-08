import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Building,
  Building2,
  ChevronDown,
  ChevronRight,
  CornerDownRight,
  ExternalLink,
  Info,
  Layers,
  LayoutGrid,
  ListTree,
  Network,
  RefreshCw,
  Search,
  Users,
  X,
} from 'lucide-react';
import { BmaFlipLoader } from '@/components/common/BmaFlipLoader';
import { SectionBar } from '@/components/common/SectionBar';
import { useOptionalTheme } from '@/contexts/ThemeContext';
import { PORTAL_HOME_URL } from '@/lib/portalClient';
import { QUERY_KEYS } from '@/lib/queryClient';
import { portalDirectoryService } from '@/services/portalDirectoryService';
import { toast } from '@/stores/useToastStore';
import type { PortalOrgUnitRow } from '@/types/sso.types';
import { GRAD_D, GRAD_L } from '@/utils/formatters';

interface OrgTreeNode extends PortalOrgUnitRow {
  children: OrgTreeNode[];
}

const ORG_LEVEL_META = [
  { levelNo: 1, title: 'สำนัก', icon: Building, colorIndex: 0 },
  { levelNo: 2, title: 'สำนักงาน / กอง', icon: Building2, colorIndex: 1 },
  { levelNo: 3, title: 'ส่วน / ฝ่าย', icon: Layers, colorIndex: 2 },
  { levelNo: 4, title: 'กลุ่มงาน', icon: Users, colorIndex: 3 },
] as const;

function sortUnits(list: PortalOrgUnitRow[]): PortalOrgUnitRow[] {
  return [...list].sort((a, b) => {
    const sa = Number(a.sort_order ?? 9999);
    const sb = Number(b.sort_order ?? 9999);
    if (sa !== sb) return sa - sb;
    return String(a.name_th || '').localeCompare(String(b.name_th || ''), 'th');
  });
}

function buildOrgTree(units: PortalOrgUnitRow[]): OrgTreeNode[] {
  const nodeMap = new Map<string, OrgTreeNode>();
  for (const u of units) {
    nodeMap.set(u.id, { ...u, children: [] });
  }
  const roots: OrgTreeNode[] = [];
  for (const node of nodeMap.values()) {
    if (node.parent_id && nodeMap.has(node.parent_id)) {
      nodeMap.get(node.parent_id)!.children.push(node);
    } else {
      roots.push(node);
    }
  }
  const sortRecursive = (nodes: OrgTreeNode[]) => {
    nodes.sort((a, b) => {
      const sa = Number(a.sort_order ?? 9999);
      const sb = Number(b.sort_order ?? 9999);
      if (sa !== sb) return sa - sb;
      return String(a.name_th || '').localeCompare(String(b.name_th || ''), 'th');
    });
    for (const n of nodes) sortRecursive(n.children);
  };
  sortRecursive(roots);
  return roots;
}

function filterTree(nodes: OrgTreeNode[], query: string): OrgTreeNode[] {
  if (!query) return nodes;
  const q = query.toLowerCase();
  const out: OrgTreeNode[] = [];
  for (const node of nodes) {
    const matchedChildren = filterTree(node.children, q);
    const selfMatch =
      String(node.name_th || '').toLowerCase().includes(q) ||
      String(node.short_name || '').toLowerCase().includes(q) ||
      String(node.code || '').toLowerCase().includes(q);
    if (selfMatch || matchedChildren.length > 0) {
      out.push({ ...node, children: matchedChildren });
    }
  }
  return out;
}

export function StructureReadOnlyPage() {
  const theme = useOptionalTheme();
  const isDark = Boolean(theme?.isDark);
  const palette = isDark ? GRAD_D : GRAD_L;

  const [viewMode, setViewMode] = useState<'columns' | 'tree'>('columns');
  const [query, setQuery] = useState('');
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set());

  const { data: units = [], isLoading, isFetching, refetch } = useQuery({
    queryKey: QUERY_KEYS.portalOrgUnits,
    queryFn: () => portalDirectoryService.listOrgUnits(),
  });

  const unitById = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);

  const columnsByLevel = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ORG_LEVEL_META.map((meta) => {
      const filtered = units.filter((u) => {
        if (u.level_no !== meta.levelNo) return false;
        if (!q) return true;
        const parentName = u.parent_id ? unitById.get(u.parent_id)?.name_th ?? '' : '';
        return (
          String(u.name_th || '').toLowerCase().includes(q) ||
          String(u.short_name || '').toLowerCase().includes(q) ||
          String(u.code || '').toLowerCase().includes(q) ||
          parentName.toLowerCase().includes(q)
        );
      });
      return {
        ...meta,
        items: sortUnits(filtered),
      };
    });
  }, [units, unitById, query]);

  const treeRoots = useMemo(() => {
    const full = buildOrgTree(units);
    return filterTree(full, query.trim());
  }, [units, query]);

  const toggleCollapse = (id: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const openPortalMasterData = () => {
    if (!PORTAL_HOME_URL) {
      toast.info('ยังไม่ได้ตั้งค่าลิงก์ Portal SSO (VITE_PORTAL_SSO_URL)');
      return;
    }
    const base = PORTAL_HOME_URL.replace(/\/+$/, '');
    window.open(`${base}/#/settings/system?tab=org-units`, '_blank', 'noopener,noreferrer');
  };

  const renderTreeNodes = (nodes: OrgTreeNode[], depth = 0) => {
    return nodes.map((node) => {
      const hasChildren = node.children.length > 0;
      const isCollapsed = !query.trim() && collapsedIds.has(node.id);
      const levelMeta = ORG_LEVEL_META.find((m) => m.levelNo === node.level_no) ?? ORG_LEVEL_META[0];
      const [fromColor] = palette[levelMeta.colorIndex % palette.length];

      return (
        <div key={node.id} className={depth > 0 ? 'ml-5 pl-3 border-l border-[var(--border)]' : ''}>
          <div
            className="flex items-center gap-2 rounded-xl px-3 py-2 mb-1.5 transition-colors"
            style={{ backgroundColor: 'var(--surface2)', border: '1px solid var(--border)' }}
          >
            {hasChildren ? (
              <button
                type="button"
                onClick={() => toggleCollapse(node.id)}
                aria-label={isCollapsed ? 'ขยาย' : 'ย่อ'}
                className="p-0.5 rounded text-[var(--muted)] hover:text-[var(--text)]"
              >
                {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
            ) : (
              <span className="w-5 shrink-0" />
            )}

            <span
              className="w-6 h-6 rounded-lg flex items-center justify-center text-[11px] font-bold text-white shrink-0"
              style={{ backgroundColor: fromColor }}
            >
              {node.level_no}
            </span>

            <div className="flex-1 min-w-0">
              <div className="text-sm font-semibold text-[var(--text)] break-words">
                {node.name_th}
                {node.short_name && (
                  <span className="ml-1.5 text-xs font-normal text-[var(--muted)]">({node.short_name})</span>
                )}
              </div>
              {node.code && (
                <div className="text-[11px] text-[var(--muted)]">รหัส: {node.code}</div>
              )}
            </div>

            <span
              className="px-2 py-0.5 rounded-full text-[10.5px] font-bold shrink-0"
              style={{ backgroundColor: 'var(--chip)', color: 'var(--chip-tx)' }}
            >
              {levelMeta.title}
            </span>

            {hasChildren && (
              <span className="text-[11px] text-[var(--muted)] shrink-0">
                {node.children.length} หน่วยย่อย
              </span>
            )}
          </div>

          {hasChildren && !isCollapsed && renderTreeNodes(node.children, depth + 1)}
        </div>
      );
    });
  };

  if (isLoading) {
    return <BmaFlipLoader mode="page" message="กำลังโหลดโครงสร้างหน่วยงานจาก Portal SSO..." />;
  }

  return (
    <div className="space-y-4">
      <SectionBar
        title="โครงสร้างหน่วยงาน (อ่านอย่างเดียว)"
        subtitle="ลำดับชั้น 4 ระดับจาก Portal SSO · สำนัก › สำนักงาน/กอง › ส่วน/ฝ่าย › กลุ่มงาน"
        icon={Network}
        right={
          <>
            <button
              type="button"
              onClick={() => refetch()}
              disabled={isFetching}
              className="bma-btn-outline !py-2 !text-xs"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />
              รีเฟรช
            </button>
            <button
              type="button"
              onClick={openPortalMasterData}
              className="bma-btn-primary !py-2 !text-xs"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              จัดการโครงสร้างที่ Portal SSO
            </button>
          </>
        }
      />

      <div
        className="bma-card p-3.5 flex flex-wrap items-start gap-2.5 text-xs text-[var(--muted)] leading-relaxed"
        style={{ borderLeft: '4px solid var(--brand-2)' }}
      >
        <Info className="w-4 h-4 shrink-0 mt-0.5 text-[var(--brand-1)]" />
        <div className="flex-1 min-w-0">
          <strong className="text-[var(--brand-1)]">แหล่งข้อมูลกลาง (Portal SSO Master Data) :</strong>{' '}
          โครงสร้างสังกัด 4 ระดับ (สำนัก › สำนักงาน/กอง › ส่วน/ฝ่าย › กลุ่มงาน) ซิงก์จาก Portal SSO-VR โดยอัตโนมัติ
          หากต้องการเพิ่ม แก้ไข หรือจัดลำดับหน่วยงาน กรุณาดำเนินการที่ระบบ Portal SSO
        </div>
      </div>

      {/* Filter & View Switcher */}
      <div className="bma-card p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)] pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ค้นหาชื่อหน่วยงาน / ชื่อย่อ / รหัส..."
            className="bma-input !pl-9 !pr-8 !py-1.5 !text-xs"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="ล้างคำค้นหา"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--muted)] hover:text-[var(--text)]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div
          className="inline-flex rounded-xl overflow-hidden"
          style={{ border: '1px solid var(--border)' }}
        >
          <button
            type="button"
            onClick={() => setViewMode('columns')}
            className="px-3.5 py-1.5 text-xs font-bold flex items-center gap-1.5 transition-colors"
            style={
              viewMode === 'columns'
                ? { backgroundColor: 'var(--brand-1)', color: '#fff' }
                : { backgroundColor: 'var(--surface)', color: 'var(--muted)' }
            }
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            4 คอลัมน์
          </button>
          <button
            type="button"
            onClick={() => setViewMode('tree')}
            className="px-3.5 py-1.5 text-xs font-bold flex items-center gap-1.5 transition-colors"
            style={
              viewMode === 'tree'
                ? { backgroundColor: 'var(--brand-1)', color: '#fff' }
                : { backgroundColor: 'var(--surface)', color: 'var(--muted)' }
            }
          >
            <ListTree className="w-3.5 h-3.5" />
            แผนผังต้นไม้
          </button>
        </div>
      </div>

      {viewMode === 'columns' ? (
        <div className="bma-card overflow-hidden">
          <div
            className="px-4 py-3 flex items-center gap-2 text-white"
            style={{ background: 'var(--header-bg)' }}
          >
            <Network className="w-4 h-4" />
            <span className="text-sm font-bold">โครงสร้างสังกัด 4 ระดับ</span>
            <span className="ml-auto px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-white/20">
              รวม {units.length.toLocaleString('th-TH')} หน่วยงาน
            </span>
          </div>

          <div className="p-4 grid gap-4 xl:grid-cols-4 md:grid-cols-2">
            {columnsByLevel.map((col) => {
              const Icon = col.icon;
              const [fromColor] = palette[col.colorIndex % palette.length];
              return (
                <div
                  key={col.levelNo}
                  className="rounded-2xl overflow-hidden flex flex-col"
                  style={{ border: '1px solid var(--border)', backgroundColor: 'var(--surface)' }}
                >
                  <div
                    className="px-3.5 py-2.5 flex items-center gap-2"
                    style={{
                      backgroundColor: `${fromColor}18`,
                      borderBottom: '1px solid var(--border)',
                    }}
                  >
                    <span
                      className="w-6 h-6 rounded-lg flex items-center justify-center text-[11px] font-bold text-white shrink-0"
                      style={{ backgroundColor: fromColor }}
                    >
                      {col.levelNo}
                    </span>
                    <Icon className="w-4 h-4 shrink-0" style={{ color: fromColor }} />
                    <span className="text-[13px] font-bold text-[var(--text)] truncate">{col.title}</span>
                    <span
                      className="ml-auto px-2 py-0.5 rounded-full text-[10.5px] font-bold shrink-0"
                      style={{ backgroundColor: 'var(--chip)', color: 'var(--chip-tx)' }}
                    >
                      {col.items.length}
                    </span>
                  </div>

                  <div className="p-2.5 space-y-1.5 max-h-[460px] overflow-y-auto">
                    {col.items.length === 0 ? (
                      <p className="text-xs text-[var(--muted)] text-center py-6">ไม่พบข้อมูล</p>
                    ) : (
                      col.items.map((item) => {
                        const parent = item.parent_id ? unitById.get(item.parent_id) : undefined;
                        return (
                          <div
                            key={item.id}
                            className="rounded-xl px-3 py-2.5"
                            style={{
                              backgroundColor: 'var(--surface2)',
                              border: '1px solid var(--border)',
                            }}
                          >
                            <p className="text-[13px] font-semibold text-[var(--text)] leading-snug break-words">
                              {item.name_th}
                            </p>
                            {parent && (
                              <p className="text-[11px] text-[var(--muted)] mt-1 flex items-start gap-1">
                                <CornerDownRight className="w-3 h-3 mt-0.5 shrink-0" />
                                <span className="break-words">{parent.name_th}</span>
                              </p>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="bma-card p-4">
          {treeRoots.length === 0 ? (
            <p className="text-sm text-[var(--muted)] text-center py-10">ไม่พบข้อมูลโครงสร้างหน่วยงาน</p>
          ) : (
            renderTreeNodes(treeRoots)
          )}
        </div>
      )}
    </div>
  );
}

export default StructureReadOnlyPage;
