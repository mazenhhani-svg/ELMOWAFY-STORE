let html5QrCode = null;
let cameraTransitionLock = false;

async function startQrInstance(elementId, onDecoded) {
  if (cameraTransitionLock) return false;
  if (typeof Html5Qrcode === "undefined") return false;

  cameraTransitionLock = true;
  try {
    await stopCameraInternal();
    const instance = new Html5Qrcode(elementId);
    html5QrCode = instance;

    await instance.start(
      { facingMode: "environment" },
      { fps: 10, qrbox: { width: 240, height: 140 } },
      async (decodedText) => {
        const clean = String(decodedText || "").trim();
        if (!clean) return;
        await onDecoded(clean);
      },
      () => {}
    );
    return true;
  } catch (_) {
    await stopCameraInternal();
    return false;
  } finally {
    cameraTransitionLock = false;
  }
}

async function stopCameraInternal() {
  const instance = html5QrCode;
  html5QrCode = null;

  if (instance) {
    try {
      if (typeof instance.isScanning === "undefined" || instance.isScanning) {
        await instance.stop();
      }
    } catch (_) {}
    try {
      await instance.clear();
    } catch (_) {}
  }

  const camDiv = document.getElementById("cameraReader");
  if (camDiv) camDiv.classList.add("hidden");
}

async function toggleModalCamera() {
  const camDiv = document.getElementById("cameraReader");
  if (!camDiv) return;

  if (html5QrCode) {
    await stopCamera();
    return;
  }

  camDiv.classList.remove("hidden");
  const started = await startQrInstance("cameraReader", async (decodedText) => {
    const input = document.getElementById("scannedCodeInput");
    if (input) input.value = decodedText;
    await stopCamera();
    if (typeof submitScanConfirmation === "function") {
      await submitScanConfirmation();
    }
  });

  if (!started) {
    camDiv.classList.add("hidden");
  }
}

async function startCameraScanner() {
  if (typeof Swal === "undefined") return;

  await Swal.fire({
    html: `<div id="quickCam" style="width:100%;min-height:220px;"></div>`,
    showCancelButton: true,
    confirmButtonText: "إغلاق",
    didOpen: async () => {
      await startQrInstance("quickCam", async (decodedText) => {
        const input = document.getElementById("stockQueryInput");
        if (input) input.value = decodedText;
        await stopCamera();
        Swal.close();
        if (typeof searchStock === "function") {
          searchStock();
        }
      });
    },
    willClose: async () => {
      await stopCamera();
    }
  });
}

async function stopCamera() {
  if (cameraTransitionLock) return;
  cameraTransitionLock = true;
  try {
    await stopCameraInternal();
  } finally {
    cameraTransitionLock = false;
  }
}