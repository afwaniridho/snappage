import { useCallback, useState } from 'react';
import type { Annotation, CropRect } from '../../shared/types';

export interface EditorDocumentState {
  crop: CropRect | null;
  annotations: Annotation[];
}

const INITIAL_DOC: EditorDocumentState = {
  crop: null,
  annotations: [],
};

export function useEditorHistory() {
  const [history, setHistory] = useState<{
    past: EditorDocumentState[];
    present: EditorDocumentState;
    future: EditorDocumentState[];
  }>({
    past: [],
    present: INITIAL_DOC,
    future: [],
  });

  const commit = useCallback(
    (updater: (prev: EditorDocumentState) => EditorDocumentState) => {
      setHistory((curr) => {
        const next = updater(curr.present);
        if (next === curr.present) return curr;
        return {
          past: [...curr.past.slice(-39), curr.present],
          present: next,
          future: [],
        };
      });
    },
    [],
  );

  const undo = useCallback(() => {
    setHistory((curr) => {
      if (curr.past.length === 0) return curr;
      const previous = curr.past[curr.past.length - 1];
      return {
        past: curr.past.slice(0, -1),
        present: previous,
        future: [curr.present, ...curr.future],
      };
    });
  }, []);

  const redo = useCallback(() => {
    setHistory((curr) => {
      if (curr.future.length === 0) return curr;
      const next = curr.future[0];
      return {
        past: [...curr.past, curr.present],
        present: next,
        future: curr.future.slice(1),
      };
    });
  }, []);

  const reset = useCallback(() => {
    setHistory({
      past: [],
      present: INITIAL_DOC,
      future: [],
    });
  }, []);

  return {
    state: history.present,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    hasEdits: history.present.crop !== null || history.present.annotations.length > 0,
    commit,
    undo,
    redo,
    reset,
  };
}
