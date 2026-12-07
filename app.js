
const { createClient } = supabase;

const db = createClient(
  window.FIXWASH_CONFIG.SUPABASE_URL,
  window.FIXWASH_CONFIG.SUPABASE_PUBLISHABLE_KEY
);

const $ = (id) => document.getElementById(id);

let currentUser = null;
let currentProfile = null;

const loginView = $("login-view");
const appView = $("app-view");

function notice(message, error = false) {
  const el = $("notice");
  el.textContent = message;
  el.classList.remove("hidden");
  el.classList.toggle("error", error);
}

function money(value) {
  return "৳" + Number(value || 0).toLocaleString("en-BD");
}

async function loadProfile(user) {
  const { data, error } = await db
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();

  if (error) throw error;
  if (!data.active) throw new Error("Your account is inactive.");

  currentProfile = data;
  currentUser = user;
}

function showApp() {
  loginView.classList.add("hidden");
  appView.classList.remove("hidden");

  $("user-name").textContent =
    currentProfile.full_name || currentUser.email;

  $("user-role").textContent = currentProfile.role || "User";
  $("today").textContent = new Date().toLocaleDateString();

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
    ["Orders", showOrders, ["owner", "operator"]],
    ["Delivery", showDelivery, ["owner", "operator", "rider"]],
    ["Expenses", showExpenses, ["owner"]],
  ];

  menus.forEach(([name, action, roles]) => {
    if (!roles.includes(role)) return;

    const button = document.createElement("button");
    button.className = "nav-item";
    button.textContent = name;
    button.onclick = action;
    nav.appendChild(button);
  });
}

function showPage(title, html) {
  $("page-title").textContent = title;
  $("page-content").innerHTML = html;
  $("notice").classList.add("hidden");
}

async function showDashboard() {
  showPage("Dashboard", "<p>Loading dashboard...</p>");

  const { data, error } = await db
    .from("orders")
    .select("id,total_amount,paid_amount,due_amount,payment_status");

  if (error) {
    notice(error.message, true);
    return;
  }

  const orders = data || [];
  const revenue = orders.reduce((s, o) => s + Number(o.paid_amount || 0), 0);
  const due = orders.reduce((s, o) => s + Number(o.due_amount || 0), 0);

  $("page-content").innerHTML = `
    <div class="stats-grid">
      <div class="stat-card"><small>Total Orders</small><h2>${orders.length}</h2></div>
      <div class="stat-card"><small>Collected</small><h2>${money(revenue)}</h2></div>
      <div class="stat-card"><small>Total Due</small><h2>${money(due)}</h2></div>
    </div>
  `;
}

async function showCustomers() {
  showPage("Customers", `
    <form id="customer-form">
      <input id="c-name" placeholder="Customer name" required>
      <input id="c-phone" placeholder="Phone number" required>
      <input id="c-address" placeholder="Address">
      <button class="primary">Add Customer</button>
    </form>
    <input id="customer-search" placeholder="Search phone or name">
    <div id="customer-list">Loading...</div>
  `);

  async function load() {
    const search = $("customer-search").value.trim();

    let query = db.from("customers").select("*").order("created_at", { ascending: false }).limit(50);

    if (search) {
      query = query.or(`name.ilike.%${search}%,phone.ilike.%${search}%`);
    }

    const { data, error } = await query;

    if (error) {
      $("customer-list").textContent = error.message;
      return;
    }

    $("customer-list").innerHTML = (data || []).map(c => `
      <div class="list-card">
        <b>${escapeHTML(c.name)}</b>
        <p>${escapeHTML(c.phone || "")}</p>
        <small>${escapeHTML(c.customer_code || "")}</small>
      </div>
    `).join("") || "No customers found.";
  }

  $("customer-search").addEventListener("input", load);

  $("customer-form").onsubmit = async e => {
    e.preventDefault();

    const { error } = await db.from("customers").insert({
      name: $("c-name").value.trim(),
      phone: $("c-phone").value.trim(),
      address: $("c-address").value.trim()
    });

    if (error) return notice(error.message, true);

    notice("Customer added successfully.");
    $("customer-form").reset();
    load();
  };

  load();
}

async function showOrders() {
  showPage("Orders", `
    <div class="toolbar">
      <button class="primary" id="new-order">New Order</button>
    </div>
    <div id="order-list">Loading orders...</div>
  `);

  $("new-order").onclick = newOrderForm;

  const { data, error } = await db
    .from("orders")
    .select("*,customers(name,phone)")
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) {
    notice(error.message, true);
    return;
  }

  $("order-list").innerHTML = (data || []).map(o => `
    <div class="list-card">
      <b>Order #${escapeHTML(o.id)}</b>
      <p>${escapeHTML(o.customers?.name || "Customer")}</p>
      <p>Total: ${money(o.total_amount)} | Due: ${money(o.due_amount)}</p>
      <small>${escapeHTML(o.payment_status || "")}</small>
    </div>
  `).join("") || "No orders found.";
}

async function newOrderForm() {
  const { data: customers, error } = await db
    .from("customers").select("id,name,phone").limit(200);

  if (error) return notice(error.message, true);

  showPage("New Order", `
    <form id="order-form">
      <label>Customer
        <select id="o-customer" required>
          <option value="">Select customer</option>
          ${(customers || []).map(c => `
            <option value="${escapeHTML(c.id)}">${escapeHTML(c.name)} - ${escapeHTML(c.phone || "")}</option>
          `).join("")}
        </select>
      </label>
      <label>Delivery charge
        <input id="o-delivery" type="number" value="60" min="0">
      </label>
      <label>Priority charge
        <input id="o-priority" type="number" value="0" min="0">
      </label>
      <button class="primary">Create Order</button>
    </form>
  `);

  $("order-form").onsubmit = async e => {
    e.preventDefault();

    const { data, error } = await db.from("orders").insert({
      customer_id: $("o-customer").value,
      delivery_charge: Number($("o-delivery").value),
      priority_charge: Number($("o-priority").value),
      paid_amount: 0
    }).select().single();

    if (error) return notice(error.message, true);

    notice("Order created: #" + data.id);
    showOrders();
  };
}

async function showDelivery() {
  showPage("Delivery", "<div id='delivery-list'>Loading...</div>");

  let query = db.from("delivery")
    .select("*,orders(id,customer_id,customers(name,phone))")
    .order("created_at", { ascending: false })
    .limit(50);

  const { data, error } = await query;

  if (error) return notice(error.message, true);

  $("delivery-list").innerHTML = (data || []).map(d => `
    <div class="list-card">
      <b>Order #${escapeHTML(d.order_id)}</b>
      <p>Customer: ${escapeHTML(d.orders?.customers?.name || "Customer")}</p>
      <p>Pickup: ${escapeHTML(d.pickup_status || "pending")}</p>
      <p>Delivery: ${escapeHTML(d.delivery_status || "pending")}</p>
      ${currentProfile.role === "rider" ? `
        <button class="primary" data-pickup="${escapeHTML(d.id)}">Mark Picked Up</button>
        <button class="primary" data-delivered="${escapeHTML(d.id)}">Mark Delivered</button>
      ` : ""}
    </div>
  `).join("") || "No deliveries found.";

  document.querySelectorAll("[data-pickup]").forEach(btn => {
    btn.onclick = () => updateDelivery(btn.dataset.pickup, {pickup_status:"picked_up"});
  });

  document.querySelectorAll("[data-delivered]").forEach(btn => {
    btn.onclick = () => updateDelivery(btn.dataset.delivered, {delivery_status:"delivered"});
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
      <input id="e-title" placeholder="Expense description" required>
      <input id="e-amount" type="number" min="0.01" step="0.01" placeholder="Amount" required>
      <button class="primary">Add Expense</button>
    </form>
    <div id="expense-list">Loading...</div>
  `);

  async function load() {
    const { data, error } = await db
      .from("business_expenses")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(50);

    if (error) return notice(error.message, true);

    $("expense-list").innerHTML = (data || []).map(x => `
      <div class="list-card">
        <b>${escapeHTML(x.title || x.description || "Expense")}</b>
        <p>${money(x.amount)}</p>
      </div>
    `).join("") || "No expenses found.";
  }

  $("expense-form").onsubmit = async e => {
    e.preventDefault();

    const { error } = await db.from("business_expenses").insert({
      title: $("e-title").value.trim(),
      amount: Number($("e-amount").value)
    });

    if (error) return notice(error.message, true);

    notice("Expense added.");
    $("expense-form").reset();
    load();
  };

  load();
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;",
    '"': "&quot;", "'": "&#39;"
  })[char]);
}

$("login-form").onsubmit = async e => {
  e.preventDefault();

  $("login-error").textContent = "Signing in...";

  const { data, error } = await db.auth.signInWithPassword({
    email: $("email").value.trim(),
    password: $("password").value
  });

  if (error) {
    $("login-error").textContent = error.message;
    return;
  }

  try {
    await loadProfile(data.user);
    showApp();
  } catch (err) {
    await db.auth.signOut();
    $("login-error").textContent = err.message;
  }
};

$("logout").onclick = async () => {
  await db.auth.signOut();
  currentUser = null;
  currentProfile = null;
  appView.classList.add("hidden");
  loginView.classList.remove("hidden");
};

async function initialize() {
  const { data } = await db.auth.getSession();

  if (data.session) {
    try {
      await loadProfile(data.session.user);
      showApp();
    } catch (err) {
      await db.auth.signOut();
      notice(err.message, true);
    }
  }
}

initialize();
