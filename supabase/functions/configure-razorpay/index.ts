import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type' };
const encoder = new TextEncoder();
const fromBase64 = (value: string) => Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
const toBase64 = (value: Uint8Array) => btoa(String.fromCharCode(...value));

async function encryptSecret(secret: string) {
  const rawKey = fromBase64(Deno.env.get('PAYMENT_CREDENTIALS_ENCRYPTION_KEY') ?? '');
  if (rawKey.length !== 32) throw new Error('Payment encryption key is not configured.');
  const key = await crypto.subtle.importKey('raw', rawKey, 'AES-GCM', false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(secret)));
  const payload = new Uint8Array(iv.length + cipher.length);
  payload.set(iv); payload.set(cipher, iv.length);
  return toBase64(payload);
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const authorization = request.headers.get('Authorization') ?? '';
    const authClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: authorization } } });
    const { data: { user }, error: authError } = await authClient.auth.getUser();
    if (authError || !user) return Response.json({ error: 'Sign in is required.' }, { status: 401, headers: corsHeaders });
    const { restaurantId, keyId, keySecret } = await request.json();
    if (!restaurantId || !keyId || !keySecret) return Response.json({ error: 'Restaurant ID, Razorpay Key ID, and Key Secret are required.' }, { status: 400, headers: corsHeaders });
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: member } = await admin.from('restaurant_members').select('role').eq('restaurant_id', restaurantId).eq('user_id', user.id).maybeSingle();
    if (!member || !['owner', 'manager'].includes(member.role)) return Response.json({ error: 'You do not have permission to configure this restaurant.' }, { status: 403, headers: corsHeaders });
    const { data: restaurant } = await admin.from('restaurants').select('subscription_tier, subscription_status, subscription_expires_at').eq('id', restaurantId).maybeSingle();
    if (!restaurant || restaurant.subscription_status !== 'active' || (restaurant.subscription_expires_at && new Date(restaurant.subscription_expires_at).getTime() <= Date.now())) {
      return Response.json({ error: 'This restaurant’s subscription is not active.' }, { status: 403, headers: corsHeaders });
    }
    if (!['pro', 'premium'].includes(restaurant.subscription_tier)) {
      return Response.json({ error: 'Razorpay is available on the Pro and Premium plans.' }, { status: 403, headers: corsHeaders });
    }
    const verification = await fetch('https://api.razorpay.com/v1/payments?count=1', { headers: { Authorization: `Basic ${btoa(`${keyId}:${keySecret}`)}` } });
    if (!verification.ok) return Response.json({ error: 'Razorpay rejected these keys. Check whether you pasted Test or Live keys correctly.' }, { status: 400, headers: corsHeaders });
    const { error: saveError } = await admin.from('restaurant_razorpay_accounts').upsert({ restaurant_id: restaurantId, razorpay_key_id: keyId, razorpay_secret_encrypted: await encryptSecret(keySecret), mode: keyId.startsWith('rzp_test_') ? 'test' : 'live', is_configured: true, updated_at: new Date().toISOString() });
    if (saveError) throw saveError;
    await admin.from('restaurants').update({ accepts_razorpay: true }).eq('id', restaurantId);
    return Response.json({ configured: true }, { headers: corsHeaders });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : 'Could not configure Razorpay.' }, { status: 500, headers: corsHeaders });
  }
});
