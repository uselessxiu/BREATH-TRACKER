import dynamic from "next/dynamic";

const BreathingTracker = dynamic(
  () => import("../components/BreathingTracker"),
  { ssr: false }
);

export default function Index() {
  return <BreathingTracker />;
}
