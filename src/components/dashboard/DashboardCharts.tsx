import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArcElement,
  BarController,
  BarElement,
  CategoryScale,
  Chart,
  DoughnutController,
  Legend,
  LinearScale,
  Tooltip,
  type ChartConfiguration,
} from 'chart.js';
import { BarChart3, PieChart, Tag } from 'lucide-react';
import { useOptionalTheme } from '@/contexts/ThemeContext';
import { GRAD_D, GRAD_L, getWorkColorMeta } from '@/utils/formatters';

Chart.register(
  DoughnutController,
  BarController,
  ArcElement,
  BarElement,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend
);

const DASH_FAI_STORAGE_KEY = 'stb_dashfai';

export type FaiChartMode = 'top' | 'all';

export interface ChartDatum {
  label: string;
  value: number;
}

export interface DashboardChartsProps {
  fyText: string;
  workTypeData: ReadonlyArray<ChartDatum>;
  natureData: ReadonlyArray<ChartDatum>;
  faiScoresData: ReadonlyArray<ChartDatum>;
  topTagsData: ReadonlyArray<ChartDatum>;
  totalTagCount?: number;
}

function readPersistedFaiMode(): FaiChartMode {
  try {
    if (typeof window === 'undefined') return 'top';
    return window.localStorage.getItem(DASH_FAI_STORAGE_KEY) === 'all' ? 'all' : 'top';
  } catch {
    return 'top';
  }
}

function persistFaiMode(mode: FaiChartMode): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(DASH_FAI_STORAGE_KEY, mode);
  } catch {
    // ignore storage restrictions
  }
}

interface ChartCanvasProps {
  config: ChartConfiguration;
  ariaLabel: string;
}

/**
 * Safe React wrapper for Chart.js canvases.
 * Always destroys any existing Chart instance bound to the canvas before recreating,
 * preventing "Canvas is already in use" errors across data/theme updates and StrictMode.
 */
function ChartCanvas({ config, ariaLabel }: ChartCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    if (chartRef.current) {
      chartRef.current.destroy();
      chartRef.current = null;
    }
    const existing = Chart.getChart(canvas);
    if (existing) {
      existing.destroy();
    }

    // Guard against environments without 2D canvas context (e.g. jsdom without canvas package)
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      ctx = null;
    }
    if (!ctx) return undefined;

    const safeConfig: ChartConfiguration = {
      ...config,
      data: {
        ...config.data,
        labels: config.data.labels ? [...config.data.labels] : undefined,
        datasets: config.data.datasets.map((ds) => ({ ...ds })),
      },
    };

    const instance = new Chart(canvas, safeConfig);
    chartRef.current = instance;

    return () => {
      instance.destroy();
      if (chartRef.current === instance) {
        chartRef.current = null;
      }
    };
  }, [config]);

  return <canvas ref={canvasRef} aria-label={ariaLabel} role="img" />;
}

export function DashboardCharts({
  fyText,
  workTypeData,
  natureData,
  faiScoresData,
  topTagsData,
  totalTagCount,
}: DashboardChartsProps) {
  const theme = useOptionalTheme();
  const isDark = Boolean(theme?.isDark);
  const [faiMode, setFaiMode] = useState<FaiChartMode>(() => readPersistedFaiMode());

  const handleFaiModeChange = (mode: FaiChartMode) => {
    setFaiMode(mode);
    persistFaiMode(mode);
  };

  const themeColors = useMemo(() => {
    const palette = isDark ? GRAD_D : GRAD_L;
    return palette.map(([, accent]) => accent);
  }, [isDark]);

  const tickColor = isDark ? '#D6C3B4' : '#475569';
  const gridColor = isDark ? '#3D322C' : '#EAE0D6';
  const borderColor = isDark ? '#1F1712' : '#FFFFFF';

  const workConfig = useMemo<ChartConfiguration<'doughnut'>>(() => {
    const labels = workTypeData.map((d) => d.label);
    const values = workTypeData.map((d) => d.value);
    const total = values.reduce((sum, v) => sum + Number(v || 0), 0);
    const colors = labels.map((label) => {
      const meta = getWorkColorMeta(label);
      return isDark ? meta.d : meta.l;
    });

    return {
      type: 'doughnut',
      data: {
        labels,
        datasets: [
          {
            data: values,
            backgroundColor: colors,
            borderColor,
            borderWidth: 3,
            hoverOffset: 10,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '56%',
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              color: tickColor,
              font: { size: 11.5, family: 'Sarabun, sans-serif' },
              padding: 12,
              usePointStyle: true,
              pointStyle: 'circle',
            },
          },
          tooltip: {
            callbacks: {
              label: (ctx) => {
                const v = Number(ctx.parsed || 0);
                const p = total ? Math.round((v / total) * 1000) / 10 : 0;
                return ` ${ctx.label} : ${v.toLocaleString('th-TH')} โครงการ (${p}%)`;
              },
            },
          },
        },
      },
    };
  }, [workTypeData, isDark, borderColor, tickColor]);

  const natureConfig = useMemo<ChartConfiguration<'doughnut'>>(() => {
    const labels = natureData.map((d) => d.label);
    const values = natureData.map((d) => d.value);
    const total = values.reduce((sum, v) => sum + Number(v || 0), 0);
    const natureColors = labels.map((label, idx) => {
      if (label === 'ภายในสังกัด') return isDark ? '#E6A885' : '#C97A57';
      if (label === 'ภายนอกสังกัด') return isDark ? '#2DD4BF' : '#0F766E';
      return themeColors[idx % themeColors.length];
    });

    return {
      type: 'doughnut',
      data: {
        labels,
        datasets: [
          {
            data: values,
            backgroundColor: natureColors,
            borderColor,
            borderWidth: 3,
            hoverOffset: 10,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '56%',
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              color: tickColor,
              font: { size: 11.5, family: 'Sarabun, sans-serif' },
              padding: 12,
              usePointStyle: true,
              pointStyle: 'circle',
            },
          },
          tooltip: {
            callbacks: {
              label: (ctx) => {
                const v = Number(ctx.parsed || 0);
                const p = total ? Math.round((v / total) * 1000) / 10 : 0;
                return ` ${ctx.label} : ${v.toLocaleString('th-TH')} โครงการ (${p}%)`;
              },
            },
          },
        },
      },
    };
  }, [natureData, isDark, themeColors, borderColor, tickColor]);

  const visibleFaiData = useMemo(
    () => (faiMode === 'all' ? faiScoresData : faiScoresData.slice(0, 5)),
    [faiMode, faiScoresData]
  );

  const faiConfig = useMemo<ChartConfiguration<'bar'>>(() => {
    const labels = visibleFaiData.map((d) => d.label);
    const values = visibleFaiData.map((d) => d.value);

    return {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: 'คะแนนรวม',
            data: values,
            backgroundColor: labels.map((_, i) => themeColors[i % themeColors.length]),
            borderRadius: 8,
            maxBarThickness: 30,
          },
        ],
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (ctx) => ` คะแนนรวม : ${Number(ctx.parsed.x || 0).toLocaleString('th-TH')} คะแนน`,
            },
          },
        },
        scales: {
          x: {
            beginAtZero: true,
            ticks: { precision: 0, color: tickColor },
            grid: { color: gridColor },
          },
          y: {
            grid: { display: false },
            ticks: {
              font: { size: 11, family: 'Sarabun, sans-serif' },
              color: tickColor,
            },
          },
        },
      },
    };
  }, [visibleFaiData, themeColors, tickColor, gridColor]);

  const visibleTagData = useMemo(() => topTagsData.slice(0, 5), [topTagsData]);

  const tagConfig = useMemo<ChartConfiguration<'bar'>>(() => {
    const labels = visibleTagData.map((d) => d.label);
    const values = visibleTagData.map((d) => d.value);

    return {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: 'จำนวนโครงการ',
            data: values,
            backgroundColor: labels.map((_, i) => themeColors[(i + 2) % themeColors.length]),
            borderRadius: 8,
            maxBarThickness: 30,
          },
        ],
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (ctx) =>
                ` จำนวนโครงการ : ${Number(ctx.parsed.x || 0).toLocaleString('th-TH')} โครงการ`,
            },
          },
        },
        scales: {
          x: {
            beginAtZero: true,
            ticks: { precision: 0, color: tickColor },
            grid: { color: gridColor },
          },
          y: {
            grid: { display: false },
            ticks: {
              font: { size: 11, family: 'Sarabun, sans-serif' },
              color: tickColor,
            },
          },
        },
      },
    };
  }, [visibleTagData, themeColors, tickColor, gridColor]);

  const effectiveTotalTags = totalTagCount ?? topTagsData.length;
  const faiHeight = Math.max(230, visibleFaiData.length * 44 + 40);
  const tagHeight = Math.max(230, visibleTagData.length * 44 + 40);

  return (
    <div className="space-y-4">
      {/* Row 1: 2 Doughnut Charts */}
      <div className="grid md:grid-cols-2 gap-4">
        <div className="bma-card p-5">
          <div className="flex items-center gap-2 mb-1">
            <PieChart className="w-4 h-4 shrink-0" style={{ color: 'var(--brand-1)' }} />
            <h3 className="font-bold text-sm text-[var(--text)]">
              สัดส่วนโครงการแยกตามประเภทงาน
            </h3>
          </div>
          <p className="text-[11px] text-[var(--muted)] mb-2">{fyText}</p>
          {workTypeData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-xs text-[var(--muted)]">
              ยังไม่มีข้อมูลโครงการใน{fyText}
            </div>
          ) : (
            <div className="relative h-64">
              <ChartCanvas
                config={workConfig as ChartConfiguration}
                ariaLabel="กราฟสัดส่วนโครงการแยกตามประเภทงาน"
              />
            </div>
          )}
        </div>

        <div className="bma-card p-5">
          <div className="flex items-center gap-2 mb-1">
            <PieChart className="w-4 h-4 shrink-0" style={{ color: 'var(--brand-1)' }} />
            <h3 className="font-bold text-sm text-[var(--text)]">
              สัดส่วนโครงการแยกตามลักษณะงาน
            </h3>
          </div>
          <p className="text-[11px] text-[var(--muted)] mb-2">{fyText}</p>
          {natureData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-xs text-[var(--muted)]">
              ยังไม่มีข้อมูลโครงการใน{fyText}
            </div>
          ) : (
            <div className="relative h-64">
              <ChartCanvas
                config={natureConfig as ChartConfiguration}
                ariaLabel="กราฟสัดส่วนโครงการแยกตามลักษณะงาน"
              />
            </div>
          )}
        </div>
      </div>

      {/* Row 2: 2 Horizontal Bar Charts */}
      <div className="grid lg:grid-cols-2 gap-4">
        <div className="bma-card p-5">
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <BarChart3 className="w-4 h-4 shrink-0" style={{ color: 'var(--brand-1)' }} />
            <h3 className="font-bold text-sm text-[var(--text)]">
              คะแนนรวมแยกตามส่วน / ฝ่าย
            </h3>
            {faiScoresData.length > 5 && (
              <div
                className="inline-flex rounded-lg overflow-hidden ml-auto"
                style={{ border: '1px solid var(--border)' }}
              >
                <button
                  type="button"
                  onClick={() => handleFaiModeChange('top')}
                  className="px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer"
                  style={
                    faiMode === 'top'
                      ? { backgroundColor: 'var(--brand-1)', color: '#FFFFFF' }
                      : { backgroundColor: 'var(--surface)', color: 'var(--muted)' }
                  }
                >
                  5 อันดับแรก
                </button>
                <button
                  type="button"
                  onClick={() => handleFaiModeChange('all')}
                  className="px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer"
                  style={
                    faiMode === 'all'
                      ? { backgroundColor: 'var(--brand-1)', color: '#FFFFFF' }
                      : { backgroundColor: 'var(--surface)', color: 'var(--muted)' }
                  }
                >
                  ทั้งหมด ({faiScoresData.length})
                </button>
              </div>
            )}
          </div>
          <p className="text-[11px] text-[var(--muted)] mb-3">เรียงตามลำดับโครงสร้างหน่วยงาน</p>
          {visibleFaiData.length === 0 ? (
            <div className="h-[230px] flex items-center justify-center text-xs text-[var(--muted)]">
              ยังไม่มีข้อมูลคะแนนแยกตามส่วน/ฝ่ายใน{fyText}
            </div>
          ) : (
            <div className="relative" style={{ height: `${faiHeight}px` }}>
              <ChartCanvas
                config={faiConfig as ChartConfiguration}
                ariaLabel="กราฟคะแนนรวมแยกตามส่วนและฝ่าย"
              />
            </div>
          )}
        </div>

        <div className="bma-card p-5">
          <div className="flex items-center gap-2 mb-1">
            <Tag className="w-4 h-4 shrink-0" style={{ color: 'var(--brand-1)' }} />
            <h3 className="font-bold text-sm text-[var(--text)]">
              จำนวนโครงการที่มีแท็กนี้
            </h3>
          </div>
          <p className="text-[11px] text-[var(--muted)] mb-3">
            1 โครงการเลือกได้หลายแท็ก ผลรวมของแท่งจึงมากกว่าจำนวนโครงการทั้งหมด
          </p>
          {visibleTagData.length === 0 ? (
            <div className="h-[230px] flex items-center justify-center text-xs text-[var(--muted)]">
              ยังไม่มีข้อมูลแท็กโครงการใน{fyText}
            </div>
          ) : (
            <>
              <div className="relative" style={{ height: `${tagHeight}px` }}>
                <ChartCanvas
                  config={tagConfig as ChartConfiguration}
                  ariaLabel="กราฟจำนวนโครงการตามแท็กยอดนิยม"
                />
              </div>
              {effectiveTotalTags > 5 && (
                <p className="text-[10.5px] text-[var(--muted)] mt-2 text-right">
                  แสดง 5 อันดับแรก จาก {effectiveTotalTags} แท็ก
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
