import { useEffect, useState } from "react";
import { currentTrial, finishTrial } from "../guestTrial";

export default function useTrialPrompt(tool) {
  const [trial] = useState(() => {
    const entry = currentTrial();
    return entry?.tool === tool ? entry : null;
  });
  useEffect(() => { finishTrial(trial?.id); }, [trial]);
  return typeof trial?.prompt === "string" ? trial.prompt.slice(0, tool === "sketch-to-image" ? 500 : 1200) : "";
}
