import { Composition } from "remotion";
import { Ad } from "./Ad";
import { buildTimeline } from "./timing";
import { VOIX } from "./videos";

const FPS = 30;

// Une composition par video ; la duree suit la voix off (+ 1,2 s sur l'appel a l'action).
export const RemotionRoot: React.FC = () => {
  return (
    <>
      {Object.keys(VOIX).map((id) => (
        <Composition
          key={id}
          id={id}
          component={Ad}
          width={1080}
          height={1920}
          fps={FPS}
          durationInFrames={Math.ceil((buildTimeline(VOIX[id]).duration + 1.2) * FPS)}
          defaultProps={{ id }}
        />
      ))}
    </>
  );
};
