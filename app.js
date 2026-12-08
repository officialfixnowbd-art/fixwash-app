/* FIXWASH | FIXHUB - Complete app.js */
(() => {
  "use strict";

  const cfg = window.FIXWASH_CONFIG || {};
  if (!window.supabase || !cfg.SUPABASE_URL || !cfg.SUPABASE_PUBLISHABLE_KEY) {
    document.body.innerHTML = '<main style="padding:24px;font-family:Arial;color:#fff;background:#111;min-height:100vh"><h2>FIXWASH setup error</h2><p>Check config.js and the Supabase CDN connection.</p></main>';
    return;
  }

  const db = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_PUBLISHABLE_KEY);
  const $ = (id) => document.getElementById(id);
  const state = {
    user: null, profile: null, page: "dashboard",
    customers: [], services: [], orders: [], orderItems: [],
    selectedOrder: null, settings: null
  };

  const money = (n) => "৳" + Number(n || 0).toLocaleString("en-BD", {maximumFractionDigits: 2});
  const dateText = (v) => v ? new Date(v).toLocaleString("en-BD", {dateStyle:"medium", timeStyle: v.includes("T") ? "short" : undefined}) : "—";
  const today = () => new Date().toISOString().slice(0,10);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const num = (v) => Number(v || 0);
  const errText = (e) => e?.message || String(e || "Unknown error");

  function notice(message, type="success") {
    const el = $("notice");
    if (!el) return;
    el.textContent = message;
    el.className = "notice " + (type === "error" ? "error" : "success");
    el.classList.remove("hidden");
    window.scrollTo({top:0,behavior:"smooth"});
  }
  function clearNotice() {
    const el = $("notice");
    if (el) { el.textContent = ""; el.className = "notice hidden"; }
  }
  function fail(context, error) {
    console.error(context, error);
    notice(context + ": " + errText(error), "error");
  }
  function pageShell(title, html) {
    state.page = title.toLowerCase().replace(/\s+/g,"-");
    $("page-title").textContent = title;
    $("page-content").innerHTML = html;
    clearNotice();
  }
  function field(label, input, extra="") {
    return `<label class="field">${label}${input}${extra}</label>`;
  }
  function input(id, type="text", placeholder="", value="") {
    return `<input id="${id}" type="${type}" placeholder="${esc(placeholder)}" value="${esc(value)}">`;
  }
  function selectOptions(rows, valueKey, labelKey, selected="") {
    return rows.map(r => `<option value="${esc(r[valueKey])}" ${String(r[valueKey])===String(selected)?"selected":""}>${esc(r[labelKey])}</option>`).join("");
  }
  function statusPill(v) {
    const s = String(v || "pending");
    return `<span class="pill">${esc(s.replaceAll("_"," "))}</span>`;
  }
  function actionButton(label, action, id, cls="ghost") {
    return `<button type="button" class="${cls}" data-action="${action}" data-id="${esc(id)}">${label}</button>`;
  }
  function can(...roles) { return roles.includes(state.profile?.role); }

  async function loadProfile(user) {
    const {data, error} = await db.from("profiles").select("*").eq("id", user.id).maybeSingle();
    if (error) throw error;
    if (!data) throw new Error("Your account has no profile row. Ask the owner to create your profile.");
    if (data.active === false) throw new Error("This staff account is inactive.");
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
    $("today").textContent = new Date().toLocaleDateString("en-BD",{dateStyle:"medium"});
    buildNav();
    openPage("dashboard");
  }
  function buildNav() {
    const role = state.profile?.role;
    const items = [
      ["dashboard","Dashboard",["owner","operator","rider"]],
      ["customers","Customers",["owner","operator"]],
      ["services","Services & Prices",["owner","operator"]],
      ["orders","Orders",["owner","operator","rider"]],
      ["payments","Payments",["owner","operator"]],
      ["delivery","Delivery",["owner","operator","rider"]],
      ["expenses","Expenses",["owner","operator"]],
      ["settings","Business Settings",["owner"]]
    ];
    $("nav").innerHTML = items.filter(x=>x[2].includes(role)).map(x =>
      `<button type="button" class="nav-link ${state.page===x[0]?"active":""}" data-page="${x[0]}">${x[1]}</button>`
    ).join("");
  }

  async function openPage(page) {
    clearNotice();
    state.selectedOrder = null;
    buildNav();
    try {
      if (page==="dashboard") return await showDashboard();
      if (page==="customers") return await showCustomers();
      if (page==="services") return await showServices();
      if (page==="orders") return await showOrders();
      if (page==="payments") return await showPayments();
      if (page==="delivery") return await showDelivery();
      if (page==="expenses") return await showExpenses();
      if (page==="settings") return await showSettings();
      await showDashboard();
    } catch(e) { fail("Could not load " + page, e); }
  }

  async function showDashboard() {
    const [o,c,s,e] = await Promise.all([
      db.from("orders").select("id,total_amount,paid_amount,due_amount,order_status,payment_status,order_date"),
      db.from("customers").select("id",{count:"exact",head:true}),
      db.from("services").select("id",{count:"exact",head:true}).eq("active",true),
      db.from("business_expenses").select("amount")
    ]);
    for (const r of [o,c,s,e]) if (r.error) throw r.error;
    const orders=o.data||[], revenue=orders.reduce((a,x)=>a+num(x.paid_amount),0);
    const due=orders.reduce((a,x)=>a+num(x.due_amount),0);
    const expenses=(e.data||[]).reduce((a,x)=>a+num(x.amount),0);
    pageShell("Dashboard", `
      <div class="stat-grid">
        <article class="stat-card"><small>Total Orders</small><h2>${orders.length}</h2></article>
        <article class="stat-card"><small>Customers</small><h2>${c.count||0}</h2></article>
        <article class="stat-card"><small>Collected</small><h2>${money(revenue)}</h2></article>
        <article class="stat-card"><small>Outstanding Due</small><h2>${money(due)}</h2></article>
        <article class="stat-card"><small>Active Services</small><h2>${s.count||0}</h2></article>
        <article class="stat-card"><small>Recorded Expenses</small><h2>${money(expenses)}</h2></article>
      </div>
      <section class="panel"><h2>Quick actions</h2><div class="actions">
        ${can("owner","operator")?'<button class="primary" data-page="orders">Create Order</button><button class="ghost" data-page="customers">Add Customer</button>':''}
        <button class="ghost" data-page="delivery">Delivery</button>
      </div></section>
      <section class="panel"><h2>Recent Orders</h2><p class="muted">Latest order activity</p>${orders.slice().sort((a,b)=>new Date(b.order_date)-new Date(a.order_date)).slice(0,5).map(x=>`<div class="list-card"><b>${esc(x.order_code||"Order")}</b><span>${money(x.total_amount)} · ${esc(x.order_status)}</span></div>`).join("")||"<p>No orders yet.</p>"}</section>
    `);
  }

  async function getCustomers() {
    const {data,error}=await db.from("customers").select("*").order("created_at",{ascending:false});
    if(error) throw error; state.customers=data||[]; return state.customers;
  }
  async function showCustomers() {
    const rows=await getCustomers();
    pageShell("Customers", `
      <section class="panel"><h2>Add Customer</h2>
        <form id="customer-form" class="form-grid">
          ${field("Full name",input("c-name","text","Customer name"))}
          ${field("Phone",input("c-phone","tel","01XXXXXXXXX"))}
          ${field("Address",input("c-address","text","Area / full address"))}
          ${field("Notes",input("c-notes","text","Optional"))}
          <label class="check"><input id="c-guest" type="checkbox"> Guest customer</label>
          <button class="primary" type="submit">Save Customer</button>
        </form>
      </section>
      <section class="panel"><h2>Customer List (${rows.length})</h2>${field("Search",input("customer-search","search","Search name or phone"))}
        <div id="customer-list">${customerRows(rows)}</div>
      </section>`);
    $("customer-form").addEventListener("submit", addCustomer);
    $("customer-search").addEventListener("input", e => $("customer-list").innerHTML=customerRows(rows.filter(x=>(x.full_name+" "+x.phone).toLowerCase().includes(e.target.value.toLowerCase()))));
  }
  function customerRows(rows) {
    return rows.map(x=>`<div class="list-card"><div><b>${esc(x.full_name)}</b><small>${esc(x.phone||"No phone")} · ${esc(x.customer_code||"")}</small><small>${esc(x.address||"")}</small></div></div>`).join("")||"<p>No customers found.</p>";
  }
  async function addCustomer(e) {
    e.preventDefault();
    const payload={full_name:$("c-name").value.trim(),phone:$("c-phone").value.trim(),address:$("c-address").value.trim(),notes:$("c-notes").value.trim()||null,is_guest:$("c-guest").checked};
    if(!payload.full_name) return notice("Customer name is required.","error");
    const {error}=await db.from("customers").insert(payload);
    if(error) return fail("Could not save customer",error);
    notice("Customer added successfully."); showCustomers();
  }

  async function getServices() {
    const {data,error}=await db.from("services").select("*").order("item_name");
    if(error) throw error; state.services=data||[]; return state.services;
  }
  async function showServices() {
    const rows=await getServices();
    pageShell("Services & Prices",`
      <section class="panel"><h2>Add Service / Garment</h2><form id="service-form" class="form-grid">
        ${field("Garment / service name",input("s-name","text","Shirt, Pant, Panjabi..."))}
        ${field("Price (৳)",input("s-price","number","0"))}
        <button class="primary" type="submit">Add Service</button>
      </form></section>
      <section class="panel"><h2>Current Price List</h2>
        ${rows.map(x=>`<div class="list-card"><div><b>${esc(x.item_name)}</b><small>${money(x.price)}</small></div><div>${statusPill(x.active?"active":"inactive")} ${actionButton(x.active?"Deactivate":"Activate","toggle-service",x.id,"ghost")}</div></div>`).join("")||"<p>No services yet.</p>"}
      </section>`);
    $("service-form").addEventListener("submit",addService);
  }
  async function addService(e) {
    e.preventDefault();
    const item_name=$("s-name").value.trim(), price=num($("s-price").value);
    if(!item_name||price<0) return notice("Enter a valid service name and price.","error");
    const {error}=await db.from("services").insert({item_name,price,active:true});
    if(error) return fail("Could not add service",error);
    notice("Service added."); showServices();
  }
  async function toggleService(id) {
    const item=state.services.find(x=>String(x.id)===String(id));
    if(!item) return;
    const {error}=await db.from("services").update({active:!item.active}).eq("id",id);
    if(error) return fail("Could not update service",error);
    showServices();
  }

  async function showOrders() {
        await Promise.all([getServices(), getCustomers()]);
    const {data,error}=await db.from("orders").select("*").order("order_date",{ascending:false}).limit(100);
    if(error) throw error;
    state.orders=data||[];
    const ids=state.orders.map(x=>x.id);
    let items=[];
    if(ids.length) {
      const r=await db.from("order_items").select("id,order_id,garment_name,quantity,unit_price").in("order_id",ids);
      if(r.error) throw r.error; items=r.data||[];
    }
    state.orderItems=items;
    const customerIds=[...new Set(state.orders.map(x=>x.customer_id).filter(Boolean))];
    let customers=[];
    if(customerIds.length) {
      const r=await db.from("customers").select("id,full_name,phone").in("id",customerIds);
      if(r.error) throw r.error; customers=r.data||[];
    }
    const cmap=Object.fromEntries(customers.map(x=>[x.id,x]));
    pageShell("Orders",`
      ${can("owner","operator")?`<section class="panel"><h2>Create New Order</h2>
        <form id="order-form">
          <div class="form-grid">
            ${field("Customer",`<select id="o-customer" required><option value="">Select customer</option>${selectOptions(state.customers,"id","full_name")}</select>`)}
            ${field("Delivery type",`<select id="o-delivery"><option value="standard">Standard (36 hours)</option><option value="priority">Priority (24 hours)</option></select>`)}
            ${field("Delivery charge (৳)",input("o-delivery-charge","number","60","60"))}
            ${field("Priority charge (৳)",input("o-priority-charge","number","0","0"))}
          </div>
          <h3>Garments</h3><div id="order-items">${orderItemRow(0)}</div>
          <button type="button" class="ghost" id="add-order-item">+ Add another garment</button>
          <div class="form-grid">
            ${field("Initial payment (৳)",input("o-paid","number","0","0"))}
            ${field("Payment method",`<select id="o-method"><option value="cash">Cash</option><option value="bkash">bKash</option><option value="nagad">Nagad</option><option value="bank">Bank</option><option value="other">Other</option></select>`)}
            ${field("Notes",input("o-notes","text","Optional order note"))}
          </div>
          <button class="primary" type="submit">Create Order</button>
        </form></section>`:""}
      <section class="panel"><h2>Order List</h2><div id="orders-list">${orderRows(state.orders,items,cmap)}</div></section>`);
    let itemIndex=1;
    if($("add-order-item")) $("add-order-item").addEventListener("click",()=>{ $("order-items").insertAdjacentHTML("beforeend",orderItemRow(itemIndex++)); });
    if($("order-form")) $("order-form").addEventListener("submit",createOrder);
  }

  function orderItemRow(i) {
    const active=state.services.filter(x=>x.active);
    return `<div class="order-item-row" data-item-row="${i}">
      ${field("Garment",`<select class="oi-service"><option value="">Choose garment</option>${active.map(x=>`<option value="${esc(x.id)}" data-name="${esc(x.item_name)}" data-price="${esc(x.price)}">${esc(x.item_name)} — ${money(x.price)}</option>`).join("")}</select>`)}
      ${field("Quantity",`<input class="oi-qty" type="number" min="1" step="1" value="1" required>`)}
      ${field("Unit price (৳)",`<input class="oi-price" type="number" min="0" step="0.01" value="0" required>`)}
      ${field("Garment name",`<input class="oi-name" type="text" placeholder="Garment name" required>`)}
      <button type="button" class="ghost remove-item">Remove</button>
    </div>`;
  }

  function orderRows(orders,items,cmap) {
    return orders.map(o=>{
      const customer=cmap[o.customer_id];
      const its=items.filter(x=>String(x.order_id)===String(o.id));
      const summary=its.map(x=>`${esc(x.garment_name)} × ${x.quantity}`).join(", ")||`${o.garment_count||0} garments`;
      return `<article class="list-card order-card"><div class="order-main">
        <b>${esc(o.order_code||"Order")}</b><small>${esc(customer?.full_name||"Customer")} · ${dateText(o.order_date)}</small>
        <small>${summary}</small><small>Total ${money(o.total_amount)} · Paid ${money(o.paid_amount)} · Due ${money(o.due_amount)}</small>
        <small>${statusPill(o.order_status)} ${statusPill(o.payment_status)} ${statusPill(o.delivery_status)}</small>
      </div><div>${actionButton("View Details","view-order",o.id,"primary")}</div></article>`;
    }).join("")||"<p>No orders found.</p>";
  }

  async function createOrder(e) {
    e.preventDefault();
    const customer_id=$("o-customer").value;
    const rows=[...document.querySelectorAll(".order-item-row")];
    if(!customer_id) return notice("Select a customer first.","error");
    if(!rows.length) return notice("Add at least one garment.","error");
    const lineItems=[];
    for(const row of rows) {
      const sel=row.querySelector(".oi-service"), opt=sel.options[sel.selectedIndex];
      const garment_name=row.querySelector(".oi-name").value.trim() || opt?.dataset.name || "";
      const quantity=parseInt(row.querySelector(".oi-qty").value,10);
      const unit_price=num(row.querySelector(".oi-price").value);
      if(!garment_name||!Number.isInteger(quantity)||quantity<1||unit_price<0) return notice("Check garment name, quantity and price.","error");
      lineItems.push({service_id:sel.value||null,garment_name,quantity,unit_price});
    }
    const subtotal=lineItems.reduce((a,x)=>a+x.quantity*x.unit_price,0);
    const delivery_charge=num($("o-delivery-charge").value);
    const priority_charge=$("o-delivery").value==="priority"?num($("o-priority-charge").value):0;
    const total_amount=subtotal+delivery_charge+priority_charge;
    const paid_amount=Math.min(num($("o-paid").value),total_amount);
    const order_code="FW-"+Date.now().toString().slice(-10);
    const payload={
      order_code,customer_id,order_date:new Date().toISOString(),
      delivery_type:$("o-delivery").value,delivery_charge,priority_charge,
      subtotal,total_amount,paid_amount,due_amount:total_amount-paid_amount,
      garment_count:lineItems.reduce((a,x)=>a+x.quantity,0),
      order_status:"pending",payment_status:paid_amount===0?"unpaid":paid_amount>=total_amount?"paid":"partial",
      delivery_status:"pending",notes:$("o-notes").value.trim()||null,created_by:state.user.id
    };
    const created=await db.from("orders").insert(payload).select("*").single();
    if(created.error) return fail("Could not create order",created.error);
    const itemPayload=lineItems.map(x=>({order_id:created.data.id,service_id:x.service_id,garment_name:x.garment_name,quantity:x.quantity,unit_price:x.unit_price}));
    const saved=await db.from("order_items").insert(itemPayload);
    if(saved.error) return fail("Order created, but garments could not be saved",saved.error);
    if(paid_amount>0) {
      const p=await db.from("payments").insert({order_id:created.data.id,amount:paid_amount,payment_method:$("o-method").value,payment_date:new Date().toISOString(),recorded_by:state.user.id});
      if(p.error) return fail("Order and garments saved, but payment record failed",p.error);
    }
    const existing=await db.from("delivery").select("id").eq("order_id",created.data.id).maybeSingle();
    if(!existing.error&&!existing.data) {
      const d=await db.from("delivery").insert({order_id:created.data.id,customer_delivery_charge:delivery_charge,rider_share:Math.round(delivery_charge*.7*100)/100,fixwash_share:Math.round(delivery_charge*.3*100)/100,pickup_status:"pending",delivery_status:"pending",settlement_status:"pending"});
      if(d.error) console.warn("Delivery row was not created:",d.error.message);
    }
    notice("Order created successfully: "+order_code);
    showOrders();
  }

  async function showOrderDetails(id) {
    const order=state.orders.find(x=>String(x.id)===String(id));
    if(!order) return;
    const [itemsRes,custRes,payRes,delRes]=await Promise.all([
      db.from("order_items").select("garment_name,quantity,unit_price").eq("order_id",id),
      db.from("customers").select("full_name,phone,address").eq("id",order.customer_id).maybeSingle(),
      db.from("payments").select("*").eq("order_id",id).order("payment_date",{ascending:false}),
      db.from("delivery").select("*").eq("order_id",id).maybeSingle()
    ]);
    for(const r of [itemsRes,custRes,payRes,delRes]) if(r.error) throw r.error;
    const its=itemsRes.data||[], c=custRes.data||{}, delivery=delRes.data;
    pageShell("Order Details",`
      <section class="panel"><button class="ghost" data-page="orders">← Back to Orders</button><h2>${esc(order.order_code)}</h2>
        <p><b>Customer:</b> ${esc(c.full_name||"—")} · ${esc(c.phone||"")}</p><p><b>Address:</b> ${esc(c.address||"—")}</p>
        <p><b>Date:</b> ${dateText(order.order_date)}</p>
        <p><b>Order:</b> ${statusPill(order.order_status)} ${statusPill(order.payment_status)} ${statusPill(order.delivery_status)}</p>
        <h3>Garments</h3>
        ${its.map(x=>`<div class="list-card"><b>${esc(x.garment_name)} × ${x.quantity}</b><span>${money(x.unit_price)} each · ${money(x.quantity*x.unit_price)}</span></div>`).join("")||"<p>No garment details.</p>"}
        <div class="totals"><p>Subtotal: <b>${money(order.subtotal)}</b></p><p>Delivery: <b>${money(order.delivery_charge)}</b></p><p>Priority: <b>${money(order.priority_charge)}</b></p><p>Total: <b>${money(order.total_amount)}</b></p><p>Paid: <b>${money(order.paid_amount)}</b></p><p>Due: <b>${money(order.due_amount)}</b></p></div>
        <p><b>Notes:</b> ${esc(order.notes||"—")}</p>
      </section>
      <section class="panel"><h2>Payment History</h2>${(payRes.data||[]).map(p=>`<div class="list-card">${money(p.amount)} · ${esc(p.payment_method)} · ${dateText(p.payment_date)}</div>`).join("")||"<p>No payments recorded.</p>"}</section>
      <section class="panel"><h2>Delivery</h2>${delivery?`<p>Pickup: ${statusPill(delivery.pickup_status)} · Delivery: ${statusPill(delivery.delivery_status)} · Settlement: ${statusPill(delivery.settlement_status)}</p>`:"<p>Delivery record not created.</p>"}</section>
      ${can("owner","operator")?`<section class="panel"><h2>Update Order Status</h2><div class="actions">
        <button class="ghost" data-action="order-status" data-id="${id}" data-value="pending">Pending</button>
        <button class="ghost" data-action="order-status" data-id="${id}" data-value="processing">Processing</button>
        <button class="ghost" data-action="order-status" data-id="${id}" data-value="completed">Completed</button>
        <button class="ghost" data-action="order-status" data-id="${id}" data-value="cancelled">Cancelled</button>
      </div></section>`:""}
    `);
  }

  async function showPayments() {
    const {data,error}=await db.from("orders").select("id,order_code,total_amount,paid_amount,due_amount").gt("due_amount",0).order("order_date",{ascending:false});
    if(error) throw error;
    pageShell("Payments",`
      <section class="panel"><h2>Receive Payment</h2><form id="payment-form" class="form-grid">
        ${field("Order",`<select id="p-order" required><option value="">Select due order</option>${(data||[]).map(x=>`<option value="${x.id}">${esc(x.order_code)} · Due ${money(x.due_amount)}</option>`).join("")}</select>`)}
        ${field("Amount (৳)",input("p-amount","number","Amount"))}
        ${field("Method",`<select id="p-method"><option value="cash">Cash</option><option value="bkash">bKash</option><option value="nagad">Nagad</option><option value="bank">Bank</option><option value="other">Other</option></select>`)}
        ${field("Transaction reference",input("p-ref","text","Optional"))}
        <button class="primary" type="submit">Save Payment</button>
      </form></section>
      <section class="panel"><h2>Outstanding Orders</h2>${(data||[]).map(x=>`<div class="list-card"><b>${esc(x.order_code)}</b><span>Due ${money(x.due_amount)}</span></div>`).join("")||"<p>No outstanding dues.</p>"}</section>`);
    $("payment-form").addEventListener("submit",receivePayment);
  }
  async function receivePayment(e) {
    e.preventDefault();
    const id=$("p-order").value, amount=num($("p-amount").value);
    if(!id||amount<=0) return notice("Select an order and enter a valid amount.","error");
    const {data:o,error}=await db.from("orders").select("*").eq("id",id).single();
    if(error) return fail("Could not load order",error);
    if(amount>num(o.due_amount)) return notice("Payment cannot be greater than the due amount.","error");
    const p=await db.from("payments").insert({order_id:id,amount,payment_method:$("p-method").value,transaction_reference:$("p-ref").value.trim()||null,payment_date:new Date().toISOString(),recorded_by:state.user.id});
    if(p.error) return fail("Could not save payment",p.error);
    const paid=num(o.paid_amount)+amount, due=num(o.total_amount)-paid;
    const u=await db.from("orders").update({paid_amount:paid,due_amount:due,payment_status:due<=0?"paid":"partial"}).eq("id",id);
    if(u.error) return fail("Payment saved, but order balance could not be updated",u.error);
    notice("Payment recorded."); showPayments();
  }
    async function showDelivery() {
    const {data,error}=await db.from("delivery").select("*").order("assigned_at",{ascending:false}).limit(100);
    if(error) throw error;
    const ordersRes=await db.from("orders").select("id,order_code,customer_id,delivery_status");
    if(ordersRes.error) throw ordersRes.error;
    const ridersRes=await db.from("profiles").select("id,full_name,role,active").eq("role","rider").eq("active",true);
    if(ridersRes.error) throw ridersRes.error;
    const omap=Object.fromEntries((ordersRes.data||[]).map(x=>[x.id,x]));
    pageShell("Delivery",`
      <section class="panel"><h2>Delivery Tasks</h2>${(data||[]).map(d=>{
        const o=omap[d.order_id];
        return `<div class="list-card"><div><b>${esc(o?.order_code||"Order")}</b><small>Pickup ${esc(d.pickup_status)} · Delivery ${esc(d.delivery_status)}</small><small>Rider share ${money(d.rider_share)} · FIXWASH share ${money(d.fixwash_share)}</small></div>
          <div class="actions">${can("owner","operator")?`<select class="rider-select" data-id="${d.id}"><option value="">Assign rider</option>${(ridersRes.data||[]).map(r=>`<option value="${r.id}" ${r.id===d.rider_id?"selected":""}>${esc(r.full_name)}</option>`).join("")}</select><button class="ghost" data-action="assign-rider" data-id="${d.id}">Assign</button>`:""}
          <button class="ghost" data-action="pickup-status" data-id="${d.id}" data-value="completed">Pickup done</button>
          <button class="ghost" data-action="delivery-status" data-id="${d.id}" data-value="completed">Delivery done</button>
          </div></div>`;
      }).join("")||"<p>No delivery tasks yet.</p>"}</section>`);
  }

  async function showExpenses() {
    const {data,error}=await db.from("business_expenses").select("*").order("expense_date",{ascending:false}).limit(100);
    if(error) throw error;
    pageShell("Expenses",`
      <section class="panel"><h2>Record Expense</h2><form id="expense-form" class="form-grid">
        ${field("Category",`<select id="e-category"><option>Transport</option><option>Packaging</option><option>Electricity</option><option>Marketing</option><option>Salary</option><option>Supplies</option><option>Other</option></select>`)}
        ${field("Description",input("e-description","text","Expense details"))}
        ${field("Amount (৳)",input("e-amount","number","0"))}
        ${field("Date",input("e-date","date","",today()))}
        <button class="primary" type="submit">Save Expense</button>
      </form></section>
      <section class="panel"><h2>Expense History</h2>${(data||[]).map(x=>`<div class="list-card"><div><b>${esc(x.category)}</b><small>${esc(x.description||"")}</small><small>${dateText(x.expense_date)}</small></div><b>${money(x.amount)}</b></div>`).join("")||"<p>No expenses recorded.</p>"}</section>`);
    $("expense-form").addEventListener("submit",addExpense);
  }

  async function addExpense(e) {
    e.preventDefault();
    const payload={category:$("e-category").value,description:$("e-description").value.trim()||null,amount:num($("e-amount").value),expense_date:$("e-date").value||today(),recorded_by:state.user.id};
    if(payload.amount<=0) return notice("Enter an amount greater than zero.","error");
    const {error}=await db.from("business_expenses").insert(payload);
    if(error) return fail("Could not save expense",error);
    notice("Expense saved."); showExpenses();
  }

  async function showSettings() {
    const {data,error}=await db.from("business_settings").select("*").limit(1).maybeSingle();
    if(error) throw error; state.settings=data;
    const s=data||{};
    pageShell("Business Settings",`
      <section class="panel"><h2>FIXWASH Settings</h2><form id="settings-form" class="form-grid">
        ${field("Business name",input("b-name","text","FIXWASH",s.business_name||"FIXWASH"))}
        ${field("Parent brand",input("b-parent","text","FIXHUB",s.parent_brand||"FIXHUB"))}
        ${field("Phone",input("b-phone","tel","Phone",s.phone||""))}
        ${field("Service area",input("b-area","text","Moghbazar",s.service_area||"Moghbazar"))}
        ${field("Minimum order (৳)",input("b-min","number","0",s.minimum_order??0))}
        ${field("Standard delivery hours",input("b-standard","number","36",s.standard_delivery_hours??36))}
        ${field("Priority delivery hours",input("b-priority","number","24",s.priority_delivery_hours??24))}
        ${field("Priority charge (৳)",input("b-priority-charge","number","0",s.priority_charge??0))}
        ${field("Delivery charge (৳)",input("b-delivery","number","60",s.delivery_charge??60))}
        <button class="primary" type="submit">Save Settings</button>
      </form></section>`);
    $("settings-form").addEventListener("submit",saveSettings);
  }

  async function saveSettings(e) {
    e.preventDefault();
    const payload={business_name:$("b-name").value.trim(),parent_brand:$("b-parent").value.trim(),phone:$("b-phone").value.trim(),service_area:$("b-area").value.trim(),minimum_order:num($("b-min").value),standard_delivery_hours:num($("b-standard").value),priority_delivery_hours:num($("b-priority").value),priority_charge:num($("b-priority-charge").value),delivery_charge:num($("b-delivery").value)};
    let result;
    if(state.settings?.id) result=await db.from("business_settings").update(payload).eq("id",state.settings.id);
    else result=await db.from("business_settings").insert(payload);
    if(result.error) return fail("Could not save settings",result.error);
    notice("Business settings saved."); showSettings();
  }

  async function updateOrderStatus(id,value) {
    const {error}=await db.from("orders").update({order_status:value}).eq("id",id);
    if(error) return fail("Could not update order",error);
    notice("Order status updated.");
    await showOrders();
    await showOrderDetails(id);
  }

  async function updateDelivery(id,changes) {
    const {error}=await db.from("delivery").update(changes).eq("id",id);
    if(error) return fail("Could not update delivery",error);
    notice("Delivery updated."); showDelivery();
  }

  document.addEventListener("click", async e => {
    const pageBtn=e.target.closest("[data-page]");
    if(pageBtn) {
      e.preventDefault();
      await openPage(pageBtn.dataset.page);
      return;
    }

    const action=e.target.closest("[data-action]");
    if(action) {
      const {action:act,id,value}=action.dataset;
      try {
        if(act==="view-order") return await showOrderDetails(id);
        if(act==="toggle-service") return await toggleService(id);
        if(act==="order-status") return await updateOrderStatus(id,value);
        if(act==="pickup-status") return await updateDelivery(id,{pickup_status:value});
        if(act==="delivery-status") return await updateDelivery(id,{delivery_status:value,completed_at:new Date().toISOString()});
        if(act==="assign-rider") {
          const select=document.querySelector(`.rider-select[data-id="${CSS.escape(id)}"]`);
          if(!select?.value) return notice("Select a rider first.","error");
          return await updateDelivery(id,{rider_id:select.value,assigned_at:new Date().toISOString()});
        }
      } catch(err) {
        fail("Action failed",err);
      }
    }

    if(e.target.closest(".remove-item")) {
      const rows=document.querySelectorAll(".order-item-row");
      if(rows.length>1) e.target.closest(".order-item-row").remove();
      else notice("At least one garment row is required.","error");
    }
  });

  document.addEventListener("change", e => {
    if(e.target.matches(".oi-service")) {
      const opt=e.target.options[e.target.selectedIndex];
      const row=e.target.closest(".order-item-row");
      if(opt?.dataset.name) row.querySelector(".oi-name").value=opt.dataset.name;
      if(opt?.dataset.price) row.querySelector(".oi-price").value=opt.dataset.price;
    }
  });

  $("login-form").addEventListener("submit", async e => {
    e.preventDefault();
    $("login-error").textContent="";
    const email=$("email").value.trim();
    const password=$("password").value;
    const {data,error}=await db.auth.signInWithPassword({email,password});
    if(error) {
      $("login-error").textContent=error.message;
      return;
    }
    try {
      state.user=data.user;
      await loadProfile(data.user);
      showApp();
    } catch(err) {
      await db.auth.signOut();
      $("login-error").textContent=errText(err);
    }
  });

  $("logout").addEventListener("click", async () => {
    await db.auth.signOut();
    state.user=null;
    state.profile=null;
    showLogin();
  });

  $("nav").addEventListener("click", e => {
    const b=e.target.closest("[data-page]");
    if(b) openPage(b.dataset.page);
  });

  (async function init() {
    const {data,error}=await db.auth.getSession();
    if(error) {
      console.error(error);
      showLogin();
      return;
    }
    if(data.session?.user) {
      try {
        state.user=data.session.user;
        await loadProfile(state.user);
        showApp();
      } catch(e) {
        console.error(e);
        await db.auth.signOut();
        showLogin();
        $("login-error").textContent=errText(e);
      }
    } else {
      showLogin();
    }
  })();
})();
