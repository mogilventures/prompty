import { useState, useEffect } from "react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { WelcomeStep } from "./steps/WelcomeStep";
import { UsernameStep } from "./steps/UsernameStep";
import { DisplayNameStep } from "./steps/DisplayNameStep";
import { AvatarStep } from "./steps/AvatarStep";
import { CompletionStep } from "./steps/CompletionStep";
import { AlertTriangle } from "lucide-react";

interface AvatarData {
  id: string;
  name: string;
  emoji: string;
  color: string;
}

interface UsernameStepData {
  username: string;
}

interface DisplayNameStepData {
  displayName: string;
}

interface AvatarStepData {
  avatarId: string | null;
  avatarData: AvatarData | null;
}

interface OnboardingData {
  username?: UsernameStepData;
  display?: DisplayNameStepData;
  avatar?: AvatarStepData;
}

type StepData = UsernameStepData | DisplayNameStepData | AvatarStepData | undefined;

interface OnboardingStep {
  id: string;
  title: string;
  description: string;
  component: React.ComponentType<OnboardingStepProps>;
  required: boolean;
}

export interface OnboardingStepProps {
  onNext: (data?: StepData) => void;
  onBack: () => void;
  onError: (error: string) => void;
  data: OnboardingData;
  isFirst: boolean;
  isLast: boolean;
}

const steps: OnboardingStep[] = [
  {
    id: "welcome",
    title: "Welcome",
    description: "Get started with Prompty",
    component: WelcomeStep,
    required: true,
  },
  {
    id: "username",
    title: "Username",
    description: "Choose your identity",
    component: UsernameStep,
    required: true,
  },
  {
    id: "display",
    title: "Display Name",
    description: "How others see you",
    component: DisplayNameStep,
    required: true,
  },
  {
    id: "avatar",
    title: "Avatar",
    description: "Pick your look",
    component: AvatarStep,
    required: false,
  },
  {
    id: "complete",
    title: "Ready!",
    description: "All set to play",
    component: CompletionStep,
    required: true,
  },
];

interface OnboardingWizardProps {
  open: boolean;
  onComplete?: () => void;
  onClose?: () => void;
}

export function OnboardingWizard({
  open,
  onComplete,
  onClose,
}: OnboardingWizardProps) {
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [onboardingData, setOnboardingData] = useState<OnboardingData>({});
  const [error, setError] = useState<string | null>(null);

  const currentStep = steps[currentStepIndex];
  const progress = ((currentStepIndex + 1) / steps.length) * 100;

  useEffect(() => {
    if (open) {
      setCurrentStepIndex(0);
      setOnboardingData({});
      setError(null);
    }
  }, [open]);

  const handleNext = (data?: StepData) => {
    setError(null);

    if (data) {
      setOnboardingData((prev) => ({
        ...prev,
        [currentStep.id]: data,
      }));
    }

    if (currentStepIndex < steps.length - 1) {
      setCurrentStepIndex((prev) => prev + 1);
    } else {
      onComplete?.();
    }
  };

  const handleBack = () => {
    setError(null);
    if (currentStepIndex > 0) {
      setCurrentStepIndex((prev) => prev - 1);
    }
  };

  const handleError = (nextError: string) => {
    setError(nextError);
  };

  const handleSkip = () => {
    if (!currentStep.required) {
      handleNext();
    }
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && onClose) {
      onClose();
    }
  };

  const CurrentStepComponent = currentStep.component;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="w-[95vw] max-w-sm sm:max-w-md md:max-w-lg max-h-[90vh] p-0 flex flex-col">
        <div className="flex-shrink-0 p-4 sm:p-6 pr-12 sm:pr-14 pb-4 space-y-2 border-b">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-xl">{currentStep.title}</h2>
            <span className="text-sm text-muted-foreground tabular-nums shrink-0">
              {currentStepIndex + 1} of {steps.length}
            </span>
          </div>
          <p className="text-sm text-muted-foreground">{currentStep.description}</p>

          <Progress value={progress} className="h-2" />
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {error && (
            <div
              role="alert"
              className="border-2 border-destructive/30 bg-destructive/10 rounded-lg p-4 mb-4"
            >
              <div className="flex">
                <div className="flex-shrink-0">
                  <AlertTriangle className="h-5 w-5 text-destructive" aria-hidden="true" />
                </div>
                <div className="ml-3">
                  <p className="text-sm text-destructive">{error}</p>
                </div>
              </div>
            </div>
          )}

          <div className="min-h-[200px]">
            <CurrentStepComponent
              onNext={handleNext}
              onBack={handleBack}
              onError={handleError}
              data={onboardingData}
              isFirst={currentStepIndex === 0}
              isLast={currentStepIndex === steps.length - 1}
            />
          </div>
        </div>

        {!currentStep.required &&
          currentStepIndex > 0 &&
          currentStepIndex < steps.length - 1 && (
            <div className="flex-shrink-0 p-4 sm:p-6 pt-3 border-t">
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={handleSkip}
                  className="min-h-11 px-4 text-sm text-muted-foreground hover:text-foreground transition-colors"
                >
                  Skip this step
                </button>
              </div>
            </div>
          )}
      </DialogContent>
    </Dialog>
  );
}
