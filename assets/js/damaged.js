let activeDamagedTarget = null;
let cachedDamagedRecords = [];

function escapeDamagedHtml(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isWarehouseAssignedToUser(warehouseCode) {
  const cleanWh = String(warehouseCode || "").trim();
  if (!cleanWh || typeof currentUser === "undefined" || !currentUser) return false;
  const warehouses = Array.isArray(currentUser.warehouses) ? currentUser.warehouses : [];
  return warehouses.some(w => String(w.code || "").trim() === cleanWh);
}

function openDamagedModal(target) {
  if (!currentUser || !target) return;

  if (!isWarehouseAssignedToUser(target.warehouseCode)) {
    Swal.fire("غير مسموح", "هذا المخزن غير مسند إلى حسابك، لا يمكنك تسجيل توالف منه", "error");
    return;
  }

  activeDamagedTarget = target;

  const infoEl = document.getElementById("damagedTargetInfo");
  if (infoEl) {
    infoEl.innerHTML = `
      <div class="space-y-1">
        <div>الصنف: <strong>${escapeDamagedHtml(target.itemName)}</strong> (${escapeDamagedHtml(target.itemCode)})</div>
        <div>المخزن: <strong>${escapeDamagedHtml(target.warehouseName)}</strong> (${escapeDamagedHtml(target.warehouseCode)})</div>
        <div>الرصيد المتاح حالياً: <strong class="text-rose-700">${escapeDamagedHtml(target.availableQty)}</strong> ${escapeDamagedHtml(target.unit || "")}</div>
      </div>
    `;
  }

  const qtyInput = document.getElementById("damagedQtyInput");
  if (qtyInput) {
    qtyInput.value = "";
    qtyInput.max = target.availableQty;
    setTimeout(() => qtyInput.focus(), 100);
  }

  const hintEl = document.getElementById("damagedAvailableHint");
  if (hintEl) {
    hintEl.textContent = `الحد الأقصى المتاح للخصم من هذا المخزن: ${target.availableQty}`;
  }

  const reasonInput = document.getElementById("damagedReasonInput");
  if (reasonInput) reasonInput.value = "";

  const modal = document.getElementById("damagedModal");
  if (modal) modal.classList.remove("hidden");
}

function closeDamagedModal() {
  activeDamagedTarget = null;
  const modal = document.getElementById("damagedModal");
  if (modal) modal.classList.add("hidden");
  const form = document.getElementById("damagedForm");
  if (form) form.reset();
}

const damagedFormEl = document.getElementById("damagedForm");
if (damagedFormEl) {
  damagedFormEl.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!currentUser || !activeDamagedTarget) return;

    if (!isWarehouseAssignedToUser(activeDamagedTarget.warehouseCode)) {
      Swal.fire("غير مسموح", "غير مسموح لك بتسجيل توالف على مخزن غير مسند إليك", "error");
      closeDamagedModal();
      return;
    }

    const qty = Number(document.getElementById("damagedQtyInput").value);
    const reason = document.getElementById("damagedReasonInput").value.trim();
    const availableQty = Number(activeDamagedTarget.availableQty) || 0;

    if (!qty || Number.isNaN(qty) || qty <= 0) {
      Swal.fire("تنبيه", "يرجى إدخال كمية تالفة صحيحة أكبر من الصفر", "warning");
      return;
    }

    if (qty > availableQty) {
      Swal.fire(
        "تنبيه",
        `الكمية التالفة (${qty}) أكبر من الرصيد المتاح في المخزن (${availableQty})`,
        "warning"
      );
      return;
    }

    if (!reason) {
      Swal.fire("تنبيه", "سبب التلف إلزامي ولا يمكن تركه فارغاً", "warning");
      document.getElementById("damagedReasonInput").focus();
      return;
    }

    const btn = document.getElementById("damagedSubmitBtn");
    btn.disabled = true;
    btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i>`;

    try {
      const res = await callApi({
        action: "recordDamagedItem",
        userId: currentUser.id,
        warehouseCode: activeDamagedTarget.warehouseCode,
        itemCode: activeDamagedTarget.itemCode,
        qty,
        reason
      });

      if (res && res.status === "success") {
        Swal.fire("تم التسجيل", res.message || "تم خصم الكمية التالفة وتسجيلها في التوالف", "success");
        closeDamagedModal();

        const stockQuery = document.getElementById("stockQueryInput");
        if (stockQuery && stockQuery.value.trim() && typeof searchStock === "function") {
          searchStock();
        }
        loadDamagedItems();
      } else {
        Swal.fire("تنبيه", (res && res.message) || "تعذر تسجيل التلف", "error");
      }
    } catch (err) {
      Swal.fire("خطأ", err.message || "حدث خطأ أثناء تسجيل التلف", "error");
    } finally {
      btn.disabled = false;
      btn.innerHTML = `<i class="fa-solid fa-trash-can-arrow-up"></i><span>تأكيد تسجيل التلف</span>`;
    }
  });
}

function populateDamagedWarehouseFilter() {
  const select = document.getElementById("damagedWarehouseFilter");
  if (!select) return;

  const previousVal = select.value || "ALL";
  const warehouses = (typeof currentUser !== "undefined" && currentUser && Array.isArray(currentUser.warehouses))
    ? currentUser.warehouses
    : [];

  select.innerHTML = `<option value="ALL">كل مخازني</option>` + warehouses.map(w =>
    `<option value="${escapeDamagedHtml(w.code)}">${escapeDamagedHtml(w.name)} (${escapeDamagedHtml(w.code)})</option>`
  ).join("");

  if ([...select.options].some(opt => opt.value === previousVal)) {
    select.value = previousVal;
  }
}

async function loadDamagedItems() {
  if (!currentUser) return;
  populateDamagedWarehouseFilter();

  const container = document.getElementById("damagedList");
  if (!container) return;
  container.innerHTML = `<div class="col-span-full text-center py-10 text-slate-500"><i class="fa-solid fa-spinner fa-spin text-2xl"></i></div>`;

  try {
    const res = await callApi({ action: "getDamagedItems", userId: currentUser.id });
    if (res && res.status === "success") {
      cachedDamagedRecords = Array.isArray(res.data) ? res.data : [];
      renderDamagedItems();
    } else {
      container.innerHTML = `<div class="col-span-full bg-rose-50 p-4 rounded-xl text-rose-700 text-sm">${escapeDamagedHtml((res && res.message) || "تعذر تحميل سجل التوالف")}</div>`;
    }
  } catch (err) {
    container.innerHTML = `<div class="col-span-full bg-rose-50 p-4 rounded-xl text-rose-700 text-sm">${escapeDamagedHtml(err.message)}</div>`;
  }
}

function getFilteredDamagedRecords() {
  const filterSelect = document.getElementById("damagedWarehouseFilter");
  const selectedWh = filterSelect ? filterSelect.value : "ALL";

  const filtered = cachedDamagedRecords.filter(rec => {
    if (!isWarehouseAssignedToUser(rec.warehouseCode)) return false;
    if (!selectedWh || selectedWh === "ALL") return true;
    return String(rec.warehouseCode || "").trim() === String(selectedWh).trim();
  });

  const warehouseLabel = (!selectedWh || selectedWh === "ALL")
    ? "كل مخازني"
    : (filterSelect && filterSelect.selectedOptions[0]
      ? filterSelect.selectedOptions[0].textContent.trim()
      : selectedWh);

  return { filtered, selectedWh, warehouseLabel };
}

function renderDamagedItems() {
  const container = document.getElementById("damagedList");
  if (!container) return;

  const { filtered } = getFilteredDamagedRecords();

  if (filtered.length === 0) {
    container.innerHTML = `<div class="col-span-full bg-white p-8 rounded-2xl text-center text-slate-500 border border-slate-100">لا توجد أصناف تالفة مسجلة ضمن هذا المخزن</div>`;
    return;
  }

  container.innerHTML = filtered.map(rec => `
    <div class="bg-white p-5 rounded-2xl card-shadow border border-rose-100 flex flex-col justify-between gap-3">
      <div class="space-y-2">
        <div class="flex items-center justify-between gap-2">
          <span class="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 text-xs font-extrabold">#${escapeDamagedHtml(rec.opCode || "تالف")}</span>
          <span class="text-xs text-slate-400 font-semibold">${escapeDamagedHtml(rec.timestamp || "")}</span>
        </div>

        <div class="text-xs font-bold text-slate-600">${escapeDamagedHtml(rec.warehouseName || rec.warehouseCode)} [${escapeDamagedHtml(rec.warehouseCode)}]</div>
        <h3 class="font-extrabold text-slate-900 text-base">${escapeDamagedHtml(rec.itemName || rec.itemCode)}</h3>

        <div class="text-xs text-slate-600 space-y-1">
          <div>كود الصنف: <strong class="text-slate-800">${escapeDamagedHtml(rec.itemCode)}</strong></div>
          <div>الكمية التالفة: <strong class="text-rose-700 text-sm">${escapeDamagedHtml(rec.qty)}</strong></div>
          ${rec.userId ? `<div>القائم بالحركة: <strong class="text-slate-700">${escapeDamagedHtml(rec.userId)}</strong></div>` : ""}
        </div>
      </div>

      <div class="bg-rose-50/70 border border-rose-100 rounded-xl p-3 text-xs text-rose-900">
        <span class="font-extrabold block mb-0.5">سبب التلف:</span>
        <span>${escapeDamagedHtml(rec.reason || "-")}</span>
      </div>
    </div>
  `).join("");
}

async function exportDamagedPdfReport() {
  if (typeof currentUser === "undefined" || !currentUser) return;

  if (typeof html2pdf === "undefined") {
    Swal.fire("تنبيه", "تعذر تحميل مكتبة تصدير PDF المباشر", "warning");
    return;
  }

  const { filtered, selectedWh, warehouseLabel } = getFilteredDamagedRecords();
  if (!filtered.length) {
    Swal.fire("لا توجد بيانات", "لا توجد سجلات توالف ضمن الفلتر الحالي لتصديرها", "info");
    return;
  }

  const totalQty = filtered.reduce((sum, r) => sum + (Number(r.qty) || 0), 0);
  const uniqueWarehouses = new Set(
    filtered.map(r => String(r.warehouseCode || "").trim()).filter(Boolean)
  ).size;

  const userName = currentUser.name || currentUser.id || "مستخدم النظام";
  const userTitle = currentUser.title || "";
  const now = new Date();
  const datePart = now.toLocaleDateString("en-GB", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  });
  const timePart = now
    .toLocaleTimeString("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true
    })
    .replace(/\bAM\b/i, "ص")
    .replace(/\bPM\b/i, "م");
  const generatedAt = `${datePart} ${timePart}`;

  const reportWidth = 1040;
  const marginTop = 7;
  const marginSide = 5;

  const buildRowHtml = (rec, idx) => `
    <tr style="background:${idx % 2 === 1 ? "#f8fafc" : "#ffffff"};break-inside:avoid;page-break-inside:avoid;">
      <td style="padding:7px 5px;border:1px solid #cbd5e1;text-align:center;white-space:nowrap;">${idx + 1}</td>
      <td style="padding:7px 5px;border:1px solid #cbd5e1;font-family:monospace;font-size:9.5px;overflow-wrap:anywhere;"><span dir="ltr" style="unicode-bidi:isolate;">${escapeDamagedHtml(rec.opCode || "-")}</span></td>
      <td style="padding:7px 5px;border:1px solid #cbd5e1;overflow-wrap:anywhere;"><span dir="ltr" style="unicode-bidi:isolate;">${escapeDamagedHtml(rec.timestamp || "-")}</span></td>
      <td style="padding:7px 5px;border:1px solid #cbd5e1;overflow-wrap:anywhere;">${escapeDamagedHtml(rec.warehouseName || rec.warehouseCode || "-")} <span style="color:#64748b;font-size:9.5px;">(<span dir="ltr" style="unicode-bidi:isolate;">${escapeDamagedHtml(rec.warehouseCode || "")}</span>)</span></td>
      <td style="padding:7px 5px;border:1px solid #cbd5e1;font-family:monospace;font-size:9.5px;overflow-wrap:anywhere;"><span dir="ltr" style="unicode-bidi:isolate;">${escapeDamagedHtml(rec.itemCode || "-")}</span></td>
      <td style="padding:7px 5px;border:1px solid #cbd5e1;font-weight:700;overflow-wrap:anywhere;">${escapeDamagedHtml(rec.itemName || rec.itemCode || "-")}</td>
      <td style="padding:7px 5px;border:1px solid #cbd5e1;text-align:center;font-weight:800;color:#be123c;white-space:nowrap;">${escapeDamagedHtml(Number(rec.qty) || 0)}</td>
      <td style="padding:7px 5px;border:1px solid #cbd5e1;font-family:monospace;font-size:9.5px;overflow-wrap:anywhere;"><span dir="ltr" style="unicode-bidi:isolate;">${escapeDamagedHtml(rec.userId || "-")}</span></td>
      <td style="padding:7px 5px;border:1px solid #cbd5e1;overflow-wrap:anywhere;">${escapeDamagedHtml(rec.reason || "-")}</td>
    </tr>
  `;

  const tableHeadHtml = `
    <thead>
      <tr style="background:#0f172a;color:#ffffff;">
        <th style="padding:7px 5px;border:1px solid #0f172a;text-align:center;width:4%;">#</th>
        <th style="padding:7px 5px;border:1px solid #0f172a;text-align:right;width:15%;">رقم العملية</th>
        <th style="padding:7px 5px;border:1px solid #0f172a;text-align:right;width:12%;">التاريخ والوقت</th>
        <th style="padding:7px 5px;border:1px solid #0f172a;text-align:right;width:12%;">المخزن</th>
        <th style="padding:7px 5px;border:1px solid #0f172a;text-align:right;width:7%;">كود الصنف</th>
        <th style="padding:7px 5px;border:1px solid #0f172a;text-align:right;width:21%;">اسم الصنف</th>
        <th style="padding:7px 5px;border:1px solid #0f172a;text-align:center;width:6%;">الكمية</th>
        <th style="padding:7px 5px;border:1px solid #0f172a;text-align:right;width:8%;">القائم بالحركة</th>
        <th style="padding:7px 5px;border:1px solid #0f172a;text-align:right;width:15%;">سبب التلف</th>
      </tr>
    </thead>
  `;

  const buildHeaderHtml = () => `
    <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #be123c;padding-bottom:10px;margin-bottom:12px;gap:16px;width:100%;box-sizing:border-box;">
      <div style="flex:1 1 520px;min-width:0;text-align:right;direction:rtl;unicode-bidi:isolate;">
        <h1 style="font-size:20px;font-weight:800;color:#881337;margin:0 0 4px;line-height:1.35;overflow-wrap:anywhere;">تقرير مخزن التوالف والأصناف التالفة</h1>
        <p style="font-size:12px;color:#475569;margin:0;line-height:1.4;overflow-wrap:anywhere;">بيان تفصيلي بالأصناف المخصومة من الأرصدة التشغيلية ومعاملتها كتوالف</p>
      </div>
      <div dir="rtl" style="flex:0 1 440px;min-width:260px;max-width:440px;text-align:center;font-size:11.5px;color:#334155;line-height:1.8;direction:rtl;unicode-bidi:isolate;overflow-wrap:anywhere;">
        <div style="direction:rtl;unicode-bidi:isolate;text-align:center;">
          <strong>النطاق:</strong>
          <bdi style="direction:rtl;unicode-bidi:isolate;">${escapeDamagedHtml(warehouseLabel)}</bdi>
        </div>
        <div style="direction:rtl;unicode-bidi:isolate;text-align:center;">
          <strong>المسؤول:</strong>
          <bdi style="direction:rtl;unicode-bidi:isolate;">${escapeDamagedHtml(userName)}</bdi>${userTitle ? ` <bdi style="direction:rtl;unicode-bidi:isolate;">(${escapeDamagedHtml(userTitle)})</bdi>` : ""}
        </div>
        <div style="direction:rtl;unicode-bidi:isolate;text-align:center;">
          <strong>تاريخ الإصدار:</strong>
          <bdi dir="ltr" style="direction:ltr;unicode-bidi:isolate;">${escapeDamagedHtml(generatedAt)}</bdi>
        </div>
      </div>
    </div>

    <div style="display:flex;gap:10px;margin-bottom:12px;width:100%;box-sizing:border-box;">
      <div style="flex:1 1 0;min-width:0;border:1px solid #fecdd3;border-left:4px solid #be123c;border-radius:8px;padding:10px 12px;background:#fff1f2;box-sizing:border-box;">
        <div style="font-size:11px;color:#64748b;font-weight:700;text-align:right;">عدد السجلات</div>
        <div style="font-size:18px;font-weight:800;color:#0f172a;margin-top:2px;text-align:right;">${filtered.length}</div>
      </div>
      <div style="flex:1 1 0;min-width:0;border:1px solid #fecdd3;border-left:4px solid #be123c;border-radius:8px;padding:10px 12px;background:#fff1f2;box-sizing:border-box;">
        <div style="font-size:11px;color:#64748b;font-weight:700;text-align:right;">إجمالي الكميات التالفة</div>
        <div style="font-size:18px;font-weight:800;color:#0f172a;margin-top:2px;text-align:right;">${totalQty}</div>
      </div>
      <div style="flex:1 1 0;min-width:0;border:1px solid #fecdd3;border-left:4px solid #be123c;border-radius:8px;padding:10px 12px;background:#fff1f2;box-sizing:border-box;">
        <div style="font-size:11px;color:#64748b;font-weight:700;text-align:right;">عدد المخازن</div>
        <div style="font-size:18px;font-weight:800;color:#0f172a;margin-top:2px;text-align:right;">${uniqueWarehouses}</div>
      </div>
    </div>
  `;

  const buildFooterHtml = (pageNum, pageCount) => `
    <div style="margin-top:12px;display:flex;justify-content:space-between;font-size:10.5px;color:#64748b;break-inside:avoid;page-break-inside:avoid;">
      <span>تم الإنشاء آلياً من نظام إدارة مخازن الموافي للأجهزة الكهربية و الادوات المنزلية</span>
      <span>صفحة ${pageNum} من ${pageCount} — إجمالي الأصناف المدرجة: ${filtered.length}</span>
    </div>
  `;

  const wrapper = document.createElement("div");
  wrapper.style.cssText = `position:fixed;left:0;top:0;width:${reportWidth}px;min-width:${reportWidth}px;max-width:${reportWidth}px;opacity:0.01;pointer-events:none;z-index:-1;overflow:visible;`;
  document.body.appendChild(wrapper);

  if (document.fonts && document.fonts.ready) {
    try {
      await document.fonts.ready;
    } catch (_) {}
  }

  const safeWh = String(selectedWh && selectedWh !== "ALL" ? selectedWh : "all")
    .replace(/[^a-zA-Z0-9_-]/g, "");
  const dateStamp = new Date().toISOString().slice(0, 10);
  const fileName = `damaged-report-${safeWh || "all"}-${dateStamp}.pdf`;

  Swal.fire({
    title: "جاري تجهيز ملف PDF",
    text: "يرجى الانتظار قليلاً...",
    allowOutsideClick: false,
    didOpen: () => Swal.showLoading()
  });

  // رفع الدقة لتقليل الضبابية عند التكبير مع مراعاة الذاكرة عند كثرة الصفوف
  const renderScale = filtered.length > 60 ? 1.65 : 2;
  const imageQuality = 0.99;

  const optBase = {
    margin: [marginTop, marginSide, marginTop, marginSide],
    filename: fileName,
    image: { type: "jpeg", quality: imageQuality },
    html2canvas: {
      scale: renderScale,
      useCORS: true,
      backgroundColor: "#ffffff",
      windowWidth: reportWidth,
      x: 0,
      y: 0,
      scrollX: 0,
      scrollY: 0
    },
    jsPDF: { unit: "mm", format: "a4", orientation: "landscape" }
  };

  try {
    const pagesRows = [];
    const maxPageHeightPx = 685;
    let currentRows = [];
    let currentPageIndex = 0;

    const measureContainer = document.createElement("div");
    measureContainer.dir = "rtl";
    measureContainer.style.cssText = `width:${reportWidth}px;min-width:${reportWidth}px;max-width:${reportWidth}px;background:#ffffff;color:#0f172a;font-family:'Cairo',sans-serif;padding:12px;box-sizing:border-box;`;
    wrapper.appendChild(measureContainer);

    for (let i = 0; i < filtered.length; i++) {
      const candidateRows = [...currentRows, { rec: filtered[i], idx: i }];
      measureContainer.innerHTML = `
        ${currentPageIndex === 0 ? buildHeaderHtml() : ""}
        <table style="width:100%;border-collapse:collapse;table-layout:fixed;font-size:10px;">
          ${tableHeadHtml}
          <tbody>${candidateRows.map(item => buildRowHtml(item.rec, item.idx)).join("")}</tbody>
        </table>
        ${buildFooterHtml(currentPageIndex + 1, 1)}
      `;

      await new Promise(resolve => requestAnimationFrame(resolve));
      const h = measureContainer.getBoundingClientRect().height;

      if (h > maxPageHeightPx && currentRows.length > 0) {
        pagesRows.push(currentRows);
        currentPageIndex += 1;
        currentRows = [{ rec: filtered[i], idx: i }];
      } else {
        currentRows = candidateRows;
      }
    }
    if (currentRows.length > 0) {
      pagesRows.push(currentRows);
    }

    const totalPages = pagesRows.length;
    const pageCanvases = [];

    for (let p = 0; p < totalPages; p++) {
      measureContainer.innerHTML = `
        ${p === 0 ? buildHeaderHtml() : ""}
        <table style="width:100%;border-collapse:collapse;table-layout:fixed;font-size:10px;">
          ${tableHeadHtml}
          <tbody>${pagesRows[p].map(item => buildRowHtml(item.rec, item.idx)).join("")}</tbody>
        </table>
        ${buildFooterHtml(p + 1, totalPages)}
      `;

      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const rect = measureContainer.getBoundingClientRect();
      const canvas = await html2pdf()
        .set({
          ...optBase,
          html2canvas: {
            ...optBase.html2canvas,
            width: Math.round(rect.width || reportWidth),
            height: Math.round(rect.height || measureContainer.scrollHeight)
          }
        })
        .from(measureContainer)
        .toCanvas()
        .get("canvas");

      pageCanvases.push(canvas);
    }

    let JsPdfCtor = (window.jspdf && window.jspdf.jsPDF) || window.jsPDF || null;
    let pdf = null;
    if (JsPdfCtor) {
      pdf = new JsPdfCtor({ unit: "mm", format: "a4", orientation: "landscape" });
    } else {
      const pdfWorker = html2pdf().set(optBase).from(measureContainer).toPdf();
      pdf = await pdfWorker.get("pdf");
      if (!pdf || !pdf.internal || !pdf.internal.pageSize) {
        throw new Error("تعذر تهيئة مكتبة jsPDF");
      }
      while (pdf.internal.getNumberOfPages() > 1) {
        pdf.deletePage(pdf.internal.getNumberOfPages());
      }
    }

    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const usableWidth = pageWidth - marginSide * 2;
    const usableHeight = pageHeight - marginTop * 2;

    for (let p = 0; p < pageCanvases.length; p++) {
      if (p > 0) pdf.addPage();
      const canvas = pageCanvases[p];
      const imgData = canvas.toDataURL("image/jpeg", imageQuality);

      let drawWidth = usableWidth;
      let drawHeight = (canvas.height * drawWidth) / canvas.width;
      if (drawHeight > usableHeight) {
        drawHeight = usableHeight;
        drawWidth = (canvas.width * drawHeight) / canvas.height;
      }

      const x = (pageWidth - drawWidth) / 2;
      pdf.addImage(imgData, "JPEG", x, marginTop, drawWidth, drawHeight, undefined, "FAST");
    }

    pdf.save(fileName);
    Swal.close();
  } catch (err) {
    Swal.fire("خطأ", err.message || "تعذر توليد ملف PDF", "error");
  } finally {
    wrapper.remove();
  }
}
