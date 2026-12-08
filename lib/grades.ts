import { db } from "@/db";
import {
  students,
  homeworkMarks,
  participation,
  quranMarks,
  worksheetMarks,
  classRooms,
} from "@/db/schema";
import { eq, sql } from "drizzle-orm";
import { getSettings, weights } from "./settings";
import { orderByName } from "@/lib/order";

export type StudentGrade = {
  id: number;
  code: string;
  name: string;
  phone: string;
  guardianName: string;
  quran: number | null; // محسوبة: حفظ 20 سورة /20
  quranHifz: number; // مجموع حفظ السور
  oralWritten: number | null;
  homeworkScore: number; // مجموع الواجبات المرصودة
  homeworkDone: number; // عدد الواجبات المرصودة
  participationRaw: number; // مجموع نقاط المشاركة
  participationGrade: number; // المشاركة بعد الموازنة /وزنها
  worksheetAvg: number | null; // متوسط درجات أوراق العمل (كل ورقة من 10)
  worksheetDone: number; // عدد أوراق العمل المرصودة
  worksheetsGrade: number; // أوراق العمل بعد الموازنة (/وزنها، من 9)
  total: number | null;
};

// يحسب درجات كل طلاب فصل معيّن، مع موازنة المشاركة داخل الفصل نفسه
export async function computeClassGrades(
  classId: number
): Promise<{ rows: StudentGrade[]; w: ReturnType<typeof weights> }> {
  const s = await getSettings();
  const w = weights(s);

  const studentRows = await db
    .select()
    .from(students)
    .where(eq(students.classId, classId))
    .orderBy(orderByName);

  const ids = studentRows.map((r) => r.id);
  if (ids.length === 0) return { rows: [], w };

  // مجاميع الواجبات لكل طالب
  const hw = await db
    .select({
      studentId: homeworkMarks.studentId,
      total: sql<number>`coalesce(sum(${homeworkMarks.score}),0)`,
      cnt: sql<number>`count(${homeworkMarks.score})::int`,
    })
    .from(homeworkMarks)
    .where(
      sql`${homeworkMarks.studentId} in (${sql.join(
        ids.map((i) => sql`${i}`),
        sql`, `
      )})`
    )
    .groupBy(homeworkMarks.studentId);
  const hwMap = new Map(hw.map((r) => [r.studentId, r]));

  // مجاميع المشاركة لكل طالب
  const pt = await db
    .select({
      studentId: participation.studentId,
      total: sql<number>`coalesce(sum(${participation.points}),0)`,
    })
    .from(participation)
    .where(
      sql`${participation.studentId} in (${sql.join(
        ids.map((i) => sql`${i}`),
        sql`, `
      )})`
    )
    .groupBy(participation.studentId);
  const ptMap = new Map(pt.map((r) => [r.studentId, Number(r.total)]));

  const maxPart = Math.max(0, ...ids.map((i) => ptMap.get(i) ?? 0));

  // حفظ القرآن: مجموع (points/3) لكل طالب
  const qr = await db
    .select({
      studentId: quranMarks.studentId,
      hifz: sql<number>`coalesce(sum(${quranMarks.points}),0)`,
      cnt: sql<number>`count(*)::int`,
    })
    .from(quranMarks)
    .where(
      sql`${quranMarks.studentId} in (${sql.join(
        ids.map((i) => sql`${i}`),
        sql`, `
      )})`
    )
    .groupBy(quranMarks.studentId);
  const qrMap = new Map(qr.map((r) => [r.studentId, r]));

  // أوراق العمل: متوسط درجات الطالب (كل ورقة من 10)
  const ws = await db
    .select({
      studentId: worksheetMarks.studentId,
      total: sql<number>`coalesce(sum(${worksheetMarks.score}),0)`,
      cnt: sql<number>`count(${worksheetMarks.score})::int`,
    })
    .from(worksheetMarks)
    .where(
      sql`${worksheetMarks.studentId} in (${sql.join(
        ids.map((i) => sql`${i}`),
        sql`, `
      )})`
    )
    .groupBy(worksheetMarks.studentId);
  const wsMap = new Map(ws.map((r) => [r.studentId, r]));

  const rows: StudentGrade[] = studentRows.map((st) => {
    const h = hwMap.get(st.id);
    const homeworkScore = Number(h?.total ?? 0);
    const homeworkDone = Number(h?.cnt ?? 0);
    const participationRaw = ptMap.get(st.id) ?? 0;
    // الحد الأدنى لدرجة المشاركة 7 (من وزنها) لكل طالب
    const minPart = Math.min(Number(s.min_participation ?? 7), w.participation);
    const participationCalc =
      maxPart > 0
        ? Math.round((participationRaw / maxPart) * w.participation * 100) / 100
        : 0;
    const participationGrade = Math.max(minPart, participationCalc);

    // القرآن = حفظ 20 سورة (مجموع points/3) — المجموع من 20
    const q = qrMap.get(st.id);
    const quranHifz = Math.round((Number(q?.hifz ?? 0) / 3) * 100) / 100;
    const quranCnt = Number(q?.cnt ?? 0);
    const quranComputed = quranCnt > 0 ? quranHifz : null;

    // الشفهي والتحريري = مجموع الاختبارات الأربعة (شفهي1+شفهي2+تحريري1+تحريري2)
    const owParts = [st.oral1, st.oral2, st.written1, st.written2];
    const owAny = owParts.some((v) => v != null);
    const oralWrittenComputed = owAny
      ? Math.round(owParts.reduce<number>((a, v) => a + (v ?? 0), 0) * 100) / 100
      : null;

    // أوراق العمل: متوسط درجاته (كل ورقة من 10) ← موازنة مطلقة إلى وزنها (9)
    const wsRow = wsMap.get(st.id);
    const worksheetDone = Number(wsRow?.cnt ?? 0);
    const worksheetAvg =
      worksheetDone > 0
        ? Math.round((Number(wsRow?.total ?? 0) / worksheetDone) * 100) / 100
        : null;
    const worksheetsGrade =
      worksheetAvg != null
        ? Math.round((worksheetAvg / 10) * w.worksheets * 100) / 100
        : 0;

    const hasAny =
      quranComputed != null ||
      oralWrittenComputed != null ||
      homeworkDone > 0 ||
      participationRaw > 0 ||
      worksheetDone > 0;

    const total = hasAny
      ? (quranComputed ?? 0) +
        (oralWrittenComputed ?? 0) +
        homeworkScore +
        participationGrade +
        worksheetsGrade
      : null;

    return {
      id: st.id,
      code: st.code,
      name: st.name,
      phone: st.phone,
      guardianName: st.guardianName,
      quran: quranComputed,
      quranHifz,
      oralWritten: oralWrittenComputed,
      homeworkScore,
      homeworkDone,
      participationRaw,
      participationGrade,
      worksheetAvg,
      worksheetDone,
      worksheetsGrade,
      total: total == null ? null : Math.round(total * 100) / 100,
    };
  });

  return { rows, w };
}

export async function getClasses() {
  return db.select().from(classRooms).orderBy(classRooms.order);
}
