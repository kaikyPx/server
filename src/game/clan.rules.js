'use strict';

const MAX_CLAN_MEMBERS = 10;
const CONTRIBUTION_PERCENT = 10;
const ROLE_PERMISSIONS = Object.freeze({
  leader: ['manage_clan','manage_members','manage_roles','review_applications','view_vault','distribute_coins','distribute_diamonds','distribute_chips'],
  vice_leader: ['manage_members','manage_roles','review_applications','view_vault','distribute_coins','distribute_diamonds','distribute_chips'],
  officer: ['review_applications','invite_members'],
  member: [],
  recruit: []
});
function hasPermission(role, permission) { return (ROLE_PERMISSIONS[role] || []).includes(permission); }
function contributionFor(amount) { return Math.floor(Math.max(0, Number(amount) || 0) * CONTRIBUTION_PERCENT / 100); }
function canPromote(actorRole, targetRole, newRole) {
  if (actorRole === 'leader') return targetRole !== 'leader' && newRole !== 'leader';
  if (actorRole === 'vice_leader') return !['leader','vice_leader'].includes(targetRole) && !['leader','vice_leader'].includes(newRole);
  return false;
}
module.exports = { MAX_CLAN_MEMBERS, CONTRIBUTION_PERCENT, ROLE_PERMISSIONS, hasPermission, contributionFor, canPromote };
