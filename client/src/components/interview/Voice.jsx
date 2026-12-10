import { useEffect, useRef, useState } from "react";
import { Mic, Square, Volume2 } from "lucide-react";

const locales = {
  english: "en-US",
  hindi: "hi-IN",
  spanish: "es-ES",
  french: "fr-FR",
  german: "de-DE",
  japanese: "ja-JP",
  portuguese: "pt-BR",
};
export default function Voice({ language, question, answer, onTranscript, onTurnEnd, readAloud, disabled }) {
  const [state, setState] = useState("idle"),
    [error, setError] = useState("");
  const live = useRef(null),
    canvas = useRef(null),
    utterance = useRef(null),
    callback = useRef(onTranscript);
  useEffect(() => {
    callback.current = onTranscript;
  }, [onTranscript]);
  const recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const locale =
    locales[language.toLowerCase()] || (/^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(language) ? language : null);
  function stop() {
    const active = live.current;
    live.current = null;
    active?.recognizer?.abort();
    active?.stream?.getTracks().forEach((t) => t.stop());
    if (active?.frame) cancelAnimationFrame(active.frame);
    active?.context?.close().catch(() => {});
    if (utterance.current) {
      utterance.current = null;
      window.speechSynthesis?.cancel();
    }
  }
  useEffect(() => {
    if (disabled) {
      stop();
      setState("idle");
    }
    return stop;
  }, [question, disabled]);
  async function dictate() {
    stop();
    setError("");
    setState("starting");
    const run = { pauses: [], lastSound: 0, quietSince: 0, hadError: false };
    live.current = run;
    try {
      if (navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (live.current !== run) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        run.stream = stream;
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) {
          run.context = new AC();
          const analyser = run.context.createAnalyser();
          run.context.createMediaStreamSource(stream).connect(analyser);
          analyser.fftSize = 256;
          const samples = new Uint8Array(analyser.fftSize);
          function draw() {
            if (live.current !== run) return;
            analyser.getByteTimeDomainData(samples);
            const now = performance.now();
            let energy = 0;
            for (const v of samples) energy += ((v - 128) / 128) ** 2;
            if (Math.sqrt(energy / samples.length) >= 0.025) {
              if (run.quietSince && now - run.quietSince >= 2000) run.pauses.push(now - run.quietSince);
              run.lastSound = now;
              run.quietSince = 0;
            } else if (run.lastSound && !run.quietSince) run.quietSince = now;
            const c = canvas.current,
              g = c?.getContext("2d");
            if (g) {
              g.clearRect(0, 0, c.width, c.height);
              g.beginPath();
              g.strokeStyle = "#ee7945";
              samples.forEach((v, i) => {
                const x = (i * c.width) / samples.length,
                  y = (v * c.height) / 256;
                if (i) g.lineTo(x, y);
                else g.moveTo(x, y);
              });
              g.stroke();
            }
            run.frame = requestAnimationFrame(draw);
          }
          draw();
        }
      }
      const r = new recognition();
      run.recognizer = r;
      r.interimResults = true;
      r.continuous = false;
      if (locale) r.lang = locale;
      const prefix = answer.trim();
      let started = 0,
        lastEnd = 0,
        spoken = "",
        durationMs = 0;
      const pausesMs = [];
      r.onspeechstart = () => {
        const now = performance.now();
        if (lastEnd) pausesMs.push(now - lastEnd);
        started = now;
      };
      r.onspeechend = () => {
        lastEnd = performance.now();
        if (started) durationMs += lastEnd - started;
        started = 0;
      };
      r.onstart = () => {
        if (live.current === run) setState("listening");
      };
      r.onresult = (e) => {
        if (live.current !== run) return;
        spoken = Array.from(e.results, (result) => result[0].transcript.trim()).join(" ");
        callback.current([prefix, spoken].filter(Boolean).join(" "), null);
      };
      r.onerror = (e) => {
        run.hadError = true;
        if (live.current === run) setError("Dictation stopped (" + e.error + "). You can type or try again.");
      };
      r.onend = () => {
        if (live.current !== run) return;
        if (started) durationMs += performance.now() - started;
        const text = [prefix, spoken].filter(Boolean).join(" ");
        const timing =
          !prefix && durationMs > 0
            ? {
                durationMs: durationMs + pausesMs.reduce((a, b) => a + b, 0),
                pausesMs: run.context ? run.pauses : pausesMs,
              }
            : null;
        if (spoken) callback.current(text, timing);
        stop();
        setState("idle");
        if (spoken && !run.hadError && !run.manualStop) onTurnEnd?.(text, timing);
      };
      r.start();
    } catch {
      if (live.current === run) {
        stop();
        setState("idle");
        setError("Microphone unavailable. Check browser permissions or type your answer.");
      }
    }
  }
  function speak() {
    stop();
    setError("");
    const u = new SpeechSynthesisUtterance(question);
    utterance.current = u;
    if (locale) u.lang = locale;
    u.onend = () => {
      if (utterance.current === u) {
        utterance.current = null;
        setState("idle");
      }
    };
    u.onerror = () => {
      if (utterance.current === u) {
        setState("idle");
        setError("Speech playback is unavailable.");
      }
    };
    setState("speaking");
    window.speechSynthesis.speak(u);
  }
  useEffect(() => {
    if (readAloud && !disabled && window.speechSynthesis) speak();
    // Playback is tied to this question. Finishing dictation must never restart playback.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readAloud, question]);
  return (
    <div className="fi-voice">
      <div className="fi-actions">
        <button type="button" disabled={disabled || !recognition} onClick={dictate}>
          <Mic size={16} />
          Dictate
        </button>
        <button type="button" disabled={disabled || !window.speechSynthesis} onClick={speak}>
          <Volume2 size={16} />
          Read question
        </button>
        {state !== "idle" && (
          <button
            type="button"
            onClick={() => {
              if (state === "listening" && live.current) {
                live.current.manualStop = true;
                live.current.recognizer.stop();
              } else {
                stop();
                setState("idle");
              }
            }}
          >
            <Square size={14} />
            Stop
          </button>
        )}
        <span role="status">
          {state === "speaking"
            ? "Interviewer speaking"
            : state === "listening"
              ? "Listening to you"
              : state === "starting"
                ? "Opening microphone…"
                : ""}
        </span>
      </div>
      <canvas
        ref={canvas}
        width="300"
        height="30"
        hidden={state !== "listening"}
        aria-label="Live microphone waveform"
      />
      {!recognition && <p>This browser does not offer dictation. Type your answer below.</p>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
