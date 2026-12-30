let currentUser = null;

function isSalesUser(user = currentUser) {
  if (!user) return false;
  const titleText = String(user.title || user.role || user.jobTitle || "").trim();
  return titleText.includes("سيلز") || titleText.toLowerCase().includes("sales");
}

function applyUserRolePermissions() {
  const salesOnly = isSalesUser();
  const restrictedTabButtons = [
    "tabManualBtn",
    "tabDamagedBtn",
    "tabOperationsBtn"
  ];

  restrictedTabButtons.forEach((btnId) => {
    const btn = document.getElementById(btnId);
    if (btn) {
      btn.classList.toggle("hidden", salesOnly);
      btn.style.display = salesOnly ? "none" : "";
    }
  });

  if (salesOnly) {
    ["tabOrdersBtn", "tabStockBtn"].forEach((btnId) => {
      const btn = document.getElementById(btnId);
      if (btn) {
        btn.classList.remove("hidden");
        btn.style.display = "";
      }
    });
  }
}

const loginFormEl = document.getElementById("loginForm");
if (loginFormEl) {
  loginFormEl.addEventListener("submit", async (e) => {
    e.preventDefault();
    const identifier = document.getElementById("userIdInput").value.trim();
    const accessCode = document.getElementById("accessCodeInput").value.trim();
    const btn = document.getElementById("loginBtn");

    btn.disabled = true;
    btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i>`;

    try {
      const res = await callApi({
        action: "login",
        userId: identifier,
        identifier,
        accessCode
      });

      if (res && res.status === "success" && res.data) {
        currentUser = res.data;
        showApp();

        if (typeof switchTab === "function") {
          switchTab("orders");
        }
        if (isSalesUser(currentUser) && typeof populateStockFilters === "function") {
          populateStockFilters();
        }
      } else {
        Swal.fire("تنبيه", (res && res.message) || "بيانات الدخول غير صحيحة", "error");
      }
    } catch (err) {
      Swal.fire("خطأ", err.message || "تعذر تسجيل الدخول", "error");
    } finally {
      btn.disabled = false;
      btn.innerHTML = `<span>تسجيل الدخول</span><i class="fa-solid fa-arrow-left"></i>`;
    }
  });
}

function showApp() {
  if (!currentUser) return;

  document.getElementById("loginSection").classList.add("hidden");
  document.getElementById("appSection").classList.remove("hidden");

  document.getElementById("userNameDisplay").textContent =
    `${currentUser.name || ""} (${currentUser.title || ""})`;

  const warehouses = Array.isArray(currentUser.warehouses) ? currentUser.warehouses : [];
  const whNames = warehouses.map(w => `${w.name} [${w.code}]`).join(" ، ");
  document.getElementById("userWarehousesDisplay").textContent = whNames;

  const whSelect = document.getElementById("manualWarehouse");
  if (whSelect) {
    whSelect.innerHTML = warehouses
      .map(w => `<option value="${w.code}">${w.name} (${w.code})</option>`)
      .join("");
  }

  if (typeof restrictManualMovementTypes === "function") {
    restrictManualMovementTypes();
  }
  if (typeof toggleManualTargetField === "function") {
    toggleManualTargetField();
  }

  applyUserRolePermissions();
}

function logout() {
  currentUser = null;
  window.pendingOrdersCache = [];

  if (typeof stopCamera === "function") {
    stopCamera();
  }

  [
    "tabOrdersBtn",
    "tabManualBtn",
    "tabStockBtn",
    "tabDamagedBtn",
    "tabOperationsBtn"
  ].forEach((btnId) => {
    const btn = document.getElementById(btnId);
    if (btn) {
      btn.classList.remove("hidden");
      btn.style.display = "";
    }
  });

  document.getElementById("appSection").classList.add("hidden");
  document.getElementById("loginSection").classList.remove("hidden");
  const form = document.getElementById("loginForm");
  if (form) form.reset();
}