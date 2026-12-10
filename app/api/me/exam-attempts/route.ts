import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { fail } from "@/lib/http";
import { normalizePerQuestionProgress } from "@/lib/local-data";
import { mergeExamAttempts } from "@/lib/merge-exam-attempts";

const attemptSchema = z.object({
  examId: z.enum(["itpe", "bigdata", "bigdata_practical", "gov", "network", "network_practical", "linux_master2_stage2"]),
  year: z.number().int().positive(),
  round: z.number().int().nonnegative(),
  attempt: z.object({
    score: z.number().finite().nonnegative(),
    total: z.number().int().positive(),
    passed: z.boolean(),
    wrongQids: z.array(z.string()),
    createdAt: z.number().int().positive().optional(),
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
  }),
});

export async function GET(request: Request) {
  try {
    const { user } = await requireUser(request);
    const url = new URL(request.url);
    const examId = url.searchParams.get("examId");

    const rows = await prisma.examResult.findMany({
      where: {
        userId: user.id,
        ...(examId ? { examId: examId as "itpe" | "bigdata" | "bigdata_practical" | "gov" | "network" | "network_practical" | "linux_master2_stage2" } : {}),
      },
      include: {
        attempts: {
          orderBy: { attemptNo: "asc" },
        },
      },
      orderBy: [{ updatedAt: "desc" }, { year: "desc" }, { round: "desc" }],
    });

    return Response.json({
      ok: true,
      items: rows.map((row) => ({
        examId: row.examId,
        year: row.year,
        round: row.round,
        updatedAt: row.updatedAt,
        attempts: row.attempts.map(a=>({...a,score:a.exactScore??a.score})),
      })),
    });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return fail(401, "로그인이 필요합니다.");
    }

    console.error("[GET /api/me/exam-attempts]", error);
    return fail(500, "시험 기록을 불러오지 못했습니다.");
  }
}

export async function POST(request: Request) {
  try {
    const { user } = await requireUser(request);
    const body = attemptSchema.parse(await request.json());

    const attempt={...body.attempt,attemptNo:1,createdAt:body.attempt.createdAt??Date.now(),
      perQuestionSnapshot:body.attempt.perQuestionSnapshot?normalizePerQuestionProgress(body.attempt.perQuestionSnapshot):undefined};
    const merged=await mergeExamAttempts(user.id,[{examId:body.examId,year:body.year,round:body.round,updatedAt:attempt.createdAt,attempts:[attempt]}]);
    const result=merged.matched[0];

    return Response.json({
      ok: true,
      message: "시험 결과가 저장되었습니다.",
      attempt: result,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return fail(401, "로그인이 필요합니다.");
    }

    if (error instanceof z.ZodError) {
      return fail(400, "시험 기록 저장 요청 형식이 올바르지 않습니다.", {
        issues: error.issues,
      });
    }

    console.error("[POST /api/me/exam-attempts]", error);
    return fail(500, "시험 결과 저장 중 오류가 발생했습니다.");
  }
}
