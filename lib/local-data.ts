import type { ExamId as PrismaExamId, Prisma } from "@prisma/client";

export type ExamId = "itpe" | "bigdata" | "bigdata_practical" | "gov" | "network" | "network_practical" | "linux_master2_stage2";

export type SubjectScores = {
  subject1: number;
  subject2: number;
  subject3: number;
  subject4: number;
};

export type FirstSubmission = {choice:number|null;inputs:string[];order?:number[]};
export type FirstSubmissions=Record<string,FirstSubmission>;
export function normalizeFirstSubmissions(value:unknown):FirstSubmissions{
  if(!value||typeof value!=="object"||Array.isArray(value))return {};
  return Object.fromEntries(Object.entries(value).flatMap(([id,item])=>{
    if(!item||typeof item!=="object"||Array.isArray(item))return [];
    const v=item as Partial<FirstSubmission>;
    if(!Array.isArray(v.inputs)||!v.inputs.every(x=>typeof x==="string")||
      !(v.choice===null||Number.isInteger(v.choice)))return [];
    const order=Array.isArray(v.order)&&v.order.every(x=>Number.isInteger(x))?[...v.order]:undefined;
    return [[id,{choice:v.choice as number|null,inputs:[...v.inputs],...(order?{order}:{})}]];
  }));
}
export type PerQuestionProgress = {
  firstSubmissionByQid?:FirstSubmissions;
  submissionId?:string;
  inputsByQid: Record<string, string[]>;
  isCheckedByQid: Record<string, boolean>;
  isCorrectByQid: Record<string, boolean>;
  selectedChoiceByQid: Record<string, number | null>;
  choiceCheckedByQid: Record<string, boolean>;
  eliminatedChoiceNosByQid: Record<string, number[]>;
  unsureByQid?: Record<string,boolean>;
};

export type QuestionStatInput = {
  solvedCount: number;
  wrongCount: number;
  correctStreak: number;
  lastSolvedAt: number;
  nextReviewAt?: number;
  year: number;
  round: number;
  type: string;
  subjectType?: number;
};

export type ExamAttemptInput = {
  attemptNo: number;
  score: number;
  total: number;
  passed: boolean;
  wrongQids: string[];
  createdAt: number;
  subjectScores?: SubjectScores;
  perQuestionSnapshot?: PerQuestionProgress;
  choiceOrderByQid?: Record<string,number[]>;
};

export type ExamResultInput = {
  examId: ExamId;
  year: number;
  round: number;
  attempts: ExamAttemptInput[];
  updatedAt: number;
};

export type ReviewMembership = {wrong:boolean;unsure:boolean;at:number};
export type ReviewStateByKey = Record<string,ReviewMembership>;
export function normalizeReviewState(value:unknown):ReviewStateByKey{
  const result:ReviewStateByKey={};
  if(!value||typeof value!=="object"||Array.isArray(value))return result;
  const exams=new Set(["itpe","bigdata","bigdata_practical","gov","network","network_practical","linux_master2_stage2"]);
  for(const [key,entry] of Object.entries(value)){
    const colon=key.indexOf(":");
    if(colon<1||colon===key.length-1||!exams.has(key.slice(0,colon))||!entry||typeof entry!=="object")continue;
    const e=entry as Partial<ReviewMembership>;
    if(typeof e.at==="number"&&Number.isFinite(e.at)&&e.at>=0&&typeof e.wrong==="boolean"&&typeof e.unsure==="boolean")
      result[key]={wrong:e.wrong,unsure:e.unsure,at:e.at};
  }
  return result;
}
export type StarStateByKey=Record<string,{starred:boolean;at:number}>;
export function normalizeStarState(value:unknown):StarStateByKey{
 const result:StarStateByKey={};
 if(!value||typeof value!=="object"||Array.isArray(value))return result;
 const exams=new Set(["itpe","bigdata","bigdata_practical","gov","network","network_practical","linux_master2_stage2"]);
 for(const [key,raw] of Object.entries(value)){
  const colon=key.indexOf(":");
  if(colon<1||colon===key.length-1||!exams.has(key.slice(0,colon))||!raw||typeof raw!=="object")continue;
  const e=raw as {starred?:unknown;at?:unknown};
  if(typeof e.starred==="boolean"&&typeof e.at==="number"&&Number.isFinite(e.at)&&e.at>=0)result[key]={starred:e.starred,at:e.at};
 }
 return result;
}
export type UserStateInput = {
  starStateByKey?:StarStateByKey;
  reviewStateByKey?: ReviewStateByKey;
  starredIdsByExam: Record<ExamId, string[]>;
  wrongIdsByExam: Record<ExamId, string[]>;
  examResults: ExamResultInput[];
  questionStatsByExam: Record<ExamId, Record<string, QuestionStatInput>>;
};

export type SessionMeta = {
  choiceOrderByQid?: Record<string,number[]>;
  previousAnswersByQid?: Record<string,{choice:number|null;inputs:string[];displayNo?:number;source?:"exam"|"study"}>;
  examStartedAt?: number; examMinutes?: number;
  studySessionId?: string; studySource?: "past"|"practice";
  studyFirstAnswers?: Record<string,boolean>; studyPreviewedIds?:string[];
  activeTopicPractice?: Record<string,unknown>; topicFirstAnswers?:Record<string,boolean>;
};
export type InProgressInput = SessionMeta & {
  examId: ExamId;
  mode: string;
  deckIds: string[];
  index: number;
  activeExam?: {
    examId: ExamId;
    year: number;
    round: number;
  };
  perQuestion: PerQuestionProgress;
  examSessionWrongQids?: string[];
  savedAt: number;
};

export type LocalSnapshotInput = {
  userState: UserStateInput;
  inProgress: InProgressInput | null;
};

export const DEFAULT_USER_STATE: UserStateInput = {
  reviewStateByKey:{},
  starredIdsByExam: { itpe: [], bigdata: [], bigdata_practical: [], gov: [], network: [], network_practical: [], linux_master2_stage2: [] },
  wrongIdsByExam: { itpe: [], bigdata: [], bigdata_practical: [], gov: [], network: [], network_practical: [], linux_master2_stage2: [] },
  examResults: [],
  questionStatsByExam: { itpe: {}, bigdata: {}, bigdata_practical: {}, gov: {}, network: {}, network_practical: {}, linux_master2_stage2: {} },
};

export function emptyPerQuestionProgress(): PerQuestionProgress {
  return {
    inputsByQid: {},
    isCheckedByQid: {},
    isCorrectByQid: {},
    selectedChoiceByQid: {},
    choiceCheckedByQid: {},
    eliminatedChoiceNosByQid: {},
  };
}

function parseExamId(value: unknown): ExamId {
  return (["itpe","bigdata","bigdata_practical","gov","network","network_practical","linux_master2_stage2"] as const).includes(value as ExamId)?value as ExamId:"itpe";
}

export function toPrismaExamId(value: ExamId): PrismaExamId {
  return value;
}

function parseStringArrayRecord(value: unknown): Record<string, string[]> {
  if (!value || typeof value !== "object") return {};
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, item]) => [
      key,
      Array.isArray(item) ? item.map((entry) => String(entry ?? "")) : [],
    ]),
  );
}

function parseBooleanRecord(value: unknown): Record<string, boolean> {
  if (!value || typeof value !== "object") return {};
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, item]) => [key, Boolean(item)]),
  );
}

function parseNullableNumberRecord(value: unknown): Record<string, number | null> {
  if (!value || typeof value !== "object") return {};
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, item]) => [key, typeof item === "number" ? item : null]),
  );
}

export function parseNumberArrayRecord(value: unknown): Record<string, number[]> {
  if (!value || typeof value !== "object") return {};
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, item]) => [
      key,
      Array.isArray(item) ? item.map((entry) => Number(entry)).filter((entry) => Number.isFinite(entry)) : [],
    ]),
  );
}

export function normalizePerQuestionProgress(value: unknown): PerQuestionProgress {
  if (!value || typeof value !== "object") {
    return emptyPerQuestionProgress();
  }

  const raw = value as Partial<PerQuestionProgress>;
  return {
    inputsByQid: parseStringArrayRecord(raw.inputsByQid),
    isCheckedByQid: parseBooleanRecord(raw.isCheckedByQid),
    isCorrectByQid: parseBooleanRecord(raw.isCorrectByQid),
    selectedChoiceByQid: parseNullableNumberRecord(raw.selectedChoiceByQid),
    choiceCheckedByQid: parseBooleanRecord(raw.choiceCheckedByQid),
    eliminatedChoiceNosByQid: parseNumberArrayRecord(raw.eliminatedChoiceNosByQid),
    unsureByQid: parseBooleanRecord(raw.unsureByQid),
    firstSubmissionByQid:normalizeFirstSubmissions(raw.firstSubmissionByQid),
    ...(typeof raw.submissionId==="string"&&raw.submissionId.length>0&&raw.submissionId.length<=200?{submissionId:raw.submissionId}:{}),
  };
}

function normalizeSubjectScores(value: unknown): SubjectScores | undefined {
  if (!value || typeof value !== "object") return undefined;
  const raw = value as Partial<SubjectScores>;
  if (
    typeof raw.subject1 !== "number" ||
    typeof raw.subject2 !== "number" ||
    typeof raw.subject3 !== "number" ||
    typeof raw.subject4 !== "number"
  ) {
    return undefined;
  }

  return {
    subject1: raw.subject1,
    subject2: raw.subject2,
    subject3: raw.subject3,
    subject4: raw.subject4,
  };
}

function normalizeQuestionStatsRecord(value: unknown): Record<string, QuestionStatInput> {
  if (!value || typeof value !== "object") return {};

  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([qid, raw]) => {
      const item = (raw ?? {}) as Partial<QuestionStatInput>;

      return [
        qid,
        {
          solvedCount: Number(item.solvedCount ?? 0),
          wrongCount: Number(item.wrongCount ?? 0),
          correctStreak: Number(item.correctStreak ?? 0),
          lastSolvedAt: Number(item.lastSolvedAt ?? 0),
          nextReviewAt: typeof item.nextReviewAt === "number" ? item.nextReviewAt : undefined,
          year: Number(item.year ?? 0),
          round: Number(item.round ?? 0),
          type: String(item.type ?? ""),
          subjectType: typeof item.subjectType === "number" ? item.subjectType : undefined,
        } satisfies QuestionStatInput,
      ];
    }),
  );
}

export function normalizeUserState(input: unknown): UserStateInput {
  if (!input || typeof input !== "object") {
    return DEFAULT_USER_STATE;
  }

  const parsed = input as Record<string, unknown>;

  const starredIdsByExam = {
    itpe: Array.isArray((parsed as any).starredIdsByExam?.itpe)
      ? (parsed as any).starredIdsByExam.itpe.map((item: unknown) => String(item))
      : Array.isArray((parsed as any).starredIds)
        ? (parsed as any).starredIds.map((item: unknown) => String(item))
        : [],
    bigdata: Array.isArray((parsed as any).starredIdsByExam?.bigdata)
      ? (parsed as any).starredIdsByExam.bigdata.map((item: unknown) => String(item))
      : [],
    bigdata_practical: Array.isArray((parsed as any).starredIdsByExam?.bigdata_practical)
      ? (parsed as any).starredIdsByExam.bigdata_practical.map((item: unknown) => String(item))
      : [],
    gov: Array.isArray((parsed as any).starredIdsByExam?.gov)
      ? (parsed as any).starredIdsByExam.gov.map((item: unknown) => String(item))
      : [],
    network: Array.isArray((parsed as any).starredIdsByExam?.network)
      ? (parsed as any).starredIdsByExam.network.map((item: unknown) => String(item))
      : [],
    network_practical: Array.isArray((parsed as any).starredIdsByExam?.network_practical) ? (parsed as any).starredIdsByExam.network_practical.map((item:unknown)=>String(item)) : [],
    linux_master2_stage2: Array.isArray((parsed as any).starredIdsByExam?.linux_master2_stage2) ? (parsed as any).starredIdsByExam.linux_master2_stage2.map((item:unknown)=>String(item)) : [],
  } satisfies Record<ExamId, string[]>;

  const wrongIdsByExam = {
    itpe: Array.isArray((parsed as any).wrongIdsByExam?.itpe)
      ? (parsed as any).wrongIdsByExam.itpe.map((item: unknown) => String(item))
      : Array.isArray((parsed as any).wrongIds)
        ? (parsed as any).wrongIds.map((item: unknown) => String(item))
        : [],
    bigdata: Array.isArray((parsed as any).wrongIdsByExam?.bigdata)
      ? (parsed as any).wrongIdsByExam.bigdata.map((item: unknown) => String(item))
      : [],
    bigdata_practical: Array.isArray((parsed as any).wrongIdsByExam?.bigdata_practical)
      ? (parsed as any).wrongIdsByExam.bigdata_practical.map((item: unknown) => String(item))
      : [],
    gov: Array.isArray((parsed as any).wrongIdsByExam?.gov)
      ? (parsed as any).wrongIdsByExam.gov.map((item: unknown) => String(item))
      : [],
    network: Array.isArray((parsed as any).wrongIdsByExam?.network)
      ? (parsed as any).wrongIdsByExam.network.map((item: unknown) => String(item))
      : [],
    network_practical: Array.isArray((parsed as any).wrongIdsByExam?.network_practical) ? (parsed as any).wrongIdsByExam.network_practical.map((item:unknown)=>String(item)) : [],
    linux_master2_stage2: Array.isArray((parsed as any).wrongIdsByExam?.linux_master2_stage2) ? (parsed as any).wrongIdsByExam.linux_master2_stage2.map((item:unknown)=>String(item)) : [],
  } satisfies Record<ExamId, string[]>;

  const examResults: ExamResultInput[] = Array.isArray((parsed as any).examResults)
    ? (parsed as any).examResults.map((result: any) => {
        const examId = parseExamId(result?.examId);
        const year = Number(result?.year ?? 0);
        const round = Number(result?.round ?? 0);
        const updatedAt = Number(result?.updatedAt ?? Date.now());

        if (Array.isArray(result?.attempts)) {
          const attempts: ExamAttemptInput[] = result.attempts.map((attempt: any, index: number) => ({
            attemptNo: Number(attempt?.attemptNo ?? index + 1),
            score: Number(attempt?.score ?? 0),
            total: Number(attempt?.total ?? 100),
            passed: Boolean(attempt?.passed ?? Number(attempt?.score ?? 0) >= 60),
            wrongQids: Array.isArray(attempt?.wrongQids) ? attempt.wrongQids.map((item: unknown) => String(item)) : [],
            createdAt: Number(attempt?.createdAt ?? updatedAt),
            subjectScores: normalizeSubjectScores(attempt?.subjectScores),
            perQuestionSnapshot: attempt?.perQuestionSnapshot ? normalizePerQuestionProgress(attempt.perQuestionSnapshot) : undefined,
            choiceOrderByQid: parseNumberArrayRecord(attempt?.choiceOrderByQid),
          }));

          return {
            examId,
            year,
            round,
            attempts,
            updatedAt,
          };
        }

        return {
          examId,
          year,
          round,
          updatedAt,
          attempts: [
            {
              attemptNo: 1,
              score: Number(result?.score ?? 0),
              total: Number(result?.total ?? 100),
              passed: Boolean(result?.passed ?? Number(result?.score ?? 0) >= 60),
              wrongQids: Array.isArray(result?.wrongQids) ? result.wrongQids.map((item: unknown) => String(item)) : [],
              createdAt: updatedAt,
              subjectScores: normalizeSubjectScores(result?.subjectScores),
              perQuestionSnapshot: result?.perQuestionSnapshot ? normalizePerQuestionProgress(result.perQuestionSnapshot) : undefined,
              choiceOrderByQid: parseNumberArrayRecord(result?.choiceOrderByQid),
            },
          ],
        };
      })
    : [];

  return {
    reviewStateByKey:normalizeReviewState(parsed.reviewStateByKey),
    starStateByKey:normalizeStarState(parsed.starStateByKey),
    starredIdsByExam,
    wrongIdsByExam,
    examResults,
    questionStatsByExam: {
      itpe: normalizeQuestionStatsRecord((parsed as any).questionStatsByExam?.itpe),
      bigdata: normalizeQuestionStatsRecord((parsed as any).questionStatsByExam?.bigdata),
      bigdata_practical: normalizeQuestionStatsRecord((parsed as any).questionStatsByExam?.bigdata_practical),
      gov: normalizeQuestionStatsRecord((parsed as any).questionStatsByExam?.gov),
      network: normalizeQuestionStatsRecord((parsed as any).questionStatsByExam?.network),
      network_practical: normalizeQuestionStatsRecord((parsed as any).questionStatsByExam?.network_practical),
      linux_master2_stage2: normalizeQuestionStatsRecord((parsed as any).questionStatsByExam?.linux_master2_stage2),
    },
  };
}

export function normalizeSessionMeta(input:unknown):SessionMeta {
  const raw=input&&typeof input==="object"&&!Array.isArray(input)?input as Record<string,unknown>:{};
  const previousAnswersByQid:NonNullable<SessionMeta["previousAnswersByQid"]>={};
  if(raw.previousAnswersByQid&&typeof raw.previousAnswersByQid==="object"){
    for(const [id,value] of Object.entries(raw.previousAnswersByQid)){
      if(!value||typeof value!=="object")continue;
      const item=value as Record<string,unknown>;
      if(!Array.isArray(item.inputs))continue;
      previousAnswersByQid[id]={choice:typeof item.choice==="number"?item.choice:null,inputs:item.inputs.map(v=>String(v??"")),
        ...(typeof item.displayNo==="number"?{displayNo:item.displayNo}:{}),...(item.source==="exam"||item.source==="study"?{source:item.source}:{})};
    }
  }
  return {choiceOrderByQid:parseNumberArrayRecord(raw.choiceOrderByQid),previousAnswersByQid,
    ...(typeof raw.examStartedAt==="number"?{examStartedAt:raw.examStartedAt}:{}),
    ...(typeof raw.examMinutes==="number"?{examMinutes:raw.examMinutes}:{}),
    ...(typeof raw.studySessionId==="string"?{studySessionId:raw.studySessionId}:{}),
    ...(raw.studySource==="past"||raw.studySource==="practice"?{studySource:raw.studySource}:{}),
    studyFirstAnswers:parseBooleanRecord(raw.studyFirstAnswers),
    studyPreviewedIds:Array.isArray(raw.studyPreviewedIds)?raw.studyPreviewedIds.filter((id):id is string=>typeof id==="string"):[],
    ...(raw.activeTopicPractice&&typeof raw.activeTopicPractice==="object"&&!Array.isArray(raw.activeTopicPractice)?{activeTopicPractice:raw.activeTopicPractice as Record<string,unknown>}:{}),
    topicFirstAnswers:parseBooleanRecord(raw.topicFirstAnswers)};
}
export function normalizeInProgress(input: unknown): InProgressInput | null {
  if (!input || typeof input !== "object") return null;
  const parsed = input as Record<string, unknown>;

  return {
    ...normalizeSessionMeta(parsed),
    examId: parseExamId(parsed.examId),
    mode: String(parsed.mode ?? "all"),
    deckIds: Array.isArray(parsed.deckIds) ? parsed.deckIds.map((item) => String(item)) : [],
    index: Number(parsed.index ?? 0),
    activeExam:
      parsed.activeExam && typeof parsed.activeExam === "object"
        ? {
            examId: parseExamId((parsed.activeExam as Record<string, unknown>).examId),
            year: Number((parsed.activeExam as Record<string, unknown>).year ?? 0),
            round: Number((parsed.activeExam as Record<string, unknown>).round ?? 0),
          }
        : undefined,
    perQuestion: normalizePerQuestionProgress(parsed.perQuestion),
    examSessionWrongQids: Array.isArray(parsed.examSessionWrongQids)
      ? parsed.examSessionWrongQids.map((item) => String(item))
      : [],
    savedAt: Number(parsed.savedAt ?? Date.now()),
  };
}

export function normalizeLocalSnapshot(input: unknown): LocalSnapshotInput {
  if (!input || typeof input !== "object") {
    return {
      userState: DEFAULT_USER_STATE,
      inProgress: null,
    };
  }

  const parsed = input as Record<string, unknown>;
  return {
    userState: normalizeUserState(parsed.userState),
    inProgress: normalizeInProgress(parsed.inProgress),
  };
}

export function toJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value ?? null)) as Prisma.InputJsonValue;
}
