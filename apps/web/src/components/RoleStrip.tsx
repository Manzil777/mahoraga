import type { Role } from '@mahoraga/data/types';
import { renderRoleBadgeSvg } from '../graphics/svgBadges.ts';

export interface RoleStripProps {
  role: Role;
  onSelectRole: (role: Role) => void;
  disabled?: boolean;
}

const ROLE_OPTIONS: ReadonlyArray<{ id: Role; label: string; iconUri: string }> = (
  [
    { id: 'gold', label: 'Gold' },
    { id: 'mid', label: 'Mid' },
    { id: 'exp', label: 'Exp' },
    { id: 'jungle', label: 'Jungle' },
    { id: 'roam', label: 'Roam' },
  ] as const
).map((entry) => ({
  ...entry,
  iconUri: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
    renderRoleBadgeSvg(entry.id, 20),
  )}`,
}));

export function RoleStrip({
  role,
  onSelectRole,
  disabled = false,
}: RoleStripProps) {
  return (
    <div className="role-strip" role="group" aria-label="Role">
      {ROLE_OPTIONS.map((option) => {
        const isActive = role === option.id;
        return (
          <button
            key={option.id}
            type="button"
            className={isActive ? 'role-btn role-btn--active' : 'role-btn'}
            aria-pressed={isActive}
            disabled={disabled}
            onClick={() => onSelectRole(option.id)}
          >
            <img
              src={option.iconUri}
              alt=""
              aria-hidden="true"
              width={20}
              height={20}
              className="role-btn__icon"
            />
            <span>{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
