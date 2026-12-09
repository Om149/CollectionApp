const $ = id => document.getElementById(id);
const STORAGE = { customers: "milk_customers_v3", records: "milk_records_v3", rates: "milk_rates_v3" };
const makeDefaultTable = (start, end, reference, adjustment) => {
  const table = {};
  for (let n = Math.round(start * 10); n <= Math.round(end * 10); n++) {
    const value = (n / 10).toFixed(1);
    table[value] = Number(((n / 10 - reference) * 10 * adjustment).toFixed(2));
  }
  return table;
};
const defaults = {
  cowRate: 45, buffaloRate: 80,
  fatTable: { ...makeDefaultTable(3.0, 4.0, 3.5, 0.5), "3.4": 0.6, "3.5": 0, "3.6": 0.5 },
  snfTable: makeDefaultTable(8.0, 9.0, 8.5, 0.5)
};
let rates = read(STORAGE.rates, defaults);
// Upgrade older versions to editable Fat and SNF adjustment tables.
const oldFatStep = Number(rates.fatAdjustment ?? rates.adjustment ?? 0.5);
const oldSnfStep = Number(rates.snfAdjustment ?? rates.adjustment ?? 0.5);
rates = {
  ...defaults, ...rates,
  fatTable: rates.fatTable || { ...makeDefaultTable(3.0, 4.0, 3.5, oldFatStep), "3.4": 0.6, "3.5": 0, "3.6": 0.5 },
  snfTable: rates.snfTable || makeDefaultTable(8.0, 9.0, 8.5, oldSnfStep)
};
let customers = read(STORAGE.customers, []);
let records = read(STORAGE.records, []);

function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
}
function persist() {
  localStorage.setItem(STORAGE.customers, JSON.stringify(customers));
  localStorage.setItem(STORAGE.records, JSON.stringify(records));
  localStorage.setItem(STORAGE.rates, JSON.stringify(rates));
}
function money(n) { return "₹" + Number(n || 0).toFixed(2); }
function safe(v) {
  return String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
function newCustomerId() {
  const max = customers.reduce((m,c) => Math.max(m, Number(String(c.id).replace("CUST","")) || 0), 0);
  return "CUST" + String(max + 1).padStart(3,"0");
}
function localDateTimeValue(d = new Date()) {
  return new Date(d.getTime() - d.getTimezoneOffset()*60000).toISOString().slice(0,16);
}
function showTab(name) {
  document.querySelectorAll(".tab").forEach(b => b.classList.toggle("active", b.dataset.tab === name));
  document.querySelectorAll(".panel").forEach(p => p.classList.toggle("active", p.id === name));
  if (name === "reports") renderReports();
  if (name === "customers") renderCustomers();
}
document.querySelectorAll(".tab").forEach(b => b.addEventListener("click", () => showTab(b.dataset.tab)));

function renderCustomerSelect(selected = "") {
  $("customerSelect").innerHTML = '<option value="">Select customer</option>' +
    customers.map(c => `<option value="${safe(c.id)}">${safe(c.id)} — ${safe(c.name)}</option>`).join("");
  if (selected) $("customerSelect").value = selected;
}
function getLastTenDayAverage(customerId, beforeDate) {
  // Average this customer's records in the 10 calendar days before the selected collection date.
  const end = new Date(beforeDate);
  const start = new Date(end);
  start.setDate(start.getDate() - 10);
  const previous = records.filter(r => {
    const d = new Date(r.date);
    return r.customerId === customerId && d >= start && d < end;
  });
  if (!previous.length) return { fat: null, snf: null, count: 0 };
  return {
    fat: previous.reduce((s,r) => s + Number(r.fat), 0) / previous.length,
    snf: previous.reduce((s,r) => s + Number(r.snf), 0) / previous.length,
    count: previous.length
  };
}
function updateAverageHint() {
  const id = $("customerSelect").value;
  const dateValue = $("collectionDate").value;
  if (!id || !dateValue) {
    $("averageHint").textContent = "Select a customer and date to check their last 10 days' average Fat and SNF.";
    return;
  }
  const avg = getLastTenDayAverage(id, new Date(dateValue).toISOString());
  if (!avg.count) {
    $("averageHint").textContent = "No collection records for this customer in the previous 10 days. Enter Fat and SNF manually for this entry.";
  } else {
    $("averageHint").textContent = `Last 10 days for this customer (${avg.count} saved entr${avg.count === 1 ? "y" : "ies"}): average Fat ${avg.fat.toFixed(1)} and average SNF ${avg.snf.toFixed(1)}. Blank fields will use these averages.`;
  }
}
$("customerSelect").addEventListener("change", updateAverageHint);
$("collectionDate").addEventListener("change", updateAverageHint);

$("collectionForm").addEventListener("submit", event => {
  event.preventDefault();
  const customerId = $("customerSelect").value;
  const customer = customers.find(c => c.id === customerId);
  const litres = Number($("litres").value);
  const fatText = $("fat").value.trim(), snfText = $("snf").value.trim();
  const type = $("milkType").value, dateText = $("collectionDate").value;
  if (!customer) { alert("Please select a customer first."); return; }
  if (!dateText || !Number.isFinite(litres) || litres <= 0) { alert("Enter valid litres and collection date."); return; }

  const avg = getLastTenDayAverage(customerId, new Date(dateText).toISOString());
  let fat, snf, fatSource = "manual", snfSource = "manual";
  if (fatText === "") {
    if (avg.fat === null) { alert("No Fat history is available for this customer in the previous 10 days. Please enter Fat manually."); return; }
    fat = Number(avg.fat.toFixed(1)); fatSource = "10-day customer average";
  } else fat = Number(fatText);
  if (snfText === "") {
    if (avg.snf === null) { alert("No SNF history is available for this customer in the previous 10 days. Please enter SNF manually."); return; }
    snf = Number(avg.snf.toFixed(1)); snfSource = "10-day customer average";
  } else snf = Number(snfText);
  if (![fat,snf].every(Number.isFinite) || fat < 0 || snf < 0) { alert("Enter valid Fat and SNF values."); return; }

  const base = type === "cow" ? rates.cowRate : rates.buffaloRate;
  const fatAdjustment = getTableAdjustment(rates.fatTable, fat);
  const snfAdjustment = getTableAdjustment(rates.snfTable, snf);
  const finalRate = Math.max(0, base + fatAdjustment + snfAdjustment);
  const record = {
    id: (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random()),
    customerId, customerName: customer.name, type, litres, fat, snf,
    fatSource, snfSource, baseRate: base, fatAdjustment, snfAdjustment,
    finalRate, amount: litres * finalRate, date: new Date(dateText).toISOString()
  };
  records.push(record);
  persist();
  $("lastSaved").classList.remove("hidden");
  $("lastSaved").innerHTML = `<strong>Collection saved successfully!</strong><br>${safe(customer.id)} — ${safe(customer.name)}<br>${litres.toFixed(2)} L × ${money(finalRate)} = <strong>${money(record.amount)}</strong><br>Fat: ${fat.toFixed(1)} (${safe(fatSource)}) · SNF: ${snf.toFixed(1)} (${safe(snfSource)})`;
  $("collectionForm").reset();
  $("collectionDate").value = localDateTimeValue();
  renderCustomerSelect(customerId);
  updateAverageHint();
  renderDashboard(); renderRecent();
});

function addCustomer(name, phone = "") {
  name = name.trim(); phone = phone.trim();
  if (!name) { alert("Enter customer name."); return null; }
  const c = { id: newCustomerId(), name, phone, createdAt: new Date().toISOString() };
  customers.push(c); persist(); renderCustomerSelect(c.id); renderCustomers();
  return c;
}
$("customerForm").addEventListener("submit", e => {
  e.preventDefault();
  const editId = $("editingCustomerId").value;
  const name = $("customerName").value.trim(), phone = $("customerPhone").value.trim();
  if (!name) return;
  if (editId) {
    const c = customers.find(x => x.id === editId);
    if (c) { c.name = name; c.phone = phone; records.forEach(r => { if (r.customerId === editId) r.customerName = name; }); }
    resetCustomerForm();
  } else { if (addCustomer(name, phone)) resetCustomerForm(); }
  persist(); renderCustomerSelect(); renderCustomers();
});
function resetCustomerForm() {
  $("customerForm").reset(); $("editingCustomerId").value = "";
  $("customerFormTitle").textContent = "Add customer"; $("customerSubmit").textContent = "Save customer";
  $("cancelCustomerEdit").classList.add("hidden");
}
$("cancelCustomerEdit").addEventListener("click", resetCustomerForm);
$("customerSearch").addEventListener("input", renderCustomers);

$("quickAddCustomer").addEventListener("click", () => $("quickCustomerDialog").showModal());
$("closeQuickDialog").addEventListener("click", () => $("quickCustomerDialog").close());
$("quickCustomerForm").addEventListener("submit", e => {
  e.preventDefault();
  const c = addCustomer($("quickCustomerName").value, $("quickCustomerPhone").value);
  if (c) {
    $("quickCustomerForm").reset(); $("quickCustomerDialog").close();
    renderCustomerSelect(c.id); updateAverageHint();
  }
});

function renderCustomers() {
  const q = $("customerSearch").value.toLowerCase().trim();
  const filtered = customers.filter(c => `${c.id} ${c.name} ${c.phone}`.toLowerCase().includes(q));
  $("customerList").innerHTML = filtered.length ? filtered.map(c => {
    const count = records.filter(r => r.customerId === c.id).length;
    return `<div class="record"><div><strong>${safe(c.id)} — ${safe(c.name)}</strong><small>${safe(c.phone || "No phone")} · ${count} collection entries</small></div><div class="record-actions"><button class="secondary" data-view="${safe(c.id)}">Details</button><button class="secondary" data-edit="${safe(c.id)}">Edit</button></div></div>`;
  }).join("") : '<p class="muted">No customers found. Add your first customer above.</p>';
  $("customerList").querySelectorAll("[data-view]").forEach(b => b.addEventListener("click", () => showCustomerDetails(b.dataset.view)));
  $("customerList").querySelectorAll("[data-edit]").forEach(b => b.addEventListener("click", () => editCustomer(b.dataset.edit)));
}
function editCustomer(id) {
  const c = customers.find(x => x.id === id); if (!c) return;
  $("editingCustomerId").value = c.id; $("customerName").value = c.name; $("customerPhone").value = c.phone || "";
  $("customerFormTitle").textContent = "Edit " + c.id; $("customerSubmit").textContent = "Update customer";
  $("cancelCustomerEdit").classList.remove("hidden");
  $("customerForm").scrollIntoView({behavior:"smooth",block:"start"});
}
function showCustomerDetails(id) {
  const c = customers.find(x => x.id === id); if (!c) return;
  const list = records.filter(r => r.customerId === id).sort((a,b) => b.date.localeCompare(a.date));
  const litres = list.reduce((s,r) => s + Number(r.litres), 0);
  const amount = list.reduce((s,r) => s + Number(r.amount), 0);
  $("customerDetails").classList.remove("hidden");
  $("customerDetails").innerHTML = `<h3>${safe(c.id)} — ${safe(c.name)}</h3><p>${safe(c.phone || "No phone number")}</p><p><strong>Total entries:</strong> ${list.length}<br><strong>Total litres:</strong> ${litres.toFixed(2)}<br><strong>Total amount:</strong> ${money(amount)}</p><h3>Complete collection history</h3>${list.length ? list.map(recordCard).join("") : "<p>No collection history yet.</p>"}`;
  bindRecordDeletes($("customerDetails"));
}
function recordCard(r) {
  return `<div class="record"><div><strong>${safe(r.customerId)} · ${safe(r.type.toUpperCase())} · ${money(r.amount)}</strong><small>${safe(new Date(r.date).toLocaleString("en-IN"))}<br>${Number(r.litres).toFixed(2)} L · Fat ${r.fat} · SNF ${r.snf} · Rate ${money(r.finalRate)}/L</small></div><div class="record-actions"><button class="secondary" data-edit-record="${safe(r.id)}">Edit</button><button class="secondary" data-delete-record="${safe(r.id)}">Delete</button></div></div>`;
}
function openRecordEdit(id) {
  const r = records.find(x => x.id === id); if (!r) return;
  $("editingRecordId").value = r.id;
  $("editCustomerSelect").innerHTML = customers.map(c => `<option value="${safe(c.id)}">${safe(c.id)} — ${safe(c.name)}</option>`).join("");
  $("editCustomerSelect").value = r.customerId;
  $("editMilkType").value = r.type;
  $("editLitres").value = r.litres;
  $("editFat").value = r.fat;
  $("editSnf").value = r.snf;
  $("editCollectionDate").value = localDateTimeValue(new Date(r.date));
  $("editRecordDialog").showModal();
}
$("cancelRecordEdit").addEventListener("click", () => $("editRecordDialog").close());
$("editRecordForm").addEventListener("submit", e => {
  e.preventDefault();
  const id = $("editingRecordId").value;
  const r = records.find(x => x.id === id); if (!r) return;
  const customerId = $("editCustomerSelect").value;
  const customer = customers.find(c => c.id === customerId);
  const litres = Number($("editLitres").value), fat = Number($("editFat").value), snf = Number($("editSnf").value);
  const dateText = $("editCollectionDate").value, type = $("editMilkType").value;
  if (!customer || !dateText || !Number.isFinite(litres) || litres <= 0 || !Number.isFinite(fat) || fat < 0 || !Number.isFinite(snf) || snf < 0) {
    alert("Please enter valid customer, date, litres, Fat and SNF values."); return;
  }
  const base = type === "cow" ? Number(rates.cowRate) : Number(rates.buffaloRate);
  const fatAdjustment = getTableAdjustment(rates.fatTable, fat);
  const snfAdjustment = getTableAdjustment(rates.snfTable, snf);
  const finalRate = Math.max(0, base + fatAdjustment + snfAdjustment);
  Object.assign(r, { customerId, customerName: customer.name, type, litres, fat, snf,
    fatSource: "manual (edited)", snfSource: "manual (edited)", baseRate: base,
    fatAdjustment, snfAdjustment, finalRate, amount: litres * finalRate,
    date: new Date(dateText).toISOString() });
  persist(); $("editRecordDialog").close();
  renderDashboard(); renderRecent(); renderReports(); renderCustomers();
  if (!$ ("customerDetails").classList.contains("hidden")) showCustomerDetails(customerId);
  alert("Collection updated successfully. Rate and amount have been recalculated.");
} );
function bindRecordDeletes(container) {
  container.querySelectorAll("[data-edit-record]").forEach(b => b.addEventListener("click", () => openRecordEdit(b.dataset.editRecord)));
  container.querySelectorAll("[data-delete-record]").forEach(b => b.addEventListener("click", () => {
    if (!confirm("Delete this collection entry?")) return;
    records = records.filter(r => r.id !== b.dataset.deleteRecord);
    persist(); renderDashboard(); renderRecent(); renderReports(); renderCustomers();
    if (!$("customerDetails").classList.contains("hidden")) {
      const heading = $("customerDetails").querySelector("h3");
      const id = heading?.textContent.split(" — ")[0];
      if (id) showCustomerDetails(id);
    }
  }));
}
function renderRecent() {
  const recent = [...records].sort((a,b) => b.date.localeCompare(a.date)).slice(0,8);
  $("recentCollections").innerHTML = recent.length ? recent.map(recordCard).join("") : '<p class="muted">No collections saved yet.</p>';
  bindRecordDeletes($("recentCollections"));
}
function renderDashboard() {
  const today = new Date().toLocaleDateString("en-CA");
  const list = records.filter(r => new Date(r.date).toLocaleDateString("en-CA") === today);
  $("todayEntries").textContent = list.length;
  $("todayLitres").textContent = list.reduce((s,r) => s + Number(r.litres),0).toFixed(2);
  $("todayAmount").textContent = money(list.reduce((s,r) => s + Number(r.amount),0));
}
function renderReports() {
  const month = $("reportMonth").value;
  const list = records.filter(r => r.date.slice(0,7) === month);
  $("monthEntries").textContent = list.length;
  $("monthLitres").textContent = list.reduce((s,r) => s + Number(r.litres),0).toFixed(2);
  $("monthAmount").textContent = money(list.reduce((s,r) => s + Number(r.amount),0));
  const grouped = {};
  list.forEach(r => {
    if (!grouped[r.customerId]) grouped[r.customerId] = {name:r.customerName,entries:0,litres:0,amount:0};
    grouped[r.customerId].entries++; grouped[r.customerId].litres += Number(r.litres); grouped[r.customerId].amount += Number(r.amount);
  });
  const rows = Object.entries(grouped).sort((a,b) => a[0].localeCompare(b[0]));
  $("monthlyCustomerRows").innerHTML = rows.length ? rows.map(([id,v]) => `<tr><td>${safe(id)}</td><td>${safe(v.name)}</td><td>${v.entries}</td><td>${v.litres.toFixed(2)}</td><td>${money(v.amount)}</td></tr>`).join("") : '<tr><td colspan="5">No records for this month.</td></tr>';
  const sorted = [...list].sort((a,b) => b.date.localeCompare(a.date));
  $("monthlyRecords").innerHTML = sorted.length ? sorted.map(recordCard).join("") : '<p class="muted">No records for this month.</p>';
  bindRecordDeletes($("monthlyRecords"));
}
$("reportMonth").addEventListener("change", renderReports);
function downloadCSV(list, filename) {
  if (!list.length) { alert("No records to export."); return; }
  const headers = ["Date","Customer ID","Customer Name","Milk Type","Litres","Fat","SNF","Fat source","SNF source","Base rate","Fat adjustment","SNF adjustment","Final rate","Amount"];
  const rows = list.map(r => [new Date(r.date).toLocaleString("en-IN"),r.customerId,r.customerName,r.type,r.litres,r.fat,r.snf,r.fatSource || "manual",r.snfSource || "manual",r.baseRate,r.fatAdjustment,r.snfAdjustment,r.finalRate,r.amount]);
  const csv = [headers,...rows].map(row => row.map(v => '"' + String(v ?? "").replace(/"/g,'""') + '"').join(",")).join("\r\n");
  const blob = new Blob(["\uFEFF" + csv],{type:"text/csv;charset=utf-8"});
  const url = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = url; a.download = filename; a.click(); URL.revokeObjectURL(url);
}
$("exportMonth").addEventListener("click", () => downloadCSV(records.filter(r => r.date.slice(0,7) === $("reportMonth").value), `Milk_Report_${$("reportMonth").value || "month"}.csv`));
$("backupBtn").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify({version:1,customers,records,rates},null,2)],{type:"application/json"});
  const url = URL.createObjectURL(blob), a = document.createElement("a");
  a.href=url; a.download="Milk_Collection_Backup.json"; a.click(); URL.revokeObjectURL(url);
});
$("restoreFile").addEventListener("change", async e => {
  const file = e.target.files[0]; if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!Array.isArray(data.customers) || !Array.isArray(data.records) || !data.rates) throw new Error("Invalid backup");
    if (!confirm("Restore this backup? It will replace the current app data.")) return;
    customers=data.customers; records=data.records; rates=data.rates; persist(); initialize();
    alert("Backup restored successfully.");
  } catch { alert("Could not restore. Please choose a valid app backup JSON file."); }
  e.target.value="";
});

function getTableAdjustment(table, value) {
  const key = Number(value).toFixed(1);
  // A value not present in the table has zero adjustment; add it in Settings.
  return Number(table?.[key] ?? 0);
}
function renderRateTable(kind) {
  const table = kind === "fat" ? rates.fatTable : rates.snfTable;
  const body = $(kind + "RateRows");
  body.innerHTML = Object.entries(table).sort((a,b) => Number(a[0])-Number(b[0])).map(([value, change]) => `
    <tr><td><input class="table-value" type="number" min="0" step="0.1" value="${safe(value)}" data-kind="${kind}" data-old-value="${safe(value)}" aria-label="${kind.toUpperCase()} value"></td>
    <td><input class="table-change" type="number" step="0.01" value="${Number(change).toFixed(2)}" data-kind="${kind}" data-value="${safe(value)}" aria-label="Rate adjustment in rupees"></td>
    <td><button type="button" class="danger compact" data-remove-rate="${kind}" data-value="${safe(value)}">Remove</button></td></tr>`).join("");
  body.querySelectorAll("[data-remove-rate]").forEach(btn => btn.addEventListener("click", () => {
    delete table[btn.dataset.value]; renderRateTable(kind);
  }));
}
function renderAllRateTables() { renderRateTable("fat"); renderRateTable("snf"); }
function collectRateTable(kind) {
  const table = {};
  const rows = $(kind + "RateRows").querySelectorAll("tr");
  for (const row of rows) {
    const value = Number(row.querySelector(".table-value").value);
    const change = Number(row.querySelector(".table-change").value);
    if (!Number.isFinite(value) || value < 0 || !Number.isFinite(change)) throw new Error("Enter valid Fat/SNF values and rate adjustments.");
    const key = value.toFixed(1);
    if (Object.hasOwn(table, key)) throw new Error(`Duplicate ${kind.toUpperCase()} value: ${key}`);
    table[key] = change;
  }
  return table;
}
function addRateRow(kind) {
  const table = kind === "fat" ? rates.fatTable : rates.snfTable;
  const value = prompt(`Enter ${kind.toUpperCase()} value (one decimal place):`, kind === "fat" ? "3.7" : "8.7");
  if (value === null) return;
  const key = Number(value).toFixed(1);
  if (!Number.isFinite(Number(value)) || Number(value) < 0 || Object.hasOwn(table, key)) {
    alert("Enter a valid new value that is not already in the table."); return;
  }
  table[key] = 0;
  renderRateTable(kind);
}
$("addFatRate").addEventListener("click", () => addRateRow("fat"));
$("addSnfRate").addEventListener("click", () => addRateRow("snf"));
$("saveRates").addEventListener("click", () => {
  try {
    const cowRate = Number($("cowRate").value), buffaloRate = Number($("buffaloRate").value);
    if (![cowRate, buffaloRate].every(Number.isFinite) || cowRate < 0 || buffaloRate < 0) throw new Error("Enter valid non-negative base rates.");
    rates = { cowRate, buffaloRate, fatTable: collectRateTable("fat"), snfTable: collectRateTable("snf") };
    if (!Object.hasOwn(rates.fatTable, "3.5")) rates.fatTable["3.5"] = 0;
    if (!Object.hasOwn(rates.snfTable, "8.5")) rates.snfTable["8.5"] = 0;
    persist(); renderAllRateTables();
    alert("Rate tables saved. New collections will use these rates.");
  } catch (error) { alert(error.message); }
});
function initialize() {
  $("cowRate").value = rates.cowRate; $("buffaloRate").value = rates.buffaloRate;
  renderAllRateTables();
  $("collectionDate").value = localDateTimeValue();
  $("reportMonth").value = new Date().toISOString().slice(0,7);
  renderCustomerSelect(); renderCustomers(); renderDashboard(); renderRecent(); renderReports(); updateAverageHint();
}
initialize();

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load", async () => {
    try { await navigator.serviceWorker.register("./sw.js"); $("connectionStatus").textContent = "App ready"; }
    catch { $("connectionStatus").textContent = "Online mode"; }
  });
}
window.addEventListener("online", () => $("connectionStatus").textContent = "Online");
window.addEventListener("offline", () => $("connectionStatus").textContent = "Offline");
