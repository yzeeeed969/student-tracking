import Link from "next/link";
import { db } from "@/db";
import { students } from "@/db/schema";
import { inArray } from "drizzle-orm";
import { computeClassGrades, getClasses } from "@/lib/grades";
import { getSettings } from "@/lib/settings";
import PrintButton from "@/components/PrintButton";

export const dynamic = "force-dynamic";

const f = (v: number | null | undefined) =>
  v == null ? "—" : String(Math.round(v * 100) / 100);

// سجل المتابعة: صفحة لكل فصل، جاهزة للطباعة أو الحفظ PDF وإرسالها للإدارة
export default async function GradesPrintPage({
  searchParams,
}: {
  searchParams: Promise<{ class?: string }>;
}) {
  const sp = await searchParams;
  const [s, classes] = await Promise.all([getSettings(), getClasses()]);
  const chosen = sp.class
    ? classes.filter((c) => String(c.id) === sp.class)
    : classes;

  const data = await Promise.all(
    chosen.map(async (c) => {
      const { rows, w } = await computeClassGrades(c.id);
      const ids = rows.map((r) => r.id);
      const ex = ids.length
        ? await db
            .select({
              id: students.id,
              o1: students.oral1,
              o2: students.oral2,
              w1: students.written1,
              w2: students.written2,
            })
            .from(students)
            .where(inArray(students.id, ids))
        : [];
      const exMap = new Map(ex.map((e) => [e.id, e]));
      return { c, rows, w, exMap };
    })
  );

  const today = new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", {
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(new Date());

  return (
    <div className="min-h-screen">
      <style>{`
        @page { size: A4 landscape; margin: 10mm; }
        .rec table { width: 100%; border-collapse: collapse; font-size: 12px; }
        .rec th, .rec td { border: 1px solid #555; padding: 3px 4px; text-align: center; }
        .rec th { background: #e8f0ef; font-weight: 700; }
        .rec td.nm { text-align: right; white-space: nowrap; }
        .rec tr:nth-child(even) td { background: #fafafa; }
        .rec .tot { font-weight: 700; background: #f3f7f6 !important; }
        @media print {
          body { background: #fff !important; color: #000 !important; }
          .rec { color: #000; }
          .rec th { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      `}</style>

      <main className="p-4 space-y-6">
        <div className="flex items-center justify-between flex-wrap gap-2 no-print">
          <Link href="/record?view=grades" className="text-sm text-muted hover:text-brand">
            ← الدرجات
          </Link>
          <div className="flex items-center gap-2 flex-wrap">
            <Link href="/grades/print" className="btn">كل الفصول</Link>
            {classes.map((c) => (
              <Link key={c.id} href={`/grades/print?class=${c.id}`} className="btn">
                {c.name}
              </Link>
            ))}
            <PrintButton />
          </div>
        </div>
        <p className="text-sm text-muted no-print">
          اضغط «طباعة» ثم اختر «حفظ بصيغة PDF». كل فصل يُطبع في صفحة مستقلة بالعرض.
        </p>

        {data.map(({ c, rows, w, exMap }, idx) => (
          <section
            key={c.id}
            className={"rec card p-4 bg-white text-black " + (idx > 0 ? "print-break" : "")}
          >
            <div className="flex items-start justify-between text-[12px] leading-6">
              <div>
                المملكة العربية السعودية
                <br />
                وزارة التعليم
                <br />
                الإدارة العامة للتعليم بمنطقة الرياض
                <br />
                {s.school ? `مدرسة ${s.school}` : "مدرسة الرمال الابتدائية الثالثة"}
              </div>
              <div className="text-center">
                <div className="text-lg font-bold">سجل متابعة الطلاب</div>
                <div>المادة: {s.subject || "القرآن الكريم والدراسات الإسلامية"}</div>
                <div>
                  الصف: الثالث الابتدائي — الفصل: <b>{c.name}</b>
                </div>
              </div>
              <div className="text-left">
                العام الدراسي 1448هـ
                <br />
                المعلم: {s.teacher || "يزيد نداء العنزي"}
                <br />
                عدد الطلاب: {rows.length}
                <br />
                التاريخ: {today}
              </div>
            </div>

            <table className="mt-3">
              <thead>
                <tr>
                  <th rowSpan={2}>م</th>
                  <th rowSpan={2}>اسم الطالب</th>
                  <th rowSpan={2}>القرآن الكريم<br />({w.quran})</th>
                  <th colSpan={5}>الاختبارات الشفهية والتحريرية</th>
                  <th rowSpan={2}>الواجبات<br />({w.homework})</th>
                  <th rowSpan={2}>أوراق العمل<br />({w.worksheets})</th>
                  <th rowSpan={2}>المشاركة<br />({w.participation})</th>
                  <th rowSpan={2}>المجموع<br />(100)</th>
                </tr>
                <tr>
                  <th>شفهي 1<br />(10)</th>
                  <th>شفهي 2<br />(10)</th>
                  <th>تحريري 1<br />(10)</th>
                  <th>تحريري 2<br />(10)</th>
                  <th>المجموع<br />({w.oralWritten})</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => {
                  const e = exMap.get(r.id);
                  return (
                    <tr key={r.id}>
                      <td>{i + 1}</td>
                      <td className="nm">{r.name}</td>
                      <td>{f(r.quran)}</td>
                      <td>{f(e?.o1)}</td>
                      <td>{f(e?.o2)}</td>
                      <td>{f(e?.w1)}</td>
                      <td>{f(e?.w2)}</td>
                      <td className="tot">{f(r.oralWritten)}</td>
                      <td>{f(r.homeworkScore)}</td>
                      <td>{f(r.worksheetsGrade)}</td>
                      <td>{f(r.participationGrade)}</td>
                      <td className="tot">{f(r.total)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            <div className="mt-3 text-[11px] leading-5">
              مصادر الدرجات: القرآن من تسميع 20 سورة لكل طالب، والاختبارات من أربعة تقويمات
              (شفهيان وتحريريان)، والواجبات وأوراق العمل من رصد كل واجب وورقة عمل على حدة،
              والمشاركة من سجل نقاط المشاركة الصفية. «—» تعني لم تُرصد بعد.
            </div>

            <div className="mt-6 flex justify-between text-[13px]">
              <div>معلم المادة: {s.teacher || "يزيد نداء العنزي"} &nbsp; التوقيع: ..................</div>
              <div>مدير المدرسة: .............................. &nbsp; التوقيع: ..................</div>
            </div>
          </section>
        ))}
      </main>
    </div>
  );
}
