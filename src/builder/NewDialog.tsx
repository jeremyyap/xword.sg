import { useState } from "react";
import Modal from "../Modal";
import { MAX_SIZE, MIN_SIZE } from "./model";
import { humanDate } from "./dates";

type Props = {
  // Set when starting a puzzle for an empty day in the schedule.
  date?: string;
  onCreate: (width: number, height: number) => void;
  onHide: () => void;
};

const PRESETS = [5, 7, 9, 11, 13, 15];
const SIZES = Array.from(
  { length: MAX_SIZE - MIN_SIZE + 1 },
  (_, i) => MIN_SIZE + i,
);

export default function NewDialog({ date, onCreate, onHide }: Props) {
  const [width, setWidth] = useState(5);
  const [height, setHeight] = useState(5);

  return (
    <Modal onHide={onHide}>
      <h3>New puzzle{date && ` for ${humanDate(date)}`}</h3>
      <div className="builder-presets">
        {PRESETS.map((size) => (
          <button
            key={size}
            type="button"
            className="plain-button builder-tool"
            aria-pressed={width === size && height === size}
            onClick={() => {
              setWidth(size);
              setHeight(size);
            }}
          >
            {size}×{size}
          </button>
        ))}
      </div>
      <div className="builder-dims">
        <label className="builder-field">
          <span>Width</span>
          <select
            value={width}
            onChange={(e) => setWidth(Number(e.target.value))}
          >
            {SIZES.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label className="builder-field">
          <span>Height</span>
          <select
            value={height}
            onChange={(e) => setHeight(Number(e.target.value))}
          >
            {SIZES.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
      </div>
      <p className="builder-note">
        The current draft stays saved; find it again under Open.
      </p>
      <button
        type="button"
        className="plain-button back-to-latest"
        onClick={() => onCreate(width, height)}
      >
        Create {width}×{height}
      </button>
    </Modal>
  );
}
