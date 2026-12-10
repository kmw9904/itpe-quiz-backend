import { z } from "zod";
import { mergeExamAttempts } from "@/lib/merge-exam-attempts";
import { requireUser } from "@/lib/auth";
import { fail } from "@/lib/http";
import { normalizePerQuestionProgress } from "@/lib/local-data";

const attemptSchema = z.object({
  attemptNo: z.number().int().positive(),
  score: z.number().finite().nonnegative(),
  total: z.number().int().positive(),
  passed: z.boolean(),
  wrongQids: z.array(z.string()),
  createdAt: z.number().int().positive(),
  subjectScores: z
    .object({
      subject1: z.number(),
      subject2: z.number(),
      subject3: z.number(),
      subject4: z.number(),
    })
    .optional(),
  perQuestionSnapshot: z.unknown().optional(),
    choiceOrderByQid: z.record(z.array(z.number().int())).optional(),
});

const examResultSchema = z.object({
  examId: z.enum(["itpe", "bigdata", "bigdata_practical", "gov", "network", "network_practical", "linux_master2_stage2"]),
  year: z.number().int().positive(),
  round: z.number().int().nonnegative(),
  updatedAt: z.number().int().positive(),
  attempts: z.array(attemptSchema),
});

const bulkSchema = z.object({
  items: z.array(examResultSchema),
});

export async function POST(request: Request) {
  try {
    const { user } = await requireUser(request);
    const body = bulkSchema.parse(await request.json());

    const merged=await mergeExamAttempts(user.id,body.items.map(item=>({...item,attempts:item.attempts.map(a=>({...a,perQuestionSnapshot:a.perQuestionSnapshot?normalizePerQuestionProgress(a.perQuestionSnapshot):undefined}))})));
    const {examResultTotal:examResultCount,examAttemptTotal:examAttemptCount}=merged;

    return Response.json({
      ok: true,
      message: "시험 기록을 기존 이력과 병합했습니다.",
      counts: {
        examResultTotal: examResultCount,
        examAttemptTotal: examAttemptCount,
      },
    });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return fail(401, "로그인이 필요합니다.");
    }

    if (error instanceof z.ZodError) {
      return fail(400, "시험 기록 bulk 저장 요청 형식이 올바르지 않습니다.", {
        issues: error.issues,
      });
    }

    console.error("[POST /api/me/exam-attempts/bulk]", error);
    return fail(500, "시험 기록 bulk 저장 중 오류가 발생했습니다.");
  }
}
