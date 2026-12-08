const { createClient } = window.supabase;

const cfg = window.FIXWASH_CONFIG || {};
if (!cfg.SUPABASE_URL || !cfg.SUPABASE_PUBLISHABLE_KEY) {
  throw new Error("FIXWASH config is missing. Check config.js.");
}

const db = createClient(cfg.SUPABASE_URL, cfg.SUPABASE_PUBLISHABLE_KEY);
const $ = (id) => document.getElementById(id);

let currentUser = null;
let currentProfile = null;
let businessSettings = null;

function notice(message, error = false) {
  const el = $("notice");
  if (!el) return;
  el.textContent = message;
  el.classList.remove("hidden");
  el.classList.toggle("error", error);
}

function loginMessage(message, error = false) {
  const el = $("login-error");
  if (!el) return;
  el.textContent = message;
  el.classList.toggle("error", error);
}

function money(value) {
  return "৳" + Number(value || 0).toLocaleString("en-BD", {
    maximumFractionDigits: 2
  });
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;",
    '"': "&quot;", "'": "&#39;"
  })[char]);
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function showPage(title, html) {
  $("page-title").textContent = title;
  $("page-content").innerHTML = html;
  $("notice").classList.add("hidden");
}

async function loadProfile(user) {
  const { data, error } = await db
    .from("profiles")
    .select("id,full_name,phone,role,active")
    .eq("id", user.id)
    .maybeSingle();

  if (error) throw error;
  if (!data) throw new Error("Your profile was not found. Ask the Owner to check the profiles table.");
  if (data.active !== true) throw new Error("Your account is inactive.");
  if (!["owner", "operator", "rider"].includes(data.role)) {
    throw new Error("Profile role must be owner, operator, or rider (lowercase).");
  }

  currentProfile = data;
  currentUser = user;
}

async function loadBusinessSettings() {
  const { data, error } = await db
    .from("business_settings")
    .select("*")
    .limit(1)
    .maybeSingle();

  if (!error && data) businessSettings = data;
}

function showApp() {
  $("login-view").classList.add("hidden");
  $("app-view").classList.remove("hidden");

  $("user-name").textContent = currentProfile.full_name || currentUser.email || "User";
  $("user-role").textContent = currentProfile.role;
  $("today").textContent = new Date().toLocaleDateString("en-BD");

  renderNavigation();
  showDashboard();
}

function renderNavigation() {
  const role = currentProfile.role;
  const nav = $("nav");
  nav.innerHTML = "";

  const menus = [
    ["Dashboard", showDashboard, ["owner", "operator"]],
    ["Customers", showCustomers, ["owner", "operator"]],
    ["Services & Prices", showServices, ["owner", "operator"]],
    ["Orders", showOrders, ["owner", "operator"]],
    ["Payments", showPayments, ["owner", "operator"]],
    ["Delivery", showDelivery, ["owner", "operator", "rider"]],
    ["Expenses", showExpenses, ["owner"]],
    ["Business Settings", showSettings, ["owner"]]
  ];

  menus.forEach(([name, action, roles]) => {
    if (!roles.includes(role)) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "nav-item";
    button.textContent = name;
    button.addEventListener("click", action);
    nav.appendChild(button);
  });
}

async function showDashboard() {
  if (currentProfile.role === "rider") return showDelivery();

  showPage("Dashboard", "<p>Loading dashboard...</p>");

  const { data, error } = await db
    .from("orders")
    .select("id,total_amount,paid_amount,due_amount,payment_status,order_status,delivery_status");

  if (error) {
    notice(error.message, true);
    return;
  }

  const orders = data || [];
  const total = orders.reduce((sum, row) => sum + Number(row.total_amount || 0), 0);
  const collected = orders.reduce((sum, row) => sum + Number(row.paid_amount || 0), 0);
  const due = orders.reduce((sum, row) => sum + Number(row.due_amount || 0), 0);
  const pending = orders.filter((row) => !["completed", "cancelled"].includes(String(row.order_status || "").toLowerCase())).length;

  $("page-content").innerHTML = `
    <div class="stats-grid">
      <div class="stat-card"><small>Total Orders</small><h2>${orders.length}</h2></div>
      <div class="stat-card"><small>Order Value</small><h2>${money(total)}</h2></div>
      <div class="stat-card"><small>Collected</small><h2>${money(collected)}</h2></div>
      <div class="stat-card"><small>Total Due</small><h2>${money(due)}</h2></div>
      <div class="stat-card"><small>Active Orders</small><h2>${pending}</h2></div>
    </div>
    <p class="muted">FIXWASH · ${escapeHTML(businessSettings?.service_area || "Service Area")}</p>
  `;
}

async function showCustomers() {
  showPage("Customers", `
    <form id="customer-form">
      <input id="c-name" placeholder="Customer full name" required>
      <input id="c-phone" placeholder="Phone number" required>
      <input id="c-address" placeholder="Address">
      <textarea id="c-notes" placeholder="Notes (optional)"></textarea>
      <button class="primary" type="submit">Add Customer</button>
    </form>
    <input id="customer-search" placeholder="Search by name, phone or customer ID">
    <div id="customer-list">Loading customers...</div>
  `);

  async function load() {
    const search = $("customer-search").value.trim();
    let query = db.from("customers").select("id,customer_code,full_name,phone,address,is_guest,notes,created_at")
      .order("created_at", { ascending: false }).limit(100);

    if (search) {
      const safe = search.replace(/[%(),]/g, " ");
      query = query.or(`full_name.ilike.%${safe}%,phone.ilike.%${safe}%,customer_code.ilike.%${safe}%`);
    }

    const { data, error } = await query;
    if (error) {
      $("customer-list").textContent = error.message;
      return;
    }

    $("customer-list").innerHTML = (data || []).map((c) => `
      <div class="list-card">
        <b>${escapeHTML(c.full_name || "Guest Customer")}</b>
        <p>${escapeHTML(c.phone || "")}</p>
        <small>${escapeHTML(c.customer_code || "ID pending")}${c.is_guest ? " · Guest" : ""}</small>
        <p>${escapeHTML(c.address || "")}</p>
      </div>
    `).join("") || "No customers found.";
  }

  $("customer-search").addEventListener("input", load);
  $("customer-form").onsubmit = async (event) => {
    event.preventDefault();
    const payload = {
      full_name: $("c-name").value.trim(),
      phone: $("c-phone").value.trim(),
      address: $("c-address").value.trim(),
      notes: $("c-notes").value.trim(),
      is_guest: false
    };

    const { error } = await db.from("customers").insert(payload);
    if (error) return notice(error.message, true);

    notice("Customer added successfully.");
    $("customer-form").reset();
    await load();
  };

  await load();
}

async function getServices() {
  const { data, error } = await db.from("services")
    .select("id,item_name,price,active")
    .eq("active", true)
    .order("item_name");
  if (error) throw error;
  return data || [];
}

async function showServices() {
  showPage("Services & Prices", `
    <form id="service-form">
      <input id="s-name" placeholder="Garment / service name" required>
      <input id="s-price" type="number" min="0" step="0.01" placeholder="Price (৳)" required>
      <button class="primary" type="submit">Add Service</button>
    </form>
    <div id="service-list">Loading services...</div>
  `);

  async function load() {
    const { data, error } = await db.from("services")
      .select("id,item_name,price,active").order("item_name");
    if (error) return notice(error.message, true);
    $("service-list").innerHTML = (data || []).map((s) => `
      <div class="list-card">
        <b>${escapeHTML(s.item_name)}</b>
        <p>${money(s.price)} · ${s.active ? "Active" : "Inactive"}</p>
        ${currentProfile.role === "owner" ? `<button type="button" class="ghost" data-toggle-service="${escapeHTML(s.id)}" data-active="${s.active}">${s.active ? "Deactivate" : "Activate"}</button>` : ""}
      </div>
    `).join("") || "No services yet.";
    document.querySelectorAll("[data-toggle-service]").forEach((button) => {
      button.onclick = async () => {
        const { error: updateError } = await db.from("services")
          .update({ active: button.dataset.active !== "true" })
          .eq("id", button.dataset.toggleService);
        if (updateError) return notice(updateError.message, true);
        notice("Service updated.");
        load();
      };
    });
  }

  $("service-form").onsubmit = async (event) => {
    event.preventDefault();
    const { error } = await db.from("services").insert({
      item_name: $("s-name").value.trim(),
      price: Number($("s-price").value),
      active: true
    });
    if (error) return notice(error.message, true);
    notice("Service added.");
    $("service-form").reset();
    load();
  };
  await load();
}

async function showOrders() {
  showPage("Orders", `
    <div class="toolbar"><button class="primary" id="new-order" type="button">Create New Order</button></div>
    <div id="order-list">Loading orders...</div>
  `);
  $("new-order").onclick = newOrderForm;

  const { data, error } = await db.from("orders")
    .select("id,order_code,order_date,total_amount,paid_amount,due_amount,order_status,payment_status,delivery_status,customers(full_name,phone)")
    .order("order_date", { ascending: false }).limit(100);

  if (error) {
    notice(error.message, true);
    return;
  }

  $("order-list").innerHTML = (data || []).map((o) => `
    <div class="list-card">
      <b>${escapeHTML(o.order_code || ("Order #" + o.id))}</b>
      <p>${escapeHTML(o.customers?.full_name || "Customer")} · ${escapeHTML(o.customers?.phone || "")}</p>
      <p>Total: ${money(o.total_amount)} · Paid: ${money(o.paid_amount)} · Due: ${money(o.due_amount)}</p>
      <small>${escapeHTML(o.order_status || "pending")} · ${escapeHTML(o.payment_status || "unpaid")} · ${escapeHTML(o.delivery_status || "pending")}</small>
    </div>
  `).join("") || "No orders found.";
}

async function newOrderForm() {
  let customers, services;
  try {
    const customerResult = await db.from("customers")
      .select("id,customer_code,full_name,phone").order("created_at", { ascending: false }).limit(300);
    if (customerResult.error) throw customerResult.error;
    customers = customerResult.data || [];
    services = await getServices();
  } catch (error) {
    notice(error.message, true);
    return;
  }

  if (!customers.length) return notice("Add a customer before creating an order.", true);
  if (!services.length) return notice("Add at least one active service before creating an order.", true);

  const deliveryCharge = Number(businessSettings?.delivery_charge ?? 60);
  const priorityCharge = Number(businessSettings?.priority_charge ?? 0);

  showPage("Create New Order", `
    <form id="order-form">
      <label>Customer
        <select id="o-customer" required>
          <option value="">Select customer</option>
          ${customers.map((c) => `<option value="${escapeHTML(c.id)}">${escapeHTML(c.full_name || "Guest")} · ${escapeHTML(c.phone || "")} · ${escapeHTML(c.customer_code || "")}</option>`).join("")}
        </select>
      </label>
      <label>Garment / Service
        <select id="o-service" required>
          ${services.map((s) => `<option value="${escapeHTML(s.id)}" data-name="${escapeHTML(s.item_name)}" data-price="${Number(s.price)}">${escapeHTML(s.item_name)} · ${money(s.price)}</option>`).join("")}
        </select>
      </label>
      <label>Quantity
        <input id="o-quantity" type="number" min="1" step="1" value="1" required>
      </label>
      <label>Delivery Type
        <select id="o-delivery-type">
          <option value="standard">Standard (36 hours)</option>
          <option value="priority">Priority (24 hours)</option>
        </select>
      </label>
      <label>Delivery Charge
        <input id="o-delivery-charge" type="number" min="0" step="0.01" value="${deliveryCharge}">
      </label>
      <label>Priority Charge
        <input id="o-priority-charge" type="number" min="0" step="0.01" value="0">
      </label>
      <label>Initial Payment
        <input id="o-paid" type="number" min="0" step="0.01" value="0">
      </label>
      <label>Notes
        <textarea id="o-notes" placeholder="Order notes"></textarea>
      </label>
      <p id="order-estimate">Subtotal: ${money(services[0].price)} · Total: ${money(Number(services[0].price) + deliveryCharge)}</p>
      <button class="primary" type="submit">Save Order</button>
    </form>
  `);

  const serviceSelect = $("o-service");
  const quantityInput = $("o-quantity");
  const deliveryType = $("o-delivery-type");
  const priorityInput = $("o-priority-charge");

  function updateEstimate() {
    const option = serviceSelect.options[serviceSelect.selectedIndex];
    const price = Number(option?.dataset.price || 0);
    const qty = Math.max(1, Number(quantityInput.value || 1));
    const subtotal = price * qty;
    const delivery = Number($("o-delivery-charge").value || 0);
    const priority = Number(priorityInput.value || 0);
    $("order-estimate").textContent = `Subtotal: ${money(subtotal)} · Total: ${money(subtotal + delivery + priority)}`;
  }

  serviceSelect.addEventListener("change", updateEstimate);
  quantityInput.addEventListener("input", updateEstimate);
  $("o-delivery-charge").addEventListener("input", updateEstimate);
  priorityInput.addEventListener("input", updateEstimate);
  deliveryType.addEventListener("change", () => {
    priorityInput.value = deliveryType.value === "priority" ? priorityCharge : 0;
    updateEstimate();
  });

  $("order-form").onsubmit = async (event) => {
    event.preventDefault();
    const option = serviceSelect.options[serviceSelect.selectedIndex];
    const quantity = Math.max(1, Math.floor(Number(quantityInput.value || 1)));
    const serviceId = serviceSelect.value;
    const garmentName = option?.dataset.name || "Garment";
    const unitPrice = Number(option?.dataset.price || 0);
    const subtotal = unitPrice * quantity;
    const delivery = Number($("o-delivery-charge").value || 0);
    const priority = Number(priorityInput.value || 0);
    const total = subtotal + delivery + priority;
    const paid = Number($("o-paid").value || 0);

    if (paid < 0 || paid > total) return notice("Initial payment must be between 0 and the order total.", true);

    const orderCode = "FW-" + Date.now().toString().slice(-10);
    const orderPayload = {
      order_code: orderCode,
      customer_id: $("o-customer").value,
      order_date: todayISO(),
      delivery_type: deliveryType.value,
      delivery_charge: delivery,
      priority_charge: priority,
      subtotal,
      total_amount: total,
      paid_amount: paid,
      due_amount: total - paid,
      garment_count: quantity,
      order_status: "pending",
      payment_status: paid >= total ? "paid" : (paid > 0 ? "partial" : "unpaid"),
      delivery_status: "pending",
      notes: $("o-notes").value.trim(),
      created_by: currentUser.id
    };

    const { data: order, error: orderError } = await db.from("orders")
      .insert(orderPayload).select("id,order_code").single();
    if (orderError) return notice(orderError.message, true);

    const { error: itemError } = await db.from("order_items").insert({
      order_id: order.id,
      service_id: serviceId,
      garment_name: garmentName,
      quantity,
      unit_price: unitPrice,
      line_total: subtotal
    });
    if (itemError) {
      notice("Order created, but item could not be saved: " + itemError.message, true);
      return;
    }

    if (paid > 0) {
      const { error: paymentError } = await db.from("payments").insert({
        order_id: order.id,
        amount: paid,
        payment_method: "cash",
        payment_date: todayISO(),
        recorded_by: currentUser.id
      });
      if (paymentError) {
        notice("Order and item saved, but payment record failed: " + paymentError.message, true);
        return;
      }
    }

    notice("Order created: " + (order.order_code || order.id));
    showOrders();
  };
}

async function showPayments() {
  showPage("Payments", `
    <form id="payment-form">
      <label>Order
        <select id="p-order" required><option value="">Loading orders...</option></select>
      </label>
      <input id="p-amount" type="number" min="0.01" step="0.01" placeholder="Payment amount" required>
      <label>Method
        <select id="p-method">
          <option value="cash">Cash</option>
          <option value="bkash">bKash</option>
          <option value="nagad">Nagad</option>
          <option value="bank">Bank</option>
        </select>
      </label>
      <input id="p-reference" placeholder="Transaction reference (optional)">
      <button class="primary" type="submit">Record Payment</button>
    </form>
    <div id="payment-list">Loading payments...</div>
  `);

  const { data: orders, error: orderError } = await db.from("orders")
    .select("id,order_code,total_amount,paid_amount,due_amount")
    .gt("due_amount", 0).order("order_date", { ascending: false }).limit(200);
  if (orderError) return notice(orderError.message, true);

  $("p-order").innerHTML = `<option value="">Select order</option>` + (orders || []).map((o) =>
    `<option value="${escapeHTML(o.id)}" data-due="${Number(o.due_amount || 0)}">${escapeHTML(o.order_code || ("Order #" + o.id))} · Due ${money(o.due_amount)}</option>`
  ).join("");

  $("p-order").addEventListener("change", () => {
    const opt = $("p-order").selectedOptions[0];
    $("p-amount").max = opt?.dataset.due || "";
  });

  $("payment-form").onsubmit = async (event) => {
    event.preventDefault();
    const orderId = $("p-order").value;
    const order = (orders || []).find((o) => String(o.id) === String(orderId));
    const amount = Number($("p-amount").value);
    if (!order) return notice("Select an order.", true);
    if (amount <= 0 || amount > Number(order.due_amount)) return notice("Payment cannot be more than the order due.", true);

    const { error } = await db.from("payments").insert({
      order_id: order.id,
      amount,
      payment_method: $("p-method").value,
      transaction_reference: $("p-reference").value.trim(),
      payment_date: todayISO(),
      recorded_by: currentUser.id
    });
    if (error) return notice(error.message, true);

    const newPaid = Number(order.paid_amount || 0) + amount;
    const newDue = Number(order.total_amount || 0) - newPaid;
    const { error: updateError } = await db.from("orders").update({
      paid_amount: newPaid,
      due_amount: newDue,
      payment_status: newDue <= 0 ? "paid" : "partial"
    }).eq("id", order.id);
    if (updateError) return notice("Payment saved, but order balance update failed: " + updateError.message, true);

    notice("Payment recorded.");
    showPayments();
  };

  const { data: payments, error } = await db.from("payments")
    .select("id,order_id,amount,payment_method,payment_date,transaction_reference")
    .order("payment_date", { ascending: false }).limit(50);
  if (error) return notice(error.message, true);

  $("payment-list").innerHTML = (payments || []).map((p) => `
    <div class="list-card">
      <b>${money(p.amount)}</b>
      <p>Order #${escapeHTML(p.order_id)} · ${escapeHTML(p.payment_method || "")}</p>
      <small>${escapeHTML(p.payment_date || "")} ${escapeHTML(p.transaction_reference || "")}</small>
    </div>
  `).join("") || "No payments recorded.";
}

async function showDelivery() {
  showPage("Delivery", "<div id='delivery-list'>Loading deliveries...</div>");

  let query = db.from("delivery")
    .select("id,order_id,rider_id,customer_delivery_charge,rider_share,fixwash_share,pickup_status,delivery_status,settlement_status,assigned_at,orders(order_code,customer_id,customers(full_name,phone))")
    .order("assigned_at", { ascending: false }).limit(100);

  if (currentProfile.role === "rider") query = query.eq("rider_id", currentUser.id);

  const { data, error } = await query;
  if (error) return notice(error.message, true);

  let riders = [];
  if (currentProfile.role === "owner" || currentProfile.role === "operator") {
    const riderResult = await db.from("profiles").select("id,full_name")
      .eq("role", "rider").eq("active", true);
    if (!riderResult.error) riders = riderResult.data || [];
  }

  $("delivery-list").innerHTML = (data || []).map((d) => `
    <div class="list-card">
      <b>${escapeHTML(d.orders?.order_code || ("Order #" + d.order_id))}</b>
      <p>Customer: ${escapeHTML(d.orders?.customers?.full_name || "Customer")} · ${escapeHTML(d.orders?.customers?.phone || "")}</p>
      <p>Pickup: ${escapeHTML(d.pickup_status || "pending")} · Delivery: ${escapeHTML(d.delivery_status || "pending")}</p>
      <p>Delivery fee: ${money(d.customer_delivery_charge)} · Rider: ${money(d.rider_share)} · FIXWASH: ${money(d.fixwash_share)}</p>
      ${currentProfile.role !== "rider" ? `
        <label>Assign Rider
          <select data-rider-select="${escapeHTML(d.id)}">
            <option value="">${d.rider_id ? "Current rider assigned" : "Select rider"}</option>
            ${riders.map((r) => `<option value="${escapeHTML(r.id)}" ${String(r.id) === String(d.rider_id) ? "selected" : ""}>${escapeHTML(r.full_name || "Rider")}</option>`).join("")}
          </select>
        </label>
        <button type="button" class="ghost" data-assign="${escapeHTML(d.id)}">Save Rider</button>
      ` : ""}
      ${currentProfile.role === "rider" ? `
        <button type="button" class="primary" data-pickup="${escapeHTML(d.id)}">Mark Picked Up</button>
        <button type="button" class="primary" data-delivered="${escapeHTML(d.id)}">Mark Delivered</button>
      ` : ""}
    </div>
  `).join("") || "No deliveries found.";

  document.querySelectorAll("[data-assign]").forEach((button) => {
    button.onclick = async () => {
      const id = button.dataset.assign;
      const riderId = document.querySelector(`[data-rider-select="${id}"]`).value;
      if (!riderId) return notice("Select a rider first.", true);
      const { error: updateError } = await db.from("delivery")
        .update({ rider_id: riderId, assigned_at: new Date().toISOString() }).eq("id", id);
      if (updateError) return notice(updateError.message, true);
      notice("Rider assigned.");
      showDelivery();
    };
  });

  document.querySelectorAll("[data-pickup]").forEach((button) => {
    button.onclick = () => updateDelivery(button.dataset.pickup, { pickup_status: "picked_up" });
  });
  document.querySelectorAll("[data-delivered]").forEach((button) => {
    button.onclick = () => updateDelivery(button.dataset.delivered, {
      delivery_status: "delivered",
      completed_at: new Date().toISOString()
    });
  });
}

async function updateDelivery(id, changes) {
  const { error } = await db.from("delivery").update(changes).eq("id", id);
  if (error) return notice(error.message, true);
  notice("Delivery updated.");
  showDelivery();
}

async function showExpenses() {
  showPage("Expenses", `
    <form id="expense-form">
      <input id="e-category" placeholder="Category (e.g. Transport, Packaging)" required>
      <input id="e-description" placeholder="Description" required>
      <input id="e-amount" type="number" min="0.01" step="0.01" placeholder="Amount (৳)" required>
      <input id="e-date" type="date" value="${todayISO()}" required>
      <button class="primary" type="submit">Add Expense</button>
    </form>
    <div id="expense-list">Loading expenses...</div>
  `);

  async function load() {
    const { data, error } = await db.from("business_expenses")
      .select("id,category,description,amount,expense_date,created_at")
      .order("expense_date", { ascending: false }).limit(100);
    if (error) return notice(error.message, true);
    $("expense-list").innerHTML = (data || []).map((x) => `
      <div class="list-card">
        <b>${escapeHTML(x.category || "Expense")}</b>
        <p>${escapeHTML(x.description || "")}</p>
        <p>${money(x.amount)}</p>
        <small>${escapeHTML(x.expense_date || "")}</small>
      </div>
    `).join("") || "No expenses recorded.";
  }

  $("expense-form").onsubmit = async (event) => {
    event.preventDefault();
    const { error } = await db.from("business_expenses").insert({
      category: $("e-category").value.trim(),
      description: $("e-description").value.trim(),
      amount: Number($("e-amount").value),
      expense_date: $("e-date").value,
      recorded_by: currentUser.id
    });
    if (error) return notice(error.message, true);
    notice("Expense added.");
    $("expense-form").reset();
    $("e-date").value = todayISO();
    load();
  };

  await load();
}

async function showSettings() {
  showPage("Business Settings", "<p>Loading settings...</p>");
  await loadBusinessSettings();
  const s = businessSettings || {};
  $("page-content").innerHTML = `
    <form id="settings-form">
      <label>Business Name<input id="set-name" value="${escapeHTML(s.business_name || "FIXWASH")}"></label>
      <label>Parent Brand<input id="set-parent" value="${escapeHTML(s.parent_brand || "FIXHUB")}"></label>
      <label>Phone<input id="set-phone" value="${escapeHTML(s.phone || "")}"></label>
      <label>Service Area<input id="set-area" value="${escapeHTML(s.service_area || "Moghbazar")}"></label>
      <label>Minimum Order (৳)<input id="set-minimum" type="number" min="0" value="${Number(s.minimum_order || 0)}"></label>
      <label>Standard Delivery Hours<input id="set-standard" type="number" min="1" value="${Number(s.standard_delivery_hours || 36)}"></label>
      <label>Priority Delivery Hours<input id="set-priority-hours" type="number" min="1" value="${Number(s.priority_delivery_hours || 24)}"></label>
      <label>Priority Charge (৳)<input id="set-priority-charge" type="number" min="0" value="${Number(s.priority_charge || 0)}"></label>
      <label>Delivery Charge (৳)<input id="set-delivery-charge" type="number" min="0" value="${Number(s.delivery_charge ?? 60)}"></label>
      <button class="primary" type="submit">Save Settings</button>
    </form>
  `;

  $("settings-form").onsubmit = async (event) => {
    event.preventDefault();
    const payload = {
      business_name: $("set-name").value.trim(),
      parent_brand: $("set-parent").value.trim(),
      phone: $("set-phone").value.trim(),
      service_area: $("set-area").value.trim(),
      minimum_order: Number($("set-minimum").value || 0),
      standard_delivery_hours: Number($("set-standard").value || 36),
      priority_delivery_hours: Number($("set-priority-hours").value || 24),
      priority_charge: Number($("set-priority-charge").value || 0),
      delivery_charge: Number($("set-delivery-charge").value || 0)
    };

    let result;
    if (s.id) {
      result = await db.from("business_settings").update(payload).eq("id", s.id);
    } else {
      result = await db.from("business_settings").insert(payload);
    }
    if (result.error) return notice(result.error.message, true);
    await loadBusinessSettings();
    notice("Business settings saved.");
  };
}

$("login-form").onsubmit = async (event) => {
  event.preventDefault();
  const submitButton = $("login-form").querySelector('button[type="submit"]');
  submitButton.disabled = true;
  loginMessage("Signing in...");

  try {
    const { data, error } = await db.auth.signInWithPassword({
      email: $("email").value.trim(),
      password: $("password").value
    });
    if (error) throw error;

    await loadProfile(data.user);
    await loadBusinessSettings();
    loginMessage("");
    showApp();
  } catch (error) {
    loginMessage(error.message || "Login failed.", true);
  } finally {
    submitButton.disabled = false;
  }
};

$("logout").onclick = async () => {
  await db.auth.signOut();
  currentUser = null;
  currentProfile = null;
  businessSettings = null;
  $("app-view").classList.add("hidden");
  $("login-view").classList.remove("hidden");
};

async function initialize() {
  try {
    const { data, error } = await db.auth.getSession();
    if (error) throw error;
    if (data.session) {
      await loadProfile(data.session.user);
      await loadBusinessSettings();
      showApp();
    }
  } catch (error) {
    await db.auth.signOut();
    loginMessage(error.message || "Could not restore your session.", true);
  }
}

initialize();
