import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const fromBase64 = (value: string) => Uint8Array.from(atob(value), (character) => character.charCodeAt(0));

async function decryptSecret(payload: string) {
  const bytes = fromBase64(payload);
  const rawKey = fromBase64(Deno.env.get('PAYMENT_CREDENTIALS_ENCRYPTION_KEY') ?? '');
  if (rawKey.length !== 32 || bytes.length < 29) throw new Error('Payment encryption is not configured.');
  const key = await crypto.subtle.importKey('raw', rawKey, 'AES-GCM', false, ['decrypt']);
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, key, bytes.slice(12)));
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return Response.json({ error: 'Use POST.' }, { status: 405, headers: corsHeaders });
  try {
    const { orderId, sessionId, tableCode } = await request.json();
    if (typeof orderId !== 'string' || typeof sessionId !== 'string' || typeof tableCode !== 'string') {
      return Response.json({ error: 'Order and table details are required.' }, { status: 400, headers: corsHeaders });
    }
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: order } = await admin.from('orders').select('id, restaurant_id, table_id, session_id, total, payment_method, payment_status').eq('id', orderId).maybeSingle();
    if (!order || order.session_id !== sessionId || order.payment_method !== 'razorpay' || order.payment_status !== 'pending') {
      return Response.json({ error: 'This order is not available for payment.' }, { status: 404, headers: corsHeaders });
    }
    const { data: table } = await admin.from('dining_tables').select('public_code').eq('id', order.table_id).maybeSingle();
    if (!table || table.public_code !== tableCode) return Response.json({ error: 'This table does not match the order.' }, { status: 403, headers: corsHeaders });
    const { data: account } = await admin.from('restaurant_razorpay_accounts').select('razorpay_key_id, razorpay_secret_encrypted, is_configured').eq('restaurant_id', order.restaurant_id).maybeSingle();
    if (!account?.is_configured) return Response.json({ error: 'Online payments are not configured for this restaurant.' }, { status: 503, headers: corsHeaders });
    const secret = await decryptSecret(account.razorpay_secret_encrypted);
    const amount = Math.round(Number(order.total) * 100);
    if (!Number.isSafeInteger(amount) || amount < 100) return Response.json({ error: 'Order total is invalid.' }, { status: 400, headers: corsHeaders });
    const upstream = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: { Authorization: `Basic ${btoa(`${account.razorpay_key_id}:${secret}`)}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount, currency: 'INR', receipt: order.id, notes: { restaurant_order_id: order.id } }),
    });
    const gatewayOrder = await upstream.json();
    if (!upstream.ok || typeof gatewayOrder.id !== 'string') return Response.json({ error: 'Razorpay could not start checkout. Please retry or pay at the counter.' }, { status: 502, headers: corsHeaders });
    const { error: saveError } = await admin.from('orders').update({ razorpay_order_id: gatewayOrder.id }).eq('id', order.id).eq('payment_status', 'pending');
    if (saveError) throw saveError;
    return Response.json({ keyId: account.razorpay_key_id, gatewayOrderId: gatewayOrder.id, amount, currency: 'INR', restaurantOrderId: order.id }, { headers: { ...corsHeaders, 'Cache-Control': 'no-store' } });
  } catch {
    return Response.json({ error: 'Could not start secure checkout. Please try again.' }, { status: 500, headers: corsHeaders });
  }
});
