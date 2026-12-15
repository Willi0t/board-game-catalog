export type InteractionLevel = 'low' | 'medium' | 'high';
export type WeightLevel = 'low' | 'medium' | 'high';

export interface PickerCriteria {
  players: number | null;
  weightLevels: WeightLevel[];
  includeUpcoming: boolean;
  gameTypes: string[];
  interactionLevels: InteractionLevel[];
  mechanics: string[];
}

export function defaultPickerCriteria(): PickerCriteria {
  return {
    players: null,
    weightLevels: [],
    includeUpcoming: false,
    gameTypes: [],
    interactionLevels: [],
    mechanics: [],
  };
}
