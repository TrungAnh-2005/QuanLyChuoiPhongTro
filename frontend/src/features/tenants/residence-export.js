const STATUS_LABELS = {
  REGISTERED: 'Đã cấp tạm trú',
  APPROVED: 'Đã cấp tạm trú',
  PENDING_REGISTRATION: 'Chờ DVC duyệt',
  SUBMITTED: 'Đã nộp hồ sơ',
  NOT_REGISTERED: 'Chưa khai báo',
};

const ROLE_LABELS = {
  REPRESENTATIVE: 'Chủ hợp đồng',
  MEMBER: 'Ở ghép cùng phòng',
};

const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const isRenderableImage = (url) =>
  typeof url === 'string' && (url.startsWith('data:image') || url.startsWith('http') || url.startsWith('/'));

/**
 * Build a print-ready A4 HTML document (Mẫu CT01 + 2-sided CCCD attachment sheets) for PDF export.
 */
export function buildResidencePdfHtml({ residents = [], facilityLabel = 'Tất cả cơ sở', generatedAt = new Date() }) {
  const dateText = generatedAt instanceof Date
    ? generatedAt.toLocaleDateString('vi-VN')
    : String(generatedAt || '');

  const rowsHtml = residents.map((r, idx) => {
    const roleLabel = ROLE_LABELS[r.roleInRoom] || 'Cư dân';
    const statusLabel = STATUS_LABELS[r.temporaryResidenceStatus] || 'Chưa khai báo';
    const addr = r.permanentAddress || r.hometown || r.address || 'Chưa cập nhật';
    return `
      <tr>
        <td style="text-align:center">${idx + 1}</td>
        <td><strong>${escapeHtml(r.fullName || '—')}</strong></td>
        <td>${escapeHtml(roleLabel)}</td>
        <td style="text-align:center"><strong>${escapeHtml(r.roomNumber || '—')}</strong><br/><span style="font-size:10px;color:#475569">${escapeHtml(r.house || r.houseCode || '')}</span></td>
        <td style="font-family:monospace">${escapeHtml(r.cccd || 'Chưa cập nhật')}</td>
        <td style="font-family:monospace">${escapeHtml(r.phone || 'Chưa cập nhật')}</td>
        <td>${escapeHtml(addr)}</td>
        <td>${escapeHtml(statusLabel)}</td>
      </tr>`;
  }).join('');

  const cccdCardsHtml = residents.map((r, idx) => {
    const frontOk = isRenderableImage(r.cccdFrontUrl);
    const backOk = isRenderableImage(r.cccdBackUrl);
    return `
      <div class="cccd-card">
        <div class="cccd-card-header">
          <span>${idx + 1}. <strong>${escapeHtml(r.fullName || '—')}</strong> — Phòng ${escapeHtml(r.roomNumber || '—')} (${escapeHtml(r.house || r.houseCode || '')})</span>
          <span class="mono">CCCD: ${escapeHtml(r.cccd || 'Chưa cập nhật')}</span>
        </div>
        <div class="cccd-grid">
          <div class="cccd-slot">
            <div class="slot-label">Mặt trước CCCD</div>
            ${frontOk
              ? `<img src="${escapeHtml(r.cccdFrontUrl)}" alt="CCCD Mặt trước - ${escapeHtml(r.fullName || '')}" />`
              : '<div class="missing">Chưa có ảnh mặt trước</div>'}
          </div>
          <div class="cccd-slot">
            <div class="slot-label">Mặt sau CCCD</div>
            ${backOk
              ? `<img src="${escapeHtml(r.cccdBackUrl)}" alt="CCCD Mặt sau - ${escapeHtml(r.fullName || '')}" />`
              : '<div class="missing">Chưa có ảnh mặt sau</div>'}
          </div>
        </div>
      </div>`;
  }).join('');

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <title>Bảng Kê Khai Báo Tạm Trú / Tạm Vắng (Mẫu CT01)</title>
  <style>
    @page { size: A4; margin: 14mm; }
    * { box-sizing: border-box; }
    body { font-family: "Segoe UI", Arial, sans-serif; color: #0f172a; margin: 0; font-size: 12px; line-height: 1.45; }
    .nation { text-align: center; margin-bottom: 14px; }
    .nation h3 { margin: 0; font-size: 13px; text-transform: uppercase; letter-spacing: 0.4px; }
    .nation .motto { font-weight: 700; text-decoration: underline; margin-top: 2px; font-size: 12px; }
    .doc-title { text-align: center; margin: 14px 0 10px; }
    .doc-title h1 { margin: 0; font-size: 16px; text-transform: uppercase; color: #1e1b4b; }
    .doc-meta { display: flex; justify-content: space-between; font-size: 11px; color: #334155; margin-bottom: 10px; border-bottom: 1px solid #cbd5e1; padding-bottom: 6px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 18px; font-size: 11px; }
    th, td { border: 1px solid #94a3b8; padding: 6px 7px; vertical-align: middle; text-align: left; }
    th { background: #eef2ff; color: #1e1b4b; font-weight: 700; text-align: center; }
    .appendix-title { font-size: 13px; font-weight: 800; color: #1e1b4b; text-transform: uppercase; margin: 16px 0 10px; border-bottom: 2px solid #4f46e5; padding-bottom: 4px; }
    .cccd-card { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px; margin-bottom: 12px; break-inside: avoid; page-break-inside: avoid; background: #f8fafc; }
    .cccd-card-header { display: flex; justify-content: space-between; gap: 8px; font-size: 11px; padding-bottom: 6px; margin-bottom: 8px; border-bottom: 1px solid #e2e8f0; }
    .mono { font-family: monospace; font-weight: 700; }
    .cccd-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .cccd-slot { background: #fff; border: 1px solid #e2e8f0; border-radius: 6px; padding: 6px; text-align: center; }
    .slot-label { font-size: 10px; font-weight: 700; color: #475569; margin-bottom: 4px; }
    .cccd-slot img { max-width: 100%; max-height: 185px; object-fit: contain; display: block; margin: 0 auto; }
    .missing { height: 110px; display: flex; align-items: center; justify-content: center; color: #94a3b8; font-style: italic; border: 1px dashed #cbd5e1; border-radius: 4px; font-size: 11px; }
    .signatures { display: flex; justify-content: space-between; margin-top: 20px; break-inside: avoid; font-size: 11px; text-align: center; }
    .sig-box { width: 42%; }
    .sig-box .role { font-weight: 700; text-transform: uppercase; }
    .sig-box .hint { color: #64748b; font-style: italic; margin-top: 2px; margin-bottom: 48px; }
  </style>
</head>
<body>
  <div class="nation">
    <h3>CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</h3>
    <div class="motto">Độc lập - Tự do - Hạnh phúc</div>
  </div>
  <div class="doc-title">
    <h1>BẢNG KÊ KHAI BÁO TẠM TRÚ / TẠM VẮNG (MẪU CT01)</h1>
  </div>
  <div class="doc-meta">
    <span><strong>Cơ sở quản lý:</strong> ${escapeHtml(facilityLabel)}</span>
    <span><strong>Tổng nhân khẩu:</strong> ${residents.length} người · <strong>Ngày lập:</strong> ${escapeHtml(dateText)}</span>
  </div>
  <table>
    <thead>
      <tr>
        <th style="width:32px">STT</th>
        <th>Họ và tên</th>
        <th>Vai trò</th>
        <th>Phòng / Cơ sở</th>
        <th>Số CCCD</th>
        <th>Số điện thoại</th>
        <th>Thường trú / Quê quán</th>
        <th>Trạng thái tạm trú</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>

  <div class="appendix-title">PHỤ LỤC: BẢN SAO ẢNH CCCD 2 MẶT ĐÍNH KÈM</div>
  ${cccdCardsHtml}

  <div class="signatures">
    <div class="sig-box">
      <div class="role">Cán bộ tiếp nhận (Công an khu vực)</div>
      <div class="hint">(Ký, ghi rõ họ tên)</div>
    </div>
    <div class="sig-box">
      <div class="role">Chủ cơ sở cho thuê / Người lập bảng kê</div>
      <div class="hint">(Ký, ghi rõ họ tên)</div>
    </div>
  </div>
</body>
</html>`;
}

/**
 * Trigger browser Save-as-PDF / Print dialog for the CT01 residence report via an isolated hidden iframe.
 */
export async function printResidencePdf({ residents = [], facilityLabel = 'Tất cả cơ sở', generatedAt = new Date() }) {
  const html = buildResidencePdfHtml({ residents, facilityLabel, generatedAt });
  if (typeof document === 'undefined') {
    return { ok: true, html };
  }

  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document || iframe.contentDocument;
  if (!doc) {
    iframe.remove();
    throw new Error('Không thể khởi tạo khung in PDF.');
  }

  doc.open();
  doc.write(html);
  doc.close();

  const imgs = Array.from(doc.images || []);
  await Promise.all(
    imgs.map(
      (img) =>
        img.complete
          ? Promise.resolve()
          : new Promise((resolve) => {
              img.onload = resolve;
              img.onerror = resolve;
              setTimeout(resolve, 1500);
            })
    )
  );

  const win = iframe.contentWindow;
  if (win && typeof win.print === 'function') {
    win.focus();
    win.print();
  }
  setTimeout(() => iframe.remove(), 2000);
  return { ok: true, html };
}

/**
 * Export selected residents list to a UTF-8 BOM CSV file compatible with Microsoft Excel.
 */
export function downloadResidenceCsv(residents = [], filename = 'bang-ke-tam-tru-ct01.csv') {
  const headers = ['STT', 'Họ và tên', 'Vai trò', 'Phòng', 'Cơ sở', 'Số CCCD', 'Số điện thoại', 'Thường trú / Quê quán', 'Trạng thái tạm trú', 'Ảnh CCCD'];
  const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [
    headers.map(csvCell).join(','),
    ...residents.map((r, i) => [
      i + 1,
      r.fullName || '',
      ROLE_LABELS[r.roleInRoom] || 'Cư dân',
      r.roomNumber || '',
      r.house || r.houseCode || '',
      r.cccd || '',
      r.phone || '',
      r.permanentAddress || r.hometown || r.address || '',
      STATUS_LABELS[r.temporaryResidenceStatus] || 'Chưa khai báo',
      r.cccdFrontUrl && r.cccdBackUrl ? 'Đủ 2 mặt' : (r.cccdFrontUrl || r.cccdBackUrl) ? '1 mặt' : 'Chưa có',
    ].map(csvCell).join(',')),
  ];

  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
