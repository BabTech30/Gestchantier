import { Composition } from "remotion";
import { Ad } from "./Ad";
import { buildTimeline } from "./timing";
import { VOIX } from "./videos";
import { Film, RECITS } from "./histoires";
import { lire } from "./recit";
import { FIN, Presentation, RECIT } from "./Presentation";
import { Dynamique, FIN_DYN, RECIT_DYN } from "./Dynamique";
import { Chantier, CHANTIERS, dureeChantier, FilmChantier, FIN_FILM, RECIT_FILM } from "./Chantier";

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
      {/* les vidéos du village */}
      {Object.keys(RECITS).map((id) => (
        <Composition key={id} id={id} component={Film} width={1080} height={1920} fps={FPS} durationInFrames={Math.ceil((lire(RECITS[id]).duration + 1.6) * FPS)} defaultProps={{ id }} />
      ))}
      {/* la présentation de deux minutes, à l'horizontale */}
      <Composition id="presentation" component={Presentation} width={1920} height={1080} fps={FPS} durationInFrames={Math.ceil((lire(RECIT).duration + FIN) * FPS)} />
      {/* la présentation montée serrée (une minute), en large et en haut */}
      <Composition id="dynamique" component={Dynamique} width={1920} height={1080} fps={FPS} durationInFrames={Math.ceil((lire(RECIT_DYN).duration + FIN_DYN) * FPS)} />
      <Composition id="dynamique-haut" component={Dynamique} width={1080} height={1920} fps={FPS} durationInFrames={Math.ceil((lire(RECIT_DYN).duration + FIN_DYN) * FPS)} />
      {/* les vidéos courtes tirées d'une vidéo de chantier (public/perso/, hors du dépôt) */}
      {Object.keys(CHANTIERS).map((id) => (
        <Composition key={id} id={id} component={Chantier} width={1080} height={1920} fps={FPS} durationInFrames={Math.round(dureeChantier(id) * FPS)} defaultProps={{ id }} />
      ))}
      <Composition id="chantier-film" component={FilmChantier} width={1080} height={1920} fps={FPS} durationInFrames={Math.ceil((lire(RECIT_FILM).duration + FIN_FILM) * FPS)} />
    </>
  );
};
