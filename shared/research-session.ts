export const RESEARCH_SESSION_LIMITS = {
  objective: 2_000, questions: 12, question: 500, sources: 12, title: 160, url: 2_048, notes: 1_200,
} as const;

export interface ResearchSource {
  id: string;
  title: string;
  url: string;
  notes: string;
  reviewed: boolean;
}

export interface ResearchPlan {
  objective: string;
  questions: string[];
  sources: ResearchSource[];
}

export interface ResearchSession {
  revision: number;
  updatedAt: number;
  plan: ResearchPlan;
}

export function researchSourceUrl(value: string): string | null {
  if (!/^https?:\/\//i.test(value) || /[\p{Cc}\s]/u.test(value)) return null;
  try {
    const url = new URL(value);
    return url.username || url.password ? null : url.href;
  } catch {
    return null;
  }
}
