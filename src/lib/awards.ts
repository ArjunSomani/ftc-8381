/**
 * BIOBUZZ judged-awards reference (Appendix C of the spec).
 * Three categories + two standalone + Inspire.
 */

export type AwardCategory = "MCI" | "Team Attributes" | "Think" | "Standalone" | "Inspire";

export interface AwardDef {
  name: string;
  category: AwardCategory;
  /** Short criteria from the manual. */
  criteria: string;
  /** Is this a Team Judged Award eligible for advancement points? */
  advancementEligible: boolean;
  /** Advancement points 1st/2nd/3rd. */
  points: [number, number, number];
  optional?: boolean;
  /** Judging-prep checklist items. */
  checklist: string[];
}

export const AWARDS: AwardDef[] = [
  {
    name: "Inspire Award",
    category: "Inspire",
    criteria:
      "The big one. It goes to the team that does it all well: a strong robot, a strong Engineering Portfolio, and real outreach. The most valuable award at any event.",
    advancementEligible: true,
    points: [60, 30, 15],
    checklist: [
      "Engineering Portfolio is complete, legible, and tells one coherent story",
      "Robot demonstrates thoughtful design and reliable performance",
      "Outreach / community impact is documented with evidence",
      "Judge interview rehearsed; every member can speak to the design process",
      "Portfolio connects technical work to team values and outreach",
    ],
  },
  {
    name: "Design Award",
    category: "MCI",
    criteria:
      "Recognizes design elements of the robot that are both functional and aesthetic, and an industrial-design process (brainstorm, CAD, prototype, iterate).",
    advancementEligible: true,
    points: [12, 6, 3],
    checklist: [
      "Document the design process: sketches, CAD, prototypes",
      "Show iterations and the reasoning behind design decisions",
      "Highlight functional + aesthetic mechanisms",
    ],
  },
  {
    name: "Innovate Award sponsored by RTX",
    category: "MCI",
    criteria:
      "For a genuinely clever, original solution that's also well built into the robot.",
    advancementEligible: true,
    points: [12, 6, 3],
    checklist: [
      "Identify the single most creative/innovative element",
      "Document how the idea was conceived and refined",
      "Demonstrate it works and why it matters competitively",
    ],
  },
  {
    name: "Control Award",
    category: "MCI",
    criteria:
      "Recognizes advanced software/sensor use: autonomous, sensor feedback, and control to enhance robot function during a match.",
    advancementEligible: true,
    points: [12, 6, 3],
    checklist: [
      "Document sensors, control loops, and autonomous strategy",
      "Submit the Control Award content/summary page",
      "Show measurable improvements from software over the season",
    ],
  },
  {
    name: "Connect Award",
    category: "Team Attributes",
    criteria:
      "Recognizes a team that most connects with the engineering community and actively engages with mentors and the broader FIRST community.",
    advancementEligible: true,
    points: [12, 6, 3],
    checklist: [
      "Document engagement with engineering professionals/mentors",
      "Show a plan for team growth and sustainability",
      "Evidence of connecting with the local tech community",
    ],
  },
  {
    name: "Motivate Award",
    category: "Team Attributes",
    criteria:
      "Celebrates the team that represents the essence of the FTC competition through team building, spirit, and outreach that makes FIRST contagious.",
    advancementEligible: true,
    points: [12, 6, 3],
    checklist: [
      "Document outreach that spreads FIRST to others",
      "Show team identity, spirit, and member development",
      "Evidence of a sustainable, welcoming team culture",
    ],
  },
  {
    name: "Think Award",
    category: "Think",
    criteria:
      "For teams that document the season really well. It's about the quality of the engineering content and reflection in the portfolio.",
    advancementEligible: true,
    points: [12, 6, 3],
    checklist: [
      "Portfolio documents the engineering journey, not just the result",
      "Include design reasoning, testing, and reflection",
      "Clear, organized, and complete engineering sections",
    ],
  },
  {
    name: "Judges' Choice Award",
    category: "Standalone",
    criteria:
      "Optional. Given at judges' discretion to recognize a team or achievement that stood out but is not covered by another award.",
    advancementEligible: true,
    points: [12, 6, 3],
    optional: true,
    checklist: ["Nothing to prep. Judges give it at their discretion."],
  },
  {
    name: "Compass Award",
    category: "Standalone",
    criteria:
      "Optional. Recognizes an adult coach/mentor who has given outstanding guidance and support to a team. Nominated by the team (often via video).",
    advancementEligible: true,
    points: [12, 6, 3],
    optional: true,
    checklist: [
      "Nominate a mentor (often a short video)",
      "Describe the mentor's specific impact this season",
    ],
  },
];

/**
 * Awards that are NOT Team Judged Awards for advancement purposes.
 * These do NOT contribute advancement points (important for the simulator math).
 */
export const NON_ADVANCEMENT_AWARDS: { name: string; note: string }[] = [
  {
    name: "FIRST Dean's List Award",
    note: "For standout student leaders. It isn't a Team Judged Award, so it adds no team advancement points.",
  },
  {
    name: "Outreach / initiative awards",
    note: "Certain outreach and initiative recognitions are not Team Judged Awards and carry no advancement points.",
  },
];

export const CATEGORY_LABEL: Record<AwardCategory, string> = {
  Inspire: "Top Award",
  MCI: "Machine, Creativity & Innovation",
  "Team Attributes": "Team Attributes",
  Think: "Think",
  Standalone: "Standalone",
};

export const CATEGORY_NOTE: Record<AwardCategory, string> = {
  Inspire: "The most valuable award there is, worth 60/30/15 advancement points.",
  MCI: "Technical accomplishment. At smaller events only ONE MCI award may be given (Innovate, Control, or Design) per Table 6-1.",
  "Team Attributes": "How the team connects with and motivates the community.",
  Think: "Quality of documentation and the engineering journey.",
  Standalone: "Optional awards given at judges' discretion.",
};
