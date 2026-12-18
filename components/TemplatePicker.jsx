"use client";
import { useEffect, useRef, useState } from "react";
import { ALPR_TEMPLATES } from "../lib/alprTemplates";

function Fill({ text }) {
  return text.split(/\u0001(\d+)\u0001/g).map((part, i) =>
    i % 2 ? <sup key={i} className="tp-ref">{part}</sup> : part
  );
}

function Letter({ blocks }) {
  return blocks.map((b, i) => {
    if (b.t === "lines")
      return (
        <p key={i}>
          {b.v.map((l, j) => (
            <span key={j} className="tp-line"><Fill text={l} /></span>
          ))}
        </p>
      );
    if (b.t === "strong") return <p key={i}><strong><Fill text={b.v} /></strong></p>;
    if (b.t === "re")
      return (
        <p key={i} className="tp-re"><strong>Re:</strong><strong><Fill text={b.v} /></strong></p>
      );
    if (b.t === "part") return <p key={i} className="tp-part"><strong>{b.v}</strong></p>;
    if (b.t === "item")
      return (
        <p key={i} className="tp-item"><span className="tp-num">{b.n}</span><span><Fill text={b.v} /></span></p>
      );
    return <p key={i}><Fill text={b.v} /></p>;
  });
}

export default function TemplatePicker() {
  const [key, setKey] = useState(ALPR_TEMPLATES[0].key);
  const [copied, setCopied] = useState(false);
  const timer = useRef(null);
  const t = ALPR_TEMPLATES.find((x) => x.key === key);

  // #both, #search-and-access, #event-log-sharing-and-configuration open that letter.
  useEffect(() => {
    const fromHash = () => {
      const k = decodeURIComponent(window.location.hash.slice(1));
      if (ALPR_TEMPLATES.some((x) => x.key === k)) setKey(k);
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);

  function pick(k) {
    setKey(k);
    setCopied(false);
    history.replaceState(null, "", "#" + k);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(t.text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = t.text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 2500);
  }

  return (
    <div className="tp">
      <div className="tp-tabs" role="tablist" aria-label="Templates">
        {ALPR_TEMPLATES.map((x) => (
          <button
            key={x.key}
            type="button"
            role="tab"
            id={`tp-tab-${x.key}`}
            aria-selected={x.key === key}
            aria-controls="tp-panel"
            className={`tp-tab ${x.key === key ? "tp-tab--on" : ""}`}
            onClick={() => pick(x.key)}
          >
            {x.label}
          </button>
        ))}
      </div>

      <div className="tp-actions">
        <a href={t.docx} download={t.file}>
          Download .docx
        </a>
        <button type="button" onClick={copy}>
          {copied ? "Copied" : "Copy"}
        </button>
      </div>

      <div id="tp-panel" role="tabpanel" aria-labelledby={`tp-tab-${key}`} className="tp-paper">
        <Letter blocks={t.blocks} />
        <ol className="tp-notes">
          {t.notes.map((n, i) => (
            <li key={i}>{n}</li>
          ))}
        </ol>
      </div>
    </div>
  );
}
