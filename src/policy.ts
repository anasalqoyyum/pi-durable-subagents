import { Type } from 'typebox';
import type { Role } from './configuration.ts';
import type { ResolvedConfiguration } from './state.ts';

export const policyEntryType = 'durable-subagents.policy';

export const policyEntrySchema = Type.Object({ allowWrites: Type.Boolean() });

// User-installed roles are the authorization; project roles opt in per file so a cloned
// repository cannot grant itself write-capable subagents.
export function requiresSavedWriteAuthorization(configuration: ResolvedConfiguration): boolean {
  return requiresWriteAuthorization({
    tools: configuration.tools,
    ...configuration.roleProvenance,
  });
}

export function requiresWriteAuthorization(
  role: Pick<Role, 'tools'> & Partial<Pick<Role, 'source' | 'approved'>>,
): boolean {
  const writes = role.tools.some((tool) => tool === 'write' || tool === 'edit');

  if (!writes) return false;

  if (role.source === 'user') return false;

  if (role.source === 'project' && role.approved) return false;

  return true;
}
