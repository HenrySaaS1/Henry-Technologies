// This module simulates a stationary inspection point. It has no robot or network interface.
export const commandLabels = {
  stand: "Stand up",
  lie: "Lie down",
  left: "Turn left",
  right: "Turn right",
  capture: "Take a SnapShot",
  inspect: "Check for a blocked aisle",
};

export const starterRoutine = {
  id: "bu120-aisle",
  name: "Inspect BU120 aisle",
  steps: ["stand", "capture", "inspect"],
};

export const stepDuration = 720;
const testPrompt = "Test the steps to see what Hank would do.";
const newRobot = () => ({ standing: false, captures: 0, inspected: false });

export function createPlayback() {
  return {
    robot: newRobot(),
    note: "Stand Hank up to enable turns.",
    testResult: testPrompt,
    testFlagged: false,
    run: null,
  };
}

export function validateSteps(steps) {
  if (!steps.length) return "Add a step to the routine.";
  let standing = false;
  let captured = false;
  for (const [index, step] of steps.entries()) {
    if (!Object.hasOwn(commandLabels, step)) return "Choose a valid action for step " + (index + 1) + ".";
    if (step === "stand" || step === "lie") standing = step === "stand";
    if (step === "capture") captured = true;
    if (step === "inspect" && !captured) {
      return "Capture a SnapShot before checking the aisle in step " + (index + 1) + ".";
    }
    if ((step === "left" || step === "right") && !standing) {
      return "Add a Stand up step before the turn in step " + (index + 1) + ".";
    }
  }
  return "";
}

function simulate(robot, command) {
  switch (command) {
    case "stand":
      return { robot: { ...robot, standing: true }, detail: "Hank is standing." };
    case "lie":
      return { robot: { ...robot, standing: false }, detail: "Hank is at rest." };
    case "left":
    case "right":
      return { robot, detail: robot.standing ? "Hank turned " + command + " in the demo." : "Stand Hank up to enable turns." };
    case "capture":
      return { robot: { ...robot, captures: robot.captures + 1, inspected: false }, detail: "Sample SnapShot captured." };
    case "inspect":
      return { robot: { ...robot, inspected: true }, detail: "The sample image was flagged for an aisle obstruction." };
    default:
      return { robot, detail: "Choose a valid command." };
  }
}

function advance(state) {
  const { run } = state;
  const testing = run.target === "editor";
  if (run.index === run.steps.length) {
    if (testing) {
      const detail = run.flagged ? "The sample image was flagged for an aisle obstruction." : run.detail;
      return { ...state, run: null, testResult: "Test complete. " + detail, testFlagged: run.flagged };
    }
    return { ...state, run: null, note: "Demo complete · " + run.name };
  }
  const command = run.steps[run.index];
  const { robot, detail } = simulate(run.robot, command);
  const index = run.index + 1;
  const message = "Step " + index + " of " + run.steps.length + " · " + commandLabels[command];
  const nextRun = { ...run, robot, index, detail, flagged: run.flagged || command === "inspect" };
  return testing
    ? { ...state, run: nextRun, testResult: message, testFlagged: false }
    : { ...state, run: nextRun, robot, note: message };
}

export function playbackReducer(state, action) {
  switch (action.type) {
    case "manual": {
      if (state.run) return state;
      const { robot, detail } = simulate(state.robot, action.command);
      return { ...state, robot, note: detail };
    }
    case "start": {
      if (state.run || validateSteps(action.steps)) return state;
      const run = {
        id: action.id, target: action.target, name: action.name, steps: [...action.steps],
        index: 0, flagged: false, detail: "", robot: action.target === "editor" ? newRobot() : state.robot,
      };
      return advance({ ...state, run });
    }
    case "tick":
      // An old timer must never advance a stopped or newly started routine.
      if (!state.run || state.run.id !== action.id || state.run.index !== action.index) return state;
      return advance(state);
    case "stop":
      if (state.run?.target === "editor") {
        return { ...state, run: null, testFlagged: false, testResult: "Test stopped. You can edit the steps and try again." };
      }
      return { ...state, run: null, note: state.run ? "Routine stopped. Ready for the next command." : "Motion stopped in the demo." };
    case "reset-test":
      return { ...state, testResult: testPrompt, testFlagged: false };
    case "saved":
      return { ...state, note: "Saved on this page · " + action.name };
    default:
      return state;
  }
}
