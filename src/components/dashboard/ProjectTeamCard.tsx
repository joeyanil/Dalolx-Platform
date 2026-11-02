import { Card } from "@/components/foundations/Card";
import type { ProjectTeamMember } from "@/domain/projects/project-team";

/** Client project page: who is working on this project. Name, role and (if they have one) job title — nothing else. */
export function ProjectTeamCard({ members }: { members: ProjectTeamMember[] }) {
  return (
    <Card>
      <h2 className="text-h4 font-medium text-text-primary dark:text-text-primary-dark">Your project team</h2>
      {members.length === 0 ? (
        <p className="mt-2 text-body-sm text-text-secondary dark:text-text-secondary-dark">We&apos;re assigning your team — you&apos;ll see them here.</p>
      ) : (
        <ul className="mt-3 flex flex-col gap-3" aria-label="Your project team">
          {members.map((m, i) => (
            <li key={`${m.name}-${i}`} className="flex flex-col" data-testid="team-member">
              <span className="text-body-sm font-medium text-text-primary dark:text-text-primary-dark">{m.name}</span>
              <span className="text-caption text-text-tertiary">{m.title ? `${m.role} · ${m.title}` : m.role}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
