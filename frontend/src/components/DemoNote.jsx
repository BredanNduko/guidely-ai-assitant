import { resetDemo } from "../demo/server.js";

export default function DemoNote() {
  function startOver() {
    resetDemo();
    window.location.reload();
  }

  return (
    <div className="demo-note">
      <p>
        Demo. It finds answers by matching words, and your files never leave this browser. The
        full app uses embeddings and a language model.
      </p>
      <button type="button" className="button link" onClick={startOver}>
        Start over
      </button>
    </div>
  );
}
