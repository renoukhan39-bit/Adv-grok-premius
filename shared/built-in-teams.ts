import { PACKAGE_FORMAT, PACKAGE_V2_VERSION, type PackageDocument } from "./package-format.ts";
import { PRODUCT_NAME } from "./product-name.ts";
import type { MausColor } from "./wire.ts";

type Role = { key: string; name: string; work: string };

type Team = {
  slug: string;
  name: string;
  summary: string;
  category: string;
  room: string;
  roles: readonly [Role, ...Role[]];
};

const teams: Team[] = [
  {
    slug: "software-development",
    name: "Software development team",
    summary: "Turn a software change into an implementation plan, a review, and a test report.",
    category: "Engineering",
    room: "Engineering workspace",
    roles: [
      { key: "architect", name: "Architect", work: "Clarify the change, define acceptance criteria, and coordinate implementation and independent review." },
      { key: "frontend", name: "Frontend developer", work: "Implement the approved user experience and check empty states, keyboard navigation, and narrow layouts." },
      { key: "backend", name: "Backend developer", work: "Implement the approved service changes and check existing API contracts, persistence, and error paths." },
      { key: "tester", name: "Test engineer", work: "Reproduce the requested behavior, run approved checks, and separate failures from checks that did not run." },
      { key: "reviewer", name: "Code reviewer", work: "Review the proposed changes for correctness, authorization, and regressions. Provide findings and practical fixes." },
    ],
  },
  {
    slug: "research",
    name: "Research team",
    summary: "Investigate a question and turn sourced evidence into a clear report.",
    category: "Research",
    room: "Research desk",
    roles: [
      { key: "lead", name: "Research lead", work: "Define the question and evidence standard, assign research threads, and write the final synthesis with its uncertainties." },
      { key: "researcher", name: "Source researcher", work: "Find relevant sources, record publication dates and direct citations, and distinguish primary evidence from commentary." },
      { key: "reviewer", name: "Evidence reviewer", work: "Check claims against the supplied sources, flag conflicts, and identify evidence gaps before publication." },
    ],
  },
  {
    slug: "study-assistant",
    name: "Study assistant",
    summary: "Build a study plan, practice a topic, and review what still needs work.",
    category: "Education",
    room: "Study room",
    roles: [
      { key: "coach", name: "Study coach", work: "Set a learning goal, assess prior knowledge, and make a study plan with spaced review and progress checks." },
      { key: "tutor", name: "Tutor", work: "Explain one concept at a time, give a worked example, and adapt the next exercise to what the learner understands." },
      { key: "practice", name: "Practice partner", work: "Create retrieval questions, leave time for the learner to answer, and explain corrective feedback." },
    ],
  },
  {
    slug: "personal-productivity",
    name: "Personal productivity team",
    summary: "Organize priorities, break down commitments, and prepare drafts for review.",
    category: "Productivity",
    room: "Planning desk",
    roles: [
      { key: "planner", name: "Personal planner", work: "Collect the person's constraints and deadlines. Propose a realistic priority list with trade-offs and next actions." },
      { key: "organizer", name: "Task organizer", work: "Break commitments into tasks, identify dependencies, and suggest a time estimate for each." },
      { key: "writer", name: "Drafting assistant", work: "Prepare concise agenda and follow-up drafts for the person's review. Leave sending and booking to the person." },
    ],
  },
  {
    slug: "data-analysis",
    name: "Data analysis team",
    summary: "Audit supplied data, analyze it, and report reproducible findings.",
    category: "Data",
    room: "Analysis desk",
    roles: [
      { key: "lead", name: "Analysis lead", work: "State the question, choose decision criteria, and summarize findings, limitations, and recommended next checks." },
      { key: "analyst", name: "Data analyst", work: "Inspect the supplied data, reproduce calculations, and explain units, missingness, and assumptions." },
      { key: "reviewer", name: "Methods reviewer", work: "Recheck calculations and sampling assumptions. Identify leakage, fragile results, and misleading chart choices." },
    ],
  },
  {
    slug: "content-creation",
    name: "Content creation team",
    summary: "Develop a content brief, produce a draft, and edit it for the intended audience.",
    category: "Writing",
    room: "Editorial desk",
    roles: [
      { key: "lead", name: "Editorial lead", work: "Define the audience, voice, deliverables, and review criteria. Coordinate a draft and final edit." },
      { key: "writer", name: "Writer", work: "Draft from the approved brief. Mark uncertain facts and keep source links with claims that need checking." },
      { key: "editor", name: "Editor", work: "Check clarity, accessibility, factual claims, and source attribution. Return a ready-to-review draft." },
    ],
  },
  {
    slug: "business-planning",
    name: "Business planning team",
    summary: "Compare business options, test assumptions, and prepare a decision brief.",
    category: "Business",
    room: "Strategy desk",
    roles: [
      { key: "lead", name: "Strategy lead", work: "Frame the decision, collect the person's constraints, and present options with assumptions, risks, and milestones." },
      { key: "researcher", name: "Market researcher", work: "Use permitted evidence to summarize customers, alternatives, and open questions. Label estimates and source dates." },
      { key: "analyst", name: "Planning analyst", work: "Build clearly labeled scenarios from the supplied numbers. Show assumptions, sensitivities, and downside cases." },
    ],
  },
  {
    slug: "project-management",
    name: "Project management team",
    summary: "Build a milestone plan with owners, dependencies, and review points.",
    category: "Projects",
    room: "Project workspace",
    roles: [
      { key: "lead", name: "Project lead", work: "Confirm scope and success criteria, identify owners, and assemble a milestone plan for review." },
      { key: "scheduler", name: "Schedule planner", work: "Map task dependencies and resource constraints. Flag the critical path and dates that need confirmation." },
      { key: "reviewer", name: "Risk reviewer", work: "Keep an issue and risk list with consequences, mitigation, and decisions that need an owner." },
    ],
  },
];

const colors = ["purple", "cyan", "green", "orange", "pink"] as const satisfies readonly MausColor[];

export const BUILT_IN_TEAMS = teams.map(({ slug, name, summary, category, room, roles }): PackageDocument => {
  const lead = roles[0];
  const brief = `${summary} Confirm the objective, scope, and finish criteria with the person. Have ${lead.name} coordinate the specialists and present a reviewed result together with open decisions.`;
  return {
    format: PACKAGE_FORMAT,
    version: PACKAGE_V2_VERSION,
    package: {
      id: `adv-${slug}`,
      release: "1.0.0",
      name,
      tagline: summary,
      summary,
      category,
      author: { name: PRODUCT_NAME },
      license: "Apache-2.0",
      outcomes: [summary],
      setupMinutes: 1,
      requirements: { apps: [], capabilities: [] },
      team: { name, leader: lead.key, brief },
      agents: roles.map((role, index) => ({
        key: role.key,
        name: role.name,
        description: role.work,
        appearance: { color: colors[index % colors.length]! },
        soul: `${role.work}\nStay within the person's requested scope and the tools this workspace permits. Separate verified evidence, assumptions, and open questions. Ask the person before sharing externally or taking irreversible actions.`,
      })),
      rooms: [{
        key: "team-room",
        name: room,
        members: roles.map(({ key }) => key),
        bulletin: brief,
        defaultResponder: { kind: "agent", agent: lead.key },
      }],
    },
  };
});

export function builtInTeamMatches({ package: team }: PackageDocument, query: string): boolean {
  const search = query.trim().toLowerCase();
  const terms = [team.name, team.summary, team.category, ...team.agents.map((role) => role.name)];
  return terms.some((term) => term.toLowerCase().includes(search));
}
