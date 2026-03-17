---
description: Scaffolds a new standard Zustand Store.
---

# New Store Workflow

Run this workflow whenever there's a need for a new global state using Zustand.

## Steps

// turbo
1. Create a new file in `stores/[domain]/[name]Store.ts` (e.g., `stores/user/userStore.ts`).

2. The store MUST contain:
   - A clear TypeScript `interface` or `type` defining the state.
   - A separate TypeScript `interface` defining the actions (mutators).
   - An exported hook starting with `use...Store`.

3. Standard Zustand Template to use:
```typescript
import { create } from 'zustand';

interface ExampleState {
  data: string | null;
  isLoading: boolean;
}

interface ExampleActions {
  setData: (data: string) => void;
  setLoading: (loading: boolean) => void;
  reset: () => void;
}

export const useExampleStore = create<ExampleState & ExampleActions>((set) => ({
  data: null,
  isLoading: false,
  
  setData: (data) => set({ data }),
  setLoading: (isLoading) => set({ isLoading }),
  reset: () => set({ data: null, isLoading: false }),
}));
```

## Post-Completion
Write the implementation to the target file. Notify the user it is fully set up and strict typing has been applied.
