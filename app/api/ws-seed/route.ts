import { NextResponse } from "next/server";
import { db } from "@/db";
import { worksheets, worksheetQuestions } from "@/db/schema";
import { eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

// إضافة أسئلة ورقة عمل دفعة واحدة (للمعلم فقط — المسار محمي بتسجيل الدخول)
// body: { num, replace?: boolean, questions: [{ prompt, options: string[], correct: 1-based }] }
export async function POST(req: Request) {
  let body: {
    num?: number;
    replace?: boolean;
    questions?: { prompt?: string; options?: string[]; correct?: number }[];
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }
  const num = Math.round(Number(body.num));
  const [ws] = await db.select().from(worksheets).where(eq(worksheets.num, num));
  if (!ws) return NextResponse.json({ error: "no worksheet" }, { status: 404 });

  const qs = (Array.isArray(body.questions) ? body.questions : [])
    .map((q) => {
      const options = (Array.isArray(q.options) ? q.options : [])
        .map((o) => String(o).trim())
        .filter(Boolean)
        .slice(0, 6);
      const ci = Math.round(Number(q.correct)) - 1;
      return {
        prompt: String(q.prompt || "").trim(),
        options,
        correctIndex: ci >= 0 && ci < options.length ? ci : -1,
      };
    })
    .filter((q) => q.prompt && q.options.length >= 2 && q.correctIndex >= 0);
  if (!qs.length) return NextResponse.json({ error: "no valid questions" }, { status: 400 });

  await db.transaction(async (tx) => {
    if (body.replace)
      await tx.delete(worksheetQuestions).where(eq(worksheetQuestions.worksheetId, ws.id));
    const existing = body.replace
      ? []
      : await tx
          .select({ id: worksheetQuestions.id })
          .from(worksheetQuestions)
          .where(eq(worksheetQuestions.worksheetId, ws.id));
    let order = existing.length;
    for (const q of qs) {
      order += 1;
      await tx.insert(worksheetQuestions).values({
        worksheetId: ws.id,
        order,
        prompt: q.prompt,
        options: JSON.stringify(q.options),
        correctIndex: q.correctIndex,
      });
    }
  });
  return NextResponse.json({ ok: true, num, added: qs.length });
}
