
async function showOrderDetails(id) {
  const {data:order,error}=await db.from("orders")
    .select("*").eq("id",id).single();

  if(error)return fail("Could not load order",error);

  const [{data:items,error:itemError},{data:customer,error:customerError}]=await Promise.all([
    db.from("order_items").select("*").eq("order_id",id),
    db.from("customers").select("*").eq("id",order.customer_id).maybeSingle()
  ]);

  if(itemError)return fail("Could not load order items",itemError);
  if(customerError)return fail("Could not load customer",customerError);

  state.selectedOrder=order;

  const hasLocation =
    order.customer_latitude !== null &&
    order.customer_latitude !== undefined &&
    order.customer_longitude !== null &&
    order.customer_longitude !== undefined &&
    Number.isFinite(Number(order.customer_latitude)) &&
    Number.isFinite(Number(order.customer_longitude));

  const locationSection = can("owner") && hasLocation
    ? `
      <section class="panel">
        <h2>Customer Location</h2>
        <p><b>Location:</b> Shared by customer</p>
        <p><b>Latitude:</b> ${esc(order.customer_latitude)}</p>
        <p><b>Longitude:</b> ${esc(order.customer_longitude)}</p>
        <p><b>Shared At:</b> ${esc(dateText(order.location_shared_at))}</p>
        <a
          href="https://www.google.com/maps?q=${encodeURIComponent(order.customer_latitude)},${encodeURIComponent(order.customer_longitude)}"
          target="_blank"
          rel="noopener noreferrer"
          class="primary"
          style="display:inline-block;text-decoration:none;text-align:center;padding:12px 18px;border-radius:8px;margin-top:8px"
        >📍 View Customer Location on Google Maps</a>
      </section>`
    : can("owner")
      ? `<section class="panel">
          <h2>Customer Location</h2>
          <p class="muted">Customer has not shared a location for this order.</p>
        </section>`
      : "";

  pageShell("Order Details",`
    <section class="panel">
      <h2>${esc(order.order_code||("Order #"+order.id))}</h2>
      <p><b>Customer:</b> ${esc(customer?.full_name||"—")}</p>
      <p><b>Phone:</b> ${esc(customer?.phone||"—")}</p>
      <p><b>Address:</b> ${esc(customer?.address||"—")}</p>
      <p><b>Order Date:</b> ${esc(dateText(order.order_date))}</p>

      ${scheduleDetails(order)}

      <h3>Order Items</h3>
      ${(items||[]).map(x=>`
        <div class="list-card">
          <b>${esc(x.garment_name)}</b>
          <span>${num(x.quantity)||1} × ${money(x.unit_price)} = ${money(x.line_total)}</span>
        </div>
      `).join("")||"<p>No items found.</p>"}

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
    </section>

    ${locationSection}
  `);
}
