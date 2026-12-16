import { useState } from "react";
import type { IpuzData } from "../CrosswordData";
import Modal from "../Modal";
import { ApiError, type BuilderApi } from "./api";
import { humanDate } from "./dates";
import { describeChanges, type Draft, type DraftSource, toIpuz } from "./model";
import type { SavePlan } from "./savePlan";

type Props = {
  api: BuilderApi;
  draft: Draft;
  plan: SavePlan;
  onSaved: (source: DraftSource) => void;
  onHide: () => void;
};

export default function SaveDialog({
  api,
  draft,
  plan,
  onSaved,
  onHide,
}: Props) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<{ message: string; errors: string[] }>();
  const puzzle: IpuzData = toIpuz(draft);
  const summary =
    draft.source && plan.kind !== "new"
      ? describeChanges(draft.source.puzzle, puzzle)
      : null;

  const save = async () => {
    if (plan.kind === "blocked") return;
    setSaving(true);
    setError(undefined);
    try {
      if (plan.kind === "move") {
        await api.move(plan.from, plan.to);
      }
      const { status } = await api.save(draft.title, puzzle);
      onSaved({ date: draft.title, status, puzzle });
    } catch (e) {
      setError(
        e instanceof ApiError
          ? { message: e.message, errors: e.errors }
          : { message: "Saving failed. Try again.", errors: [] },
      );
      setSaving(false);
    }
  };

  let heading: string;
  let detail: string | null = null;
  let action = "Save";
  switch (plan.kind) {
    case "blocked":
      heading = "Can't save";
      break;
    case "update":
      heading =
        plan.status === "published"
          ? `Update the live puzzle for ${humanDate(plan.date)}`
          : `Save the puzzle queued for ${humanDate(plan.date)}`;
      action = plan.status === "published" ? "Update live puzzle" : "Save";
      if (plan.status === "published") {
        detail = "Players get the new version straight away.";
      }
      break;
    case "move":
      heading = `Move to ${humanDate(plan.to)}`;
      detail = `The puzzle queued for ${humanDate(plan.from)} moves to ${humanDate(plan.to)}, with these changes.`;
      action = "Move and save";
      break;
    case "new":
      heading = `Queue for ${humanDate(plan.date)}`;
      detail = plan.replacesQueued
        ? `This replaces the puzzle already queued for ${humanDate(plan.date)}. There's no undo.`
        : "It goes live at 10am Singapore time that day.";
      action = plan.replacesQueued ? "Replace queued puzzle" : "Queue it";
      break;
  }

  const risky =
    plan.kind === "update" &&
    plan.status === "published" &&
    summary?.affectsProgress;

  return (
    <Modal onHide={onHide}>
      <h3>{heading}</h3>
      <div className="builder-save">
        {plan.kind === "blocked" && <p>{plan.reason}</p>}
        {detail && <p>{detail}</p>}
        {summary && (
          <ul className="builder-changes">
            {summary.changes.map((change) => (
              <li key={change}>{change}</li>
            ))}
          </ul>
        )}
        {risky && (
          <p className="builder-warning" role="alert">
            Players who have started this puzzle may see wrong letters, or
            letters in the wrong squares.
          </p>
        )}
        {error && (
          <div className="builder-error" role="alert">
            <p>{error.message}</p>
            {error.errors.length > 0 && (
              <ul>
                {error.errors.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
      {plan.kind !== "blocked" && (
        <button
          type="button"
          className="plain-button back-to-latest"
          disabled={saving}
          onClick={save}
        >
          {saving ? "Saving…" : action}
        </button>
      )}
    </Modal>
  );
}
