import { useState } from "react";
import CreateRoomButton from "./CreateRoomButton";
import EditorialHero from "./EditorialHero";
import PhotoPrintStack from "./PhotoPrintStack";
import PracticeButton from "./PracticeButton";
import RoomJoinBar from "./RoomJoinBar";
import { SAMPLE_ARTWORK, SAMPLE_ROUND_STEM } from "@/lib/sampleArtwork";

export const HeroSection = () => {
  const [activeIndex, setActiveIndex] = useState(0);
  const activePrint = SAMPLE_ARTWORK[activeIndex];

  return (
    <EditorialHero
      stem={SAMPLE_ROUND_STEM}
      ending={activePrint.heroEnding}
      endingClassName="min-h-[1.96em] text-white"
      ground={activePrint.ground}
      className="text-ink"
      print={
        <PhotoPrintStack
          prints={SAMPLE_ARTWORK}
          activeIndex={activeIndex}
          onDeal={(step) =>
            setActiveIndex(
              (current) => (current + step + SAMPLE_ARTWORK.length) % SAMPLE_ARTWORK.length
            )
          }
          className="w-full"
        />
      }
    >
      <p className="max-w-[34ch] text-lg font-medium leading-snug sm:text-xl">
        Everyone finishes the same sentence. AI draws it. The room votes.
      </p>

      <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2">
        <CreateRoomButton
          surface="landing"
          data-testid="create-room-button"
          className="bg-ink text-paper shadow-none hover:bg-ink/90 hover:brightness-100 focus-visible:outline-ink active:enabled:shadow-none"
        />
        <PracticeButton
          data-testid="try-solo-now-button"
          className="text-ink focus-visible:outline-ink"
        />
      </div>

      <div className="mt-4 max-w-[20rem]">
        <RoomJoinBar />
      </div>

      <p className="mt-4 text-[15px] font-medium">Free. No app. First game, no account.</p>
    </EditorialHero>
  );
};

export default HeroSection;
