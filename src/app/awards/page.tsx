import { PageHeader, Card, Callout, Badge, SectionTitle } from "@/components/ui";
import AwardChecklist from "@/components/AwardChecklist";
import {
  AWARDS,
  NON_ADVANCEMENT_AWARDS,
  CATEGORY_LABEL,
  CATEGORY_NOTE,
  type AwardCategory,
} from "@/lib/awards";

export const revalidate = 86400;
export const metadata = { title: "Awards" };

const ORDER: AwardCategory[] = ["Inspire", "MCI", "Team Attributes", "Think", "Standalone"];

export default function AwardsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Awards & judging prep"
        subtitle="Every judged award, its criteria, advancement value, and a prep checklist"
      />

      <Callout title="Advancement value in one line">
        Inspire is worth <strong className="text-[var(--text)]">60 / 30 / 15</strong> (1st/2nd/3rd) —
        by far the most valuable thing at any event. Every other eligible Team Judged Award is worth{" "}
        <strong className="text-[var(--text)]">12 / 6 / 3</strong>.
      </Callout>

      {ORDER.map((cat) => {
        const awards = AWARDS.filter((a) => a.category === cat);
        if (awards.length === 0) return null;
        return (
          <div key={cat}>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold">{CATEGORY_LABEL[cat]}</h2>
              <span className="text-xs text-[var(--text-faint)]">{CATEGORY_NOTE[cat]}</span>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {awards.map((a) => (
                <Card key={a.name}>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-semibold">{a.name}</h3>
                    <div className="flex shrink-0 gap-1">
                      {a.optional && <Badge>optional</Badge>}
                      <Badge tone="accent">
                        {a.points[0]}/{a.points[1]}/{a.points[2]}
                      </Badge>
                    </div>
                  </div>
                  <p className="mt-1.5 text-sm text-[var(--text-dim)]">{a.criteria}</p>
                  <AwardChecklist award={a} />
                </Card>
              ))}
            </div>
          </div>
        );
      })}

      <Card elevated={false}>
        <SectionTitle tip="These do NOT contribute team advancement points — important for the simulator math.">
          Not Team Judged Awards (no advancement points)
        </SectionTitle>
        <ul className="space-y-2 text-sm">
          {NON_ADVANCEMENT_AWARDS.map((a) => (
            <li key={a.name}>
              <span className="font-semibold text-[var(--text)]">{a.name}</span>
              <span className="text-[var(--text-dim)]"> — {a.note}</span>
            </li>
          ))}
        </ul>
      </Card>

      <Callout>
        Award counts available at an event scale with the number of participating teams (Table 6-1).
        At smaller events only one MCI award (Innovate, Control, <em>or</em> Design) may be given.
      </Callout>
    </div>
  );
}
