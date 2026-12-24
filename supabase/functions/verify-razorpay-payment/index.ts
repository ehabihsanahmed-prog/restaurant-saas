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

async function signature(secret: string, message: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const bytes = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message)));
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return Response.json({ error: 'Use POST.' }, { status: 405, headers: corsHeaders });
  try {
    const { orderId, sessionId, tableCode, gatewayOrderId, paymentId, paymentSignature } = await request.json();
    if (![orderId, sessionId, tableCode, gatewayOrderId, paymentId, paymentSignature].every((value) => typeof value === 'string')) {
      return Response.json({ error: 'Payment confirmation is incomplete.' }, { status: 400, headers: corsHeaders });
    }
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: order } = await admin.from('orders').select('id, restaurant_id, table_id, session_id, total, payment_method, payment_status, razorpay_order_id').eq('id', orderId).maybeSingle();
    if (!order || order.session_id !== sessionId || order.payment_method !== 'razorpay' || order.razorpay_order_id !== gatewayOrderId) {
      return Response.json({ error: 'Payment does not match this order.' }, { status: 403, headers: corsHeaders });
    }
    const { data: table } = await admin.from('dining_tables').select('public_code').eq('id', order.table_id).maybeSingle();
    if (!table || table.public_code !== tableCode) return Response.json({ error: 'This table does not match the order.' }, { status: 403, headers: corsHeaders });
    if (order.payment_status === 'paid') return Response.json({ verified: true }, { headers: corsHeaders });
    if (order.payment_status !== 'pending') return Response.json({ error: 'This order is no longer awaiting payment.' }, { status: 409, headers: corsHeaders });
    const { data: account } = await admin.from('restaurant_razorpay_accounts').select('razorpay_key_id, razorpay_secret_encrypted, is_configured').eq('restaurant_id', order.restaurant_id).maybeSingle();
    if (!account?.is_configured) return Response.json({ error: 'Payment account is not configured.' }, { status: 503, headers: corsHeaders });
    const secret = await decryptSecret(account.razorpay_secret_encrypted);
    const expectedSignature = await signature(secret, `${gatewayOrderId}|${paymentId}`);
    if (expectedSignature !== paymentSignature) return Response.json({ error: 'Payment signature could not be verified.' }, { status: 400, headers: corsHeaders });
    const upstream = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
      headers: { Authorization: `Basic ${btoa(`${account.razorpay_key_id}:${secret}`)}` },
    });
    const payment = await upstream.json();
    if (!upstream.ok || payment.order_id !== gatewayOrderId || payment.status !== 'captured' || payment.currency !== 'INR' || payment.amount !== Math.round(Number(order.total) * 100)) {
      return Response.json({ error: 'Razorpay has not confirmed the full payment for this order.' }, { status: 409, headers: corsHeaders });
    }
    const { error: updateError } = await admin.from('orders').update({ payment_status: 'paid' }).eq('id', order.id).eq('payment_status', 'pending');
    if (updateError) throw updateError;
    return Response.json({ verified: true }, { headers: corsHeaders });
  } catch {
    return Response.json({ error: 'Could not verify payment. Please check with restaurant staff before paying again.' }, { status: 500, headers: corsHeaders });
  }
});
