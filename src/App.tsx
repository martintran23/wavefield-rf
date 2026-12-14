import { ProbeTelemetryHUD } from "./components/ProbeTelemetryHUD";
import { BottomStatusBar } from "./components/BottomStatusBar";
import { ControlSidebar } from "./components/ControlSidebar";
import { TopNavBar } from "./components/TopNavBar";
import { Viewport3D } from "./scene/Viewport3D";
import { startPropagation } from "./workers/propagationClient";

startPropagation();

export default function App() {
  return (
    <div className="relative h-full w-full overflow-hidden bg-[#090D16] text-slate-200">
      <Viewport3D />
      <div className="pointer-events-none absolute inset-0 z-20">
        <TopNavBar />
        <ControlSidebar />
        <ProbeTelemetryHUD />
        <BottomStatusBar />
      </div>
    </div>
  );
}
