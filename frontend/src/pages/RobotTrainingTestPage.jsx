import React, { useEffect, useReducer, useRef, useState } from "react";
import TrainingIcon from "./robot-training/TrainingIcon.jsx";
import { commandLabels, createPlayback, playbackReducer, starterRoutine, stepDuration, validateSteps } from "./robot-training/demo.js";
import logo from "./robot-training/assets/henry-logo.png";
import hank from "./robot-training/assets/hank.webp";
import aisle from "./robot-training/assets/bu120-aisle.webp";
import "./RobotTrainingTestPage.css";

const manualControls = [
  { command: "stand", icon: "arrow-up-from-line" },
  { command: "lie", icon: "arrow-down-to-line" },
  { command: "left", icon: "rotate-ccw" },
  { command: "right", icon: "rotate-cw" },
  { command: "capture", icon: "camera" },
];

const resources = [
  { title: "D1 EDU user manual", source: "AGIBOT document center", icon: "book-open", url: "https://agibot.com/DOCS/OS/d1-pro-edu" },
  { title: "D1 operating video", source: "AGIBOT on YouTube · 6 min 47 sec", icon: "circle-play", url: "https://www.youtube.com/watch?v=P8Jj7pWgAmQ" },
];

function RobotControls({ playback, dispatch }) {
  const { robot, run, note } = playback;
  return (
    <section className="rt-panel rt-control" aria-labelledby="rt-robot">
      <div className="rt-identity">
        <img src={hank} alt="Hank, the gray AGIBOT robot dog with yellow feet" />
        <div><h2 id="rt-robot">Hank</h2><span className="rt-model">AGIBOT D1 EDU</span></div>
        <span className="rt-posture" data-standing={robot.standing}>{robot.standing ? "Standing" : "At rest"}</span>
      </div>
      <div className="rt-control-body">
        <h3>Quick controls</h3>
        <div className="rt-command-grid">
          {manualControls.map(({ command, icon }) => {
            const turn = command === "left" || command === "right";
            return (
              <button key={command} type="button"
                className={"rt-action rt-command" + (command === "capture" ? " rt-capture" : "")}
                disabled={Boolean(run) || (turn && !robot.standing)}
                onClick={() => dispatch({ type: "manual", command })}>
                <TrainingIcon name={icon} />{commandLabels[command]}
              </button>
            );
          })}
          <button type="button" className="rt-action rt-command rt-stop" onClick={() => dispatch({ type: "stop" })}>
            <TrainingIcon name="square" />Stop motion
          </button>
        </div>
        <p className="rt-command-note" role="status">{note}</p>
      </div>
    </section>
  );
}

function SampleCamera({ playback, editor = false, onStop }) {
  const titleId = editor ? "rt-test-title" : "rt-camera-title";
  const { robot } = playback;
  let cameraResult = "Ready to capture a SnapShot";
  if (robot.inspected) cameraResult = "Demo result · Obstruction flagged in the aisle";
  else if (robot.captures) cameraResult = "Sample SnapShot " + robot.captures + " captured";
  return (
    <section className={"rt-panel " + (editor ? "rt-test-preview" : "rt-camera")} aria-labelledby={titleId}>
      <div className="rt-panel-head">
        <h2 id={titleId}>{editor ? "Test preview" : "Camera preview"}</h2>
        <span className="rt-frame-label"><span aria-hidden="true" />Sample frame</span>
      </div>
      <div className={"rt-photo" + (editor ? " rt-test-image" : "")}>
        <img src={aisle} alt="BU120 main aisle with a yellow floor fan and a blue bag near the walkway" />
        {!editor && <div className="rt-camera-corners" aria-hidden="true"><b /><b /><b /></div>}
        <div className="rt-photo-caption"><TrainingIcon name="map-pin" />BU120 main aisle</div>
      </div>
      {editor ? (
        <div className="rt-test-detail">
          <div className="rt-test-head">
            <h3>Test result</h3>
            {playback.run?.target === "editor" && (
              <button type="button" className="rt-text-button rt-text-stop" onClick={onStop}>
                <TrainingIcon name="square" />Stop test
              </button>
            )}
          </div>
          <p role="status" data-alert={playback.testFlagged}>{playback.testResult}</p>
        </div>
      ) : (
        <div className="rt-camera-result" role="status" data-alert={robot.inspected}>
          <TrainingIcon name="image" /><span>{cameraResult}</span>
        </div>
      )}
    </section>
  );
}

function SavedRoutines({ routines, busy, onRun, onEdit }) {
  return (
    <section className="rt-panel rt-saved" aria-labelledby="rt-saved-title">
      <div className="rt-panel-head"><h2 id="rt-saved-title">Saved routines</h2></div>
      {routines.map(routine => (
        <article className="rt-routine" key={routine.id}>
          <div className="rt-routine-name">
            <span className="rt-routine-icon"><TrainingIcon name="list-ordered" /></span>
            <div><h3>{routine.name}</h3><small>BU120 · Main aisle</small></div>
          </div>
          <p className="rt-sequence">{routine.steps.map(step => commandLabels[step]).join("  →  ")}</p>
          <div className="rt-routine-actions">
            <button type="button" className="rt-action rt-run" disabled={busy}
              aria-label={"Run demo — " + routine.name} onClick={() => onRun(routine, "home")}>
              <TrainingIcon name="play" />Run demo
            </button>
            <button type="button" className="rt-text-button" disabled={busy}
              aria-label={"Edit — " + routine.name} onClick={() => onEdit(routine)}>
              <TrainingIcon name="pencil" />Edit
            </button>
          </div>
        </article>
      ))}
    </section>
  );
}

function Guides() {
  return (
    <section className="rt-panel rt-guides" aria-labelledby="rt-guides-title">
      <div className="rt-panel-head"><h2 id="rt-guides-title">Guides &amp; videos</h2></div>
      {resources.map(resource => (
        <a key={resource.url} className="rt-resource" href={resource.url} target="_blank" rel="noopener noreferrer">
          <span className="rt-resource-icon"><TrainingIcon name={resource.icon} /></span>
          <span><b>{resource.title}</b><small>{resource.source}</small></span>
          <TrainingIcon name="arrow-up-right" className="rt-resource-arrow" />
        </a>
      ))}
    </section>
  );
}

function RoutineEditor({ routine, busy, onTest, onSave, onChangeSteps }) {
  const [name, setName] = useState(routine.name);
  const [rows, setRows] = useState(() => routine.steps.map((command, id) => ({ id, command })));
  const [error, setError] = useState(null);
  const nextRowId = useRef(routine.steps.length);
  const nameInput = useRef(null);

  useEffect(() => { nameInput.current?.focus({ preventScroll: true }); }, []);

  function changeRows(newRows) {
    setRows(newRows);
    setError(null);
    onChangeSteps();
  }

  function moveRow(index, offset) {
    const updated = rows.slice();
    const [moved] = updated.splice(index, 1);
    updated.splice(index + offset, 0, moved);
    changeRows(updated);
  }

  function submit(save) {
    const trimmedName = name.trim();
    if (save && !trimmedName) {
      setError({ field: "name", text: "Give this routine a name before saving." });
      nameInput.current?.focus();
      return;
    }
    const steps = rows.map(row => row.command);
    const problem = validateSteps(steps);
    if (problem) {
      setError({ field: "steps", text: problem });
      return;
    }
    setError(null);
    const value = { id: routine.id, name: trimmedName, steps };
    if (save) onSave(value);
    else onTest(value, "editor");
  }

  return (
    <form className="rt-panel rt-builder" aria-labelledby="rt-build-title"
      onSubmit={event => { event.preventDefault(); if (!busy) submit(true); }}>
      <h2 id="rt-build-title">Routine setup</h2>
      <label className="rt-label" htmlFor="rt-name">Routine name</label>
      <input id="rt-name" ref={nameInput} type="text" placeholder="e.g. Morning aisle check"
        autoComplete="off" value={name} disabled={busy}
        aria-invalid={error?.field === "name" || undefined}
        aria-describedby={error?.field === "name" ? "rt-error" : undefined}
        onChange={event => { setName(event.target.value); setError(null); }} />
      <div className="rt-steps-head">
        <h3>Steps</h3>
        <button type="button" className="rt-text-button" disabled={busy}
          onClick={() => changeRows([...rows, { id: nextRowId.current++, command: "capture" }])}>
          <TrainingIcon name="plus" />Add step
        </button>
      </div>
      <ol className="rt-steps">
        {rows.map((row, index) => (
          <li className="rt-step" key={row.id}>
            <span className="rt-step-number" aria-hidden="true">{index + 1}</span>
            <select value={row.command} disabled={busy} aria-label={"Action for step " + (index + 1)}
              onChange={event => changeRows(rows.map(item => item.id === row.id ? { ...item, command: event.target.value } : item))}>
              {Object.entries(commandLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            <div className="rt-step-actions">
              <button type="button" className="rt-icon-button" disabled={busy || index === 0}
                aria-label={"Move step " + (index + 1) + " up"} onClick={() => moveRow(index, -1)}><TrainingIcon name="chevron-up" /></button>
              <button type="button" className="rt-icon-button" disabled={busy || index === rows.length - 1}
                aria-label={"Move step " + (index + 1) + " down"} onClick={() => moveRow(index, 1)}><TrainingIcon name="chevron-down" /></button>
              <button type="button" className="rt-icon-button rt-remove" disabled={busy}
                aria-label={"Remove step " + (index + 1)} onClick={() => changeRows(rows.filter(item => item.id !== row.id))}><TrainingIcon name="x" /></button>
            </div>
          </li>
        ))}
      </ol>
      {error && <p id="rt-error" className="rt-validation" role="alert">{error.text}</p>}
      <div className="rt-form-actions">
        <button type="button" className="rt-action rt-secondary" disabled={busy} onClick={() => submit(false)}>
          <TrainingIcon name="play" />Test routine
        </button>
        <button type="submit" className="rt-action rt-primary" disabled={busy}><TrainingIcon name="check" />Save routine</button>
      </div>
    </form>
  );
}

export default function RobotTrainingTestPage() {
  const [playback, dispatch] = useReducer(playbackReducer, undefined, createPlayback);
  const [routines, setRoutines] = useState(() => [starterRoutine]);
  const [editor, setEditor] = useState(null);
  const sequenceId = useRef(1);
  const nextRoutineId = useRef(1);
  const teachButton = useRef(null);
  const returnToControls = useRef(false);
  const { run } = playback;

  useEffect(() => {
    if (!run) return;
    const timer = window.setTimeout(() => dispatch({ type: "tick", id: run.id, index: run.index }), stepDuration);
    return () => window.clearTimeout(timer);
  }, [run]);

  useEffect(() => {
    if (!editor && returnToControls.current) {
      returnToControls.current = false;
      teachButton.current?.focus({ preventScroll: true });
    }
  }, [editor]);

  function openEditor(routine) {
    dispatch({ type: "reset-test" });
    setEditor(routine || { id: null, name: "", steps: starterRoutine.steps });
  }

  function closeEditor() {
    if (run) dispatch({ type: "stop" });
    returnToControls.current = true;
    setEditor(null);
  }

  function startRoutine(routine, target) {
    dispatch({ type: "start", id: sequenceId.current++, target, name: routine.name, steps: routine.steps });
  }

  function saveRoutine(value) {
    const routine = { ...value, id: value.id || "custom-" + nextRoutineId.current++ };
    setRoutines(previous => value.id
      ? previous.map(item => item.id === value.id ? routine : item)
      : [routine, ...previous]);
    dispatch({ type: "saved", name: routine.name });
    closeEditor();
  }

  return (
    <div className="robot-training-test-view">
      <div id="henry-robot-training">
        <header className="rt-mast">
          <div className="rt-brand">
            <img className="rt-logo" src={logo} alt="HENRY Technologies" />
            <span className="rt-mast-rule" aria-hidden="true" />
            <span className="rt-product">SnapShot</span>
          </div>
        </header>
        <main className="rt-body">
          <div className="rt-title-row">
            <div>
              {editor && <button type="button" className="rt-back" onClick={closeEditor}><TrainingIcon name="arrow-left" />Robot training</button>}
              <h1>{editor ? (editor.id ? "Edit routine" : "Teach a routine") : "Robot training"}</h1>
            </div>
            <div className="rt-title-actions">
              <span className="rt-mode"><TrainingIcon name="flask-conical" />Demo mode</span>
              {!editor && (
                <button ref={teachButton} type="button" className="rt-action rt-primary" disabled={Boolean(run)} onClick={() => openEditor(null)}>
                  <TrainingIcon name="plus" />Teach a routine
                </button>
              )}
            </div>
          </div>
          {editor ? (
            <div className="rt-editor-grid">
              <RoutineEditor routine={editor} busy={Boolean(run)} onTest={startRoutine} onSave={saveRoutine}
                onChangeSteps={() => dispatch({ type: "reset-test" })} />
              <SampleCamera editor playback={playback} onStop={() => dispatch({ type: "stop" })} />
            </div>
          ) : (
            <>
              <div className="rt-workspace">
                <RobotControls playback={playback} dispatch={dispatch} />
                <SampleCamera playback={playback} />
              </div>
              <div className="rt-lower">
                <SavedRoutines routines={routines} busy={Boolean(run)} onRun={startRoutine} onEdit={openEditor} />
                <Guides />
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  );
}
