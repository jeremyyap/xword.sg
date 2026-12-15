import { useCallback, useEffect, useMemo, useState } from "react";
import type { IpuzData } from "./CrosswordData";
import App from "./App";
import { format } from "date-fns";

export default function AppContainer() {
  const urlParams = new URLSearchParams(window.location.search);
  const titleParam = urlParams.get("t") ?? "latest";

  const [ipuzData, setIpuzData] = useState<IpuzData | null>(null);
  const [puzzleTitle, setPuzzleTitle] = useState<string>(titleParam);

  const puzzleDate = useMemo(() => {
    const date = new Date(titleParam);
    return isNaN(date.getTime()) ? new Date() : date;
  }, [titleParam]);

  const setPuzzleDate = useCallback((newDate: Date) => {
    const dateString = format(newDate, "yyyy-MM-dd");
    setPuzzleTitle(dateString);

    const newUrl = new URL(window.location.href);
    newUrl.searchParams.set("t", dateString);
    window.history.replaceState({}, "", newUrl);
  }, []);

  useEffect(() => {
    // Cancelled if the date changes before it arrives.
    const controller = new AbortController();
    fetch(`/crosswords/${puzzleTitle}.json`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) {
          throw new Error(`Loading the puzzle failed: ${response.status}`);
        }
        return response.json();
      })
      .then((data: IpuzData) => setIpuzData(data))
      .catch(() => {
        // An unknown date (or a bad link) shows the latest puzzle instead.
        if (!controller.signal.aborted) {
          setPuzzleTitle("latest");
        }
      });
    return () => controller.abort();
  }, [puzzleTitle]);

  if (ipuzData != null) {
    return (
      <App
        key={ipuzData.title}
        puzzleDate={puzzleDate}
        setPuzzleDate={setPuzzleDate}
        ipuzData={ipuzData}
      />
    );
  }
  return <div />;
}
