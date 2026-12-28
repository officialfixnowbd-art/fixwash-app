
/* FIXWASH | FIXHUB - Complete Operations App
   Owner / Operator / Rider | Bangladesh Time
   FIXWASH PLUS Membership Management Added
*/
(() => {
  "use strict";

  const cfg = window.FIXWASH_CONFIG || {};
  if (!window.supabase || !cfg.SUPABASE_URL || !cfg.SUPABASE_PUBLISHABLE_KEY) {
    document.body.innerHTML = '<main style="padding:24px;background:#111;color:white"><h2>FIXWASH setup error</h2><p>Check config.js and Supabase CDN.</p></main>';
    return;
  }

  const db = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_PUBLISHABLE_KEY);
  const $ = id => document.getElementById(id);
  const TZ = "Asia/Dhaka";

  const state = {
    user: null,
    profile: null,
    page: "dashboard",
    customers: [],
    services: [],
    riders: [],
    orders: [],
    delivery: [],
    settings: null
  };

  const money = n => "৳" + Number(n || 0).toLocaleString("en-BD", {maximumFractionDigits: 2});
  const num = n => Number(n || 0);
  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
  const errText = e => e?.message || String(e || "Unknown error");
  const can = (...roles) => roles.includes(state.profile?.role);

  const slots = [
    {label: "Morning (10 AM - 12 PM)", hour: 10, text: "10:00 AM – 12:00 PM"},
    {label: "Afternoon (3 PM - 5 PM)", hour: 15, text: "3:00 PM – 5:00 PM"},
    {label: "Evening (7 PM - 9 PM)", hour: 19, text: "7:00 PM – 9:00 PM"}
  ];

  function dateOnly(v) {
    if (!v) return "—";
    const [y, m, d] = String(v).slice(0, 10).split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d, 6)).toLocaleDateString("en-GB", {
      timeZone: TZ, day: "2-digit", month: "short", year: "numeric"
    });
  }

  function dateTime(v) {
    if (!v) return "—";
    return new Date(v).toLocaleString("en-GB", {
      timeZone: TZ, day: "2-digit", month: "short", year: "numeric",
      hour: "numeric", minute: "2-digit", hour12: true
    }) + " (BDT)";
  }

  function today() {
    const p = new Intl.DateTimeFormat("en-CA", {
      timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit"
    }).format(new Date());
    return p;
  }

  function slotText(s) {
    return slots.find(x => x.label === s)?.text || s || "Not set";
  }

  function calcSchedule(label, type) {
    const slot = slots.find(x => x.label === label);
    if (!slot) return null;

    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
    }).formatToParts(new Date());

    const p = {};
    parts.forEach(x => { if (x.type !== "literal") p[x.type] = x.value; });

    const now = new Date(Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second));
    let pickup = new Date(Date.UTC(+p.year, +p.month - 1, +p.day, slot.hour));

    if (pickup <= now) pickup.setUTCDate(pickup.getUTCDate() + 1);

    const due = new Date(pickup.getTime() + (type === "priority" ? 24 : 36) * 3600000);

    for (let day = 0; day < 6; day++) {
      const d = new Date(due);
      d.setUTCDate(d.getUTCDate() + day);

      for (const s of slots) {
        const candidate = new Date(Date.UTC(
          d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), s.hour
        ));

        if (candidate >= due) {
          return {
            pickup_date: pickup.toISOString().slice(0, 10),
            expected_delivery_date: candidate.toISOString().slice(0, 10),
            expected_delivery_schedule: s.label
          };
        }
      }
    }
    return null;
  }

  function notice(msg, type = "success") {
    const loginError = $("login-error");

    if ($("login-view") && !$("login-view").classList.contains("hidden") && loginError) {
      loginError.textContent = msg;
      loginError.style.display = "block";
      return;
    }

    const el = $("notice");
    if (!el) return;

    el.textContent = msg;
    el.className = "notice " + (type === "error" ? "error" : "success");
    el.classList.remove("hidden");
    window.scrollTo({top: 0, behavior: "smooth"});
  }

  function clearNotice() {
    const n = $("notice");
    if (n) {
      n.textContent = "";
      n.className = "notice hidden";
    }

    const e = $("login-error");
    if (e) {
      e.textContent = "";
      e.style.display = "none";
    }
  }

  function fail(where, e) {
    console.error(where, e);
    notice(where + ": " + errText(e), "error");
  }

  function page(title, html) {
    state.page = title.toLowerCase().replace(/\s+/g, "-");
    $("page-title").textContent = title;
    $("page-content").innerHTML = html;
    clearNotice();
    buildNav();
  }

  const field = (label, html) => `<label class="field">${label}${html}</label>`;
  const inp = (id, type = "text", placeholder = "", value = "") =>
    `<input id="${id}" type="${type}" placeholder="${esc(placeholder)}" value="${esc(value)}">`;
  const pill = s => `<span class="pill">${esc(String(s || "pending").replaceAll("_", " "))}</span>`;
  const btn = (label, action, id, cls = "ghost") =>
    `<button type="button" class="${cls}" data-action="${action}" data-id="${esc(id)}">${label}</button>`;
  const optionList = (rows, key, label) =>
    rows.map(r => `<option value="${esc(r[key])}">${esc(r[label])}</option>`).join("");

  async function loadProfile(user) {
    const {data, error} = await db.from("profiles").select("*").eq("id", user.id).maybeSingle();
    if (error) throw error;
    if (!data) throw new Error("No staff profile found.");
    if (data.active === false) throw new Error("Staff account is inactive.");
    state.profile = data;
  }

  function showLogin() {
    $("login-view").classList.remove("hidden");
    $("app-view").classList.add("hidden");
  }

  function showApp() {
    $("login-view").classList.add("hidden");
    $("app-view").classList.remove("hidden");
    $("user-name").textContent = state.profile?.full_name || state.user?.email || "User";
    $("user-role").textContent = state.profile?.role || "staff";
    $("today").textContent = dateOnly(today());
    buildNav();
    openPage("dashboard");
  }

  function buildNav() {
    const role = state.profile?.role;

    const items = [
      ["dashboard", "Dashboard", ["owner", "operator", "rider"]],
      ["customers", "Customers", ["owner", "operator"]],
      ["orders", "Orders", ["owner", "operator"]],
      ["delivery", "Delivery Tasks", ["owner", "operator", "rider"]],
      ["activity", "Activity Log", ["owner", "operator", "rider"]],
      ["services", "Services & Prices", ["owner"]],
      ["payments", "Payments", ["owner"]],
      ["memberships", "FIXWASH PLUS", ["owner"]],
      ["expenses", "Expenses", ["owner"]],
      ["settings", "Business Settings", ["owner"]]
    ];

    $("nav").innerHTML = items
      .filter(x => x[2].includes(role))
      .map(x => `<button type="button" class="nav-link ${state.page === x[0] ? "active" : ""}" data-page="${x[0]}">${x[1]}</button>`)
      .join("");
  }

  async function openPage(p) {
    clearNotice();

    try {
      if (p === "dashboard") return await dashboard();
      if (p === "customers") return await customersPage();
      if (p === "orders") return await ordersPage();
      if (p === "delivery") return await deliveryPage();
      if (p === "activity") return await activityPage();
      if (p === "services" && can("owner")) return await servicesPage();
      if (p === "payments" && can("owner")) return await paymentsPage();
      if (p === "memberships" && can("owner")) return await membershipsPage();
      if (p === "expenses" && can("owner")) return await expensesPage();
      if (p === "settings" && can("owner")) return await settingsPage();
      return dashboard();
    } catch (e) {
      fail("Could not load " + p, e);
    }
  }

  async function getCustomers() {
    const {data, error} = await db.from("customers").select("*").order("created_at", {ascending: false});
    if (error) throw error;
    state.customers = data || [];
    return state.customers;
  }

  async function getServices() {
    const {data, error} = await db.from("services").select("*").order("item_name");
    if (error) throw error;
    state.services = data || [];
    return state.services;
  }

  async function getRiders() {
    const {data, error} = await db.from("profiles").select("id,full_name,phone")
      .eq("role", "rider").eq("active", true).order("full_name");
    if (error) throw error;
    state.riders = data || [];
    return state.riders;
  }

  async function getDeliveries() {
    const {data, error} = await db.from("delivery").select("*").order("assigned_at", {ascending: false});
    if (error) throw error;
    state.delivery = data || [];
    return state.delivery;
  }

  async function getOrders() {
    const {data, error} = await db.from("orders").select("*").order("created_at", {ascending: false});
    if (error) throw error;
    state.orders = data || [];
    return state.orders;
  }

  async function dashboard() {
    if (can("rider") && !can("owner", "operator")) {
      const ds = await getDeliveries();
      const mine = ds.filter(d => d.pickup_rider_id === state.user.id || d.delivery_rider_id === state.user.id);
      const pickups = mine.filter(d => d.pickup_rider_id === state.user.id && !d.pickup_received_at).length;
      const drops = mine.filter(d => d.delivery_rider_id === state.user.id && !d.delivered_at).length;

      page("Rider Dashboard", `
        <div class="stat-grid">
          <article class="stat-card"><small>My Tasks</small><h2>${mine.length}</h2></article>
          <article class="stat-card"><small>Pending Pickups</small><h2>${pickups}</h2></article>
          <article class="stat-card"><small>Pending Deliveries</small><h2>${drops}</h2></article>
        </div>
        <section class="panel"><h2>My Work</h2><button class="primary" data-page="delivery">Open My Tasks</button></section>
      `);
      return;
    }

    const [orders, customers, deliveries] = await Promise.all([
      getOrders(), getCustomers(), getDeliveries()
    ]);

    if (can("operator") && !can("owner")) {
      const waiting = deliveries.filter(d => d.pickup_received_at && !d.operator_received_at).length;
      const processing = orders.filter(o => ["processing", "in_progress"].includes(o.order_status)).length;
      const ready = orders.filter(o => o.order_status === "ready").length;

      page("Operator Dashboard", `
        <div class="stat-grid">
          <article class="stat-card"><small>Total Orders</small><h2>${orders.length}</h2></article>
          <article class="stat-card"><small>Handover Waiting</small><h2>${waiting}</h2></article>
          <article class="stat-card"><small>Processing</small><h2>${processing}</h2></article>
          <article class="stat-card"><small>Ready</small><h2>${ready}</h2></article>
        </div>
        <section class="panel"><h2>Operations</h2>
          <div class="actions">
            <button class="primary" data-page="orders">Create Order</button>
            <button class="ghost" data-page="delivery">Manage Tasks</button>
            <button class="ghost" data-page="activity">Activity Log</button>
          </div>
        </section>
      `);
      return;
    }

    const revenue = orders.reduce((a, o) => a + num(o.paid_amount), 0);
    const due = orders.reduce((a, o) => a + num(o.due_amount), 0);
    const {data: ex, error} = await db.from("business_expenses").select("amount");
    if (error) throw error;

    page("Owner Dashboard", `
      <div class="stat-grid">
        <article class="stat-card"><small>Total Orders</small><h2>${orders.length}</h2></article>
        <article class="stat-card"><small>Customers</small><h2>${customers.length}</h2></article>
        <article class="stat-card"><small>Collected</small><h2>${money(revenue)}</h2></article>
        <article class="stat-card"><small>Outstanding Due</small><h2>${money(due)}</h2></article>
        <article class="stat-card"><small>Recorded Expenses</small><h2>${money((ex || []).reduce((a, x) => a + num(x.amount), 0))}</h2></article>
        <article class="stat-card"><small>Delivery Tasks</small><h2>${deliveries.length}</h2></article>
      </div>
      <section class="panel"><h2>Quick Actions</h2>
        <div class="actions">
          <button class="primary" data-page="orders">Create Order</button>
          <button class="ghost" data-page="delivery">Operations</button>
          <button class="ghost" data-page="activity">Activity Log</button>
          <button class="ghost" data-page="memberships">FIXWASH PLUS</button>
        </div>
      </section>
    `);
  }

  async function customersPage() {
    const rows = await getCustomers();

    page("Customers", `
      <section class="panel">
        <h2>Add Customer</h2>
        <form id="customer-form" class="form-grid">
          ${field("Full name", inp("c-name", "text", "Customer name"))}
          ${field("Phone", inp("c-phone", "tel", "01XXXXXXXXX"))}
          ${field("Address", inp("c-address", "text", "Area / full address"))}
          ${field("Notes", inp("c-notes", "text", "Optional"))}
          <button class="primary" type="submit">Save Customer</button>
        </form>
      </section>
      <section class="panel">
        <h2>Customer List (${rows.length})</h2>
        ${field("Search", inp("c-search", "search", "Name or phone"))}
        <div id="c-list">${customerRows(rows)}</div>
      </section>
    `);

    $("customer-form").addEventListener("submit", saveCustomer);
    $("c-search").addEventListener("input", e => {
      $("c-list").innerHTML = customerRows(rows.filter(x =>
        (x.full_name + " " + x.phone).toLowerCase().includes(e.target.value.toLowerCase())
      ));
    });
  }

  function customerRows(rows) {
    return rows.map(c => `
      <div class="list-card">
        <div>
          <b>${esc(c.full_name)}</b>
          <small>${esc(c.phone || "")} · ${esc(c.customer_code || "")}</small>
          <small>${esc(c.address || "")}</small>
        </div>
        ${btn("History", "customer-history", c.id)}
      </div>
    `).join("") || "<p>No customers found.</p>";
  }

  async function saveCustomer(e) {
    e.preventDefault();

    const p = {
      full_name: $("c-name").value.trim(),
      phone: $("c-phone").value.trim(),
      address: $("c-address").value.trim(),
      notes: $("c-notes").value.trim() || null,
      is_guest: false
    };

    if (!p.full_name || !p.phone) return notice("Name and phone are required.", "error");

    const {error} = await db.from("customers").insert(p);
    if (error) return fail("Could not save customer", error);

    notice("Customer saved.");
    customersPage();
  }

  async function customerHistory(id) {
    const c = state.customers.find(x => String(x.id) === String(id)) ||
      (await getCustomers()).find(x => String(x.id) === String(id));

    const {data, error} = await db.from("orders").select("*")
      .eq("customer_id", id).order("order_date", {ascending: false});

    if (error) return fail("Could not load history", error);

    page("Customer History", `
      <section class="panel">
        <h2>${esc(c?.full_name || "Customer")}</h2>
        <p>${esc(c?.phone || "")}</p>
        ${(data || []).map(o => `
          <div class="list-card">
            <b>${esc(o.order_code || "Order #" + o.id)}</b>
            <span>${money(o.total_amount)} · ${pill(o.order_status)}</span>
            ${btn("Details", "order-details", o.id)}
          </div>
        `).join("") || "<p>No order history.</p>"}
      </section>
    `);
  }

  async function ordersPage() {
    const [cs, ss, rs, os] = await Promise.all([
      getCustomers(), getServices(), getRiders(), getOrders()
    ]);

    page("Orders", `
      <section class="panel">
        <h2>Create Order</h2>
        <form id="order-form" class="form-grid">
          <h3>Customer Details</h3>
          ${field("Existing customer (optional)", `
            <select id="o-customer">
              <option value="">New customer / choose existing</option>
              ${optionList(cs, "id", "full_name")}
            </select>
          `)}
          ${field("Customer name", inp("o-name", "text", "Full name"))}
          ${field("Phone", inp("o-phone", "tel", "01XXXXXXXXX"))}
          ${field("Address", inp("o-address", "text", "Address"))}

          <h3>Garments</h3>
          <div id="garment-rows"></div>
          <button type="button" class="ghost" id="add-garment">+ Add another garment</button>

          ${field("Pickup schedule", `
            <select id="o-pickup" required>
              <option value="">Choose slot</option>
              ${slots.map(s => `<option value="${s.label}">${s.text}</option>`).join("")}
            </select>
          `)}
          ${field("Delivery type", `
            <select id="o-type">
              <option value="standard">Standard (36 hours)</option>
              <option value="priority">Priority (24 hours)</option>
            </select>
          `)}
          ${field("Pickup rider", `
            <select id="o-pickup-rider">
              <option value="">Assign later</option>
              ${optionList(rs, "id", "full_name")}
            </select>
          `)}
          ${field("Delivery charge (৳)", inp("o-charge", "number", "0", "0"))}
          ${field("Notes", inp("o-notes", "text", "Optional"))}

          <div id="schedule-preview" class="muted">Select pickup slot.</div>
          <div id="order-total"><b>Total: ৳0</b></div>
          <button class="primary" type="submit">Create Order</button>
        </form>
      </section>

      <section class="panel">
        <h2>Orders (${os.length})</h2>
        ${os.map(o => `
          <div class="list-card">
            <div>
              <b>${esc(o.order_code || "Order #" + o.id)}</b>
              <small>${money(o.total_amount)} · ${esc(o.order_status || "pending")}</small>
              <small>Pickup ${dateOnly(o.pickup_date)} · ${esc(o.pickup_schedule || "")}</small>
            </div>
            ${btn("Details", "order-details", o.id)}
          </div>
        `).join("") || "<p>No orders yet.</p>"}
      </section>
    `);

    addGarmentRow();
    $("add-garment").addEventListener("click", addGarmentRow);

    $("o-customer").addEventListener("change", () => {
      const c = cs.find(x => String(x.id) === $("o-customer").value);
      if (c) {
        $("o-name").value = c.full_name || "";
        $("o-phone").value = c.phone || "";
        $("o-address").value = c.address || "";
      }
    });

    const preview = () => {
      const x = calcSchedule($("o-pickup").value, $("o-type").value);
      $("schedule-preview").textContent = x
        ? `Expected pickup ${dateOnly(x.pickup_date)} · ${slotText($("o-pickup").value)} | Expected delivery ${dateOnly(x.expected_delivery_date)} · ${slotText(x.expected_delivery_schedule)} (BDT)`
        : "Select pickup slot.";
    };

    $("o-pickup").addEventListener("change", preview);
    $("o-type").addEventListener("change", preview);
    $("order-form").addEventListener("submit", createOrder);
  }

  function addGarmentRow() {
    const row = document.createElement("div");
    row.className = "garment-row form-grid";

    row.innerHTML = `
      <label class="field">Garment
        <select class="g-service">
          <option value="">Select</option>
          ${optionList(state.services.filter(s => s.active), "id", "item_name")}
        </select>
      </label>
      <label class="field">Quantity
        <input class="g-qty" type="number" min="1" value="1">
      </label>
      <button type="button" class="ghost remove-garment">Remove</button>
    `;

    $("garment-rows").appendChild(row);
    row.querySelector(".g-service").addEventListener("change", updateTotal);
    row.querySelector(".g-qty").addEventListener("input", updateTotal);

    row.querySelector(".remove-garment").addEventListener("click", () => {
      if (document.querySelectorAll(".garment-row").length > 1) row.remove();
      updateTotal();
    });

    updateTotal();
  }

  function updateTotal() {
    let total = 0;

    document.querySelectorAll(".garment-row").forEach(r => {
      const s = state.services.find(x => String(x.id) === r.querySelector(".g-service").value);
      const q = Math.max(1, num(r.querySelector(".g-qty").value));
      total += num(s?.price) * q;
    });

    const el = $("order-total");
    if (el) el.innerHTML = `<b>Garment subtotal: ${money(total)}</b>`;
  }

  async function createOrder(e) {
    e.preventDefault();

    let customerId = $("o-customer").value;
    const name = $("o-name").value.trim();
    const phone = $("o-phone").value.trim();
    const address = $("o-address").value.trim();

    if (!customerId) {
      if (!name || !phone) return notice("Enter customer name and phone.", "error");

      const {data: customer, error} = await db.from("customers").insert({
        full_name: name, phone, address, is_guest: false
      }).select("*").single();

      if (error) return fail("Could not create customer", error);
      customerId = customer.id;
    }

    const items = [];
    let subtotal = 0;
    let garmentCount = 0;

    document.querySelectorAll(".garment-row").forEach(r => {
      const s = state.services.find(x => String(x.id) === r.querySelector(".g-service").value);
      const q = Math.max(1, parseInt(r.querySelector(".g-qty").value || "1", 10));

      if (s) {
        items.push({
          garment_name: s.item_name,
          service_id: s.id,
          quantity: q,
          unit_price: num(s.price)
        });
        subtotal += num(s.price) * q;
        garmentCount += q;
      }
    });

    if (!items.length) return notice("Add at least one valid garment.", "error");

    const pickup = $("o-pickup").value;
    const type = $("o-type").value;
    const schedule = calcSchedule(pickup, type);

    if (!schedule) return notice("Choose a pickup schedule.", "error");

    const charge = num($("o-charge").value);
    const total = subtotal + charge;

    const payload = {
      customer_id: customerId,
      order_date: new Date().toISOString(),
      subtotal,
      total_amount: total,
      paid_amount: 0,
      due_amount: total,
      payment_status: "unpaid",
      order_status: "pending",
      delivery_status: "pending",
      delivery_type: type,
      delivery_charge: charge,
      pickup_schedule: pickup,
      pickup_date: schedule.pickup_date,
      expected_delivery_date: schedule.expected_delivery_date,
      expected_delivery_schedule: schedule.expected_delivery_schedule,
      garment_count: garmentCount,
      notes: $("o-notes").value.trim() || null,
      created_by: state.user.id
    };

    const {data: order, error} = await db.from("orders").insert(payload).select("*").single();
    if (error) return fail("Could not create order", error);

    const itemRows = items.map(x => ({...x, order_id: order.id}));
    const ir = await db.from("order_items").insert(itemRows);

    if (ir.error) return fail("Order created but garments could not be saved", ir.error);

    const pickupRider = $("o-pickup-rider").value || null;

    const dr = await db.from("delivery").insert({
      order_id: order.id,
      rider_id: pickupRider,
      pickup_rider_id: pickupRider,
      delivery_rider_id: null,
      pickup_status: pickupRider ? "assigned" : "pending",
      delivery_status: "pending",
      settlement_status: "pending",
      customer_delivery_charge: charge,
      rider_share: 0,
      fixwash_share: 0
    }).select("*").single();

    if (dr.error) return fail("Order and garments saved, but delivery task could not be created", dr.error);

    await logActivity(order.id, "order_created", "", "pending", garmentCount, "Order created");

    if (pickupRider) {
      await logActivity(order.id, "pickup_rider_assigned", "", "assigned", garmentCount, "Pickup rider assigned");
    }

    notice("Order created successfully.");
    ordersPage();
  }

  async function getDeliveryFor(orderId) {
    let {data, error} = await db.from("delivery").select("*").eq("order_id", orderId).maybeSingle();
    if (error) throw error;

    if (!data) {
      const r = await db.from("delivery").insert({
        order_id: orderId,
        pickup_status: "pending",
        delivery_status: "pending",
        settlement_status: "pending"
      }).select("*").single();

      if (r.error) throw r.error;
      data = r.data;
    }

    return data;
  }

  async function logActivity(orderId, type, from, to, count, note) {
    const p = {
      order_id: orderId,
      actor_id: state.user.id,
      actor_name: state.profile.full_name || state.user.email,
      actor_role: state.profile.role,
      activity_type: type,
      from_status: from || null,
      to_status: to || null,
      garment_count: count ?? null,
      note: note || null
    };

    const {error} = await db.from("order_activity").insert(p);
    if (error) console.warn("Activity log failed", error);
  }

  async function orderDetails(id) {
    const {data: o, error} = await db.from("orders").select("*").eq("id", id).single();
    if (error) return fail("Could not load order", error);

    const [{data: items, error: ie}, {data: c, error: ce}, {data: acts, error: ae}] = await Promise.all([
      db.from("order_items").select("*").eq("order_id", id),
      db.from("customers").select("*").eq("id", o.customer_id).maybeSingle(),
      db.from("order_activity").select("*").eq("order_id", id).order("created_at", {ascending: false})
    ]);

    if (ie || ce || ae) return fail("Could not load order details", ie || ce || ae);

    page("Order Details", `
      <section class="panel">
        <h2>${esc(o.order_code || "Order #" + o.id)}</h2>
        <p><b>Customer:</b> ${esc(c?.full_name || "")} · ${esc(c?.phone || "")}</p>
        <p><b>Address:</b> ${esc(c?.address || "")}</p>
        <p><b>Pickup:</b> ${dateOnly(o.pickup_date)} · ${esc(slotText(o.pickup_schedule))}</p>
        <p><b>Expected delivery:</b> ${dateOnly(o.expected_delivery_date)} · ${esc(slotText(o.expected_delivery_schedule))}</p>
        <h3>Garments</h3>
        ${(items || []).map(x => `
          <div class="list-card">
            <b>${esc(x.garment_name)}</b>
            <span>${x.quantity} × ${money(x.unit_price)} = ${money(x.line_total)}</span>
          </div>
        `).join("")}
        <hr>
        <p>Total ${money(o.total_amount)} · Paid ${money(o.paid_amount)} · Due ${money(o.due_amount)}</p>
        ${o.membership_id ? `<p>FIXWASH PLUS: ${esc(o.membership_id)} · Discount ${money(o.discount_amount)} · Free delivery ${o.membership_delivery_free ? "Yes" : "No"}</p>` : ""}
        <p>Order ${pill(o.order_status)} Payment ${pill(o.payment_status)} Delivery ${pill(o.delivery_status)}</p>
        ${can("owner") ? btn("Receive Payment", "payment-for-order", o.id, "primary") : ""}
        <button class="ghost" data-page="orders">Back</button>
      </section>

      <section class="panel">
        <h3>Activity History</h3>
        ${(acts || []).map(a => `
          <div class="list-card">
            <div>
              <b>${esc(a.activity_type.replaceAll("_", " "))}</b>
              <small>${esc(a.actor_name || "Staff")} (${esc(a.actor_role || "")}) · ${dateTime(a.created_at)}</small>
              <small>${esc(a.note || "")} ${a.garment_count ? "· Garments: " + a.garment_count : ""}</small>
            </div>
          </div>
        `).join("") || "<p>No activity yet.</p>"}
      </section>
    `);
  }

  async function deliveryPage() {
    const [ds, os, cs, rs] = await Promise.all([
      getDeliveries(), getOrders(), getCustomers(), getRiders()
    ]);

    let rows = ds;

    if (can("rider") && !can("owner", "operator")) {
      rows = ds.filter(d => d.pickup_rider_id === state.user.id || d.delivery_rider_id === state.user.id);
    }

    const html = rows.map(d => {
      const o = os.find(x => String(x.id) === String(d.order_id));
      if (!o) return "";

      const c = cs.find(x => String(x.id) === String(o.customer_id));

      return `
        <article class="list-card">
          <div>
            <b>${esc(o.order_code || "Order #" + o.id)}</b>
            <small>${esc(c?.full_name || "Customer")} · ${esc(c?.phone || "")}</small>
            <small>Pickup ${dateOnly(o.pickup_date)} · ${esc(slotText(o.pickup_schedule))}</small>
            <small>Pickup Rider: ${esc(rs.find(r => r.id === d.pickup_rider_id)?.full_name || "Unassigned")}</small>
            <small>Delivery Rider: ${esc(rs.find(r => r.id === d.delivery_rider_id)?.full_name || "Unassigned")}</small>
            <small>Pickup ${pill(d.pickup_status)} · Delivery ${pill(d.delivery_status)}</small>
          </div>
          ${btn("Workflow", "workflow", o.id)}
        </article>
      `;
    }).join("");

    page(
      can("rider") && !can("owner", "operator") ? "My Tasks" : "Pickup & Delivery",
      `<section class="panel"><h2>Delivery Tasks</h2>${html || "<p>No assigned tasks.</p>"}</section>`
    );
  }

  async function workflow(id) {
    const o = state.orders.find(x => String(x.id) === String(id)) ||
      (await getOrders()).find(x => String(x.id) === String(id));

    const d = await getDeliveryFor(id);
    const rs = await getRiders();

    const isRider = can("rider") && !can("owner", "operator");
    const pickupMine = d.pickup_rider_id === state.user.id;
    const deliveryMine = d.delivery_rider_id === state.user.id;

    const controls = [];

    if (can("owner", "operator")) {
      controls.push(`
        <label class="field">Pickup rider
          <select id="wf-pickup">
            <option value="">Unassigned</option>
            ${rs.map(r => `<option value="${r.id}" ${r.id === d.pickup_rider_id ? "selected" : ""}>${esc(r.full_name)}</option>`).join("")}
          </select>
        </label>
        ${btn("Save Pickup Rider", "assign-pickup", id)}
      `);

      if (o.order_status === "ready" || d.ready_at) {
        controls.push(`
          <label class="field">Delivery rider
            <select id="wf-delivery">
              <option value="">Unassigned</option>
              ${rs.map(r => `<option value="${r.id}" ${r.id === d.delivery_rider_id ? "selected" : ""}>${esc(r.full_name)}</option>`).join("")}
            </select>
          </label>
          ${btn("Assign Delivery Rider", "assign-delivery", id)}
        `);
      }
    }

    if (isRider && pickupMine && !d.pickup_received_at)
      controls.push(btn("Confirm clothes received from customer", "pickup-received", id, "primary"));

    if (isRider && pickupMine && d.pickup_received_at && !d.operator_received_at)
      controls.push(btn("Hand over clothes to operator", "rider-handover", id, "primary"));

    if (can("owner", "operator") && d.pickup_received_at && !d.operator_received_at)
      controls.push(btn("Confirm received from rider", "operator-received", id, "primary"));

    if (can("owner", "operator") && d.operator_received_at && !d.processing_started_at)
      controls.push(btn("Start Processing", "start-processing", id, "primary"));

    if (can("owner", "operator") && d.processing_started_at && !d.ready_at)
      controls.push(btn("Mark Ready", "mark-ready", id, "primary"));

    if (isRider && deliveryMine && d.ready_at && !d.delivery_received_at)
      controls.push(btn("Confirm received from operator", "delivery-received", id, "primary"));

    if (isRider && deliveryMine && d.delivery_received_at && !d.delivered_at)
      controls.push(btn("Mark Delivered to Customer", "mark-delivered", id, "primary"));

    if (can("owner") && d.delivered_at && num(o.due_amount) === 0 && o.order_status !== "completed")
      controls.push(btn("Finalize Order Complete", "finalize-order", id, "primary"));

    page("Order Workflow", `
      <section class="panel">
        <h2>${esc(o.order_code || "Order #" + id)}</h2>
        <p>Order status ${pill(o.order_status)}</p>
        <p>Pickup received ${dateTime(d.pickup_received_at)}</p>
        <p>Operator received ${dateTime(d.operator_received_at)}</p>
        <p>Processing started ${dateTime(d.processing_started_at)}</p>
        <p>Ready ${dateTime(d.ready_at)}</p>
        <p>Delivery received ${dateTime(d.delivery_received_at)}</p>
        <p>Delivered ${dateTime(d.delivered_at)}</p>
        ${field("Garment count", inp("wf-count", "number", "Count", o.garment_count || 1))}
        ${field("Note", inp("wf-note", "text", "Optional handover note"))}
        <div class="actions">${controls.join("")}</div>
        <button class="ghost" data-page="delivery">Back to Tasks</button>
      </section>
    `);
  }

  async function workflowAction(action, id) {
    const d = await getDeliveryFor(id);
    const o = state.orders.find(x => String(x.id) === String(id)) ||
      (await getOrders()).find(x => String(x.id) === String(id));

    const count = Math.max(0, parseInt($("wf-count")?.value || o.garment_count || 0, 10));
    const note = $("wf-note")?.value.trim() || "";

    let du = {};
    let ou = {};
    let activity = "";
    let from = "";
    let to = "";

    if (action === "assign-pickup") {
      if (!can("owner", "operator")) return;
      const rider = $("wf-pickup").value || null;
      du = {
        pickup_rider_id: rider,
        rider_id: rider,
        pickup_status: rider ? "assigned" : "pending",
        pickup_assigned_at: new Date().toISOString()
      };
      activity = "pickup_rider_assigned";
      to = rider ? "assigned" : "pending";

    } else if (action === "assign-delivery") {
      if (!can("owner", "operator")) return;
      const rider = $("wf-delivery").value || null;
      du = {
        delivery_rider_id: rider,
        delivery_assigned_at: new Date().toISOString()
      };
      activity = "delivery_rider_assigned";
      to = rider ? "assigned" : "pending";

    } else if (action === "pickup-received") {
      if (!can("rider") || d.pickup_rider_id !== state.user.id || d.pickup_received_at) return;
      du = {
        pickup_received_at: new Date().toISOString(),
        pickup_status: "received",
        pickup_garment_count: count
      };
      activity = "pickup_received_from_customer";
      to = "received";

    } else if (action === "rider-handover") {
      if (!can("rider") || d.pickup_rider_id !== state.user.id || !d.pickup_received_at || d.operator_received_at) return;
      du = {pickup_status: "handed_to_operator"};
      activity = "rider_handed_to_operator";
      to = "handed_to_operator";

    } else if (action === "operator-received") {
      if (!can("owner", "operator") || !d.pickup_received_at || d.operator_received_at) return;
      du = {
        operator_received_at: new Date().toISOString(),
        operator_garment_count: count,
        pickup_status: "operator_received"
      };
      activity = "operator_confirmed_receipt";
      to = "operator_received";

    } else if (action === "start-processing") {
      if (!can("owner", "operator") || !d.operator_received_at || d.processing_started_at) return;
      du = {processing_started_at: new Date().toISOString()};
      ou = {order_status: "processing"};
      activity = "processing_started";
      from = o.order_status;
      to = "processing";

    } else if (action === "mark-ready") {
      if (!can("owner", "operator") || !d.processing_started_at || d.ready_at) return;
      du = {ready_at: new Date().toISOString()};
      ou = {order_status: "ready"};
      activity = "processing_completed_ready";
      from = o.order_status;
      to = "ready";

    } else if (action === "delivery-received") {
      if (!can("rider") || d.delivery_rider_id !== state.user.id || !d.ready_at || d.delivery_received_at) return;
      du = {
        delivery_received_at: new Date().toISOString(),
        delivery_garment_count: count,
        delivery_status: "received_from_operator"
      };
      activity = "delivery_rider_received_from_operator";
      to = "received_from_operator";

    } else if (action === "mark-delivered") {
      if (!can("rider") || d.delivery_rider_id !== state.user.id || !d.delivery_received_at || d.delivered_at) return;
      du = {
        delivered_at: new Date().toISOString(),
        delivery_status: "delivered",
        completed_at: new Date().toISOString()
      };
      ou = {delivery_status: "delivered"};
      activity = "delivered_to_customer";
      to = "delivered";

    } else if (action === "finalize-order") {
      if (!can("owner") || !d.delivered_at || num(o.due_amount) > 0)
        return notice("Delivery must be complete and due must be zero.", "error");
      ou = {order_status: "completed", delivery_status: "completed"};
      du = {delivery_status: "completed"};
      activity = "order_finalized";
      from = o.order_status;
      to = "completed";
    } else {
      return;
    }

    if (Object.keys(du).length) {
      const {error} = await db.from("delivery").update(du).eq("id", d.id);
      if (error) return fail("Could not update delivery workflow", error);
    }

    if (Object.keys(ou).length) {
      const {error} = await db.from("orders").update(ou).eq("id", id);
      if (error) return fail("Could not update order", error);
    }

    await logActivity(id, activity, from, to, count, note);
    notice("Workflow updated.");
    workflow(id);
  }

  async function activityPage() {
    const {data, error} = await db.from("order_activity")
      .select("*").order("created_at", {ascending: false}).limit(150);

    if (error) throw error;

    page("Activity Log", `
      <section class="panel">
        <h2>Latest Business Updates</h2>
        ${(data || []).map(a => `
          <div class="list-card">
            <div>
              <b>${esc(a.activity_type.replaceAll("_", " "))}</b>
              <small>${esc(a.actor_name || "Staff")} · ${esc(a.actor_role || "")} · ${dateTime(a.created_at)}</small>
              <small>Order #${esc(a.order_id)} · ${esc(a.note || "")} ${a.garment_count ? "· Garments " + a.garment_count : ""}</small>
            </div>
            ${btn("Order", "order-details", a.order_id)}
          </div>
        `).join("") || "<p>No activity recorded.</p>"}
      </section>
    `);
  }

  async function servicesPage() {
    const rows = await getServices();

    page("Services & Prices", `
      <section class="panel">
        <h2>Add Garment</h2>
        <form id="service-form" class="form-grid">
          ${field("Name", inp("s-name", "text", "Shirt"))}
          ${field("Price", inp("s-price", "number", "0"))}
          <button class="primary" type="submit">Add Service</button>
        </form>
      </section>
      <section class="panel">
        <h2>Price List</h2>
        ${rows.map(s => `
          <div class="list-card">
            <b>${esc(s.item_name)} · ${money(s.price)}</b>
            ${btn(s.active ? "Deactivate" : "Activate", "toggle-service", s.id)}
          </div>
        `).join("")}
      </section>
    `);

    $("service-form").addEventListener("submit", async e => {
      e.preventDefault();
      const name = $("s-name").value.trim();
      const price = num($("s-price").value);
      if (!name || price < 0) return notice("Enter valid service and price.", "error");

      const {error} = await db.from("services").insert({item_name: name, price, active: true});
      if (error) return fail("Could not add service", error);
      servicesPage();
    });
  }

  async function toggleService(id) {
    const s = state.services.find(x => String(x.id) === String(id));
    if (!s) return;

    const {error} = await db.from("services").update({active: !s.active}).eq("id", id);
    if (error) return fail("Could not update service", error);

    servicesPage();
  }

  async function paymentsPage() {
    const [os, cs] = await Promise.all([getOrders(), getCustomers()]);

    page("Payments", `
      <section class="panel">
        <h2>Receive Payment</h2>
        <form id="payment-form" class="form-grid">
          ${field("Order", `
            <select id="p-order">
              <option value="">Select order</option>
              ${os.filter(o => num(o.due_amount) > 0).map(o => `
                <option value="${o.id}">
                  ${esc(o.order_code || "Order #" + o.id)} ·
                  ${esc(cs.find(c => String(c.id) === String(o.customer_id))?.full_name || "")} ·
                  Due ${money(o.due_amount)}
                </option>
              `).join("")}
            </select>
          `)}
          ${field("Amount", inp("p-amount", "number", "Amount"))}
          ${field("Method", `
            <select id="p-method">
              <option value="cash">Cash</option>
              <option value="bkash">bKash</option>
              <option value="nagad">Nagad</option>
              <option value="bank">Bank</option>
            </select>
          `)}
          <button class="primary" type="submit">Save Payment</button>
        </form>
      </section>
      <section class="panel">
        <h2>Payment Summary</h2>
        ${os.map(o => `
          <div class="list-card">
            <b>${esc(o.order_code || "Order #" + o.id)}</b>
            <span>Paid ${money(o.paid_amount)} · Due ${money(o.due_amount)}</span>
          </div>
        `).join("")}
      </section>
    `);

    $("payment-form").addEventListener("submit", async e => {
      e.preventDefault();

      const id = $("p-order").value;
      const amount = num($("p-amount").value);

      if (!id || amount <= 0) return notice("Select order and amount.", "error");

      const o = os.find(x => String(x.id) === id);
      if (amount > num(o.due_amount)) return notice("Amount exceeds due.", "error");

      const paid = num(o.paid_amount) + amount;
      const due = num(o.total_amount) - paid;

      const u = await db.from("orders").update({
        paid_amount: paid,
        due_amount: due,
        payment_status: due === 0 ? "paid" : "partial"
      }).eq("id", id);

      if (u.error) return fail("Payment update failed", u.error);

      const p = await db.from("payments").insert({
        order_id: id,
        amount,
        payment_method: $("p-method").value,
        payment_date: new Date().toISOString()
      });

      if (p.error) return fail("Payment updated but history insert failed", p.error);

      await logActivity(id, "payment_received", "", due === 0 ? "paid" : "partial", null, `${money(amount)} received`);
      notice("Payment saved.");
      paymentsPage();
    });
  }

  /* FIXWASH PLUS MEMBERSHIP MANAGEMENT */

  async function membershipsPage() {
    if (!can("owner")) {
      return notice("Only owner can access memberships.", "error");
    }

    const {data, error} = await db
      .from("fixwash_memberships")
      .select("*")
      .order("created_at", {ascending: false});

    if (error) throw error;

    const rows = data || [];
    const now = new Date();

    const active = rows.filter(m =>
      m.payment_status === "paid" &&
      m.status === "active" &&
      m.expires_at &&
      new Date(m.expires_at) > now
    ).length;

    const pending = rows.filter(m =>
      m.payment_status === "pending" &&
      m.status === "pending"
    ).length;

    const expired = rows.filter(m =>
      m.status === "expired" ||
      (m.status === "active" && m.expires_at &&
        new Date(m.expires_at) <= now)
    ).length;

    const paid = rows.filter(m => m.payment_status === "paid").length;

    page("FIXWASH PLUS", `
      <section class="panel">
        <h2>Membership Overview</h2>
        <p>FIXWASH PLUS · ৳100 · 1 Year Validity</p>
        <p>First 100 paid members only.</p>
        <div class="stat-grid">
          <article class="stat-card">
            <small>Total Registered</small>
            <h2>${rows.length}</h2>
          </article>
          <article class="stat-card">
            <small>Paid Members</small>
            <h2>${paid}</h2>
          </article>
          <article class="stat-card">
            <small>Active Members</small>
            <h2>${active}</h2>
          </article>
          <article class="stat-card">
            <small>Pending Payment</small>
            <h2>${pending}</h2>
          </article>
          <article class="stat-card">
            <small>Expired</small>
            <h2>${expired}</h2>
          </article>
          <article class="stat-card">
            <small>Remaining Slots</small>
            <h2>${Math.max(0, 100 - paid)}</h2>
          </article>
        </div>
      </section>

      <section class="panel">
        <h2>Membership List (${rows.length})</h2>
        ${field("Search member", inp("membership-search", "search", "Name, phone or Membership ID"))}
        <div id="membership-list">
          ${membershipRows(rows)}
        </div>
      </section>
    `);

    $("membership-search").addEventListener("input", e => {
      const q = e.target.value.trim().toLowerCase();
      const filtered = rows.filter(m =>
        [m.customer_name, m.phone, m.membership_id]
          .some(v => String(v || "").toLowerCase().includes(q))
      );
      $("membership-list").innerHTML = membershipRows(filtered);
    });
  }

  function membershipRows(rows) {
    const now = new Date();

    return rows.map(m => {
      const isExpired = m.status === "active" &&
        m.expires_at &&
        new Date(m.expires_at) <= now;

      const displayStatus = isExpired ? "expired" : m.status;

      return `
        <article class="list-card">
          <div>
            <b>${esc(m.customer_name)}</b>
            <small>Phone: ${esc(m.phone)}</small>
            <small>Membership ID: <b>${esc(m.membership_id)}</b></small>
            <small>Fee: ${money(m.membership_fee)}</small>
            <small>Payment: ${pill(m.payment_status)}</small>
            <small>Membership: ${pill(displayStatus)}</small>
            <small>Registered: ${dateTime(m.purchased_at || m.created_at)}</small>
            <small>Activated: ${dateTime(m.starts_at)}</small>
            <small>Expires: ${dateTime(m.expires_at)}</small>
          </div>
          ${m.payment_status === "pending" && m.status === "pending"
            ? btn("Confirm Payment & Activate", "activate-membership", m.membership_id, "primary")
            : ""}
        </article>
      `;
    }).join("") || "<p>No memberships found.</p>";
  }

  async function activateMembership(id) {
    if (!can("owner")) {
      return notice("Only owner can activate memberships.", "error");
    }

    const confirmed = window.confirm(
      "Confirm that ৳100 payment has been received for this member?"
    );

    if (!confirmed) return;

    try {
      const {data, error} = await db.rpc(
        "activate_fixwash_membership",
        {p_membership_id: id}
      );

      if (error) throw error;

      if (data?.success === false) {
        return notice(data.message || "Membership activation failed.", "error");
      }

      notice("FIXWASH PLUS membership activated successfully.");
      await membershipsPage();

    } catch (e) {
      fail("Membership activation failed", e);
    }
  }

  async function expensesPage() {
    const {data, error} = await db.from("business_expenses")
      .select("*").order("expense_date", {ascending: false});

    if (error) throw error;

    page("Expenses", `
      <section class="panel">
        <h2>Add Expense</h2>
        <form id="expense-form" class="form-grid">
          ${field("Category", inp("e-cat", "text", "Packaging"))}
          ${field("Description", inp("e-desc", "text", "Details"))}
          ${field("Amount", inp("e-amount", "number", "Amount"))}
          ${field("Date", inp("e-date", "date", "", today()))}
          <button class="primary" type="submit">Save Expense</button>
        </form>
      </section>
      <section class="panel">
        <h2>Expense History</h2>
        ${(data || []).map(x => `
          <div class="list-card">
            <b>${esc(x.category)} · ${money(x.amount)}</b>
            <small>${esc(x.description || "")} · ${dateOnly(x.expense_date)}</small>
          </div>
        `).join("")}
      </section>
    `);

    $("expense-form").addEventListener("submit", async e => {
      e.preventDefault();

      const amount = num($("e-amount").value);
      if (!$("e-cat").value.trim() || amount <= 0)
        return notice("Enter category and amount.", "error");

      const {error} = await db.from("business_expenses").insert({
        category: $("e-cat").value.trim(),
        description: $("e-desc").value.trim() || null,
        amount,
        expense_date: $("e-date").value || today(),
        recorded_by: state.user.id
      });

      if (error) return fail("Could not save expense", error);
      expensesPage();
    });
  }

  async function settingsPage() {
    const {data, error} = await db.from("business_settings").select("*").limit(1).maybeSingle();
    if (error) throw error;

    state.settings = data || {};
    const s = state.settings;

    page("Business Settings", `
      <section class="panel">
        <form id="settings-form" class="form-grid">
          ${field("Business Name", inp("set-name", "text", "FIXWASH", s.business_name || "FIXWASH"))}
          ${field("Parent Brand", inp("set-parent", "text", "FIXHUB", s.parent_brand || "FIXHUB"))}
          ${field("Phone", inp("set-phone", "tel", "", s.phone || ""))}
          ${field("Service Area", inp("set-area", "text", "Moghbazar", s.service_area || ""))}
          ${field("Minimum Order", inp("set-min", "number", "100", s.minimum_order ?? 100))}
          ${field("Standard hours", inp("set-std", "number", "36", s.standard_delivery_hours ?? 36))}
          ${field("Priority hours", inp("set-pri", "number", "24", s.priority_delivery_hours ?? 24))}
          ${field("Priority charge", inp("set-pricharge", "number", "", s.priority_charge ?? 0))}
          ${field("Delivery charge", inp("set-delcharge", "number", "", s.delivery_charge ?? 60))}
          <button class="primary" type="submit">Save Settings</button>
        </form>
      </section>
    `);

    $("settings-form").addEventListener("submit", async e => {
      e.preventDefault();

      const p = {
        business_name: $("set-name").value,
        parent_brand: $("set-parent").value,
        phone: $("set-phone").value,
        service_area: $("set-area").value,
        minimum_order: num($("set-min").value),
        standard_delivery_hours: num($("set-std").value),
        priority_delivery_hours: num($("set-pri").value),
        priority_charge: num($("set-pricharge").value),
        delivery_charge: num($("set-delcharge").value)
      };

      const r = s.id
        ? await db.from("business_settings").update(p).eq("id", s.id)
        : await db.from("business_settings").insert(p);

      if (r.error) return fail("Could not save settings", r.error);

      notice("Settings saved.");
      settingsPage();
    });
  }

  document.addEventListener("click", e => {
    const p = e.target.closest("[data-page]");
    if (p) {
      openPage(p.dataset.page);
      return;
    }

    const a = e.target.closest("[data-action]");
    if (!a) return;

    const id = a.dataset.id;

    switch (a.dataset.action) {
      case "customer-history": customerHistory(id); break;
      case "order-details": orderDetails(id); break;
      case "workflow": workflow(id); break;
      case "toggle-service": toggleService(id); break;
      case "payment-for-order": openPage("payments"); break;
      case "activate-membership": activateMembership(id); break;
      default:
        if ([
          "assign-pickup", "assign-delivery", "pickup-received",
          "rider-handover", "operator-received", "start-processing",
          "mark-ready", "delivery-received", "mark-delivered", "finalize-order"
        ].includes(a.dataset.action)) {
          workflowAction(a.dataset.action, id);
        }
    }
  });

  async function login(e) {
    e.preventDefault();
    clearNotice();

    const email = $("email")?.value.trim() || "";
    const password = $("password")?.value || "";

    if (!email || !password) return notice("Email and password required.", "error");

    const b = $("login-form")?.querySelector('button[type="submit"]');
    if (b) {
      b.disabled = true;
      b.textContent = "Signing in...";
    }

    try {
      const {data, error} = await db.auth.signInWithPassword({email, password});
      if (error) throw error;

      state.user = data.user;
      await loadProfile(state.user);
      showApp();
    } catch (err) {
      state.user = null;
      state.profile = null;
      await db.auth.signOut();
      notice("Login failed: " + errText(err), "error");
    } finally {
      if (b) {
        b.disabled = false;
        b.textContent = "Sign in";
      }
    }
  }

  async function logout() {
    await db.auth.signOut();
    state.user = null;
    state.profile = null;
    showLogin();
  }

  async function init() {
    $("login-form")?.addEventListener("submit", login);
    $("logout")?.addEventListener("click", logout);

    const {data, error} = await db.auth.getSession();
    if (error) return fail("Could not check login session", error);

    if (data.session?.user) {
      state.user = data.session.user;

      try {
        await loadProfile(state.user);
        showApp();
      } catch (e) {
        fail("Profile loading failed", e);
        await db.auth.signOut();
        showLogin();
      }
    } else {
      showLogin();
    }
  }

  init();
})();
