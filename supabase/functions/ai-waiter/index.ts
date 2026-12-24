const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

type MenuItem = { id: string; name: string; description: string; category: string; price: number };

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return Response.json({ error: 'Use POST.' }, { status: 405, headers: corsHeaders });
  try {
    const { question, menu } = await request.json();
    if (typeof question !== 'string' || !question.trim() || question.length > 800) {
      return Response.json({ error: 'Ask a question of up to 800 characters.' }, { status: 400, headers: corsHeaders });
    }
    if (!Array.isArray(menu) || menu.length > 120) {
      return Response.json({ error: 'Menu is missing or too large.' }, { status: 400, headers: corsHeaders });
    }
    const safeMenu = menu.filter((item: MenuItem) => item && typeof item.id === 'string' && typeof item.name === 'string'
      && typeof item.price === 'number' && item.name.length <= 120)
      .map((item: MenuItem) => ({ id: item.id, name: item.name.slice(0, 120), description: String(item.description ?? '').slice(0, 400), category: String(item.category ?? '').slice(0, 80), price: item.price }));
    const apiKey = Deno.env.get('OPENROUTER_API_KEY');
    if (!apiKey) return Response.json({ error: 'AI service is not configured.' }, { status: 503, headers: corsHeaders });

    const upstream = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'HTTP-Referer': Deno.env.get('PUBLIC_SITE_URL') ?? 'https://ehabihsanahmed-prog.github.io/restaurant-saas/', 'X-Title': 'Restaurant SaaS AI Waiter' },
      body: JSON.stringify({
        model: 'openrouter/free',
        temperature: 0.35,
        max_tokens: 450,
        messages: [
          { role: 'system', content: `You are a concise, friendly restaurant menu waiter. Use only the supplied menu. Reply in the language the customer uses when practical. Respect price limits, excluded ingredients and vegetarian requests. Never invent ingredients, stock, discounts, preparation times, or medical/allergen safety. For allergy or cross-contact questions, say the menu cannot verify safety and ask them to confirm with staff. Recommend at most 3 items from the menu, using exact ids. Return JSON only: {"message":"...","recommendationIds":["id"]}. If there is no match return an honest short message and an empty list.` },
          { role: 'user', content: JSON.stringify({ question: question.trim(), menu: safeMenu }) },
        ],
      }),
    });
    if (!upstream.ok) {
      return Response.json({ error: 'The free AI service is busy. Please try again shortly.' }, { status: 503, headers: corsHeaders });
    }
    const result = await upstream.json();
    const content = result.choices?.[0]?.message?.content;
    if (typeof content !== 'string') throw new Error('AI returned an invalid response.');
    const jsonText = content.slice(content.indexOf('{'), content.lastIndexOf('}') + 1);
    const parsed = JSON.parse(jsonText);
    const response = {
      message: typeof parsed.message === 'string' ? parsed.message.slice(0, 1200) : 'I could not make a menu suggestion just now.',
      recommendationIds: Array.isArray(parsed.recommendationIds) ? parsed.recommendationIds.filter((id: unknown) => typeof id === 'string' && safeMenu.some((item: MenuItem) => item.id === id)).slice(0, 3) : [],
    };
    return Response.json(response, { headers: { ...corsHeaders, 'Cache-Control': 'no-store' } });
  } catch {
    return Response.json({ error: 'I could not answer right now. Please try again.' }, { status: 500, headers: corsHeaders });
  }
});
