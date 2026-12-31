import { useState } from "react";
import CreateRoomButton from "./CreateRoomButton";
import PhotoPrintStack from "./PhotoPrintStack";
import PracticeButton from "./PracticeButton";
import RoomJoinBar from "./RoomJoinBar";
import { SAMPLE_ARTWORK, SAMPLE_ROUND_STEM } from "@/lib/sampleArtwork";

export const HeroSection = () => {
  const [activeIndex, setActiveIndex] = useState(0);
  const activePrint = SAMPLE_ARTWORK[activeIndex];

  return (
    <section
      data-testid="hero"
      style={{ backgroundColor: activePrint.ground }}
      className="relative -mt-[calc(3.5rem+1px+env(safe-area-inset-top))] overflow-x-clip pt-[calc(3.5rem+env(safe-area-inset-top))] text-ink"
    >
      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-x-12 px-5 pb-12 pt-6 sm:px-8 md:grid-cols-[minmax(0,56fr)_minmax(0,44fr)] md:grid-rows-[auto_1fr] md:pb-20 md:pt-14 lg:gap-x-16">
        <h1 className="font-editorial text-[clamp(2.35rem,6vw,5.25rem)] font-extrabold leading-[0.98] tracking-[-0.03em]">
          {SAMPLE_ROUND_STEM}{" "}
          <span
            aria-live="polite"
            data-testid="hero-ending"
            className="mt-[0.1em] block min-h-[1.96em] text-white md:-mr-8"
          >
            {activePrint.heroEnding}
          </span>
        </h1>

        <PhotoPrintStack
          activeIndex={activeIndex}
          onDeal={(step) =>
            setActiveIndex(
              (current) => (current + step + SAMPLE_ARTWORK.length) % SAMPLE_ARTWORK.length
            )
          }
          className="mx-auto mb-11 mt-7 w-[70%] max-w-[22rem] md:col-start-2 md:row-span-2 md:row-start-1 md:mx-0 md:my-0 md:w-full md:max-w-none md:self-center"
        />

        <div className="md:mt-7">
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
        </div>
      </div>
    </section>
  );
};

export default HeroSection;
