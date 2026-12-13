import { create } from 'zustand';
import type { FolderPort } from '../../platform/folders';
import type { AskSave, SaveRequest, SaveTarget } from './saveTypes';

export interface PendingSave {
  /** Sube con cada petición: la ventana empieza de cero con cada una. */
  id: number;
  request: SaveRequest;
  /** Responde y cierra la ventana; si la petición ya no es la abierta, solo responde. */
  resolve: (target: SaveTarget | null) => void;
}

interface SaveUiState {
  /** La ventana abierta con su petición; null = cerrada. */
  pending: PendingSave | null;
  /** Las carpetas del escritorio; null en el navegador, que descarga. */
  folders: FolderPort | null;
}

export const useSaveUi = create<SaveUiState>()(() => ({ pending: null, folders: null }));

let lastId = 0;

/** La ventana de guardado, para el resto de la app fuera de React. */
export const saveUi: { ask: AskSave; setFolders(port: FolderPort | null): void } = {
  /** Abre la ventana y espera. Una petición nueva cancela la anterior con null. */
  ask(request) {
    useSaveUi.getState().pending?.resolve(null);
    return new Promise((resolve) => {
      const id = ++lastId;
      useSaveUi.setState({
        pending: {
          id,
          request,
          resolve: (target) => {
            if (useSaveUi.getState().pending?.id === id) useSaveUi.setState({ pending: null });
            resolve(target);
          },
        },
      });
    });
  },

  setFolders(port) {
    useSaveUi.setState({ folders: port });
  },
};
