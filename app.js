
/* FIXWASH | FIXHUB - Updated app.js | Bangladesh Time */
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
    user:null, profile:null, page:"dashboard",
    customers:[], services:[], orders:[], orderItems:[], selectedOrder:null, settings:null
  };

  const money = n => "৳" + Number(n || 0).toLocaleString("en-BD",{maximumFractionDigits:2});
  const num = v => Number(v || 0);
  const esc = v => String(v ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const errText = e => e?.message || String(e || "Unknown error");

  function dhakaParts(date=new Date()) {
    const p = new Intl.DateTimeFormat("en-CA",{
      timeZone:TZ,year:"numeric",month:"2-digit",day:"2-digit",
      hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"
    }).formatToParts(date);
    const o={};
    p.forEach(x=>{if(x.type!=="literal")o[x.type]=x.value;});
    return o;
  }
  function dhakaToday() {
    const p=dhakaParts();
    return `${p.year}-${p.month}-${p.day}`;
  }
  function dateOnlyText(v) {
    if(!v) return "—";
    const [y,m,d]=String(v).slice(0,10).split("-").map(Number);
    return new Date(Date.UTC(y,m-1,d,6)).toLocaleDateString("en-GB",{
      timeZone:TZ,day:"2-digit",month:"short",year:"numeric"
    });
  }
  function dateText(v) {
    if(!v) return "—";
    const d=new Date(v);
    if(Number.isNaN(d.getTime())) return String(v);
    return d.toLocaleString("en-GB",{
      timeZone:TZ,day:"2-digit",month:"short",year:"numeric",
      hour:"numeric",minute:"2-digit",hour12:true
    })+" (BDT)";
  }
  function scheduleText(label) {
    const map={
      "Morning (10 AM - 12 PM)":"10:00 AM – 12:00 PM",
      "Afternoon (3 PM - 5 PM)":"3:00 PM – 5:00 PM",
      "Evening (7 PM - 9 PM)":"7:00 PM – 9:00 PM"
    };
    return map[label] || label || "Not set";
  }
  function calculateSchedule(pickupLabel,deliveryType) {
    const slots=[
      {label:"Morning (10 AM - 12 PM)",hour:10},
      {label:"Afternoon (3 PM - 5 PM)",hour:15},
      {label:"Evening (7 PM - 9 PM)",hour:19}
    ];
    const selected=slots.find(s=>s.label===pickupLabel);
    if(!selected) return null;

    const p=dhakaParts();
    const now=new Date(Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second));
    let pickup=new Date(Date.UTC(+p.year,+p.month-1,+p.day,selected.hour,0,0));
    if(pickup<=now) pickup.setUTCDate(pickup.getUTCDate()+1);

    const hours=deliveryType==="priority"?24:36;
    const due=new Date(pickup.getTime()+hours*3600000);

    for(let day=0;day<5;day++){
      const d=new Date(due);
      d.setUTCDate(d.getUTCDate()+day);
      for(const slot of slots){
        const candidate=new Date(Date.UTC(
          d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate(),slot.hour,0,0
        ));
        if(candidate>=due){
          const y=candidate.getUTCFullYear();
          const m=String(candidate.getUTCMonth()+1).padStart(2,"0");
          const dayText=String(candidate.getUTCDate()).padStart(2,"0");
          return {
            pickup_date:`${pickup.getUTCFullYear()}-${String(pickup.getUTCMonth()+1).padStart(2,"0")}-${String(pickup.getUTCDate()).padStart(2,"0")}`,
            expected_delivery_date:`${y}-${m}-${dayText}`,
            expected_delivery_schedule:slot.label
          };
        }
      }
    }
    return null;
  }
  function scheduleDetails(order) {
    const pickupDate=dateOnlyText(order.pickup_date);
    const deliveryDate=dateOnlyText(order.expected_delivery_date);
    const pickupTime=scheduleText(order.pickup_schedule);
    const deliveryTime=scheduleText(order.expected_delivery_schedule);
    return `
      <section class="panel">
        <h2>Pickup & Delivery Schedule</h2>
        <p><b>Pickup Date:</b> ${esc(pickupDate)}</p>
        <p><b>Pickup Time:</b> ${esc(pickupTime)}</p>
        <p><b>Expected Delivery Date:</b> ${esc(deliveryDate)}</p>
        <p><b>Expected Delivery Time:</b> ${esc(deliveryTime)}</p>
        <p><b>Delivery Type:</b> ${esc(order.delivery_type==="priority"?"Priority (24 hours)":"Standard (36 hours)")}</p>
        <small class="muted">All times are Bangladesh Time (UTC+6).</small>
      </section>`;
  }

  function notice(message,type="success") {
    const loginView=$("login-view");
    const loginError=$("login-error");
    if(loginView && !loginView.classList.contains("hidden") && loginError) {
      loginError.textContent=message;
      loginError.style.display="block";
      return;
    }
    const el=$("notice");
    if(!el)return;
    el.textContent=message;
    el.className="notice "+(type==="error"?"error":"success");
    el.classList.remove("hidden");
    window.scrollTo({top:0,behavior:"smooth"});
  }
  function clearNotice() {
    const el=$("notice");
    if(el){el.textContent="";el.className="notice hidden";}
    const loginError=$("login-error");
    if(loginError){loginError.textContent="";loginError.style.display="none";}
  }
  function fail(context,error) {
    console.error(context,error);
    notice(context+": "+errText(error),"error");
  }
  function pageShell(title,html) {
    state.page=title.toLowerCase().replace(/\s+/g,"-");
    $("page-title").textContent=title;
    $("page-content").innerHTML=html;
    clearNotice();
  }
  function field(label,html,extra="") {
    return `<label class="field">${label}${html}${extra}</label>`;
  }
  function input(id,type="text",placeholder="",value="") {
    return `<input id="${id}" type="${type}" placeholder="${esc(placeholder)}" value="${esc(value)}">`;
  }
  function selectOptions(rows,valueKey,labelKey,selected="") {
    return rows.map(r=>`<option value="${esc(r[valueKey])}" ${String(r[valueKey])===String(selected)?"selected":""}>${esc(r[labelKey])}</option>`).join("");
  }
  function statusPill(v) {
    return `<span class="pill">${esc(String(v||"pending").replaceAll("_"," "))}</span>`;
  }
  function actionButton(label,action,id,cls="ghost") {
    return `<button type="button" class="${cls}" data-action="${action}" data-id="${esc(id)}">${label}</button>`;
  }
  function can(...roles) {return roles.includes(state.profile?.role);}

  async function loadProfile(user) {
    const {data,error}=await db.from("profiles").select("*").eq("id",user.id).maybeSingle();
    if(error)throw error;
    if(!data)throw new Error("Your account has no profile row.");
    if(data.active===false)throw new Error("This staff account is inactive.");
    state.profile=data;
  }
  function showLogin() {
    $("login-view").classList.remove("hidden");
    $("app-view").classList.add("hidden");
  }
  function showApp() {
    $("login-view").classList.add("hidden");
    $("app-view").classList.remove("hidden");
    $("user-name").textContent=state.profile?.full_name||state.user?.email||"User";
    $("user-role").textContent=state.profile?.role||"staff";
    $("today").textContent=dateOnlyText(dhakaToday());
    buildNav();
    openPage("dashboard");
  }
  function buildNav() {
    const role=state.profile?.role;
    const items=[
      ["dashboard","Dashboard",["owner","operator","rider"]],
      ["customers","Customers",["owner","operator"]],
      ["services","Services & Prices",["owner","operator"]],
      ["orders","Orders",["owner","operator","rider"]],
      ["payments","Payments",["owner","operator"]],
      ["delivery","Delivery",["owner","operator","rider"]],
      ["expenses","Expenses",["owner","operator"]],
      ["settings","Business Settings",["owner"]]
    ];
    $("nav").innerHTML=items.filter(x=>x[2].includes(role)).map(x=>
      `<button type="button" class="nav-link ${state.page===x[0]?"active":""}" data-page="${x[0]}">${x[1]}</button>`
    ).join("");
  }
  async function openPage(page) {
    clearNotice();state.selectedOrder=null;buildNav();
    try {
      if(page==="dashboard")return await showDashboard();
      if(page==="customers")return await showCustomers();
      if(page==="services")return await showServices();
      if(page==="orders")return await showOrders();
      if(page==="payments")return await showPayments();
      if(page==="delivery")return await showDelivery();
      if(page==="expenses")return await showExpenses();
      if(page==="settings")return await showSettings();
      await showDashboard();
    } catch(e){fail("Could not load "+page,e);}
  }

  async function showDashboard() {
    const [o,c,s,e]=await Promise.all([
      db.from("orders").select("id,total_amount,paid_amount,due_amount,order_status,payment_status,order_date,order_code"),
      db.from("customers").select("id",{count:"exact",head:true}),
      db.from("services").select("id",{count:"exact",head:true}).eq("active",true),
      db.from("business_expenses").select("amount")
    ]);
    for(const r of [o,c,s,e])if(r.error)throw r.error;
    const orders=o.data||[];
    const revenue=orders.reduce((a,x)=>a+num(x.paid_amount),0);
    const due=orders.reduce((a,x)=>a+num(x.due_amount),0);
    const expenses=(e.data||[]).reduce((a,x)=>a+num(x.amount),0);
    pageShell("Dashboard",`
      <div class="stat-grid">
        <article class="stat-card"><small>Total Orders</small><h2>${orders.length}</h2></article>
        <article class="stat-card"><small>Customers</small><h2>${c.count||0}</h2></article>
        <article class="stat-card"><small>Collected</small><h2>${money(revenue)}</h2></article>
        <article class="stat-card"><small>Outstanding Due</small><h2>${money(due)}</h2></article>
        <article class="stat-card"><small>Active Services</small><h2>${s.count||0}</h2></article>
        <article class="stat-card"><small>Recorded Expenses</small><h2>${money(expenses)}</h2></article>
      </div>
      <section class="panel"><h2>Quick actions</h2><div class="actions">
        ${can("owner","operator")?'<button class="primary" data-page="orders">Create Order</button><button class="ghost" data-page="customers">Add Customer</button>':""}
        <button class="ghost" data-page="delivery">Delivery</button>
      </div></section>
      <section class="panel"><h2>Recent Orders</h2><p class="muted">Latest order activity</p>
      ${orders.slice().sort((a,b)=>new Date(b.order_date)-new Date(a.order_date)).slice(0,5).map(x=>
        `<div class="list-card"><b>${esc(x.order_code||"Order")}</b><span>${money(x.total_amount)} · ${esc(x.order_status)}</span></div>`
      ).join("")||"<p>No orders yet.</p>"}</section>`);
  }

  async function getCustomers() {
    const {data,error}=await db.from("customers").select("*").order("created_at",{ascending:false});
    if(error)throw error;state.customers=data||[];return state.customers;
  }
  async function showCustomers() {
    const rows=await getCustomers();
    pageShell("Customers",`
      <section class="panel"><h2>Add Customer</h2><form id="customer-form" class="form-grid">
        ${field("Full name",input("c-name","text","Customer name"))}
        ${field("Phone",input("c-phone","tel","01XXXXXXXXX"))}
        ${field("Address",input("c-address","text","Area / full address"))}
        ${field("Notes",input("c-notes","text","Optional"))}
        <label class="check"><input id="c-guest" type="checkbox"> Guest customer</label>
        <button class="primary" type="submit">Save Customer</button>
      </form></section>
      <section class="panel"><h2>Customer List (${rows.length})</h2>${field("Search",input("customer-search","search","Search name or phone"))}
      <div id="customer-list">${customerRows(rows)}</div></section>`);
    $("customer-form").addEventListener("submit",addCustomer);
    $("customer-search").addEventListener("input",e=>
      $("customer-list").innerHTML=customerRows(rows.filter(x=>(x.full_name+" "+x.phone).toLowerCase().includes(e.target.value.toLowerCase())))
    );
  }
  function customerRows(rows) {
    return rows.map(x=>`<div class="list-card"><div><b>${esc(x.full_name)}</b><small>${esc(x.phone||"No phone")} · ${esc(x.customer_code||"")}</small><small>${esc(x.address||"")}</small></div></div>`).join("")||"<p>No customers found.</p>";
  }
  async function addCustomer(e) {
    e.preventDefault();
    const payload={full_name:$("c-name").value.trim(),phone:$("c-phone").value.trim(),address:$("c-address").value.trim(),notes:$("c-notes").value.trim()||null,is_guest:$("c-guest").checked};
    if(!payload.full_name)return notice("Customer name is required.","error");
    const {error}=await db.from("customers").insert(payload);
    if(error)return fail("Could not save customer",error);
    notice("Customer added successfully.");showCustomers();
  }

  async function getServices() {
    const {data,error}=await db.from("services").select("*").order("item_name");
    if(error)throw error;state.services=data||[];return state.services;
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
      ${rows.map(x=>`<div class="list-card"><div><b>${esc(x.item_name)}</b><small>${money(x.price)}</small></div><div>${statusPill(x.active?"active":"inactive")} ${actionButton(x.active?"Deactivate":"Activate","toggle-service",x.id,"ghost")}</div></div>`).join("")||"<p>No services yet.</p>"}</section>`);
    $("service-form").addEventListener("submit",addService);
  }
  async function addService(e) {
    e.preventDefault();
    const item_name=$("s-name").value.trim(),price=num($("s-price").value);
    if(!item_name||price<0)return notice("Enter a valid service name and price.","error");
    const {error}=await db.from("services").insert({item_name,price,active:true});
    if(error)return fail("Could not add service",error);
    notice("Service added.");showServices();
  }
  async function toggleService(id) {
    const item=state.services.find(x=>String(x.id)===String(id));
    if(!item)return;
    const {error}=await db.from("services").update({active:!item.active}).eq("id",id);
    if(error)return fail("Could not update service",error);
    showServices();
  }

  async function showOrders() {
    const [customers,services]=await Promise.all([getCustomers(),getServices()]);
    const {data,error}=await db.from("orders").select("*").order("created_at",{ascending:false});
    if(error)throw error;
    state.orders=data||[];
    pageShell("Orders",`
      <section class="panel"><h2>Create New Order</h2>
        <form id="order-form" class="form-grid">
          ${field("Customer",`<select id="o-customer" required><option value="">Select customer</option>${selectOptions(customers,"id","full_name")}</select>`)}
          ${field("Pickup Schedule",`<select id="o-pickup" required>
            <option value="">Select pickup time</option>
            <option value="Morning (10 AM - 12 PM)">Morning (10 AM - 12 PM)</option>
            <option value="Afternoon (3 PM - 5 PM)">Afternoon (3 PM - 5 PM)</option>
            <option value="Evening (7 PM - 9 PM)">Evening (7 PM - 9 PM)</option>
          </select>`)}
          ${field("Delivery Type",`<select id="o-delivery-type"><option value="standard">Standard (36 hours)</option><option value="priority">Priority (24 hours)</option></select>`)}
          ${field("Garment",`<select id="o-service"><option value="">Select garment</option>${selectOptions(services.filter(x=>x.active),"id","item_name")}</select>`)}
          ${field("Quantity",input("o-qty","number","1","1"))}
          ${field("Notes",input("o-notes","text","Optional"))}
          <div id="o-schedule-preview" class="muted">Select pickup schedule to preview delivery time.</div>
          <button class="primary" type="submit">Create Order</button>
        </form>
      </section>
      <section class="panel"><h2>Order List (${state.orders.length})</h2>
        ${state.orders.map(x=>`<div class="list-card">
          <div><b>${esc(x.order_code||("Order #"+x.id))}</b>
          <small>${esc(customers.find(c=>String(c.id)===String(x.customer_id))?.full_name||"Customer")} · ${money(x.total_amount)}</small>
          <small>Pickup: ${esc(dateOnlyText(x.pickup_date))} · ${esc(scheduleText(x.pickup_schedule))}</small>
          <small>Delivery: ${esc(dateOnlyText(x.expected_delivery_date))} · ${esc(scheduleText(x.expected_delivery_schedule))}</small></div>
          <div>${statusPill(x.order_status)} ${actionButton("Details","order-details",x.id)}</div>
        </div>`).join("")||"<p>No orders found.</p>"}
      </section>`);
    const preview=()=>{
      const result=calculateSchedule($("o-pickup").value,$("o-delivery-type").value);
      $("o-schedule-preview").innerHTML=result?
        `<b>Expected Pickup:</b> ${dateOnlyText(result.pickup_date)} · ${esc(scheduleText($("o-pickup").value))}<br><b>Expected Delivery:</b> ${dateOnlyText(result.expected_delivery_date)} · ${esc(scheduleText(result.expected_delivery_schedule))}<br><small>Bangladesh Time (UTC+6)</small>`:
        "Select pickup schedule to preview delivery time.";
    };
    $("o-pickup").addEventListener("change",preview);
    $("o-delivery-type").addEventListener("change",preview);
    $("order-form").addEventListener("submit",createOrder);
  }

  async function createOrder(e) {
    e.preventDefault();
    const customer_id=$("o-customer").value;
    const service=state.services.find(x=>String(x.id)===$("o-service").value);
    const quantity=Math.max(1,parseInt($("o-qty").value||"1",10));
    const pickup_schedule=$("o-pickup").value;
    const delivery_type=$("o-delivery-type").value;
    const schedule=calculateSchedule(pickup_schedule,delivery_type);
    if(!customer_id||!service||!schedule)return notice("Customer, garment and pickup schedule select করো।","error");

    const total=num(service.price)*quantity;
    const payload={
      customer_id,
      order_date:new Date().toISOString(),
      total_amount:total,
      paid_amount:0,
      due_amount:total,
      payment_status:"unpaid",
      order_status:"pending",
      delivery_status:"pending",
      delivery_type,
      pickup_schedule,
      pickup_date:schedule.pickup_date,
      expected_delivery_date:schedule.expected_delivery_date,
      expected_delivery_schedule:schedule.expected_delivery_schedule,
      notes:$("o-notes").value.trim()||null
    };
    const {data,error}=await db.from("orders").insert(payload).select("*").single();
    if(error)return fail("Could not create order",error);
    const itemPayload={
      order_id:data.id,
      garment_name:service.item_name,
      unit_price:num(service.price),
      quantity
    };
    const itemResult=await db.from("order_items").insert(itemPayload);
    if(itemResult.error){
      notice("Order created, but item could not be saved: "+errText(itemResult.error),"error");
      return;
    }
    notice("Order created successfully.");
    showOrders();
  }

  async function showOrderDetails(id) {
    const {data:order,error}=await db.from("orders").select("*").eq("id",id).single();
    if(error)return fail("Could not load order",error);
    const [{data:items,error:itemError},{data:customer,error:customerError}]=await Promise.all([
      db.from("order_items").select("*").eq("order_id",id),
      db.from("customers").select("*").eq("id",order.customer_id).maybeSingle()
    ]);
    if(itemError)return fail("Could not load order items",itemError);
    if(customerError)return fail("Could not load customer",customerError);
    state.selectedOrder=order;
    pageShell("Order Details",`
      <section class="panel">
        <h2>${esc(order.order_code||("Order #"+order.id))}</h2>
        <p><b>Customer:</b> ${esc(customer?.full_name||"—")}</p>
        <p><b>Phone:</b> ${esc(customer?.phone||"—")}</p>
        <p><b>Address:</b> ${esc(customer?.address||"—")}</p>
        <p><b>Order Date:</b> ${esc(dateText(order.order_date))}</p>
        ${scheduleDetails(order)}
        <h3>Order Items</h3>
        ${(items||[]).map(x=>`<div class="list-card"><b>${esc(x.garment_name)}</b><span>${num(x.quantity)||1} × ${money(x.unit_price)} = ${money(x.line_total)}</span></div>`).join("")||"<p>No items found.</p>"}
        <hr>
        <p><b>Total:</b> ${money(order.total_amount)}</p>
        <p><b>Paid:</b> ${money(order.paid_amount)}</p>
        <p><b>Due:</b> ${money(order.due_amount)}</p>
        <p><b>Order Status:</b> ${statusPill(order.order_status)}</p>
        <p><b>Payment Status:</b> ${statusPill(order.payment_status)}</p>
        <p><b>Delivery Status:</b> ${statusPill(order.delivery_status)}</p>
        <div class="actions">
          ${can("owner","operator")?`<button class="ghost" data-action="receive-payment" data-id="${order.id}">Receive Payment</button>`:""}
          <button class="ghost" data-page="orders">Back to Orders</button>
        </div>
      </section>`);
  }

  async function showPayments() {
    const {data,error}=await db.from("orders").select("id,order_code,customer_id,total_amount,paid_amount,due_amount,payment_status").order("created_at",{ascending:false});
    if(error)throw error;
    const customers=await getCustomers();
    pageShell("Payments",`
      <section class="panel"><h2>Receive Payment</h2>
        <form id="payment-form" class="form-grid">
          ${field("Order",`<select id="p-order" required><option value="">Select order</option>${(data||[]).filter(x=>num(x.due_amount)>0).map(x=>`<option value="${x.id}">${esc(x.order_code||"Order #"+x.id)} — ${esc(customers.find(c=>String(c.id)===String(x.customer_id))?.full_name||"Customer")} — Due ${money(x.due_amount)}</option>`).join("")}</select>`)}
          ${field("Amount (৳)",input("p-amount","number","Amount"))}
          ${field("Payment Method",`<select id="p-method"><option value="cash">Cash</option><option value="bkash">bKash</option><option value="nagad">Nagad</option><option value="bank">Bank</option></select>`)}
          <button class="primary" type="submit">Save Payment</button>
        </form>
      </section>
      <section class="panel"><h2>Order Payment Summary</h2>
      ${(data||[]).map(x=>`<div class="list-card"><b>${esc(x.order_code||"Order #"+x.id)}</b><span>Paid ${money(x.paid_amount)} · Due ${money(x.due_amount)}</span></div>`).join("")}</section>`);
    $("payment-form").addEventListener("submit",receivePayment);
  }

  async function receivePayment(e) {
    e.preventDefault();
    const orderId=$("p-order").value,amount=num($("p-amount").value);
    if(!orderId||amount<=0)return notice("Select an order and enter a valid amount.","error");
    const {data:order,error}=await db.from("orders").select("*").eq("id",orderId).single();
    if(error)return fail("Could not find order",error);
    if(amount>num(order.due_amount))return notice("Payment cannot be greater than due amount.","error");
    const paid=num(order.paid_amount)+amount;
    const due=Math.max(0,num(order.total_amount)-paid);
    const {error:updateError}=await db.from("orders").update({
      paid_amount:paid,due_amount:due,
      payment_status:due===0?"paid":"partial"
    }).eq("id",orderId);
    if(updateError)return fail("Could not update payment",updateError);
    const {error:paymentError}=await db.from("payments").insert({
      order_id:orderId,amount,payment_method:$("p-method").value,
      payment_date:new Date().toISOString()
    });
    if(paymentError)return fail("Payment total updated, but payment record failed",paymentError);
    notice("Payment saved successfully.");showPayments();
  }

  async function showDelivery() {
    const {data,error}=await db.from("orders")
      .select("id,order_code,customer_id,delivery_status,order_status,pickup_schedule,pickup_date,expected_delivery_date,expected_delivery_schedule,delivery_type")
      .order("created_at",{ascending:false});
    if(error)throw error;
    const customers=await getCustomers();
    const rows=data||[];
    pageShell("Delivery Tasks",`
      <section class="panel"><h2>Pickup & Delivery Schedule</h2>
        <p class="muted">All timings are Bangladesh Time (UTC+6).</p>
        ${rows.map(x=>`
          <article class="list-card">
            <div>
              <b>${esc(x.order_code||"Order #"+x.id)}</b>
              <small>${esc(customers.find(c=>String(c.id)===String(x.customer_id))?.full_name||"Customer")}</small>
              <small><b>Pickup:</b> ${esc(dateOnlyText(x.pickup_date))} · ${esc(scheduleText(x.pickup_schedule))}</small>
              <small><b>Expected Delivery:</b> ${esc(dateOnlyText(x.expected_delivery_date))} · ${esc(scheduleText(x.expected_delivery_schedule))}</small>
              <small><b>Type:</b> ${x.delivery_type==="priority"?"Priority (24 hours)":"Standard (36 hours)"}</small>
              <small><b>Status:</b> ${esc(x.delivery_status||"pending")}</small>
            </div>
            <div>${actionButton("Update","delivery-update",x.id,"ghost")}</div>
          </article>`).join("")||"<p>No delivery tasks.</p>"}
      </section>`);
  }

  async function updateDelivery(id) {
    const {data,error}=await db.from("orders").select("delivery_status").eq("id",id).single();
    if(error)return fail("Could not load delivery status",error);
    const statuses=["pending","pickup_assigned","picked_up","processing","ready","out_for_delivery","delivered"];
    const current=statuses.includes(data.delivery_status)?data.delivery_status:"pending";
    const next=prompt("Enter delivery status:\n"+statuses.join("\n"),current);
    if(!next)return;
    if(!statuses.includes(next))return notice("Invalid delivery status.","error");
    const {error:updateError}=await db.from("orders").update({delivery_status:next}).eq("id",id);
    if(updateError)return fail("Could not update delivery",updateError);
    notice("Delivery status updated.");showDelivery();
  }

  async function showExpenses() {
    const {data,error}=await db.from("business_expenses").select("*").order("expense_date",{ascending:false});
    if(error)throw error;
    pageShell("Expenses",`
      <section class="panel"><h2>Add Expense</h2>
        <form id="expense-form" class="form-grid">
          ${field("Category",input("e-category","text","Packaging, Transport..."))}
          ${field("Description",input("e-description","text","Expense details"))}
          ${field("Amount (৳)",input("e-amount","number","Amount"))}
          ${field("Date",input("e-date","date", "",dhakaToday()))}
          <button class="primary" type="submit">Save Expense</button>
        </form>
      </section>
      <section class="panel"><h2>Expense History</h2>
        ${(data||[]).map(x=>`<div class="list-card"><div><b>${esc(x.category)}</b><small>${esc(x.description||"")}</small><small>${esc(dateOnlyText(x.expense_date))}</small></div><b>${money(x.amount)}</b></div>`).join("")||"<p>No expenses recorded.</p>"}
      </section>`);
    $("expense-form").addEventListener("submit",addExpense);
  }

  async function addExpense(e) {
    e.preventDefault();
    const amount=num($("e-amount").value);
    if(!$("e-category").value.trim()||amount<=0)return notice("Enter category and a valid amount.","error");
    const {error}=await db.from("business_expenses").insert({
      category:$("e-category").value.trim(),
      description:$("e-description").value.trim()||null,
      amount,
      expense_date:$("e-date").value||dhakaToday(),
      recorded_by:state.user.id
    });
    if(error)return fail("Could not save expense",error);
    notice("Expense saved.");showExpenses();
  }

  async function showSettings() {
    const {data,error}=await db.from("business_settings").select("*").limit(1).maybeSingle();
    if(error)throw error;
    state.settings=data||{};
    const s=state.settings;
    pageShell("Business Settings",`
      <section class="panel"><h2>Business Information</h2>
        <form id="settings-form" class="form-grid">
          ${field("Business Name",input("set-name","text","FIXWASH",s.business_name||"FIXWASH"))}
          ${field("Parent Brand",input("set-parent","text","FIXHUB",s.parent_brand||"FIXHUB"))}
          ${field("Phone",input("set-phone","tel","Phone",s.phone||""))}
          ${field("Service Area",input("set-area","text","Moghbazar",s.service_area||""))}
          ${field("Minimum Order (৳)",input("set-min","number","100",s.minimum_order??100))}
          ${field("Standard Delivery Hours",input("set-standard","number","36",s.standard_delivery_hours??36))}
          ${field("Priority Delivery Hours",input("set-priority","number","24",s.priority_delivery_hours??24))}
          ${field("Priority Charge (৳)",input("set-charge","number","30",s.priority_charge??30))}
          ${field("Delivery Charge (৳)",input("set-delivery","number","60",s.delivery_charge??60))}
          <button class="primary" type="submit">Save Settings</button>
        </form>
      </section>`);
    $("settings-form").addEventListener("submit",saveSettings);
  }

  async function saveSettings(e) {
    e.preventDefault();
    const payload={
      business_name:$("set-name").value.trim(),
      parent_brand:$("set-parent").value.trim(),
      phone:$("set-phone").value.trim(),
      service_area:$("set-area").value.trim(),
      minimum_order:num($("set-min").value),
      standard_delivery_hours:num($("set-standard").value),
      priority_delivery_hours:num($("set-priority").value),
      priority_charge:num($("set-charge").value),
      delivery_charge:num($("set-delivery").value)
    };
    let result;
    if(state.settings?.id)result=await db.from("business_settings").update(payload).eq("id",state.settings.id);
    else result=await db.from("business_settings").insert(payload);
    if(result.error)return fail("Could not save settings",result.error);
    notice("Business settings saved.");showSettings();
  }

  async function updateOrderStatus(id,status) {
    const {error}=await db.from("orders").update({order_status:status}).eq("id",id);
    if(error)return fail("Could not update order status",error);
    notice("Order status updated.");showOrders();
  }

  document.addEventListener("click",e=>{
    const page=e.target.closest("[data-page]");
    if(page){openPage(page.dataset.page);return;}
    const action=e.target.closest("[data-action]");
    if(!action)return;
    const id=action.dataset.id;
    switch(action.dataset.action){
      case "order-details":showOrderDetails(id);break;
      case "toggle-service":toggleService(id);break;
      case "receive-payment":openPage("payments");break;
      case "delivery-update":updateDelivery(id);break;
    }
  });

  async function login(e) {
    e.preventDefault();
    clearNotice();
    const email=$("email")?.value.trim() || "";
    const password=$("password")?.value || "";
    if(!email || !password)return notice("Email and password are required.","error");
    const button=$("login-form")?.querySelector('button[type="submit"]');
    if(button){button.disabled=true;button.textContent="Signing in...";}
    try {
      const {data,error}=await db.auth.signInWithPassword({email,password});
      if(error)return notice(errText(error),"error");
      state.user=data.user;
      await loadProfile(state.user);
      showApp();
    } catch(err) {
      state.user=null;
      state.profile=null;
      await db.auth.signOut();
      notice("Login failed: "+errText(err),"error");
    } finally {
      if(button){button.disabled=false;button.textContent="Sign in";}
    }
  }

  async function logout() {
    await db.auth.signOut();
    state.user=null;state.profile=null;
    showLogin();
  }

  async function init() {
    $("login-form")?.addEventListener("submit",login);
    $("logout")?.addEventListener("click",logout);
    const {data,error}=await db.auth.getSession();
    if(error)return fail("Could not check login session",error);
    if(data.session?.user){
      state.user=data.session.user;
      try{await loadProfile(state.user);showApp();}
      catch(e){fail("Profile loading failed",e);await db.auth.signOut();showLogin();}
    }else showLogin();
  }

  init();
})();
