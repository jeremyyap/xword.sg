import { IconTrash } from "@tabler/icons-react";
import { format } from "date-fns";
import { useState } from "react";
import Modal from "../Modal";
import { deleteDraft, loadDrafts } from "./drafts";
import { type Draft, fromIpuz, IpuzError } from "./model";

type Props = {
  currentId: string;
  onOpen: (draft: Draft) => void;
  onHide: () => void;
};

const reason = (error: unknown) =>
  error instanceof IpuzError ? error.message : "That file couldn't be read.";

export default function OpenDialog({ currentId, onOpen, onHide }: Props) {
  const [drafts, setDrafts] = useState(() =>
    Object.values(loadDrafts()).sort((a, b) => b.updatedAt - a.updatedAt),
  );
  const [date, setDate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const openPublished = async () => {
    setError(null);
    setLoading(true);
    try {
      const response = await fetch(`/crosswords/${date}.json`);
      if (!response.ok) {
        throw new Error(`There's no published puzzle for ${date}.`);
      }
      // Older puzzles have titles like "03 Oct 2023": use the date.
      onOpen({ ...fromIpuz(await response.json()), title: date });
    } catch (e) {
      setError(
        e instanceof IpuzError || !(e instanceof Error) ? reason(e) : e.message,
      );
    } finally {
      setLoading(false);
    }
  };

  const importFile = async (file: File) => {
    setError(null);
    try {
      onOpen(fromIpuz(JSON.parse(await file.text())));
    } catch (e) {
      setError(reason(e));
    }
  };

  return (
    <Modal onHide={onHide}>
      <h3>Open</h3>

      <h4 className="builder-subhead">Published puzzle</h4>
      <div className="builder-row">
        <input
          type="date"
          value={date}
          aria-label="Publish date"
          onChange={(e) => setDate(e.target.value)}
        />
        <button
          type="button"
          className="plain-button builder-tool"
          disabled={!date || loading}
          onClick={openPublished}
        >
          {loading ? "Opening…" : "Open"}
        </button>
      </div>

      <h4 className="builder-subhead">ipuz file</h4>
      <input
        type="file"
        accept=".json,.ipuz,application/json"
        aria-label="ipuz file"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            importFile(file);
          }
        }}
      />

      {error && (
        <p className="builder-error" role="alert">
          {error}
        </p>
      )}

      <h4 className="builder-subhead">Drafts in this browser</h4>
      {drafts.length === 0 ? (
        <p className="builder-note">No drafts yet.</p>
      ) : (
        <ul className="builder-drafts">
          {drafts.map((draft) => (
            <li key={draft.id}>
              <button
                type="button"
                className="plain-button link-button"
                onClick={() => onOpen(draft)}
              >
                {draft.title || "Untitled"} · {draft.width}×{draft.height}
                {draft.id === currentId && " (open now)"}
              </button>
              <span className="builder-note">
                {format(draft.updatedAt, "d MMM, h:mm a")}
              </span>
              {draft.id !== currentId && (
                <button
                  type="button"
                  className="plain-button builder-delete"
                  aria-label={`Delete draft ${draft.title || "Untitled"}`}
                  onClick={() => {
                    if (confirm("Delete this draft? This can't be undone.")) {
                      deleteDraft(draft.id);
                      setDrafts((list) =>
                        list.filter((d) => d.id !== draft.id),
                      );
                    }
                  }}
                >
                  <IconTrash size={18} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
