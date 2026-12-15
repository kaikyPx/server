import { create } from 'zustand';

interface DeckEditorUiState {
  isEditingDeck: boolean;
  setEditingDeck: (editing: boolean) => void;
}

export const useDeckEditorUiStore = create<DeckEditorUiState>((set) => ({
  isEditingDeck: false,
  setEditingDeck: (editing) => set({ isEditingDeck: editing }),
}));
