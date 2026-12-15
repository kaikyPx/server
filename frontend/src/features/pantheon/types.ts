export type PantheonClass={key:string;name:string;min:number};
export type PantheonSeason={id:number;title:string;status:'active'|'finished';startsAt:string;endsAt:string};
export type PantheonPlayer={user_id:number;username:string;avatarUrl?:string|null;placement:number;points:number;wins:number;losses:number;class_key:string};
export type PantheonReward={id:number;title:string;placement_from:number|null;placement_to:number|null;class_key:string|null;image_url:string|null;items:{reward:import('@/features/admin/services/admin-content.service').AdminRewardPayload}[];structures:{name:string;cover?:string|null}[]};
export type PantheonAward={mail_id:number;title:string;image_url:string;season_title:string;season_id:number};
export type PantheonHub={seasons:PantheonSeason[];season:PantheonSeason|null;classes:PantheonClass[];players:PantheonPlayer[];me:PantheonPlayer|null;rewards:PantheonReward[];awards:PantheonAward[]};
