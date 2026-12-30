const WRITE_ACTIONS = new Set([
  "confirmScan",
  "rejectOrder",
  "createManualMovement",
  "saveSalesPermit",
  "submitSalesDraft",
  "cancelSalesPermit",
  "recordDamagedItem"
]);

function generateRequestId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `req_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

async function callApi(payload) {
  const apiUrl = (typeof CONFIG !== "undefined" && CONFIG.API_URL) ? CONFIG.API_URL : "";
  if (!apiUrl) {
    throw new Error("رابط API غير مضبوط في config.js");
  }

  const timeoutMs = (typeof CONFIG !== "undefined" && CONFIG.REQUEST_TIMEOUT_MS)
    ? Number(CONFIG.REQUEST_TIMEOUT_MS)
    : 20000;

  const bodyObj = Object.assign({}, payload || {});
  if (WRITE_ACTIONS.has(bodyObj.action) && !bodyObj.requestId) {
    bodyObj.requestId = generateRequestId();
  }

  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timerId = controller
    ? setTimeout(() => controller.abort(), timeoutMs)
    : null;

  try {
    const response = await fetch(apiUrl, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(bodyObj),
      signal: controller ? controller.signal : undefined
    });

    if (!response.ok) {
      throw new Error(`فشل الاتصال بالخادم (HTTP ${response.status})`);
    }

    const rawText = await response.text();
    try {
      return JSON.parse(rawText);
    } catch (_) {
      throw new Error("استجابة الخادم ليست بصيغة JSON صالحة");
    }
  } catch (err) {
    if (err && err.name === "AbortError") {
      throw new Error("انتهت مهلة الاتصال بالخادم، حاول مرة أخرى");
    }
    throw err;
  } finally {
    if (timerId) clearTimeout(timerId);
  }
}