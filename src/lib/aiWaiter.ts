import { supabase, isSupabaseConfigured } from './supabase';
import type { MenuItem } from '../types/restaurant';
import { answerMenuQuestion, type MenuAssistantReply } from './menuAssistant';

export type AiWaiterResult = MenuAssistantReply & { source: 'ai' | 'demo' };

export async function askAiWaiter(question: string, menu: MenuItem[]): Promise<AiWaiterResult> {
  if (!isSupabaseConfigured || !supabase) return { ...answerMenuQuestion(question, menu), source: 'demo' };
  try {
    const { data, error } = await supabase.functions.invoke('ai-waiter', {
      body: {
        question: question.slice(0, 800),
        menu: menu.filter((item) => item.isAvailable !== false).map(({ id, name, description, category, price }) => ({ id, name, description, category, price })),
      },
    });
    if (error || !data || typeof data.message !== 'string' || !Array.isArray(data.recommendationIds)) {
      return { ...answerMenuQuestion(question, menu), source: 'demo' };
    }
    const allowedIds = new Set(menu.filter((item) => item.isAvailable !== false).map((item) => item.id));
    const recommendations = data.recommendationIds
      .filter((id: unknown): id is string => typeof id === 'string' && allowedIds.has(id))
      .slice(0, 3)
      .map((id: string) => menu.find((item) => item.id === id)!)
      .filter(Boolean);
    return { message: data.message.slice(0, 1200), recommendations, source: 'ai' };
  } catch {
    return { ...answerMenuQuestion(question, menu), source: 'demo' };
  }
}
