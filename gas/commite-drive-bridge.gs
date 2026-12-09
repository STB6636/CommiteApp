/**
 * =============================================================================
 * Commite App — Dedicated Google Drive Bridge (Google Apps Script)
 * =============================================================================
 * วิธีติดตั้งและ Deploy:
 *   1. เปิด https://script.google.com -> สร้างโปรเจกต์ใหม่ ชื่อ "CommiteApp Drive Bridge"
 *   2. วางโค้ดทั้งหมดนี้ลงในไฟล์ Code.gs แล้วกดบันทึก (Ctrl+S)
 *   3. กด Deploy -> New deployment -> เลือก Type: Web app
 *      - Execute as: Me (บัญชีเจ้าของโฟลเดอร์ Google Drive)
 *      - Who has access: Anyone
 *   4. กด Authorize access (อนุญาตสิทธิ์เข้าถึง Google Drive)
 *   5. คัดลอก Web app URL (ลงท้ายด้วย /exec) ไปวางใน Commite App:
 *      ตั้งค่าระบบ -> ตั้งค่าทั่วไป -> Google Drive Bridge (gasBridgeUrl)
 *
 * โครงสร้างการจัดเก็บไฟล์คำสั่งแต่งตั้ง PDF (folderOrder):
 *   <folderOrder>/
 *     └── <ปีปฏิทิน พ.ศ. เช่น 2569>/
 *           └── <เดือน เช่น 01-มกราคม ... 12-ธันวาคม>/
 *                 └── <ไฟล์คำสั่ง.pdf>
 * =============================================================================
 */

var THAI_MONTHS = [
  '01-มกราคม',
  '02-กุมภาพันธ์',
  '03-มีนาคม',
  '04-เมษายน',
  '05-พฤษภาคม',
  '06-มิถุนายน',
  '07-กรกฎาคม',
  '08-สิงหาคม',
  '09-กันยายน',
  '10-ตุลาคม',
  '11-พฤศจิกายน',
  '12-ธันวาคม',
];

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function getOrCreateSubFolder(parentFolder, folderName) {
  var cleanName = String(folderName || '').trim();
  if (!cleanName) return parentFolder;
  var iter = parentFolder.getFoldersByName(cleanName);
  if (iter.hasNext()) {
    return iter.next();
  }
  return parentFolder.createFolder(cleanName);
}

function getThaiCalendarYearAndMonth() {
  var tz = 'Asia/Bangkok';
  var now = new Date();
  var adYear = Number(Utilities.formatDate(now, tz, 'yyyy'));
  var monthIdx = Number(Utilities.formatDate(now, tz, 'MM')) - 1;
  var beYear = String(adYear + 543);
  var monthLabel = THAI_MONTHS[monthIdx] || Utilities.formatDate(now, tz, 'MM');
  return { beYear: beYear, monthLabel: monthLabel };
}

function doGet(e) {
  var action = String((e && e.parameter && e.parameter.action) || 'ping').trim();
  if (action === 'testFolder') {
    var fid = String((e && e.parameter && e.parameter.folderId) || '').trim();
    return handleTestFolder(fid);
  }
  return jsonOut({
    ok: true,
    success: true,
    service: 'commite-drive-bridge',
    version: '1.0.0',
    message: 'Commite App Drive Bridge พร้อมใช้งาน',
  });
}

function doPost(e) {
  try {
    var raw = (e && e.postData && e.postData.contents) || '{}';
    var body = JSON.parse(raw);
    var action = String(body.action || '').trim();

    if (action === 'ping') {
      return jsonOut({
        ok: true,
        success: true,
        service: 'commite-drive-bridge',
        version: '1.0.0',
        message: 'เชื่อมต่อ Commite App Drive Bridge สำเร็จ',
      });
    }

    if (action === 'testFolder') {
      return handleTestFolder(String(body.folderId || body.rootFolderId || '').trim());
    }

    if (action === 'upload' || action === 'uploadFile') {
      return handleUpload(body);
    }

    return jsonOut({
      ok: false,
      success: false,
      error: 'Unsupported action: ' + action,
    });
  } catch (err) {
    return jsonOut({
      ok: false,
      success: false,
      error: err && err.message ? err.message : String(err),
    });
  }
}

function handleTestFolder(folderId) {
  if (!folderId) {
    return jsonOut({ ok: false, success: false, error: 'กรุณาระบุ Folder ID' });
  }
  try {
    var folder = DriveApp.getFolderById(folderId);
    return jsonOut({
      ok: true,
      success: true,
      folderId: folder.getId(),
      folderName: folder.getName(),
      message: 'เข้าถึงโฟลเดอร์ "' + folder.getName() + '" สำเร็จ',
    });
  } catch (err) {
    return jsonOut({
      ok: false,
      success: false,
      error: 'ไม่สามารถเข้าถึงโฟลเดอร์ ID: ' + folderId + ' (' + (err.message || err) + ')',
    });
  }
}

function handleUpload(body) {
  var rootFolderId = String(body.folderId || body.rootFolderId || '').trim();
  if (!rootFolderId) {
    return jsonOut({ ok: false, success: false, error: 'Missing folderId' });
  }

  var base64Raw = String(body.base64 || body.base64Data || '');
  if (!base64Raw && body.base64DataUrl) {
    var parts = String(body.base64DataUrl).split(',');
    base64Raw = parts.length > 1 ? parts[1] : parts[0];
  }
  if (!base64Raw) {
    return jsonOut({ ok: false, success: false, error: 'Missing base64 file content' });
  }

  var fileName = String(body.filename || body.fileName || 'document.pdf').trim();
  var mimeType = String(body.mimeType || 'application/pdf').trim();
  var targetType = String(body.targetType || '').trim();
  var category = String(body.category || '').trim();
  var customSubFolder = String(body.subFolderName || '').trim();

  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var rootFolder = DriveApp.getFolderById(rootFolderId);
    var targetFolder = rootFolder;
    var folderPath = rootFolder.getName();

    // ไฟล์คำสั่งแต่งตั้ง PDF -> แยก Sub Folder ตามปีปฏิทิน (พ.ศ.) > เดือน (01-มกราคม ... 12-ธันวาคม)
    if (targetType === 'order_pdf' || category === 'document') {
      var cal = getThaiCalendarYearAndMonth();
      var yearFolder = getOrCreateSubFolder(rootFolder, cal.beYear);
      targetFolder = getOrCreateSubFolder(yearFolder, cal.monthLabel);
      folderPath = rootFolder.getName() + '/' + cal.beYear + '/' + cal.monthLabel;
    } else if (customSubFolder) {
      targetFolder = getOrCreateSubFolder(rootFolder, customSubFolder);
      folderPath = rootFolder.getName() + '/' + customSubFolder;
    }

    var bytes = Utilities.base64Decode(base64Raw);
    var blob = Utilities.newBlob(bytes, mimeType, fileName);
    var created = targetFolder.createFile(blob);

    try {
      created.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch (_shareErr) {
      // ignore if domain policy restricts ANYONE_WITH_LINK
    }

    var fileId = created.getId();
    var viewUrl = 'https://drive.google.com/file/d/' + fileId + '/view';

    return jsonOut({
      ok: true,
      success: true,
      fileId: fileId,
      id: fileId,
      url: viewUrl,
      viewUrl: viewUrl,
      folderPath: folderPath,
      fileName: created.getName(),
    });
  } finally {
    lock.releaseLock();
  }
}
