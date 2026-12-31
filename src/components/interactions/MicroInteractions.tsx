import React, { useState, ReactNode } from "react";
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from "framer-motion";
import { cn } from "@/lib/utils";

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

function RespectMotion({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

export const ButtonLift: React.FC<{ children: ReactNode; className?: string }> = ({ children, className }) => (
  <RespectMotion>
    <motion.div
      className={cn("cursor-pointer", className)}
      whileHover={{ y: -2 }}
      whileTap={{ y: 0 }}
      transition={{ duration: 0.15, ease: EASE_OUT }}
    >
      {children}
    </motion.div>
  </RespectMotion>
);

export const CardShadow: React.FC<{ children: ReactNode; className?: string }> = ({ children, className }) => (
  <div className={cn("group relative rounded-2xl", className)}>
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 rounded-[inherit] opacity-0 shadow-lg transition-opacity duration-150 ease-out group-hover:opacity-100"
    />
    {children}
  </div>
);

export const LinkUnderline: React.FC<{ children: ReactNode; className?: string }> = ({ children, className }) => (
  <span className={cn("group relative inline-block cursor-pointer", className)}>
    {children}
    <span
      aria-hidden="true"
      className="absolute inset-x-0 bottom-0 h-0.5 origin-left scale-x-0 bg-primary transition-transform duration-200 ease-out group-hover:scale-x-100 motion-reduce:transition-none"
    />
  </span>
);

export const IconRotate: React.FC<{ children: ReactNode; className?: string }> = ({ children, className }) => (
  <RespectMotion>
    <motion.div
      className={cn("inline-block", className)}
      whileHover={{ rotate: 15 }}
      transition={{ duration: 0.2, ease: EASE_OUT }}
    >
      {children}
    </motion.div>
  </RespectMotion>
);

export const RippleEffect: React.FC<{ children: ReactNode; className?: string }> = ({ 
  children, 
  className 
}) => {
  const [ripples, setRipples] = useState<Array<{ id: number; x: number; y: number }>>([]);

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const newRipple = {
      id: Date.now(),
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
    
    setRipples(prev => [...prev, newRipple]);
    setTimeout(() => {
      setRipples(prev => prev.filter(r => r.id !== newRipple.id));
    }, 600);
  };

  return (
    <div
      className={cn("relative cursor-pointer overflow-hidden", className)}
      onClick={handleClick}
    >
      {children}
      <RespectMotion>
        <AnimatePresence>
          {ripples.map(ripple => (
            <motion.span
              key={ripple.id}
              aria-hidden="true"
              className="pointer-events-none absolute -ml-[100px] -mt-[100px] h-[200px] w-[200px] rounded-full bg-primary/20"
              style={{ left: ripple.x, top: ripple.y }}
              initial={{ opacity: 0.7, scale: 0.3 }}
              animate={{ opacity: 0, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.5, ease: EASE_OUT }}
            />
          ))}
        </AnimatePresence>
      </RespectMotion>
    </div>
  );
};

export const ScaleClick: React.FC<{ children: ReactNode; className?: string }> = ({ children, className }) => (
  <RespectMotion>
    <motion.div
      className={cn("cursor-pointer", className)}
      whileTap={{ scale: 0.96 }}
      transition={{ duration: 0.1 }}
    >
      {children}
    </motion.div>
  </RespectMotion>
);

export const ColorFlash: React.FC<{ 
  children: ReactNode; 
  className?: string;
  flashColor?: string;
}> = ({ 
  children, 
  className,
  flashColor = "hsl(var(--primary))"
}) => {
  const [isFlashing, setIsFlashing] = useState(false);

  const handleClick = () => {
    setIsFlashing(true);
    setTimeout(() => setIsFlashing(false), 200);
  };

  return (
    <motion.div
      className={cn("cursor-pointer transition-colors duration-200", className)}
      onClick={handleClick}
      animate={{
        backgroundColor: isFlashing ? flashColor : "transparent",
      }}
    >
      {children}
    </motion.div>
  );
};

export const CheckmarkDraw: React.FC<{ isVisible: boolean; className?: string }> = ({
  isVisible,
  className,
}) => {
  const reduceMotion = useReducedMotion();

  return (
    <svg
      className={cn("h-6 w-6", className)}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
    >
      <motion.path
        d="M20 6L9 17l-5-5"
        initial={{ pathLength: 0, opacity: 0 }}
        animate={{ pathLength: isVisible ? 1 : 0, opacity: isVisible ? 1 : 0 }}
        transition={{ duration: reduceMotion ? 0 : 0.3, ease: EASE_OUT }}
      />
    </svg>
  );
};

export const ProgressCompletion: React.FC<{ progress: number; className?: string }> = ({
  progress,
  className,
}) => (
  <div className={cn("h-2 w-full overflow-hidden rounded-full bg-muted", className)}>
    <div
      className="h-full origin-left bg-primary transition-transform duration-300 ease-out motion-reduce:transition-none"
      style={{ transform: `scaleX(${progress / 100})` }}
    />
  </div>
);

export const PointAddition: React.FC<{
  points: number;
  isVisible: boolean;
  className?: string;
}> = ({ points, isVisible, className }) => (
  <RespectMotion>
    <AnimatePresence>
      {isVisible && (
        <motion.div
          className={cn("pointer-events-none text-2xl font-bold text-primary", className)}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.25, ease: EASE_OUT }}
        >
          +{points}
        </motion.div>
      )}
    </AnimatePresence>
  </RespectMotion>
);

export const SpinnerVariation: React.FC<{ 
  variant?: "dots" | "pulse" | "bounce";
  className?: string;
}> = ({ 
  variant = "dots", 
  className 
}) => {
  const reduceMotion = useReducedMotion();
  const repeat = reduceMotion ? 0 : Infinity;

  if (variant === "dots") {
    return (
      <div className={cn("flex space-x-1", className)}>
        {[0, 1, 2].map(i => (
          <motion.div
            key={i}
            className="w-2 h-2 bg-primary rounded-full"
            animate={{
              scale: [1, 1.5, 1],
              opacity: [0.5, 1, 0.5],
            }}
            transition={{
              duration: 1,
              repeat,
              delay: i * 0.2,
            }}
          />
        ))}
      </div>
    );
  }

  if (variant === "pulse") {
    return (
      <motion.div
        className={cn("w-4 h-4 bg-primary rounded-full", className)}
        animate={{
          scale: [1, 1.2, 1],
          opacity: [0.7, 1, 0.7],
        }}
        transition={{
          duration: 1,
          repeat,
        }}
      />
    );
  }

  return (
    <div className={cn("flex space-x-1", className)}>
      {[0, 1, 2].map(i => (
        <motion.div
          key={i}
          className="w-2 h-2 bg-primary rounded-full"
          animate={{ y: [0, -10, 0] }}
          transition={{
            duration: 0.6,
            repeat,
            delay: i * 0.1,
          }}
        />
      ))}
    </div>
  );
};

export const GentlePulse: React.FC<{ children: ReactNode; className?: string }> = ({ children, className }) => (
  <RespectMotion>
    <motion.div
      className={className}
      animate={{ scale: [1, 1.02, 1] }}
      transition={{ duration: 0.4, ease: EASE_OUT }}
    >
      {children}
    </motion.div>
  </RespectMotion>
);

export const ShakeAttention: React.FC<{
  children: ReactNode;
  isShaking: boolean;
  className?: string;
}> = ({ children, isShaking, className }) => (
  <RespectMotion>
    <motion.div
      className={className}
      animate={isShaking ? { x: [0, -2, 2, -2, 2, 0] } : { x: 0 }}
      transition={{ duration: 0.3 }}
    >
      {children}
    </motion.div>
  </RespectMotion>
);

export const GlowEffect: React.FC<{
  children: ReactNode;
  isGlowing: boolean;
  className?: string;
}> = ({ children, isGlowing, className }) => (
  <div className={cn("relative rounded-xl", className)}>
    <span
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute inset-0 rounded-[inherit] shadow-[0_0_20px_hsl(var(--primary)/0.5)] transition-opacity duration-200 ease-out",
        isGlowing ? "opacity-100" : "opacity-0"
      )}
    />
    {children}
  </div>
);

const FADE_OFFSETS = {
  up: { y: 12 },
  down: { y: -12 },
  left: { x: 12 },
  right: { x: -12 },
  scale: { scale: 0.95 },
};

export const FadeVariations: React.FC<{
  children: ReactNode;
  variant?: keyof typeof FADE_OFFSETS;
  isVisible: boolean;
  className?: string;
}> = ({ children, variant = "up", isVisible, className }) => (
  <RespectMotion>
    <AnimatePresence>
      {isVisible && (
        <motion.div
          className={className}
          initial={{ opacity: 0, ...FADE_OFFSETS[variant] }}
          animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25, ease: EASE_OUT }}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  </RespectMotion>
);
