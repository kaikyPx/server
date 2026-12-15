export const PHASE_TITLES: Record<string, string> = {
  DRAW: 'DRAW PHASE',
  STANDBY: 'STANDBY PHASE',
  MAIN1: 'MAIN PHASE 1',
  BATTLE: 'BATTLE PHASE',
  MAIN2: 'MAIN PHASE 2',
  END: 'END PHASE',
};

export const PHASE_ORDER = ['DRAW', 'STANDBY', 'MAIN1', 'BATTLE', 'MAIN2', 'END'] as const;

export const PHASE_SHORT: Record<string, string> = {
  DRAW: 'DP',
  STANDBY: 'SP',
  MAIN1: 'MP1',
  BATTLE: 'BP',
  MAIN2: 'MP2',
  END: 'EP',
};
