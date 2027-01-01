"use client";

import { useEffect, useState } from "react";

export default function ReadAloudButton({ text }: { text: string }) {
  const [speaking, setSpeaking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => () => {
    if (speaking) window.speechSynthesis?.cancel();
  }, [speaking]);

  function toggle() {
    setError(null);
    if (typeof window.speechSynthesis === "undefined" || typeof SpeechSynthesisUtterance === "undefined") {
      setError("Oplæsning er ikke tilgængelig i denne browser.");
      return;
    }
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "da-DK";
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => {
      setSpeaking(false);
      setError("Oplæsningen kunne ikke starte. Prøv igen.");
    };
    setSpeaking(true);
    window.speechSynthesis.speak(utterance);
  }

  return (
    <span className="read-aloud-control">
      <button type="button" className="primary-small read-aloud-button" aria-pressed={speaking} onClick={toggle}>
        {speaking ? "Stop oplæsning" : "Læs højt"}
      </button>
      {error && <span className="task-desc" role="alert">{error}</span>}
    </span>
  );
}
