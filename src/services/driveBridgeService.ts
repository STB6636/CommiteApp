export const ALLOWED_ORDER_PDF_MIMES = ['application/pdf'] as const;

export const ALLOWED_LOGO_IMAGE_MIMES = ['image/jpeg', 'image/png'] as const;

/** Maximum size for committee order PDFs uploaded via GAS Drive Bridge (9 MB). */
export const MAX_ORDER_PDF_MB = 9;
export const MAX_ORDER_PDF_BYTES = MAX_ORDER_PDF_MB * 1024 * 1024;

/** Maximum size for organization logo images uploaded via GAS Drive Bridge (5 MB). */
export const MAX_LOGO_IMAGE_MB = 5;
export const MAX_LOGO_IMAGE_BYTES = MAX_LOGO_IMAGE_MB * 1024 * 1024;

/** Matches strict Google Apps Script Web App `/exec` URL format. */
export const GAS_EXEC_URL_REGEX = /^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/i;

export interface DriveTestResult {
  ok: boolean;
  message: string;
  folderId?: string;
  folderName?: string;
}

export interface DriveUploadResult {
  fileId: string;
  url: string;
  folderId: string;
  fileName: string;
}

export function isValidGasExecUrl(url: string | null | undefined): boolean {
  return GAS_EXEC_URL_REGEX.test(String(url || '').trim());
}

/**
 * Extracts a Google Drive File/Folder ID from either a full Google Drive URL
 * or a raw Drive ID string.
 */
export function extractGoogleDriveId(input: string | null | undefined): string {
  const raw = String(input || '').trim();
  if (!raw) return '';
  const folderMatch = raw.match(/\/folders\/([a-zA-Z0-9_-]{10,})/);
  if (folderMatch) return folderMatch[1];
  const fileMatch = raw.match(/\/(?:file\/)?d\/([a-zA-Z0-9_-]{10,})/);
  if (fileMatch) return fileMatch[1];
  const paramMatch = raw.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (paramMatch) return paramMatch[1];
  if (/^[a-zA-Z0-9_-]{10,}$/.test(raw)) return raw;
  return '';
}

/**
 * Validates a committee order PDF file (`application/pdf`, max 9 MB).
 */
export function validateOrderPdfFile(
  file: Pick<File, 'name' | 'type' | 'size'>
): { valid: boolean; error?: string } {
  const mime = String(file.type || '').toLowerCase();
  const isPdfMime = (ALLOWED_ORDER_PDF_MIMES as readonly string[]).includes(mime);
  if (!isPdfMime) {
    return {
      valid: false,
      error: 'รองรับเฉพาะไฟล์คำสั่งแบบ PDF (.pdf) เท่านั้น',
    };
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return {
      valid: false,
      error: 'ไฟล์คำสั่ง PDF ว่างเปล่า ไม่สามารถอัปโหลดได้',
    };
  }
  if (file.size > MAX_ORDER_PDF_BYTES) {
    return {
      valid: false,
      error: `ขนาดไฟล์ PDF เกินกำหนด (สูงสุด ${MAX_ORDER_PDF_MB} MB)`,
    };
  }
  return { valid: true };
}

/**
 * Validates an organization logo image file (`image/jpeg`, `image/png`, max 5 MB).
 */
export function validateLogoImageFile(
  file: Pick<File, 'name' | 'type' | 'size'>
): { valid: boolean; error?: string } {
  const mime = String(file.type || '').toLowerCase();
  const isImageMime = (ALLOWED_LOGO_IMAGE_MIMES as readonly string[]).includes(mime);
  if (!isImageMime) {
    return {
      valid: false,
      error: 'รองรับเฉพาะไฟล์รูปภาพ JPG และ PNG เท่านั้น',
    };
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return {
      valid: false,
      error: 'ไฟล์รูปภาพว่างเปล่า ไม่สามารถอัปโหลดได้',
    };
  }
  if (file.size > MAX_LOGO_IMAGE_BYTES) {
    return {
      valid: false,
      error: `ขนาดไฟล์รูปภาพเกินกำหนด (สูงสุด ${MAX_LOGO_IMAGE_MB} MB)`,
    };
  }
  return { valid: true };
}

export function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',').pop() || '' : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์ที่เลือกได้'));
    reader.readAsDataURL(file);
  });
}

function isBridgeSuccess(json: Record<string, unknown> | null): boolean {
  if (!json) return false;
  return json.ok === true || json.success === true;
}

interface ParsedGasResponse {
  ok: boolean;
  status: number;
  isJson: boolean;
  isHtml: boolean;
  json: Record<string, unknown> | null;
}

async function parseGasResponse(res: Response): Promise<ParsedGasResponse> {
  const text = await res.text().catch(() => '');
  const trimmed = text.trim();
  if (!trimmed) {
    return { ok: res.ok, status: res.status, isJson: false, isHtml: false, json: null };
  }
  if (trimmed.startsWith('<')) {
    return { ok: res.ok, status: res.status, isJson: false, isHtml: true, json: null };
  }
  try {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>;
    return { ok: res.ok, status: res.status, isJson: true, isHtml: false, json: parsed };
  } catch {
    return { ok: res.ok, status: res.status, isJson: false, isHtml: false, json: null };
  }
}

export function formatDriveBridgeFetchError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  const isNetworkOrCors = /failed to fetch|networkerror|load failed|cors/i.test(raw);
  if (isNetworkOrCors) {
    return (
      'ไม่สามารถเชื่อมต่อ Google Apps Script Web App ได้ (Failed to fetch / CORS) — กรุณาตรวจสอบ: ' +
      '(1) ลิงก์ /exec ของ Deployment ล่าสุดถูกต้องครบถ้วน ' +
      '(2) ตั้งค่า Who has access เป็น "Anyone" ' +
      '(3) Authorize สิทธิ์ DriveApp เรียบร้อยแล้ว'
    );
  }
  return raw || 'ไม่สามารถติดต่อ Google Apps Script Web App ได้';
}

/**
 * Verifies GAS Drive Bridge Web App `/exec` connectivity (and optional folder accessibility).
 */
export async function testDriveBridgeConnection(
  url: string,
  folderIdOrUrl?: string
): Promise<DriveTestResult> {
  const trimmed = String(url || '').trim();
  if (!trimmed) {
    return {
      ok: false,
      message: 'กรุณาระบุลิงก์ Google Apps Script Web App (ลงท้ายด้วย /exec)',
    };
  }
  if (!isValidGasExecUrl(trimmed)) {
    return {
      ok: false,
      message: 'รูปแบบลิงก์ไม่ถูกต้อง ต้องขึ้นต้นด้วย https://script.google.com/macros/s/... และลงท้ายด้วย /exec',
    };
  }

  const folderId = folderIdOrUrl ? extractGoogleDriveId(folderIdOrUrl) : '';
  if (folderIdOrUrl && !folderId) {
    return {
      ok: false,
      message: 'รูปแบบ Google Drive Folder ID หรือลิงก์ไม่ถูกต้อง',
    };
  }

  let getFailedTransport = false;
  let lastError: unknown = null;

  // 1. Primary GET verify
  try {
    const sep = trimmed.includes('?') ? '&' : '?';
    const qs = folderId
      ? `action=verify&folderId=${encodeURIComponent(folderId)}`
      : 'action=verify&mode=ping';
    const res = await fetch(`${trimmed}${sep}${qs}`, { method: 'GET' });
    const parsed = await parseGasResponse(res);

    if (parsed.ok && isBridgeSuccess(parsed.json)) {
      const folderName = String(parsed.json?.folderName || parsed.json?.name || '');
      const ver = parsed.json?.version ? ` (v${String(parsed.json.version)})` : '';
      return {
        ok: true,
        folderId: folderId ? String(parsed.json?.folderId || folderId) : undefined,
        folderName: folderName || undefined,
        message: String(
          parsed.json?.message ||
            (folderName
              ? `เชื่อมต่อโฟลเดอร์ "${folderName}" สำเร็จ`
              : `เชื่อมต่อ Google Apps Script Web App สำเร็จ${ver}`)
        ),
      };
    }

    if (!folderId && parsed.isJson && /folderId/i.test(String(parsed.json?.message || ''))) {
      return {
        ok: true,
        message: 'เชื่อมต่อ Google Apps Script Web App สำเร็จ',
      };
    }

    if (parsed.isJson && parsed.json && parsed.status !== 404 && parsed.status !== 405) {
      return {
        ok: false,
        message: String(
          parsed.json.error ||
            parsed.json.message ||
            `เชื่อมต่อ GAS Web App ไม่สำเร็จ (${parsed.status})`
        ),
      };
    }

    getFailedTransport = true;
  } catch (err) {
    getFailedTransport = true;
    lastError = err;
  }

  // 2. Fallback POST ping / testFolder when GET fails transport or returns HTML/404/405
  if (getFailedTransport) {
    try {
      const postBody = folderId
        ? { action: 'testFolder', folderId }
        : { action: 'ping' };
      const postRes = await fetch(trimmed, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(postBody),
      });
      const parsed = await parseGasResponse(postRes);

      if (parsed.ok && isBridgeSuccess(parsed.json)) {
        const folderName = String(parsed.json?.folderName || '');
        return {
          ok: true,
          folderId: folderId ? String(parsed.json?.folderId || folderId) : undefined,
          folderName: folderName || undefined,
          message: String(
            parsed.json?.message ||
              (folderName
                ? `เชื่อมต่อโฟลเดอร์ "${folderName}" สำเร็จ`
                : 'เชื่อมต่อ Google Apps Script Web App สำเร็จ')
          ),
        };
      }

      if (!folderId && parsed.isJson && /Unsupported action:\s*ping/i.test(String(parsed.json?.error || ''))) {
        return {
          ok: true,
          message: 'เชื่อมต่อ GAS Web App ได้แล้ว',
        };
      }

      if (parsed.isJson && parsed.json) {
        return {
          ok: false,
          message: String(
            parsed.json.error || parsed.json.message || `เชื่อมต่อไม่สำเร็จ (${parsed.status})`
          ),
        };
      }

      return {
        ok: false,
        message:
          'GAS Web App ตอบกลับเป็นหน้า HTML (ไม่ใช่ JSON) — กรุณาตรวจสอบการตั้งค่า Who has access เป็น "Anyone" และ Authorize DriveApp',
      };
    } catch (postErr) {
      return {
        ok: false,
        message: formatDriveBridgeFetchError(postErr || lastError),
      };
    }
  }

  return { ok: false, message: formatDriveBridgeFetchError(lastError) };
}

async function postFileToGasBridge(params: {
  gasBridgeUrl: string;
  folderIdOrUrl: string;
  file: File;
  category: 'order_pdf' | 'logo_image';
  subFolderName?: string;
}): Promise<DriveUploadResult> {
  const bridgeUrl = String(params.gasBridgeUrl || '').trim();
  if (!bridgeUrl) {
    throw new Error('ยังไม่ได้ตั้งค่าลิงก์ Google Apps Script Web App (gasBridgeUrl) ในหน้าตั้งค่าระบบ');
  }
  if (!isValidGasExecUrl(bridgeUrl)) {
    throw new Error('ลิงก์ Google Apps Script Web App ไม่ถูกต้อง (ต้องลงท้ายด้วย /exec)');
  }

  const folderId = extractGoogleDriveId(params.folderIdOrUrl);
  if (!folderId) {
    throw new Error('ยังไม่ได้ตั้งค่า Google Drive Folder ID/URL ที่ถูกต้องในหน้าตั้งค่าระบบ');
  }

  const base64Data = await readFileAsBase64(params.file);
  const buildPayload = (action: 'upload' | 'uploadFile') =>
    JSON.stringify({
      action,
      targetType: params.category,
      category: params.category === 'logo_image' ? 'image' : 'document',
      folderId,
      rootFolderId: folderId,
      subFolderName: params.subFolderName || '',
      filename: params.file.name,
      fileName: params.file.name,
      mimeType: params.file.type,
      base64: base64Data,
      base64Data,
      base64DataUrl: `data:${params.file.type};base64,${base64Data}`,
    });

  let res: Response;
  try {
    res = await fetch(bridgeUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: buildPayload('upload'),
    });
  } catch (err) {
    throw new Error(formatDriveBridgeFetchError(err));
  }

  let parsed = await parseGasResponse(res);

  if (parsed.isJson && /Unsupported action:\s*upload/i.test(String(parsed.json?.error || ''))) {
    try {
      res = await fetch(bridgeUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: buildPayload('uploadFile'),
      });
      parsed = await parseGasResponse(res);
    } catch (err) {
      throw new Error(formatDriveBridgeFetchError(err));
    }
  }

  const json = parsed.json;
  const fileId = String(json?.fileId || json?.id || '');
  const url =
    String(json?.url || json?.viewUrl || json?.webViewLink || '') ||
    (fileId ? `https://drive.google.com/file/d/${fileId}/view` : '');

  if (!parsed.ok || !isBridgeSuccess(json) || !url) {
    throw new Error(
      String(
        json?.error ||
          json?.message ||
          (parsed.isHtml
            ? 'GAS Web App ตอบกลับเป็นหน้า HTML กรุณาตรวจสอบสิทธิ์ Anyone และ Authorize DriveApp'
            : `อัปโหลดไฟล์ไปยัง Google Drive ไม่สำเร็จ (${parsed.status})`)
      )
    );
  }

  return {
    fileId: fileId || extractGoogleDriveId(url),
    url,
    folderId: String(json?.folderId || folderId),
    fileName: String(json?.fileName || params.file.name),
  };
}

export const driveBridgeService = {
  testDriveBridgeConnection,

  /**
   * Uploads a committee appointment order PDF (`application/pdf`, max 9 MB)
   * into the configured `folderOrder` Google Drive folder.
   */
  async uploadOrderPdf(params: {
    gasBridgeUrl: string;
    folderOrder: string;
    file: File;
    subFolderName?: string;
  }): Promise<DriveUploadResult> {
    const check = validateOrderPdfFile(params.file);
    if (!check.valid) {
      throw new Error(check.error || 'ไฟล์ PDF ไม่ถูกต้อง');
    }
    return postFileToGasBridge({
      gasBridgeUrl: params.gasBridgeUrl,
      folderIdOrUrl: params.folderOrder,
      file: params.file,
      category: 'order_pdf',
      subFolderName: params.subFolderName,
    });
  },

  /**
   * Uploads an organization logo image (`image/jpeg` or `image/png`, max 5 MB)
   * into the configured `folderImage` Google Drive folder.
   */
  async uploadLogoImage(params: {
    gasBridgeUrl: string;
    folderImage: string;
    file: File;
  }): Promise<DriveUploadResult> {
    const check = validateLogoImageFile(params.file);
    if (!check.valid) {
      throw new Error(check.error || 'ไฟล์รูปภาพไม่ถูกต้อง');
    }
    return postFileToGasBridge({
      gasBridgeUrl: params.gasBridgeUrl,
      folderIdOrUrl: params.folderImage,
      file: params.file,
      category: 'logo_image',
    });
  },

  /** Opens a Google Drive PDF file in a new browser tab. Returns false if no file link exists. */
  openDrivePdf(fileId?: string | null, fileUrl?: string | null): boolean {
    const id = String(fileId || '').trim();
    const url = id ? `https://drive.google.com/file/d/${id}/view` : String(fileUrl || '').trim();
    if (!url) return false;
    if (typeof window !== 'undefined') {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
    return true;
  },
};
