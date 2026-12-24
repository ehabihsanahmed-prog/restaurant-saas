import type { MenuItem } from '../types/restaurant';

export type MenuAssistantReply = {
  message: string;
  recommendations: MenuItem[];
};

const stopWords = new Set([
  'a', 'an', 'and', 'are', 'at', 'for', 'from', 'have', 'i', 'in', 'is', 'it',
  'like', 'me', 'my', 'of', 'on', 'or', 'please', 'something', 'that', 'the',
  'this', 'to', 'want', 'with', 'would', 'within', 'under', 'below', 'less',
  'than', 'rupees', 'rupee', 'rs', '₹', 'food', 'dish', 'dishes', 'recommend',
]);

function parseBudget(prompt: string): number | null {
  const match = prompt.match(/(?:under|below|less than|within|budget(?: of)?|₹|rs\.?\s*)\s*₹?\s*(\d{2,6})/i);
  return match ? Number(match[1]) : null;
}

function normalise(value: string): string {
  return value.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
}

export function answerMenuQuestion(prompt: string, menu: MenuItem[]): MenuAssistantReply {
  const question = normalise(prompt);
  const allItems = [...menu].sort((left, right) => left.price - right.price);

  if (/\b(allerg(?:y|ic|ies)|gluten.?free|celiac|coeliac|nut.?free|peanut.?free)\b/i.test(question)) {
    return {
      message: 'I can’t verify allergens or cross-contact from these menu descriptions. Please check with the restaurant team before ordering.',
      recommendations: [],
    };
  }

  const budget = parseBudget(prompt);
  const wantsSpicy = /\b(spicy|hot|chilli|chili|fiery|heat)\b/i.test(question)
    && !/\b(not spicy|mild|no chilli|no chili|without chilli|without chili)\b/i.test(question);
  const wantsMild = /\b(not spicy|mild|no chilli|no chili|without chilli|without chili)\b/i.test(question);
  const wantsVegetarian = /\b(vegetarian|veggie|no meat|without meat)\b/i.test(question);
  const wantsDrink = /\b(drink|beverage|juice|tea|coffee|lassi)\b/i.test(question);
  const wantsDessert = /\b(dessert|sweet|cake|ice cream)\b/i.test(question);
  const excluded = [...question.matchAll(/\b(?:no|without|exclude)\s+([a-z]+(?:\s+[a-z]+)?)/gi)]
    .map((match) => match[1])
    .filter((word) => !['meat', 'chilli', 'chili', 'spice'].includes(word));
  const terms = question.split(' ').filter((word) => word.length > 2 && !stopWords.has(word));

  const scored = allItems.map((item) => {
    const text = normalise(`${item.name} ${item.description} ${item.category}`);
    const isSpicy = /\b(spicy|chilli|chili|pepper|hot|tikka|tandoori)\b/i.test(text);
    const isNonVegetarian = /\b(chicken|mutton|lamb|beef|pork|fish|prawn|shrimp|seafood)\b/i.test(text);
    const category = normalise(item.category);
    let score = terms.reduce((total, term) => total + (text.includes(term) ? 2 : 0), 0);

    if (wantsSpicy && isSpicy) score += 3;
    if (wantsSpicy && !isSpicy) score -= 2;
    if (wantsMild && !isSpicy) score += 2;
    if (wantsMild && isSpicy) score -= 4;
    if (wantsVegetarian && isNonVegetarian) score -= 8;
    if (wantsVegetarian && !isNonVegetarian) score += 2;
    if (wantsDrink && /drink|beverage|juice|tea|coffee/i.test(category)) score += 3;
    if (wantsDessert && /dessert|sweet/i.test(category)) score += 3;
    if (budget !== null && item.price <= budget) score += 2;

    return { item, score, text };
  });

  const available = scored.filter(({ item, text }) => {
    if (budget !== null && item.price > budget) return false;
    if (wantsVegetarian && /\b(chicken|mutton|lamb|beef|pork|fish|prawn|shrimp|seafood)\b/i.test(text)) return false;
    if (wantsSpicy && !/\b(spicy|chilli|chili|pepper|hot|tikka|tandoori)\b/i.test(text)) return false;
    if (wantsMild && /\b(spicy|chilli|chili|pepper|hot)\b/i.test(text)) return false;
    return !excluded.some((ingredient) => text.includes(ingredient));
  });

  const recommendations = available
    .sort((left, right) => right.score - left.score || left.item.price - right.item.price)
    .slice(0, 3)
    .map(({ item }) => item);

  if (recommendations.length === 0) {
    const withinBudget = budget === null ? [] : allItems.filter((item) => item.price <= budget).slice(0, 3);
    return {
      message: withinBudget.length > 0
        ? `I couldn’t find an exact match. Here are a few menu options within ₹${budget}; ask the restaurant team if you want ingredient details.`
        : 'I couldn’t find a close match in the current menu. Try a different preference or ask the restaurant team for help.',
      recommendations: withinBudget,
    };
  }

  const budgetText = budget === null ? '' : ` within ₹${budget}`;
  return {
    message: `Based on the current menu${budgetText}, these look like good options. Menu descriptions may not list every ingredient, so please confirm special dietary needs with the restaurant team.`,
    recommendations,
  };
}
