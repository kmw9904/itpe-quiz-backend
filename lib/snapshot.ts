import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import {
  DEFAULT_USER_STATE,
  type LocalSnapshotInput,
  type UserStateInput,
  type PerQuestionProgress,
  normalizePerQuestionProgress, normalizeSessionMeta, parseNumberArrayRecord, normalizeReviewState, normalizeStarState, type ExamId,
} from "@/lib/local-data";

function toPerQuestionProgress(value:Prisma.JsonValue|null|undefined):PerQuestionProgress {
  return normalizePerQuestionProgress(value);
}

export async function buildSnapshotForUser(userId: string): Promise<LocalSnapshotInput> {
  const [starredQuestions, wrongQuestions, questionStats, examResults, inProgressSessions, account] = await Promise.all([

    prisma.starredQuestion.findMany({
      where: { userId },
      orderBy: { createdAt: "asc" },
    }),
    prisma.wrongQuestion.findMany({
      where: { userId },
      orderBy: { createdAt: "asc" },
    }),
    prisma.questionStat.findMany({
      where: { userId },
      orderBy: [{ examId: "asc" }, { questionId: "asc" }],
    }),
    prisma.examResult.findMany({
      where: { userId },
      include: {
        attempts: {
          orderBy: { attemptNo: "asc" },
        },
      },
      orderBy: [{ updatedAt: "desc" }, { year: "desc" }, { round: "desc" }],
    }),
    prisma.inProgressSession.findMany({
      where: { userId },
      orderBy: { savedAt: "desc" },
      take: 1,
    }),
    prisma.user.findUnique({where:{id:userId},select:{reviewState:true,starState:true}}),
  ]);

  const userState: UserStateInput = {
    ...DEFAULT_USER_STATE,
    starredIdsByExam: { itpe: [], bigdata: [], bigdata_practical: [], gov: [], network: [], network_practical: [], linux_master2_stage2: [] },
    wrongIdsByExam: { itpe: [], bigdata: [], bigdata_practical: [], gov: [], network: [], network_practical: [], linux_master2_stage2: [] },
    questionStatsByExam: { itpe: {}, bigdata: {}, bigdata_practical: {}, gov: {}, network: {}, network_practical: {}, linux_master2_stage2: {} },
    examResults: [],
  };

  for (const item of starredQuestions) {
    userState.starredIdsByExam[item.examId].push(item.questionId);
  }

  userState.starStateByKey=normalizeStarState(account?.starState);
  const starSets=new Map(Object.entries(userState.starredIdsByExam).map(([id,ids])=>[id,new Set(ids)]));
  for(const [key,e] of Object.entries(userState.starStateByKey)){
   const colon=key.indexOf(":"),ids=starSets.get(key.slice(0,colon));if(!ids)continue;
   if(e.starred)ids.add(key.slice(colon+1));else ids.delete(key.slice(colon+1));
  }
  for(const [id,ids] of starSets)userState.starredIdsByExam[id as ExamId]=[...ids];
  for (const item of wrongQuestions) {
    userState.wrongIdsByExam[item.examId].push(item.questionId);
  }

  userState.reviewStateByKey=normalizeReviewState(account?.reviewState);
  const wrongSets=new Map(Object.entries(userState.wrongIdsByExam).map(([id,ids])=>[id,new Set(ids)]));
  for(const [key,entry] of Object.entries(userState.reviewStateByKey)){
    const colon=key.indexOf(":"),examId=key.slice(0,colon) as ExamId,qid=key.slice(colon+1);
    const ids=wrongSets.get(examId)!;
    if(entry.wrong)ids.add(qid);else ids.delete(qid);
  }
  for(const [id,ids] of wrongSets)userState.wrongIdsByExam[id as ExamId]=[...ids];
  for (const item of questionStats) {
    userState.questionStatsByExam[item.examId][item.questionId] = {
      solvedCount: item.solvedCount,
      wrongCount: item.wrongCount,
      correctStreak: item.correctStreak,
      lastSolvedAt: item.lastSolvedAt?.getTime() ?? 0,
      nextReviewAt: item.nextReviewAt?.getTime(),
      year: item.year,
      round: item.round,
      type: item.type,
      subjectType: item.subjectType ?? undefined,
    };
  }

  userState.examResults = examResults.map((result) => ({
    examId: result.examId,
    year: result.year,
    round: result.round,
    updatedAt: result.updatedAt.getTime(),
    attempts: result.attempts.map((attempt) => ({
      attemptNo: attempt.attemptNo,
      score: attempt.exactScore ?? attempt.score,
      total: attempt.total,
      passed: attempt.passed,
      wrongQids: attempt.wrongQids,
      createdAt: attempt.createdAt.getTime(),
      subjectScores: (attempt.subjectScores ?? undefined) as
        | {
            subject1: number;
            subject2: number;
            subject3: number;
            subject4: number;
          }
        | undefined,
      perQuestionSnapshot: toPerQuestionProgress(attempt.perQuestionSnapshot),
      choiceOrderByQid: parseNumberArrayRecord(attempt.choiceOrderByQid),
    })),
  }));

  const latestSession = inProgressSessions[0] ?? null;

  return {
    userState,
    inProgress: latestSession
      ? {
          ...normalizeSessionMeta(latestSession.sessionMeta),
          examId: latestSession.examId,
          mode: latestSession.mode,
          deckIds: latestSession.deckIds,
          index: latestSession.index,
          activeExam:
            latestSession.activeExam && typeof latestSession.activeExam === "object" && !Array.isArray(latestSession.activeExam)
              ? {
                  examId: String((latestSession.activeExam as Record<string, unknown>).examId ?? "itpe") as "itpe" | "bigdata" | "bigdata_practical" | "gov" | "network" | "network_practical" | "linux_master2_stage2",
                  year: Number((latestSession.activeExam as Record<string, unknown>).year ?? 0),
                  round: Number((latestSession.activeExam as Record<string, unknown>).round ?? 0),
                }
              : undefined,
          perQuestion: toPerQuestionProgress(latestSession.perQuestion),
          examSessionWrongQids: latestSession.examSessionWrongQids,
          savedAt: latestSession.savedAt.getTime(),
        }
      : null,
  };
}
