import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth0 } from "@auth0/auth0-react";
import { fetchSave, prepareSave, type PreparedSave, sendSave } from "./api";
import { filledCount, type Grid, isGrid } from "./localProgress";

// How often unsaved changes go to the server. Progress is also kept in the
// browser on every change, so this only limits how stale the other devices'
// copy can be; it is also sent when the tab is hidden and on completion.
const SYNC_INTERVAL_MS = 30_000;

export type SyncStatus = "idle" | "syncing" | "login-required";

type Options = {
  date: string;
  height: number;
  width: number;
  inputGrid: Grid;
  setInputGrid: (grid: Grid) => void;
  // The player has changed the grid in this session.
  hasEdited: boolean;
  completed: boolean;
};

export default function useServerSync({
  date,
  height,
  width,
  inputGrid,
  setInputGrid,
  hasEdited,
  completed,
}: Options): SyncStatus {
  const { getAccessTokenSilently, isAuthenticated, isLoading } = useAuth0();
  const [status, setStatus] = useState<SyncStatus>("idle");

  const latestGrid = useRef(inputGrid);
  const prepared = useRef<{ grid: Grid; save: PreparedSave } | null>(null);
  const token = useRef<string | null>(null);
  // The server copy has been loaded and merged, so uploads can't overwrite
  // progress made on another device.
  const loaded = useRef(false);
  const unsynced = useRef(false);
  const inFlight = useRef(false);
  const loginRequired = useRef(false);

  latestGrid.current = inputGrid;

  useEffect(() => {
    if (hasEdited) {
      unsynced.current = true;
    }
  }, [inputGrid, hasEdited]);

  // Keep a ready-to-send body for the current grid.
  useEffect(() => {
    let current = true;
    prepareSave({ inputGrid }).then((save) => {
      if (current) {
        prepared.current = { grid: inputGrid, save };
      }
    });
    return () => {
      current = false;
    };
  }, [inputGrid]);

  const getToken = useCallback(async () => {
    try {
      const accessToken = await getAccessTokenSilently();
      if (!accessToken) {
        throw new Error("No access token");
      }
      token.current = accessToken;
      return accessToken;
    } catch (error) {
      // Usually login_required: keep playing and saving locally.
      token.current = null;
      loginRequired.current = true;
      setStatus("login-required");
      throw error;
    }
  }, [getAccessTokenSilently]);

  const load = useCallback(async () => {
    if (inFlight.current || loginRequired.current) {
      return;
    }
    inFlight.current = true;
    setStatus("syncing");
    try {
      const server = await fetchSave(await getToken(), date);
      const serverGrid =
        server && isGrid(server.inputGrid, height, width)
          ? server.inputGrid
          : null;
      const serverCount = serverGrid ? filledCount(serverGrid) : 0;
      const localCount = filledCount(latestGrid.current);
      // Keep whichever copy has more cells filled in.
      if (serverGrid && serverCount > localCount) {
        setInputGrid(serverGrid);
      } else if (localCount > serverCount) {
        unsynced.current = true;
      }
      loaded.current = true;
    } catch {
      // Retried on the next tick.
    } finally {
      inFlight.current = false;
      if (!loginRequired.current) {
        setStatus("idle");
      }
    }
  }, [date, height, width, getToken, setInputGrid]);

  const upload = useCallback(async () => {
    if (
      !loaded.current ||
      !unsynced.current ||
      inFlight.current ||
      loginRequired.current
    ) {
      return;
    }
    inFlight.current = true;
    unsynced.current = false;
    setStatus("syncing");
    try {
      const grid = latestGrid.current;
      const save =
        prepared.current?.grid === grid
          ? prepared.current.save
          : await prepareSave({ inputGrid: grid });
      await sendSave(await getToken(), date, save);
    } catch {
      unsynced.current = true;
    } finally {
      inFlight.current = false;
      if (!loginRequired.current) {
        setStatus("idle");
      }
    }
  }, [date, getToken]);

  useEffect(() => {
    if (isLoading || !isAuthenticated) {
      return;
    }
    load();
    const interval = setInterval(
      () => (loaded.current ? upload() : load()),
      SYNC_INTERVAL_MS,
    );
    return () => clearInterval(interval);
  }, [isLoading, isAuthenticated, load, upload]);

  useEffect(() => {
    if (completed && hasEdited) {
      upload();
    }
  }, [completed, hasEdited, upload]);

  // When the tab is hidden or closed there's no time for async work, so send
  // the prepared body with the last token; it survives the page via keepalive.
  useEffect(() => {
    if (!isAuthenticated) {
      return;
    }
    const flush = () => {
      if (document.visibilityState !== "hidden") {
        return;
      }
      const ready = prepared.current;
      if (
        !loaded.current ||
        !unsynced.current ||
        loginRequired.current ||
        !token.current ||
        ready?.grid !== latestGrid.current
      ) {
        return;
      }
      unsynced.current = false;
      sendSave(token.current, date, ready.save, true).catch(() => {
        unsynced.current = true;
      });
    };
    document.addEventListener("visibilitychange", flush);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", flush);
      window.removeEventListener("pagehide", flush);
    };
  }, [isAuthenticated, date]);

  return status;
}
