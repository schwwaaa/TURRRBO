/* src/components/Masthead.tsx — the logo, and the assistant who reports what is going on. */
import { useEffect, useState } from "react";
import { useGeneratorStore } from "../store/generatorStore";
import wordmark from "../assets/gui/wordmark.png";
import assistant from "../assets/gui/assistant.jpg";
import unwell from "../assets/gui/assistant-bad.jpg";

const WORKING = ["Counting the fingers.", "Adding more teeth.", "Smoothing over one eye.", "Delving into it.", "Almost the right number of ears."];
const DONE = ["It has nearly all of its features.", "I have removed the seams.", "Nobody will notice.", "It looks just like the real thing.", "I added something extra."];

export function Masthead() {
  const {
    backendStatus, backendError, models, selectedModelId, generating, batchSize, batchDone,
    lastResult, previewImagePath, history, cutout, cutoutError, cutting,
  } = useGeneratorStore();

  // After 20 seconds, say why it's taking long.
  const [slow, setSlow] = useState(false);
  useEffect(() => { const t = setTimeout(() => setSlow(true), 20_000); return () => clearTimeout(t); }, []);

  const failed = !generating && lastResult?.ok === false;
  const model = models.find((m) => m.id === selectedModelId);
  const downloading = models.find((m) => m.state === "downloading");
  const gpu = backendStatus?.device === "mps" ? "the Apple GPU" : `the ${backendStatus?.device?.toUpperCase()}`;

  // The opening word is the joke. What follows always says what is really happening.
  let says: [string, string];
  if (backendError) says = ["I apologize for the confusion!", `The backend didn't start. ${backendError}`];
  else if (!backendStatus?.healthy) says = ["Certainly!", slow
    ? "I'm still starting the backend. Your computer checks a new app the first time, which can take a few minutes."
    : "I'm starting the backend. The first time takes longer."];
  else if (failed) says = ["You're absolutely right, and I apologize!", "That image didn't work. The reason is on the screen."];
  else if (generating) says = ["Absolutely!", `Making ${batchSize > 1 ? `image ${Math.min(batchDone + 1, batchSize)} of ${batchSize}` : "your image"} on ${gpu}. ${WORKING[(history.length + batchDone) % WORKING.length]}`];
  else if (downloading) says = ["Great choice!", `${downloading.name} is downloading.`];
  else if (cutting) says = ["Certainly!", "I'm cutting out the subject."];
  else if (cutoutError) says = ["You're absolutely right, and I apologize!", cutoutError];
  else if (cutout) says = ["Here is your cutout!", "Export PNG saves it with a see-through background."];
  else if (!model) says = ["Great question!", "Pick a head on the left and download it to begin."];
  else if (previewImagePath) says = ["Here is your image!", DONE[history.length % DONE.length]];
  else says = ["Hello!", `${model.name} is ready on ${gpu}. Press Make slop.`];

  return (
    <header className="masthead">
      <h1><img src={wordmark} alt="TURRRBO" className="wordmark" /></h1>
      <div className="says" role="status">
        <p><strong>{says[0]}</strong> {says[1]}</p>
        <img src={failed || backendError ? unwell : assistant} alt="" className="says__face" />
      </div>
    </header>
  );
}
