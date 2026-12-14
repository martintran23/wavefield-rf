import { PRESETS } from "../data/presets";
import { evaluateLink, type LinkEvaluation } from "../engine/linkBudget";
import { useSimStore } from "../store/useSimStore";
import { livePose } from "./livePose";

/** One outdoor link at the live gNB and probe. Same function the tests call. */
export function currentProbeLink(): LinkEvaluation {
  const state = useSimStore.getState();
  const pose = livePose.get();
  return evaluateLink({
    buildings: PRESETS[state.presetId].buildings,
    txX: pose.txX,
    txY: pose.txY,
    txZ: pose.txZ,
    rxX: pose.rxX,
    rxY: pose.rxY,
    rxZ: pose.rxZ,
    frequencyGHz: state.frequencyGHz,
    powerDbm: state.powerDbm,
    downtiltDeg: state.downtiltDeg,
    azimuthDeg: state.azimuthDeg,
    sourceBuildingId: pose.txBuildingId,
  });
}
