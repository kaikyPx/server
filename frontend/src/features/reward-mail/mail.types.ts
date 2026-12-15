import type { AdminRewardPayload } from '@/features/admin/services/admin-content.service';
import type { RewardDrawnCard, RewardPackPresentation } from '@/features/missions/components/reward-opening';
export type MailReward = {reward:AdminRewardPayload;rewardVisuals:{type:string;label:string;imageUrl:string;quantity:number}[]};
export type PantheonTrophy = {title:string;imageUrl:string};
export type Mail = {id:number;title:string;message:string;createdAt:string;claimedAt:string|null;items:MailReward[];pantheonTrophy?:PantheonTrophy;structures:{name:string;cover:string|null}[]};
export type MailPage = {page:number;hasMore:boolean;messages:Mail[]};
export type ClaimResponse = {ok:boolean;title:string;pantheonTrophy?:PantheonTrophy;results:(MailReward & {packCards:RewardDrawnCard[];randomCardResults:RewardDrawnCard[];packPresentation:RewardPackPresentation|null})[];decks:{id:number;name:string}[]};
