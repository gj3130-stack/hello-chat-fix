import { useState, useEffect, useRef } from "react";
import { useAnalyzeKeyword, useGenerateDraft, getGetHistoryQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Cell,
} from "recharts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@/hooks/use-toast";
import { Search, ExternalLink, ChevronDown, ChevronUp, Loader2, FileText, WifiOff } from "lucide-react";
import { useLocation } from "wouter";
import { ErrorBoundary } from "@/components/error-boundary";
import { extractApiErrorMessage } from "@/lib/utils";
import { useOfflineQueue } from "@/hooks/use-offline-queue";
import { consumeAdoptedTopic } from "@/lib/adopted-topic";

interface SearchResult {
  rank: number;
  title: string;
  url: string;
  snippet?: string | null;
  charCount: number;
  headings: string[];
  keywords: { word: string; count: number }[];
}

interface AnalysisResult {
  id: number;
  keyword: string;
  engine: string;
  results: SearchResult[];
  avgCharCount: number;
  topKeywords: { word: string; count: number }[];
  createdAt: string;
}

const CATEGORIES = [
  "생활금융", "정책정보", "일상건강", "녹색재생에너지",
  "패션", "드라마", "영화", "IT/가전", "맛집/여행",
] as const;
const CHART_COLORS = ["#4f6ef7", "#22d3ee", "#34d399", "#a78bfa", "#f472b6"];

interface ChartEntry {
  name: string;
  chars: number;
  title: string;
  fill: string;
}

// Defined outside component to prevent DOM reconciliation errors with Recharts
function ChartTooltip({ active, payload }: { active?: boolean; payload?: { payload?: ChartEntry; value?: number }[] }) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0];
  return (
    <div className="bg-card border border-border rounded-lg p-3 shadow-sm text-xs space-y-1 max-w-[200px]">
      <p className="font-medium truncate">{item?.payload?.title ?? ""}</p>
      <p className="text-muted-foreground">{(item?.value ?? 0).toLocaleString()}자</p>
    </div>
  );
}

function CharCountChart({ results }: { results: SearchResult[] }) {
  if (!results || results.length === 0) return null;

  const validResults = results.filter((r) => r != null);
  const data: ChartEntry[] = validResults.map((r, i) => ({
    name: `#${r.rank}`,
    chars: r.charCount ?? 0,
    title: (r.title ?? "").slice(0, 30),
    fill: CHART_COLORS[i % CHART_COLORS.length],
  }));

  const totalChars = data.reduce((s, r) => s + r.chars, 0);
  const avg = data.length > 0 ? Math.round(totalChars / data.length) : 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">글자 수 비교</CardTitle>
        <CardDescription>상위 {data.length}개 블로그 · 평균 {avg.toLocaleString()}자</CardDescription>
      </CardHeader>
      <CardContent>
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
            <XAxis dataKey="name" tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} />
            <YAxis
              tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
              tickFormatter={(v: number) => `${(v / 1000).toFixed(1)}k`}
            />
            <Tooltip content={<ChartTooltip />} />
            <Bar dataKey="chars" maxBarSize={60} isAnimationActive={false}>
              {data.map((entry, i) => (
                <Cell key={`cell-${i}`} fill={entry.fill} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}

function KeywordTable({ keywords }: { keywords: { word: string; count: number }[] }) {
  if (!keywords || keywords.length === 0) return null;

  const validKeywords = keywords.filter((k) => k != null && k.word);
  const max = Math.max(...validKeywords.map((k) => k.count), 1);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">핵심 키워드 분포</CardTitle>
        <CardDescription>상위 {Math.min(validKeywords.length, 15)}개 키워드 빈도</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="space-y-2">
          {validKeywords.slice(0, 15).map((kw, i) => {
            const pct = max > 0 ? Math.round((kw.count / max) * 100) : 0;
            return (
              <div key={`${kw.word}-${i}`} className="flex items-center gap-3" data-testid={`keyword-row-${i}`}>
                <span className="w-6 text-xs text-muted-foreground text-right shrink-0">{i + 1}</span>
                <span className="w-28 text-sm font-medium truncate shrink-0">{kw.word}</span>
                <div className="flex-1 bg-muted rounded-full h-2 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{ width: `${pct}%`, backgroundColor: CHART_COLORS[i % CHART_COLORS.length] }}
                  />
                </div>
                <span className="text-xs text-muted-foreground w-8 text-right shrink-0">{kw.count}</span>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

function ResultCard({ result }: { result: SearchResult }) {
  const [expanded, setExpanded] = useState(false);
  if (!result) return null;

  return (
    <Card className="overflow-hidden" data-testid={`result-card-${result.rank}`}>
      <CardContent className="p-4">
        <div className="flex items-start gap-3">
          <span className="shrink-0 w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center text-sm font-bold">
            {result.rank}
          </span>
          <div className="flex-1 min-w-0">
            <a
              href={result.url}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-sm hover:text-primary transition-colors flex items-center gap-1 group"
              data-testid={`result-link-${result.rank}`}
            >
              <span className="truncate">{result.title}</span>
              <ExternalLink className="w-3 h-3 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity" />
            </a>
            {result.snippet && (
              <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{result.snippet}</p>
            )}
            <div className="flex items-center gap-3 mt-2 flex-wrap">
              <Badge variant="secondary" className="text-xs">
                {(result.charCount ?? 0).toLocaleString()}자
              </Badge>
              <span className="text-xs text-muted-foreground">{(result.headings ?? []).length}개 헤딩</span>
              <button
                onClick={() => setExpanded(!expanded)}
                className="text-xs text-primary flex items-center gap-1 hover:underline ml-auto"
                data-testid={`result-expand-${result.rank}`}
              >
                {expanded ? <><ChevronUp className="w-3 h-3" />접기</> : <><ChevronDown className="w-3 h-3" />상세보기</>}
              </button>
            </div>
            {expanded && (
              <div className="mt-3 space-y-3">
                {(result.headings ?? []).length > 0 && (
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wide">헤딩 구조</p>
                    <div className="space-y-1">
                      {result.headings.map((h, i) => (
                        <p key={i} className="text-xs bg-muted px-2 py-1 rounded truncate">{h}</p>
                      ))}
                    </div>
                  </div>
                )}
                {(result.keywords ?? []).length > 0 && (
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground mb-1.5 uppercase tracking-wide">주요 키워드</p>
                    <div className="flex flex-wrap gap-1">
                      {result.keywords.slice(0, 10).map((kw) => (
                        <Badge key={kw.word} variant="outline" className="text-xs">
                          {kw.word} {kw.count}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function isNetworkError(err: unknown): boolean {
  if (err instanceof TypeError) return true;
  if (err instanceof Error && err.message === "서버에 연결할 수 없습니다") return true;
  return false;
}

export default function Home() {
  const [keyword, setKeyword] = useState("");
  const [engine, setEngine] = useState<"google" | "naver">("google");
  const [category, setCategory] = useState<typeof CATEGORIES[number]>("생활금융");
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
  const [recommendedKeywords, setRecommendedKeywords] = useState<string[]>([]);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [, setLocation] = useLocation();

  const pendingAnalyzeRef = useRef<{ keyword: string; engine: "google" | "naver" } | null>(null);
  const pendingDraftRef = useRef<{ analysisId: number; keyword: string; category: typeof CATEGORIES[number] } | null>(null);
  const pipelineBootstrapped = useRef(false);
  const shouldAutoAnalyzeRef = useRef(false);

  const { isOnline, queue, enqueue } = useOfflineQueue({
    onRetryStart: (count, labels) => {
      toast({
        title: `연결 복구됨 — ${count}개 작업 자동 재시도 중`,
        description: labels.join(", "),
      });
    },
  });

  useEffect(() => {
    if (pipelineBootstrapped.current) return;
    pipelineBootstrapped.current = true;

    const params = new URLSearchParams(window.location.search);
    const autoAnalyze = params.get("autoAnalyze") === "1";
    const adopted = consumeAdoptedTopic();

    if (adopted) {
      setKeyword(adopted.keyword);
      if (adopted.recommendedKeywords?.length) {
        setRecommendedKeywords(adopted.recommendedKeywords);
      }
      if (CATEGORIES.includes(adopted.category as typeof CATEGORIES[number])) {
        setCategory(adopted.category as typeof CATEGORIES[number]);
      }
    } else {
      const kw = params.get("keyword");
      if (kw) setKeyword(decodeURIComponent(kw));
    }

    window.history.replaceState({}, "", window.location.pathname);

    const kwToAnalyze = adopted?.keyword?.trim() ?? params.get("keyword")?.trim();
    if (autoAnalyze && kwToAnalyze) {
      shouldAutoAnalyzeRef.current = true;
      pendingAnalyzeRef.current = { keyword: kwToAnalyze, engine };
    }
  }, []);

  const analyzeMutation = useAnalyzeKeyword({
    mutation: {
      onSuccess: (data) => {
        setAnalysis(data as unknown as AnalysisResult);
        queryClient.invalidateQueries({ queryKey: getGetHistoryQueryKey() });
        toast({ title: "분석 완료!", description: `${(data.results ?? []).length}개 글 분석 완료` });
        pendingAnalyzeRef.current = null;
      },
      onError: (err) => {
        if (isNetworkError(err) && pendingAnalyzeRef.current) {
          const saved = pendingAnalyzeRef.current;
          enqueue({
            id: `analyze-${saved.keyword}-${Date.now()}`,
            label: `"${saved.keyword}" 키워드 분석`,
            action: () => {
              setTimeout(() => {
                setAnalysis(null);
                analyzeMutation.mutate({ data: { keyword: saved.keyword, engine: saved.engine } });
              }, 0);
            },
          });
          toast({ title: "오프라인 상태", description: `"${saved.keyword}" 분석이 연결 복구 후 자동으로 재시도됩니다.`, variant: "destructive" });
        } else {
          toast({ title: "분석 실패", description: extractApiErrorMessage(err), variant: "destructive" });
        }
      },
    },
  });

  useEffect(() => {
    if (!shouldAutoAnalyzeRef.current) return;
    shouldAutoAnalyzeRef.current = false;
    const kw = pendingAnalyzeRef.current?.keyword;
    if (!kw) return;
    setTimeout(() => {
      setAnalysis(null);
      analyzeMutation.mutate({ data: { keyword: kw, engine } });
    }, 0);
  }, [analyzeMutation, engine]);

  const draftMutation = useGenerateDraft({
    mutation: {
      onSuccess: (_data, variables) => {
        const id = variables.data.analysisId;
        pendingDraftRef.current = null;
        // Defer navigation to let React + Radix UI portals finish cleanup
        setTimeout(() => setLocation(`/draft/${id}`), 0);
      },
      onError: (err) => {
        if (!isOnline && isNetworkError(err) && pendingDraftRef.current) {
          const saved = pendingDraftRef.current;
          enqueue({
            id: `draft-${saved.analysisId}-${Date.now()}`,
            label: `"${saved.keyword}" 초안 생성`,
            action: () => {
              draftMutation.mutate({ data: { analysisId: saved.analysisId, keyword: saved.keyword, category: saved.category, template: "data" } });
            },
          });
          toast({ title: "오프라인 상태", description: `"${saved.keyword}" 초안 생성이 연결 복구 후 자동으로 재시도됩니다.`, variant: "destructive" });
        } else {
          toast({ title: "초안 생성 실패", description: extractApiErrorMessage(err), variant: "destructive" });
        }
      },
    },
  });

  const handleAnalyze = () => {
    if (!keyword.trim()) {
      toast({ title: "키워드를 입력해주세요.", variant: "destructive" });
      return;
    }
    pendingAnalyzeRef.current = { keyword: keyword.trim(), engine };
    // Defer clearing previous results so Recharts ResizeObserver can unmount cleanly
    setTimeout(() => {
      setAnalysis(null);
      analyzeMutation.mutate({ data: { keyword: keyword.trim(), engine } });
    }, 0);
  };

  const handleGenerateDraft = () => {
    if (!analysis) return;
    pendingDraftRef.current = { analysisId: analysis.id, keyword: analysis.keyword, category };
    draftMutation.mutate({
      data: { analysisId: analysis.id, keyword: analysis.keyword, category, template: "data" },
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">키워드 분석</h2>
        <p className="text-muted-foreground text-sm mt-1">검색 상위 5개 블로그를 분석하여 최적화된 포스팅 전략을 도출합니다.</p>
      </div>

      {!isOnline && queue.length > 0 && (
        <div className="flex items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>
            오프라인 상태입니다. 연결 복구 시 <strong>{queue.length}개</strong> 작업이 자동으로 재시도됩니다.
          </span>
        </div>
      )}

      {!isOnline && queue.length === 0 && (
        <div className="flex items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>현재 오프라인 상태입니다. 인터넷 연결을 확인해주세요.</span>
        </div>
      )}

      <Card>
        <CardContent className="p-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="flex-1">
              <Input
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="분석할 키워드 입력 (예: 소상공인 AI 전환)"
                onKeyDown={(e) => e.key === "Enter" && handleAnalyze()}
                data-testid="input-keyword"
                className="h-10"
              />
            </div>
            <Select value={engine} onValueChange={(v) => setEngine(v as "google" | "naver")}>
              <SelectTrigger className="w-full sm:w-36 h-10" data-testid="select-engine">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="google">Google</SelectItem>
                <SelectItem value="naver">Naver</SelectItem>
              </SelectContent>
            </Select>
            <Button
              onClick={handleAnalyze}
              disabled={analyzeMutation.isPending}
              className="h-10 px-6"
              data-testid="button-analyze"
            >
              {analyzeMutation.isPending ? (
                <><Loader2 className="w-4 h-4 mr-2 animate-spin" />분석 중...</>
              ) : (
                <><Search className="w-4 h-4 mr-2" />분석 시작</>
              )}
            </Button>
          </div>
        </CardContent>
      </Card>

      {recommendedKeywords.length > 0 && !analysis && !analyzeMutation.isPending && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">추천 타깃 키워드</CardTitle>
            <CardDescription>채택한 이슈 기반 AI 추천 · 클릭하면 분석 키워드로 설정됩니다</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-2">
              {recommendedKeywords.map((kw) => (
                <Badge
                  key={kw}
                  variant={keyword === kw ? "default" : "outline"}
                  className="cursor-pointer text-sm py-1 px-3"
                  onClick={() => setKeyword(kw)}
                  data-testid={`recommended-keyword-${kw}`}
                >
                  {kw}
                </Badge>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {analyzeMutation.isPending && (
        <div className="text-center py-16 space-y-3">
          <Loader2 className="w-8 h-8 animate-spin mx-auto text-primary" />
          {analyzeMutation.failureCount > 0 ? (
            <>
              <p className="text-sm text-amber-600 font-medium">재시도 중... ({analyzeMutation.failureCount}/2)</p>
              <p className="text-xs text-muted-foreground">일시적 오류가 발생해 자동으로 재시도하고 있습니다.</p>
            </>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">상위 5개 블로그를 검색하고 분석 중입니다...</p>
              <p className="text-xs text-muted-foreground">크롤링 및 키워드 분석 중 (약 15~30초 소요)</p>
            </>
          )}
        </div>
      )}

      {analysis && !analyzeMutation.isPending && (
        <div className="space-y-5">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <h3 className="text-lg font-semibold">
                <span className="text-primary">"{analysis.keyword}"</span> 분석 결과
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                {analysis.engine === "google" ? "Google" : "Naver"} · {(analysis.results ?? []).length}개 글 분석 · 평균 {(analysis.avgCharCount ?? 0).toLocaleString()}자
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Select value={category} onValueChange={(v) => setCategory(v as typeof CATEGORIES[number])}>
                <SelectTrigger className="w-40 h-9 text-sm" data-testid="select-category">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map((c) => (
                    <SelectItem key={c} value={c}>{c}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                onClick={handleGenerateDraft}
                disabled={draftMutation.isPending}
                size="sm"
                variant="outline"
                data-testid="button-generate-draft"
              >
                {draftMutation.isPending ? (
                  <><Loader2 className="w-3 h-3 mr-1.5 animate-spin" />{draftMutation.failureCount > 0 ? `재시도 중... (${draftMutation.failureCount}/2)` : "생성 중..."}</>
                ) : (
                  <><FileText className="w-3 h-3 mr-1.5" />포스팅 초안 생성</>
                )}
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <ErrorBoundary>
              <CharCountChart results={analysis.results ?? []} />
            </ErrorBoundary>
            <ErrorBoundary>
              <KeywordTable keywords={analysis.topKeywords ?? []} />
            </ErrorBoundary>
          </div>

          <Separator />

          <div>
            <h4 className="text-sm font-semibold mb-3 text-muted-foreground uppercase tracking-wide">검색 결과 상세</h4>
            <div className="space-y-3">
              {(analysis.results ?? []).map((result) => (
                <ErrorBoundary key={result.rank}>
                  <ResultCard result={result} />
                </ErrorBoundary>
              ))}
            </div>
          </div>
        </div>
      )}

      {!analysis && !analyzeMutation.isPending && (
        <div className="text-center py-20 space-y-3">
          <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto">
            <Search className="w-7 h-7 text-primary" />
          </div>
          <h3 className="text-base font-semibold">키워드를 입력하고 분석을 시작하세요</h3>
          <p className="text-sm text-muted-foreground max-w-sm mx-auto">
            Google 또는 Naver 상위 5개 블로그의 글자 수, 헤딩 구조, 핵심 키워드를 자동으로 분석합니다.
          </p>
        </div>
      )}
    </div>
  );
}
