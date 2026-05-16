/** 이슈 채택 → 키워드 분석 탭으로 전달하는 세션 파이프라인 */
export type AdoptedTopic = {
  keyword: string;
  category: string;
  title?: string;
  summary?: string[];
  recommendedKeywords?: string[];
  url?: string;
  source?: string;
};

const STORAGE_KEY = "pipeline_adopted_topic";

export function saveAdoptedTopic(topic: AdoptedTopic): void {
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(topic));
}

export function consumeAdoptedTopic(): AdoptedTopic | null {
  const raw = sessionStorage.getItem(STORAGE_KEY);
  if (!raw) return null;
  sessionStorage.removeItem(STORAGE_KEY);
  try {
    return JSON.parse(raw) as AdoptedTopic;
  } catch {
    return null;
  }
}
