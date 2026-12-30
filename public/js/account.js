// /account/booking/:id: pay with Razorpay Checkout, then let the server verify the signature.
(() => {
  const btn = document.getElementById('payBtn');
  const msg = document.getElementById('payMsg');
  if (!btn) return;
  const id = btn.dataset.booking;
  const label = btn.textContent;
  const say = (text) => { msg.textContent = text; msg.hidden = !text; };
  const busy = (on, text) => { btn.disabled = on; btn.textContent = on ? text : label; };
  const post = (path, body) => fetch(`/account/booking/${id}/${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}), credentials: 'same-origin',
  }).then(async r => ({ ok: r.ok, data: await r.json().catch(() => ({})) }));

  btn.addEventListener('click', async () => {
    say('');
    if (!window.Razorpay) { say('The payment window could not load. Please check your connection and try again.'); return; }
    busy(true, 'Opening payment…');
    const { ok, data } = await post('order');
    if (data.paid) { location.reload(); return; }
    if (!ok) { busy(false); say(data.error || 'Could not start the payment. Please try again.'); return; }
    const rzp = new window.Razorpay({
      key: data.key, order_id: data.order_id, amount: data.amount, currency: data.currency,
      name: data.name, description: data.description, image: '/img/logo.png', prefill: data.prefill,
      theme: { color: '#4f5b35' },
      handler: async (resp) => {
        busy(true, 'Confirming your payment…');
        const v = await post('verify', resp);
        if (v.ok && v.data.paid) location.href = `/account/booking/${id}?msg=${encodeURIComponent('Payment received. You are booked! The Google Meet link is on its way to your email.')}`;
        else { busy(false); say((v.data.error || 'We could not confirm the payment.') + ' If money was taken, it will show here within a few minutes, or message us on WhatsApp.'); }
      },
      modal: { ondismiss: () => busy(false) },
    });
    rzp.on('payment.failed', (r) => { busy(false); say(`Payment failed: ${r.error?.description || 'please try again'}.`); });
    rzp.open();
  });
})();
