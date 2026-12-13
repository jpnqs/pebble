"use client";

import type { StepId } from "../lib/steps";
import { StepIdContext } from "./context";
import { BreathingStep, BreathSetupStep } from "./steps/breathe";
import { DoneStep, CheckStep } from "./steps/closing";
import { InboxStep } from "./steps/common";
import { BrainDumpStep, FinishedStep, ReflectionStep, StillOpenStep, TomorrowStep } from "./steps/evening";
import { CapacityStep, FocusStep, FromWeekStep, GreetingStep, IntentionStep, LeftoversStep, TodayStep } from "./steps/morning";
import { BreatheStep, EverythingStep, PickStep, RestStep } from "./steps/reset";
import { PlanStep, ProjectsStep, SomedayStep, WaitingStep, WeekIntentionStep, WinsStep } from "./steps/weekly";

export function StepView({ step, returnTo }: { step: StepId; returnTo: string }) {
  return (
    <StepIdContext.Provider value={step}>
      <StepBody step={step} returnTo={returnTo} />
    </StepIdContext.Provider>
  );
}

function StepBody({ step, returnTo }: { step: StepId; returnTo: string }) {
  if (step.startsWith("check:")) return <CheckStep stepId={step.slice("check:".length)} />;
  switch (step) {
    case "greeting":
      return <GreetingStep />;
    case "leftovers":
      return <LeftoversStep />;
    case "inbox":
      return <InboxStep variant="inbox" />;
    case "sort":
      return <InboxStep variant="sort" />;
    case "fromWeek":
      return <FromWeekStep />;
    case "today":
      return <TodayStep />;
    case "focus":
      return <FocusStep />;
    case "capacity":
      return <CapacityStep />;
    case "intention":
      return <IntentionStep />;
    case "finished":
      return <FinishedStep />;
    case "stillOpen":
      return <StillOpenStep />;
    case "brainDump":
      return <BrainDumpStep />;
    case "reflection":
      return <ReflectionStep />;
    case "tomorrow":
      return <TomorrowStep />;
    case "wins":
      return <WinsStep />;
    case "projects":
      return <ProjectsStep />;
    case "waiting":
      return <WaitingStep />;
    case "someday":
      return <SomedayStep />;
    case "plan":
      return <PlanStep />;
    case "weekIntention":
      return <WeekIntentionStep />;
    case "breathe":
      return <BreatheStep />;
    case "everything":
      return <EverythingStep />;
    case "pick":
      return <PickStep />;
    case "rest":
      return <RestStep />;
    case "breathSetup":
      return <BreathSetupStep />;
    case "breathing":
      return <BreathingStep />;
    case "done":
      return <DoneStep returnTo={returnTo} />;
    default:
      return null;
  }
}
