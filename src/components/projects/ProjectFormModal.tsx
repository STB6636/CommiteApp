import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  AlertTriangle,
  CalendarCheck,
  Check,
  FileCheck2,
  FileText,
  Lock,
  OctagonAlert,
  Paperclip,
  Plus,
  Save,
  Tag,
  Trash2,
  Unlock,
  UserSearch,
  UsersRound,
  X,
} from 'lucide-react';
import { ResponsiveModal } from '@/components/common/ResponsiveModal';
import { ThaiDatePicker, focusInvalidThaiDateInput } from '@/components/common/ThaiDatePicker';
import { ConflictConfirmDialog } from '@/components/projects/ConflictConfirmDialog';
import { MemberPickerModal } from '@/components/projects/MemberPickerModal';
import { useOptionalTheme } from '@/contexts/ThemeContext';
import { QUERY_KEYS } from '@/lib/queryClient';
import { commiteService } from '@/services/commiteService';
import { driveBridgeService, validateOrderPdfFile } from '@/services/driveBridgeService';
import { computePersonnelScores } from '@/services/personnelScoreService';
import { portalDirectoryService } from '@/services/portalDirectoryService';
import { confirmDialog } from '@/stores/useConfirmStore';
import { toast } from '@/stores/useToastStore';
import { useUiStore } from '@/stores/useUiStore';
import type {
  CommiteProject,
  CommitteeGroupKey,
  CommitteeTimes,
  ProjectNature,
  SaveProjectPayload,
  WorkType,
} from '@/types/commite.types';
import { validateProjectRules } from '@/utils/committeeRules';
import { formatFySeqLabel, fyOf } from '@/utils/fiscalYear';
import {
  WORK_OTHER,
  WORK_TYPES,
  formatFullName,
  formatPositionDisplay,
  getComPalettePair,
  normWorkType,
  normalizeCommitteeDisplayName,
  nv,
} from '@/utils/formatters';
import { formatThaiDateFull, getTodayIsoBangkok, toIsoDate } from '@/utils/thaiDate';

export interface ProjectFormModalProps {
  open: boolean;
  project?: CommiteProject | null;
  onClose: () => void;
  onSaved?: (saved: CommiteProject) => void;
}

interface DraftCommittee {
  localId: string;
  group_key: CommitteeGroupKey;
  ctype: string;
  ctype_other: string;
  times: CommitteeTimes;
  order_no: string;
  order_date: string;
  file_id: string;
  file_url: string;
  pendingFile: File | null;
  unlock: boolean;
  members: string[];
}

const GROUP_KEYS: ReadonlyArray<CommitteeGroupKey> = ['ก', 'ข', 'ค', 'ง'];
const TIMES_OPTIONS: ReadonlyArray<CommitteeTimes> = [1, 3, 6, 12];
const NATURE_OPTIONS: ReadonlyArray<ProjectNature> = ['ภายในสังกัด', 'ภายนอกสังกัด'];
const CTYPE_OTHER = 'อื่น ๆ';

let draftComSeq = 0;

function createBlankCommittee(groupKey: CommitteeGroupKey): DraftCommittee {
  draftComSeq += 1;
  return {
    localId: `com-${draftComSeq}-${Date.now()}`,
    group_key: groupKey,
    ctype: '',
    ctype_other: '',
    times: 1,
    order_no: '',
    order_date: '',
    file_id: '',
    file_url: '',
    pendingFile: null,
    unlock: false,
    members: [],
  };
}

function isOtherCtypeValue(val: string): boolean {
  const stripped = String(val || '')
    .trim()
    .replace(/^[ก-ฮ]\s+/, '')
    .trim();
  return stripped === 'อื่น ๆ' || stripped === 'อื่นๆ';
}

function normalizeTimes(val: unknown): CommitteeTimes {
  const n = Number(val);
  if (n === 3 || n === 6 || n === 12) return n;
  return 1;
}

function committeeDisplayTitle(com: DraftCommittee, idx: number): string {
  if (!com.ctype) return `คณะกรรมการชุดที่ ${idx + 1}`;
  return normalizeCommitteeDisplayName(com.ctype, com.ctype_other);
}

export function ProjectFormModal({
  open,
  project = null,
  onClose,
  onSaved,
}: ProjectFormModalProps) {
  const queryClient = useQueryClient();
  const theme = useOptionalTheme();
  const isDark = Boolean(theme?.isDark);

  const selectedFY = useUiStore((s) => s.selectedFY);
  const availableFYs = useUiStore((s) => s.availableFYs);
  const setAvailableFYs = useUiStore((s) => s.setAvailableFYs);
  const unlockAllStore = useUiStore((s) => s.unlockAll);
  const showBlockingLoader = useUiStore((s) => s.showBlockingLoader);
  const hideBlockingLoader = useUiStore((s) => s.hideBlockingLoader);

  const isEdit = Boolean(project?.id);
  const formBodyRef = useRef<HTMLDivElement | null>(null);

  // Form state
  const [name, setName] = useState('');
  const [detail, setDetail] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [workType, setWorkType] = useState<WorkType>('การจัดซื้อ');
  const [workTypeOther, setWorkTypeOther] = useState('');
  const [nature, setNature] = useState<ProjectNature>('ภายในสังกัด');
  const [projDate, setProjDate] = useState('');
  const [projDateInvalid, setProjDateInvalid] = useState(false);
  const [allowSameTorInspect, setAllowSameTorInspect] = useState(false);
  const [committees, setCommittees] = useState<DraftCommittee[]>([createBlankCommittee('ก')]);
  const [submitting, setSubmitting] = useState(false);

  // Nested modals state
  const [pickerComIdx, setPickerComIdx] = useState<number | null>(null);
  const [conflictState, setConflictState] = useState<{
    open: boolean;
    errors: string[];
    warns: string[];
  }>({ open: false, errors: [], warns: [] });

  // Load reference data when modal opens
  const { data: committeeTypes = [] } = useQuery({
    queryKey: ['commite-committee-types'],
    queryFn: () => commiteService.listCommitteeTypes(),
    enabled: open,
    staleTime: 60_000,
  });

  const { data: projectTags = [] } = useQuery({
    queryKey: ['commite-project-tags'],
    queryFn: () => commiteService.listProjectTags(),
    enabled: open,
    staleTime: 60_000,
  });

  const { data: allProjects = [], isLoading: isLoadingProjects } = useQuery({
    queryKey: ['projects', 'all'],
    queryFn: () => commiteService.listProjects('all'),
    enabled: open,
    staleTime: 30_000,
  });

  const { data: allMembers = [], isLoading: isLoadingMembers } = useQuery({
    queryKey: ['members', 'all'],
    queryFn: () => commiteService.listAllMembers('all'),
    enabled: open,
    staleTime: 30_000,
  });

  const { data: personnelPool = [] } = useQuery({
    queryKey: ['commite-personnel-pool'],
    queryFn: () => portalDirectoryService.getPersonnelPool(),
    enabled: open,
    staleTime: 60_000,
  });

  const { data: settings = {}, isFetched: isSettingsFetched } = useQuery({
    queryKey: ['commite-settings'],
    queryFn: () => commiteService.listSettings(),
    enabled: open,
    staleTime: 60_000,
  });

  const effectiveUnlockAll = useMemo(
    () => unlockAllStore || settings.unlockAll === 'on' || settings.unlockAll === 'true',
    [unlockAllStore, settings.unlockAll]
  );

  const folderOrder = useMemo(
    () => String(settings.folderOrder || settings.folder_order || '').trim(),
    [settings]
  );

  const gasBridgeUrl = useMemo(
    () => String(settings.gasBridgeUrl || settings.gas_bridge_url || '').trim(),
    [settings]
  );

  // Hydrate form when modal opens or project prop changes
  useEffect(() => {
    if (!open) return;

    if (project && project.id) {
      const normalizedWork = normWorkType(project.work_type);
      const isKnownWork = (WORK_TYPES as readonly string[]).includes(normalizedWork);
      setName(project.name || '');
      setDetail(project.detail || '');
      setTags(Array.isArray(project.tags) ? [...project.tags] : []);
      setWorkType(isKnownWork ? (normalizedWork as WorkType) : WORK_OTHER);
      setWorkTypeOther(
        isKnownWork ? project.work_type_other || '' : project.work_type_other || project.work_type || ''
      );
      setNature(project.nature === 'ภายนอกสังกัด' ? 'ภายนอกสังกัด' : 'ภายในสังกัด');
      setProjDate(toIsoDate(project.proj_date) || getTodayIsoBangkok());
      setAllowSameTorInspect(Boolean(project.allow_same_tor_inspect));

      const hydratedComs: DraftCommittee[] =
        project.committees && project.committees.length > 0
          ? project.committees.slice(0, 4).map((c, idx) => {
              draftComSeq += 1;
              return {
                localId: `com-edit-${c.id || draftComSeq}-${idx}`,
                group_key: GROUP_KEYS[idx] ?? 'ก',
                ctype: c.ctype || '',
                ctype_other: c.ctype_other || '',
                times: normalizeTimes(c.times),
                order_no: c.order_no || '',
                order_date: toIsoDate(c.order_date),
                file_id: c.file_id || '',
                file_url: c.file_url || '',
                pendingFile: null,
                unlock: Boolean(c.unlock),
                members: Array.from(
                  new Set((c.members ?? []).map((m) => String(m.person_id)).filter(Boolean))
                ),
              };
            })
          : [createBlankCommittee('ก')];

      setCommittees(hydratedComs);
    } else {
      setName('');
      setDetail('');
      setTags([]);
      setWorkType('การจัดซื้อ');
      setWorkTypeOther('');
      setNature('ภายในสังกัด');
      setProjDate(getTodayIsoBangkok());
      setAllowSameTorInspect(false);
      setCommittees([createBlankCommittee('ก')]);
    }

    setProjDateInvalid(false);
    setPickerComIdx(null);
    setConflictState({ open: false, errors: [], warns: [] });
  }, [open, project]);

  // Committee type options + seq map for COM_PALETTE (ctype.seq % 4)
  const { ctypeOptions, ctypeSeqMap } = useMemo(() => {
    const active = committeeTypes.filter((ct) => ct.is_active !== false);
    const seqMap = new Map<string, number>();
    const names: string[] = [];

    for (const ct of active) {
      const trimmed = String(ct.name || '').trim();
      if (!trimmed) continue;
      if (!seqMap.has(trimmed)) {
        seqMap.set(trimmed, Number(ct.seq ?? names.length));
        names.push(trimmed);
      }
    }

    // Ensure currently saved ctype values remain selectable
    for (const c of committees) {
      const trimmed = String(c.ctype || '').trim();
      if (trimmed && !names.includes(trimmed)) {
        names.push(trimmed);
      }
    }

    if (!names.some((n) => isOtherCtypeValue(n))) {
      names.push(CTYPE_OTHER);
    }

    return { ctypeOptions: names, ctypeSeqMap: seqMap };
  }, [committeeTypes, committees]);

  const availableTagNames = useMemo(() => {
    const active = projectTags
      .filter((t) => t.is_active !== false)
      .map((t) => String(t.name || '').trim())
      .filter(Boolean);
    const merged = Array.from(new Set([...active, ...tags]));
    return merged;
  }, [projectTags, tags]);

  // Compute personnel scores & Rule 3 lock state (excluding current project if editing)
  const scoredResult = useMemo(
    () =>
      computePersonnelScores({
        personnel: personnelPool,
        allProjects,
        allMembers,
        selectedFY,
        excludeProjectId: project?.id ?? null,
      }),
    [personnelPool, allProjects, allMembers, selectedFY, project?.id]
  );

  // Live FY & fySeqLabel preview
  const previewFy = useMemo(() => fyOf(projDate), [projDate]);
  const previewSeqLabel = useMemo(() => {
    if (!previewFy) return '-';
    if (project?.id && Number(project.fy) === previewFy && (project.seq_label || project.fy_seq)) {
      return project.seq_label || formatFySeqLabel(project.fy_seq, previewFy);
    }
    if (isLoadingProjects) return 'กำลังคำนวณ...';
    const countInFy = allProjects.filter(
      (p) => p.id !== project?.id && (Number(p.fy) || fyOf(p.proj_date)) === previewFy
    ).length;
    return formatFySeqLabel(countInFy + 1, previewFy);
  }, [previewFy, project, allProjects, isLoadingProjects]);

  // Helper: find duplicate committee group(s) for a member in other committees of this project
  const findDuplicateGroup = (personId: string, currentComIdx: number): string => {
    if (allowSameTorInspect) return '';
    const otherIndices: number[] = [];
    for (let i = 0; i < committees.length; i += 1) {
      if (i === currentComIdx) continue;
      if (committees[i].members.includes(personId)) {
        otherIndices.push(i);
      }
    }
    return otherIndices.map((i) => committees[i].group_key).join(', ');
  };

  // Committee mutators
  const updateCommittee = (idx: number, patch: Partial<DraftCommittee>) => {
    setCommittees((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, ...patch } : item))
    );
  };

  const handleAddCommittee = () => {
    if (committees.length >= 4) {
      toast.warning('เพิ่มได้สูงสุด 4 คณะกรรมการต่อ 1 โครงการ');
      return;
    }
    const nextKey = GROUP_KEYS[committees.length] ?? 'ง';
    setCommittees((prev) => [...prev, createBlankCommittee(nextKey)]);
  };

  const handleRemoveCommittee = (idx: number) => {
    if (committees.length <= 1) {
      toast.warning('ต้องมีคณะกรรมการอย่างน้อย 1 ชุด');
      return;
    }
    setCommittees((prev) =>
      prev
        .filter((_, i) => i !== idx)
        .map((c, newIdx) => ({ ...c, group_key: GROUP_KEYS[newIdx] ?? 'ก' }))
    );
  };

  const handleRemoveMember = (comIdx: number, personId: string) => {
    setCommittees((prev) =>
      prev.map((c, i) =>
        i === comIdx ? { ...c, members: c.members.filter((id) => id !== personId) } : c
      )
    );
  };

  const handlePickPdfFile = (comIdx: number, file: File | null) => {
    if (!file) return;
    const check = validateOrderPdfFile(file);
    if (!check.valid) {
      toast.error(check.error || 'ไฟล์ PDF ไม่ถูกต้อง');
      return;
    }
    if (isSettingsFetched && !folderOrder) {
      toast.error(
        'ยังไม่ได้ตั้งค่าโฟลเดอร์เอกสารคำสั่ง (folderOrder) กรุณาไปที่ ตั้งค่าระบบ › ตั้งค่าทั่วไป ก่อน'
      );
      return;
    }
    updateCommittee(comIdx, { pendingFile: file });
    toast.success(`แนบไฟล์ ${file.name} แล้ว (พร้อมอัปโหลดเมื่อบันทึก)`);
  };

  const handleClearPdfFile = async (comIdx: number) => {
    const com = committees[comIdx];
    if (!com) return;
    if (com.pendingFile) {
      updateCommittee(comIdx, { pendingFile: null });
      toast.info('ยกเลิกไฟล์ที่เลือกใหม่แล้ว');
      return;
    }
    if (com.file_id || com.file_url) {
      const ok = await confirmDialog({
        variant: 'warning',
        title: 'ถอดไฟล์คำสั่งแนบ?',
        message: 'ไฟล์คำสั่งเดิมจะถูกถอดออกจากคณะกรรมการชุดนี้เมื่อกดบันทึกโครงการ',
        confirmText: 'ถอดไฟล์แนบ',
        cancelText: 'ยกเลิก',
      });
      if (!ok) return;
      updateCommittee(comIdx, { file_id: '', file_url: '' });
      toast.info('ถอดไฟล์แนบออกแล้ว');
    }
  };

  const toggleTag = (tagName: string) => {
    setTags((prev) =>
      prev.includes(tagName) ? prev.filter((t) => t !== tagName) : [...prev, tagName]
    );
  };

  // Used-elsewhere map for MemberPickerModal
  const pickerUsedElsewhere = useMemo(() => {
    if (pickerComIdx === null || allowSameTorInspect) return {};
    const groupsByPerson = new Map<string, CommitteeGroupKey[]>();
    committees.forEach((c, idx) => {
      if (idx === pickerComIdx) return;
      for (const pid of c.members) {
        const list = groupsByPerson.get(pid);
        if (list) {
          if (!list.includes(c.group_key)) list.push(c.group_key);
        } else {
          groupsByPerson.set(pid, [c.group_key]);
        }
      }
    });
    const map: Record<string, string> = {};
    groupsByPerson.forEach((groups, pid) => {
      map[pid] = groups.join(', ');
    });
    return map;
  }, [committees, pickerComIdx, allowSameTorInspect]);

  // Execute actual upload + RPC save
  const executeSave = async (force: boolean) => {
    if (submitting) return;
    setSubmitting(true);
    try {
      // 1. Sequentially upload any pending PDF files
      const pendingList = committees
        .map((c, idx) => ({ idx, file: c.pendingFile }))
        .filter((item): item is { idx: number; file: File } => Boolean(item.file));

      const uploadedResults = new Map<number, { fileId: string; url: string }>();

      if (pendingList.length > 0) {
        for (let step = 0; step < pendingList.length; step += 1) {
          const { idx, file } = pendingList[step];
          showBlockingLoader(
            `กำลังอัปโหลดไฟล์คำสั่ง (${step + 1}/${pendingList.length}) : ${file.name}...`
          );
          const up = await driveBridgeService.uploadOrderPdf({
            gasBridgeUrl,
            folderOrder,
            file,
          });
          uploadedResults.set(idx, { fileId: up.fileId, url: up.url });
          // Persist uploaded result in local draft immediately so retry won't re-upload
          setCommittees((prev) =>
            prev.map((c, i) =>
              i === idx ? { ...c, file_id: up.fileId, file_url: up.url, pendingFile: null } : c
            )
          );
        }
      }

      // 2. Build SaveProjectPayload
      showBlockingLoader('กำลังบันทึกข้อมูลโครงการ...');
      const payload: SaveProjectPayload = {
        ...(project?.id ? { id: project.id } : {}),
        name: name.trim(),
        detail: detail.trim(),
        work_type: workType,
        work_type_other: workType === WORK_OTHER ? workTypeOther.trim() : '',
        nature,
        proj_date: projDate,
        tags,
        status: project?.status || 'ดำเนินการ',
        allow_same_tor_inspect: allowSameTorInspect,
        committees: committees.map((c, idx) => {
          const uploaded = uploadedResults.get(idx);
          return {
            group_key: GROUP_KEYS[idx] ?? c.group_key,
            ctype: c.ctype.trim(),
            ctype_other: isOtherCtypeValue(c.ctype) ? c.ctype_other.trim() : '',
            times: c.times,
            order_no: c.order_no.trim(),
            order_date: c.order_date ? c.order_date : null,
            file_id: uploaded ? uploaded.fileId : c.file_id,
            file_url: uploaded ? uploaded.url : c.file_url,
            unlock: Boolean(c.unlock),
            members: c.members,
          };
        }),
      };

      const saved = await commiteService.saveProject(payload);

      // 3. Invalidate React Query caches (both local & shared QUERY_KEYS)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['projects'] }),
        queryClient.invalidateQueries({ queryKey: ['members'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['auditLogs'] }),
        queryClient.invalidateQueries({ queryKey: ['commiteapp', 'audit_logs'] }),
        queryClient.invalidateQueries({ queryKey: ['commite-project-detail'] }),
        queryClient.invalidateQueries({ queryKey: ['commite-person-profile'] }),
        queryClient.invalidateQueries({ queryKey: ['commite-scored-personnel'] }),
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.projects }),
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.appointments }),
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.committeeScores }),
      ]);

      if (saved.fy && !availableFYs.includes(Number(saved.fy))) {
        setAvailableFYs([...availableFYs, Number(saved.fy)]);
      }

      setConflictState({ open: false, errors: [], warns: [] });
      toast.success(
        `บันทึกโครงการลำดับ ${saved.seq_label || formatFySeqLabel(saved.fy_seq, saved.fy)} เรียบร้อยแล้ว`
      );
      if (force) {
        toast.info('บันทึกโครงการโดยข้ามเงื่อนไขการแต่งตั้งแล้ว');
      }
      if (saved.fy && selectedFY !== 'all' && Number(saved.fy) !== Number(selectedFY)) {
        toast.info(`โครงการนี้อยู่ในปีงบประมาณ ${saved.fy} — เปลี่ยนตัวกรองปีงบประมาณด้านบนเพื่อดู`);
      }

      onSaved?.(saved);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ไม่สามารถบันทึกโครงการได้';
      toast.error(msg);
    } finally {
      hideBlockingLoader();
      setSubmitting(false);
    }
  };

  // Validate form & check 3 Core Committee Rules before saving
  const handleSubmit = async () => {
    if (submitting) return;
    if (focusInvalidThaiDateInput(formBodyRef.current)) return;

    if (!name.trim()) {
      toast.error('กรุณากรอกชื่อโครงการ / กิจกรรม');
      return;
    }
    if (!projDate || !fyOf(projDate)) {
      toast.error('กรุณาเลือกวันที่อนุมัติโครงการ');
      return;
    }
    if (workType === WORK_OTHER && !workTypeOther.trim()) {
      toast.error('กรุณาระบุรายละเอียดประเภทงาน "อื่นๆ"');
      return;
    }

    const formErrors: string[] = [];
    committees.forEach((c, idx) => {
      if (!c.ctype.trim()) {
        formErrors.push(`คณะกรรมการชุดที่ ${idx + 1} ยังไม่ได้เลือกประเภท`);
      } else if (isOtherCtypeValue(c.ctype) && !c.ctype_other.trim()) {
        formErrors.push(`คณะกรรมการชุดที่ ${idx + 1} ยังไม่ได้ระบุประเภทอื่น ๆ`);
      }
      if (c.members.length === 0) {
        formErrors.push(`${committeeDisplayTitle(c, idx)} ยังไม่มีรายชื่อกรรมการ`);
      }
    });

    if (formErrors.length > 0) {
      toast.error(formErrors[0]);
      return;
    }

    if (isLoadingProjects || isLoadingMembers) {
      toast.warning('กำลังโหลดข้อมูลอ้างอิงเพื่อตรวจสอบเงื่อนไข กรุณารอสักครู่แล้วลองใหม่');
      return;
    }

    // Run 3 Core Committee Rules validation
    const ruleCheck = validateProjectRules({
      committees: committees.map((c, idx) => ({
        group_key: GROUP_KEYS[idx] ?? c.group_key,
        ctype: c.ctype,
        ctype_other: c.ctype_other,
        unlock: c.unlock,
        members: c.members,
      })),
      existingProjectId: project?.id ?? null,
      projects: allProjects,
      members: allMembers,
      personnelById: scoredResult.byId,
      unlockAll: effectiveUnlockAll,
      allowSameTorInspect,
      force: false,
    });

    const blockingWarns = ruleCheck.warns.filter((w) => !w.startsWith('[ข้อยกเว้น'));

    if (ruleCheck.errors.length > 0 || blockingWarns.length > 0) {
      setConflictState({
        open: true,
        errors: ruleCheck.errors,
        warns: ruleCheck.warns,
      });
      return;
    }

    await executeSave(false);
  };

  const activePickerCom = pickerComIdx !== null ? committees[pickerComIdx] : null;

  return (
    <>
      <ResponsiveModal
        open={open}
        onClose={onClose}
        title={isEdit ? 'แก้ไขโครงการ / กิจกรรม' : 'เพิ่มโครงการ / กิจกรรม'}
        subtitle={
          isEdit
            ? `แก้ไขรายละเอียดและรายชื่อคณะกรรมการ (${project?.seq_label || formatFySeqLabel(project?.fy_seq, project?.fy)})`
            : 'กรอกรายละเอียดโครงการและแต่งตั้งคณะกรรมการ (สูงสุด 4 ชุด ก–ง)'
        }
        icon={isEdit ? 'fa-pen-to-square' : 'fa-folder-plus'}
        size="xl"
        panelClassName="!max-w-4xl h-[92dvh] sm:h-[88dvh]"
        bodyClassName="flex-1 overflow-y-auto p-5 space-y-5"
        preventBackdropClose={submitting}
        footer={
          <div className="flex flex-wrap items-center justify-end gap-2 w-full">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="bma-btn-outline disabled:opacity-50"
            >
              ยกเลิก
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={submitting}
              className="bma-btn-primary disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>{submitting ? 'กำลังบันทึก...' : isEdit ? 'บันทึกการแก้ไข' : 'บันทึกโครงการ'}</span>
            </button>
          </div>
        }
      >
        <div ref={formBodyRef} className="space-y-5">
        {/* Project Basic Info */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2">
            <label className="bma-label" htmlFor="proj-form-name">
              ชื่อโครงการ / กิจกรรม <span className="text-red-500">*</span>
            </label>
            <input
              id="proj-form-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="ระบุชื่อโครงการ / กิจกรรม..."
              className="bma-input"
            />
          </div>

          <div className="md:col-span-2">
            <label className="bma-label" htmlFor="proj-form-detail">
              รายละเอียด
            </label>
            <textarea
              id="proj-form-detail"
              rows={2}
              value={detail}
              onChange={(e) => setDetail(e.target.value)}
              placeholder="รายละเอียดเพิ่มเติม (ถ้ามี)..."
              className="bma-input resize-y"
            />
          </div>

          {/* Multi-select Project Tags */}
          <div
            className="md:col-span-2 rounded-xl p-4"
            style={{ backgroundColor: 'var(--surface2)', border: '1px solid var(--border)' }}
          >
            <div className="flex flex-wrap items-center gap-2 mb-2.5">
              <Tag className="w-4 h-4 shrink-0" style={{ color: 'var(--brand-1)' }} />
              <span className="text-sm font-bold text-[var(--text)]">แท็กรายละเอียดโครงการ</span>
              <span
                className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold"
                style={{ backgroundColor: 'var(--chip)', color: 'var(--chip-tx)' }}
              >
                {tags.length} รายการ
              </span>
              <span className="text-[11px] text-[var(--muted)] ml-auto">
                จัดการตัวเลือกที่ ตั้งค่าระบบ › แท็กโครงการ
              </span>
            </div>

            {availableTagNames.length === 0 ? (
              <p className="text-xs text-[var(--muted)]">
                ยังไม่มีแท็กในระบบ — เพิ่มได้ที่ ตั้งค่าระบบ › แท็กโครงการ
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {availableTagNames.map((t) => {
                  const isOn = tags.includes(t);
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => toggleTag(t)}
                      className={`tagbtn${isOn ? ' on' : ''}`}
                    >
                      {isOn ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                      <span>{t}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Work Type */}
          <div>
            <label className="bma-label" htmlFor="proj-form-worktype">
              ประเภทงาน <span className="text-red-500">*</span>
            </label>
            <select
              id="proj-form-worktype"
              value={workType}
              onChange={(e) => {
                const next = e.target.value as WorkType;
                setWorkType(next);
                if (next !== WORK_OTHER) setWorkTypeOther('');
              }}
              className="bma-input"
            >
              {WORK_TYPES.map((wt) => (
                <option key={wt} value={wt}>
                  {wt}
                </option>
              ))}
            </select>
            {workType === WORK_OTHER && (
              <div className="mt-2">
                <input
                  type="text"
                  value={workTypeOther}
                  onChange={(e) => setWorkTypeOther(e.target.value)}
                  placeholder="ระบุรายละเอียดประเภทงาน *"
                  className="bma-input"
                />
              </div>
            )}
          </div>

          {/* Nature */}
          <div>
            <label className="bma-label" htmlFor="proj-form-nature">
              ลักษณะงาน
            </label>
            <select
              id="proj-form-nature"
              value={nature}
              onChange={(e) => setNature(e.target.value as ProjectNature)}
              className="bma-input"
            >
              {NATURE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          {/* Approval Date + Live FY & fySeqLabel Preview */}
          <div className="md:col-span-2">
            <label className="bma-label" htmlFor="proj-form-date">
              วันที่อนุมัติโครงการ <span className="text-red-500">*</span>
            </label>
            <ThaiDatePicker
              id="proj-form-date"
              value={projDate}
              onChange={setProjDate}
              onInvalidChange={(invalid) => setProjDateInvalid(invalid)}
              ariaLabel="วันที่อนุมัติโครงการ"
            />
            <div
              className="mt-2 rounded-xl px-3.5 py-2.5 text-xs leading-relaxed"
              style={{ backgroundColor: 'var(--surface2)', border: '1px solid var(--border)' }}
            >
              {projDateInvalid || !previewFy ? (
                <span className="inline-flex items-center gap-1.5 text-red-600 dark:text-red-400 font-semibold">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {projDateInvalid
                      ? 'กรุณาระบุวันที่อนุมัติโครงการ พ.ศ. ให้ถูกต้อง'
                      : 'กรุณาเลือกวันที่อนุมัติโครงการ'}
                  </span>
                </span>
              ) : (
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <CalendarCheck
                      className="w-3.5 h-3.5 shrink-0"
                      style={{ color: 'var(--brand-1)' }}
                    />
                    <strong style={{ color: 'var(--brand-1)' }}>
                      {formatThaiDateFull(projDate)}
                    </strong>
                    <span className="text-[var(--muted)]">·</span>
                    <span>
                      ปีงบประมาณ <strong>{previewFy}</strong>
                    </span>
                    <span className="text-[var(--muted)]">·</span>
                    <span>
                      ลำดับโครงการ{' '}
                      <strong
                        className="px-2 py-0.5 rounded-full text-[11px]"
                        style={{ backgroundColor: 'var(--chip)', color: 'var(--chip-tx)' }}
                      >
                        {previewSeqLabel}
                      </strong>
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--muted)]">
                    ลำดับโครงการจะถูกจัดเรียงใหม่อัตโนมัติตามวันที่อนุมัติภายในปีงบประมาณเดียวกัน
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Rule 2 Unlock Toggle (Option ก: Allow same person across ANY committees in project) */}
          <div
            className="md:col-span-2 rounded-xl p-4 flex items-start justify-between gap-4"
            style={{
              backgroundColor: allowSameTorInspect
                ? isDark
                  ? 'rgba(16, 185, 129, 0.12)'
                  : 'rgba(16, 185, 129, 0.08)'
                : 'var(--surface2)',
              border: allowSameTorInspect
                ? '1px solid rgba(16, 185, 129, 0.45)'
                : '1px solid var(--border)',
            }}
          >
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  id="proj-allow-tor-inspect-label"
                  className="text-sm font-bold text-[var(--text)]"
                >
                  ปลดล็อกการแต่งตั้งซ้ำคณะ (อนุญาตให้บุคลากร 1 คน เป็นกรรมการได้หลายคณะในโครงการนี้)
                </span>
                {allowSameTorInspect && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200">
                    ปลดล็อกหลายคณะฯ
                  </span>
                )}
              </div>
              <p className="text-xs text-[var(--muted)] leading-relaxed">
                ผ่อนปรนกฎข้อ 2 ให้สามารถเลือกบุคลากรคนเดียวกันในหลายคณะกรรมการภายในโครงการนี้ได้ (กฎห้ามประเภทคณะซ้ำ และกฎเว้น 1 โครงการยังคงมีผลตามปกติ)
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={allowSameTorInspect}
              aria-labelledby="proj-allow-tor-inspect-label"
              onClick={() => setAllowSameTorInspect((prev) => !prev)}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:ring-offset-2 ${
                allowSameTorInspect
                  ? 'bg-emerald-500'
                  : 'bg-slate-300 dark:bg-slate-600'
              }`}
            >
              <span
                aria-hidden="true"
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                  allowSameTorInspect ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>

        {/* Committees Section (1-4 Committees ก-ง) */}
        <div className="pt-2">
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <UsersRound className="w-4 h-4" style={{ color: 'var(--brand-1)' }} />
            <h4 className="font-bold text-sm text-[var(--text)]">คณะกรรมการ</h4>
            <span
              className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold"
              style={{ backgroundColor: 'var(--chip)', color: 'var(--chip-tx)' }}
            >
              {committees.length} / 4 ชุด
            </span>
            <button
              type="button"
              onClick={handleAddCommittee}
              disabled={committees.length >= 4}
              className="bma-btn-outline !py-1.5 !px-3 !text-xs ml-auto disabled:opacity-40"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>เพิ่มคณะกรรมการ</span>
            </button>
          </div>

          <div className="space-y-4">
            {committees.map((com, ci) => {
              const seqForColor = ctypeSeqMap.has(com.ctype)
                ? ctypeSeqMap.get(com.ctype)!
                : ci;
              const [c0, c1] = getComPalettePair(seqForColor, isDark);
              const isOtherCtype = isOtherCtypeValue(com.ctype);
              const hasFile = Boolean(com.pendingFile || com.file_id || com.file_url);

              return (
                <div
                  key={com.localId}
                  className="rounded-2xl overflow-hidden"
                  style={{ border: '1px solid var(--border)', backgroundColor: 'var(--surface)' }}
                >
                  {/* Colored Committee Header */}
                  <div
                    className="px-4 py-2.5 text-white flex flex-wrap items-center gap-2"
                    style={{ background: `linear-gradient(120deg, ${c0}, ${c1})` }}
                  >
                    <span className="w-6 h-6 rounded-lg bg-white/25 flex items-center justify-center text-xs font-extrabold shrink-0">
                      {com.group_key}
                    </span>
                    <span className="text-sm font-bold break-words">
                      {committeeDisplayTitle(com, ci)}
                    </span>
                    {com.unlock && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-white/25 text-white">
                        <Unlock className="w-3 h-3" />
                        <span>ปลดล็อก</span>
                      </span>
                    )}
                    {hasFile && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-white/25 text-white">
                        <Paperclip className="w-3 h-3" />
                        <span>มีไฟล์</span>
                      </span>
                    )}

                    {ci > 0 ? (
                      <button
                        type="button"
                        onClick={() => handleRemoveCommittee(ci)}
                        aria-label={`ลบคณะกรรมการชุดที่ ${ci + 1}`}
                        className="ml-auto p-1 rounded-lg bg-white/15 hover:bg-white/30 text-white transition cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    ) : (
                      <span className="ml-auto inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-white/20 text-white">
                        ชุดหลัก
                      </span>
                    )}
                  </div>

                  {/* Committee Form Fields */}
                  <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {/* ctype */}
                    <div>
                      <label className="bma-label" htmlFor={`com-ctype-${ci}`}>
                        ประเภทคณะกรรมการ <span className="text-red-500">*</span>
                      </label>
                      <select
                        id={`com-ctype-${ci}`}
                        value={com.ctype}
                        onChange={(e) => {
                          const val = e.target.value;
                          updateCommittee(ci, {
                            ctype: val,
                            ctype_other: isOtherCtypeValue(val) ? com.ctype_other : '',
                          });
                        }}
                        className="bma-input !text-xs"
                      >
                        <option value="">— เลือกประเภท —</option>
                        {ctypeOptions.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* ctype_other */}
                    {isOtherCtype && (
                      <div>
                        <label className="bma-label" htmlFor={`com-ctype-other-${ci}`}>
                          ระบุประเภทอื่น ๆ <span className="text-red-500">*</span>
                        </label>
                        <input
                          id={`com-ctype-other-${ci}`}
                          type="text"
                          value={com.ctype_other}
                          onChange={(e) => updateCommittee(ci, { ctype_other: e.target.value })}
                          placeholder="ระบุชื่อคณะกรรมการ..."
                          className="bma-input !text-xs"
                        />
                      </div>
                    )}

                    {/* times */}
                    <div>
                      <label className="bma-label" htmlFor={`com-times-${ci}`}>
                        จำนวนการทำงาน (คะแนน)
                      </label>
                      <select
                        id={`com-times-${ci}`}
                        value={com.times}
                        onChange={(e) =>
                          updateCommittee(ci, { times: normalizeTimes(e.target.value) })
                        }
                        className="bma-input !text-xs"
                      >
                        {TIMES_OPTIONS.map((t) => (
                          <option key={t} value={t}>
                            {t} ครั้ง = {t} คะแนน
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* order_no */}
                    <div>
                      <label className="bma-label" htmlFor={`com-order-no-${ci}`}>
                        เลขที่คำสั่ง
                      </label>
                      <input
                        id={`com-order-no-${ci}`}
                        type="text"
                        value={com.order_no}
                        onChange={(e) => updateCommittee(ci, { order_no: e.target.value })}
                        placeholder="เช่น 123/2569"
                        className="bma-input !text-xs"
                      />
                    </div>

                    {/* order_date + Thai date preview */}
                    <div>
                      <label className="bma-label" htmlFor={`com-order-date-${ci}`}>
                        วันที่คำสั่ง
                      </label>
                      <ThaiDatePicker
                        id={`com-order-date-${ci}`}
                        value={com.order_date}
                        onChange={(iso) => updateCommittee(ci, { order_date: iso })}
                        compact
                        showThaiPreview
                        ariaLabel={`วันที่คำสั่ง คณะกรรมการชุดที่ ${ci + 1}`}
                      />
                    </div>

                    {/* PDF Upload */}
                    <div>
                      <label className="bma-label" htmlFor={`com-pdf-${ci}`}>
                        ไฟล์คำสั่ง (PDF สูงสุด 9 MB)
                      </label>
                      <input
                        id={`com-pdf-${ci}`}
                        type="file"
                        accept="application/pdf"
                        onChange={(e) => {
                          const file = e.target.files?.[0] ?? null;
                          handlePickPdfFile(ci, file);
                          e.target.value = '';
                        }}
                        className="bma-input !py-1.5 !text-xs mb-1.5 file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-[var(--chip)] file:text-[var(--chip-tx)] cursor-pointer"
                      />

                      {com.pendingFile ? (
                        <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-300 dark:border-emerald-800/70">
                          <FileCheck2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-200 flex-1 truncate">
                            {com.pendingFile.name}
                          </span>
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-900 dark:text-emerald-200 shrink-0">
                            ไฟล์ใหม่
                          </span>
                          <button
                            type="button"
                            onClick={() => handleClearPdfFile(ci)}
                            aria-label="ยกเลิกไฟล์ที่เลือก"
                            className="p-1 rounded text-red-600 hover:bg-red-100 dark:hover:bg-red-950/60 shrink-0 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : com.file_id || com.file_url ? (
                        <div
                          className="flex items-center gap-2 px-3 py-2 rounded-xl"
                          style={{
                            backgroundColor: 'var(--surface2)',
                            border: '1px solid var(--border)',
                          }}
                        >
                          <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                          <span className="text-xs text-[var(--text)] flex-1">ไฟล์คำสั่งเดิม</span>
                          <button
                            type="button"
                            onClick={() => {
                              const opened = driveBridgeService.openDrivePdf(
                                com.file_id,
                                com.file_url
                              );
                              if (!opened) toast.warning('ไม่มีลิงก์ไฟล์แนบ');
                            }}
                            className="bma-btn-outline !py-0.5 !px-2 !text-[11px]"
                          >
                            เปิดดู
                          </button>
                          <button
                            type="button"
                            onClick={() => handleClearPdfFile(ci)}
                            aria-label="ลบไฟล์แนบเดิม"
                            className="p-1 rounded text-red-600 hover:bg-red-100 dark:hover:bg-red-950/60 shrink-0 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <p className="text-[11px] text-[var(--muted)] px-1">ยังไม่มีไฟล์แนบ</p>
                      )}
                    </div>

                    {/* Per-committee unlock checkbox (Purple highlight #7C3AED) */}
                    <div
                      className="md:col-span-2 rounded-xl px-3.5 py-2.5 transition-colors"
                      style={
                        com.unlock
                          ? {
                              backgroundColor: 'rgba(124, 58, 237, 0.12)',
                              border: '1px solid #7C3AED',
                            }
                          : {
                              backgroundColor: 'var(--surface2)',
                              border: '1px solid var(--border)',
                            }
                      }
                    >
                      <label className="flex items-center gap-2.5 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={com.unlock}
                          onChange={(e) => updateCommittee(ci, { unlock: e.target.checked })}
                          className="w-4 h-4 rounded cursor-pointer"
                          style={{ accentColor: '#7C3AED' }}
                        />
                        {com.unlock ? (
                          <Unlock className="w-4 h-4 shrink-0" style={{ color: '#7C3AED' }} />
                        ) : (
                          <Lock className="w-4 h-4 shrink-0 text-[var(--muted)]" />
                        )}
                        <span
                          className="text-xs font-bold"
                          style={{ color: com.unlock ? '#7C3AED' : 'var(--muted)' }}
                        >
                          ปลดล็อกเงื่อนไขสำหรับคณะกรรมการชุดนี้
                        </span>
                      </label>
                    </div>

                    {/* Members Table inside Committee */}
                    <div className="md:col-span-2">
                      <div className="flex flex-wrap items-center gap-2 mb-2">
                        <span className="bma-label !mb-0">รายชื่อคณะกรรมการ</span>
                        <span
                          className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold"
                          style={{ backgroundColor: 'var(--chip)', color: 'var(--chip-tx)' }}
                        >
                          {com.members.length} คน
                        </span>
                        <button
                          type="button"
                          onClick={() => setPickerComIdx(ci)}
                          className="bma-btn-primary !py-1.5 !px-3 !text-xs ml-auto"
                        >
                          <UserSearch className="w-3.5 h-3.5" />
                          <span>ค้นหา / เลือกรายชื่อ</span>
                        </button>
                      </div>

                      <div
                        className="rounded-xl overflow-x-auto"
                        style={{ border: '1px solid var(--border)' }}
                      >
                        <table className="tbl">
                          <thead>
                            <tr>
                              <th style={{ width: '44px' }} className="!text-center">
                                #
                              </th>
                              <th>ชื่อ-นามสกุล</th>
                              <th>ตำแหน่ง</th>
                              <th>สังกัด</th>
                              <th style={{ width: '74px' }} className="!text-center">
                                คะแนน
                              </th>
                              <th style={{ width: '48px' }} />
                            </tr>
                          </thead>
                          <tbody>
                            {com.members.length === 0 ? (
                              <tr>
                                <td
                                  colSpan={6}
                                  className="text-center py-6 text-xs text-[var(--muted)]"
                                >
                                  ยังไม่มีรายชื่อ — กดปุ่ม &ldquo;ค้นหา / เลือกรายชื่อ&rdquo;
                                </td>
                              </tr>
                            ) : (
                              com.members.map((pid, mIdx) => {
                                const person = scoredResult.byId[pid];
                                const fullName = person ? formatFullName(person) : pid;
                                const posText = person
                                  ? formatPositionDisplay(
                                      person.position_name,
                                      person.position_level_name
                                    )
                                  : '-';
                                const unitText = person
                                  ? nv(person.division_name) ||
                                    nv(person.department_name) ||
                                    nv(person.office_name) ||
                                    '-'
                                  : '-';
                                const isLocked = Boolean(person?.isLocked && !effectiveUnlockAll);
                                const dupGroup = findDuplicateGroup(pid, ci);

                                return (
                                  <tr key={pid}>
                                    <td className="text-center text-xs text-[var(--muted)]">
                                      {mIdx + 1}
                                    </td>
                                    <td className="font-semibold text-xs">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="break-words">{fullName}</span>
                                        {isLocked && (
                                          <span
                                            title={
                                              person?.lastServe
                                                ? `เคยเป็น${normalizeCommitteeDisplayName(person.lastServe.lastCtype)} ในโครงการลำดับที่ ${person.lastServe.lastFySeqLabel} — ต้องเว้น 1 โครงการ`
                                                : 'ติดเงื่อนไขเว้น 1 โครงการ'
                                            }
                                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-red-100 text-red-700 dark:bg-red-950/70 dark:text-red-300"
                                          >
                                            <OctagonAlert className="w-3 h-3" />
                                            <span>ติดเงื่อนไข</span>
                                          </span>
                                        )}
                                        {dupGroup && (
                                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-orange-100 text-orange-700 dark:bg-orange-950/70 dark:text-orange-300">
                                            <AlertTriangle className="w-3 h-3" />
                                            <span>ซ้ำคณะ {dupGroup}</span>
                                          </span>
                                        )}
                                      </div>
                                    </td>
                                    <td className="text-xs text-[var(--muted)]">{posText}</td>
                                    <td className="text-xs text-[var(--muted)] break-words">
                                      {unitText}
                                    </td>
                                    <td className="text-center">
                                      <span
                                        className="inline-flex items-center justify-center min-w-[1.75rem] px-2 py-0.5 rounded-full text-[11px] font-extrabold text-white"
                                        style={{
                                          background:
                                            'linear-gradient(135deg, var(--brand-1), var(--brand-2))',
                                        }}
                                      >
                                        {person?.score ?? 0}
                                      </span>
                                    </td>
                                    <td className="text-center">
                                      <button
                                        type="button"
                                        onClick={() => handleRemoveMember(ci, pid)}
                                        aria-label={`ลบ ${fullName}`}
                                        className="p-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 dark:bg-red-950/40 dark:hover:bg-red-950/70 dark:text-red-300 transition cursor-pointer"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    </td>
                                  </tr>
                                );
                              })
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        </div>
      </ResponsiveModal>

      {/* Member Picker Modal */}
      <MemberPickerModal
        open={pickerComIdx !== null}
        title={
          activePickerCom && pickerComIdx !== null
            ? `เลือกรายชื่อ · ${committeeDisplayTitle(activePickerCom, pickerComIdx)}`
            : 'เลือกรายชื่อคณะกรรมการ'
        }
        initialSelectedIds={activePickerCom?.members ?? []}
        personnel={scoredResult.rows}
        usedElsewhereMap={pickerUsedElsewhere}
        unlockAll={effectiveUnlockAll}
        onClose={() => setPickerComIdx(null)}
        onConfirm={(selectedIds) => {
          if (pickerComIdx !== null) {
            updateCommittee(pickerComIdx, { members: selectedIds });
            toast.success(`เลือกรายชื่อแล้ว ${selectedIds.length} คน`);
          }
          setPickerComIdx(null);
        }}
      />

      {/* Conflict Confirm Dialog */}
      <ConflictConfirmDialog
        open={conflictState.open}
        errors={conflictState.errors}
        warns={conflictState.warns}
        submitting={submitting}
        onCancel={() => setConflictState({ open: false, errors: [], warns: [] })}
        onForceConfirm={() => {
          void executeSave(true);
        }}
      />
    </>
  );
}
