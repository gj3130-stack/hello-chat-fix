import { useState } from "react";
import { useLocation } from "wouter";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@/hooks/use-toast";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Newspaper, TrendingUp, RefreshCw, Loader2,
  ExternalLink, CheckCircle2, ChevronRight, AlertCircle,
  Sparkles, X, Send, Tag, FileText,
} from "lucide-react";
import { ErrorBoundary } from "@/components/error-boundary";
import { saveAdoptedTopic } from "@/lib/adopted-topic";

const ALL_CATEGORIES = [
  "생활금융", "정책정보", "일상건강", "녹색재생에너지",
  "패션", "드라마", "영화", "IT/가전", "맛집/여행",
] as const;
type Category = typeof ALL_CATEGORIES[number];

const CATEGORY_EMOJI: Record<Category, string> = {
  생활금융:       "💰",
  정책정보:       "📋",
  일상건강:       "🏥",
  녹색재생에너지: "🌱",
  패션:           "👗",
  드라마:         "🎭",
  영화:           "🎬",
  "IT/가전":      "💻",
  "맛집/여행":    "🍜",
};

const CATEGORY_STRATEGY_TIP: Record<Category, string> = {
  생활금융:       "뉴스 + 블로그 재테크 꿀팁 수집",
  정책정보:       "정부 발표 + 복지 신청 후기 수집",
  일상건강:       "의료 정보 + 건강 생활 경험 수집",
  녹색재생에너지: "보조금 정책 + 설치 후기 수집",
  패션:           "트렌드 키워드 + 인플루언서 착장 수집",
  드라마:         "커뮤니티 반응 + 결말 뇌피셜 우선 수집",
  영화:           "관람 후기 + 평점 반응 우선 수집",
  "IT/가전":      "유튜브 사용기 + 단점 리뷰 우선 수집",
  "맛집/여행":    "방문 후기 + 추천 코스 수집",
};

interface NewsItem {
  title: string;
  url: string;
  source: "naver_news" | "google_news";
  publishedAt: string | null;
  snippet: string | null;
  suggestedKeyword: string;
}

interface TrendKeyword {
  keyword: string;
  rank: number;
  source: "google_trends" | "naver_trends";
}

interface NewsData {
  category: string;
  news: NewsItem[];
  trends: TrendKeyword[];
  cachedAt: string;
}

interface AnalysisResult {
  summary: string[];
  keywords: string[];
}

function formatCachedAt(iso: string): string {
  try {
    const d = new Date(iso);
    const diff = Math.floor((Date.now() - d.getTime()) / 60000);
    if (diff < 1) return "방금 수집";
    if (diff < 60) return `${diff}분 전 수집`;
    return `${Math.floor(diff / 60)}시간 전 수집`;
  } catch {
    return "";
  }
}

function NewsCard({
  item, isActive, onOpen,
}: {
  item: NewsItem;
  isActive: boolean;
  onOpen: (item: NewsItem) => void;
}) {
  return (
    <div
      onClick={() => onOpen(item)}
      className={`group relative flex items-start gap-3 p-4 rounded-lg border cursor-pointer transition-all duration-150 ${
        isActive
          ? "border-primary bg-blue-50 shadow-sm ring-1 ring-primary/20"
          : "border-slate-200 bg-sky-50/60 hover:border-primary/40 hover:bg-sky-50/90"
      }`}
    >
      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <p className={`text-sm leading-snug line-clamp-2 ${isActive ? "font-bold text-primary" : "font-semibold text-slate-800"}`}>
            {item.title}
          </p>
          {isActive
            ? <CheckCircle2 className="w-4 h-4 text-primary shrink-0 mt-0.5" />
            : <Sparkles className="w-3.5 h-3.5 text-muted-foreground/40 group-hover:text-primary/60 shrink-0 mt-0.5 transition-colors" />
          }
        </div>
        {item.snippet && (
          <p className="text-xs text-slate-600 mt-1 line-clamp-2">{item.snippet}</p>
        )}
        <div className="flex items-center gap-2 mt-2 flex-wrap">
          <Badge variant="outline" className="text-[10px] px-1.5 py-0">
            {item.source === "naver_news" ? "📰 네이버" : "🔍 구글"}
          </Badge>
          {item.publishedAt && (
            <span className="text-[10px] text-muted-foreground">{item.publishedAt}</span>
          )}
          <Badge
            variant="secondary"
            className={`text-[10px] px-1.5 py-0 ml-auto ${isActive ? "bg-primary/10 text-primary" : ""}`}
          >
            키워드: {item.suggestedKeyword}
          </Badge>
        </div>
      </div>
      <a
        href={item.url}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => e.stopPropagation()}
        className="shrink-0 text-muted-foreground hover:text-primary transition-colors mt-0.5"
      >
        <ExternalLink className="w-3.5 h-3.5" />
      </a>
    </div>
  );
}

function TrendCard({
  item, selected, onSelect,
}: {
  item: TrendKeyword; selected: boolean; onSelect: (kw: string) => void;
}) {
  return (
    <div
      onClick={() => onSelect(item.keyword)}
      className={`flex items-center gap-3 px-4 py-3 rounded-lg border cursor-pointer transition-all duration-150 ${
        selected
          ? "border-primary bg-primary/5 shadow-sm"
          : "border-border hover:border-primary/40 hover:bg-muted/40"
      }`}
    >
      <span className={`text-sm font-bold w-6 text-center shrink-0 ${item.rank <= 3 ? "text-orange-500" : "text-muted-foreground"}`}>
        {item.rank}
      </span>
      <span className={`flex-1 text-sm font-medium ${selected ? "text-primary" : ""}`}>
        {item.keyword}
      </span>
      {selected ? (
        <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />
      ) : (
        <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
      )}
    </div>
  );
}

function AnalysisPanel({
  item,
  category,
  analysis,
  loading,
  keyword,
  adopting,
  onKeywordChange,
  onAdopt,
  onGoAnalysis,
  onClose,
}: {
  item: NewsItem;
  category: Category;
  analysis: AnalysisResult | null;
  loading: boolean;
  keyword: string;
  adopting: boolean;
  onKeywordChange: (kw: string) => void;
  onAdopt: () => void;
  onGoAnalysis: () => void;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-y-0 right-0 z-50 w-full max-w-[400px] bg-white border-l shadow-2xl flex flex-col animate-in slide-in-from-right duration-200">
      {/* 헤더 */}
      <div className="flex items-center gap-3 px-5 py-4 border-b bg-gradient-to-r from-primary/5 to-blue-50 shrink-0">
        <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
          <Sparkles className="w-4 h-4 text-primary" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-semibold text-primary tracking-wide uppercase">AI 뉴스 분석실</p>
          <p className="text-xs text-muted-foreground">{CATEGORY_EMOJI[category]} {category}</p>
        </div>
        <button
          onClick={onClose}
          className="shrink-0 w-7 h-7 rounded-md flex items-center justify-center hover:bg-slate-100 transition-colors"
        >
          <X className="w-4 h-4 text-muted-foreground" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto">
        {/* 뉴스 원문 */}
        <div className="px-5 pt-5 pb-4">
          <p className="text-sm font-semibold text-slate-800 leading-snug">{item.title}</p>
          {item.snippet && (
            <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">{item.snippet}</p>
          )}
          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] text-primary hover:underline mt-2"
          >
            <ExternalLink className="w-3 h-3" /> 원문 보기
          </a>
        </div>

        <Separator />

        {/* AI 분석 결과 */}
        <div className="px-5 py-4 space-y-4">
          <div>
            <div className="flex items-center gap-2 mb-2.5">
              <FileText className="w-3.5 h-3.5 text-primary" />
              <span className="text-xs font-semibold text-slate-700 uppercase tracking-wide">핵심 맥락 3줄 요약</span>
            </div>
            {loading ? (
              <div className="space-y-2">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-4 bg-slate-100 rounded animate-pulse" style={{ width: `${85 - i * 8}%` }} />
                ))}
              </div>
            ) : analysis ? (
              <ol className="space-y-2">
                {analysis.summary.map((line, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="shrink-0 w-5 h-5 rounded-full bg-primary/10 text-primary text-[10px] font-bold flex items-center justify-center mt-0.5">
                      {i + 1}
                    </span>
                    <p className="text-xs text-slate-700 leading-relaxed">{line}</p>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-xs text-muted-foreground">분석 결과를 불러오는 중입니다...</p>
            )}
          </div>

          <div>
            <div className="flex items-center gap-2 mb-2.5">
              <Tag className="w-3.5 h-3.5 text-orange-500" />
              <span className="text-xs font-semibold text-slate-700 uppercase tracking-wide">추천 타깃 키워드</span>
            </div>
            {loading ? (
              <div className="flex flex-wrap gap-1.5">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-6 w-20 bg-slate-100 rounded-full animate-pulse" />
                ))}
              </div>
            ) : analysis ? (
              <div className="flex flex-wrap gap-1.5">
                {analysis.keywords.map((kw, i) => (
                  <button
                    key={i}
                    onClick={() => onKeywordChange(kw)}
                    className={`text-xs px-3 py-1 rounded-full border transition-all ${
                      keyword === kw
                        ? "bg-primary text-white border-primary"
                        : "bg-white text-slate-700 border-slate-200 hover:border-primary/50 hover:bg-primary/5"
                    }`}
                  >
                    {kw}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </div>

        <Separator />

        {/* 키워드 최종 확정 */}
        <div className="px-5 py-4 space-y-2">
          <label className="text-xs font-semibold text-slate-700 uppercase tracking-wide block">
            최종 확정 키워드 <span className="text-primary">*</span>
          </label>
          <p className="text-[11px] text-muted-foreground">추천 키워드를 선택하거나 직접 수정하세요</p>
          <Input
            value={keyword}
            onChange={(e) => onKeywordChange(e.target.value)}
            placeholder="블로그 상위 노출 키워드 입력..."
            className="h-9 text-sm"
          />
        </div>
      </div>

      {/* 하단 액션 버튼 */}
      <div className="shrink-0 px-5 py-4 border-t bg-slate-50 space-y-2">
        <Button
          className="w-full h-10 text-sm font-semibold"
          onClick={onAdopt}
          disabled={!keyword.trim() || adopting || loading}
        >
          {adopting ? (
            <><Loader2 className="w-4 h-4 mr-2 animate-spin" />저장 중...</>
          ) : (
            <><Send className="w-4 h-4 mr-2" />이슈 채택 및 분석 전송</>
          )}
        </Button>
        <Button
          variant="outline"
          className="w-full h-9 text-xs"
          onClick={onGoAnalysis}
          disabled={!keyword.trim()}
        >
          <ChevronRight className="w-3.5 h-3.5 mr-1.5" />
          채택 없이 바로 이 키워드로 분석 시작
        </Button>
      </div>
    </div>
  );
}

export default function Issues() {
  const [category, setCategory] = useState<Category>("생활금융");
  const [data, setData] = useState<NewsData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedKeyword, setSelectedKeyword] = useState<string>("");
  const [, setLocation] = useLocation();
  const { toast } = useToast();

  // 패널 관련 상태
  const [panelItem, setPanelItem] = useState<NewsItem | null>(null);
  const [panelAnalysis, setPanelAnalysis] = useState<AnalysisResult | null>(null);
  const [panelLoading, setPanelLoading] = useState(false);
  const [panelKeyword, setPanelKeyword] = useState("");
  const [adopting, setAdopting] = useState(false);

  const fetchNews = async (cat: Category, forceRefresh = false) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ category: cat, refresh: String(forceRefresh) });
      const res = await fetch(`/api/news?${params}`);
      if (!res.ok) {
        const body = (await res.json()) as { message?: string };
        throw new Error(body.message ?? "뉴스 수집 실패");
      }
      const json = (await res.json()) as NewsData;
      setData(json);
      setSelectedKeyword("");
      if (forceRefresh) {
        toast({ title: "새로고침 완료!", description: `${cat} 최신 이슈 수집 완료` });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "뉴스 수집 중 오류가 발생했습니다.";
      setError(msg);
      toast({ title: "수집 실패", description: msg, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const handleCategoryChange = (cat: Category) => {
    setCategory(cat);
    setData(null);
    setError(null);
    setSelectedKeyword("");
    setPanelItem(null);
    fetchNews(cat);
  };

  // 뉴스카드 클릭 → 패널 열기 + AI 분석 호출
  const handleOpenPanel = async (item: NewsItem) => {
    setPanelItem(item);
    setPanelAnalysis(null);
    setPanelLoading(true);
    setPanelKeyword(item.suggestedKeyword);

    try {
      const res = await fetch("/api/news/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: item.title,
          url: item.url,
          snippet: item.snippet,
          category,
        }),
      });
      if (!res.ok) throw new Error("분석 요청 실패");
      const result = (await res.json()) as AnalysisResult;
      setPanelAnalysis(result);
      // 첫 번째 추천 키워드로 자동 세팅 (기존 값이 기본 suggestedKeyword일 때만)
      if (result.keywords.length > 0) {
        setPanelKeyword(result.keywords[0]);
      }
    } catch (err) {
      toast({
        title: "AI 분석 실패",
        description: err instanceof Error ? err.message : "분석 중 오류 발생",
        variant: "destructive",
      });
    } finally {
      setPanelLoading(false);
    }
  };

  const goToKeywordAnalysis = (kw: string, recommendedKeywords: string[] = []) => {
    saveAdoptedTopic({
      keyword: kw,
      category,
      title: panelItem?.title,
      summary: panelAnalysis?.summary,
      recommendedKeywords,
      url: panelItem?.url,
      source: panelItem?.source,
    });
    setPanelItem(null);
    setSelectedKeyword("");
    setTimeout(() => setLocation("/?autoAnalyze=1"), 0);
  };

  // [이슈 채택 및 분석 전송] — topic_selection 저장 후 키워드 분석 탭으로 이동
  const handleAdopt = async () => {
    if (!panelItem || !panelKeyword.trim()) return;
    const kw = panelKeyword.trim();
    const recommended = panelAnalysis?.keywords ?? [];
    setAdopting(true);
    try {
      const res = await fetch("/api/news/adopt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: panelItem.title,
          url: panelItem.url,
          snippet: panelItem.snippet,
          category,
          summary: panelAnalysis?.summary ?? [],
          keyword: kw,
          source: panelItem.source,
        }),
      });
      if (!res.ok) throw new Error("저장 실패");
      toast({
        title: "✅ 이슈 채택 완료!",
        description: `'${kw}' 키워드로 키워드 분석을 시작합니다.`,
      });
      goToKeywordAnalysis(kw, recommended);
    } catch (err) {
      toast({
        title: "저장 실패",
        description: err instanceof Error ? err.message : "오류 발생",
        variant: "destructive",
      });
    } finally {
      setAdopting(false);
    }
  };

  // 채택 없이 바로 키워드 분석 탭으로 이동
  const handleGoAnalysis = () => {
    const kw = panelKeyword.trim();
    if (!kw) return;
    goToKeywordAnalysis(kw, panelAnalysis?.keywords ?? []);
  };

  // 플로팅 바에서 키워드 분석 탭으로 이동
  const handleStartAnalysis = () => {
    if (!selectedKeyword.trim()) return;
    saveAdoptedTopic({ keyword: selectedKeyword.trim(), category });
    setTimeout(() => setLocation("/?autoAnalyze=1"), 0);
  };

  const hasContent = data && (data.news.length > 0 || data.trends.length > 0);
  const emoji = CATEGORY_EMOJI[category];
  const tip = CATEGORY_STRATEGY_TIP[category];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">이슈 수집</h2>
        <p className="text-muted-foreground text-sm mt-1">
          카테고리별 최신 뉴스·트렌드를 수집하고 분석할 키워드를 선택하세요.
        </p>
      </div>

      {/* 카테고리 선택 + 새로고침 */}
      <Card>
        <CardContent className="p-4">
          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex items-center gap-2 flex-1 min-w-[200px]">
              <span className="text-sm font-medium text-muted-foreground shrink-0">카테고리</span>
              <Select value={category} onValueChange={(v) => handleCategoryChange(v as Category)}>
                <SelectTrigger className="w-44 h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="생활금융">💰 생활금융</SelectItem>
                  <SelectItem value="정책정보">📋 정책정보</SelectItem>
                  <SelectItem value="일상건강">🏥 일상건강</SelectItem>
                  <SelectItem value="녹색재생에너지">🌱 녹색재생에너지</SelectItem>
                  <SelectItem value="패션">👗 패션</SelectItem>
                  <SelectItem value="드라마">🎭 드라마</SelectItem>
                  <SelectItem value="영화">🎬 영화</SelectItem>
                  <SelectItem value="IT/가전">💻 IT/가전</SelectItem>
                  <SelectItem value="맛집/여행">🍜 맛집/여행</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <Badge variant="outline" className="text-xs text-muted-foreground hidden sm:flex shrink-0">
              {emoji} {tip}
            </Badge>

            <div className="ml-auto flex items-center gap-2 shrink-0">
              {data && (
                <span className="text-xs text-muted-foreground">{formatCachedAt(data.cachedAt)}</span>
              )}
              <Button
                size="sm"
                variant="outline"
                onClick={() => fetchNews(category, true)}
                disabled={loading}
                className="h-8"
              >
                {loading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <><RefreshCw className="w-3.5 h-3.5 mr-1.5" />새로고침</>
                )}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 빈 상태 */}
      {!data && !loading && !error && (
        <div className="text-center py-20 space-y-3">
          <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto text-3xl">
            {emoji}
          </div>
          <h3 className="text-base font-semibold">{category} 이슈를 수집합니다</h3>
          <p className="text-sm text-muted-foreground max-w-sm mx-auto">
            {tip} — 결과는 1시간 동안 캐시됩니다.
          </p>
          <Button onClick={() => fetchNews(category)} className="mt-2">
            <Newspaper className="w-4 h-4 mr-2" />
            {emoji} {category} 이슈 수집하기
          </Button>
        </div>
      )}

      {/* 로딩 */}
      {loading && (
        <div className="text-center py-16 space-y-3">
          <Loader2 className="w-8 h-8 animate-spin mx-auto text-primary" />
          <p className="text-sm text-muted-foreground">{emoji} {category} 뉴스와 트렌드를 수집 중입니다...</p>
          <p className="text-xs text-muted-foreground">{tip} (약 5~15초 소요)</p>
        </div>
      )}

      {/* 에러 */}
      {error && !loading && (
        <Card className="border-destructive/30 bg-destructive/5">
          <CardContent className="p-5 flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-destructive shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-medium text-destructive">수집 실패</p>
              <p className="text-xs text-muted-foreground mt-1">{error}</p>
              <Button
                size="sm"
                variant="outline"
                onClick={() => fetchNews(category)}
                className="mt-3 h-7 text-xs"
              >
                다시 시도
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* 결과 */}
      {hasContent && !loading && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-3">
            <ErrorBoundary>
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Newspaper className="w-4 h-4 text-primary" />
                    {emoji} {category} 뉴스
                    <Badge variant="secondary" className="text-xs ml-auto">
                      {data.news.length}건
                    </Badge>
                  </CardTitle>
                  <CardDescription className="text-xs flex items-center gap-1">
                    <Sparkles className="w-3 h-3 text-primary" />
                    카드를 클릭하면 AI 분석실이 열립니다
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2 pt-0">
                  {data.news.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-6">
                      수집된 뉴스가 없습니다. 새로고침을 시도해보세요.
                    </p>
                  ) : (
                    data.news.map((item, i) => (
                      <NewsCard
                        key={`news-${i}`}
                        item={item}
                        isActive={panelItem?.url === item.url}
                        onOpen={handleOpenPanel}
                      />
                    ))
                  )}
                </CardContent>
              </Card>
            </ErrorBoundary>
          </div>

          <div className="space-y-3">
            <ErrorBoundary>
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-orange-500" />
                    구글 트렌드
                    <Badge variant="secondary" className="text-xs ml-auto">
                      {data.trends.length}개
                    </Badge>
                  </CardTitle>
                  <CardDescription className="text-xs">
                    한국 실시간 급상승 검색어
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-1.5 pt-0">
                  {data.trends.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-6">
                      트렌드 데이터를 가져올 수 없습니다.
                    </p>
                  ) : (
                    data.trends.map((item, i) => (
                      <TrendCard
                        key={`trend-${i}`}
                        item={item}
                        selected={selectedKeyword === item.keyword}
                        onSelect={(kw) => setSelectedKeyword((prev) => (prev === kw ? "" : kw))}
                      />
                    ))
                  )}
                </CardContent>
              </Card>
            </ErrorBoundary>
          </div>
        </div>
      )}

      {/* 트렌드 키워드 선택 플로팅 바 */}
      {selectedKeyword && !panelItem && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 w-full max-w-lg px-4">
          <div className="bg-card border border-primary/30 rounded-2xl shadow-2xl p-4 flex items-center gap-3">
            <div className="flex-1 min-w-0">
              <p className="text-xs text-muted-foreground">채택된 키워드</p>
              <p className="text-sm font-bold text-primary truncate">{selectedKeyword}</p>
            </div>
            <Button size="sm" variant="ghost" onClick={() => setSelectedKeyword("")} className="shrink-0 h-8 text-xs">
              취소
            </Button>
            <Separator orientation="vertical" className="h-6 shrink-0" />
            <Button size="sm" onClick={handleStartAnalysis} className="shrink-0 h-8">
              이 키워드로 분석 시작
              <ChevronRight className="w-3.5 h-3.5 ml-1" />
            </Button>
          </div>
        </div>
      )}

      {/* AI 분석 패널 */}
      {panelItem && (
        <>
          {/* 배경 딤 */}
          <div
            className="fixed inset-0 z-40 bg-black/20 backdrop-blur-[1px]"
            onClick={() => setPanelItem(null)}
          />
          <AnalysisPanel
            item={panelItem}
            category={category}
            analysis={panelAnalysis}
            loading={panelLoading}
            keyword={panelKeyword}
            adopting={adopting}
            onKeywordChange={setPanelKeyword}
            onAdopt={handleAdopt}
            onGoAnalysis={handleGoAnalysis}
            onClose={() => setPanelItem(null)}
          />
        </>
      )}
    </div>
  );
}
